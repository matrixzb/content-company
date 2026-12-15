/**
 * roleflow — 任务卡状态机 + 岗位层授权的用例（M3 第一块）
 * 判据来自 docs/PLAN-ROLEFLOW-PLUGIN.md:285：无权限的人 claim/迁移被拒；
 * transfer 产生**决策**而不是通用 approval。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MACHINES, KINDS, newTask, authorize, soaGate,
  prepareAdvance, commitAdvance, prepareClaim, commitClaim,
  prepareTransfer, applyTransfer,
} from '../lib/taskflow.mjs';

const AT = '2026-12-14T00:00:00.000Z';

const devPost = { id: 'pos-dev', grants: { mayClaim: ['待办→开发中'], mayTransition: ['开发中→待测试'] } };
const qaPost = { id: 'pos-qa', grants: { mayClaim: ['待测试→测试中'], mayTransition: ['测试中→待验收', '待验收→打回'] } };
const acceptPost = { id: 'pos-accept', grants: { mayTransition: ['待验收→已验收'] } };
const anyPost = { id: 'pos-any', grants: { mayClaim: ['*'], mayTransition: ['*'] } };

const devFill = { id: 'fill-dev', positionId: 'pos-dev', actorRef: 'wingzb' };
const qaFill = { id: 'fill-qa', positionId: 'pos-qa', actorRef: 'agent-qa' };
const acceptFill = { id: 'fill-accept', positionId: 'pos-accept', actorRef: 'fish' };

const postOf = (fill) => ({ 'pos-dev': devPost, 'pos-qa': qaPost, 'pos-accept': acceptPost, 'pos-any': anyPost }[fill.positionId]);

test('状态机覆盖三条线，初始态由机器定（不靠调用方传 status）', () => {
  assert.deepEqual(KINDS, ['task', 'bug', 'req']);
  assert.equal(newTask({ id: 't1', at: AT }).status, '待办');
  assert.equal(newTask({ id: 'b1', kind: 'bug', at: AT }).status, '待认领');
  assert.equal(newTask({ id: 'r1', kind: 'req', at: AT }).status, '待办');
  assert.throws(() => newTask({ id: 'x', kind: 'nope' }), /未知任务线/);
  // 每个可达态都必须在 states 里，否则授权会按空迁移表误判
  for (const kind of KINDS) {
    const m = MACHINES[kind];
    for (const [from, tos] of Object.entries(m.transitions)) {
      assert.ok(m.states.includes(from), `${kind} 迁移表起点 ${from} 不在 states`);
      for (const to of tos) assert.ok(m.states.includes(to), `${kind} ${from}→${to} 终点不在 states`);
    }
    assert.ok(m.states.includes(m.initial), `${kind} 初始态不在 states`);
  }
});

test('没有 PositionFill 就动不了状态机（:193 不认裸人名）', () => {
  const t = newTask({ id: 't1', at: AT });
  const r = authorize(null, devPost, { kind: 'task', from: t.status, to: '开发中' });
  assert.deepEqual([r.allowed, r.rule], [false, 'no_fill']);
  // fill 有了但它挂的岗位查不到 ⇒ 同样拒（岗位是授权的唯一来源，缺岗位就没法判）
  const r2 = authorize({ id: 'fill-x' }, null, { kind: 'task', from: t.status, to: '开发中' });
  assert.equal(r2.rule, 'fill_without_position');
  const r3 = authorize({ id: 'fill-x', positionId: 'pos-none' }, null, { kind: 'task', from: t.status, to: '开发中' });
  assert.equal(r3.rule, 'fill_without_position');
});

test('有 fill 但岗位没这条边的授权 ⇒ 拒；有授权 ⇒ 放行', () => {
  // 边在状态机上合法（qa 的活），但 dev 岗位没有这条授权 ⇒ 卡在授权而不是状态机
  const notGranted = authorize(devFill, devPost, { kind: 'task', from: '测试中', to: '待验收' });
  assert.deepEqual([notGranted.allowed, notGranted.rule], [false, 'transition_not_granted']);
  const alsoDenied = authorize(qaFill, qaPost, { kind: 'task', from: '开发中', to: '待测试' });
  assert.equal(alsoDenied.rule, 'transition_not_granted');
  const ok = authorize(devFill, devPost, { kind: 'task', from: '开发中', to: '待测试' });
  assert.equal(ok.allowed, true);
  // 状态机上根本不存在的边 ⇒ 规则名要能区分开（面板排错靠 rule）
  const wild = { id: 'fill-w', positionId: 'pos-any', actorRef: 'root' };
  const illegal = authorize(wild, anyPost, { kind: 'task', from: '待办', to: '已验收' });
  assert.deepEqual([illegal.allowed, illegal.rule], [false, 'illegal_edge']);
});

test('`*` 授权放开该线全部合法边，但**不能**造非法边', () => {
  const wild = { id: 'fill-w', positionId: 'pos-any', actorRef: 'root' };
  assert.equal(authorize(wild, anyPost, { kind: 'task', from: '待办', to: '开发中' }).allowed, true);
  const bad = authorize(wild, anyPost, { kind: 'task', from: '待办', to: '已验收' });
  assert.deepEqual([bad.allowed, bad.rule], [false, 'illegal_edge'], 'grants=* 也不能跳过状态机');
});

test('升级到需人工不需要授权（:208）', () => {
  const r = authorize(qaFill, qaPost, { kind: 'task', from: '开发中', to: '需人工' });
  assert.deepEqual([r.allowed, r.rule], [true, 'escalate_ok']);
});

test('fill 与岗位不一致直接拒（防止拿别人的 fill 冒充）', () => {
  const fake = { id: 'fill-dev', positionId: 'pos-accept', actorRef: 'wingzb' };
  const r = authorize(fake, devPost, { kind: 'task', from: '开发中', to: '待测试' });
  assert.equal(r.rule, 'fill_position_mismatch');
});

test('认领要 mayClaim；认领落库时状态与持有人一起改', () => {
  const t = newTask({ id: 't1', at: AT });
  const denied = authorize(qaFill, qaPost, { kind: 'task', from: '待办', action: 'claim' });
  assert.equal(denied.rule, 'claim_not_granted');

  const pre = prepareClaim(t, { fill: devFill, position: devPost, at: AT });
  assert.equal(pre.pending, true);
  assert.equal(t.status, '待办', '第一段不能改原对象');
  const done = commitClaim(t, pre.proposal, { at: AT });
  assert.equal(done.applied, true);
  assert.equal(done.task.status, '开发中');
  assert.equal(done.task.assigneeFill, 'fill-dev');
  assert.equal(done.task.claimBy, 'wingzb');

  const already = prepareClaim(done.task, { fill: devFill, position: devPost, at: AT });
  assert.equal(already.error.rule, 'nothing_to_claim', '已认领的任务不能再 claim');
});

test('SOA：开发侧的人不能验收自己做的活（:197）', () => {
  const t = { ...newTask({ id: 't2', at: AT }), status: '待验收', devActors: ['wingzb'], qaActors: ['agent-qa'], acceptBy: 'fish' };
  const self = authorize(acceptFill, acceptPost, { kind: 'task', from: '待验收', to: '已验收' });
  assert.equal(self.allowed, true, '授权层放行，靠 SOA 拦');
  assert.equal(soaGate(t, { id: 'f1', actorRef: 'wingzb' }, '已验收').rule, 'soa_accept_by_dev');
  assert.equal(soaGate(t, { id: 'f2', actorRef: 'agent-qa' }, '已验收').rule, 'soa_accept_by_dev', '测试侧同样算开发侧');
  assert.equal(soaGate(t, { id: 'f3', actorRef: 'someone-else' }, '已验收').rule, 'not_accept_by', '不是登记里的验收人也不行');
  assert.equal(soaGate(t, acceptFill, '已验收').allowed, true);
  // 非收口态不管 SOA
  assert.equal(soaGate({ ...t, status: '开发中' }, { id: 'f1', actorRef: 'wingzb' }, '待测试').allowed, true);
});

test('bug 线的收口同样过 SOA', () => {
  const b = { ...newTask({ id: 'b1', kind: 'bug', at: AT }), status: '已修复待验', devActors: ['wingzb'] };
  assert.equal(soaGate(b, { id: 'f1', actorRef: 'wingzb' }, '已关闭').rule, 'soa_accept_by_dev');
  assert.equal(soaGate(b, acceptFill, '已关闭').allowed, true);
});

test('两段式：proposal 过期会被拒（任务已被别人推过）', () => {
  const t = newTask({ id: 't3', at: AT });
  const claimed = commitClaim(t, prepareClaim(t, { fill: devFill, position: devPost, at: AT }).proposal, { at: AT }).task;
  const pre = prepareAdvance(claimed, { to: '待测试', fill: devFill, position: devPost, at: AT });
  assert.equal(pre.pending, true);
  const moved = { ...claimed, status: '打回' };
  const stale = commitAdvance(moved, pre.proposal, { at: AT });
  assert.deepEqual([stale.applied, stale.error.rule], [false, 'stale_proposal']);
  const applied = commitAdvance(claimed, pre.proposal, { decisionId: 'dec-1', at: AT });
  assert.equal(applied.task.status, '待测试');
  assert.equal(applied.task.lastChange.decisionId, 'dec-1');
  assert.deepEqual([commitAdvance(claimed, null, {}).applied, commitAdvance({ ...claimed, id: 'other' }, pre.proposal, {}).applied], [false, false]);
});

test('transfer 产**决策**，且只有接收方认下才换持有人（:220）', () => {
  const t = commitClaim(newTask({ id: 't4', at: AT }),
    prepareClaim(newTask({ id: 't4', at: AT }), { fill: devFill, position: devPost, at: AT }).proposal, { at: AT }).task;

  const wrong = prepareTransfer(t, { fromFill: qaFill, toFill: acceptFill, at: AT });
  assert.equal(wrong.error.rule, 'not_assignee');
  const free = prepareTransfer(newTask({ id: 't5', at: AT }), { fromFill: devFill, toFill: acceptFill, at: AT });
  assert.equal(free.error.rule, 'unassigned');

  const pre = prepareTransfer(t, { fromFill: devFill, toFill: acceptFill, reason: '我不在本地', at: AT });
  assert.equal(pre.pending, true);
  assert.equal(pre.decision.type, 'transfer');
  assert.equal(pre.decision.status, 'pending');
  assert.equal(t.assigneeFill, 'fill-dev', '发起移交不改持有人');

  const wrongAccept = applyTransfer(t, pre.decision, { acceptedBy: 'fill-dev', at: AT });
  assert.equal(wrongAccept.error.rule, 'only_target_accepts');
  const moved = applyTransfer(t, pre.decision, { acceptedBy: 'fill-accept', at: AT });
  assert.equal(moved.task.assigneeFill, 'fill-accept');
  assert.equal(moved.task.transfer.decisionId, pre.decision.id);
});

test('mayClaim 的规范词汇是**任务线 kind**（PLAN :168），边名兼容但不是口径', () => {
  const kindPost = { id: 'pos-kind', grants: { mayClaim: ['task'] } };
  const kindFill = { id: 'fill-kind', positionId: 'pos-kind' };
  // task 线：待办→开发中 —— kind 授权就够，调用方不需要知道目标态
  assert.equal(authorize(kindFill, kindPost, { kind: 'task', from: '待办', to: '开发中', action: 'claim' }).rule, 'claim_ok');
  // 同一岗位对 bug 线（待认领→处理中）没有认领权：kind 授权不是万能钥匙
  assert.equal(authorize(kindFill, kindPost, { kind: 'bug', from: '待认领', to: '处理中', action: 'claim' }).rule, 'claim_not_granted');
  // 边名仍认（存量岗位行按 `待办→开发中` 种过，换词汇不能把它们判成无权）
  assert.equal(authorize(devFill, devPost, { kind: 'task', from: '待办', to: '开发中', action: 'claim' }).rule, 'claim_ok');
  // 拒时要点名可写的两种形式，否则调用方只能猜着改
  const bad = authorize(kindFill, kindPost, { kind: 'bug', from: '待认领', to: '处理中', action: 'claim' });
  assert.match(bad.why, /"task"/);
  assert.match(bad.why, /待认领→处理中/);
  // ★ 只限 claim：kind 写进 mayTransition 不算迁移权（迁移有权选边，claim 没有）
  assert.equal(authorize(kindFill, kindPost, { kind: 'task', from: '开发中', to: '待测试' }).rule, 'transition_not_granted');
});
