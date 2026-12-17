/**
 * content-company — novel 插图链（P2 Phase 1 内收试点，设计稿 docs/P2-design.md D1–D8）。
 *
 * 三个动作（签名 handler(body, deps)，与 lib/novel/api.js 的 ACTIONS 分发约定一致）：
 *   portraits.list   读一张人物卡的立绘清单（只回卡片「立绘」字段点到的那几张）
 *   portraits.save   挂一张图（dataURL → 写入 人物/立绘/，卡片「立绘」字段自动追加，写卡前先备份）
 *   portraits.delete ★删除即备份：移进 <stateDir>/备份/立绘/，不是真删，误删能拿回来
 *
 * 内收来源：dsh-novel-workbench lib/server/api.js:3619-3801（portraitsList/Add/Remove）。
 * 与 WB 的差异（内收裁定）：
 *   1. WB 用 ensureProject() 的全局「当前作品」；这里按 body.work 经 works.novelCx
 *      解析 projectDir/stateDir（works 行 projectDir 字段 → worksRoot/<id> 两级回落）。
 *   2. WB 返回值带 ok:true（自己的 RPC 壳）；company 的路由外壳（index.js route()）
 *      负责 {ok,value} 包装，所以这里只回裸值、错误一律 throw Error（外壳转 400）。
 *   3. 动作改名对齐设计稿口径：portraits.add → portraits.save，portraits.remove → portraits.delete。
 *   4. 写卡走 core/text.js 的 enqueueWrite 串行队列（连点挂图不踩半写文件）；
 *      WB 的 portraitWriteCard 备份语义原样保留（stateDir/备份/<rel> <stamp>.json）。
 *
 * 图片走 dataURL（body.data = 'data:<mime>;base64,…'）：插件只有一个 RPC 端点，
 * 不另开静态路由；单张图几 MB，本地读一次够用（沿用 WB 的裁定，api.js:3616-3617）。
 */
import { join, dirname, basename, extname, relative, isAbsolute } from 'node:path';
import { mkdir, writeFile, readFile, readdir, rename } from 'node:fs/promises';

import { novelCx } from './works.js';
import { readTextSafe, statSafe, enqueueWrite } from './core/text.js';

/** 允许的立绘扩展名与 mime 对照（与 WB api.js:3619-3627 一致）。 */
const PORTRAIT_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'];
const PORTRAIT_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};
/** 单张图上限（与 WB 一致：12MB）。 */
const MAX_BYTES = 12 * 1024 * 1024;

/** 时间戳（文件名安全）：2026-12-18T02-40-00。与 WB server/context.js:62 同款。 */
const stampNow = () => new Date().toISOString().replace(/[:.]/gu, '-').slice(0, 19);

/** 去掉文件名里的危险字符（路径分隔符/通配/空白）。与 WB api.js:3741 同款。 */
const sanitizeName = (s) => String(s).replace(/[\\/:*?"<>|\s]+/gu, '');

/**
 * 角色卡路径校验：必须在作品目录里，且是 .json，且存在。
 * 对应 WB api.js:3630-3641 的 cardTargetOf（ensureProject 换成 cx）。
 */
async function cardTargetOf(cx, raw) {
  const p = String(raw === undefined || raw === null ? '' : raw).trim();
  if (p === '') throw new Error('要指定角色卡');
  const full = isAbsolute(p) ? p : join(cx.projectDir, p);
  const rel = relative(cx.projectDir, full);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) throw new Error('只能操作作品目录里的文件');
  if (extname(full).toLowerCase() !== '.json') throw new Error('角色卡是 .json 文件');
  const info = await statSafe(full);
  if (!info.exists) throw new Error('角色卡不存在：' + rel);
  return { full, rel };
}

/** 立绘目录 = 卡片同级的 立绘/（WB api.js:3643）。 */
const portraitDirOf = (cardFull) => join(dirname(cardFull), '立绘');

/** 读角色卡 JSON；坏文件/非对象都抛人话。对应 WB api.js:3645-3655。 */
async function portraitCardJson(full) {
  const text = await readTextSafe(full);
  let v = null;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error('这张卡不是合法 JSON，先修好再挂图');
  }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('角色卡应该是一个 JSON 对象');
  return v;
}

/**
 * 写回卡片：先备份到 <stateDir>/备份/，再进串行队列写，避免连点挂图踩到半写文件。
 * 对应 WB api.js:3658-3665 的 portraitWriteCard；返回备份路径。
 */
async function portraitWriteCard(cx, full, rel, card) {
  const bakDir = join(cx.stateDir, '备份');
  await mkdir(bakDir, { recursive: true });
  const bak = join(bakDir, rel.replace(/[\\/]/gu, '_') + ' ' + stampNow() + '.json');
  await writeFile(bak, await readTextSafe(full), 'utf8');
  await enqueueWrite(full, () => writeFile(full, JSON.stringify(card, null, 2) + '\n', 'utf8'));
  return bak;
}

/**
 * 立绘目录里的图片清单（含 dataUrl，客户端直接 <img src> 用）。
 * 单张读失败不影响其它（WB api.js:3667-3689）。
 */
async function portraitItemsOf(dir) {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const low = extname(e.name).toLowerCase();
    if (!PORTRAIT_EXT.includes(low)) continue;
    try {
      const buf = await readFile(join(dir, e.name));
      const mime = PORTRAIT_MIME[low] || 'image/png';
      out.push({ file: e.name, bytes: buf.length, mime, dataUrl: 'data:' + mime + ';base64,' + buf.toString('base64') });
    } catch {
      /* 单张读失败不影响其它 */
    }
  }
  out.sort((a, b) => a.file.localeCompare(b.file, 'zh'));
  return out;
}

/** 卡片「立绘」字段：以；分隔，允许每段后面带括号说明（WB api.js:3692-3696）。 */
const portraitFieldParts = (card) =>
  (typeof card.立绘 === 'string' ? card.立绘 : '')
    .split(/[；;]/u)
    .map((s) => s.trim())
    .filter((s) => s !== '');

/**
 * 这张卡点到的图 ＋ 目录里没挂上的图数。
 * 立绘目录常是一个角色一张卡共用（WB api.js:3704-3706 注释），
 * 所以「这张卡的图」= 卡片「立绘」字段里点到的那几张，而不是目录里的全部。
 */
function pickMine(all, parts) {
  const mine = all.filter((it) => parts.some((s) => s.includes(it.file)));
  return { mine, othersCount: all.length - mine.length };
}

// ════════════════════════════════════════════════════════════════════════
// 动作
// ════════════════════════════════════════════════════════════════════════

/** portraits.list：{path} → 卡片信息 + 这张卡的立绘清单。 */
async function portraitsList(body, deps) {
  const cx = await novelCx(deps, body.work);
  const { full, rel } = await cardTargetOf(cx, body.path);
  const dir = portraitDirOf(full);
  const card = await portraitCardJson(full);
  const all = await portraitItemsOf(dir);
  const parts = portraitFieldParts(card);
  const { mine, othersCount } = pickMine(all, parts);
  return {
    rel,
    card: basename(full),
    name: String(card.姓名 === undefined || card.姓名 === null ? basename(full, extname(full)) : card.姓名),
    dir: relative(cx.projectDir, dir).replace(/[\\/]/gu, '/'),
    field: parts.join('；'),
    items: mine,
    othersCount,
  };
}

/**
 * portraits.save：{path, name, data} 挂一张图。
 * data 必须是 dataURL；扩展名以 name 的优先、否则按 mime 推；同名自动 -2/-3 去重。
 * 写完把 立绘/<file> 追加进卡片「立绘」字段（写卡前备份）。对应 WB portraitsAdd（api.js:3719-3768）。
 */
async function portraitsSave(body, deps) {
  const cx = await novelCx(deps, body.work);
  const { full, rel } = await cardTargetOf(cx, body.path);
  const data = String(body.data === undefined || body.data === null ? '' : body.data);
  const m = /^data:([^;,]+);base64,(.+)$/u.exec(data);
  if (m === null) throw new Error('图片数据不合法（要 dataURL）');
  const mime = String(m[1]).toLowerCase();
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length === 0) throw new Error('图片是空的');
  if (buf.length > MAX_BYTES) throw new Error('图片太大（上限 12MB）');
  const byMime = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/avif': '.avif',
  };
  const nameExt = extname(String(body.name === undefined ? '' : body.name)).toLowerCase();
  const outExt = PORTRAIT_EXT.includes(nameExt) ? nameExt : byMime[mime] || '';
  if (outExt === '') throw new Error('只支持 png / jpg / webp / gif / avif');

  const card = await portraitCardJson(full);
  const who = String(card.姓名 === undefined || card.姓名 === null ? '' : card.姓名).trim();
  const baseWho = sanitizeName(who === '' ? basename(full, extname(full)) : who);
  const rawName = sanitizeName(
    basename(String(body.name === undefined ? '' : body.name)).replace(/\.[^.]+$/u, ''),
  );
  const dir = portraitDirOf(full);
  await mkdir(dir, { recursive: true });

  // 命名：<角色>-<原名><ext>，同名递增 -2/-3…（WB api.js:3748-3756）
  let file = baseWho + '-' + (rawName === '' ? '立绘' : rawName) + outExt;
  let n = 2;
  for (;;) {
    const info = await statSafe(join(dir, file));
    if (!info.exists) break;
    file = baseWho + '-' + (rawName === '' ? '立绘' : rawName) + '-' + String(n) + outExt;
    n += 1;
    if (n > 999) throw new Error('同名图片太多了，先清一清');
  }
  await writeFile(join(dir, file), buf);

  const relPic = '立绘/' + file;
  const parts = portraitFieldParts(card);
  if (!parts.some((s) => s.includes(file))) parts.push(relPic);
  card.立绘 = parts.join('；');
  const backup = await portraitWriteCard(cx, full, rel, card);

  const all = await portraitItemsOf(dir);
  const { mine, othersCount } = pickMine(all, portraitFieldParts(card));
  return { file, rel: relPic, backup, items: mine, othersCount };
}

/**
 * portraits.delete：{path, file} 删一张图。
 * ★删除即备份：不是真删，rename 进 <stateDir>/备份/立绘/<名> <stamp><ext>，误删能拿回来。
 * 同时把这张图从卡片「立绘」字段里摘掉（写卡前备份）。对应 WB portraitsRemove（api.js:3770-3801）。
 */
async function portraitsDelete(body, deps) {
  const cx = await novelCx(deps, body.work);
  const { full, rel } = await cardTargetOf(cx, body.path);
  // ★加固（比 WB 更严）：在 basename 之前查原始串——basename('../x.png') 会剥成 'x.png'，
  // 之后才查 '..' 就永远防不住带路径符的输入（WB portraitsRemove 同款顺序的漏洞）。
  const rawFile = String(body.file === undefined || body.file === null ? '' : body.file);
  if (rawFile.includes('..')) throw new Error('文件名不合法');
  const file = basename(rawFile);
  if (file === '') throw new Error('要指定删哪张图');
  if (!PORTRAIT_EXT.includes(extname(file).toLowerCase())) throw new Error('只能删图片');
  const dir = portraitDirOf(full);
  const target = join(dir, file);
  const back = relative(dir, target);
  if (back === '' || back.startsWith('..') || isAbsolute(back)) throw new Error('只能删 立绘/ 里的图');
  const info = await statSafe(target);
  if (!info.exists) throw new Error('这张图已经不在了：' + file);

  // 不是真删：移进 备份/立绘/，误删能拿回来
  const bakDir = join(cx.stateDir, '备份', '立绘');
  await mkdir(bakDir, { recursive: true });
  const stamp = stampNow().replace(/[\\/:*?"<>|\s]+/gu, '-');
  const bakName = basename(file, extname(file)) + ' ' + stamp + extname(file);
  await rename(target, join(bakDir, bakName));

  const card = await portraitCardJson(full);
  if (typeof card.立绘 === 'string') {
    card.立绘 = portraitFieldParts(card)
      .filter((s) => !s.includes(file))
      .join('；');
    await portraitWriteCard(cx, full, rel, card);
  }
  const all = await portraitItemsOf(dir);
  const { mine, othersCount } = pickMine(all, portraitFieldParts(card));
  return { file, backup: join(bakDir, bakName), items: mine, othersCount };
}

/**
 * 插图链动作表。集成方式（由 lead 收口，本文件不动 api.js）：
 *   import { portraitsActions } from './novel/portraits.js';
 *   const ACTIONS = { state: novelState, ...portraitsActions };
 */
export const portraitsActions = {
  'portraits.list': portraitsList,
  'portraits.save': portraitsSave,
  'portraits.delete': portraitsDelete,
};

export { portraitsList, portraitsSave, portraitsDelete };