/**
 * tests/store-tables.test.js — lib/store.js 表扩容与读写口径（TECHNICAL §6.2）。
 *
 * 钉五件事（QA D3 判据）：
 *   ① TABLES = 12 张（老 5 张在前且顺序不变 + 7 张新表在后）——老表行为不变的前提是清单只加不改；
 *   ② 新表 put/rowsOf 往返（含未知表拒写、remove 双路）；
 *   ③ rowsOf 三形态（Map / Array / 普通对象）与 loadAll 归一化；
 *   ④ openStore 失败降级：storage 缺失 / json 后端缺失都回 {store:null, error}，绝不抛；
 *   ⑤ openStore 成功路径的打开参数（unit 名 / per-record / 12 张表）与 releaseStore 引用计数。
 * ⚠ store.js 用模块级 sharedHandle + refCount：本文件内用例按「降级在前、成功在后、
 *   末尾循环 release 到 0」排序，避免共享 handle 串场。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STORE_UNIT, TABLES,
  rowsOf, openStore, releaseStore, loadAll, put, remove, nextSeq,
} from '../lib/store.js';

const OLD_FIVE = ['works', 'seats', 'handoffs', 'stage_log', 'knowledge_index'];
const NEW_SEVEN = ['tasks', 'pipeline', 'topics', 'discussions', 'discussion_msgs', 'recruits', 'work_settings'];

/** 内存假 store：记录 putRecord 调用，loadAll 回写进去的行。 */
function fakeStore() {
  const rows = new Map();
  let closed = 0;
  return {
    rows,
    async loadAll() { return { tables: rows }; },
    async putRecord(table, id, payload) {
      if (!rows.has(table)) rows.set(table, new Map());
      rows.get(table).set(id, payload);
      return payload;
    },
    async close() { closed += 1; },
    get closed() { return closed; },
  };
}

test('① TABLES=12：老 5 张在前且逐位不变，7 张新表在后', () => {
  assert.equal(TABLES.length, 12);
  assert.deepEqual(TABLES.slice(0, 5), OLD_FIVE, '老 5 表必须原序在前（restore/基线测试依赖位置）');
  assert.deepEqual(TABLES.slice(5), NEW_SEVEN);
  for (const t of NEW_SEVEN) assert.ok(TABLES.includes(t), `新表 ${t} 必须在清单里`);
  assert.equal(new Set(TABLES).size, 12, '不允许重名表');
});

test('② put 往返：新表写入带 id 的 payload，rowsOf 读得回来；未知表拒写', async () => {
  const store = fakeStore();
  // 7 张新表逐一写一行再读回（记录形状各挑一个真实字段）
  const samples = [
    ['tasks', 'task-1', { work: 'demo', unit: '1', stage: 'script', status: 'todo' }],
    ['pipeline', 'demo:chapter', { work: 'demo', stage: 'chapter', status: 'active' }],
    ['topics', 'demo-topic-1', { work: 'demo', title: '悬疑', status: 'candidate' }],
    ['discussions', 'demo-disc-1', { work: 'demo', kind: 'creation', status: 'open' }],
    ['discussion_msgs', 'demo-disc-1-msg-1', { discussionId: 'demo-disc-1', text: '开场' }],
    ['recruits', 'demo-recruit-1', { work: 'demo', name: '编辑', status: 'recruited' }],
    ['work_settings', 'demo', { work: 'demo', topicConfirmed: false }],
  ];
  for (const [table, id, record] of samples) {
    const payload = await put(store, table, id, record);
    assert.equal(payload.id, id, 'put 的 payload 必须带 id（record.id 与 key 一致）');
    const { id: _omitId, ...rest } = payload;
    assert.deepEqual(rest, record, 'payload 应原样携带 record 字段');
  }
  const state = { tables: store.rows };
  for (const [table, id] of samples) {
    const rows = rowsOf(state, table);
    assert.equal(rows.length, 1, `${table} 应读回 1 行`);
    assert.equal(rows[0].id, id);
  }
  // 未知表：put/remove 都 throw（防手滑写进不存在的表）
  await assert.rejects(() => put(store, 'no_such_table', 'x', {}), /unknown table: no_such_table/);
  await assert.rejects(() => remove(store, 'no_such_table', 'x'), /unknown table: no_such_table/);
  // remove 双路：无 removeRecord ⇒ 落 removed:true 墓碑
  await remove(store, 'topics', 'demo-topic-1');
  const tomb = rowsOf({ tables: store.rows }, 'topics')[0];
  assert.equal(tomb.id, 'demo-topic-1');
  assert.equal(tomb.removed, true, '无 removeRecord 时 remove 应落墓碑');
  // 有 removeRecord ⇒ 真删
  const store2 = fakeStore();
  store2.removeRecord = async (table, id) => { store2.rows.get(table)?.delete(id); };
  await put(store2, 'topics', 't1', { work: 'demo' });
  await remove(store2, 'topics', 't1');
  assert.deepEqual(rowsOf({ tables: store2.rows }, 'topics'), [], '有 removeRecord 时应真删');
});

test('③ rowsOf 三形态 + loadAll 归一化 + nextSeq', async () => {
  // Map 形态
  const mapState = { tables: new Map([['topics', new Map([['a', { id: 'a' }]])]]) };
  assert.deepEqual(rowsOf(mapState, 'topics'), [{ id: 'a' }]);
  // Array 形态
  assert.deepEqual(rowsOf({ tables: { topics: [{ id: 'b' }] } }, 'topics'), [{ id: 'b' }]);
  // 普通对象形态（key→row）
  assert.deepEqual(rowsOf({ tables: { topics: { b: { id: 'b' } } } }, 'topics'), [{ id: 'b' }]);
  // 缺表 / 空 state ⇒ []
  assert.deepEqual(rowsOf(mapState, 'nope'), []);
  assert.deepEqual(rowsOf(null, 'topics'), []);
  // loadAll：12 张表逐一出现在结果里（缺的给 []）
  const store = fakeStore();
  await put(store, 'works', 'w1', { name: '书' });
  const snap = await loadAll(store);
  assert.deepEqual(Object.keys(snap), TABLES, 'loadAll 必须按 TABLES 清单出全 12 个键');
  assert.equal(snap.works.length, 1);
  assert.deepEqual(snap.topics, []);
  // nextSeq：空 ⇒ 1；取最大有限 seq+1；脏值（非数字/负数/无穷）不参与
  assert.equal(nextSeq([]), 1);
  assert.equal(nextSeq([{ seq: 3 }, { seq: 7 }, { seq: 'x' }]), 8);
  assert.equal(nextSeq([{ seq: -2 }, { seq: Infinity }, { seq: null }]), 1);
  assert.equal(nextSeq(null), 1);
});

test('④ openStore 失败降级：storage 缺失 / json 后端缺失都回 {store:null,error}，不抛', async () => {
  const noStorage = await openStore({ get: () => null });
  assert.equal(noStorage.store, null);
  assert.equal(noStorage.error, 'storage service unavailable');

  const noBackend = await openStore({ get: () => ({ backend: { get: () => null } }) });
  assert.equal(noBackend.store, null);
  assert.equal(noBackend.error, 'storage.backend.json unavailable');

  // 上次失败不清场：下一次 openStore 会重试一次（宿主 storage 可能晚就绪）
  const kv = fakeStore();
  const okCtx = {
    get: (name) => (name === 'storage'
      ? { backend: { get: (kind) => (kind === 'json' ? { kv: { open: async () => kv } } : null) } }
      : null),
  };
  const retried = await openStore(okCtx);
  assert.equal(retried.error, null, '失败后的下一次 open 应重试成功');
  assert.equal(retried.store, kv);
  // 收尾：把引用计数放到 0 并确认 close 被调（不 close 会让之后的激活永远打不开）
  while ((await releaseStore()) > 0) { /* drain */ }
  assert.ok(kv.closed >= 1, '计数归零必须 close 共享 handle');
});

test('⑤ openStore 成功路径：打开参数钉死（unit/per-record/12 张表）+ 共享 handle 复用', async () => {
  // 上一步已 drain 到 refCount=0、sharedHandle=null；这一步重新打开
  const kv = fakeStore();
  const specs = [];
  const ctx = {
    get: (name) => (name === 'storage'
      ? { backend: { get: (kind) => (kind === 'json' ? { kv: { open: async (spec) => { specs.push(spec); return kv; } } } : null) } }
      : null),
  };
  const first = await openStore(ctx);
  assert.equal(first.error, null);
  assert.equal(specs.length, 1);
  assert.equal(specs[0].name, STORE_UNIT);
  assert.equal(specs[0].version, 1);
  assert.equal(specs[0].layout, 'per-record');
  assert.deepEqual(specs[0].tables, TABLES, '打开时的表清单必须与 TABLES 一致（漏一张就是读空表）');
  // 二次 open 复用同一 handle，不再碰 backend（一个 handle 只许一个活跃持有者）
  const second = await openStore(ctx);
  assert.equal(second.store, first.store);
  assert.equal(specs.length, 1, '复用共享 handle 时不得再次 open');
  while ((await releaseStore()) > 0) { /* drain */ }
});
