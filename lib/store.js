/**
 * content-company — 存储层（只此一处开 kv）。
 *
 * 口径（docs/design.md §3）：状态一律进表，人可读；不往 ~/.dsh/ 写自定义记忆文件。
 * 单位名 content_company / version 1 / layout 'per-record'，五张表全部真实使用。
 */

export const STORE_UNIT = 'content_company';
export const TABLES = ['works', 'seats', 'handoffs', 'stage_log', 'knowledge_index'];

export const WORKS_TABLE = 'works';
export const SEATS_TABLE = 'seats';
export const HANDOFFS_TABLE = 'handoffs';
export const STAGE_LOG_TABLE = 'stage_log';
export const KNOWLEDGE_TABLE = 'knowledge_index';

/** 归一化 loadAll() 的表行：storage-json 可能给 Map / Array / 普通对象。 */
export function rowsOf(state, table) {
  const rows = state && state.tables ? (state.tables.get ? state.tables.get(table) : state.tables[table]) : null;
  if (!rows) return [];
  if (rows instanceof Map) return [...rows.values()];
  if (Array.isArray(rows)) return rows;
  return Object.values(rows);
}

/**
 * 打开存储。失败不致命：返回 { store:null, error } 并让上层降级为只读。
 *
 * ★ 实测约束：kv unit 一个 handle 只允许一个活跃持有者
 *   （报错原文：unit 'content_company' is already open; a unit has exactly one live handle）。
 *   插件在同一进程内会被多次激活（per-agent variant / 重新激活），每个 apply 各自 open 必冲突。
 *   ⇒ 模块级共享一个 handle + 引用计数：首个激活真正 open，后续复用；计数归零才 close。
 *   （close 的必要性见 index.js 的 ctx.effect disposer：不 close 会让之后的激活永远打不开。）
 */
let sharedHandle = null;
let sharedError = null;
let refCount = 0;

export async function openStore(ctx) {
  refCount += 1;
  if (sharedHandle) return { store: sharedHandle, error: null };
  if (sharedError) {
    // 上次打开失败过：本次重试一次（可能是宿主 storage 服务尚未就绪）。
    sharedError = null;
  }
  const storage = ctx.get('storage');
  if (!storage || !storage.backend) {
    sharedError = 'storage service unavailable';
    return { store: null, error: sharedError };
  }
  const backend = storage.backend.get('json');
  if (!backend || !backend.kv || !backend.kv.open) {
    sharedError = 'storage.backend.json unavailable';
    return { store: null, error: sharedError };
  }
  try {
    const store = await backend.kv.open({
      name: STORE_UNIT,
      version: 1,
      layout: 'per-record',
      tables: TABLES,
    });
    sharedHandle = store;
    return { store, error: null };
  } catch (error) {
    sharedError = error && error.message ? error.message : String(error);
    return { store: null, error: sharedError };
  }
}

/** 一次激活释放：引用计数归零才真正 close，避免抢走别的激活正在用的 handle。 */
export async function releaseStore() {
  refCount = Math.max(0, refCount - 1);
  if (refCount > 0 || !sharedHandle) return refCount;
  const held = sharedHandle;
  sharedHandle = null;
  if (typeof held.close === 'function') await held.close();
  return refCount;
}

/** loadAll → 归一化后的五表快照，供 status / panel 共用。 */
export async function loadAll(store) {
  const state = await store.loadAll();
  const out = {};
  for (const table of TABLES) out[table] = rowsOf(state, table);
  return out;
}

/** 单行写入：putRecord(table, id, record)。record.id 与 key 一致，便于 restore 归位。 */
export async function put(store, table, id, record) {
  if (!TABLES.includes(table)) throw new Error(`unknown table: ${table}`);
  const payload = { ...(record || {}), id };
  await store.putRecord(table, id, payload);
  return payload;
}

export async function remove(store, table, id) {
  if (!TABLES.includes(table)) throw new Error(`unknown table: ${table}`);
  if (typeof store.removeRecord === 'function') await store.removeRecord(table, id);
  else await store.putRecord(table, id, { id, removed: true });
}

/** 递增序号，用于 stage_log / handoffs 的可排序 id。 */
export function nextSeq(rows) {
  let max = 0;
  for (const row of rows || []) {
    const n = Number(row && row.seq);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}
