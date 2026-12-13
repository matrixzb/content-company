/**
 * M0 身份层回归测试（不依赖宿主：假 kv store 走同一套 loadAll/putRecord 形状）。
 *
 * 为什么必须有这份测试：2026-12-13 的 M0 实机验收里，`roleflow_whoami` 对**已绑定**的
 * qq/10001 回了 needsBinding —— add/bind 都 ok、bind 的「已被别人绑定」检查能读到 channels，
 * 但 whoami 永不命中。根因是 `whoami` 里 `(p.channels || []).filter(matchChannel)`：
 * `matchChannel(p, c)` 是两参函数，`Array.filter` 只传 (element, index, array)，
 * 于是第二参变成下标、`c.externalId` 恒 undefined。⇒ 下面「精确命中」那条就是这条的锁。
 *
 * M1 补的 update/unbind/delete 用例在同一份假 store 上跑（口径不变），锁三件事：
 * update 之后 whoami 读到的角色已变；unbind 只摘一条渠道、其余照常命中且摘不到时 ok:false；
 * delete 没有含 id 的 confirm 就不动手，删干净后 whoami 与候选清单都不再出现这个人。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addPerson, bindChannel, whoami, listPersons,
  updatePerson, unbindChannel, deletePerson,
} from '../lib/host.mjs';
import { PERSON_TABLE, TOOL_NAMES, TOOL_DEFINITIONS } from '../lib/descriptors.mjs';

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

/* ---------- M1 补的三个工具：update / unbind / delete ---------- */

test('person_update：改 roles 后 whoami 读到的 roles 已变（回执带 before/after）', async () => {
  const s = fakeStore();
  await addPerson(s, { name: '小陈', roles: ['dev'], note: '只开发' });
  await bindChannel(s, { person: '小陈', type: 'qq', externalId: '10001' });

  const before = await whoami(s, { type: 'qq', externalId: '10001' });
  assert.deepEqual(before.person.roles, ['dev']);

  const r = await updatePerson(s, { person: '小陈', roles: ['qa', 'review'] });
  assert.equal(r.ok, true);
  assert.equal(r.changed, 1, '改了 roles 一个字段 ⇒ changed=1');
  assert.deepEqual(r.before.roles, ['dev'], 'before 快照是改前');
  assert.deepEqual(r.after.roles, ['qa', 'review'], 'after 快照是改后');

  const after = await whoami(s, { type: 'qq', externalId: '10001' });
  assert.equal(after.matched, true);
  assert.deepEqual(after.person.roles, ['qa', 'review'], 'whoami 必须读到新角色');
  assert.equal(after.person.id, r.after.id, '改角色不换人、不换 id');
});

test('person_update：note 单独可改；非法角色/空 roles/没字段都被打回', async () => {
  const s = fakeStore();
  await addPerson(s, { name: '小陈', roles: ['dev'], note: '旧备注' });

  const noteOnly = await updatePerson(s, { person: '小陈', note: '新备注' });
  assert.equal(noteOnly.ok, true);
  assert.deepEqual(noteOnly.after.roles, ['dev'], '只改 note 时 roles 不动');
  assert.equal(noteOnly.after.note, '新备注');

  const badRole = await updatePerson(s, { person: '小陈', roles: ['dev', 'boss'] });
  assert.equal(badRole.ok, false);
  assert.match(badRole.error, /roles 含非法取值：boss/);

  const emptyRoles = await updatePerson(s, { person: '小陈', roles: [] });
  assert.equal(emptyRoles.ok, false);
  assert.match(emptyRoles.error, /roles 至少要一个/);

  const notArray = await updatePerson(s, { person: '小陈', roles: 'dev' });
  assert.equal(notArray.ok, false);
  assert.match(notArray.error, /roles 要是数组/);

  const nothing = await updatePerson(s, { person: '小陈' });
  assert.equal(nothing.ok, false);
  assert.match(nothing.error, /至少改一个字段/);

  const gone = await updatePerson(s, { person: '不存在的人', roles: ['dev'] });
  assert.equal(gone.ok, false);
  assert.match(gone.error, /没有这个人/);

  const chen = (await listPersons(s)).find((p) => p.name === '小陈');
  assert.deepEqual(chen.roles, ['dev'], '被打回的那几次不该改动角色');
  assert.equal(chen.note, '新备注', '只有合法的那次落了盘');
});

test('person_update：名字重名必须打回要求用 id（与 bind 同口径）', async () => {
  const s = fakeStore();
  const a = await addPerson(s, { name: '阿乔', roles: ['dev'] });
  const b = await addPerson(s, { name: '阿乔', roles: ['qa'] });
  assert.notEqual(a.person.id, b.person.id, '同名不合并：两条记录、两个 id');

  const r = await updatePerson(s, { person: '阿乔', roles: ['review'] });
  assert.equal(r.ok, false);
  assert.match(r.error, /同名/);
  assert.ok(Array.isArray(r.candidates) && r.candidates.length === 2, '打回应给出候选 id');

  const byId = await updatePerson(s, { person: a.person.id, roles: ['review'] });
  assert.equal(byId.ok, true, '换成 id 就能改');
  const stillQa = (await listPersons(s)).find((p) => p.roles.includes('qa'));
  assert.equal(stillQa.name, '阿乔', '另一个同名的人不受影响');
});

test('person_unbind：只摘一条渠道，另一条照常命中；摘完这条回 needsBinding', async () => {
  const s = fakeStore();
  await addPerson(s, { name: '小周', roles: ['dev', 'accept'] });
  await bindChannel(s, { person: '小周', type: 'qq', externalId: '10001' });
  await bindChannel(s, { person: '小周', type: 'wechat', externalId: 'wx-xiao' });

  const r = await unbindChannel(s, { person: '小周', type: 'qq', externalId: '10001' });
  assert.equal(r.ok, true);
  assert.equal(r.changed, 1);
  assert.deepEqual(r.removed, { type: 'qq', externalId: '10001' });
  assert.equal(r.before.channels.length, 2, 'before 快照有两条渠道');
  assert.equal(r.after.channels.length, 1, 'after 只剩另一条');

  const loosed = await whoami(s, { type: 'qq', externalId: '10001' });
  assert.equal(loosed.needsBinding, true, '摘掉的渠道身份之后不该再命中（不猜人）');

  const kept = await whoami(s, { type: 'wechat', externalId: 'wx-xiao' });
  assert.equal(kept.matched, true, '同一人其它渠道必须照常命中');
  assert.equal(kept.person.name, '小周');
});

test('person_unbind：目标不存在 → ok:false 且点名缺什么、数据未变', async () => {
  const s = fakeStore();
  await addPerson(s, { name: '小周', roles: ['dev'] });
  await bindChannel(s, { person: '小周', type: 'qq', externalId: '10001' });

  const wrongExt = await unbindChannel(s, { person: '小周', type: 'qq', externalId: '88888' });
  assert.equal(wrongExt.ok, false, '绝不静默成功');
  assert.match(wrongExt.error, /名下没有这条渠道：qq\/88888/);
  assert.equal(wrongExt.changed, 0);
  assert.deepEqual(wrongExt.boundChannels, [{ type: 'qq', externalId: '10001' }], '要能看到现有渠道');

  const wrongType = await unbindChannel(s, { person: '小周', type: 'wechat', externalId: '10001' });
  assert.equal(wrongType.ok, false, 'externalId 对但渠道类型不对也算没这条');

  const badType = await unbindChannel(s, { person: '小周', type: 'sms', externalId: '10001' });
  assert.equal(badType.ok, false);
  assert.match(badType.error, /type 取值/);

  const noPerson = await unbindChannel(s, { person: '没人', type: 'qq', externalId: '10001' });
  assert.equal(noPerson.ok, false);
  assert.match(noPerson.error, /没有这个人/);

  const zhou = (await listPersons(s)).find((p) => p.name === '小周');
  assert.equal((zhou.channels || []).length, 1, '几次打回都没改动数据');
  assert.equal(zhou.channels[0].externalId, '10001');
});

test('person_unbind + bind：解绑后同一渠道身份可绑给别人（改绑 = 先解绑再绑定）', async () => {
  const s = fakeStore();
  await addPerson(s, { name: '小周', roles: ['dev'] });
  await addPerson(s, { name: '小陈', roles: ['qa'] });
  await bindChannel(s, { person: '小周', type: 'qq', externalId: '10001' });

  const steal = await bindChannel(s, { person: '小陈', type: 'qq', externalId: '10001' });
  assert.equal(steal.ok, false, '绑定阶段仍然不许静默改绑');

  const off = await unbindChannel(s, { person: '小周', type: 'qq', externalId: '10001' });
  assert.equal(off.ok, true);
  const rebind = await bindChannel(s, { person: '小陈', type: 'qq', externalId: '10001' });
  assert.equal(rebind.ok, true, '解绑之后可以显式绑给别人');

  const hit = await whoami(s, { type: 'qq', externalId: '10001' });
  assert.equal(hit.person.name, '小陈');
  const old = (await listPersons(s)).find((p) => p.name === '小周');
  assert.equal((old.channels || []).length, 0, '小周的渠道已摘干净');
});

test('person_delete：confirm 缺失或不含该 id → 拒绝，人还在', async () => {
  const s = fakeStore();
  const p = await addPerson(s, { name: '小周', roles: ['dev'] });
  await bindChannel(s, { person: '小周', type: 'qq', externalId: '10001' });

  const noConfirm = await deletePerson(s, { person: '小周' });
  assert.equal(noConfirm.ok, false);
  assert.match(noConfirm.error, /必须带 confirm/);
  assert.ok(noConfirm.error.includes(p.person.id), '错误原文要告出该用的 id');

  const blank = await deletePerson(s, { person: '小周', confirm: '   ' });
  assert.equal(blank.ok, false, '空白 confirm 不算确认');

  const wrongId = await deletePerson(s, { person: '小周', confirm: '确定删除 xiaozhou-other' });
  assert.equal(wrongId.ok, false);
  assert.match(wrongId.error, /confirm 内容必须包含该人 id/);

  const still = await whoami(s, { type: 'qq', externalId: '10001' });
  assert.equal(still.matched, true, '被拒的删除绝不能动手');
});

test('person_delete：confirm 含 id → 删掉人与全部绑定，whoami 不再命中', async () => {
  const s = fakeStore();
  const p = await addPerson(s, { name: '小周', roles: ['dev', 'accept'] });
  await bindChannel(s, { person: '小周', type: 'qq', externalId: '10001' });
  await bindChannel(s, { person: '小周', type: 'wechat', externalId: 'wx-xiao' });
  await addPerson(s, { name: '小陈', roles: ['qa'] });

  const r = await deletePerson(s, { person: '小周', confirm: `确定删除 ${p.person.id}` });
  assert.equal(r.ok, true);
  assert.equal(r.changed, 1, 'changed=改动的记录条数（一人一行），绑定另由 removedChannels 计数');
  assert.deepEqual(r.deleted, { id: p.person.id, name: '小周' });
  assert.equal(r.removedChannels.length, 2, '全部绑定都要列出来（审计）');
  assert.equal(r.before.roles.length, 2);
  assert.equal(r.after, null, '删完 after 为空');

  assert.equal((await listPersons(s)).length, 1, '只剩小陈：别人不受影响');
  for (const q of [{ type: 'qq', externalId: '10001' }, { type: 'wechat', externalId: 'wx-xiao' }]) {
    const miss = await whoami(s, q);
    assert.equal(miss.matched, false, `${q.type}/${q.externalId} 不该再命中已删的人`);
    assert.equal(miss.needsBinding, true);
    assert.deepEqual(miss.knownPersons.map((k) => k.name), ['小陈'], '候选清单里也不该有已删的人');
  }

  // 这个假 kv 没有 removeRecord ⇒ 走墓碑行（口径同 lib/store.js:97-101）；
  // listPersons 过滤 removed，所以面板与 whoami 都看不到他。真 kv 若支持 removeRecord 则直接少一行。
  assert.equal(s.table.get(p.person.id).removed, true, '没有 removeRecord 时落墓碑行');
});

test('工具表：六个工具齐全且 delete 必须 required confirm', async () => {
  assert.deepEqual(TOOL_NAMES, [
    'roleflow_person_add', 'roleflow_person_bind', 'roleflow_whoami',
    'roleflow_person_update', 'roleflow_person_unbind', 'roleflow_person_delete',
  ]);
  const byName = new Map(TOOL_DEFINITIONS.map((d) => [d.name, d]));
  assert.equal(byName.size, 6, '不多不少六个工具（不允许偷偷加第 4 个）');
  for (const name of TOOL_NAMES) {
    const def = byName.get(name);
    assert.ok(def, `${name} 有定义`);
    assert.equal(def.parameters.additionalProperties, false);
    assert.ok(def.output, `${name} 有 output 渲染器`);
  }
  assert.deepEqual(byName.get('roleflow_person_delete').parameters.required, ['person', 'confirm']);
  assert.deepEqual(byName.get('roleflow_person_unbind').parameters.required, ['person', 'type', 'externalId']);
  assert.deepEqual(byName.get('roleflow_person_update').parameters.required, ['person']);
});
