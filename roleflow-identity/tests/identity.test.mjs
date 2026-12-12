/**
 * M0 身份层回归测试（不依赖宿主：假 kv store 走同一套 loadAll/putRecord 形状）。
 *
 * 为什么必须有这份测试：2026-12-13 的 M0 实机验收里，`roleflow_whoami` 对**已绑定**的
 * qq/10001 回了 needsBinding —— add/bind 都 ok、bind 的「已被别人绑定」检查能读到 channels，
 * 但 whoami 永不命中。根因是 `whoami` 里 `(p.channels || []).filter(matchChannel)`：
 * `matchChannel(p, c)` 是两参函数，`Array.filter` 只传 (element, index, array)，
 * 于是第二参变成下标、`c.externalId` 恒 undefined。⇒ 下面「精确命中」那条就是这条的锁。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { addPerson, bindChannel, whoami, listPersons } from '../lib/host.mjs';
import { PERSON_TABLE } from '../lib/descriptors.mjs';

/** 假 store：形状对齐 storage.backend.json 的 kv（loadAll → {tables:Map}，表本身也是 Map(id→row)）。 */
function fakeStore() {
  const table = new Map();
  return {
    table,
    async loadAll() {
      const copy = new Map();
      for (const [id, row] of table) copy.set(id, structuredClone(row));
      return { tables: new Map([[PERSON_TABLE, copy]]) };
    },
    async putRecord(name, id, row) {
      if (name !== PERSON_TABLE) throw new Error(`unexpected table ${name}`);
      table.set(id, structuredClone(row));
      return row;
    },
    async close() {},
  };
}

test('addPerson：写入成功且非法角色被挡（角色固定五个，D4）', async () => {
  const s = fakeStore();
  const r = await addPerson(s, { name: '小陈', roles: ['dev', 'accept', 'boss'] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.person.roles, ['dev', 'accept'], '非法角色 boss 应被剔掉');

  const bad = await addPerson(s, { name: '没人', roles: ['boss'] });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /roles 至少要一个/);

  assert.equal((await listPersons(s)).length, 1, '非法的那条不该落盘');
});

test('bindChannel：同一渠道身份不许静默改绑（D10）', async () => {
  const s = fakeStore();
  await addPerson(s, { name: '小周', roles: ['dev'] });
  await addPerson(s, { name: '小陈', roles: ['dev'] });

  const first = await bindChannel(s, { person: '小周', type: 'qq', externalId: '10001' });
  assert.equal(first.ok, true);
  assert.equal(first.created, true);

  const steal = await bindChannel(s, { person: '小陈', type: 'qq', externalId: '10001' });
  assert.equal(steal.ok, false);
  assert.match(steal.error, /已绑在「小周」/);

  const chen = (await listPersons(s)).find((p) => p.name === '小陈');
  assert.equal((chen.channels || []).length, 0, '打回后不该留下任何渠道');
});

test('whoami：(type,externalId) 精确命中已绑定的人 ← filter 传参 bug 的回归锁', async () => {
  const s = fakeStore();
  await addPerson(s, { name: '小周', roles: ['dev', 'accept'] });
  await bindChannel(s, { person: '小周', type: 'qq', externalId: '10001', sessionKey: 'sess-qq' });
  await bindChannel(s, { person: '小周', type: 'wechat', externalId: 'wx-xiao' });

  const hit = await whoami(s, { type: 'qq', externalId: '10001' });
  assert.equal(hit.ok, true);
  assert.equal(hit.matched, true, '已绑定的渠道必须命中（曾因 filter(matchChannel) 恒不命中）');
  assert.ok(!hit.needsBinding, '命中分支不该带 needsBinding（实测该分支不回这个键）');
  assert.equal(hit.person.name, '小周');
  assert.deepEqual(hit.person.roles, ['dev', 'accept']);
});

test('whoami：只给 externalId 也能跨渠道找到；sessionKey 也算命中', async () => {
  const s = fakeStore();
  await addPerson(s, { name: '小林', roles: ['qa'] });
  await bindChannel(s, { person: '小林', type: 'web', externalId: 'web-7', sessionKey: 'sk-9' });

  const byExt = await whoami(s, { externalId: 'web-7' });
  assert.equal(byExt.matched, true);
  assert.equal(byExt.person.roles[0], 'qa');

  const byKey = await whoami(s, { sessionKey: 'sk-9' });
  assert.equal(byKey.matched, true);
});

test('whoami：查不到就 needsBinding + 候选清单，绝不猜人（D10）', async () => {
  const s = fakeStore();
  await addPerson(s, { name: '小陈', roles: ['dev'] });
  const miss = await whoami(s, { type: 'qq', externalId: '99999-not-exist' });
  assert.equal(miss.ok, true);
  assert.equal(miss.matched, false);
  assert.equal(miss.needsBinding, true);
  assert.ok(miss.person === null || miss.person === undefined,
    'needsBinding 分支不该带 person（实测该分支根本不回这个键）');
  assert.deepEqual(miss.knownPersons.map((p) => p.name), ['小陈']);
});

test('whoami：空参数直接打回，不返回猜测', async () => {
  const s = fakeStore();
  const r = await whoami(s, {});
  assert.equal(r.ok, false);
  assert.match(r.error, /至少给/);
});
