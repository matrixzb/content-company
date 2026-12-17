/**
 * content-company — novel 章节看板核心（P2 Phase 2 集成试点，设计稿 docs/P2-design.md D1–D8）。
 *
 * 四个动作（签名 handler(body, deps)，与 lib/novel/api.js 的 ACTIONS 分发约定一致）：
 *   chapter.list    章节清单＋汇总（看板主数据源，core workspace.readWorkspace 的章节板部分）
 *   chapter.get     读单章正文（章号 → 主文件全文＋段落数）
 *   chapter.save    存单章正文：★写前先备份原稿到 <stateDir>/备份/，再进串行队列原子写
 *   chapter.summary 读/写某章剧情总结（剧情/第N章 剧情总结.md）：不带 text＝读，带 text＝存（存前备份旧稿）
 *
 * 内收来源：dsh-novel-workbench lib/server/api.js——state(:197)、chapterGet/Save(:275/:293)、
 * summaryGet/Save(:2077/:2089)、summaryPathOf(:1977)。校验文案与 WB 逐字一致。
 * 与 WB 的差异（内收裁定，同 lib/novel/portraits.js 头注口径）：
 *   1. WB 用 ensureProject() 的全局「当前作品」；这里按 body.work 经 works.novelCx
 *      解析 projectDir/stateDir（works 行 projectDir 字段 → worksRoot/<id> 两级回落）。
 *   2. WB 返回值带 ok:true（自己的 RPC 壳）；company 的路由外壳（index.js route()）
 *      负责 {ok,value} 包装，所以这里只回裸值、错误一律 throw Error（外壳转 400）。
 *   3. 写正文/总结走 core/text.js 的 enqueueWrite 串行队列＋writeAtomic 原子写
 *      （连点保存不踩半截文件；WB 只有 enqueueWrite＋裸 writeFile，这里用内联件加固）。
 *   4. WB 的 summary.get/summary.save 是两个动作；这里并成一个 chapter.summary
 *      （body.text 缺省＝读、字符串＝存），动作数收敛，语义在下方注释里写死。
 *
 * ★ 只收核心子集。未收（见交付说明 TODO）：chapter.delete（回收站两域）、setup.*（本章任务）、
 *   newchapter.*（开新章，LLM＋写作包）、summary.missing/fillHead/headsMissing/generate
 *   （summary.js 的 YAML 头解析与 LLM 生成未内联）、people.*、consistency.check、plot.analysis。
 */
import { join } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

import { novelCx } from './works.js';
import { readWorkspace, readChapter } from './core/workspace.js';
import { readTextSafe, statSafe, charCount, splitSegments, enqueueWrite, writeAtomic } from './core/text.js';

/** 时间戳（文件名安全）：2026-12-18T02-40-00。与 WB server/context.js:62、lib/novel/portraits.js:42 同款。 */
const stampNow = () => new Date().toISOString().replace(/[:.]/gu, '-').slice(0, 19);

/** 剧情总结落点：作品目录/剧情/第N章 剧情总结.md。对应 WB api.js:1977 summaryPathOf。 */
const summaryPathOf = (projectDir, chapter) =>
  join(projectDir, '剧情', '第' + String(chapter) + '章 剧情总结.md');

/** 章号校验：正整数。对应 WB 各动作开头的 Number(body.chapter) 校验，文案逐字一致。 */
function chapterNo(raw) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error('章号不合法');
  return n;
}

/**
 * 备份原稿到 <stateDir>/备份/<name>，返回备份绝对路径。目录按需创建。
 * ★加固（比 WB 更严）：WB 的备份名是秒级时间戳，同一秒内连存两次会同格撞名、
 * 后一份覆盖前一份（安全网破洞）。这里撞名就追加 -2/-3…，旧备份永远不被覆盖。
 */
async function backupTo(cx, name, text) {
  const bakDir = join(cx.stateDir, '备份');
  await mkdir(bakDir, { recursive: true });
  let bak = join(bakDir, name);
  if ((await statSafe(bak)).exists) {
    const dot = name.lastIndexOf('.');
    const stem = dot === -1 ? name : name.slice(0, dot);
    const ext = dot === -1 ? '' : name.slice(dot);
    let n = 2;
    for (;;) {
      bak = join(bakDir, `${stem}-${n}${ext}`);
      if (!(await statSafe(bak)).exists) break;
      n += 1;
      if (n > 999) throw new Error('备份太多了，先清一清');
    }
  }
  await writeFile(bak, text, 'utf8');
  return bak;
}

// ════════════════════════════════════════════════════════════════════════
// 动作
// ════════════════════════════════════════════════════════════════════════

/**
 * chapter.list：{work} → 章节清单＋汇总（看板主数据源）。
 * 对应 WB state(:197) 聚合里的章节板部分——api.js 的 state 动作（novelState）回全量
 * workspace（含 people/outline/merged），这里只要 chapters＋totals，给看板列表用。
 */
async function chapterList(body, deps) {
  const cx = await novelCx(deps, body.work);
  const ws = await readWorkspace(cx.projectDir);
  return {
    work: String(body.work || ''),
    projectDir: cx.projectDir,
    name: ws.name,
    chapters: ws.chapters,
    totals: ws.totals,
  };
}

/**
 * chapter.get：{work, chapter} → 单章正文。
 * 对应 WB chapterGet(api.js:275-291)：没有该章正文直接抛（看板点章先看有没有稿）。
 */
async function chapterGet(body, deps) {
  const cx = await novelCx(deps, body.work);
  const chapter = chapterNo(body.chapter);
  const detail = await readChapter(cx.projectDir, chapter);
  if (!detail.found) throw new Error(`没有第${chapter}章的正文`);
  return {
    chapter,
    title: detail.title,
    file: detail.file,
    path: detail.path,
    text: detail.text,
    chars: charCount(detail.text),
    segments: splitSegments(detail.text).length,
  };
}

/**
 * chapter.save：{work, chapter, text} → 存单章正文。
 * 对应 WB chapterSave(api.js:293-310)：
 *   - text 必须是字符串且非空（空白拒绝写入）；
 *   - 章必须已有正文（新建章走开新章流程，不在本动作里）；
 *   - ★写前备份原稿：<stateDir>/备份/第N章 <stamp>.txt，误存能拿回来；
 *   - 经 enqueueWrite 串行＋writeAtomic 原子写（比 WB 的裸 writeFile 更稳，读者看不到半截稿）。
 */
async function chapterSave(body, deps) {
  const cx = await novelCx(deps, body.work);
  const chapter = chapterNo(body.chapter);
  if (typeof body.text !== 'string') throw new Error('正文必须是字符串');
  const next = body.text;
  if (next.trim() === '') throw new Error('正文是空的，拒绝写入');
  const detail = await readChapter(cx.projectDir, chapter);
  if (!detail.found) throw new Error(`没有第${chapter}章的正文`);
  const backup = await backupTo(cx, `第${chapter}章 ${stampNow()}.txt`, detail.text);
  await enqueueWrite(detail.path, () => writeAtomic(detail.path, next));
  return { chapter, chars: charCount(next), backup };
}

/**
 * chapter.summary：{work, chapter, text?} → 读/写某章剧情总结（一个动作两种形态）。
 * 对应 WB summaryGet(:2077-2087)＋summarySave(:2089-2105)：
 *   - body.text 缺省（undefined）＝读：不存在不抛，回 {exists:false, text:'', path}
 *     （「哪章还没写总结」靠 exists 判断，summary.missing 清单是它的聚合版，TODO 里另收）；
 *   - body.text 是字符串＝存：非空校验同 WB；覆盖前先备份旧稿到 <stateDir>/备份/。
 *   - body.text 是其它类型（number/boolean…）＝非法输入，抛「总结必须是字符串」。
 * ★ 只写纯文本：YAML 结构化头部（chapter/characters/location/planted/paid）的解析与
 *   补全在 WB server/summary.js，尚未内联——头部补全（summary.fillHead 等）见交付说明 TODO。
 */
async function chapterSummary(body, deps) {
  const cx = await novelCx(deps, body.work);
  const chapter = chapterNo(body.chapter);
  const path = summaryPathOf(cx.projectDir, chapter);

  if (body.text === undefined) {
    // 读
    const info = await statSafe(path);
    if (!info.exists) return { chapter, exists: false, text: '', path };
    const text = await readTextSafe(path);
    return { chapter, exists: true, text, path, chars: charCount(text), mtime: info.mtime };
  }

  // 存
  if (typeof body.text !== 'string') throw new Error('总结必须是字符串');
  if (body.text.trim() === '') throw new Error('总结是空的，拒绝写入');
  const existed = await statSafe(path);
  let backup = '';
  if (existed.exists) {
    backup = await backupTo(cx, `第${chapter}章 剧情总结 ${stampNow()}.md`, await readTextSafe(path));
  }
  await enqueueWrite(path, () => writeAtomic(path, body.text));
  return { chapter, path, chars: charCount(body.text), backup };
}

/**
 * 章节看板核心动作表。集成方式（由 lead 收口，本文件不动 api.js）：
 *   import { chaptersActions } from './novel/chapters.js';
 *   const ACTIONS = { state: novelState, ...portraitsActions, ...chaptersActions };
 */
export const chaptersActions = {
  'chapter.list': chapterList,
  'chapter.get': chapterGet,
  'chapter.save': chapterSave,
  'chapter.summary': chapterSummary,
};

export { chapterList, chapterGet, chapterSave, chapterSummary };