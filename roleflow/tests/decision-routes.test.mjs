/**
 * decision-routes.test.mjs —— AC-9：5 条决策路由（commit/reject/revise/close/inbox）的行为契约。
 *
 * tools-surface.test.mjs 钉的是「注册层」（6 条路由的形状）；这里钉「行为层」：
 *   ① 路由与工具面走同一批 host 函数 + 同一 identityDeps——同样的错身份，
 *      路由与工具给出同一 rule（不存在第二套校验）；
 *   ② 身份闸三态在路由上如实落地：缺身份参数 ⇒ identity_unavailable、
 *      解析出别人 ⇒ not_asked，两种都落审计行（soa_violations），绝不代批；
 *   ③ reject 的续问两分支：subagent_ref 缺失 ⇒ 降级收件箱（skipped）；
 *      有 ref 但宿主无 sessions 服务 ⇒ 降级收件箱（failed，原因如实）；
 *   ④ revise 原地再提交（同一记录、不新建提案）、close 只关 pending。
 *
 * 身份种子与 tools-surface 同源：小陈=sk-dev（被问人）、小周=sk-qa（旁人）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { apply, ROUTES } from '../index.js';
import {
  TOOL_DEFINITIONS, STORE_UNIT, TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS,
} from '../lib/descriptors.mjs';
import { TABLE_POSITIONS, TABLE_FILLS, TABLE_TASKS, TABLE_DECISIONS, TABLE_INBOX } from '../lib/store.mjs';

const PERSON_SEED = [
  { id: '小陈', name: '小陈', roles: [], channels: [{ type: 'cli', externalId: 'dev-1', sessionKey: 'sk-dev' }] },
  { id: '小周', name: '小周', roles: [], channels: [{ type: 'cli', externalId: 'qa-1', sessionKey: 'sk-qa' }] },
];

function fakeKv() {
  const tables = new Map([
    [TABLE_ROLES, new Map()], [TABLE_HOLDS, new Map()], [TABLE_VIOLATIONS, new Map()],
    [TABLE_POSITIONS, new Map()], [TABLE_FILLS, new Map()], [TABLE_TASKS, new Map()], [TABLE_DECISIONS, new Map()],
    [TABLE_INBOX, new Map()], ['persons', new Map()],
  ]);
  for (const person of PERSON_SEED) tables.get('persons').set(person.id, structuredClone(person));
  return {
    tables,
    async loadAll() {
      const out = new Map();
      for (const [name, rows] of tables) {
        const copy = new Map();
        for (const [id, row] of rows) copy.set(id, structuredClone(row));
        out.set(name, copy);
      }
      return { tables: out };
    },
    async putRecord(name, id, row) {
      if (!tables.has(name)) throw new Error(`unexpected table ${name}`);
      if (!/^[A-Za-z0-9_-]+$/.test(String(id))) throw new Error(`per-record key '${id}' is not path-safe`);
      tables.get(name).set(id, structuredClone(row));
      return row;
    },
    async close() {},
  };
}

function plugin({ kv = fakeKv() } = {}) {
  const registered = new Map();
  const routes = [];
  const disposers = [];
  const ctx = {
    get(name) {
      if (name !== 'storage') return null;
      return {
        backend: { get: (kind) => (kind === 'json' ? { kv: { open: async () => kv } } : null) },
      };
    },
    tools: { register(def) { registered.set(def.name, def); return () => registered.delete(def.name); } },
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d); },
    connection: { fetch: { register: (r) => { routes.push(r); return () => {}; } } },
  };
  apply(ctx, {});
  return {
    registered, routes, kv,
    async call(name, args) {
      const def = registered.get(name);
      assert.ok(def, `工具未注册：${name}`);
      return def.execute(args, {});
    },
    /** POST 一条路由并取回 JSON 回执（路由层形状：成功 200 + 业务值原样；抛错 400 + {ok,error:{message}}）。 */
    async post(path, body) {
      const route = routes.find((r) => r.path === path);
      assert.ok(route, `路由未注册：${path}`);
      const res = await route.fetch({ json: async () => body });
      return { status: res.status, value: await res.json() };
    },
    async dispose() { for (const d of disposers) await d(); },
  };
}

async function seedPosition(p, human, roleId, grants) {
  const g = await p.call('roleflow_position_grant', {
    roleId, scope: '*', human, title: `${roleId} 岗`,
    grants: grants || { mayClaim: ['task'], mayTransition: ['待办→开发中'] },
  });
  assert.equal(g.ok, true, JSON.stringify(g));
  return g.fill.id;
}

/** 造一条 pending 认领决策：小陈的 dev 岗认领一个 task。subagentRef 可选（reject 续问分支用）。 */
async function seedPendingClaim(p, { subagent_ref = null } = {}) {
  const fill = await seedPosition(p, '小陈', 'dev');
  const c = await p.call('roleflow_task_create', { kind: 'task', title: '决策路由巡检' });
  assert.equal(c.ok, true, JSON.stringify(c));
  const args = { taskId: c.task.id, fill };
  if (subagent_ref) args.subagent_ref = subagent_ref;
  const cl = await p.call('roleflow_task_claim', args);
  assert.equal(cl.ok, true, JSON.stringify(cl));
  assert.equal(cl.pending, true);
  return { fill, task: c.task, decisionId: cl.decisionId };
}

function violations(p) {
  return [...p.kv.tables.get(TABLE_VIOLATIONS).values()];
}

// ---------------------------------------------------------------------------
// ① 路由面注册形状（5 条决策路由 + overview 都在、都是 POST+buffered）
// ---------------------------------------------------------------------------

test('5 条决策路由全部注册：commit/reject/revise/close/inbox 与工具面同链共存', async () => {
  const p = plugin();
  try {
    const paths = p.routes.map((r) => r.path);
    for (const key of ['commit', 'reject', 'revise', 'close', 'inbox']) {
      assert.ok(paths.includes(ROUTES[key]), `决策路由缺失：${ROUTES[key]}`);
    }
    for (const r of p.routes) {
      assert.deepEqual(r.methods, ['POST'], `${r.path} 必须只收 POST`);
      assert.equal(r.requestBody, 'buffered');
    }
  } finally { await p.dispose(); }
});

// ---------------------------------------------------------------------------
// ② commit 路由：decision_not_found / 身份闸三态 / 成功路径
// ---------------------------------------------------------------------------

test('commit 路由：不存在的决策 ⇒ decision_not_found，回执带可照做的指引', async () => {
  const p = plugin();
  try {
    const { status, value } = await p.post(ROUTES.commit, { decisionId: 'nope-no-such-decision' });
    assert.equal(status, 200);
    assert.equal(value.ok, false);
    assert.equal(value.rule, 'decision_not_found');
    assert.match(value.error, /roleflow_task_board/, '错误回执要指路（先看 pending 里的 id）');
  } finally { await p.dispose(); }
});

test('commit 路由：缺身份参数 ⇒ identity_unavailable，落审计行，任务状态不动（fail-closed 不代批）', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    const { value } = await p.post(ROUTES.commit, { decisionId: s.decisionId, fill: s.fill });
    assert.equal(value.ok, false);
    assert.equal(value.rule, 'identity_unavailable');
    assert.match(value.error, /身份核验未通过/, '错误要如实说明是身份闸拒的');
    const audit = violations(p);
    assert.ok(audit.some((v) => v.rule === 'identity_unavailable'), '身份闸拒绝必须落审计行（AC-4）');
    // 状态不动：任务仍是 待办，决策仍是 pending
    const board = await p.call('roleflow_task_board', {});
    assert.equal(board.tasks[0].status, '待办');
  } finally { await p.dispose(); }
});

test('commit 路由：解析出旁人（小周≠被问人小陈）⇒ not_asked，审计行记实际身份与 askedFill，绝不代批', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    const { value } = await p.post(ROUTES.commit, { decisionId: s.decisionId, fill: s.fill, sessionKey: 'sk-qa' });
    assert.equal(value.ok, false);
    assert.equal(value.rule, 'not_asked');
    const audit = violations(p);
    const row = audit.find((v) => v.rule === 'not_asked');
    assert.ok(row, 'not_asked 必须落审计行');
    assert.equal(row.humanId, '小周', '审计行要记实际身份（是谁试图代批）');
    assert.match(row.detail, new RegExp(`askedFill=${s.fill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
      '审计行要记被问 fill（AC-4「含实际身份与 askedFill」）');
    const board = await p.call('roleflow_task_board', {});
    assert.equal(board.tasks[0].status, '待办', '旁人 commit 不许改任务状态');
  } finally { await p.dispose(); }
});

test('commit 路由：被问人本人（小陈/sk-dev）⇒ 放行，任务 待办→开发中（与工具面同链同结果）', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    const viaRoute = await p.post(ROUTES.commit, { decisionId: s.decisionId, fill: s.fill, sessionKey: 'sk-dev' });
    assert.equal(viaRoute.status, 200);
    assert.equal(viaRoute.value.ok, true, JSON.stringify(viaRoute.value));
    assert.equal(viaRoute.value.task.status, '开发中');

    // 同链证据：再造一条 pending，用工具面以同样身份 commit，结果形状一致
    const s2 = await seedPendingClaim(p);
    const viaTool = await p.call('roleflow_commit', { decisionId: s2.decisionId, fill: s2.fill, sessionKey: 'sk-dev' });
    assert.equal(viaTool.ok, true, JSON.stringify(viaTool));
    assert.equal(viaTool.task.status, '开发中');
    assert.equal(viaTool.decisionId, s2.decisionId);
  } finally { await p.dispose(); }
});

// ---------------------------------------------------------------------------
// ③ reject 路由：反馈硬门 + 续问两分支（AC-10/11 打回不断线）
// ---------------------------------------------------------------------------

test('reject 路由：不带反馈 ⇒ feedback_required，决策不动', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    const { value } = await p.post(ROUTES.reject, { decisionId: s.decisionId, sessionKey: 'sk-dev' });
    assert.equal(value.ok, false);
    assert.equal(value.rule, 'feedback_required');
    const board = await p.call('roleflow_task_board', {});
    assert.equal(board.pending.length, 1, '无反馈的 reject 不许把决策拨走');
  } finally { await p.dispose(); }
});

test('reject 路由：subagent_ref 缺失 ⇒ 降级收件箱（skipped，原因如实），reworks 入账、轮次+1', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p); // 无 subagent_ref
    const { value } = await p.post(ROUTES.reject, { decisionId: s.decisionId, feedback: '预算没批就派工，打回', sessionKey: 'sk-dev' });
    assert.equal(value.ok, true, JSON.stringify(value));
    assert.equal(value.value.reworkRound, 1);
    assert.equal(value.value.awaiting, 'proposer');
    assert.equal(value.followup.ok, false);
    assert.equal(value.followup.degraded, 'inbox');
    assert.match(value.followup.reason, /subagent_ref 缺失/);
    // 收件箱必落一行（anti-goal 5 防投递静默）
    const inbox = await p.call('roleflow_decision_inbox', {});
    const row = inbox.items.find((r) => r.decisionId === s.decisionId && r.result === 'skipped');
    assert.ok(row, '打回降级必落 inbox 行');
    assert.match(row.reason, /AC-10 打回不断线/);
  } finally { await p.dispose(); }
});

test('reject 路由：有 subagent_ref 但宿主无 sessions 服务 ⇒ 降级收件箱（failed），原因含投递失败事实（AC-11 明示）', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p, { subagent_ref: 'sk-original-session' });
    const { value } = await p.post(ROUTES.reject, { decisionId: s.decisionId, feedback: '分镜与剧本不符，打回', sessionKey: 'sk-dev' });
    assert.equal(value.ok, true, JSON.stringify(value));
    assert.equal(value.followup.ok, false);
    assert.equal(value.followup.degraded, 'inbox');
    assert.match(value.followup.reason, /原会话投递失败/, '降级原因要如实（AC-11）');
    assert.match(value.followup.reason, /宿主服务不可用/, '假宿主没有 sessions 服务——原因要指到这');
    const inbox = await p.call('roleflow_decision_inbox', {});
    // 同一 decisionId 会有两行 failed：claim 投递行（channel=session:sk-dev）与本行（channel=subagent:<ref>）
    const row = inbox.items.find((r) => r.decisionId === s.decisionId && r.channel === 'subagent:sk-original-session');
    assert.ok(row, '续问投递失败必落 inbox 行（channel=subagent:<ref>）');
    assert.equal(row.result, 'failed');
    assert.match(row.reason, /AC-11 明示原因/);
  } finally { await p.dispose(); }
});

test('reject 路由：旁人（小周）打回 ⇒ not_asked + 审计行，reworks 不入账', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    const { value } = await p.post(ROUTES.reject, { decisionId: s.decisionId, feedback: '路人甲的意见', sessionKey: 'sk-qa' });
    assert.equal(value.ok, false);
    assert.equal(value.rule, 'not_asked');
    assert.ok(violations(p).some((v) => v.rule === 'not_asked' && v.humanId === '小周'));
    const decisions = [...p.kv.tables.get(TABLE_DECISIONS).values()];
    const d = decisions.find((x) => x.id === s.decisionId);
    assert.equal(d.reworkRound || 0, 0, '旁人打回不许入账');
  } finally { await p.dispose(); }
});

// ---------------------------------------------------------------------------
// ④ revise / close / inbox 路由
// ---------------------------------------------------------------------------

test('revise 路由：提案人原地再提交——同一记录、awaiting 拨回 asked，不新建提案', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    const before = [...p.kv.tables.get(TABLE_DECISIONS).values()].length;
    const rj = await p.post(ROUTES.reject, { decisionId: s.decisionId, feedback: '再想想', sessionKey: 'sk-dev' });
    assert.equal(rj.value.ok, true, JSON.stringify(rj.value));
    const rv = await p.post(ROUTES.revise, { decisionId: s.decisionId, reason: '已补预算批文，请再审', sessionKey: 'sk-dev' });
    assert.equal(rv.value.ok, true, JSON.stringify(rv.value));
    assert.equal(rv.value.decision.id, s.decisionId, 'revise 必须落在同一记录上');
    assert.equal(rv.value.decision.awaiting, 'asked');
    const after = [...p.kv.tables.get(TABLE_DECISIONS).values()].length;
    assert.equal(after, before, 'revise 不许新建提案（原地更新）');
  } finally { await p.dispose(); }
});

test('revise 路由：to/reason 全空 ⇒ nothing_to_revise；非提案人 ⇒ not_asked', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    const empty = await p.post(ROUTES.revise, { decisionId: s.decisionId, sessionKey: 'sk-dev' });
    assert.equal(empty.value.rule, 'nothing_to_revise');
    const stranger = await p.post(ROUTES.revise, { decisionId: s.decisionId, reason: '路人改提案', sessionKey: 'sk-qa' });
    assert.equal(stranger.value.rule, 'not_asked', 'revise 的身份闸比的是提案人（byFill）');
  } finally { await p.dispose(); }
});

test('close 路由：被问人关闭 pending ⇒ closed 终态；再关 ⇒ decision_not_pending', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    const cl = await p.post(ROUTES.close, { decisionId: s.decisionId, reason: '不做了', sessionKey: 'sk-dev' });
    assert.equal(cl.value.ok, true, JSON.stringify(cl.value));
    assert.equal(cl.value.decision.status, 'closed');
    assert.equal(cl.value.decision.closeReason, '不做了');
    const again = await p.post(ROUTES.close, { decisionId: s.decisionId, sessionKey: 'sk-dev' });
    assert.equal(again.value.rule, 'decision_not_pending', 'closed 是终态，不许二次关闭');
    const board = await p.call('roleflow_task_board', {});
    assert.equal(board.pending.length, 0, '关闭后出队');
  } finally { await p.dispose(); }
});

test('inbox 路由：按人过滤（小陈有行、小周无行），undeliveredOnly 只回未投递', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    // claim 的投递行落在小陈名下（假宿主无 sessions ⇒ failed，但 inbox 必有行）
    const mine = await p.post(ROUTES.inbox, { human: '小陈' });
    assert.equal(mine.value.ok, true);
    assert.ok(mine.value.items.length >= 1, 'claim 投递必落一行 inbox');
    assert.ok(mine.value.items.every((r) => r.humanId === '小陈'));
    const theirs = await p.post(ROUTES.inbox, { human: '小周' });
    assert.equal(theirs.value.items.length, 0, '小周名下没有投递行');
    const undelivered = await p.post(ROUTES.inbox, { human: '小陈', undeliveredOnly: true });
    assert.ok(undelivered.value.items.every((r) => r.result !== 'delivered'));
    assert.equal(s.decisionId, s.decisionId); // 决策 id 在手，供上面断言用（防未用变量告警无意义，仅占位语义）
  } finally { await p.dispose(); }
});

test('路由面与工具面同链：同一条 pending 决策、同样的错身份，路由与工具给出同一 rule（无第二套校验）', async () => {
  const p = plugin();
  try {
    const s = await seedPendingClaim(p);
    const viaRoute = await p.post(ROUTES.commit, { decisionId: s.decisionId, fill: s.fill, sessionKey: 'sk-qa' });
    const viaTool = await p.call('roleflow_commit', { decisionId: s.decisionId, fill: s.fill, sessionKey: 'sk-qa' });
    assert.equal(viaRoute.value.ok, false);
    assert.equal(viaTool.ok, false);
    assert.equal(viaRoute.value.rule, viaTool.rule, '★ 路由与工具必须同 rule（not_asked），证明同一条校验链');
    assert.equal(viaRoute.value.rule, 'not_asked');
  } finally { await p.dispose(); }
});