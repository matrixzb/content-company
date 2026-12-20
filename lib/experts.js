/**
 * lib/experts.js —— 专家名册解析（AC-4：招募选取的数据底座）。
 *
 * ★ 只借形状、不跨工作区 import（TECHNICAL 蓝图 / 重复风险条）：形状参照
 *   dev-workbench/lib/expert-library.js（roster.json {schema:'library/v1',entries[]} +
 *   curated/enriched/*.md），但那个文件在**另一个工作区**，import 它就是制造双源漂移。
 *   本模块是 content-company 自己的独立实现，字段口径与 dev-workbench 的 publicEntry 一致，
 *   将来若要合流，以本模块的 {total, entries, occupations} 形状为准。
 *
 * ★ 优雅降级是硬契约（AC-4 判据）：库缺失 / roster.json 损坏 / 目录不可读，
 *   一律返回 ''/null/空结果，**绝不抛错**——路由层把空结果转成空态提示
 *   （「专家库未安装」），不让招募页因为数据源问题炸成错误态。
 */

import { access, readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** roster 条目归一（字段口径 = dev-workbench publicEntry 的超集，内部多带 enriched 路径）。 */
function normalizeEntry(raw) {
  return {
    id: String(raw && raw.id ? raw.id : ''),
    name: String((raw && (raw.name || raw.title_zh)) || ''),
    title: String((raw && (raw.title_zh || raw.name)) || ''),
    nameZh: String((raw && (raw.title_zh || raw.name)) || ''),
    titleEn: String((raw && raw.title_en) || ''),
    occupation: String((raw && raw.occupation) || 'other'),
    occupationZh: String((raw && raw.occupation_zh) || ''),
    occupationEn: String((raw && raw.occupation_en) || ''),
    role: String((raw && raw.role) || ''),
    roleZh: String((raw && raw.role_zh) || ''),
    enriched: typeof (raw && raw.enriched) === 'string' ? raw.enriched : '',
    source: String((raw && raw.source) || ''),
    shadowed: Boolean(raw && raw.shadowed),
  };
}

/** 面向面板的瘦身视图（不带内部字段 enriched/shadowed）。 */
function publicEntry(entry) {
  return {
    id: entry.id,
    name: entry.name,
    title: entry.title,
    nameZh: entry.nameZh,
    titleEn: entry.titleEn,
    occupation: entry.occupation,
    occupationZh: entry.occupationZh,
    occupationEn: entry.occupationEn,
    role: entry.role,
    roleZh: entry.roleZh,
    hasPersona: Boolean(entry.enriched),
    source: entry.source,
  };
}

async function hasRoster(dir) {
  try {
    await access(join(dir, 'roster.json'));
    return true;
  } catch {
    return false;
  }
}

/**
 * 探测专家库数据目录。优先级：显式配置 → 同 profile 的 dsh-expert-library 安装位
 * → ~/.dsh/profiles/* 扫描 → default-workspace。返回第一个含 roster.json 的目录；
 * 找不到返回 ''（不抛错，路由层转空态）。
 */
export async function findLibraryDir({ configured = '', packageDir = '' } = {}) {
  const candidates = [];
  const push = (value) => {
    const dir = typeof value === 'string' && value.trim() ? resolve(value.trim()) : '';
    if (dir && !candidates.includes(dir)) candidates.push(dir);
  };
  push(configured);
  if (packageDir) push(resolve(packageDir, '..', 'dsh-expert-library', 'library-data'));
  const home = homedir();
  const profilesRoot = join(home, '.dsh', 'profiles');
  try {
    for (const name of await readdir(profilesRoot)) {
      push(join(profilesRoot, name, 'node_modules', 'dsh-expert-library', 'library-data'));
    }
  } catch {
    // profiles 目录不存在不影响其余候选（降级不是故障）
  }
  push(join(home, 'deepseek-harness', 'default-workspace', 'library-data'));
  for (const dir of candidates) {
    if (await hasRoster(dir)) return dir;
  }
  return '';
}

let rosterCache = null; // { dir, mtimeMs, roster }

async function rosterFreshness(dir) {
  try {
    const { mtimeMs } = await stat(join(dir, 'roster.json'));
    return mtimeMs;
  } catch {
    return -1;
  }
}

/**
 * 读名册。dir 为空 / roster.json 缺失 / JSON 损坏 ⇒ 返回 null（优雅降级，AC-4）。
 * shadowed（被 override 消解的重复）条目不计入 total/entries/occupations——面板口径 = 库 live 数。
 * @returns {Promise<{total:number, entries:Array, occupations:Array<{occupation:string,count:number}>}|null>}
 */
export async function loadRoster(dir) {
  if (!dir) return null;
  const mtimeMs = await rosterFreshness(dir);
  if (mtimeMs === -1) return null;
  if (rosterCache && rosterCache.dir === dir && rosterCache.mtimeMs === mtimeMs) {
    return rosterCache.roster;
  }
  let raw;
  try {
    raw = JSON.parse(await readFile(join(dir, 'roster.json'), 'utf8'));
  } catch {
    return null; // 损坏的 roster 不抛错：招募页显示空态，不显示错误
  }
  // shadowed = 被 curated/override 消解的重复条目（roster VERSION 口径：total=live+shadowed）。
  // 面板只展示 live 名册，否则「库内总数」会比专家库实际可招募数虚高（用户实测 900 vs 642 对不上）。
  const entries = (Array.isArray(raw && raw.entries) ? raw.entries : [])
    .map(normalizeEntry)
    .filter((entry) => entry.id && !entry.shadowed);
  const occupations = new Map();
  const occZh = new Map();
  for (const entry of entries) {
    occupations.set(entry.occupation, (occupations.get(entry.occupation) || 0) + 1);
    if (entry.occupationZh && !occZh.has(entry.occupation)) occZh.set(entry.occupation, entry.occupationZh);
  }
  const roster = {
    total: entries.length,
    entries,
    occupations: [...occupations.entries()]
      .map(([occupation, count]) => ({ occupation, count, zh: occZh.get(occupation) || '' }))
      .sort((a, b) => b.count - a.count),
  };
  rosterCache = { dir, mtimeMs, roster };
  return roster;
}

/** 线分类关键词表：服务端为唯一口径（客户端不再二次分类，避免与服务端截断错位）。未命中落 shared。 */
const CC_LINES = [
  { id: 'novel', kw: ['小说', '故事', '编剧', '剧本', '虚构', '网文', '长篇', 'novel', 'fiction', 'screenwrit', 'screenplay', 'story'] },
  { id: 'film', kw: ['影视', '视频', '导演', '分镜', '剪辑', '摄影', '镜头', '动漫', '动画', '后期', '特效', 'video', 'film', 'director', 'storyboard', 'footage'] },
  { id: 'comic', kw: ['漫画', '插画', '绘本', '条漫', '画师', 'comic', 'illustrat', 'manga'] },
];

/** 归线：name/nameZh/title/titleEn/role/roleZh/occupationZh/occupationEn 关键词命中；未命中 = shared。 */
export function ccLine(entry) {
  const hay = [entry && entry.name, entry && entry.nameZh, entry && entry.title, entry && entry.titleEn,
    entry && entry.role, entry && entry.roleZh, entry && entry.occupationZh, entry && entry.occupationEn]
    .filter(Boolean).join(' ').toLowerCase();
  for (const g of CC_LINES) { if (g.kw.some((k) => hay.includes(k))) return g.id; }
  return 'shared';
}

/**
 * 搜索：q 匹配 名字/头衔/职业/岗位/id；可按职业过滤；有人设（enriched）的排前面。
 * limit 钳 1–200（蓝图判据）。roster 为 null（库缺失）⇒ 空结果，不抛错。
 * @returns {{total:number, results:Array}} results 为 publicEntry 形状
 */
export function searchExperts(roster, { q = '', occupation = '', line = '', limit = 30 } = {}) {
  const empty = { total: 0, results: [] };
  if (!roster || !Array.isArray(roster.entries)) return empty;
  const needle = String(q || '').trim().toLowerCase();
  let list = roster.entries;
  if (occupation) list = list.filter((entry) => entry.occupation === occupation);
  if (line) list = list.filter((entry) => ccLine(entry) === line);
  if (needle) {
    list = list.filter((entry) =>
      [entry.name, entry.title, entry.titleEn, entry.occupation, entry.occupationZh, entry.occupationEn, entry.role, entry.roleZh, entry.id]
        .some((value) => String(value || '').toLowerCase().includes(needle)),
    );
  }
  const sorted = [...list].sort((a, b) => Number(Boolean(b.enriched)) - Number(Boolean(a.enriched)));
  const capped = Math.max(1, Math.min(Number(limit) || 30, 200));
  return { total: list.length, results: sorted.slice(0, capped).map(publicEntry) };
}
