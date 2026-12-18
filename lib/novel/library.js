/**
 * content-company — 小说工坊·成品书库簇（P2 Phase 4 内收，自 dsh-novel-workbench）。
 *
 * 范围（33 动作里落地 28 个；动作名与 workbench 逐字一致，D8）：
 *   P0 · files 组   files.list / files.checklist / files.dirs / files.bind / files.move
 *   P0 · file 组    file.read / file.save / file.create / file.delete / file.append
 *   P0 · dir 组     dir.list / dir.discover / dir.candidateOf
 *   P0 · rules 组   rules.get / save / reset / delete / restore / purge / purgeAll（core/rules.js 薄包装）
 *   P1 · learn 存储层  learn.import(.txt) / uploadBegin / uploadChunk / uploadFinish
 *                     learn.setMeta / get / list / delete（存储＋展示，库存 §六「缓编排」口径）
 *
 * 与 workbench 的差异（沿用 chapters.js / portraits.js 头注的裁定）：
 * 1. 作品解析：workbench 全局单作品 ensureProject()；这里 body.work 经 works.js#novelCx
 *    解析（works 行 projectDir → worksRoot 回落），多作品模型，无「当前书」状态。
 * 2. 返回裸值，不带 ok:true——index.js 的 route 外壳负责成包与 400。
 * 3. 落盘一律 enqueueWrite 排队＋writeAtomic 原子写；备份/回收站撞名追加 -2/-3，
 *    旧文件永不覆盖（portraits/chapters 加固先例）。
 * 4. 加固：file.delete 拒绝路径分隔符（防 '../..' 注入）；learn 的 taskId 过白名单
 *    （防 rm -rf 目录穿越——workbench 此处无校验，不照抄）。
 *
 * 有意不内收（缺口，交付报告列明）：
 * - book.switch：D3 废除（company 天然多作品，切书＝选作品，works.js:7 同口径）。
 * - work.create / work.init：设计 §3.4 并入 works/create，不属本簇。
 * - dir.browse / path.reveal：桌面 spawn 绑定；web 面板改用 works.projectDir 选择（库存 §5.2）。
 * - files.scan / file.classify：LLM 归类，P1+ 容量另做。
 * - learn.scan / digest / summarize / runAll：LLM 两阶段流水线（库存 §六「编排缓行」）。
 * - learn.crossAnalyze / crossList / crossGet：跨书分析，库存建议缓收（P3）。
 *
 * learn 目录缺省 ~/.dsh/novel-learn（D1 豁免：用户级跨作品）；测试经 deps.cfg.novel.learnRoot
 * 注入临时目录。docx/epub 解析器（novel-import.js）未内联，learn.import 只收 .txt，
 * 其余格式报人话。
 */

import { homedir } from 'node:os';
import { dirname, basename, isAbsolute, join, normalize, sep } from 'node:path';
import { mkdir, readdir, realpath, rename, rm, stat } from 'node:fs/promises';

import { novelCx } from './works.js';
import { loadAll } from '../store.js';
import { enqueueWrite, readJsonSafe, readTextSafe, writeAtomic } from './core/text.js';
import {
  DEFAULT_RULES,
  activeCount,
  deleteRule,
  mustDo,
  mustNot,
  purgeAllRules,
  purgeRule,
  readRules,
  restoreRule,
  rulesBlock,
  writeRules,
} from './core/rules.js';
import { readWorkspace, stateDirOf } from './core/workspace.js';

// ---------------------------------------------------------------------------
// 共用小工具（与 workbench lib/server/context.js:176 同款；chapters.js 亦自备一份）
// ---------------------------------------------------------------------------

/**
 * 原始 stat：不存在/读不到回 null。
 * 为什么不用 core/text.js 的 statSafe：它回 {exists, bytes, mtime}（永不回 null、
 * 不区分文件/目录），适合「显示字节数」；本模块要按 node fs.stat 契约判
 * isFile()/isDirectory()，必须用原始 stat。
 */
async function statInfo(full) {
  try {
    return await stat(full);
  } catch {
    return null;
  }
}

const EDITABLE_EXT = ['.md', '.txt', '.json'];
const MAX_TEXT_BYTES = 4 * 1024 * 1024; // 文件单文本上限 4MB（与 workbench 同）
const FILE_MAP_NAME = '文件归属.json'; // 与 workbench api.js:2645 同名
const TRASH_DIR = '回收站';
const TRASH_SUB = '设定文件';
const TRASH_INDEX = '索引.json';

/** 时间戳（同 chapters.js:34）：2026-10-21 02:48:31 → 2026-10-21T02-48-31。 */
const stampNow = () => new Date().toISOString().replace(/[:.]/gu, '-').slice(0, 19);

/** 列目录（按扩展名过滤），回 [{name, path, bytes, mtime}]（workbench context.js:176 同款）。 */
async function listFiles(dir, exts) {
  const out = [];
  let names;
  try {
    names = await readdirNames(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    if (name.startsWith('.')) continue;
    if (exts.length > 0 && !exts.includes(extOf(name))) continue;
    const full = join(dir, name);
    const st = await statInfo(full);
    if (st === null || !st.isFile()) continue;
    out.push({ name, path: full, bytes: st.size, mtime: st.mtimeMs });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
}

/** 目录项名字（不解析 stat）——listFiles 里先拿名字再逐个 stat。 */
async function readdirNames(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => e.name);
}

function extOf(name) {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot).toLowerCase();
}

// ---------------------------------------------------------------------------
// 路径安全：file.* 只认作品目录内的 .md/.txt/.json
// ---------------------------------------------------------------------------

/** 把 body.path 解析成作品目录内的真实文件路径；越界/非文本文件一律抛错。 */
async function projectTarget(cx, raw) {
  if (typeof raw !== 'string' || raw.trim() === '') throw new Error('要指定文件');
  const full = normalize(isAbsolute(raw) ? raw : join(cx.projectDir, raw));
  const root = cx.projectDir;
  if (full !== root && !full.startsWith(root + sep)) throw new Error('只能读写作品目录里的文件');
  const ext = extOf(full);
  if (!EDITABLE_EXT.includes(ext)) throw new Error('只能读写 .md / .txt / .json 文件');
  return full;
}

/** 新建文件的路径校验：作品目录内、合法扩展、不在隐藏目录（workbench normalizeNewPath 口径）。 */
function normalizeNewPath(cx, raw) {
  if (typeof raw !== 'string' || raw.trim() === '') throw new Error('要填文件名');
  const full = normalize(isAbsolute(raw) ? raw : join(cx.projectDir, raw));
  const root = cx.projectDir;
  if (full !== root && !full.startsWith(root + sep)) throw new Error('只能读写作品目录里的文件');
  const rel = full.slice(root.length + 1);
  if (rel.split(/[\\/]/u).some((part) => part.startsWith('.'))) throw new Error('不能建在隐藏目录里');
  if (!EDITABLE_EXT.includes(extOf(full))) throw new Error('只能建 .md / .txt / .json 文件');
  return full;
}

// ---------------------------------------------------------------------------
// 备份 / 文件归属 / 回收站索引
// ---------------------------------------------------------------------------

/** 备份（同 chapters.js#backupTo 惯例）：撞名在扩展名前追加 -2/-3，旧备份永不覆盖。 */
async function backupTo(cx, name, text) {
  const dir = join(cx.stateDir, '备份');
  await mkdir(dir, { recursive: true });
  let bak = join(dir, name);
  const st0 = await statInfo(bak);
  if (st0 !== null && st0.isFile()) {
    const dot = name.lastIndexOf('.');
    const stem = dot === -1 ? name : name.slice(0, dot);
    const ext = dot === -1 ? '' : name.slice(dot);
    let n = 2;
    for (;;) {
      bak = join(dir, `${stem}-${n}${ext}`);
      const st = await statInfo(bak);
      if (st === null || !st.isFile()) break;
      n += 1;
      if (n > 999) throw new Error('备份太多了，先清一清');
    }
  }
  await writeAtomic(bak, text);
  return bak;
}

function fileMapPath(cx) {
  return join(cx.stateDir, FILE_MAP_NAME);
}

async function readFileMap(cx) {
  const parsed = await readJsonSafe(fileMapPath(cx));
  return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
}

async function writeFileMap(cx, map) {
  await enqueueWrite(fileMapPath(cx), () => writeAtomic(fileMapPath(cx), JSON.stringify(map, null, 2)));
}

function trashDirOf(cx) {
  return join(cx.projectDir, TRASH_DIR, TRASH_SUB);
}

function trashIndexPath(cx) {
  return join(trashDirOf(cx), TRASH_INDEX);
}

async function readTrashIndex(cx) {
  const parsed = await readJsonSafe(trashIndexPath(cx));
  return Array.isArray(parsed) ? parsed : [];
}

async function writeTrashIndex(cx, entries) {
  const dir = trashDirOf(cx);
  await mkdir(dir, { recursive: true });
  await writeAtomic(trashIndexPath(cx), JSON.stringify(entries, null, 2));
}

// ---------------------------------------------------------------------------
// files 组
// ---------------------------------------------------------------------------

/** files.list —— 根目录 .md ＋ 设定/人物/剧情 的 .md/.json（workbench filesList）。 */
export async function filesList(body, deps) {
  const cx = await novelCx(deps, body.work);
  const root = join(cx.projectDir, '设定');
  const people = join(cx.projectDir, '人物');
  const plot = join(cx.projectDir, '剧情');
  const files = [
    ...(await listFiles(cx.projectDir, ['.md'])),
    ...(await listFiles(root, ['.md', '.json'])),
    ...(await listFiles(people, ['.md', '.json'])),
    ...(await listFiles(plot, ['.md', '.json'])),
  ];
  return { work: body.work, projectDir: cx.projectDir, files };
}

/**
 * files.checklist —— 开工前清单：每项指认「已定稿的那份」或给出建议位置（workbench 算法）。
 * CHECK_SPEC 数据与 workbench api.js:3140-3178 逐字一致；realKey 用 realpath 防 junction 重复计数。
 */
const CHECK_SPEC = [
  { key: '大纲', def: '大纲.md', alts: ['设定/大纲.md', '设定/00-大纲.md', '设定/全书大纲.md', '设定/大纲/大纲.md'], note: '全书章节骨架，剧情体检和开新章都要读它' },
  { key: '细纲', def: '细纲/', multi: true, match: /细纲/u, alts: ['设定/细纲/'], createHint: { dir: '', name: '细纲.md' }, note: '分卷或分章的细写提纲，写具体某一章时参考' },
  { key: '立项', def: '设定/立项.md', alts: ['立项.md', '设定/设定案.md'], note: '这本书要写什么、写给谁' },
  { key: '世界观', def: '设定/世界观.md', alts: ['世界观.md', '设定/世界观设定.md', '设定/世界观设定集.md'], note: '兽人形态、势力、地点、规则' },
  { key: '人物设定', def: '设定/人物设定.md', alts: ['人物设定.md', '设定/人物.md', '设定/人物总表.md'], note: '人物总表和关系' },
  { key: '写作口径', def: '设定/_口径.md', alts: ['设定/口径.md', '口径.md', '设定/写作口径.md'], note: '称呼表、学派、时间线、写法' },
  { key: '道具与台账', def: '设定/道具与增益台账.md', alts: ['设定/道具与台账.md', '道具与增益台账.md'], note: '道具、钱、账目' },
  { key: '项目说明', def: '说明.md', note: '这部作品怎么组织、目录约定，给接手的人看' },
  { key: '原始设定案', def: '设定/00-原始设定案.md', note: '最初的完整设定稿，后面改设定时回来对照' },
  { key: '角色卡', def: '人物/', alts: ['设定/人物/'], createHint: { dir: '人物', name: '' }, note: '一人一张卡，开新章只读用得到的人', multi: true },
  { key: '剧情总结', def: '剧情/', createHint: { dir: '剧情', name: '' }, note: '每写完一章写一份，写下一章时自动带进前情', multi: true },
];

async function realKey(p) {
  try {
    return (await realpath(p)).toLowerCase();
  } catch {
    return p.toLowerCase();
  }
}

export async function filesChecklist(body, deps) {
  const cx = await novelCx(deps, body.work);
  const root = cx.projectDir;
  const map = await readFileMap(cx);

  const items = [];
  const covered = new Set(); // realKey 集合（真实路径小写）
  const coveredMark = new Map(); // realKey → {size, head}（大小→前 200 字，同 workbench 签名）

  const mark = async (full, bytes) => {
    const key = await realKey(full);
    covered.add(key);
    let size = -1;
    let head = '';
    try {
      const st = await statInfo(full);
      size = st.isFile() ? st.size : -1;
      if (size >= 0) {
        const t = await readTextSafe(full);
        head = t.slice(0, 200);
      }
    } catch { /* 读不到就不记签名 */ }
    if (size >= 0) coveredMark.set(key, { size, head });
  };

  /** 同内容判断：大小相同且前 200 字相同（junction 重复的兜底，workbench looksSame）。 */
  const looksSame = async (full) => {
    const key = await realKey(full);
    const mine = coveredMark.get(key);
    if (!mine) return false;
    const st = await statInfo(full);
    if (st === null || !st.isFile() || st.size !== mine.size) return false;
    const t = await readTextSafe(full);
    return t.slice(0, 200) === mine.head;
  };

  const take = async (dirPath, exts) => {
    const files = await listFiles(dirPath, exts);
    return files.map((f) => ({ ...f, rel: f.path.slice(root.length + 1).replace(/\\/g, '/') }));
  };

  for (const spec of CHECK_SPEC) {
    if (spec.multi) {
      const exts = spec.key === '角色卡' ? ['.json'] : ['.md'];
      const dirs = [spec.def, ...(spec.alts || [])];
      const scanDirs = ['', '设定', '人物', '剧情'];
      const merged = [];
      for (const d of dirs) {
        merged.push(...(await take(join(root, d), exts)));
      }
      if (spec.match) {
        for (const d of scanDirs) {
          for (const f of await take(join(root, d), exts)) {
            if (spec.match.test(f.name)) merged.push(f);
          }
        }
      }
      // 去重（realKey）：已被前一项认领的文件（如 人物/主要人物列表.json 已算作「人物设定」）
      // 不再在「角色卡」重复出现——同一个文件只能归属一类。
      const list = [];
      const seen = new Set();
      for (const f of merged) {
        const key = await realKey(f.path);
        if (covered.has(key) || seen.has(key)) continue;
        seen.add(key);
        list.push(f);
      }
      if (spec.key === '剧情总结') {
        list.sort((a, b) => {
          const ca = Number(a.name.match(/(\d+)/u)?.[1] || 0);
          const cb = Number(b.name.match(/(\d+)/u)?.[1] || 0);
          return ca - cb || a.name.localeCompare(b.name, 'zh');
        });
      }
      for (const f of list) await mark(f.path, f.bytes);
      items.push({
        key: spec.key,
        note: spec.note,
        multi: true,
        files: list.map((f) => ({ rel: f.rel, name: f.name, bytes: f.bytes, mtime: f.mtime })),
        count: list.length,
      });
      continue;
    }

    // 单项类：绑定（文件归属.json）优先，其次默认位置与备选位置，第一个存在的算定稿
    const bound = Array.isArray(map[spec.key]) ? map[spec.key] : [];
    const candidates = [...bound, spec.def, ...(spec.alts || [])];
    let found = null;
    for (const rel of candidates) {
      const full = join(root, rel);
      const st = await statInfo(full);
      if (st !== null && st.isFile()) {
        found = rel;
        break;
      }
    }
    if (found) await mark(join(root, found), -1);
    items.push({
      key: spec.key,
      note: spec.note,
      multi: false,
      exists: found !== null,
      rel: found,
      candidates: candidates.filter((r) => r !== found),
      createHint: spec.createHint || { dir: dirname(found || spec.def), name: basename(found || spec.def) },
    });
  }

  // 未归类的文件：扫 根/设定/人物/剧情 的 .md/.json，已被认领（realKey 或同内容签名）的跳过
  const others = [];
  for (const d of ['', '设定', '人物', '剧情']) {
    for (const f of await take(join(root, d), ['.md', '.json'])) {
      if (covered.has(f.path.replace(/\\/g, '/').toLowerCase())) continue;
      if (await looksSame(f.path)) continue;
      others.push({ rel: f.rel, name: f.name, bytes: f.bytes, mtime: f.mtime });
    }
  }

  return { work: body.work, projectDir: root, items, others };
}

/** files.dirs —— 「新文件该放哪」的目录树（深度 2，跳过 . 与 _ 前缀）。 */
export async function filesDirs(body, deps) {
  const cx = await novelCx(deps, body.work);
  const walk = async (dir, prefix, depth) => {
    const out = [];
    let names;
    try {
      names = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
    } catch {
      return out;
    }
    for (const name of names.sort((a, b) => a.localeCompare(b, 'zh'))) {
      if (name.startsWith('.') || name.startsWith('_')) continue;
      const rel = prefix ? `${prefix}/${name}` : name;
      out.push(rel);
      if (depth > 1) out.push(...(await walk(join(dir, name), rel, depth - 1)));
    }
    return out;
  };
  const dirs = await walk(cx.projectDir, '', 2);
  return { work: body.work, projectDir: cx.projectDir, dirs };
}

/** files.bind —— 把文件归到某个类别（写 文件归属.json；files.scan 的 LLM 未内收，手工归类走这里）。 */
export async function filesBind(body, deps) {
  const cx = await novelCx(deps, body.work);
  const assignments = body.assignments;
  if (assignments === null || typeof assignments !== 'object' || Array.isArray(assignments)) throw new Error('没有要保存的归属');
  const validKeys = new Set(CHECK_SPEC.map((s) => s.key));
  const map = await readFileMap(cx);
  let saved = 0;
  for (const [key, list] of Object.entries(assignments)) {
    if (!validKeys.has(key)) continue;
    if (!Array.isArray(list)) continue;
    const clean = [...new Set(list.filter((r) => typeof r === 'string' && r.trim() !== ''))];
    map[key] = clean;
    saved += 1;
  }
  if (saved === 0) throw new Error('没有有效的归属');
  await writeFileMap(cx, map);
  return { saved, map };
}

/** files.move —— 把一个文件从一个类别挪到另一个类别（只改 文件归属.json，不动磁盘文件）。 */
export async function filesMove(body, deps) {
  const cx = await novelCx(deps, body.work);
  const key = typeof body.key === 'string' ? body.key.trim() : '';
  const rel = typeof body.rel === 'string' ? body.rel.trim() : '';
  const to = typeof body.to === 'string' ? body.to.trim() : '';
  if (key === '') throw new Error('要指定从哪个类别移出');
  if (rel === '') throw new Error('要指定文件路径');
  if (to === '') throw new Error('要指定移到哪个类别');
  const validKeys = new Set(CHECK_SPEC.map((s) => s.key));
  if (!validKeys.has(key)) throw new Error(`没有这个类别：${key}`);
  if (!validKeys.has(to)) throw new Error(`没有这个类别：${to}`);
  const map = await readFileMap(cx);
  const fromList = Array.isArray(map[key]) ? map[key] : [];
  if (!fromList.includes(rel)) throw new Error(`${key} 里没有这个文件：${rel}`);
  map[key] = fromList.filter((r) => r !== rel);
  const toList = Array.isArray(map[to]) ? map[to] : [];
  if (!toList.includes(rel)) map[to] = [...toList, rel];
  await writeFileMap(cx, map);
  return { from: key, to, rel, map };
}

// ---------------------------------------------------------------------------
// file 组
// ---------------------------------------------------------------------------

/** file.read —— 读作品目录里的一个文本文件。 */
export async function fileRead(body, deps) {
  const cx = await novelCx(deps, body.work);
  const full = await projectTarget(cx, body.path);
  const st = await statInfo(full);
  if (st === null || !st.isFile()) throw new Error(`文件不存在：${body.path}`);
  if (st.size > MAX_TEXT_BYTES) throw new Error('文件太大（上限 4MB）');
  const text = await readTextSafe(full);
  return { work: body.work, path: body.path, text, bytes: st.size };
}

/**
 * file.save —— 写文本文件，旧内容先备份（备份名=扁平化路径＋时间戳；撞名追加 -2）。
 * 后缀规则与 workbench 一致：.json 备成 .json，其余一律备成 .md（含 .txt——workbench 怪癖，D8 不改）。
 */
export async function fileSave(body, deps) {
  const cx = await novelCx(deps, body.work);
  const full = await projectTarget(cx, body.path);
  const text = typeof body.text === 'string' ? body.text : null;
  if (text === null) throw new Error('内容必须是字符串');
  const st = await statInfo(full);
  if (st !== null && st.isFile() && st.size > MAX_TEXT_BYTES) throw new Error('文件太大（上限 4MB）');
  const rel = full.slice(cx.projectDir.length + 1).replace(/\\/g, '/');
  if (st !== null && st.isFile()) {
    const old = await readTextSafe(full);
    const bakName = `${rel.replace(/[\\/]/gu, '_')} ${stampNow()}${extOf(full) === '.json' ? '.json' : '.md'}`;
    await backupTo(cx, bakName, old);
  }
  await mkdir(dirname(full), { recursive: true });
  await enqueueWrite(full, () => writeAtomic(full, text));
  return { work: body.work, path: body.path, saved: true, bytes: Buffer.byteLength(text, 'utf8') };
}

/** file.create —— 新建文本文件（父目录自动建；同名已存在拒绝）。 */
export async function fileCreate(body, deps) {
  const cx = await novelCx(deps, body.work);
  const full = normalizeNewPath(cx, body.path);
  const st = await statInfo(full);
  if (st !== null) throw new Error(`已经存在同名文件：${body.path}`);
  await mkdir(dirname(full), { recursive: true });
  const text = typeof body.text === 'string' ? body.text : '';
  await enqueueWrite(full, () => writeAtomic(full, text));
  return { work: body.work, path: body.path, created: true };
}

/** file.delete —— 删除移入回收站（回收站/设定文件/），索引.json 记原路径，并清文件归属。 */
export async function fileDelete(body, deps) {
  const cx = await novelCx(deps, body.work);
  const raw = typeof body.path === 'string' ? body.path : '';
  if (raw.trim() === '') throw new Error('要指定文件');
  // 加固：拒绝路径分隔符（portraits.delete 同款防注入），再按作品目录内解析
  if (raw.includes('/') || raw.includes('\\')) throw new Error('只能删作品目录里的文件');
  const full = normalize(join(cx.projectDir, raw));
  if (full === cx.projectDir || !full.startsWith(cx.projectDir + sep)) throw new Error('只能删作品目录里的文件');
  if (!EDITABLE_EXT.includes(extOf(full))) throw new Error('只能删 .md / .txt / .json 文件');
  const st = await statInfo(full);
  if (st === null || !st.isFile()) throw new Error(`文件不存在：${raw}`);

  const rel = full.slice(cx.projectDir.length + 1).replace(/\\/g, '/');
  const trashDir = trashDirOf(cx);
  await mkdir(trashDir, { recursive: true });
  const trashName = `${stampNow()} ${rel.replace(/[\\/]/gu, '_')}`;
  let trashPath = join(trashDir, trashName);
  const clash = await statInfo(trashPath);
  if (clash !== null) {
    for (let i = 2; i <= 999; i += 1) {
      trashPath = join(trashDir, `${trashName}-${i}`);
      const s = await statInfo(trashPath);
      if (s === null || !s.isFile()) break;
      if (i === 999) throw new Error('回收站太满了，先清一清');
    }
  }
  await rename(full, trashPath);

  const index = await readTrashIndex(cx);
  index.unshift({ rel, at: new Date().toISOString() });
  await writeTrashIndex(cx, index.slice(0, 200));

  // 清文件归属里的这条记录
  const map = await readFileMap(cx);
  let touched = false;
  for (const [key, list] of Object.entries(map)) {
    if (Array.isArray(list) && list.includes(rel)) {
      map[key] = list.filter((r) => r !== rel);
      touched = true;
    }
  }
  if (touched) await writeFileMap(cx, map);

  return { work: body.work, path: body.path, deleted: true, trash: rel };
}

/** file.append —— 追加一段文本到文件末尾（自动补空行分隔；旧内容先备份）。 */
export async function fileAppend(body, deps) {
  const cx = await novelCx(deps, body.work);
  const full = await projectTarget(cx, body.path);
  const text = typeof body.text === 'string' ? body.text : '';
  if (text.trim() === '') throw new Error('要追加的内容是空的');
  const st = await statInfo(full);
  if (st === null || !st.isFile()) throw new Error(`文件不存在：${body.path}`);
  const old = await readTextSafe(full);
  const rel = full.slice(cx.projectDir.length + 1).replace(/\\/g, '/');
  const bakName = `${rel.replace(/[\\/]/gu, '_')} ${stampNow()}${extOf(full) === '.json' ? '.json' : '.md'}`;
  await backupTo(cx, bakName, old);
  const sep$ = old.length === 0 ? '' : old.endsWith('\n') ? '\n' : '\n\n';
  const next = `${old}${sep$}${text}\n`;
  await enqueueWrite(full, () => writeAtomic(full, next));
  return { work: body.work, path: body.path, appended: true, bytes: Buffer.byteLength(next, 'utf8') };
}

// ---------------------------------------------------------------------------
// dir 组
// ---------------------------------------------------------------------------

/** 探一个目录像什么（workbench probeDir 口径）：像不像作品根、marks 内容类型。 */
async function probeDir(fullPath) {
  const name = basename(fullPath);
  const has = async (rel) => {
    const st = await statInfo(join(fullPath, rel));
    return st !== null;
  };
  const marks = [];
  const isProject = (await has('正文')) || (await has('剧情')) || (await has('设定')) || (await has('大纲.md'));
  if (await has('正文')) marks.push({ key: '正文', label: '正文（章节稿）' });
  if (await has('剧情')) marks.push({ key: '剧情', label: '剧情（总结/总结库）' });
  if (await has('设定')) marks.push({ key: '设定', label: '设定（世界观/人物/细纲）' });
  if (await has('人物')) marks.push({ key: '人物', label: '人物（角色卡）' });
  if (await has('大纲.md')) marks.push({ key: '大纲', label: '大纲.md' });
  return {
    path: fullPath,
    name,
    isProject,
    marks,
    isCandidate: /候选|抽卡|候选稿/u.test(name),
  };
}

/** 缺省浏览起点（多作品适配）：body.work → 作品父目录；否则 worksRoot → Documents → HOME。 */
async function defaultBrowseRoot(deps, body) {
  if (body.work !== undefined && body.work !== null && body.work !== '') {
    try {
      const cx = await novelCx(deps, body.work);
      return dirname(cx.projectDir);
    } catch { /* 作品解析失败就走通用回落 */ }
  }
  const cfg = deps && deps.cfg ? deps.cfg : {};
  if (typeof cfg.worksRoot === 'string' && cfg.worksRoot !== '') return cfg.worksRoot;
  const docs = join(homedir(), 'Documents');
  const st = await statInfo(docs);
  if (st !== null && st.isDirectory()) return docs;
  return homedir();
}

/** dir.list —— 列一个目录（像作品根给 marks；默认起点见 defaultBrowseRoot）。 */
export async function dirList(body, deps) {
  const raw = typeof body.path === 'string' && body.path.trim() !== '' ? body.path.trim() : null;
  let full;
  if (raw !== null) {
    full = normalize(isAbsolute(raw) ? raw : join(homedir(), raw));
  } else {
    full = await defaultBrowseRoot(deps, body);
  }
  const st = await statInfo(full);
  if (st === null || !st.isDirectory()) throw new Error(`读不到这个目录：${full}`);
  const probe = await probeDir(full);
  const items = [];
  try {
    const entries = await readdir(full, { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const child = join(full, e.name);
      const cst = await statInfo(child);
      if (cst === null) continue;
      items.push({ name: e.name, kind: e.isDirectory() ? 'dir' : 'file', bytes: cst.isFile() ? cst.size : 0 });
    }
  } catch { /* 读不了子项就给空表 */ }
  items.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'zh') : a.kind === 'dir' ? -1 : 1));
  return {
    path: full,
    name: probe.name,
    parent: dirname(full),
    isProject: probe.isProject,
    marks: probe.marks,
    self: { kind: probe.isProject ? 'project' : probe.isCandidate ? 'candidates' : 'other', kindLabel: probe.isProject ? '作品根' : probe.isCandidate ? '候选目录' : '普通目录' },
    items,
  };
}

/**
 * dir.discover —— 在文件系统里找作品根（深度 4、命中上限 60）。
 * 多作品适配：起点缺省 = 所有 works 行 projectDir 的父目录 ∪ cfg.worksRoot ∪ Documents；
 * current 标记 = 命中路径等于某 works 行的 projectDir。
 */
export async function dirDiscover(body, deps) {
  const depth = Number.isFinite(body.depth) && body.depth > 0 ? Math.min(Number(body.depth), 6) : 4;
  const cap = 60;
  const starts = [];
  const addStart = (p) => {
    if (typeof p === 'string' && p !== '' && !starts.includes(p)) starts.push(p);
  };
  if (typeof body.from === 'string' && body.from.trim() !== '') {
    addStart(normalize(isAbsolute(body.from) ? body.from : join(homedir(), body.from)));
  } else {
    // works 行的父目录（作品都落在某根下，兄弟书在同一层或下一层）
    try {
      const snap = await loadAll(deps.store);
      for (const row of snap.works || []) {
        if (typeof row.projectDir === 'string' && row.projectDir !== '') addStart(dirname(row.projectDir));
      }
    } catch { /* store 降级就不管作品行 */ }
    const cfg = deps && deps.cfg ? deps.cfg : {};
    if (typeof cfg.worksRoot === 'string' && cfg.worksRoot !== '') addStart(cfg.worksRoot);
    // 多作品适配：起点只来自 works 行与 worksRoot（不做 Documents/HOME 回落——
    // 那是 workbench 首次使用的桌面 UX；company 里作品都登记在 works 表，没登记就报错要路径）。
  }
  if (starts.length === 0) throw new Error('要指定作品目录');

  const currentDirs = new Set();
  try {
    const snap = await loadAll(deps.store);
    for (const row of snap.works || []) {
      if (typeof row.projectDir === 'string' && row.projectDir !== '') currentDirs.add(normalize(row.projectDir));
    }
  } catch { /* 忽略 */ }

  const found = [];
  let truncated = false;
  const walk = async (dir, level) => {
    if (truncated || level > depth) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const probe = await probeDir(dir);
    if (probe.isProject) {
      found.push({ path: dir, name: probe.name, marks: probe.marks, current: currentDirs.has(normalize(dir)) });
      if (found.length >= cap) {
        truncated = true;
        return;
      }
      return; // 作品根不再往下钻（兄弟书不会嵌在书里）
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || e.name.startsWith('_')) continue;
      await walk(join(dir, e.name), level + 1);
      if (truncated) return;
    }
  };
  for (const s of starts) await walk(s, 0);
  return { from: starts, found, truncated };
}

/** dir.candidateOf —— 一个作品目录的下一章候选位置（正文下一号；给抽卡簇用，入口在书库）。 */
export async function dirCandidateOf(body, deps) {
  const raw = typeof body.projectDir === 'string' ? body.projectDir.trim() : '';
  if (raw === '') throw new Error('要指定作品目录');
  const target = normalize(isAbsolute(raw) ? raw : join(homedir(), raw));
  const st = await statInfo(target);
  if (st === null || !st.isDirectory()) throw new Error(`读不到这个目录：${target}`);
  const probe = await probeDir(target);
  let nextChapter = 1;
  let chapterCount = 0;
  try {
    const ws = await readWorkspace(target, { name: probe.name, runsRoot: '' });
    chapterCount = Array.isArray(ws.chapters) ? ws.chapters.length : 0;
    nextChapter = chapterCount + 1;
  } catch { /* 读不出看板就当第 1 章 */ }
  return {
    projectDir: target,
    name: probe.name,
    candidateDir: join(target, stateDirOf(target), '候选稿', `第${nextChapter}章`),
    nextChapter,
    chapterCount,
  };
}

// ---------------------------------------------------------------------------
// rules 组（core/rules.js 薄包装；动作名与 workbench 逐字一致）
// ---------------------------------------------------------------------------

export async function rulesGet(body, deps) {
  const cx = await novelCx(deps, body.work);
  const state = await readRules(cx.projectDir);
  // core/rules.js 的 activeCount/mustDo/mustNot/rulesBlock 吃 items 数组，不是 store 对象
  return {
    work: body.work,
    items: state.items,
    trash: state.trash,
    fromDefaults: state.fromDefaults,
    defaults: DEFAULT_RULES,
    active: activeCount(state.items),
    mustDo: mustDo(state.items),
    mustNot: mustNot(state.items),
    block: rulesBlock(state.items),
  };
}

/**
 * core/rules.js 的 saveStore 直接写 <projectDir>/.dsh-novel-studio/指令.json，
 * 自己不建目录（workbench 里项目初始化时目录就在）。company 的书目录未必有
 * 状态目录，变更类动作前补建一次（路径口径同 core/rules.js pathOf——硬编码新名，
 * core 内联件，不改它）。
 */
async function ensureRulesDir(cx) {
  await mkdir(join(cx.projectDir, '.dsh-novel-studio'), { recursive: true });
}

export async function rulesSave(body, deps) {
  const cx = await novelCx(deps, body.work);
  if (!Array.isArray(body.items)) throw new Error('要保存的规则列表不是数组');
  await ensureRulesDir(cx);
  const items = await writeRules(cx.projectDir, body.items);
  return { work: body.work, items };
}

export async function rulesReset(body, deps) {
  const cx = await novelCx(deps, body.work);
  await ensureRulesDir(cx);
  const items = await writeRules(cx.projectDir, DEFAULT_RULES);
  return { work: body.work, items, fromDefaults: true };
}

export async function rulesDelete(body, deps) {
  const cx = await novelCx(deps, body.work);
  await ensureRulesDir(cx);
  const state = await deleteRule(cx.projectDir, body.id);
  return { work: body.work, items: state.items, trash: state.trash };
}

export async function rulesRestore(body, deps) {
  const cx = await novelCx(deps, body.work);
  await ensureRulesDir(cx);
  const state = await restoreRule(cx.projectDir, body.id);
  return { work: body.work, items: state.items, trash: state.trash };
}

export async function rulesPurge(body, deps) {
  const cx = await novelCx(deps, body.work);
  await ensureRulesDir(cx);
  const state = await purgeRule(cx.projectDir, body.id);
  return { work: body.work, items: state.items, trash: state.trash, purged: body.id };
}

export async function rulesPurgeAll(body, deps) {
  const cx = await novelCx(deps, body.work);
  await ensureRulesDir(cx);
  const state = await purgeAllRules(cx.projectDir);
  return { work: body.work, items: state.items, trash: state.trash, removed: state.removed };
}

// ---------------------------------------------------------------------------
// learn 存储层（P1；LLM 流水线 scan/digest/summarize/runAll 与跨书分析未内收）
// ---------------------------------------------------------------------------

/** learn 根：缺省 ~/.dsh/novel-learn（D1 豁免，用户级跨作品）；测试注入 deps.cfg.novel.learnRoot。 */
function learnRootOf(deps) {
  const cfg = deps && deps.cfg ? deps.cfg : {};
  const novel = cfg.novel && typeof cfg.novel === 'object' ? cfg.novel : {};
  if (typeof novel.learnRoot === 'string' && novel.learnRoot.trim() !== '') return novel.learnRoot;
  return join(homedir(), '.dsh', 'novel-learn');
}

/** taskId 白名单（加固：workbench 的 learn.delete 直接 join，有目录穿越风险，不照抄）。 */
function learnTaskId(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') throw new Error('要指定任务');
  const id = raw.trim();
  if (!/^[0-9A-Za-z][0-9A-Za-z._-]{0,127}$/u.test(id)) throw new Error(`任务 id 不合法：${id}`);
  return id;
}

const LEARN_MAX_BYTES = 40 * 1024 * 1024;
const LEARN_UPLOAD_PART = 2 * 1024 * 1024;

/** 段落边界分块（novel-import.js chunkNovel 未内联的简化版：只按空行分段，不识别章标题）。 */
function chunkText(text, targetChars) {
  const target = Math.max(2000, Math.min(Number(targetChars) || 8000, 20000));
  const paras = String(text).split(/\n\s*\n/u).map((s) => s.trim()).filter(Boolean);
  const chunks = [];
  let cur = [];
  let len = 0;
  for (const p of paras) {
    if (len > 0 && len + p.length + 2 > target) {
      chunks.push(cur.join('\n\n'));
      cur = [];
      len = 0;
    }
    cur.push(p);
    len += p.length + 2;
  }
  if (cur.length > 0) chunks.push(cur.join('\n\n'));
  return chunks.map((t, i) => ({ index: i + 1, title: t.split('\n')[0].slice(0, 30), chars: t.length, text: t }));
}

/** 入库：utf8 文本 → 全书.txt ＋ meta.json ＋ chunks.json ＋ 块/N.txt（workbench importFromBuffer 口径）。 */
async function importTextToLibrary(learnRoot, name, text, targetChars) {
  const trimmed = name.trim();
  const stamp = new Date();
  const taskId = `${stamp.getTime()}${Math.abs(hashCode(trimmed)) % 10000}`;
  const taskDir = join(learnRoot, taskId);
  const chunks = chunkText(text, targetChars);
  const meta = {
    taskId,
    name: trimmed,
    type: '',
    author: '',
    tags: [],
    importedAt: stamp.toISOString(),
    totalChars: chunks.reduce((n, c) => n + c.chars, 0),
    chunkCount: chunks.length,
    targetChars: Math.max(2000, Math.min(Number(targetChars) || 8000, 20000)),
  };
  await mkdir(join(taskDir, '块'), { recursive: true });
  await writeAtomic(join(taskDir, '全书.txt'), text);
  await writeAtomic(join(taskDir, 'meta.json'), JSON.stringify(meta, null, 2));
  await writeAtomic(join(taskDir, 'chunks.json'), JSON.stringify(chunks.map(({ index, title, chars }) => ({ index, title, chars })), null, 2));
  for (const c of chunks) {
    await writeAtomic(join(taskDir, '块', `${c.index}.txt`), c.text);
  }
  return { taskId, name: trimmed, chunkCount: chunks.length, totalChars: meta.totalChars };
}

function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

/** learn.import —— 导入一部小说（只收 .txt；docx/epub 解析器未内联，报人话）。data 是 base64。 */
export async function learnImport(body, deps) {
  const learnRoot = learnRootOf(deps);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name === '') throw new Error('要带文件名');
  if (typeof body.data !== 'string' || body.data === '') throw new Error('文件大小不合法');
  const ext = extOf(name);
  if (ext !== '.txt') throw new Error('暂只支持 .txt（docx/epub 解析器未内联）');
  let buffer;
  try {
    buffer = Buffer.from(body.data, 'base64');
  } catch {
    throw new Error('文件大小不合法');
  }
  if (buffer.length === 0) throw new Error('文件是空的');
  if (buffer.length > LEARN_MAX_BYTES) throw new Error('文件太大（上限 40MB）');
  const text = buffer.toString('utf8');
  await mkdir(learnRoot, { recursive: true });
  return await importTextToLibrary(learnRoot, name, text, body.targetChars);
}

/** learn.uploadBegin —— 分片上传第 1 步：开上传会话，回 uploadId 与分片大小。 */
export async function learnUploadBegin(body, deps) {
  const learnRoot = learnRootOf(deps);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name === '') throw new Error('要带文件名');
  const ext = extOf(name);
  if (ext !== '.txt') throw new Error('暂只支持 .txt（docx/epub 解析器未内联）');
  const uploadId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const dir = join(learnRoot, '.uploads');
  await mkdir(dir, { recursive: true });
  const session = { uploadId, name, targetChars: Number(body.targetChars) || 8000, parts: 0, createdAt: Date.now(), partSize: LEARN_UPLOAD_PART };
  await writeAtomic(join(dir, `${uploadId}.json`), JSON.stringify(session, null, 2));
  return { uploadId, partSize: LEARN_UPLOAD_PART, name };
}

/** learn.uploadChunk —— 续一片（base64，≤ 分片大小）。 */
export async function learnUploadChunk(body, deps) {
  const learnRoot = learnRootOf(deps);
  const uploadId = learnTaskId(typeof body.uploadId === 'string' ? body.uploadId : '');
  const index = Number(body.index);
  if (!Number.isInteger(index) || index < 0) throw new Error('这一片是空的');
  const sessionPath = join(learnRoot, '.uploads', `${uploadId}.json`);
  const session = await readJsonSafe(sessionPath);
  if (session === null || typeof session !== 'object') throw new Error('这个上传会话不存在（可能超时了，重新选一次文件）');
  const part = Buffer.from(typeof body.data === 'string' ? body.data : '', 'base64');
  if (part.length === 0) throw new Error('这一片是空的');
  if (part.length > LEARN_UPLOAD_PART) throw new Error('这一片是空的');
  await mkdir(join(learnRoot, '.uploads'), { recursive: true });
  await writeAtomic(join(learnRoot, '.uploads', `${uploadId}.${index}.b64`), part.toString('base64'));
  return { uploadId, index, received: part.length };
}

/** learn.uploadFinish —— 收尾：按序拼片 → 走 importTextToLibrary 入库，清上传会话。 */
export async function learnUploadFinish(body, deps) {
  const learnRoot = learnRootOf(deps);
  const uploadId = learnTaskId(typeof body.uploadId === 'string' ? body.uploadId : '');
  const sessionPath = join(learnRoot, '.uploads', `${uploadId}.json`);
  const session = await readJsonSafe(sessionPath);
  if (session === null || typeof session !== 'object') throw new Error('这个上传会话不存在（可能超时了，重新选一次文件）');
  const names = await readdir(join(learnRoot, '.uploads'));
  const partNames = names.filter((n) => n.startsWith(`${uploadId}.`) && n.endsWith('.b64')).sort((a, b) => {
    const ia = Number(a.slice(uploadId.length + 1, -4));
    const ib = Number(b.slice(uploadId.length + 1, -4));
    return ia - ib;
  });
  if (partNames.length === 0) throw new Error('收上来的数据是空的');
  const buffers = [];
  for (const n of partNames) {
    const raw = await readTextSafe(join(learnRoot, '.uploads', n));
    buffers.push(Buffer.from(raw, 'base64'));
  }
  const buffer = Buffer.concat(buffers);
  if (buffer.length === 0) throw new Error('收上来的数据是空的');
  if (buffer.length > LEARN_MAX_BYTES) throw new Error('文件太大（上限 40MB）');
  const text = buffer.toString('utf8');
  await mkdir(learnRoot, { recursive: true });
  const result = await importTextToLibrary(learnRoot, String(session.name || '未命名.txt'), text, session.targetChars);
  // 清上传会话（只清本 uploadId 的文件——.uploads 目录是共享的，别碰别的在传会话）
  await rm(sessionPath, { force: true }).catch(() => {});
  for (const n of partNames) {
    await rm(join(learnRoot, '.uploads', n), { force: true }).catch(() => {});
  }
  return result;
}

/** learn.setMeta —— 改任务元信息（type/author/tags）。 */
export async function learnSetMeta(body, deps) {
  const learnRoot = learnRootOf(deps);
  const taskId = learnTaskId(body.taskId);
  const metaPath = join(learnRoot, taskId, 'meta.json');
  const meta = await readJsonSafe(metaPath);
  if (meta === null || typeof meta !== 'object') throw new Error(`找不到这个任务：${taskId}`);
  if (body.type !== undefined) meta.type = String(body.type).slice(0, 40);
  if (body.author !== undefined) meta.author = String(body.author).slice(0, 40);
  if (body.tags !== undefined) {
    meta.tags = Array.isArray(body.tags) ? body.tags.map((t) => String(t).slice(0, 20)).slice(0, 8) : [];
  }
  await writeAtomic(metaPath, JSON.stringify(meta, null, 2));
  return { taskId, meta };
}

/** learn.get —— 任务详情：meta ＋ 块清单 ＋ 已有的扫描/摘要/报告（有则给，无则空）。 */
export async function learnGet(body, deps) {
  const learnRoot = learnRootOf(deps);
  const taskId = learnTaskId(body.taskId);
  const taskDir = join(learnRoot, taskId);
  const meta = await readJsonSafe(join(taskDir, 'meta.json'));
  if (meta === null || typeof meta !== 'object') throw new Error(`找不到这个任务：${taskId}`);
  const chunkList = await readJsonSafe(join(taskDir, 'chunks.json'));
  return {
    taskId,
    meta,
    chunks: Array.isArray(chunkList) ? chunkList : [],
    scan: await readJsonSafe(join(taskDir, 'scan.json')),
    digest: await readJsonSafe(join(taskDir, 'digest.json')),
    report: await readJsonSafe(join(taskDir, 'report.json')),
  };
}

/** learn.list —— 任务列表（存储层视图：meta ＋ 有无扫描/摘要/报告；LLM 进度字段未内收，留空）。 */
export async function learnList(body, deps) {
  const learnRoot = learnRootOf(deps);
  let names;
  try {
    names = (await readdir(learnRoot)).filter((n) => !n.startsWith('.'));
  } catch {
    return { tasks: [] };
  }
  const tasks = [];
  for (const name of names.sort()) {
    const meta = await readJsonSafe(join(learnRoot, name, 'meta.json'));
    if (meta === null || typeof meta !== 'object') continue;
    const has = async (rel) => {
      const st = await statInfo(join(learnRoot, name, rel));
      return st !== null && st.isFile();
    };
    tasks.push({
      taskId: name,
      name: meta.name || name,
      type: meta.type || '',
      author: meta.author || '',
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      importedAt: meta.importedAt || '',
      chunkCount: meta.chunkCount || 0,
      totalChars: meta.totalChars || 0,
      hasScan: await has('scan.json').catch(() => false),
      hasDigest: await has('digest.json').catch(() => false),
      hasReport: await has('report.json').catch(() => false),
    });
  }
  return { tasks };
}

/** learn.delete —— 删任务目录（taskId 已过白名单；rm recursive 安全）。 */
export async function learnDelete(body, deps) {
  const learnRoot = learnRootOf(deps);
  const taskId = learnTaskId(body.taskId);
  const taskDir = join(learnRoot, taskId);
  const meta = await readJsonSafe(join(taskDir, 'meta.json'));
  if (meta === null || typeof meta !== 'object') throw new Error(`找不到这个任务：${taskId}`);
  await rm(taskDir, { recursive: true, force: true });
  return { taskId, deleted: true };
}

// ---------------------------------------------------------------------------
// 动作表（lead 收口时并入 lib/novel/api.js 的 ACTIONS）
// ---------------------------------------------------------------------------

export const libraryActions = {
  'files.list': filesList,
  'files.checklist': filesChecklist,
  'files.dirs': filesDirs,
  'files.bind': filesBind,
  'files.move': filesMove,
  'file.read': fileRead,
  'file.save': fileSave,
  'file.create': fileCreate,
  'file.delete': fileDelete,
  'file.append': fileAppend,
  'dir.list': dirList,
  'dir.discover': dirDiscover,
  'dir.candidateOf': dirCandidateOf,
  'rules.get': rulesGet,
  'rules.save': rulesSave,
  'rules.reset': rulesReset,
  'rules.delete': rulesDelete,
  'rules.restore': rulesRestore,
  'rules.purge': rulesPurge,
  'rules.purgeAll': rulesPurgeAll,
  'learn.import': learnImport,
  'learn.uploadBegin': learnUploadBegin,
  'learn.uploadChunk': learnUploadChunk,
  'learn.uploadFinish': learnUploadFinish,
  'learn.setMeta': learnSetMeta,
  'learn.get': learnGet,
  'learn.list': learnList,
  'learn.delete': learnDelete,
};
