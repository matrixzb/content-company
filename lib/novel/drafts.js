/**
 * content-company — novel 候选稿抽卡簇核心（P2 Phase 3，设计稿 docs/P2-design.md §3/§5）。
 *
 * 27 个动作（签名 handler(body, deps)，与 lib/novel/api.js 的 ACTIONS 分发约定一致；
 * 动作名与 WB 逐字一致——D8 决策）：
 *   drafts.list / draft.read / draft.mark / draft.pick / draft.pickAll / draft.merge / drafts.delete
 *   trash.list / trash.read / trash.restore / trash.restoreFile / trash.purgeFile / trash.purge / trash.purgeAll
 *   profile.get / profile.save / profile.append / profile.clear
 *   types.list / types.create / types.bind / types.saveAs / types.delete
 *   types.trashList / types.trashRestore / types.trashPurge / types.trashPurgeAll
 *
 * 内收来源：dsh-novel-workbench lib/server/api.js——draftsList(:340)、draftRead(:372)、draftMark(:401)、
 * draftPick(:440)、draftPickAll(:482)、draftMerge(:514)、draftDelete(:560)、parseTrashName(:602)、
 * scanTrash(:611)、trashList(:619)、trashFilesDirOf(:632)、scanTrashFiles(:646)、trashRead(:671)、
 * trashRestore(:682)、trashPurge(:724)、trashRestoreFile(:736)、trashPurgeFile(:756)、trashPurgeAll(:771)、
 * profileGet(:806)、profileSave(:814)、profileAppend(:849)、profileClear(:880)、typesList(:910)、
 * typesCreate(:925)、typesBind(:938)、typesSaveAs(:960)、typesDelete(:972)、typesTrashList(:989)、
 * typesTrashRestore(:1008)、typesTrashPurge(:1021)、typesTrashPurgeAll(:1029)；
 * 路径约定 lib/server/context.js（PROFILE_FILE:27、BOOK_CONF:28、TRASH_DIR:29、TRASH_DRAFT_SUB:30、
 * typesRoot:35、safeTypeName:45、safeFileName:54、stampNow:62、listFiles:176、listDirs:196）；
 * marks/picks 读写 api.js:78-134（marksPathOf(:78)、picksPathOf(:99)、picksOf(:119)、readCandidateDir(:137)）。
 * 校验文案与 WB 逐字一致。
 *
 * 与 WB 的差异（内收裁定，同 lib/novel/chapters.js、lib/novel/portraits.js 头注口径）：
 *   1. WB 用 ensureProject() 的全局「当前作品」；这里按 body.work 经 works.novelCx 解析
 *      projectDir/stateDir（works 行 projectDir 字段 → worksRoot/<id> 两级回落）。
 *   2. WB 返回值带 ok:true；company 路由外壳负责 {ok,value} 包装，这里只回裸值、错误一律 throw。
 *   3. 落盘走 core/text.js 的 enqueueWrite 串行队列＋writeAtomic 原子写（WB 多处裸 writeFile）；
 *      备份撞名追加 -2/-3、旧备份永不覆盖（同 chapters.js 加固，WB 秒级时间戳会同格覆盖）。
 *   4. typesRoot 可被 cfg.novel.typesRoot 覆盖（WB 硬编码 homedir()/.dsh/novel-studio-types）——
 *      为了让类型库测试不写用户主目录；缺省行为与 WB 完全一致（含 novel-craft-types 旧名回落）。
 *   5. profile.save 的 body.dedupe 暂不支持：dedupeProfile/dedupe 在 WB server/novel-learn.js:286，
 *      尚未内联，本动作忽略该参数（缺口清单在交付说明里）。
 *
 * ★ 只收抽卡簇纯服务端核心。未收（见交付说明缺口清单）：pack.preview（packFor 依赖 summary.js
 *   parseSummary／plotInputs／enrichPeople，未内联）、distill.pending/run/apply（collectMarked/
 *   markKeyOf/buildDistillInput/parseDistillOutput/DISTILL_SYSTEM/mergeRulesIntoProfile 在 WB
 *   server/api.js:2517-2547 与 server/distill.js，未内联；run 还要宿主 LLM 服务）。
 */
import { join, dirname, extname } from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, writeFile, rename, rm, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';

import { novelCx } from './works.js';
import { stateDirOf, readChapter } from './core/workspace.js';
import { readTextSafe, readJsonSafe, statSafe, charCount, splitSegments, enqueueWrite, writeAtomic } from './core/text.js';
import { mergeSelection, normalizeChapterText } from './core/draft.js';

// ── 路径约定（WB server/context.js:23-42 同款）─────────────────────────────
const PROFILE_FILE = '作者偏好档案.md';
const BOOK_CONF = '书配置.json';
const TRASH_DIR = '回收站';
const TRASH_DRAFT_SUB = '候选稿';
const TRASH_FILES_SUB = '设定文件';
const TRASH_INDEX_FILE = '索引.json';
const TRASH_TYPES_SUB = '.回收站';
const LEGACY_TYPES_DIR = 'novel-craft-types';
/** 候选稿目录里的隐藏标注子目录名（WB api.js:78 join(dir, STATE_DIR, 'marks.json')，STATE_DIR=context.js:23）。 */
const MARKS_SUB = '.dsh-novel-studio';

/** 时间戳（文件名安全）：2026-12-18T02-40-00。与 WB server/context.js:62、lib/novel/chapters.js:34 同款。 */
const stampNow = () => new Date().toISOString().replace(/[:.]/gu, '-').slice(0, 19);

/** 章号校验：正整数。对应 WB 各动作开头的 Number(body.chapter) 校验，文案逐字一致。 */
function chapterNo(raw) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error('章号不合法');
  return n;
}

/** 文件名只允许纯文件名，挡掉路径穿越。WB context.js:54 逐字。 */
function safeFileName(name) {
  const s = String(name ?? '');
  if (s === '') throw new Error('文件名不能为空');
  if (s.includes('/') || s.includes('\\') || s.includes('..')) throw new Error('文件名不合法');
  return s;
}

/** 类型名只做一层目录名，挡掉路径穿越。WB context.js:45 逐字。 */
function safeTypeName(name) {
  const s = String(name ?? '').trim();
  if (s === '') return '';
  if (s.includes('/') || s.includes('\\') || s.includes('..')) throw new Error('类型名不能包含路径分隔符');
  if (s.length > 40) throw new Error('类型名太长（最多 40 字）');
  return s;
}

/**
 * 用户级类型库根（所有书共用）。WB context.js:35-42：新名 novel-studio-types 在则用，
 * 旧名 novel-craft-types 在则沿用，否则新名。
 * ★company 差异：cfg.novel.typesRoot 给了非空字符串就用它（测试隔离，不写用户主目录）；
 * 缺省与 WB 完全一致。
 */
function typesRootOf(config) {
  const custom = config && typeof config.typesRoot === 'string' ? config.typesRoot.trim() : '';
  if (custom !== '') return custom;
  const root = join(homedir(), '.dsh');
  const next = join(root, 'novel-studio-types');
  const legacy = join(root, LEGACY_TYPES_DIR);
  if (existsSync(next)) return next;
  if (existsSync(legacy)) return legacy;
  return next;
}

const typeProfilePath = (root, typeName) => join(root, typeName, PROFILE_FILE);
const typesTrashDir = (root) => join(root, TRASH_TYPES_SUB);

/** 候选稿根与某章候选目录。WB api.js:337-338。 */
const draftsRoot = (projectDir) => join(stateDirOf(projectDir), '候选稿');
const draftChapterDir = (projectDir, chapter) => join(draftsRoot(projectDir), `第${chapter}章`);

/** 回收站三域路径。WB api.js:632、context.js:168-169。 */
const trashDirOf = (projectDir) => join(stateDirOf(projectDir), TRASH_DIR);
const trashDraftDirOf = (projectDir) => join(trashDirOf(projectDir), TRASH_DRAFT_SUB);
const trashFilesDirOf = (projectDir) => join(trashDirOf(projectDir), TRASH_FILES_SUB);
const trashFilesIndexOf = (projectDir) => join(trashFilesDirOf(projectDir), TRASH_INDEX_FILE);

// ── marks / picks（WB api.js:78-134）──────────────────────────────────────

const marksPathOf = (dir) => join(dir, MARKS_SUB, 'marks.json');
const picksPathOf = (dir) => join(dir, MARKS_SUB, 'picks.json');

const readMarks = async (dir) => {
  const data = await readJsonSafe(marksPathOf(dir));
  return data !== null && typeof data === 'object' ? data : {};
};

const readPicks = async (dir) => {
  const data = await readJsonSafe(picksPathOf(dir));
  return data !== null && typeof data === 'object' ? data : null;
};

/** JSON 落盘：2 空格缩进＋尾换行（WB 同款格式），走串行队列＋原子写。 */
const writeJsonAtomic = (path, value) =>
  enqueueWrite(path, () => writeAtomic(path, JSON.stringify(value, null, 2) + '\n'));

const writeMarks = (dir, marks) => writeJsonAtomic(marksPathOf(dir), marks);
const writePicks = (dir, picks) => writeJsonAtomic(picksPathOf(dir), picks);

/**
 * 被勾选进合稿的段落，按稿件顺序。只认 picks.json（勾选框），不再从 👍 推导
 * （WB api.js:111-118：勾选才是合稿材料，👍/👎 只喂偏好档案）。
 */
const picksOf = async (dir, candidates) => {
  const picked = await readPicks(dir);
  const picks = [];
  if (picked === null) return picks;
  for (const c of candidates) {
    const listed = picked[c.name];
    if (!Array.isArray(listed)) continue;
    const idxs = listed.filter((n) => Number.isInteger(n) && n >= 0).sort((a, b) => a - b);
    for (const i of idxs) {
      const text = c.segments[i];
      if (text === undefined) continue;
      picks.push({ file: c.name, index: i, text });
    }
  }
  return picks;
};

/** 读一整个候选目录：每篇的分段＋标注＋勾选。WB api.js:137-185 逐段移植。 */
const readCandidateDir = async (dir) => {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const marks = await readMarks(dir);
  const pickedData = await readPicks(dir);
  const out = [];
  for (const e of entries) {
    if (!e.isFile() || extname(e.name).toLowerCase() !== '.txt') continue;
    const text = await readTextSafe(join(dir, e.name));
    const segments = splitSegments(text);
    const entry = marks[e.name];
    const segMarks = segments.map((_, i) => {
      const v = entry !== null && entry !== undefined && typeof entry === 'object' ? entry[String(i)] : undefined;
      return v === 'good' ? 'good' : v === 'bad' ? 'bad' : '';
    });
    const listed = pickedData === null ? undefined : pickedData[e.name];
    let segPicks;
    if (Array.isArray(listed)) {
      const set = new Set(listed);
      segPicks = segments.map((_, i) => set.has(i));
    } else {
      segPicks = segments.map(() => false);
    }
    const info = await statSafe(join(dir, e.name));
    out.push({
      name: e.name,
      path: join(dir, e.name),
      text,
      segments,
      segMarks,
      segPicks,
      picksMode: pickedData !== null,
      chars: charCount(text),
      bytes: info.bytes,
      mtime: info.mtime,
      goodCount: segMarks.filter((m) => m === 'good').length,
      badCount: segMarks.filter((m) => m === 'bad').length,
      pickCount: segPicks.filter(Boolean).length,
    });
  }
  out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return out;
};

// ── 通用小工具（WB context.js:176-204 同款）────────────────────────────────

/** 列目录里的普通文件（不递归），读不到返回空数组。 */
const listFiles = async (dir, exts) => {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const low = e.name.toLowerCase();
    if (exts !== undefined && !exts.some((x) => low.endsWith(x))) continue;
    const info = await statSafe(join(dir, e.name));
    if (!info.exists) continue;
    out.push({ name: e.name, path: join(dir, e.name), bytes: info.bytes, mtime: info.mtime });
  }
  return out;
};

/** 列目录里的子目录名，读不到返回空数组。 */
const listDirs = async (dir) => {
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.filter((e) => e.isDirectory()).map((e) => e.name);
};

/**
 * 备份原稿到 <stateDir>/备份/<name>，返回备份绝对路径。目录按需创建。
 * ★加固（比 WB 更严）：WB 的备份名是秒级时间戳，同一秒内连存两次会同格撞名、
 * 后一份覆盖前一份。这里撞名就追加 -2/-3…，旧备份永远不被覆盖。同 lib/novel/chapters.js:52。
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

// ── 书配置（WB context.js:138-148）────────────────────────────────────────

const readBookConf = async (projectDir) => {
  const data = await readJsonSafe(join(stateDirOf(projectDir), BOOK_CONF));
  return data !== null && typeof data === 'object' ? data : {};
};

const writeBookConf = (projectDir, next) =>
  writeJsonAtomic(join(stateDirOf(projectDir), BOOK_CONF), next);

/** 当前偏好档案该在哪：绑了类型走类型库，否则作品状态目录。WB context.js:151-155。 */
const profilePathOf = async (cx) => {
  const conf = await readBookConf(cx.projectDir);
  const typeName = typeof conf.类型 === 'string' ? conf.类型.trim() : '';
  return typeName === '' ? join(cx.stateDir, PROFILE_FILE) : typeProfilePath(typesRootOf(cx.config), typeName);
};

/** 读档案：读不到当空，不抛。WB context.js:157-165。 */
const readProfile = async (path) => {
  if (path === '') return { text: '', path: '', updatedAt: '', chars: 0 };
  try {
    const [text, info] = await Promise.all([readTextSafe(path), statSafe(path)]);
    return { text, path, updatedAt: info.mtime, chars: charCount(text) };
  } catch {
    return { text: '', path, updatedAt: '', chars: 0 };
  }
};

// ── 回收站文件名解析（WB api.js:602-617）──────────────────────────────────

/** 解析回收站文件名：`2026-10-18T12-00-00 第12章 原名.txt` */
const parseTrashName = (name, kind) => {
  const m = /^(\S+)\s+第\s*([0-9]+)\s*章\s*(.*)$/u.exec(name);
  const isSummary = extname(name).toLowerCase() === '.md';
  if (m === null) return { name, kind, stamp: '', chapter: null, title: name, isSummary };
  const raw = m[3];
  const title = kind === 'draft' ? raw.replace(/\.txt$/iu, '') : raw.replace(/^第\s*[0-9]+\s*章[-_ ]*/u, '').replace(/\.(txt|md)$/iu, '');
  return { name, kind, stamp: m[1], chapter: Number(m[2]), title, isSummary };
};

const scanTrash = async (dir, kind) => {
  const files = await listFiles(dir, ['.txt', '.md']);
  return files.map((f) => {
    const base = parseTrashName(f.name, kind);
    return { ...base, path: f.path, bytes: f.bytes, mtime: f.mtime };
  });
};

/** 读「回收站/设定文件/索引.json」：{ 回收站文件名: { rel, at } }。WB api.js:636-639。 */
const readTrashFilesIndex = async (projectDir) => {
  const data = await readJsonSafe(trashFilesIndexOf(projectDir));
  return data !== null && typeof data === 'object' ? data : {};
};

const writeTrashFilesIndex = (projectDir, index) => writeJsonAtomic(trashFilesIndexOf(projectDir), index);

const scanTrashFiles = async (projectDir) => {
  const dir = trashFilesDirOf(projectDir);
  const index = await readTrashFilesIndex(projectDir);
  const list = await listFiles(dir, ['.md', '.txt', '.json']);
  const out = [];
  for (const f of list) {
    if (f.name === TRASH_INDEX_FILE) continue;
    const hit = index[f.name];
    // 索引里没有历史记录（老版本删的）就从文件名反推：去掉时间戳，下划线还原成斜杠
    const rel = hit !== undefined && typeof hit.rel === 'string' ? hit.rel : String(f.name).replace(/^\S+\s+/u, '').replace(/_/gu, '/');
    out.push({
      kind: 'file',
      name: f.name,
      title: dirname(rel) === '.' ? rel : rel.split('/').pop(),
      rel,
      path: f.path,
      bytes: f.bytes,
      mtime: f.mtime,
    });
  }
  return out;
};

const trashBaseOf = (projectDir, kind) => (kind === 'draft' ? trashDraftDirOf(projectDir) : trashDirOf(projectDir));

// ════════════════════════════════════════════════════════════════════════
// drafts 组（候选稿抽卡）
// ════════════════════════════════════════════════════════════════════════

/**
 * drafts.list：{work} → 候选稿目录树（含 marks/picks 汇总）。WB api.js:340-370。
 * 只认「第N章」命名的子目录；空目录跳过；按章号排序。
 */
async function draftsList(body, deps) {
  const cx = await novelCx(deps, body.work);
  const root = draftsRoot(cx.projectDir);
  const dirs = await listDirs(root);
  const groups = [];
  let totalFiles = 0;
  let totalBytes = 0;
  for (const d of dirs) {
    const m = /第\s*([0-9]+)\s*章/u.exec(d);
    if (m === null) continue;
    const chapter = Number(m[1]);
    const dir = join(root, d);
    const items = await readCandidateDir(dir);
    if (items.length === 0) continue;
    const brief = items.map((x) => ({
      name: x.name,
      chapter,
      bytes: x.bytes,
      mtime: x.mtime,
      chars: x.chars,
      marked: x.goodCount + x.badCount,
      good: x.goodCount,
      bad: x.badCount,
    }));
    totalFiles += brief.length;
    totalBytes += brief.reduce((s, x) => s + x.bytes, 0);
    groups.push({ chapter, dir, items: brief });
  }
  groups.sort((a, b) => a.chapter - b.chapter);
  return { root, groups, totalFiles, totalBytes };
}

/**
 * draft.read：{work, chapter, name} → 单篇候选稿全文＋分段＋标注＋勾选。WB api.js:372-398。
 */
async function draftRead(body, deps) {
  const cx = await novelCx(deps, body.work);
  const chapter = chapterNo(body.chapter);
  const name = safeFileName(body.name);
  const dir = draftChapterDir(cx.projectDir, chapter);
  const full = join(dir, name);
  const info = await statSafe(full);
  if (!info.exists) throw new Error('候选稿不存在：' + name);
  const items = await readCandidateDir(dir);
  const hit = items.find((x) => x.name === name);
  if (hit === undefined) throw new Error('候选稿读不出来：' + name);
  return {
    chapter,
    name,
    path: full,
    text: hit.text,
    segments: hit.segments,
    segMarks: hit.segMarks,
    segPicks: hit.segPicks,
    pickCount: hit.pickCount,
    chars: hit.chars,
    goodCount: hit.goodCount,
    badCount: hit.badCount,
  };
}

/**
 * draft.mark：{work, chapter, name, mark?, whole?, index?} → 标段好坏。WB api.js:401-434。
 * mark='good'|'bad' 标，其它值（含缺省）＝清除；whole=true 整篇；否则按 index 单段。
 * ★只写 marks.json（偏好档案的事归 distill/👍 语义），不碰 picks.json。
 */
async function draftMark(body, deps) {
  const cx = await novelCx(deps, body.work);
  const chapter = chapterNo(body.chapter);
  const name = safeFileName(body.name);
  const dir = draftChapterDir(cx.projectDir, chapter);
  const info = await statSafe(join(dir, name));
  if (!info.exists) throw new Error('候选稿不存在：' + name);
  const mark = body.mark === 'good' || body.mark === 'bad' ? body.mark : null;
  const text = await readTextSafe(join(dir, name));
  const segments = splitSegments(text);
  let idxs;
  if (body.whole === true) {
    idxs = segments.map((_, i) => i);
  } else {
    const i = Number(body.index);
    if (!Number.isInteger(i) || i < 0 || i >= segments.length) throw new Error('段落序号不合法');
    idxs = [i];
  }
  const marks = await readMarks(dir);
  const entry = marks[name] !== undefined && typeof marks[name] === 'object' ? marks[name] : {};
  for (const i of idxs) {
    if (mark === null) delete entry[String(i)];
    else entry[String(i)] = mark;
  }
  if (Object.keys(entry).length === 0) delete marks[name];
  else marks[name] = entry;
  await writeMarks(dir, marks);
  const segMarks = segments.map((_, i) => {
    const v = entry[String(i)];
    return v === 'good' ? 'good' : v === 'bad' ? 'bad' : '';
  });
  return { chapter, name, segMarks, goodCount: segMarks.filter((x) => x === 'good').length, badCount: segMarks.filter((x) => x === 'bad').length };
}

/**
 * draft.pick：{work, chapter, name, index, picked} → 切换一段「进不进合稿」。WB api.js:440-479。
 * 和 👍/👎 完全分开：那个只管偏好档案，这个只管合稿。
 * 第一次动勾选时，先把老数据（good 即勾选）落实成显式列表，避免一改全空。
 */
async function draftPick(body, deps) {
  const cx = await novelCx(deps, body.work);
  const chapter = chapterNo(body.chapter);
  const name = String(body.name == null ? '' : body.name).trim();
  if (name === '') throw new Error('要指定候选稿');
  const dir = draftChapterDir(cx.projectDir, chapter);
  const items = await readCandidateDir(dir);
  const cand = items.find((c) => c.name === name);
  if (cand === undefined) throw new Error('候选稿不存在：' + name);
  const idx = Number(body.index);
  if (!Number.isInteger(idx) || idx < 0 || idx >= cand.segments.length) throw new Error('段号越界');

  const cur = (await readPicks(dir)) || {};
  // 第一次动勾选时，先把老数据（good 即勾选）落实成显式列表，避免一改全空
  if (cur[name] === undefined && Object.keys(cur).length === 0) {
    for (const c of items) {
      if (c.picksMode === false) {
        cur[c.name] = c.segments.map((_, i) => i).filter((i) => c.segMarks[i] === 'good');
      }
    }
  }
  const list = new Set(Array.isArray(cur[name]) ? cur[name] : []);
  const want = body.picked === true;
  if (want) list.add(idx);
  else list.delete(idx);
  cur[name] = [...list].sort((a, b) => a - b);
  await writePicks(dir, cur);
  const afterPick = await readCandidateDir(dir);
  const cPick = afterPick.find((c) => c.name === name);
  return {
    name,
    index: idx,
    picked: want,
    count: cur[name].length,
    segPicks: cPick === undefined ? [] : cPick.segPicks,
    pickCount: cPick === undefined ? 0 : cPick.pickCount,
  };
}

/** draft.pickAll：{work, chapter, name, picked} → 一篇候选稿全勾/全不勾。WB api.js:482-511。 */
async function draftPickAll(body, deps) {
  const cx = await novelCx(deps, body.work);
  const chapter = chapterNo(body.chapter);
  const name = String(body.name == null ? '' : body.name).trim();
  if (name === '') throw new Error('要指定候选稿');
  const dir = draftChapterDir(cx.projectDir, chapter);
  const items = await readCandidateDir(dir);
  const cand = items.find((c) => c.name === name);
  if (cand === undefined) throw new Error('候选稿不存在：' + name);
  const cur = (await readPicks(dir)) || {};
  if (cur[name] === undefined && Object.keys(cur).length === 0) {
    for (const c of items) {
      cur[c.name] = c.segments.map((_, i) => i).filter((i) => c.segMarks[i] === 'good');
    }
  }
  const want = body.picked === true;
  cur[name] = want ? cand.segments.map((_, i) => i) : [];
  await writePicks(dir, cur);
  const afterAll = await readCandidateDir(dir);
  const cAll = afterAll.find((c) => c.name === name);
  return {
    name,
    picked: want,
    count: cur[name].length,
    segPicks: cAll === undefined ? [] : cAll.segPicks,
    pickCount: cAll === undefined ? 0 : cAll.pickCount,
  };
}

/**
 * draft.merge：{work, chapter} → 合稿定稿：把这一章所有候选稿里勾选的段拼起来写进正文。
 * WB api.js:514-558。确定性合稿（产品立场）：只拼选中段落，跨稿缺口明写〔此处需过渡〕，
 * 绝不模型补写（core/draft.js:285 mergeSelection）。
 *   - 已有正文：写回原文件，★写前备份原稿到 <stateDir>/备份/；
 *   - 新章：落 正文/第NNN章-标题.txt（文件名必须带「第」和章号，否则章节解析认不出来——
 *     WB v2.21.1 回归教训，api.js:537-538 注释）；
 *   - 顺手在候选目录留一份 定稿候选/第N章-合并稿.txt。
 */
async function draftMerge(body, deps) {
  const cx = await novelCx(deps, body.work);
  const chapter = chapterNo(body.chapter);
  const dir = draftChapterDir(cx.projectDir, chapter);
  const items = await readCandidateDir(dir);
  if (items.length === 0) throw new Error(`第${chapter}章还没有候选稿`);
  const picks = await picksOf(dir, items);
  if (picks.length === 0) throw new Error('这一章还没有勾选任何段落：先在候选稿里勾上要进合稿的段（左边那个方框）');
  const merged = mergeSelection({ picks });
  const detail = await readChapter(cx.projectDir, chapter);
  const title = detail.found ? detail.title : '';
  const normalized = normalizeChapterText(merged.text, { chapter, title });
  // 备份原稿（★撞名加固版 backupTo）
  let backup = '';
  if (detail.found && detail.text.trim() !== '') {
    backup = await backupTo(cx, `第${chapter}章 ${stampNow()}.txt`, detail.text);
  }
  let target = detail.found ? detail.path : '';
  if (!detail.found) {
    const head = String(normalized).split('\n')[0].replace(/^第\s*\d+\s*章/u, '').trim();
    const nameTitle = (head !== '' ? head : title !== '' ? title : '未命名').replace(/[\\/:*?"<>|]/gu, '').slice(0, 40);
    target = join(cx.projectDir, '正文', `第${String(chapter).padStart(3, '0')}章-${nameTitle}.txt`);
  }
  await mkdir(dirname(target), { recursive: true });
  await enqueueWrite(target, () => writeAtomic(target, normalized));
  // 顺手留一份合并稿
  const versionDir = join(dir, '定稿候选');
  await mkdir(versionDir, { recursive: true });
  await writeAtomic(join(versionDir, `第${chapter}章-合并稿.txt`), normalized);
  return {
    chapter,
    path: target,
    backup,
    chars: charCount(normalized),
    picked: picks.length,
    created: !detail.found,
  };
}

/**
 * drafts.delete：{work, items:[{chapter,name}]} → 批量移进回收站/候选稿/。WB api.js:560-596。
 * 单项失败不阻断其它（failed 里给原因）；移动成功后清掉该项的 marks 记录。
 */
async function draftsDelete(body, deps) {
  const cx = await novelCx(deps, body.work);
  const list = Array.isArray(body.items) ? body.items : [];
  if (list.length === 0) throw new Error('没有选中候选稿');
  const stamp = stampNow();
  const trash = trashDraftDirOf(cx.projectDir);
  await mkdir(trash, { recursive: true });
  const moved = [];
  const failed = [];
  for (const it of list) {
    const chapter = Number(it.chapter);
    const name = String(it.name ?? '');
    if (!Number.isInteger(chapter) || chapter <= 0 || name === '' || name.includes('/') || name.includes('\\') || name.includes('..')) {
      failed.push({ name, why: '参数不合法' });
      continue;
    }
    const dir = draftChapterDir(cx.projectDir, chapter);
    const src = join(dir, name);
    const info = await statSafe(src);
    if (!info.exists) {
      failed.push({ name, why: '文件不存在' });
      continue;
    }
    try {
      await rename(src, join(trash, `${stamp} 第${chapter}章 ${name}`));
      const marks = await readMarks(dir);
      if (marks[name] !== undefined) {
        delete marks[name];
        await writeMarks(dir, marks);
      }
      moved.push({ chapter, name });
    } catch (e) {
      failed.push({ name, why: e instanceof Error ? e.message : String(e) });
    }
  }
  return { moved, failed, movedCount: moved.length };
}

// ════════════════════════════════════════════════════════════════════════
// trash 组（回收站：正文/总结＋候选稿＋设定文件三域）
// ════════════════════════════════════════════════════════════════════════

/** trash.list：{work} → 三域清单（按 mtime 倒序）。WB api.js:619-629。 */
async function trashList(body, deps) {
  const cx = await novelCx(deps, body.work);
  const texts = await scanTrash(trashDirOf(cx.projectDir), 'text');
  const drafts = await scanTrash(trashDraftDirOf(cx.projectDir), 'draft');
  const sortByTime = (a, b) => (a.mtime < b.mtime ? 1 : a.mtime > b.mtime ? -1 : 0);
  texts.sort(sortByTime);
  drafts.sort(sortByTime);
  const files = await scanTrashFiles(cx.projectDir);
  files.sort(sortByTime);
  return { trash: trashDirOf(cx.projectDir), texts, drafts, files };
}

/** trash.read：{work, name, kind?} → 回收站里一份稿的全文。kind: 'text'(缺省)|'draft'。WB api.js:671-680。 */
async function trashRead(body, deps) {
  const cx = await novelCx(deps, body.work);
  const name = safeFileName(body.name);
  const kind = String(body.kind ?? 'text') === 'draft' ? 'draft' : 'text';
  const full = join(trashBaseOf(cx.projectDir, kind), name);
  const info = await statSafe(full);
  if (!info.exists) throw new Error('回收站里没有：' + name);
  const text = await readTextSafe(full);
  return { name, kind, text, chars: charCount(text) };
}

/**
 * trash.restore：{work, name, kind?} → 从回收站还原。WB api.js:682-722。
 *   draft → 回 候选稿/第N章/，同名加 -恢复n 序号；
 *   text＋.md → 回 剧情/第N章 剧情总结.md；
 *   text＋.txt → 回 正文/第NNN章-标题.txt（该章已有正文则拒绝：先移除再恢复）。
 */
async function trashRestore(body, deps) {
  const cx = await novelCx(deps, body.work);
  const name = safeFileName(body.name);
  const kind = String(body.kind ?? 'text') === 'draft' ? 'draft' : 'text';
  const src = join(trashBaseOf(cx.projectDir, kind), name);
  const info = await statSafe(src);
  if (!info.exists) throw new Error('回收站里没有：' + name);
  const parsed = parseTrashName(name, kind);
  if (parsed.chapter === null) throw new Error('认不出这是第几章');

  // 候选稿：回 .dsh-novel-studio/候选稿/第N章/，同名加序号
  if (kind === 'draft') {
    const dir = draftChapterDir(cx.projectDir, parsed.chapter);
    await mkdir(dir, { recursive: true });
    const original = String(/^(\S+)\s+第\s*[0-9]+\s*章\s*(.*)$/u.exec(name)?.[2] ?? name);
    let target = join(dir, original);
    let n = 2;
    while (existsSync(target)) {
      const stem = original.replace(/\.txt$/iu, '');
      target = join(dir, `${stem}-恢复${n}.txt`);
      if (++n > 99) throw new Error('同名文件太多');
    }
    await rename(src, target);
    return { kind, chapter: parsed.chapter, path: target };
  }

  // 正文 / 剧情总结
  if (parsed.isSummary) {
    const target = join(cx.projectDir, '剧情', `第${parsed.chapter}章 剧情总结.md`);
    await mkdir(dirname(target), { recursive: true });
    await rename(src, target);
    return { kind, chapter: parsed.chapter, path: target };
  }
  const detail = await readChapter(cx.projectDir, parsed.chapter);
  if (detail.found) throw new Error(`第${parsed.chapter}章已经有正文了（${detail.file}）：先移除再恢复`);
  const title = parsed.title;
  const target = join(cx.projectDir, '正文', `第${String(parsed.chapter).padStart(3, '0')}章-${title}.txt`);
  await mkdir(dirname(target), { recursive: true });
  await rename(src, target);
  return { kind, chapter: parsed.chapter, path: target };
}

/** trash.purge：{work, name, kind?} → 真删回收站里一份（rm force）。WB api.js:724-733。 */
async function trashPurge(body, deps) {
  const cx = await novelCx(deps, body.work);
  const name = safeFileName(body.name);
  const kind = String(body.kind ?? 'text') === 'draft' ? 'draft' : 'text';
  const full = join(trashBaseOf(cx.projectDir, kind), name);
  const info = await statSafe(full);
  if (!info.exists) throw new Error('回收站里没有：' + name);
  await rm(full, { force: true });
  return { name, kind };
}

/** trash.restoreFile：{work, name} → 把回收站里的设定文件还回原路径（按 索引.json 的 rel）。WB api.js:736-754。 */
async function trashRestoreFile(body, deps) {
  const cx = await novelCx(deps, body.work);
  const name = safeFileName(body.name);
  const dir = trashFilesDirOf(cx.projectDir);
  const src = join(dir, name);
  const info = await statSafe(src);
  if (!info.exists) throw new Error('回收站里没有：' + name);
  const index = await readTrashFilesIndex(cx.projectDir);
  const hit = index[name];
  const rel = hit !== undefined && typeof hit.rel === 'string' ? hit.rel : String(name).replace(/^\S+\s+/u, '').replace(/_/gu, '/');
  if (rel === '' || rel.startsWith('..') || rel.includes('..')) throw new Error('这个文件的原路径不可用，只能手动取回：' + src);
  const target = join(cx.projectDir, rel);
  if ((await statSafe(target)).exists) throw new Error('原位置已经有同名文件：' + rel + '（先改名或手动取回）');
  await mkdir(dirname(target), { recursive: true });
  await rename(src, target);
  delete index[name];
  await writeTrashFilesIndex(cx.projectDir, index);
  return { name, path: target, rel };
}

/** trash.purgeFile：{work, name} → 真删回收站里的设定文件并清索引行。WB api.js:756-769。 */
async function trashPurgeFile(body, deps) {
  const cx = await novelCx(deps, body.work);
  const name = safeFileName(body.name);
  const full = join(trashFilesDirOf(cx.projectDir), name);
  const info = await statSafe(full);
  if (!info.exists) throw new Error('回收站里没有：' + name);
  await rm(full, { force: true });
  const index = await readTrashFilesIndex(cx.projectDir);
  if (index[name] !== undefined) {
    delete index[name];
    await writeTrashFilesIndex(cx.projectDir, index);
  }
  return { name };
}

/** trash.purgeAll：{work} → 三域全清（索引文件最后删）。WB api.js:771-801。单个失败不阻断其它。 */
async function trashPurgeAll(body, deps) {
  const cx = await novelCx(deps, body.work);
  const removed = [];
  const sweep = async (dir, kind) => {
    const files = await listFiles(dir, ['.txt', '.md']);
    for (const f of files) {
      try {
        await rm(f.path, { force: true });
        removed.push({ kind, name: f.name });
      } catch {
        // 单个失败不影响其它
      }
    }
  };
  await sweep(trashDirOf(cx.projectDir), 'text');
  await sweep(trashDraftDirOf(cx.projectDir), 'draft');
  // 设定文件那一栏也一起清（索引文件最后删）
  const fileDir = trashFilesDirOf(cx.projectDir);
  const fileList = await listFiles(fileDir, ['.md', '.txt', '.json']);
  for (const f of fileList) {
    if (f.name === TRASH_INDEX_FILE) continue;
    try {
      await rm(f.path, { force: true });
      removed.push({ kind: 'file', name: f.name });
    } catch {
      /* 单个失败不影响其它 */
    }
  }
  await rm(trashFilesIndexOf(cx.projectDir), { force: true });
  return { removedCount: removed.length, removed };
}

// ════════════════════════════════════════════════════════════════════════
// profile 组（作者偏好档案）
// ════════════════════════════════════════════════════════════════════════

/** profile.get：{work} → 当前偏好档案。WB api.js:806-812。绑了类型读类型库那份。 */
async function profileGet(body, deps) {
  const cx = await novelCx(deps, body.work);
  const path = await profilePathOf(cx);
  const prof = await readProfile(path);
  const conf = await readBookConf(cx.projectDir);
  return { text: prof.text, path, chars: prof.chars, updatedAt: prof.updatedAt, type: typeof conf.类型 === 'string' ? conf.类型 : '' };
}

/**
 * profile.save：{work, text} → 存偏好档案（覆盖前备份旧稿）。WB api.js:814-840。
 * ★body.dedupe 暂不支持（dedupeProfile 未内联，见头注差异 5），忽略该参数、removed 恒空。
 */
async function profileSave(body, deps) {
  const cx = await novelCx(deps, body.work);
  if (typeof body.text !== 'string') throw new Error('档案必须是字符串');
  if (body.text.length > 1024 * 1024) throw new Error('档案太大（上限 1MB）');
  const text = body.text;
  const path = await profilePathOf(cx);
  await mkdir(dirname(path), { recursive: true });
  // 覆盖前备份，万一改错了还能找回（★撞名加固版）。backup 一并回传（WB 只回 {path,chars,removed}，
  // company 侧 chapter.save/profile.clear 都带 backup，调用方拿得到备份位置——口径统一）。
  const cur = await readProfile(path);
  let backup = '';
  if (cur.text.trim() !== '' && cur.text !== text) {
    backup = await backupTo(cx, `作者偏好档案 ${stampNow()}.md`, cur.text);
  }
  await enqueueWrite(path, () => writeAtomic(path, text));
  return { path, chars: charCount(text), backup, removed: [] };
}

/**
 * profile.append：{work, text} → 往档案末尾追加一段并立即落盘。WB api.js:849-878。
 * 为什么不前端拼好再调 profile.save：那样只改了编辑框，文件没变；
 * 接着如果用「提炼规律」写入（它读文件、合并、写回），编辑框里还没保存的那部分就被覆盖掉了。
 * 已包含同一段就不重复加（skipped:true）。
 */
async function profileAppend(body, deps) {
  const cx = await novelCx(deps, body.work);
  const block = typeof body.text === 'string' ? body.text.trim() : '';
  if (block === '') throw new Error('要追加的内容是空的');

  const path = await profilePathOf(cx);
  const cur = await readProfile(path);
  let base = cur.text;

  // 第一次追加时给个标题，避免内容悬空
  if (base.trim() === '') {
    base = '# 作者偏好档案\n';
  }

  // 已经包含同一段就不重复加
  if (base.includes(block)) {
    return { path, chars: charCount(base), skipped: true };
  }

  const separator = base.endsWith('\n') ? '\n' : '\n\n';
  const next = base.replace(/\s+$/u, '') + separator + block + '\n';

  if (cur.text.trim() !== '') {
    await backupTo(cx, `作者偏好档案 ${stampNow()}.md`, cur.text);
  }
  await mkdir(dirname(path), { recursive: true });
  await enqueueWrite(path, () => writeAtomic(path, next));
  return { path, chars: charCount(next), added: block.length };
}

/** profile.clear：{work} → 清空档案回模板（清空前备份）。WB api.js:880-908。 */
async function profileClear(body, deps) {
  const cx = await novelCx(deps, body.work);
  const path = await profilePathOf(cx);
  const cur = await readProfile(path);
  let backup = '';
  if (cur.text.trim() !== '') {
    backup = await backupTo(cx, `作者偏好档案 ${stampNow()}.md`, cur.text);
  }
  const conf = await readBookConf(cx.projectDir);
  const typeName = typeof conf.类型 === 'string' ? conf.类型.trim() : '';
  const title = typeName === '' ? '作者偏好档案' : `作者偏好档案 · ${typeName}`;
  const template = [
    `# ${title}`,
    '',
    '> 这里只放**能复用的写作规律**，不放原文摘录。',
    '> 写稿时读这一份就够。',
    '',
    '## 已验证偏好（作者喜欢什么）',
    '',
    '## 避免的写法（作者不喜欢什么）',
    '',
  ].join('\n');
  await mkdir(dirname(path), { recursive: true });
  await enqueueWrite(path, () => writeAtomic(path, template));
  return { path, backup, chars: charCount(template), text: template };
}

// ════════════════════════════════════════════════════════════════════════
// types 组（用户级类型库，所有书共用）
// ════════════════════════════════════════════════════════════════════════

/** types.list：{work} → 类型库清单＋当前绑定。WB api.js:910-923。作品目录还不存在也不抛（current:''）。 */
async function typesList(body, deps) {
  const cx = await novelCx(deps, body.work);
  const conf = await readBookConf(cx.projectDir);
  const current = typeof conf.类型 === 'string' ? conf.类型 : '';
  const root = typesRootOf(cx.config);
  const names = await listDirs(root);
  const types = [];
  for (const name of names) {
    if (name.startsWith('.')) continue;
    const info = await readProfile(typeProfilePath(root, name));
    types.push({ name, chars: info.chars, updatedAt: info.updatedAt });
  }
  types.sort((a, b) => (a.name < b.name ? -1 : 1));
  return { root, current, types };
}

/** types.create：{work, name} → 建类型（写档案模板）并绑定到本书。WB api.js:925-936。 */
async function typesCreate(body, deps) {
  const cx = await novelCx(deps, body.work);
  const name = safeTypeName(body.name);
  if (name === '') throw new Error('类型名不能为空');
  const root = typesRootOf(cx.config);
  const path = typeProfilePath(root, name);
  if (existsSync(path)) throw new Error('已经有这个类型了：' + name);
  await mkdir(dirname(path), { recursive: true });
  await enqueueWrite(path, () => writeAtomic(path, `# 作者偏好档案 · ${name}\n\n## 已验证偏好（作者喜欢什么）\n\n## 避免的写法（作者不喜欢什么）\n`));
  const conf = await readBookConf(cx.projectDir);
  await writeBookConf(cx.projectDir, { ...conf, 类型: name });
  return { name, path };
}

/**
 * types.bind：{work, name} → 绑定/解绑类型（name 空串＝解绑）。WB api.js:938-958。
 * 换绑前把当前档案写回原处，不丢东西。
 */
async function typesBind(body, deps) {
  const cx = await novelCx(deps, body.work);
  const name = safeTypeName(body.name);
  const conf = await readBookConf(cx.projectDir);
  // 换绑前把当前档案写回原处，不丢东西
  const before = await profilePathOf(cx);
  const prof = await readProfile(before);
  if (prof.text.trim() !== '' && before !== '') {
    await mkdir(dirname(before), { recursive: true });
    await enqueueWrite(before, () => writeAtomic(before, prof.text));
  }
  if (name === '') {
    delete conf.类型;
    await writeBookConf(cx.projectDir, conf);
    return { type: '' };
  }
  const root = typesRootOf(cx.config);
  if (!existsSync(typeProfilePath(root, name))) throw new Error('没有这个类型：' + name);
  await writeBookConf(cx.projectDir, { ...conf, 类型: name });
  const after = await readProfile(typeProfilePath(root, name));
  return { type: name, chars: after.chars };
}

/** types.saveAs：{work, name} → 把当前档案另存为新类型。WB api.js:960-970。 */
async function typesSaveAs(body, deps) {
  const cx = await novelCx(deps, body.work);
  const name = safeTypeName(body.name);
  if (name === '') throw new Error('类型名不能为空');
  const cur = await readProfile(await profilePathOf(cx));
  if (cur.text.trim() === '') throw new Error('当前档案是空的');
  const path = typeProfilePath(typesRootOf(cx.config), name);
  await mkdir(dirname(path), { recursive: true });
  await enqueueWrite(path, () => writeAtomic(path, cur.text));
  return { name, path, chars: cur.chars };
}

/** types.delete：{work, name} → 类型整目录移进类型库回收站（.回收站/<stamp> <name>），绑着就解绑。WB api.js:972-987。
 * ★加固：WB 的回收站条目名是秒级时间戳，同一秒内删两次同名类型会同格撞名、rename 直接抛。
 * 这里撞名追加 -2/-3…（同 chapters.js / backupTo 的加固口径）。 */
async function typesDelete(body, deps) {
  const cx = await novelCx(deps, body.work);
  const name = safeTypeName(body.name);
  const root = typesRootOf(cx.config);
  const dir = join(root, name);
  if (!existsSync(dir)) throw new Error('没有这个类型：' + name);
  const trash = typesTrashDir(root);
  await mkdir(trash, { recursive: true });
  let dest = join(trash, `${stampNow()} ${name}`);
  for (let n = 2; existsSync(dest); n += 1) {
    if (n > 999) throw new Error('回收站同名条目太多，先清一清');
    dest = join(trash, `${stampNow()} ${name}-${n}`);
  }
  await rename(dir, dest);
  const conf = await readBookConf(cx.projectDir);
  if (conf.类型 === name) {
    delete conf.类型;
    await writeBookConf(cx.projectDir, conf);
  }
  return { name, trash: dest };
}

/** types.trashList：{work} → 类型库回收站清单。WB api.js:989-1006。 */
async function typesTrashList(body, deps) {
  const cx = await novelCx(deps, body.work);
  const root = typesRootOf(cx.config);
  const trash = typesTrashDir(root);
  const dirs = await listDirs(trash);
  const items = [];
  for (const d of dirs) {
    const m = /^(\S+)\s+(.+)$/u.exec(d);
    const info = await readProfile(join(trash, d, PROFILE_FILE));
    items.push({
      dirName: d,
      typeName: m === null ? d : String(m[2]).trim(),
      stamp: m === null ? '' : m[1],
      path: join(trash, d),
      chars: info.chars,
    });
  }
  items.sort((a, b) => (a.dirName < b.dirName ? 1 : -1));
  return { trash, items };
}

/** types.trashRestore：{work, name} → 从类型库回收站还原一个类型目录。WB api.js:1008-1019。 */
async function typesTrashRestore(body, deps) {
  const cx = await novelCx(deps, body.work);
  const root = typesRootOf(cx.config);
  const dirName = safeFileName(body.name);
  const src = join(typesTrashDir(root), dirName);
  if (!existsSync(src)) throw new Error('回收站里没有：' + dirName);
  const m = /^(\S+)\s+(.+)$/u.exec(dirName);
  const name = safeTypeName(m === null ? dirName : String(m[2]));
  if (name === '') throw new Error('认不出类型名');
  const dest = join(root, name);
  if (existsSync(dest)) throw new Error('已经有一个叫「' + name + '」的类型了');
  await rename(src, dest);
  return { typeName: name, path: dest };
}

/** types.trashPurge：{work, name} → 真删类型库回收站里一个目录。WB api.js:1021-1027。 */
async function typesTrashPurge(body, deps) {
  const cx = await novelCx(deps, body.work);
  const root = typesRootOf(cx.config);
  const dirName = safeFileName(body.name);
  const full = join(typesTrashDir(root), dirName);
  if (!existsSync(full)) throw new Error('回收站里没有：' + dirName);
  await rm(full, { recursive: true, force: true });
  return { name: dirName };
}

/** types.trashPurgeAll：{work} → 类型库回收站全清。WB api.js:1029-1042。单个失败跳过。 */
async function typesTrashPurgeAll(body, deps) {
  const cx = await novelCx(deps, body.work);
  const trash = typesTrashDir(typesRootOf(cx.config));
  const dirs = await listDirs(trash);
  let n = 0;
  for (const d of dirs) {
    try {
      await rm(join(trash, d), { recursive: true, force: true });
      n += 1;
    } catch {
      // 单个失败跳过
    }
  }
  return { removedCount: n };
}

/**
 * 候选稿抽卡簇核心动作表。集成方式（由 lead 收口，本文件不动 api.js）：
 *   import { draftsActions } from './novel/drafts.js';
 *   const ACTIONS = { state: novelState, ...portraitsActions, ...chaptersActions, ...draftsActions };
 */
export const draftsActions = {
  'drafts.list': draftsList,
  'draft.read': draftRead,
  'draft.mark': draftMark,
  'draft.pick': draftPick,
  'draft.pickAll': draftPickAll,
  'draft.merge': draftMerge,
  'drafts.delete': draftsDelete,
  'trash.list': trashList,
  'trash.read': trashRead,
  'trash.restore': trashRestore,
  'trash.restoreFile': trashRestoreFile,
  'trash.purgeFile': trashPurgeFile,
  'trash.purge': trashPurge,
  'trash.purgeAll': trashPurgeAll,
  'profile.get': profileGet,
  'profile.save': profileSave,
  'profile.append': profileAppend,
  'profile.clear': profileClear,
  'types.list': typesList,
  'types.create': typesCreate,
  'types.bind': typesBind,
  'types.saveAs': typesSaveAs,
  'types.delete': typesDelete,
  'types.trashList': typesTrashList,
  'types.trashRestore': typesTrashRestore,
  'types.trashPurge': typesTrashPurge,
  'types.trashPurgeAll': typesTrashPurgeAll,
};

export {
  draftsList,
  draftRead,
  draftMark,
  draftPick,
  draftPickAll,
  draftMerge,
  draftsDelete,
  trashList,
  trashRead,
  trashRestore,
  trashRestoreFile,
  trashPurgeFile,
  trashPurge,
  trashPurgeAll,
  profileGet,
  profileSave,
  profileAppend,
  profileClear,
  typesList,
  typesCreate,
  typesBind,
  typesSaveAs,
  typesDelete,
  typesTrashList,
  typesTrashRestore,
  typesTrashPurge,
  typesTrashPurgeAll,
};