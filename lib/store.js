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
 * 参照 dsh-company/index.js:481 openStore() 的写法（借形态不借语义）。
 */
export async function openStore(ctx) {
  const storage = ctx.get('storage');
  if (!storage || !storage.backend) return { store: null, error: 'storage service unavailable' };
  const backend = storage.backend.get('json');
  if (!backend || !backend.kv || !backend.kv.open) return { store: null, error: 'storage.backend.json unavailable' };
  try {
    const store = await backend.kv.open({
      name: STORE_UNIT,
      version: 1,
      layout: 'per-record',
      tables: TABLES,
    });
    return { store, error: null };
  } catch (error) {
    return { store: null, error: error && error.message ? error.message : String(error) };
  }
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
