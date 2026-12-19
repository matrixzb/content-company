#!/usr/bin/env node
/**
 * content-company — 小说线独立驱动（无 HTTP、无 GUI 会话）
 *
 * 背景：DSH Web 路由要会话鉴权（裸 curl → unauthorized），独立脚本绕开 HTTP，
 * 直接调 lib/novel 四簇动作表（state/portraits/chapters/drafts/library，经 api.js 统一分发），
 * deps={store:null, cfg:{worksRoot}} 走 works.js 纯文件回落（resolveWorkDir）。
 *
 * 用法：
 *   node scripts/novel-flow.mjs call '{"a":"chapter.list","work":"某书"}' [--root <worksRoot>]
 *   node scripts/novel-flow.mjs demo [--fresh] [--root <worksRoot>] [--work <id>]
 *
 *   call  ＝ 任意动作的通用透传（body 即 novelApi 的 body；--root 缺省 _demo-works/）
 *   demo  ＝ 端到端演示：种一本书 → 章节读改 → 候选稿抽卡 → 勾选 → 合稿 → 总结 → 立绘 → 书库清单
 *           在 <root>/<work>/ 落盘；--fresh 先清空重建（默认目录已存在即拒绝，防误删真书）。
 *
 * ★ 与生产同一条分发路径：novelApi(body, deps)（lib/novel/api.js），动作语义零复制。
 * ★ 不写 kvStore：作品不进公司 works 台账（那只属于 GUI/插件运行时）；纯文件演示。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { novelApi } = await import(path.join(REPO, 'lib', 'novel', 'api.js'));

// ── 参数 ────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const cmd = argv[0] === 'call' || argv[0] === 'demo' ? argv.shift() : 'demo';
const flags = new Set(argv.filter((a) => a.startsWith('--')));
function opt(name, dflt) {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
}
const fresh = flags.has('--fresh');
const root = opt('root', path.join(REPO, '_demo-works'));
const work = opt('work', 'novel-e2e-demo');

const deps = { store: null, cfg: { worksRoot: root, novel: { typesRoot: path.join(root, '.types') } } };

// ── demo 种子 ───────────────────────────────────────────────────────────
const CH1 = '第1章 初露锋芒\n\n少年负笈出山门，身后是终年不化的雪。\n\n袖中那张残页被他捏出了褶皱。\n\n「三年之后，山门见。」';
const CH2 = '第2章 再起波澜\n\n山门外的渡船比想象中更挤。\n\n老船夫看了他一眼，没说话。';
const JIA = '第1章 初露锋芒\n\n清晨的山门还浸在薄雾里，少年已经站在石阶下。\n\n他把行囊甩上肩，回头望了一眼雪线未尽的主峰。\n\n「走了。」';
const YI = '第1章 初露锋芒\n\n雪停了。\n\n少年踩着没到脚踝的积雪一步步往下走，鞋底打滑，他也不急。\n\n山道上只他一个人。';
const CARD = { 姓名: '陈拾', 别称: '小拾', 身份: '山门弟子', 外貌: '十七八岁，眉眼干净，穿洗得发白的青衫' };
const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function seed(bookDir) {
  if (fs.existsSync(bookDir)) {
    if (!fresh) throw new Error(`${bookDir} 已存在；要重建请显式加 --fresh（防误删真书）`);
    fs.rmSync(bookDir, { recursive: true, force: true });
  }
  const st = path.join(bookDir, '.dsh-novel-studio');
  fs.mkdirSync(path.join(st, '候选稿', '第1章'), { recursive: true });
  fs.mkdirSync(path.join(bookDir, '人物'), { recursive: true });
  fs.writeFileSync(path.join(bookDir, '第1章 初露锋芒.txt'), CH1);
  fs.writeFileSync(path.join(bookDir, '第2章 再起波澜.txt'), CH2);
  fs.writeFileSync(path.join(bookDir, '人物', '陈拾.json'), JSON.stringify(CARD, null, 2));
  fs.writeFileSync(path.join(st, '候选稿', '第1章', '甲稿.txt'), JIA);
  fs.writeFileSync(path.join(st, '候选稿', '第1章', '乙稿.txt'), YI);
  return bookDir;
}

// ── 步骤执行器 ──────────────────────────────────────────────────────────
const failures = [];
async function step(label, body, show) {
  try {
    const v = await novelApi(body, deps);
    const line = show ? show(v) : JSON.stringify(v);
    console.log(`  ✔ ${label} — ${String(line).slice(0, 160)}`);
    return v;
  } catch (e) {
    failures.push(label);
    console.error(`  ✘ ${label} — ${e.message}`);
    return null;
  }
}

// ── call：通用透传 ─────────────────────────────────────────────────────
if (cmd === 'call') {
  const raw = argv.find((a) => !a.startsWith('--'));
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    console.error('call 需要一个 JSON body，例如：call \'{"a":"chapter.list","work":"novel-e2e-demo"}\'');
    process.exit(2);
  }
  try {
    const v = await novelApi(body, deps);
    console.log(JSON.stringify(v, null, 2));
  } catch (e) {
    console.error('✘ ' + e.message);
    process.exit(1);
  }
  process.exit(0);
}

// ── demo：端到端 ────────────────────────────────────────────────────────
console.log(`◆ 小说线端到端演示  work=${work}  root=${root}`);
const bookDir = seed(path.join(root, work));
console.log(`  种子书已落盘：${bookDir}\n`);

console.log('〔1〕看板与章节');
await step('state', { a: 'state', work }, (v) => `作品根=${v.projectDir || v.root || '?'}`);
await step('chapter.list', { a: 'chapter.list', work }, (v) => `${v.chapters.length} 章（${v.totals && v.totals.chars != null ? v.totals.chars + ' 字' : '—'}）：${v.chapters.map((c) => (c.title || '').slice(0, 12)).join(' / ')}`);
await step('chapter.get(1)', { a: 'chapter.get', work, chapter: 1 }, (v) => `${v.chars} 字，首行「${(v.text || '').split('\n')[0]}」`);
await step('chapter.save(2)★写前备份', { a: 'chapter.save', work, chapter: 2, text: '第2章 再起波澜\n\n改后的正文：船离岸时，天还没亮。' }, (v) => `${v.chars} 字，备份=${v.backup || '—'}`);

console.log('\n〔2〕候选稿抽卡（drafts）');
await step('drafts.list', { a: 'drafts.list', work }, (v) => `${v.totalFiles} 份候选：${v.groups.map((g) => `第${g.chapter}章×${g.items.length}`).join('，')}`);
const jia = await step('draft.read(甲稿)', { a: 'draft.read', work, chapter: 1, name: '甲稿.txt' }, (v) => `${v.segments.length} 段 / ${v.chars} 字`);
await step('draft.mark(甲稿#0 👍)', { a: 'draft.mark', work, chapter: 1, name: '甲稿.txt', index: 0, mark: 'good' }, (v) => `good=${v.goodCount} bad=${v.badCount}`);
await step('draft.pick(甲稿#1)★首勾迁移老👍', { a: 'draft.pick', work, chapter: 1, name: '甲稿.txt', index: 1, picked: true }, (v) => `勾选 ${v.count} 段 ${JSON.stringify(v.segPicks)}`);
await step('draft.pick(乙稿#0)', { a: 'draft.pick', work, chapter: 1, name: '乙稿.txt', index: 0, picked: true }, (v) => `勾选 ${v.count} 段`);

console.log('\n〔3〕合稿（确定性拼接，绝不模型补写）');
const merged = await step('draft.merge(第1章)', { a: 'draft.merge', work, chapter: 1 }, (v) => `${v.picked} 段 → ${v.chars} 字${v.created ? '（新章）' : '（写回原文件）'}，备份=${v.backup ? '有' : '无'}`);
await step('chapter.get(1) 合稿后', { a: 'chapter.get', work, chapter: 1 }, (v) => `${v.chars} 字，跨稿过渡标记=${(v.text || '').includes('此处需过渡')}`);
if (merged) {
  const copy = path.join(path.join(bookDir, '.dsh-novel-studio'), '候选稿', '第1章', '定稿候选', '第1章-合并稿.txt');
  console.log(`  · 定稿候选副本：${fs.existsSync(copy) ? '已留' : '缺!'} ${copy}`);
}

console.log('\n〔4〕剧情总结 / 立绘 / 书库');
await step('chapter.summary(1) 写', { a: 'chapter.summary', work, chapter: 1, text: '少年离山门，残页埋线（第1章）。' }, (v) => `${v.chars} 字，备份=${v.backup || '无'}`);
await step('chapter.summary(1) 读', { a: 'chapter.summary', work, chapter: 1 }, (v) => v.exists ? `「${(v.text || '').slice(0, 24)}…」` : '不存在');
await step('portraits.list(陈拾卡) 初', { a: 'portraits.list', work, path: '人物/陈拾.json' }, (v) => `${v.items.length} 张立绘（卡片「${v.field}」字段）`);
await step('portraits.save(陈拾·正面)', { a: 'portraits.save', work, path: '人物/陈拾.json', name: '正面', data: PNG_1PX }, (v) => v.file || v.path || JSON.stringify(v).slice(0, 60));
await step('portraits.list(陈拾卡) 后', { a: 'portraits.list', work, path: '人物/陈拾.json' }, (v) => `${v.items.length} 张立绘：${v.items.map((i) => i.name || i.file || '?').join('，')}`);
await step('files.list(书库)', { a: 'files.list', work }, (v) => `${v.files.length} 个设定/人物/剧情文件`);

console.log(`\n${failures.length === 0 ? '✔ 演示全绿' : `✘ 失败 ${failures.length} 步：${failures.join('；')}`}`);
console.log(`  书目录：${bookDir}`);
process.exit(failures.length === 0 ? 0 : 1);