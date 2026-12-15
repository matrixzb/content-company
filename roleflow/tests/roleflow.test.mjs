/**
 * M2 角色层回归测试（假 kv store，形状对齐 storage.backend.json 的 kv：
 * loadAll → {tables:Map(name→Map(id→row))}、putRecord、close —— 与
 * roleflow-identity/tests/identity.test.mjs:23-40 同一口径，只是表有三张）。
 *
 * 锁的是 PLAN §9 M2 的两条验收判据（docs/PLAN-ROLEFLOW-PLUGIN.md:284）：
 *   ① 同人既开发又验收 → 被拒并留 soa-violation；
 *   ② 同人跨任务多角色 → 允许。
 * 外加委托的审计链、配额按 scope 计数（global 计入所有 scope、过期的不计）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  grantRole, revokeRoles, delegateRole, listHolds, soaCheck, roleSummary, listRoles, listViolations,
} from '../lib/store.mjs';
import { TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS, ROLE_IDS } from '../lib/descriptors.mjs';

/** 假 store：三张表都是 Map(id→row)，与真 kv 的 loadAll/putRecord 形状一致。 */
function fakeStore() {
  const tables = new Map([
    [TABLE_ROLES, new Map()],
    [TABLE_HOLDS, new Map()],
    [TABLE_VIOLATIONS, new Map()],
  ]);
  return {
    async loadAll() {
      const copy = new Map();
      for (const [name, t] of tables) {
        const c = new Map();
        for (const [id, row] of t) c.set(id, structuredClone(row));
        copy.set(name, c);
      }
      return { tables: copy };
    },
    async putRecord(name, id, row) {
      if (!tables.has(name)) throw new Error(`unexpected table ${name}`);
      // 真宿主键校验（storage.backend.json 要求 per-record key 匹配 /^[A-Za-z0-9_-]+$/）：
      // store.mjs 若漏包 safeKey 这里当场红——别让真宿主再炸一次（2026-12-15 教训）。
      if (!/^[A-Za-z0-9_-]+$/.test(String(id))) throw new Error(`per-record key '${id}' is not path-safe`);
      tables.get(name).set(id, structuredClone(row));
      return row;
    },
    async close() {},
  };
}

const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString();

/* ---------- 角色定义 ---------- */

test('存储打开时种子五个默认角色，dev↔accept 互为互斥', async () => {
  const s = fakeStore();
  const roles = await listRoles(s);
  assert.deepEqual(roles.map((r) => r.id).sort(), [...ROLE_IDS].sort());
  const dev = roles.find((r) => r.id === 'dev');
  const accept = roles.find((r) => r.id === 'accept');
  assert.ok(accept.mutuallyExclusiveWith.includes('dev'), 'accept 的互斥对里有 dev');
  assert.ok(dev.mutuallyExclusiveWith.includes('accept'), '反向也要有（判定不靠单边声明）');
  // grants 是 PLAN `:168` 的结构化形状（M3 状态机按 from→to 查），不是动词字符串
  assert.deepEqual(dev.grants.mayClaim, ['task'], '角色要说得清能领什么');
  assert.ok(dev.grants.mayTransition.includes('待办→开发中'), '角色要说得清能改哪些状态转移');
});

/* ---------- 判据①：同人既开发又验收 → 被拒并留 soa-violation ---------- */

test('判据①(a)：同人同事项上拿互斥角色，第二次授权就被拒', async () => {
  const s = fakeStore();
  const first = await grantRole(s, { human: '小陈', role: 'dev', scope: 'task-1' });
  assert.equal(first.ok, true);
  const second = await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-1' });
  assert.equal(second.ok, false);
  assert.match(second.error, /soa-holding-conflict/, '互斥对挡在授权这一步（不是只挡判定）');
  assert.equal((await listHolds(s)).filter((h) => h.humanId === '小陈').length, 1, '被拒的那条不该落盘');
});

test('判据①(b)：同人自批 → 判定被拒并落一条 soa_violations', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-1' });
  // 开发动作的 actor 由持有事件的一方传进来（本包不自造事件真相，见 D20 卡）
  const r = await soaCheck(s, { human: '小陈', role: 'accept', target: 'task-1', targetActors: ['小陈'] });
  assert.equal(r.allowed, false);
  assert.equal(r.rule, 'soa-self-approval');
  assert.ok(r.violationId, '被拒要留可查的记录 id');

  const rows = await listViolations(s);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rule, 'soa-self-approval');
  assert.equal(rows[0].humanId, '小陈');
  assert.deepEqual(rows[0].target, { kind: 'task', id: 'task-1' });
});

test('判据①(c)：换个人验收就放行（不是把 dev 一棍子打死）', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小周', role: 'accept', scope: 'task-1' });
  const r = await soaCheck(s, { human: '小周', role: 'accept', target: 'task-1', targetActors: ['小陈', '小陈'] });
  assert.equal(r.allowed, true, '同人自批才是违规');
  assert.equal(r.via, 'direct', '直接持有（不是受托）→ via=direct');
});

/* ---------- 判据②：同人跨任务多角色 → 允许 ---------- */

test('判据②：同人在 A 开发、在 B 验收 → 两个授权都成立，判定也放行', async () => {
  const s = fakeStore();
  const dev = await grantRole(s, { human: '小陈', role: 'dev', scope: 'task-1' });
  const accept = await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-2' });
  assert.equal(dev.ok, true);
  assert.equal(accept.ok, true, '互斥只在同一事项上生效（换帽子不换会话，PLAN §196）');

  const check = await soaCheck(s, { human: '小陈', role: 'accept', target: 'task-2', targetActors: ['小周'] });
  assert.equal(check.allowed, true);
  assert.equal(check.held.length, 1, '只有 task-2 上的 hold 参与判定（回执键按 soa.js:110 的 `held`）');
  assert.equal((await listViolations(s)).length, 0, '跨任务多角色不该留违规');
});

test('互斥未声明的角色对（qa ↔ review）同人同事项可以并存', async () => {
  const s = fakeStore();
  assert.equal((await grantRole(s, { human: '小林', role: 'qa', scope: 'task-1' })).ok, true);
  assert.equal((await grantRole(s, { human: '小林', role: 'review', scope: 'task-1' })).ok, true);
  assert.equal((await listHolds(s, { human: '小林' })).length, 2);
});

/* ---------- 授权粒度与判定前置 ---------- */

test('没有该角色的 hold 就判定 → 拒绝，且 reason 指出去授权', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小陈', role: 'dev', scope: 'task-1' });
  const r = await soaCheck(s, { human: '小陈', role: 'qa', target: 'task-1', targetActors: [] });
  assert.equal(r.allowed, false);
  assert.equal(r.rule, 'no-holding');
  assert.match(r.detail, /roleflow_role_grant/);
});

test('revoke 之后判定不再放行', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小周', role: 'accept', scope: 'task-1' });
  const rev = await revokeRoles(s, { human: '小周', role: 'accept', scope: 'task-1' });
  assert.equal(rev.ok, true);
  assert.equal(rev.revoked.length, 1);
  const r = await soaCheck(s, { human: '小周', role: 'accept', target: 'task-1', targetActors: [] });
  assert.equal(r.allowed, false);
  assert.equal((await listHolds(s)).length, 0, '撤销后不该算活持有');
  assert.equal((await listHolds(s, { includeInactive: true })).length, 1, '但要能查到撤销痕迹');
});

test('global 授权覆盖所有事项，但事项级撤销只摘那一条', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小林', role: 'accept', scope: 'global' });
  await grantRole(s, { human: '小林', role: 'qa', scope: 'task-9' });
  const globalCheck = await soaCheck(s, { human: '小林', role: 'accept', target: 'task-9', targetActors: [] });
  assert.equal(globalCheck.allowed, true, 'global hold 要能覆盖事项级判定');

  await revokeRoles(s, { human: '小林', role: 'qa', scope: 'task-9' });
  const holds = await listHolds(s, { human: '小林' });
  assert.deepEqual(holds.map((h) => `${h.roleId}/${h.scope.kind}`), ['accept/global'], '只摘事项级那条');
});

/* ---------- 配额 ---------- */

test('配额按 scope 计数：global 那条计入所有事项的额度', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小陈', role: 'dev', scope: 'space:studio-a' });
  for (const t of ['task-1', 'task-2']) {
    assert.equal((await grantRole(s, { human: '小陈', role: 'dev', scope: t })).ok, true);
  }
  const blocked = await grantRole(s, { human: '小陈', role: 'dev', scope: 'task-3' });
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /最多同时持有 3 个/, 'dev 的 quota.maxConcurrent = 3');

  // 别人不受影响
  assert.equal((await grantRole(s, { human: '小周', role: 'dev', scope: 'task-3' })).ok, true);
});

test('过期与已撤销的 hold 不占额度', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-1', expiresAt: inDays(-1) });
  await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-2' });
  await revokeRoles(s, { human: '小陈', role: 'accept', scope: 'task-2' });
  const ok = await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-3' });
  assert.equal(ok.ok, true, 'accept 的额度是 1，但过期的和已撤销的都不占');
  const inactive = await listHolds(s, { human: '小陈', includeInactive: true });
  assert.equal(inactive.length, 3);
  assert.deepEqual(inactive.map((h) => !!h.inactive), [true, true, false]);
});

/* ---------- 委托 ---------- */

test('委托：受托人拿到带 delegatedBy 的 hold，审计链不留空', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-1' });
  const d = await delegateRole(s, { from: '小陈', to: '小周', role: 'accept', scope: 'task-1' });
  assert.equal(d.ok, true);
  assert.equal(d.hold.delegatedBy, '小陈');
  assert.equal(d.hold.grantedBy, '小陈');

  const check = await soaCheck(s, { human: '小周', role: 'accept', target: 'task-1', targetActors: ['小林'] });
  assert.equal(check.allowed, true);
  assert.equal(check.via, 'delegated', '判定结果要说明是直接还是受托');
});

test('委托不能凭空造角色：委托人自己没这个 hold 就打回', async () => {
  const s = fakeStore();
  const r = await delegateRole(s, { from: '小周', to: '小陈', role: 'accept', scope: 'task-1' });
  assert.equal(r.ok, false);
  assert.match(r.error, /没有有效的 .* 持有/);
  assert.equal((await listHolds(s)).length, 0, '打回不该落任何 hold');
});

test('委托的边界：不许 global 委托、不许自己委托自己、受托方要过自己的配额', async () => {
  const s = fakeStore();
  const g = await delegateRole(s, { from: '小陈', to: '小周', role: 'accept', scope: 'global' });
  assert.equal(g.ok, false);
  assert.match(g.error, /委托不能是 global/);

  const self = await delegateRole(s, { from: '小陈', to: '小陈', role: 'accept', scope: 'task-1' });
  assert.equal(self.ok, false);
  assert.match(self.error, /委托不能给自己/);

  await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-1' });
  await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-2' });
  await grantRole(s, { human: '小周', role: 'accept', scope: 'task-3' });
  const over = await delegateRole(s, { from: '小陈', to: '小周', role: 'accept', scope: 'task-1' });
  assert.equal(over.ok, false);
  assert.match(over.error, /最多同时持有 1 个/, '受托方吃自己的额度（accept = 1）');
});

/* ---------- 角色摘要（面板/巡检用） ---------- */

test('roleSummary 把活持有挂到角色上，互斥只列活着的', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小陈', role: 'qa', scope: 'task-1' });
  await grantRole(s, { human: '小陈', role: 'review', scope: 'task-1' });
  const { roles } = await roleSummary(s);
  const qa = roles.find((r) => r.id === 'qa');
  assert.deepEqual(qa.activeHolders, ['小陈']);
  assert.deepEqual(qa.conflicts.map((c) => c.human), ['小陈'], 'qa↔review 不互斥，但并存要能在面板上看见');
});

/* ---------- 撤销级联（PLAN :198：委托链上的人不能比委托人活得久） ---------- */

test('撤销委托人会把同角色同范围的受托持有带走，只带走这一条链上的', async () => {
  const s = fakeStore();
  // accept 配额是 1（descriptors.mjs:34），所以「另一条不被牵连」用 qa 的委托链来测：
  // 同一个人、同一个事项，但角色不同。
  await grantRole(s, { human: '小陈', role: 'accept', scope: 'task-1' });
  await grantRole(s, { human: '小陈', role: 'qa', scope: 'task-1' });
  const d = await delegateRole(s, { from: '小陈', to: '小周', role: 'accept', scope: 'task-1' });
  assert.equal(d.ok, true);
  const dq = await delegateRole(s, { from: '小陈', to: '小杨', role: 'qa', scope: 'task-1' });
  assert.equal(dq.ok, true);

  const r = await revokeRoles(s, { human: '小陈', role: 'accept', scope: 'task-1' });
  assert.equal(r.ok, true);
  assert.equal(r.count, 1, '本人被撤的只算本人那条');
  assert.deepEqual(r.cascaded.map((c) => c.humanId), ['小周'], '同角色同范围的受托人一起被带走');
  assert.equal(r.cascadeCount, 1);

  const back = await soaCheck(s, { human: '小周', role: 'accept', target: 'task-1', targetActors: ['小林'] });
  assert.equal(back.allowed, false, '委托人撤了，受托人还能行使 = 审计链断了');

  const other = await soaCheck(s, { human: '小杨', role: 'qa', target: 'task-1', targetActors: ['小林'] });
  assert.equal(other.allowed, true, '同事项但不同角色的委托链不该被牵连');
});

/* ---------- 违规账要读得出来、数得准 ---------- */

test('listViolations 可按人和规则过滤、按新到旧排；limit 会截条数', async () => {
  const s = fakeStore();
  // 三条违规：小陈自批 ×2（review 是两个收口角色里配额允许并存的：soa.js:28 认它收口、
  // accept 的配额是 1 装不下两个事项，所以这里用 review）、小周无持有验收 ×1。
  await grantRole(s, { human: '小陈', role: 'review', scope: 'task-1' });
  await grantRole(s, { human: '小陈', role: 'review', scope: 'task-2' });
  // 三条各给显式 at：同毫秒时排序比较返回 0、退化成写入序，「新→旧」就测不准了。
  await soaCheck(s, { human: '小陈', role: 'review', target: 'task-1', targetActors: ['小陈'], at: '2026-12-01T10:00:00.000Z' });
  await soaCheck(s, { human: '小陈', role: 'review', target: 'task-2', targetActors: ['小陈'], at: '2026-12-01T10:01:00.000Z' });
  const r = await soaCheck(s, { human: '小周', role: 'accept', target: 'task-1', targetActors: ['小林'], at: '2026-12-01T10:02:00.000Z' });
  assert.equal(r.ok, true);
  assert.equal(r.allowed, false);
  assert.ok(r.violationId, '拒绝时必须回违规行 id，调用方才拿得到证据');

  const all = await listViolations(s);
  assert.equal(all.length, 3);
  // 新到旧排：三条各给了不同的 at（同毫秒时 localeCompare 返回 0，排序退化成写入序，
  // 所以这里必须显式给时间才能把「新→旧」这件事测准）。
  assert.equal(all[0].rule, 'no-holding', '排序按判定时刻新到旧');
  assert.deepEqual(all.map((v) => v.rule), ['no-holding', 'soa-self-approval', 'soa-self-approval']);
  const onlyNoHolding = await listViolations(s, { rule: 'no-holding' });
  assert.deepEqual(onlyNoHolding.map((v) => v.humanId), ['小周']);
  assert.deepEqual((await listViolations(s, { human: '小陈' })).map((v) => v.rule),
    ['soa-self-approval', 'soa-self-approval']);
  assert.equal((await listViolations(s, { limit: 1 })).length, 1, 'limit 只截返回条数');
  assert.equal(all[0].at, '2026-12-01T10:02:00.000Z',
    '行上的时间戳 = 判定时刻（at 传历史时间时不能记成 now，否则对账错开）');
});

test('violationCount 走全表计数，不受读明细的 limit 影响', async () => {
  const s = fakeStore();
  await grantRole(s, { human: '小陈', role: 'review', scope: 'task-1' });
  await grantRole(s, { human: '小陈', role: 'review', scope: 'task-2' });
  await grantRole(s, { human: '小陈', role: 'review', scope: 'task-3' });
  for (let i = 1; i <= 3; i += 1) {
    await soaCheck(s, { human: '小陈', role: 'review', target: `task-${i}`, targetActors: ['小陈'] });
  }
  const last = await soaCheck(s, { human: '小陈', role: 'review', target: 'task-3', targetActors: ['小陈'] });
  assert.equal(last.violationCount, 4, '计的是全表条数');
  assert.equal((await listViolations(s, { limit: 2 })).length, 2, '但读明细仍按 limit 截');
});
