/**
 * M4 决策队列回归测试（AC-1/2/3/4/5/6/7/8/9/10/11/12）。
 *
 * 覆盖七组场景（TECHNICAL §6 测试策略）：
 *   ① askedFill 默认与读取回退（askedOf 纯函数 + 落库默认值）；
 *   ② 身份一致 → 照常走既有校验链（commit/acceptTransfer 语义与 M2/M3 一致）；
 *   ③ 身份不一致 → not_asked + 审计行，决策保持 pending；
 *   ④ 解析不到（未注入/not_bound/抛错）→ 一律拒绝（fail-closed，anti-goal 1）；
 *   ⑤ 投递失败兜底 inbox：failed/skipped 如实记录、异常不冒泡、不阻塞决策（anti-goal 5）；
 *   ⑥ 打回续问：reject 轮次入账 + subagentRef 指回原会话（缺失降级 null）；revise 原地再提交；
 *   ⑦ 队列出流 + 空队列 + askedFill 过滤 + 孤儿组显式可见（防僵尸队列）。
 * 外加 identity.mjs 未加载时的 fail-closed 契约（只读适配，不共表）。
 *
 * 夹具口径照 host.test.mjs：假 store 八张表全收（TABLE_INBOX 是 M4 新增第 8 张，
 * 漏收就是「unexpected table」当场红——store.mjs 头注与 tools-surface 都记过这个坑）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  grantPosition, createTask, claimTask, transferTask,
  commitDecision, acceptTransfer, rejectDecision, reviseDecision, closeDecision,
  board,
} from '../lib/host.mjs';
import {
  getTask, putTask, getDecision, putDecision,
  getFill, listViolations,
  listInbox, getInbox,
  TABLE_POSITIONS, TABLE_FILLS, TABLE_TASKS, TABLE_DECISIONS, TABLE_INBOX,
} from '../lib/store.mjs';
import { TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS } from '../lib/descriptors.mjs';
import { askedOf } from '../lib/taskflow.mjs';
import { queueDelivery } from '../lib/notify.mjs';
import { resolvePerson, channelsForPerson } from '../lib/identity.mjs';

const ALL_TABLES = [
  TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS,
  TABLE_POSITIONS, TABLE_FILLS, TABLE_TASKS, TABLE_DECISIONS, TABLE_INBOX,
];

/** 假 store：八张表都收；per-record key 校验照真宿主（safeKey 漏包当场红）。 */
function fakeStore({ inboxWritable = true } = {}) {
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
      if (name === TABLE_INBOX && !inboxWritable) throw new Error('inbox 存储故障（测试注入）');
      if (!/^[A-Za-z0-9_-]+$/.test(String(id))) throw new Error(`per-record key '${id}' is not path-safe`);
      tables.get(name).set(id, structuredClone(row));
      return row;
    },
    async close() {},
  };
}

async function seeded(opts = {}) {
  const store = fakeStore(opts);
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

/** 身份闸 stub：会话解析出指定 person（humanId 与 fill.humanId 同口径＝人名）。 */
function identityFor(personId) {
  return { resolveIdentity: async () => ({ ok: true, person: { id: personId, name: personId, roles: [] } }) };
}

/* ── ① askedFill 默认与读取回退（AC-1：不迁移不 bump version） ───────────── */

test('askedOf 纯函数：新记录直读 askedFill；老记录回退 transfer⇒toFill、其余⇒byFill；解析不到⇒null', () => {
  assert.equal(askedOf({ askedFill: 'f1', byFill: 'f2', toFill: 'f3' }), 'f1', '新记录直读 askedFill');
  assert.equal(askedOf({ type: 'transfer', toFill: 'f3', byFill: 'f2' }), 'f3', '老 transfer 回退 toFill');
  assert.equal(askedOf({ type: 'advance', byFill: 'f4' }), 'f4', '老非 transfer 回退 byFill');
  assert.equal(askedOf({ byFill: 'f4' }), 'f4', '无 type 的老记录按非 transfer 回退');
  assert.equal(askedOf({ type: 'transfer', toFill: null }), null, 'transfer 无 toFill 不回退 byFill');
  assert.equal(askedOf({}), null);
  assert.equal(askedOf(null), null);
  assert.equal(askedOf(undefined), null);
});

test('落库默认：claim/advance 决策 askedFill＝提案人；transfer 决策 askedFill＝接收方；subagent_ref 可选携带', async () => {
  const { store, dev, qa } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '落库默认' });

  const p = await claimTask(store, { taskId: task.id, fill: dev.id, subagent_ref: 'sub-agent-x' });
  assert.equal(p.ok, true);
  const d = await getDecision(store, p.decisionId);
  assert.equal(d.askedFill, dev.id, 'claim 的被问人默认＝提案人（byFill）');
  assert.equal(d.subagent_ref, 'sub-agent-x', 'subagent_ref 携带时落账');

  // transfer 要求任务已有持有人 ⇒ 先把认领 commit 掉（身份一致口径）
  await commitDecision(store, { decisionId: p.decisionId, fill: dev.id }, identityFor('小陈'));
  const t = await transferTask(store, { taskId: task.id, fromFill: dev.id, toFill: qa.id });
  assert.equal(t.ok, true);
  const td = await getDecision(store, t.decisionId);
  assert.equal(td.askedFill, qa.id, '移交的被问人＝接收方（toFill）');
  assert.equal(td.subagent_ref, undefined, '未携带 subagent_ref 时不强加 null 键');
});

/* ── ② 身份一致：核验通过后语义与 M2/M3 一致（AC-6） ─────────────────────── */

test('身份闸通过：会话解析出被问人本人 → commit 照常走既有链，任务状态改、决策 applied', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '身份一致' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });

  const c = await commitDecision(
    store,
    { decisionId: p.decisionId, fill: dev.id, sessionKey: 'sk-dev-1' },
    identityFor('小陈'),
  );
  assert.equal(c.ok, true);
  const after = await getTask(store, task.id);
  assert.equal(after.status, '开发中');
  assert.equal(after.assigneeFill, dev.id);
  const d = await getDecision(store, p.decisionId);
  assert.equal(d.status, 'applied');
  assert.equal(d.decidedBy, dev.id);
});

test('移交认领先过身份闸：接收方本人（被问人）认 → applied 换持有人', async () => {
  const { store, dev, qa } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '移交认领导航' });
  const cl = await claimTask(store, { taskId: task.id, fill: dev.id });
  await commitDecision(store, { decisionId: cl.decisionId, fill: dev.id }, identityFor('小陈'));

  const t = await transferTask(store, { taskId: task.id, fromFill: dev.id, toFill: qa.id });
  const ok = await acceptTransfer(
    store,
    { decisionId: t.decisionId, fill: qa.id, sessionKey: 'sk-qa-1' },
    identityFor('小验'),
  );
  assert.equal(ok.ok, true);
  assert.equal((await getTask(store, task.id)).assigneeFill, qa.id);
});

/* ── ③ 身份不一致：not_asked + 审计行，决策保持 pending（AC-4/5） ────────── */

test('身份闸不一致：解析出的人不是被问人 → not_asked + violations 审计行，决策保持 pending', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '身份不一致' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });

  const c = await commitDecision(
    store,
    { decisionId: p.decisionId, fill: dev.id, sessionKey: 'sk-fish-1' },
    identityFor('鱼'),
  );
  assert.equal(c.ok, false);
  assert.equal(c.rule, 'not_asked');

  const d = await getDecision(store, p.decisionId);
  assert.equal(d.status, 'pending', '错的人是「这次不行」，不是「案子作废」');
  assert.equal((await getTask(store, task.id)).status, '待办', '任务状态不动');

  const rows = await listViolations(store, { rule: 'not_asked' });
  assert.equal(rows.length, 1, '不一致必须落审计行');
  assert.equal(rows[0].humanId, '鱼', '审计带实际身份');
  assert.match(rows[0].detail, new RegExp(`askedFill=${dev.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), '审计带 askedFill');
  assert.match(rows[0].detail, /实际身份=鱼/);
});

/* ── ④ 解析不到一律拒绝：fail-closed（AC-5，anti-goal 1） ───────────────── */

test('身份闸 fail-closed：未注入 resolveIdentity / not_bound / 解析抛错 → 一律拒绝且留审计，决策保持 pending', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: 'fail-closed' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });

  // a) deps 缺省（真实宿主未注入）——批准绑定不能形同虚设
  const a = await commitDecision(store, { decisionId: p.decisionId, fill: dev.id });
  assert.equal(a.ok, false);
  assert.equal(a.rule, 'identity_unavailable');

  // b) 解析明确未绑定 → not_bound
  const b = await commitDecision(
    store,
    { decisionId: p.decisionId, fill: dev.id, sessionKey: 'sk-unknown' },
    { resolveIdentity: async () => ({ ok: false, rule: 'not_bound', error: '没有绑定记录' }) },
  );
  assert.equal(b.ok, false);
  assert.equal(b.rule, 'not_bound');

  // c) 解析器抛错 → 归 identity_unavailable（不猜人）
  const c = await commitDecision(
    store,
    { decisionId: p.decisionId, fill: dev.id, sessionKey: 'sk-boom' },
    { resolveIdentity: async () => { throw new Error('身份服务挂了'); } },
  );
  assert.equal(c.ok, false);
  assert.equal(c.rule, 'identity_unavailable');

  const d = await getDecision(store, p.decisionId);
  assert.equal(d.status, 'pending', '三种拒绝都不动决策状态——被问人之后仍可处理');
  const rows = await listViolations(store);
  for (const rule of ['identity_unavailable', 'not_bound']) {
    assert.ok(rows.some((v) => v.rule === rule), `审计留了 ${rule} 行`);
  }
});

test('reject/close 同样过身份闸：非被问人打回/关闭 → not_asked，状态不动', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '闸同口' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });

  const r = await rejectDecision(
    store,
    { decisionId: p.decisionId, feedback: '随便改点啥', sessionKey: 'sk-fish' },
    identityFor('鱼'),
  );
  assert.equal(r.ok, false);
  assert.equal(r.rule, 'not_asked');

  const c = await closeDecision(
    store,
    { decisionId: p.decisionId, reason: '作废', sessionKey: 'sk-fish' },
    identityFor('鱼'),
  );
  assert.equal(c.ok, false);
  assert.equal(c.rule, 'not_asked');
  assert.equal((await getDecision(store, p.decisionId)).status, 'pending');
});

/* ── ⑤ 两级投递：inbox 必落、失败如实记录、异常不冒泡（AC-7/8/9） ────────── */

test('queueDelivery 成功路径：会话推送 ok → inbox 行 delivered，摘要含决策指引', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '投递成功' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });
  const decision = await getDecision(store, p.decisionId);

  const pushed = [];
  const row = await queueDelivery(
    {
      transport: { pushSummary: async (sk, text) => { pushed.push([sk, text]); return { ok: true }; } },
      channelsForPerson: async () => ['sk-dev-1'],
    },
    store,
    decision,
  );
  assert.equal(row.result, 'delivered');
  assert.equal(row.humanId, '小陈', 'askedFill → fill → humanId 解析到位');
  assert.equal(row.askedFill, dev.id);
  assert.equal(row.channel, 'session:sk-dev-1');
  assert.equal(row.decisionId, decision.id);
  assert.equal(pushed.length, 1);
  assert.match(pushed[0][1], /\[roleflow\]/);
  assert.match(pushed[0][1], new RegExp(decision.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), '摘要带决策 id 供处理');
  const got = await getInbox(store, row.id);
  assert.ok(got && got.result === 'delivered', 'inbox 行可回读（有 pending 必有收件箱记录）');
});

test('queueDelivery 推送失败/抛错：inbox 记 failed 且原因如实，不抛错、不阻塞', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '投递失败' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });
  const decision = await getDecision(store, p.decisionId);

  const failed = await queueDelivery(
    {
      transport: { pushSummary: async () => ({ ok: false, reason: '会话不存在' }) },
      channelsForPerson: async () => ['sk-dead'],
    },
    store,
    decision,
  );
  assert.equal(failed.result, 'failed');
  assert.match(failed.reason, /会话不存在/, '失败原因如实记录（anti-goal 5 防投递静默）');

  const threw = await queueDelivery(
    {
      transport: { pushSummary: async () => { throw new Error('socket 断了'); } },
      channelsForPerson: async () => ['sk-boom'],
    },
    store,
    decision,
  );
  assert.equal(threw.result, 'failed');
  assert.match(threw.reason, /投递抛错/);
  assert.match(threw.reason, /socket 断了/);

  const rows = await listInbox(store, { askedFill: dev.id, undeliveredOnly: true });
  assert.equal(rows.length, 2, '两次失败各留一行，undeliveredOnly 查得到');
});

test('queueDelivery skipped 三口：无通道 / 通道解析失败 / transport 未注入 —— 原因明示、inbox 必落', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: 'skipped 三口' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });
  const decision = await getDecision(store, p.decisionId);

  const noChannel = await queueDelivery(
    { transport: { pushSummary: async () => ({ ok: true }) }, channelsForPerson: async () => [] },
    store, decision,
  );
  assert.equal(noChannel.result, 'skipped');
  assert.match(noChannel.reason, /无已绑定会话通道/, 'AC-7：未验证绑定不投递');

  const chanErr = await queueDelivery(
    {
      transport: { pushSummary: async () => ({ ok: true }) },
      channelsForPerson: async () => { throw new Error('identity 存储不可用'); },
    },
    store, decision,
  );
  assert.equal(chanErr.result, 'skipped');
  assert.match(chanErr.reason, /通道解析失败/);

  const noTransport = await queueDelivery(
    { channelsForPerson: async () => ['sk-1'] },
    store, decision,
  );
  assert.equal(noTransport.result, 'skipped');
  assert.match(noTransport.reason, /transport 未注入/, '推送通道不可用时收件箱承载');

  const rows = await listInbox(store, { undeliveredOnly: true });
  assert.equal(rows.length, 3);
});

test('queueDelivery 兜底：孤儿决策 / fill 查不到 / inbox 落账抛错 —— 都不冒泡，行为如实', async () => {
  const { store, dev } = await seeded();

  // a) 孤儿决策（askedOf 解析不到）：skipped 进 inbox，无人可问也留痕
  const orphan = await queueDelivery({}, store, { id: 'dec-orphan-1', type: 'advance', status: 'pending' });
  assert.equal(orphan.result, 'skipped');
  assert.equal(orphan.humanId, null);
  assert.match(orphan.reason, /askedFill 解析不到/);

  // b) askedFill 指向不存在的 fill 行：humanId 解析不到，skipped 明示原因
  const ghost = await queueDelivery(
    { channelsForPerson: async () => ['sk-1'] },
    store,
    { id: 'dec-ghost-1', type: 'advance', status: 'pending', askedFill: 'fill-不存在' },
  );
  assert.equal(ghost.result, 'skipped');
  assert.match(ghost.reason, /查不到 fill 行或缺 humanId/);

  // c) inbox 落账抛错：queueDelivery 仍返回行对象（合成 failed），绝不把异常冒泡给主回执
  const broken = fakeStore({ inboxWritable: false });
  const g = await grantPosition(broken, { roleId: 'dev', scope: '*', grants: { mayClaim: ['待办→开发中'] }, human: '小陈' });
  const row = await queueDelivery(
    { transport: { pushSummary: async () => ({ ok: true }) }, channelsForPerson: async () => ['sk-1'] },
    broken,
    { id: 'dec-x', type: 'advance', status: 'pending', askedFill: g.fill.id },
  );
  assert.equal(row.result, 'failed');
  assert.match(row.reason, /inbox 落账失败/);
  const stored = await listInbox(broken);
  assert.equal(stored.length, 0, '写不进去也不假装写进去了');
});

/* ── ⑥ 打回续问 + 再提交 + 关闭出口（AC-10/11） ─────────────────────────── */

test('reject 打回：反馈必填；被问人打回 → 轮次入账、awaiting=proposer、subagentRef 指回原会话', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '打回' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id, subagent_ref: 'sub-agent-x' });

  const noFb = await rejectDecision(store, { decisionId: p.decisionId, feedback: '  ' }, identityFor('小陈'));
  assert.equal(noFb.ok, false);
  assert.equal(noFb.rule, 'feedback_required', '打回必须带反馈（要改什么）');

  const r1 = await rejectDecision(
    store,
    { decisionId: p.decisionId, feedback: '验收标准要改', sessionKey: 'sk-dev-1' },
    identityFor('小陈'),
  );
  assert.equal(r1.ok, true);
  assert.equal(r1.round, 1);
  assert.equal(r1.subagentRef, 'sub-agent-x', '续问指回原子代理会话（不新建）');
  const d1 = await getDecision(store, p.decisionId);
  assert.equal(d1.status, 'pending', '打回不改状态');
  assert.equal(d1.reworkRound, 1);
  assert.equal(d1.awaiting, 'proposer');
  assert.equal(d1.reworks.length, 1);
  assert.equal(d1.reworks[0].feedback, '验收标准要改');
  assert.equal(d1.reworks[0].byFill, dev.id, '打回人落账（被问人本人）');

  const r2 = await rejectDecision(store, { decisionId: p.decisionId, feedback: '还是不对' }, identityFor('小陈'));
  assert.equal(r2.round, 2, '再打回轮次累加');

  // subagent_ref 缺失 ⇒ 降级 null（handler 层据此降级收件箱，AC-11）
  const p2 = await claimTask(store, { taskId: task.id, fill: dev.id });
  const d2 = await getDecision(store, p2.decisionId);
  const r3 = await rejectDecision(store, { decisionId: p2.decisionId, feedback: '改' }, identityFor('小陈'));
  assert.equal(r3.ok, true);
  assert.equal(r3.subagentRef, null, 'ref 缺失降级：返回 null 由 handler 明示原因');
  assert.equal(d2.subagent_ref, undefined);
});

test('revise 再提交：提案人原地更新同一条记录，awaiting 拨回 asked，轮次账保留；非提案人 not_asked', async () => {
  const { store, dev, qa } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '再提交' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });
  await rejectDecision(store, { decisionId: p.decisionId, feedback: '改' }, identityFor('小陈'));

  const none = await reviseDecision(store, { decisionId: p.decisionId }, identityFor('小陈'));
  assert.equal(none.ok, false);
  assert.equal(none.rule, 'nothing_to_revise');

  // 闸是提案人（byFill）不是被问人：qa 的人来改 → not_asked
  const wrong = await reviseDecision(store, { decisionId: p.decisionId, to: '开发中' }, identityFor('小验'));
  assert.equal(wrong.ok, false);
  assert.equal(wrong.rule, 'not_asked');

  const rv = await reviseDecision(
    store,
    { decisionId: p.decisionId, to: '待测试', reason: '按反馈改了', sessionKey: 'sk-dev-1' },
    identityFor('小陈'),
  );
  assert.equal(rv.ok, true);
  const d = await getDecision(store, p.decisionId);
  assert.equal(d.id, p.decisionId, '同一条记录原地更新，不新建');
  assert.equal(d.to, '待测试');
  assert.equal(d.reason, '按反馈改了');
  assert.equal(d.awaiting, 'asked', '再提交后轮到被问人');
  assert.equal(d.reworkRound, 1, '轮次账留在 reworks 不丢');
  assert.equal(d.status, 'pending');
  void qa;
});

test('close 关闭出口：被问人关掉 → closed 终态、原因与关闭人落账、立即出队列；重复关被拒', async () => {
  const { store, dev } = await seeded();
  const { task } = await createTask(store, { kind: 'task', title: '关闭' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });

  const c = await closeDecision(
    store,
    { decisionId: p.decisionId, reason: '需求取消了', sessionKey: 'sk-dev-1' },
    identityFor('小陈'),
  );
  assert.equal(c.ok, true);
  const d = await getDecision(store, p.decisionId);
  assert.equal(d.status, 'closed');
  assert.ok(d.closedAt, '关闭时间落账');
  assert.equal(d.closeReason, '需求取消了');
  assert.equal(d.decidedBy, dev.id, '关的人落账（被问人）');

  const again = await closeDecision(store, { decisionId: p.decisionId, reason: '再关' }, identityFor('小陈'));
  assert.equal(again.ok, false);
  assert.equal(again.rule, 'decision_not_pending', 'closed 是终态');

  const b = await board(store, {});
  assert.equal(b.queue.length, 0, 'closed 立即出 pending 队列（AC-3）');
});

/* ── ⑦ 队列出流 + 空队列 + 过滤 + 孤儿组（AC-2/3） ──────────────────────── */

test('board queue：pending 按被问人归组（含 askedHuman/waitingSec/reworkRound/awaiting）；applied 出流；askedFill 过滤；空队列回 []', async () => {
  const { store, dev, qa } = await seeded();
  const empty = await board(store, {});
  assert.deepEqual(empty.queue, [], '空队列回 [] 不报错');

  const { task } = await createTask(store, { kind: 'task', title: '队列' });
  const p = await claimTask(store, { taskId: task.id, fill: dev.id });
  await rejectDecision(store, { decisionId: p.decisionId, feedback: '改' }, identityFor('小陈'));

  const b1 = await board(store, {});
  assert.equal(b1.queue.length, 1);
  const row = b1.queue[0];
  assert.equal(row.decisionId, p.decisionId);
  assert.equal(row.type, 'advance');
  assert.equal(row.taskId, task.id);
  assert.equal(row.askedFill, dev.id);
  assert.equal(row.askedHuman, '小陈', '按被问人归组要能落到人');
  assert.equal(typeof row.waitingSec, 'number');
  assert.ok(row.waitingSec >= 0);
  assert.equal(row.reworkRound, 1, '打回轮次进队列明细');
  assert.equal(row.awaiting, 'proposer');

  const onlyDev = await board(store, { askedFill: dev.id });
  assert.equal(onlyDev.queue.length, 1, 'askedFill 过滤命中');
  const onlyQa = await board(store, { askedFill: qa.id });
  assert.deepEqual(onlyQa.queue, [], 'askedFill 过滤不命中回 []');

  await commitDecision(store, { decisionId: p.decisionId, fill: dev.id }, identityFor('小陈'));
  const b2 = await board(store, {});
  assert.deepEqual(b2.queue, [], 'applied 自然出流');
});

test('board queue 孤儿防护：askedOf 解析不到的记录以 askedFill:null 进队显式可见，不静默丢失', async () => {
  const { store } = await seeded();
  await putDecision(store, {
    id: 'dec-orphan-visible', type: 'advance', status: 'pending',
    taskId: 'task-gone', createdAt: new Date().toISOString(),
  });
  const b = await board(store, {});
  assert.equal(b.queue.length, 1);
  assert.equal(b.queue[0].decisionId, 'dec-orphan-visible');
  assert.equal(b.queue[0].askedFill, null, '孤儿组显式可见');
  assert.equal(b.queue[0].askedHuman, null);
  // 老记录（无 askedFill）经回退也能归组：transfer ⇒ toFill
  await putDecision(store, {
    id: 'dec-old-transfer', type: 'transfer', status: 'pending',
    taskId: 'task-old', toFill: 'fill-老人', createdAt: new Date().toISOString(),
  });
  const b2 = await board(store, {});
  const old = b2.queue.find((r) => r.decisionId === 'dec-old-transfer');
  assert.equal(old.askedFill, 'fill-老人', '老 transfer 记录回退 toFill 归组，不进孤儿');
});

/* ── 附：identity.mjs fail-closed 契约（只读适配，不共表） ───────────────── */

test('identity.mjs fail-closed：宿主未加载时 resolvePerson 一律拒绝、channelsForPerson 回 []', async () => {
  // 本测试文件从不调 loadIdentityHost —— 未加载即 fail-closed，绝不降级放行。
  const a = await resolvePerson({ sessionKey: 'sk-any' });
  assert.equal(a.ok, false);
  assert.equal(a.rule, 'identity_unavailable');

  const b = await resolvePerson({});
  assert.equal(b.ok, false);
  assert.equal(b.rule, 'identity_unavailable', '缺身份参数也归不可解析');

  const c = await channelsForPerson('p-any');
  assert.deepEqual(c, [], '通道解析失败回 []（不推会话，方向安全）');
});