/**
 * 工具面（注册层）测试 —— 补 `docs/ACCEPT-M2.md` 第 3 节 ① 的缺口。
 *
 * 已有的 `roleflow.test.mjs` 只 import `lib/store.mjs` 与 `lib/descriptors.mjs`，
 * `index.js` 里那七个 handler 的注册、参数兜底、存储不可用时的回执**从没被执行过**。
 * 这里就是打这一层：用假 ctx 走 `apply()`，再通过注册出来的 `execute` 调进去。
 *
 * ★ 最容易漂的地方是 `index.js:67` 的 `if (!handler) continue`：descriptor 改了名、
 *   handler 表没跟着改，工具会**静默少一个**，测试与面板都不报错。第 1 个用例专门钉这条。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { apply, ROUTES } from '../index.js';
import {
  TOOL_DEFINITIONS, TOOL_NAMES, STORE_UNIT, TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS,
} from '../lib/descriptors.mjs';
import { TABLE_POSITIONS, TABLE_FILLS, TABLE_TASKS, TABLE_DECISIONS, TABLE_INBOX } from '../lib/store.mjs';

/** M4 身份闸：identity 宿主（roleflow-identity/lib/host.mjs）与 roleflow 同进程共用同一份假 kv
 *  （模块级 handle 绑在第一个触发 ensureIdentity 的假 kv 上，identity 的 releaseStore 从不清）。
 *  whoami 读 persons 表（loadAll 活读）——所以每份假 kv 都带同一份固定身份种子：
 *  不管 identity handle 绑到哪个 kv，解析结果都一样，用例之间不依赖运行顺序。
 *  person.id 与 fill.humanId 同口径＝人名（闸的比对口径）。 */
const PERSON_SEED = [
  { id: '小陈', name: '小陈', roles: [], channels: [{ type: 'cli', externalId: 'dev-1', sessionKey: 'sk-dev' }] },
  { id: '小周', name: '小周', roles: [], channels: [{ type: 'cli', externalId: 'qa-1', sessionKey: 'sk-qa' }] },
];

/** 假 kv：形状照 roleflow-identity/tests/identity.test.mjs:23 的 fakeStore；M4 增两张表：
 *  inbox（queueDelivery 必落一行，anti-goal 5）与 persons（identity whoami 读它）。 */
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
      // 真宿主键校验（storage.backend.json 要求 per-record key 匹配 /^[A-Za-z0-9_-]+$/）：
      // store.mjs 若漏包 safeKey 这里当场红——别让真宿主再炸一次（2026-12-15 教训）。
      if (!/^[A-Za-z0-9_-]+$/.test(String(id))) throw new Error(`per-record key '${id}' is not path-safe`);
      tables.get(name).set(id, structuredClone(row));
      return row;
    },
    async close() {},
  };
}

/**
 * 假 ctx：只喂 `index.js` 真正用到的三样（get / tools / effect / connection.fetch）。
 * `storage` 三态用来测「存储未就绪」的两条分支（没有 storage 服务 / 有服务但没有 json 后端）。
 */
function plugin({ kv = fakeKv(), storage = 'ok', config = {} } = {}) {
  const registered = new Map();
  const routes = [];
  const disposers = [];
  const opened = [];
  const ctx = {
    get(name) {
      if (name !== 'storage') return null;
      if (storage === 'missing') return null;
      if (storage === 'no-backend') return {};
      return {
        backend: {
          get: (kind) => (kind === 'json'
            ? { kv: { open: async (spec) => { opened.push(spec); return kv; } } }
            : null),
        },
      };
    },
    tools: {
      register(def) { registered.set(def.name, def); return () => registered.delete(def.name); },
    },
    // DSH 的 effect：注册即执行，返回值是 teardown 用的 disposer。
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d); },
    connection: { fetch: { register: (r) => { routes.push(r); return () => {}; } } },
  };
  apply(ctx, config);
  return {
    registered, routes, opened, kv,
    async call(name, args) {
      const def = registered.get(name);
      assert.ok(def, `工具未注册：${name}`);
      return def.execute(args, {});
    },
    // 跑 teardown：引用计数归零会 releaseStore，下一个用例才会开新的假 store。
    async dispose() { for (const d of disposers) await d(); },
  };
}

test('全部工具都注册：descriptor 名与 handler 表一一对应（钉住 index.js 的 if (!handler) continue）', async () => {
  const p = plugin();
  try {
    assert.deepEqual(
      [...p.registered.keys()],
      TOOL_DEFINITIONS.map((d) => d.name),
      'descriptors 里声明的工具必须都在 handler 表里，否则会被 if (!handler) continue 悄悄丢掉',
    );
    assert.deepEqual([...p.registered.keys()], [
      'roleflow_role_list', 'roleflow_role_grant', 'roleflow_role_revoke',
      'roleflow_role_delegate', 'roleflow_role_holds', 'roleflow_soa_check',
      'roleflow_soa_violations',
      // M3：岗位层三条 + 任务线（顺序照 descriptors.mjs 的声明序）+ commit（★ commit 只有一个名字，
      //   内部按 decision.type 分派；给调用方两个名字就会有人挑宽松的那条支路）
      'roleflow_position_grant', 'roleflow_position_list', 'roleflow_position_revoke',
      'roleflow_task_create', 'roleflow_task_claim', 'roleflow_task_advance',
      'roleflow_task_transfer', 'roleflow_commit', 'roleflow_task_board',
      'roleflow_permission_check',
      // M4（AC-2/7/10/11）：决策队列四个出口（顺序照 descriptors.mjs 的声明序）
      'roleflow_decision_reject', 'roleflow_decision_revise', 'roleflow_decision_close', 'roleflow_decision_inbox',
    ]);
    assert.equal(p.registered.size, TOOL_NAMES.length);
  } finally { await p.dispose(); }
});

test('每个注册项都带 execute 与 output（schema + render）——面板按字段取值，不能只回文本', async () => {
  const p = plugin();
  try {
    for (const [name, def] of p.registered) {
      assert.equal(typeof def.execute, 'function', `${name} 缺 execute`);
      assert.equal(typeof def.output?.render, 'function', `${name} 缺 output.render`);
      assert.equal(typeof def.output?.schema?.type, 'string', `${name} 缺 output.schema`);
    }
  } finally { await p.dispose(); }
});

test('kv 按 STORE_UNIT + 八张表打开（表名漏一个就是读空表）', async () => {
  const p = plugin();
  try {
    await p.call('roleflow_role_list', {});
    assert.equal(p.opened.length, 1);
    assert.equal(p.opened[0].name, STORE_UNIT);
    // M4 起同一 unit 里 8 张表（store.mjs tables 清单，含 inbox）；★ 表名写死在这里是刻意的：
    // 只加常量忘了改 openStore 的清单，用常量断言会一起错，字面量才会红。
    assert.deepEqual(p.opened[0].tables, [
      TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS, 'positions', 'fills', 'tasks', 'decisions', 'inbox',
    ]);
  } finally { await p.dispose(); }
});

test('execute 真的走到底：grant → role_list 有角色 → holds 按人过滤', async () => {
  const p = plugin();
  try {
    const g = await p.call('roleflow_role_grant', { human: '小陈', role: 'dev', scope: 'task-1' });
    assert.equal(g.ok, true, g.error);

    const summary = await p.call('roleflow_role_list', {});
    assert.equal(summary.ok, true);
    assert.ok(summary.roles.find((r) => r.id === 'dev'), 'role_list 应回默认五个角色');

    const mine = await p.call('roleflow_role_holds', { human: '小陈' });
    assert.equal(mine.holds.length, 1);
    assert.equal(mine.holds[0].roleId, 'dev');
    const none = await p.call('roleflow_role_holds', { human: '不存在的人' });
    assert.deepEqual(none.holds, []);
  } finally { await p.dispose(); }
});

test('参数兜底：holds/violations 传空对象或不传参数都不炸，limit=0 被忽略而不是当成 0 条', async () => {
  const p = plugin();
  try {
    assert.equal((await p.call('roleflow_role_holds', {})).ok, true);
    assert.ok(Array.isArray((await p.call('roleflow_role_holds', undefined)).holds), 'execute 里的 args || {} 要生效');
    const v = await p.call('roleflow_soa_violations', { limit: 0 });
    assert.equal(v.ok, true);
    assert.ok(Array.isArray(v.violations));
  } finally { await p.dispose(); }
});

test('soa_check 被拒会留下违规行，且 roleflow_soa_violations 查得到（PLAN :284 判据①的后半段）', async () => {
  const p = plugin();
  try {
    const g = await p.call('roleflow_role_grant', { human: '小陈', role: 'accept', scope: 'task-1' });
    assert.equal(g.ok, true, g.error);

    const r = await p.call('roleflow_soa_check', {
      human: '小陈', role: 'accept', target: 'task-1', targetActors: ['小陈'],
    });
    // ★ `ok` 是**调用是否成功**，判定结果在 `allowed`/`rule`：被拒时也是 `ok:true`
    //   （`store.mjs` 的 soaCheck 两条分支都回 ok:true）。第一版断成 ok:false，挂了两次。
    assert.equal(r.ok, true);
    assert.equal(r.allowed, false, '同人自批（自己是事项上的开发动作 actor）必须被拒');
    assert.equal(r.rule, 'soa-self-approval');
    assert.ok(r.violationId, '被拒要留可查的记录 id');

    const listed = await p.call('roleflow_soa_violations', { human: '小陈' });
    assert.equal(listed.violations.length, 1);
    assert.equal(listed.violations[0].rule, 'soa-self-approval');
    const filteredOut = await p.call('roleflow_soa_violations', { human: '别人' });
    assert.deepEqual(filteredOut.violations, []);
  } finally { await p.dispose(); }
});

test('存储没就绪时回执 ok:false 并说明原因，不抛异常（宿主 await 崩了最难查）', async () => {
  for (const storage of ['missing', 'no-backend']) {
    const p = plugin({ storage });
    try {
      const r = await p.call('roleflow_role_grant', { human: '小陈', role: 'dev', scope: 'task-1' });
      assert.equal(r.ok, false, `${storage} 时必须失败`);
      assert.match(r.error, /^存储未就绪/, `${storage} 的回执应说明是存储问题：${r.error}`);
    } finally { await p.dispose(); }
  }
});

test('enabled:false 一个工具都不注册，面板路由也不注册（关掉就是真的关掉）', async () => {
  const p = plugin({ config: { enabled: false } });
  try {
    assert.equal(p.registered.size, 0);
    assert.deepEqual(p.routes, []);
  } finally { await p.dispose(); }
});

test('面板路由全部按 POST + buffered 登记（r2 = overview + 5 条决策路由；GET 没登记会 HTTP 400，roleflow-identity 记过这个坑）', async () => {
  const p = plugin();
  try {
    assert.equal(p.routes.length, Object.keys(ROUTES).length);
    assert.equal(p.routes.length, 6);
    assert.deepEqual(p.routes.map((r) => r.path).sort(), Object.values(ROUTES).sort());
    for (const r of p.routes) {
      assert.deepEqual(r.methods, ['POST']);
      assert.equal(r.requestBody, 'buffered');
    }
  } finally { await p.dispose(); }
});

// ---------------------------------------------------------------------------
// M3 工具面：两段式在**注册层**真的成立（lib 层测过语义，这里钉的是工具入口）
// ---------------------------------------------------------------------------

/** dev 岗位 + 在位的人；fill id 由 grantPosition 拼（`fill-<human>-<roleId>.<scope>`）。 */
async function seedPosition(p, human, roleId, grants) {
  const g = await p.call('roleflow_position_grant', {
    roleId, scope: '*', human, title: `${roleId} 岗`,
    grants: grants || { mayClaim: ['task'], mayTransition: ['待办→开发中'] },
  });
  assert.equal(g.ok, true, JSON.stringify(g));
  return g.fill.id;
}

test('两段式走通：claim 只产 pending，状态由 commit 改', async () => {
  const p = plugin();
  try {
    const fill = await seedPosition(p, '小陈', 'dev');
    const c = await p.call('roleflow_task_create', { kind: 'task', title: '接入巡检' });
    assert.equal(c.ok, true, JSON.stringify(c));
    assert.ok(c.task && c.task.id, 'createTask 必须回一个带 id 的任务行');

    const cl = await p.call('roleflow_task_claim', { taskId: c.task.id, fill });
    assert.equal(cl.ok, true, JSON.stringify(cl));
    assert.equal(cl.pending, true);
    const mid = await p.call('roleflow_task_board', {});
    assert.equal(mid.tasks[0].status, '待办', '★ 第一段不许改状态');

    // M4：commit 带 sessionKey——身份闸解析出 小陈（PERSON_SEED），与 askedFill.humanId 一致才放行
    const cm = await p.call('roleflow_commit', { decisionId: cl.decisionId, fill, sessionKey: 'sk-dev' });
    assert.equal(cm.ok, true, JSON.stringify(cm));
    assert.equal(cm.task.status, '开发中');
  } finally { await p.dispose(); }
});

test('裸人名没有岗位：claim 被拒 no_fill（状态机只认 fill）', async () => {
  const p = plugin();
  try {
    const c = await p.call('roleflow_task_create', { kind: 'task', title: '无人认领' });
    const r = await p.call('roleflow_task_claim', { taskId: c.task.id, human: '没岗位的人' });
    assert.equal(r.ok, false);
    assert.equal(r.rule, 'no_fill', '裸人名必须挡在状态机外');
    assert.match(r.error, /no_fill/, '★ descriptors 承诺的 error 字段要真填上（index.js withStore 单点归一）');
  } finally { await p.dispose(); }
});

test('移交：发起人自己认不算，接收方 commit 才换持有人', async () => {
  const p = plugin();
  try {
    const devFill = await seedPosition(p, '小陈', 'dev');
    const qaFill = await seedPosition(p, '小周', 'qa');
    const c = await p.call('roleflow_task_create', { kind: 'task', title: '换手' });
    const cl = await p.call('roleflow_task_claim', { taskId: c.task.id, fill: devFill });
    // M4：commit 必须带 sessionKey（身份闸 fail-closed，缺身份参数一律拒）；断言失败原因要看得见
    const cmr = await p.call('roleflow_commit', { decisionId: cl.decisionId, fill: devFill, sessionKey: 'sk-dev' });
    assert.equal(cmr.ok, true, `认领 commit 应成功：${JSON.stringify(cmr)}`);

    const tr = await p.call('roleflow_task_transfer', { taskId: c.task.id, fromFill: devFill, toFill: qaFill });
    assert.equal(tr.ok, true, JSON.stringify(tr));

    // M4：自认会话解析出 小陈 ≠ 被问人 小周 ⇒ 闸拒（ok:false，断言语义不变；
    // taskflow 层的 only_target_accepts 由 host.test.mjs 覆盖，not_asked 由 decision-queue.test.mjs 覆盖）
    const self = await p.call('roleflow_commit', { decisionId: tr.decisionId, fill: devFill, sessionKey: 'sk-dev' });
    assert.equal(self.ok, false, '★ 发起人不能替接收方认');
    const byQa = await p.call('roleflow_commit', { decisionId: tr.decisionId, fill: qaFill, sessionKey: 'sk-qa' });
    assert.equal(byQa.ok, true, JSON.stringify(byQa));
    assert.equal(byQa.task.assigneeFill, qaFill);
  } finally { await p.dispose(); }
});

test('M4 四个新工具走 handler：inbox 投递行／reject 带反馈入账／revise 原地再提交／close 终态出队', async () => {
  const p = plugin();
  try {
    const fill = await seedPosition(p, '小陈', 'dev');
    const c = await p.call('roleflow_task_create', { kind: 'task', title: '决策队列' });
    const cl = await p.call('roleflow_task_claim', { taskId: c.task.id, fill });
    assert.equal(cl.ok, true, JSON.stringify(cl));

    // AC-7/8：有 pending 必有 inbox 行——假宿主没有 sessions/subagents 服务 ⇒ 推送如实记 failed、收件箱承载
    const ib = await p.call('roleflow_decision_inbox', {});
    assert.equal(ib.ok, true, JSON.stringify(ib));
    assert.equal(ib.items.length, 1, 'claim 投递必落一行 inbox（anti-goal 5 防投递静默）');
    assert.equal(ib.items[0].decisionId, cl.decisionId);
    assert.equal(ib.items[0].askedFill, fill);
    assert.equal(ib.items[0].humanId, '小陈');
    assert.equal(ib.items[0].result, 'failed');
    assert.match(ib.items[0].reason, /宿主服务不可用/, '推送失败要如实记录原因（AC-8「如实记录」）');

    // inbox 按人过滤：小周名下没有投递行
    const ibQa = await p.call('roleflow_decision_inbox', { human: '小周' });
    assert.equal(ibQa.items.length, 0);

    // reject：被问人会话带反馈打回 ⇒ 仍 pending、rework 入账、awaiting 拨回 proposer（AC-10）
    const rj = await p.call('roleflow_decision_reject', { decisionId: cl.decisionId, feedback: '验收标准要改', sessionKey: 'sk-dev' });
    assert.equal(rj.ok, true, JSON.stringify(rj));
    assert.equal(rj.round, 1);
    assert.equal(rj.decision.status, 'pending', '打回不改状态——再提交后仍由被问人批准');
    assert.equal(rj.decision.reworkRound, 1);
    assert.equal(rj.decision.awaiting, 'proposer');

    // reject 不带反馈 ⇒ feedback_required（要说清要改什么）
    const noFb = await p.call('roleflow_decision_reject', { decisionId: cl.decisionId, sessionKey: 'sk-dev' });
    assert.equal(noFb.ok, false);
    assert.equal(noFb.rule, 'feedback_required');

    // reject 续问降级：claim 决策没带 subagent_ref ⇒ 收件箱给被问人记一行、原因明示（AC-10/11 打回不断线）
    const ib2 = await p.call('roleflow_decision_inbox', { human: '小陈' });
    assert.ok(ib2.items.some((r) => /subagent_ref 缺失/.test(r.reason || '')), 'ref 缺失降级收件箱要明示原因');

    // revise：提案人（byFill=小陈）原地再提交 ⇒ awaiting 拨回 asked、仍是同一条 pending 记录（AC-10）
    const rv = await p.call('roleflow_decision_revise', { decisionId: cl.decisionId, reason: '已按反馈修改', sessionKey: 'sk-dev' });
    assert.equal(rv.ok, true, JSON.stringify(rv));
    assert.equal(rv.decision.status, 'pending');
    assert.equal(rv.decision.awaiting, 'asked');

    // close：被问人关掉死案决策 ⇒ closed 终态、立即出 pending/queue（AC-3）
    const cs = await p.call('roleflow_decision_close', { decisionId: cl.decisionId, reason: '需求取消', sessionKey: 'sk-dev' });
    assert.equal(cs.ok, true, JSON.stringify(cs));
    assert.equal(cs.decision.status, 'closed');
    assert.ok(cs.decision.closedAt, 'close 要落时间');
    const b = await p.call('roleflow_task_board', {});
    assert.equal(b.pending.length, 0, 'closed 必须立即出 pending 队列');
    assert.equal(b.queue.length, 0);
  } finally { await p.dispose(); }
});

test('退位后不能再动作：position_revoke → claim 被拒', async () => {
  const p = plugin();
  try {
    const fill = await seedPosition(p, '小陈', 'dev');
    await p.call('roleflow_position_revoke', { fill, reason: '换岗' });
    const c = await p.call('roleflow_task_create', { kind: 'task', title: '退位后' });
    const r = await p.call('roleflow_task_claim', { taskId: c.task.id, fill });
    assert.equal(r.ok, false);
    assert.equal(r.rule, 'fill_not_found', '退位后 fill 读不到（listFills 走 live()）');
  } finally { await p.dispose(); }
});

/**
 * ★ overview 的 payload 形状要钉住：面板只读区读的就是 positions/fills/tasks/pending
 *   四组键，`board()`（host.mjs:295）改了返回键面板不会报错——它只会安静地显示空列表。
 *   顺带钉 pending 行的判别字段：认领落库后要带 `type:'advance'` + `claim:true`
 *   （`persistProposal`，host.mjs:132）。少了 `type`，`index.js:100` 的 commit 分派
 *   和面板的待批队列就得各自判断 `kind`/`type` 两种形状，迟早写歪。
 */
test('面板路由的 payload：四组数组键 + pending 行带归一后的 type（没 commit 的认领挂在 pending）', async () => {
  const p = plugin();
  try {
    const fill = await seedPosition(p, '小陈', 'dev');
    const c = await p.call('roleflow_task_create', { kind: 'task', title: '看板' });
    const cl = await p.call('roleflow_task_claim', { taskId: c.task.id, fill });
    assert.equal(cl.ok, true, JSON.stringify(cl));

    const route = p.routes.find((r) => r.path === ROUTES.overview);
    const body = await (await route.fetch()).json();
    assert.equal(body.ok, true, JSON.stringify(body));
    for (const k of ['positions', 'fills', 'tasks', 'pending', 'queue']) {
      assert.ok(Array.isArray(body[k]), `${k} 必须是数组，面板按数组渲染`);
    }
    assert.equal(body.positions.length, 1);
    assert.equal(body.fills.length, 1);
    assert.equal(body.tasks.length, 1);
    assert.equal(body.pending.length, 1, '认领不 commit，决策要挂在 pending（面板待批队列的数据源）');
    assert.equal(body.pending[0].type, 'advance', '★ 判别字段归一：读侧只按 type 分一支');
    assert.equal(body.pending[0].claim, true, 'claim 与 advance 靠 claim:true 区分');
    assert.equal(body.pending[0].taskId, c.task.id);
    assert.equal(body.pending[0].status, 'pending');
    // M4（AC-13）：queue 键——identity 面板按被问人聚合「待答决策数」就读它
    assert.equal(body.queue.length, 1);
    assert.equal(body.queue[0].askedFill, fill);
  } finally { await p.dispose(); }
});

test('permission_check：只读 dry-run，claim/迁移按 grants 判，拒绝不留痕', async () => {
  const p = plugin();
  try {
    const fill = await seedPosition(p, '小陈', 'dev');
    // seedPosition 默认 grants: { mayClaim: ['task'], mayTransition: ['待办→开发中'] }

    // claim：mayClaim 覆盖 task 线 ⇒ 放行
    const cl = await p.call('roleflow_permission_check', { fill, kind: 'task', from: '待办', action: 'claim' });
    assert.equal(cl.ok, true);
    assert.equal(cl.allowed, true, 'mayClaim 覆盖 task，claim 应放行');
    assert.equal(cl.rule, 'claim_ok');

    // 已授权的迁移边 ⇒ 放行
    const okEdge = await p.call('roleflow_permission_check', { fill, kind: 'task', from: '待办', to: '开发中' });
    assert.equal(okEdge.allowed, true);
    assert.equal(okEdge.rule, 'transition_ok');

    // 未授权的迁移边 ⇒ 拒绝（开发中→待测试 不在 mayTransition）
    const noEdge = await p.call('roleflow_permission_check', { fill, kind: 'task', from: '开发中', to: '待测试' });
    assert.equal(noEdge.allowed, false);
    assert.equal(noEdge.rule, 'transition_not_granted');

    // 任意态→需人工 免授权（PLAN :208）
    const esc = await p.call('roleflow_permission_check', { fill, kind: 'task', from: '开发中', to: '需人工' });
    assert.equal(esc.allowed, true);
    assert.equal(esc.rule, 'escalate_ok');

    // 裸人名无 fill ⇒ allowed:false（是一种「不允许」，不是 ok:false）
    const noFill = await p.call('roleflow_permission_check', { human: '没岗位的人', kind: 'task', from: '待办' });
    assert.equal(noFill.ok, true, '解析不出人也是判定结果，不是调用失败');
    assert.equal(noFill.allowed, false);
    assert.equal(noFill.rule, 'no_fill');

    // ★ 纯查询：permission_check 不产 pending、不写违规行（与 soa_check 拒绝留痕相对）
    const b = await p.call('roleflow_task_board', {});
    assert.equal(b.pending.length, 0, 'permission_check 不该产 pending');
    const v = await p.call('roleflow_soa_violations', {});
    assert.equal(v.violations.length, 0, 'permission_check 拒绝不该留违规行');
  } finally { await p.dispose(); }
});
