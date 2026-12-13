/**
 * roleflow-identity — 存储与身份判定（只此一处开 kv）。
 *
 * 借 content-company/lib/store.js 的实测口径：
 *   · kv unit 一个 handle 只允许一个活跃持有者
 *     （报错原文：unit '…' is already open; a unit has exactly one live handle）
 *     ⇒ 模块级共享 handle + 引用计数，计数归零才 close（不 close 会让之后的激活永远打不开）。
 *   · loadAll() 的表行可能是 Map / Array / 普通对象，统一 rowsOf 归一。
 * 单表 `persons`：渠道内嵌成数组 ⇒ 一次写就是一个人的完整状态，不需要跨表事务。
 */

import { STORE_UNIT, PERSON_TABLE, ROLE_IDS, CHANNEL_TYPES } from './descriptors.mjs';

export function rowsOf(state, table) {
  const rows = state && state.tables ? (state.tables.get ? state.tables.get(table) : state.tables[table]) : null;
  if (!rows) return [];
  if (rows instanceof Map) return [...rows.values()];
  if (Array.isArray(rows)) return rows;
  return Object.values(rows);
}

let sharedHandle = null;
let sharedError = null;
let refCount = 0;

export async function openStore(ctx) {
  refCount += 1;
  if (sharedHandle) return { store: sharedHandle, error: null };
  sharedError = null;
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
      tables: [PERSON_TABLE],
    });
    sharedHandle = store;
    return { store, error: null };
  } catch (error) {
    sharedError = error.message;
    return { store: null, error: sharedError };
  }
}

export function releaseStore() {
  refCount = Math.max(0, refCount - 1);
  if (refCount > 0 || !sharedHandle) return;
  const store = sharedHandle;
  sharedHandle = null;
  Promise.resolve(store.close?.()).catch(() => {});
}

/**
 * 只回活人：`_` 开头是 kv 自己的元数据行；`removed:true` 是删除留下的墓碑行
 * （见 deletePerson：kv 表没有 removeRecord 时只能落墓碑，口径同 lib/store.js:97-101）。
 */
export async function listPersons(store) {
  if (!store) return [];
  const state = await store.loadAll();
  return rowsOf(state, PERSON_TABLE)
    .filter((row) => row && row.id && !row.id.startsWith('_') && !row.removed);
}

/** 审计快照：改前/改后各留一份纯 JSON 行（删除后为 null）。 */
function snapshot(row) {
  return row ? JSON.parse(JSON.stringify(row)) : null;
}

const now = () => new Date().toISOString();

/** 名字 → 稳定 id：能转 ascii slug 就用 slug，否则 `p-<时间戳36>`；重名追加 -2/-3。 */
export function personId(name, taken) {
  const slug = String(name || '').trim().toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  const base = /^[\x20-\x7e]+$/.test(String(name || '')) && slug ? slug : `p-${Date.now().toString(36)}`;
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  return `${base}-${Date.now().toString(36)}`;
}

export function normalizeRoles(roles) {
  const want = Array.isArray(roles) ? roles : (roles ? [roles] : []);
  const ok = want.map((r) => String(r).trim()).filter((r) => ROLE_IDS.includes(r));
  return { ok: [...new Set(ok)], rejected: want.map(String).filter((r) => !ROLE_IDS.includes(r)) };
}

export async function addPerson(store, args = {}) {
  const name = String(args.name || '').trim();
  if (!name) return { ok: false, error: 'name 必填（人的名字）' };
  const { ok: roles, rejected } = normalizeRoles(args.roles);
  if (!roles.length) {
    return { ok: false, error: `roles 至少要一个，取值 ${ROLE_IDS.join('/')}`, rejected };
  }
  const persons = await listPersons(store);
  const taken = new Set(persons.map((p) => p.id));
  const id = personId(name, taken);
  const row = {
    id, name, roles,
    channels: [],
    note: args.note ? String(args.note) : '',
    createdAt: now(), updatedAt: now(),
  };
  await store.putRecord(PERSON_TABLE, id, row);
  return { ok: true, person: row, rolesRejected: rejected };
}

export function findPerson(persons, ref) {
  const key = String(ref || '').trim();
  if (!key) return { person: null, error: 'person 必填（id 或名字）' };
  const byId = persons.find((p) => p.id === key);
  if (byId) return { person: byId, error: null };
  const byName = persons.filter((p) => p.name === key);
  if (byName.length === 1) return { person: byName[0], error: null };
  if (byName.length > 1) {
    // 同名不合并是 D10 的口径，但只说「重名」不给出候选 id，调用方还得再跑一轮去猜是谁。
    return { person: null, error: `名字「${key}」有 ${byName.length} 个人同名，请改用 id`, candidates: byName.map((p) => p.id) };
  }
  return { person: null, error: `没有这个人：${key}（先 roleflow_person_add）` };
}

export async function bindChannel(store, args = {}) {
  const type = String(args.type || '').trim();
  const externalId = String(args.externalId || '').trim();
  if (!CHANNEL_TYPES.includes(type)) {
    return { ok: false, error: `type 取值 ${CHANNEL_TYPES.join('/')}` };
  }
  if (!externalId) return { ok: false, error: 'externalId 必填（该渠道里的身份标识）' };

  const persons = await listPersons(store);
  const { person, error, candidates } = findPerson(persons, args.person);
  // 同名打回时把候选 id 一并给出（口径见 findPerson）。
  if (!person) return { ok: false, error, ...(candidates ? { candidates } : {}) };

  // 同一渠道身份只属于一个人：已被别人绑定就打回，不静默改绑（D10）。
  const holder = persons.find((p) => (p.channels || []).some(
    (c) => c.type === type && c.externalId === externalId && p.id !== person.id,
  ));
  if (holder) {
    return { ok: false, error: `该渠道身份已绑在「${holder.name}」(${holder.id}) 上；改绑要显式走解绑，这里不代做` };
  }

  const channels = person.channels || [];
  const existing = channels.find((c) => c.type === type && c.externalId === externalId);
  if (existing) {
    if (args.sessionKey) existing.sessionKey = String(args.sessionKey);
    if (args.note) existing.note = String(args.note);
  } else {
    channels.push({
      type, externalId,
      sessionKey: args.sessionKey ? String(args.sessionKey) : '',
      note: args.note ? String(args.note) : '',
      boundAt: now(),
    });
  }
  const row = { ...person, channels, updatedAt: now() };
  await store.putRecord(PERSON_TABLE, person.id, row);
  return { ok: true, person: row, created: !existing };
}

/**
 * M1：改一个人的 roles 和/或 note。定位走 findPerson（名字重名打回要求用 id，与 bind 同口径）。
 * roles 传了就整表替换：改角色是权限变更，含非法取值一律打回，
 * 不像 addPerson 那样「收下合法的、丢掉非法的」（那边是登记时的宽容，这边猜不得）。
 * 回执给 before/after 快照，可审计。
 */
export async function updatePerson(store, args = {}) {
  const persons = await listPersons(store);
  const { person, error, candidates } = findPerson(persons, args.person);
  // 同名打回时把候选 id 一并给出（口径见 findPerson）。
  if (!person) return { ok: false, error, ...(candidates ? { candidates } : {}) };

  const patch = {};
  if (args.roles !== undefined) {
    if (!Array.isArray(args.roles)) {
      return { ok: false, error: `roles 要是数组（取值 ${ROLE_IDS.join('/')}）` };
    }
    const wanted = args.roles.map((r) => String(r).trim());
    const bad = wanted.filter((r) => !ROLE_IDS.includes(r));
    if (bad.length) {
      return { ok: false, error: `roles 含非法取值：${bad.join(', ')}；可用 ${ROLE_IDS.join('/')}` };
    }
    if (!wanted.length) {
      return { ok: false, error: `roles 至少要一个，取值 ${ROLE_IDS.join('/')}` };
    }
    patch.roles = [...new Set(wanted)];
  }
  if (args.note !== undefined) {
    if (args.note !== null && typeof args.note !== 'string') {
      return { ok: false, error: 'note 要是字符串（清空就传空串）' };
    }
    patch.note = args.note === null ? '' : args.note;
  }
  const fields = Object.keys(patch);
  if (!fields.length) {
    return { ok: false, error: `至少改一个字段：roles 或 note（person="${args.person ?? ''}"）` };
  }

  const before = snapshot(person);
  const row = { ...person, ...patch, updatedAt: now() };
  await store.putRecord(PERSON_TABLE, person.id, row);
  return { ok: true, changed: fields.length, fields, before, after: snapshot(row) };
}

/**
 * M1：摘掉一个人的**一条**渠道绑定。摘不存在的绝不静默成功：点名是谁名下没有哪条渠道，
 * 并把他现有渠道列出来（多半是 externalId 打错）。只删这一条，其它渠道原样留着。
 */
export async function unbindChannel(store, args = {}) {
  const type = String(args.type || '').trim();
  const externalId = String(args.externalId || '').trim();
  if (!CHANNEL_TYPES.includes(type)) {
    return { ok: false, error: `type 取值 ${CHANNEL_TYPES.join('/')}` };
  }
  if (!externalId) return { ok: false, error: 'externalId 必填（该渠道里的身份标识）' };

  const persons = await listPersons(store);
  const { person, error, candidates } = findPerson(persons, args.person);
  // 同名打回时把候选 id 一并给出（口径见 findPerson）。
  if (!person) return { ok: false, error, ...(candidates ? { candidates } : {}) };

  const channels = person.channels || [];
  const kept = channels.filter((c) => !(c.type === type && c.externalId === externalId));
  if (kept.length === channels.length) {
    return {
      ok: false,
      error: `「${person.name}」(${person.id}) 名下没有这条渠道：${type}/${externalId}`,
      missing: { type, externalId },
      boundChannels: channels.map((c) => ({ type: c.type, externalId: c.externalId })),
      changed: 0, before: snapshot(person), after: snapshot(person),
    };
  }

  const before = snapshot(person);
  const row = { ...person, channels: kept, updatedAt: now() };
  await store.putRecord(PERSON_TABLE, person.id, row);
  return {
    ok: true, changed: channels.length - kept.length,
    removed: { type, externalId },
    before, after: snapshot(row),
    note: `这条渠道身份之后 roleflow_whoami 会回 needsBinding（要改绑先解绑再 bind）`,
  };
}

/**
 * M1：删一个人 + 他的全部绑定。破坏性操作按仓库风格必须显式 confirm 且内容含该人 id
 * （同 canvas_provider_delete / forget 的防误删），id 不匹配就打回，绝不删。
 * 存储侧沿用 lib/store.js:97-101 的口径：kv 有 removeRecord 就真删，没有就落 removed:true 墓碑；
 * 两条路都被 listPersons 过滤掉，而 whoami/面板只走 listPersons ⇒ 删完不再命中。
 */
export async function deletePerson(store, args = {}) {
  const persons = await listPersons(store);
  const { person, error, candidates } = findPerson(persons, args.person);
  // 同名打回时把候选 id 一并给出（口径见 findPerson）。
  if (!person) return { ok: false, error, ...(candidates ? { candidates } : {}) };

  const confirm = args.confirm === undefined ? '' : String(args.confirm);
  if (!confirm.trim()) {
    return {
      ok: false, changed: 0,
      error: `删除必须带 confirm，内容要包含该人 id：${person.id}`,
      person: { id: person.id, name: person.name },
    };
  }
  if (!confirm.includes(person.id)) {
    return {
      ok: false, changed: 0,
      error: `confirm 内容必须包含该人 id「${person.id}」；当前 confirm="${confirm}"`,
      person: { id: person.id, name: person.name },
    };
  }

  const before = snapshot(person);
  const removedChannels = (person.channels || []).map((c) => ({ type: c.type, externalId: c.externalId }));
  if (typeof store.removeRecord === 'function') {
    await store.removeRecord(PERSON_TABLE, person.id);
  } else {
    await store.putRecord(PERSON_TABLE, person.id, { id: person.id, removed: true, removedAt: now() });
  }
  return {
    // changed = 改动的记录条数：一个人一行（他的绑定都在这一行里），条数另由 removedChannels 计数。
    ok: true, changed: 1,
    deleted: { id: person.id, name: person.name },
    removedChannels,
    before, after: null,
  };
}


/**
 * 只读身份判定。顺序：(type,externalId) 精确 → sessionKey 精确 → 只给 externalId 时跨渠道找。
 * 命中不了绝不猜人：needsBinding:true + 已有人员当候选（M0 验收：同一人两个渠道归到一行）。
 */
export async function whoami(store, args = {}) {
  const type = args.type ? String(args.type).trim() : '';
  const externalId = args.externalId ? String(args.externalId).trim() : '';
  const sessionKey = args.sessionKey ? String(args.sessionKey).trim() : '';
  if (!type && !externalId && !sessionKey) {
    return { ok: false, error: '至少给 type+externalId 或 sessionKey 之一' };
  }
  const persons = await listPersons(store);
  const matchChannel = (p, c) => {
    if (externalId && c.externalId === externalId && (!type || c.type === type)) return true;
    if (sessionKey && c.sessionKey && c.sessionKey === sessionKey) return true;
    return false;
  };
  const hits = [];
  for (const p of persons) {
    // ★ 必须显式传 person：Array.filter 只给 (element, index, array)，
    //   直接 .filter(matchChannel) 会让第二参变成下标 ⇒ c.externalId 恒 undefined，永不命中。
    //   实测：M0 验收里 qq/10001 明明已绑（bind 的 holder 检查能读到），whoami 却回 needsBinding。
    const ch = (p.channels || []).filter((c) => matchChannel(p, c));
    if (ch.length) hits.push({ person: p, via: ch });
  }
  if (hits.length === 1) {
    const { person, via } = hits[0];
    return {
      ok: true, matched: true,
      person: { id: person.id, name: person.name, roles: person.roles },
      via: via.map((c) => ({ type: c.type, externalId: c.externalId, sessionKey: c.sessionKey || null })),
      channels: (person.channels || []).map((c) => ({ type: c.type, externalId: c.externalId })),
    };
  }
  if (hits.length > 1) {
    return {
      ok: true, matched: false, ambiguous: true,
      reason: '多个人的渠道身份撞了（同一 externalId 绑到多人，或一次查询命中多人）',
      candidates: hits.map((h) => ({ id: h.person.id, name: h.person.name, roles: h.person.roles })),
    };
  }
  return {
    ok: true, matched: false, needsBinding: true,
    reason: '没有这条渠道身份的绑定记录 —— 不猜人，请先 roleflow_person_bind',
    knownPersons: persons.map((p) => ({ id: p.id, name: p.name, roles: p.roles })),
  };
}
