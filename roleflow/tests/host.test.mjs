/**
 * 编排层回归测试（host.mjs：身份解析 → 授权 → 两段式落库 → SOA）。
 *
 * 这份测试锁的是「纯函数 + 读写行」拼起来才会露的面：
 * 状态机单独测过（taskflow.test.mjs），kv 单独测过（roleflow.test.mjs），
 * 但「第一段没落库就被 commit」、「commit 时权限已撤」、「SOA 拒了要留巡检证据」
 * 只有在这一层才存在。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  grantPosition, createTask, claimTask, advanceTask, commitDecision,
  transferTask, acceptTransfer, resolveActor, board,
} from '../lib/host.mjs';
import {
  getTask, putTask, getDecision, listFills, listViolations,
  TABLE_POSITIONS, TABLE_FILLS, TABLE_TASKS, TABLE_DECISIONS, TABLE_INBOX,
} from '../lib/store.mjs';
import { TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS } from '../lib/descriptors.mjs';

const ALL_TABLES = [TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS, TABLE_POSITIONS, TABLE_FILLS, TABLE_TASKS, TABLE_DECISIONS, TABLE_INBOX];

/** M4 身份闸 stub（AC-4/5）：commitDecision/acceptTransfer 现在在 stale/authorize/soa 之前先过
 *  identityGate——不注入就一律 identity_unavailable（fail-closed）。本夹具机械补 stub：
 *  会话解析成「被问人」身份（person.id 与 fill.humanId 同口径＝人名），闸通过，
 *  各用例断言仍打原来的检查维度；not_asked / 身份解析不到的路径由 decision-queue.test.mjs 覆盖。 */
function stubIdentityAs(personId) {
  return { resolveIdentity: async () => ({ ok: true, person: { id: personId, name: personId, roles: [] } }) };
}

/** 假 store：八张表都收（表名漏收就是读空表，TOOLS-SURFACE 那条测试记过同一个坑）。 */
function fakeStore() {
  const tables = new Map(ALL_TABLES.map((t) => [t, new Map()]));
  return {
    tables,
    async loadAll() {
      const copy = new Map();
      for (const [name, table] of tables) {
        const t = new Map();
        for (const [id, row] of table) t.set(id, structuredClone(row));
        copy.set(name, t);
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

async function seeded() {
  const store = fakeStore();
  const dev = await grantPosition(store, {
    roleId: 'dev', scope: '*', grants: { mayClaim: ['待办→开发中'], mayTransition: ['*'] },
    human: '小陈',
  });
  const qa = await grantPosition(store, {
    roleId: 'qa', scope: '*', grants: { mayClaim: ['待测试→测试中'], mayTransition: ['*'] },
    human: '小验',
  });
  const accept = await grantPosition(store, {
    roleId: 'accept', scope: '*', grants: { mayTransition: ['待验收→已验收'] },
    human: '鱼',
  });
  return { store, dev: dev.fill, qa: qa.fill, accept: accept.fill };
}

test('身份只认 FillRef：裸人名多 fill 时回 actor_ambiguous，不挑第一条', async () => {
  const { store } = await seeded();
  await grantPosition(store, { roleId: 'dev', scope: 'task-9', human: '小陈' });
  const r = await resolveActor(store, { human: '小陈' });
  assert.equal(r.ok, false);
  assert.equal(r.rule, 'actor_ambiguous');
  assert.match(r.why, /必须显式指定 fill/);
});

test('两段式：第一段只存 Decision 不动任务，commit 后状态才改', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '做派单', space: 'products/x' });

  const p = await claimTask(store, { taskId: task.id, fill: dev.id, reason: '我接' });
  assert.equal(p.ok, true);
  assert.equal(p.pending, true);
  assert.equal(p.to, '开发中');

  const before = await getTask(store, task.id);
  assert.equal(before.status, '待办', '第一段绝不能改任务状态');

  // M4：身份闸解析成被问人（askedFill=byFill=dev，humanId=小陈）——闸通过，断言语义不变
  const c = await commitDecision(store, { decisionId: p.decisionId, fill: dev.id, sessionKey: 'sk-dev' }, stubIdentityAs('小陈'));
  assert.equal(c.ok, true);
  const after = await getTask(store, task.id);
  assert.equal(after.status, '开发中');
  assert.equal(after.assigneeFill, dev.id);

  const decision = await getDecision(store, p.decisionId);
  assert.equal(decision.status, 'applied');
  assert.equal(decision.decidedBy, dev.id);
});

test('commit 前撤权：决策标 rejected，任务状态不动', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '撤权演练' });
  // 待办直接跳已验收：状态机里没有这条边
  const p = await advanceTask(store, { taskId: task.id, to: '已验收', fill: dev.id });
  assert.equal(p.ok, false);
  assert.equal(p.rule, 'illegal_edge');

  const q = await claimTask(store, { taskId: task.id, fill: dev.id });
  const revoked = await grantPosition(store, { roleId: 'dev', scope: '*', grants: { mayClaim: [], mayTransition: [] } });
  assert.ok(revoked.ok);

  const c = await commitDecision(store, { decisionId: q.decisionId, fill: dev.id, sessionKey: 'sk-dev' }, stubIdentityAs('小陈'));
  assert.equal(c.ok, false);
  assert.equal(c.rule, 'claim_not_granted');
  assert.equal((await getTask(store, task.id)).status, '待办');
  assert.equal((await getDecision(store, q.decisionId)).status, 'rejected');
});

test('SOA 拒绝：收口态由开发本人验收 → 拒 + violations 留行（巡检要能查到）', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '同人验收' });
  await putTask(store, { ...task, status: '待验收', devActors: ['小陈'], qaActors: [], acceptBy: '小陈' });

  const r = await advanceTask(store, { taskId: task.id, to: '已验收', fill: dev.id });
  assert.equal(r.ok, false);
  assert.equal(r.rule, 'soa_accept_by_dev');
  assert.equal((await getTask(store, task.id)).status, '待验收');

  const rows = await listViolations(store);
  const noted = [...rows.values()].filter((v) => v.rule === 'soa_accept_by_dev' && v.taskId === task.id);
  assert.equal(noted.length, 1, 'SOA 拒绝必须在 violations 表留证据，否则巡检查不到');
});

test('移交：接收方本人认才生效，别人代认被拒', async () => {
  const { store, dev, qa } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '移交' });
  const cl = await claimTask(store, { taskId: task.id, fill: dev.id });
  await commitDecision(store, { decisionId: cl.decisionId, fill: dev.id, sessionKey: 'sk-dev' }, stubIdentityAs('小陈'));

  const t = await transferTask(store, { taskId: task.id, fromFill: dev.id, toFill: qa.id, reason: '我这边卡住' });
  assert.equal(t.ok, true);
  assert.equal((await getTask(store, task.id)).assigneeFill, dev.id, 'Decision 没被认之前不换持有人');

  // M4：身份闸设为通过（会话解析成被问人＝小验），用例断言仍打 taskflow 层的 only_target_accepts
  const wrong = await acceptTransfer(store, { decisionId: t.decisionId, fill: dev.id, sessionKey: 'sk-qa' }, stubIdentityAs('小验'));
  assert.equal(wrong.ok, false);
  assert.equal(wrong.rule, 'only_target_accepts');

  const ok = await acceptTransfer(store, { decisionId: t.decisionId, fill: qa.id, sessionKey: 'sk-qa' }, stubIdentityAs('小验'));
  assert.equal(ok.ok, true);
  assert.equal((await getTask(store, task.id)).assigneeFill, qa.id);
});

test('proposal 过期：第一段到第二段之间任务被推动 → stale_proposal，不覆盖别人', async () => {
  const { store, dev, qa } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '并发推动' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });
  const mine = await getTask(store, task.id);
  await putTask(store, { ...mine, status: '开发中', assigneeFill: qa.id, assigneePosition: 'qa.*' });

  // M4：闸通过（被问人＝小陈），断言仍打 stale_proposal
  const c = await commitDecision(store, { decisionId: p.decisionId, fill: dev.id, sessionKey: 'sk-dev' }, stubIdentityAs('小陈'));
  assert.equal(c.ok, false);
  assert.equal(c.rule, 'stale_proposal');
  assert.equal((await getTask(store, task.id)).assigneeFill, qa.id, '过期 proposal 不得把别人的持有人盖掉');
  assert.equal((await getDecision(store, p.decisionId)).status, 'stale');
});

test('确认人必须是提案人本人：别人的 fill 确认不了这条决策', async () => {
  const { store, dev, qa } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '代确认' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });
  // M4：闸通过（会话解析成被问人＝小陈），断言仍打 fill 维度的 not_proposer
  const c = await commitDecision(store, { decisionId: p.decisionId, fill: qa.id, sessionKey: 'sk-dev' }, stubIdentityAs('小陈'));
  assert.equal(c.ok, false);
  assert.equal(c.rule, 'not_proposer');
  assert.equal((await getTask(store, task.id)).status, '待办');
});

test('移交期间任务被换持有人：这条 Decision 过期，不把新持有人盖掉', async () => {
  const { store, dev, qa } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '并发移交' });
  const cl = await claimTask(store, { taskId: task.id, fill: dev.id });
  await commitDecision(store, { decisionId: cl.decisionId, fill: dev.id, sessionKey: 'sk-dev' }, stubIdentityAs('小陈'));

  const t = await transferTask(store, { taskId: task.id, fromFill: dev.id, toFill: qa.id });
  const mid = await getTask(store, task.id);
  await putTask(store, { ...mid, assigneeFill: dev.id, assigneePosition: 'dev.*' });
  await putTask(store, { ...mid, assigneeFill: 'fill-other', assigneePosition: 'dev.*' });

  const a = await acceptTransfer(store, { decisionId: t.decisionId, fill: qa.id, sessionKey: 'sk-qa' }, stubIdentityAs('小验'));
  assert.equal(a.ok, false);
  assert.equal(a.rule, 'stale_transfer');
  assert.equal((await getTask(store, task.id)).assigneeFill, 'fill-other');
  assert.equal((await getDecision(store, t.decisionId)).status, 'stale');
});

test('board()：待办决策与任务一起给出（面板与巡检读同一个口径）', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '看板' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });
  const b = await board(store);
  assert.equal(b.tasks.length, 1);
  assert.equal(b.pending.length, 1);
  assert.equal(b.pending[0].id, p.decisionId);
  // M4（AC-2）：board 增 queue 键——pending 决策按被问人归组（被问人/等待时长/轮次/方向）
  assert.ok(Array.isArray(b.queue), 'board 必须给出 queue 数组');
  assert.equal(b.queue.length, 1);
  assert.equal(b.queue[0].decisionId, p.decisionId);
  assert.equal(b.queue[0].askedFill, dev.id);
  assert.equal(b.queue[0].askedHuman, '小陈');
  assert.equal((await listFills(store, { human: '小陈' })).length, 1);
});
