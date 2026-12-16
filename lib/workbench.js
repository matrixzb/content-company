/**
 * lib/workbench.js —— work_settings 缺省 schema + 顶栏开关的落盘证据探针。
 *
 * ★ 开关语义拆两层（TECHNICAL D5 / AC-10、AC-11 反死开关判据）：
 *   意图 = work_settings.switches（GUI 里拨的就是它）；
 *   证据 = 落盘扫描（novel-fade 事件卡 mtime / conductor runs 计数）。
 *   novel-fade/conductor 没有 HTTP 入口、按会话生效 ⇒ GUI 不能远程开启，
 *   这是诚实边界：开关只声明意图，「有没有真的跑过」由落盘事实回答。
 *   无证据一律显「尚未触发」，绝不显假成功（DESIGN §0.8 反面清单第 2 条）。
 */

import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * work_settings 行的缺省 schema。落盘前先过它：库里没有该作品 ⇒ 全缺省；
 * 有行 ⇒ 逐字段合并（旧库缺字段自动补，不要求迁移）。
 */
export function defaultWorkSettings(work) {
  return {
    work: String(work || ''),
    // 意图开关（GUI 拨的就是这里）——TECHNICAL §1.2 契约形状 {fade:{on},conductor:{on}}：
    switches: {
      fade: { on: false }, // 长篇记忆（novel-fade）
      conductor: { on: false }, // 故事总控（novel-conductor）
    },
    // 派生事实（路由层写，不在这里算）：
    topicConfirmed: false, // 题材是否已确定（pipeline 锁链的唯一钥匙）
    topicId: '', // 已确定题材的 topics 行 id
    // 时间戳（路由层维护）：
    createdAt: '',
    updatedAt: '',
  };
}

/**
 * switches 归一（TECHNICAL §1.2 契约 {fade:{on},conductor:{on}}）：
 * 兼容旧形状 {novelFade:boolean, conductor:boolean}（r2 中途落过盘的行），
 * 也兼容 {fade:boolean} 直写布尔——一律归一成 {on:boolean}。绝不抛错。
 */
export function normalizeSwitches(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const pick = (v) => (v && typeof v === 'object' ? Boolean(v.on) : Boolean(v));
  const fade = src.fade !== undefined ? src.fade : src.novelFade; // 旧键 novelFade 只当 fade 读
  return { fade: { on: pick(fade) }, conductor: { on: pick(src.conductor) } };
}

/** 合并已存行与缺省：只补字段、不改已有值（加法策略，与 store.js 同哲学）。 */
export function mergeWorkSettings(stored, work) {
  const base = defaultWorkSettings(work);
  if (!stored || typeof stored !== 'object') return base;
  return {
    ...base,
    ...stored,
    work: base.work,
    switches: normalizeSwitches(stored.switches),
  };
}

async function mtimeOf(path) {
  try {
    const { mtimeMs } = await stat(path);
    return mtimeMs;
  } catch {
    return -1;
  }
}

async function listDirs(dir) {
  try {
    const out = [];
    for (const name of await readdir(dir, { withFileTypes: true })) {
      if (name.isDirectory()) out.push(join(dir, name.name));
    }
    return out;
  } catch {
    return [];
  }
}

/** 递归找目录内最新 mtime 的文件（事件卡 whatever 命名，扫到就是证据）。 */
async function latestFileMtime(dir, depth = 3) {
  if (depth <= 0) return -1;
  let latest = -1;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return -1;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = await latestFileMtime(path, depth - 1);
      if (sub > latest) latest = sub;
    } else if (entry.isFile()) {
      const m = await mtimeOf(path);
      if (m > latest) latest = m;
    }
  }
  return latest;
}

/**
 * novel-fade 证据探针：扫 worksRoot/.dsh-novel-fade/<workId>/<bookDir>/ 下的事件卡，
 * 返回最近一次事件卡的 ISO 时间；目录不存在 / 无文件 ⇒ {lastEventCardAt:null}。
 * bookDir 缺省时扫全部作品的 fade 目录（取全局最新）。绝不抛错。
 */
export async function fadeEvidence(worksRoot, bookDir = '') {
  const root = join(String(worksRoot || ''), '.dsh-novel-fade');
  let latest = -1;
  for (const workDir of await listDirs(root)) {
    // .dsh-novel-fade/<workId>/<bookDir>/<事件卡…>：指定 bookDir 只探该书一层，
    // 缺省则探全部作品的目录（每作品目录的子目录即各书的 fade 区）。
    const candidates = bookDir ? [join(workDir, bookDir)] : await listDirs(workDir);
    for (const dir of candidates) {
      const m = await latestFileMtime(dir);
      if (m > latest) latest = m;
    }
  }
  return { lastEventCardAt: latest > 0 ? new Date(latest).toISOString() : null };
}

/**
 * conductor 证据探针：数 worksRoot/.dsh-novel-conductor/runs/ 下的运行目录个数。
 * bookDir 给定且存在 runs/<bookDir>/ 形状时按作品数，否则数全局 runs/*。
 * 目录不存在 ⇒ {runCount:0}（UI 显「尚未触发」）。绝不抛错。
 */
export async function conductorEvidence(worksRoot, bookDir = '') {
  const runsRoot = join(String(worksRoot || ''), '.dsh-novel-conductor', 'runs');
  let dirs;
  if (bookDir) {
    const scoped = join(runsRoot, bookDir);
    dirs = (await readdir(scoped, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory());
    if (dirs.length === 0) dirs = (await readdir(runsRoot, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory());
  } else {
    dirs = (await readdir(runsRoot, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory());
  }
  return { runCount: dirs.length };
}