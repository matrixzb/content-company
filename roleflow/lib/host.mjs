/**
 * host.mjs —— 两段式落库的编排层（store.mjs 文件头注释指到这里）。
 *
 * 分工：taskflow.mjs 是纯函数（不碰 kv），store.mjs 只管读写行，
 * 这里负责「谁在调用 → 有没有权 → 第一段存哪 → 第二段怎么核对」。
 *
 * ★ 落库顺序（D25 第 3 条）：先 putDecision(pending) 再 putTask。
 *   反过来写，第二段崩了就是一条改了状态但查不到依据的任务。
 */
import {
  getTask, putTask, listTasks,
  getDecision, putDecision, listDecisions,
  getFill, listFills, listPositions,
  getPosition, putPosition,
  putFill, putViolation,
} from './store.mjs';
import {
  KINDS, MACHINES, edgeName,
  authorize, soaGate, actorOf,
  prepareAdvance, commitAdvance,
  prepareClaim, commitClaim,
  prepareTransfer, applyTransfer,
  newTask,
} from './taskflow.mjs';

const iso = () => new Date().toISOString();

function err(rule, why) {
  return { ok: false, rule, why };
}

/**
 * 把「谁在调用」解析成唯一 PositionFill。
 * ★ 只认 fill：M2 的 roleHolding（兼任）不授权任务线（PLAN:193 权限挂岗位）。
 * ★ 多条命中不挑第一条 —— 挑了就是把一次越权记到别人头上。
 */
export async function resolveActor(store, { fill = null, human = null, position = null } = {}) {
  if (fill) {
    const f = await getFill(store, fill);
    if (!f) return err('fill_not_found', `没有 PositionFill ${fill}`);
    const p = await getPosition(store, f.positionId || position);
    if (!p) return err('fill_without_position', `fill ${fill} 挂的岗位 ${f.positionId || '(无)'} 不存在`);
    return { fill: f, position: p };
  }
  if (!human) return err('no_fill', '要填 fill（PositionFill id）或 human（会去查他名下的 fill）');
  const hits = await listFills(store, { human, positionId: position });
  if (hits.length === 0) return err('no_fill', `${human} 名下没有任何 PositionFill（状态机不认裸人名）`);
  if (hits.length > 1) {
    return err('actor_ambiguous',
      `${human} 名下有 ${hits.length} 条 fill（${hits.map((h) => h.id).join(', ')}），必须显式指定 fill`);
  }
  const f = hits[0];
  const p = await getPosition(store, f.positionId);
  if (!p) return err('fill_without_position', `fill ${f.id} 挂的岗位 ${f.positionId || '(无)'} 不存在`);
  return { fill: f, position: p };
}

/** 建岗位 + 往岗位上挂人。grants 是**对象**，元素是边名（`待办→开发中`）或 `*`。 */
export async function grantPosition(store, {
  roleId, scope = '*', grants = {}, title = '', source = 'manual',
  human = null, fillId = null, at = null,
} = {}) {
  if (!roleId) return err('no_role', 'grantPosition 要 roleId');
  const stamp = at || iso();
  const position = {
    id: `${roleId}.${scope}`,
    roleId, scope, title, source,
    grants: {
      mayClaim: Array.isArray(grants.mayClaim) ? grants.mayClaim : [],
      mayTransition: Array.isArray(grants.mayTransition) ? grants.mayTransition : [],
    },
    createdAt: stamp,
  };
  await putPosition(store, position);
  let created = null;
  if (human) {
    created = {
      id: fillId || `fill-${human}-${position.id}`,
      positionId: position.id, humanId: human, roleId, scope,
      actorRef: human, createdAt: stamp,
    };
    await putFill(store, created);
  }
  return { ok: true, position, fill: created };
}

/**
 * 退位：fill 标 `removed`（kv 侧没有 removeRecord，标记行 = 读得到的历史），
 * **岗位行留着不动** —— 岗位是授权容器，人退了还要留审计与复用。
 * 要连授权一起收（改 grants）目前没有工具口，只能 `putPosition` 直改。
 */
export async function revokePosition(store, { fill = null, human = null, position = null, reason = '', at = null } = {}) {
  const actor = await resolveActor(store, { fill, human, position });
  if (actor.fill === undefined) return actor;
  await putFill(store, { ...actor.fill, removed: true, revokedAt: at || iso(), revokeReason: reason });
  return { ok: true, fillId: actor.fill.id, positionId: actor.position.id };
}

/** 岗位层读面（面板与工具共用一个口径）：岗位 + 在位 fill。 */
export async function positionBoard(store, { human = null } = {}) {
  const positions = await listPositions(store);
  const fills = await listFills(store, { human });
  return { ok: true, positions, fills };
}

/**
 * 任务 id 自造（照 roleflow-identity 的 person id 口径：ascii 标题转 slug，
 * 中文走时间戳36，重名追加 -2/-3）。★ 必须自造：`newTask` 的 id 是必填的，
 * 不给就是 `id: undefined`，putTask 写进脏 key，而 `listTasks` 的 live() 会滤掉
 * 无 id 的行 —— 表现是「建了任务但看板读不到」，比报错更难查。
 */
async function mintTaskId(store, { kind, title }) {
  const prefix = kind;
  const clean = String(title || '').trim();
  const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const base = slug && /^[\x20-\x7e]+$/.test(clean) ? `${prefix}-${slug}` : `${prefix}-${Date.now().toString(36)}`;
  const taken = new Set((await listTasks(store)).map((t) => t.id));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export async function createTask(store, { kind = 'task', title = '', space = null, reason = '', at = null } = {}) {
  if (!KINDS.includes(kind)) return err('unknown_kind', `未知任务线 ${kind}（只认 ${KINDS.join('/')}）`);
  const id = await mintTaskId(store, { kind, title });
  const task = newTask({ id, kind, title, at });
  await putTask(store, { ...task, space, reason });
  return { ok: true, task: { ...task, space, reason } };
}

/**
 * 两个第一段（claim / advance）的落库形状收在这一处，两个调用点不能各写各的：
 * ① `prepareClaim` / `prepareAdvance` 的 proposal **不带 status** —— 不补 pending，
 *    `commitDecision` 读回来就是 `status: undefined`，直接被 `decision_not_pending` 挡掉。
 * ② transfer 的决策带 `type:'transfer'`（`taskflow.mjs:253`），advance/claim 的 proposal
 *    只有 `kind`（`taskflow.mjs:165`/:213）。落库时补一个 `type`，读侧
 *    （`index.js:100` 的 commit 分派、面板的待批队列）只按 `type` 分一支；
 *    claim 与 advance 的区分留给 `claim:true`。
 */
async function persistProposal(store, proposal, task) {
  await putDecision(store, {
    ...proposal,
    type: proposal.kind || 'advance',
    status: 'pending',
    taskId: task.id,
    decidedBy: null,
    decidedAt: null,
  });
}

/**
 * 第一段：认领（`待办→开发中` 这类待认领态）。
 * 成功只 putDecision，**不动任务行** —— 状态由 commit 改。
 */
export async function claimTask(store, { taskId, fill = null, human = null, position = null, reason = '', at = null } = {}) {
  const actor = await resolveActor(store, { fill, human, position });
  if (actor.fill === undefined) return actor;
  const task = await getTask(store, taskId);
  if (!task) return err('task_not_found', `没有任务 ${taskId}`);

  const r = prepareClaim(task, { fill: actor.fill, position: actor.position, reason, at });
  if (!r.pending) return err(r.error.rule, r.error.why);
  await persistProposal(store, r.proposal, task);
  return { ok: true, pending: true, decisionId: r.proposal.id, from: r.proposal.from, to: r.proposal.to };
}

/**
 * 第一段：推进状态。SOA 在这段就查一次（早点拒，省一次 commit），
 * 但**不等于这段过了第二段就一定过** —— commit 会再核对一次 fill/position/grants。
 */
export async function advanceTask(store, { taskId, to, fill = null, human = null, position = null, reason = '', at = null } = {}) {
  const actor = await resolveActor(store, { fill, human, position });
  if (actor.fill === undefined) return actor;
  const task = await getTask(store, taskId);
  if (!task) return err('task_not_found', `没有任务 ${taskId}`);
  if (!MACHINES[task.kind]) return err('unknown_kind', `任务 ${task.id} 的 kind=${task.kind} 不在状态机里`);

  const auth = authorize(actor.fill, actor.position, { kind: task.kind, from: task.status, to });
  if (!auth.allowed) return err(auth.rule, auth.why);

  const soa = soaGate(task, actor.fill, to);
  if (!soa.allowed) {
    await putViolation(store, {
      humanId: actor.fill.humanId || actor.fill.id,
      roleId: actor.position.roleId,
      scope: actor.position.scope,
      rule: soa.rule,
      taskId: task.id,
      edge: edgeName(task.status, to),
      note: soa.why,
      at: at || iso(),
    });
    return err(soa.rule, soa.why);
  }

  const r = prepareAdvance(task, { fill: actor.fill, position: actor.position, to, reason, at });
  if (!r.pending) return err(r.error.rule, r.error.why);
  await persistProposal(store, r.proposal, task);
  return { ok: true, pending: true, decisionId: r.proposal.id, from: r.proposal.from, to: r.proposal.to };
}

/** 第一段：移交。只产 Decision，改持有人由接收方 acceptTransfer 认。 */
export async function transferTask(store, {
  taskId, toFill, fromFill = null, human = null, position = null, reason = '', at = null,
} = {}) {
  const actor = await resolveActor(store, { fill: fromFill, human, position });
  if (actor.fill === undefined) return actor;
  const task = await getTask(store, taskId);
  if (!task) return err('task_not_found', `没有任务 ${taskId}`);
  const target = await getFill(store, toFill);
  if (!target) return err('no_target', `接收方 fill ${toFill} 不存在，先 grantPosition`);

  const r = prepareTransfer(task, { fromFill: actor.fill, toFill: target, toPosition: null, reason, at });
  if (!r.pending) return err(r.error.rule, r.error.why);
  await putDecision(store, { ...r.decision, decidedBy: null, decidedAt: null });
  return { ok: true, pending: true, decisionId: r.decision.id, question: r.decision.question };
}

/** 接收方认下移交 —— 只有 decision.toFill 本人能认（taskflow:255）。 */
export async function acceptTransfer(store, { decisionId, fill = null, human = null, position = null, at = null } = {}) {
  const actor = await resolveActor(store, { fill, human, position });
  if (actor.fill === undefined) return actor;
  const decision = await getDecision(store, decisionId);
  if (!decision) return err('decision_not_found', `没有决策 ${decisionId}`);
  if (decision.status !== 'pending') return err('decision_not_pending', `决策 ${decisionId} 已是 ${decision.status}`);
  const task = await getTask(store, decision.taskId);
  if (!task) return err('task_not_found', `决策指向的任务 ${decision.taskId} 不存在`);

  // 移交期间任务可能被 claim / 再移交 ⇒ 原持有人不在位了，这条 Decision 就过期了，
  // 硬 apply 会把别人的持有人盖掉（applyTransfer 本身只看 decision.toFill，不看任务现状）。
  if (task.assigneeFill !== decision.fromFill) {
    await putDecision(store, { ...decision, status: 'stale', rejectRule: 'stale_transfer', decidedAt: at || iso() });
    return err('stale_transfer', `任务当前持有人是 ${task.assigneeFill || '（无人）'}，不是这条移交的发起人 ${decision.fromFill}`);
  }

  const r = applyTransfer(task, decision, { acceptedBy: actor.fill.id, at });
  if (!r.applied) return err(r.error.rule, r.error.why);
  await putDecision(store, { ...decision, status: 'applied', decidedBy: actor.fill.id, decidedAt: at || iso() });
  await putTask(store, r.task);
  return { ok: true, task: r.task };
}

/**
 * 第二段：确认第一段产出的 proposal。
 * ★ 这里重新解析 fill + 重新 authorize：第一段到第二段之间可能撤了权、换了人。
 *   taskflow 的 commitAdvance 只核对 from 是否还等于当前状态（`stale_proposal`），
 *   授权它不管 —— 所以授权必须在 host 层重放。
 */
export async function commitDecision(store, { decisionId, fill = null, human = null, position = null, at = null } = {}) {
  const decision = await getDecision(store, decisionId);
  if (!decision) return err('decision_not_found', `没有决策 ${decisionId}`);
  if (decision.status !== 'pending') return err('decision_not_pending', `决策 ${decisionId} 已是 ${decision.status}`);
  if (decision.type === 'transfer') return err('use_accept_transfer', '移交决策走 acceptTransfer，不走 commitDecision');

  const actor = await resolveActor(store, { fill: fill || decision.byFill, human, position });
  if (actor.fill === undefined) {
    await putDecision(store, { ...decision, status: 'rejected', rejectRule: actor.rule, decidedAt: at || iso() });
    return actor;
  }
  if (actor.fill.id !== decision.byFill) {
    return err('not_proposer', `决策由 ${decision.byFill} 提出，不能由 ${actor.fill.id} 确认`);
  }

  const task = await getTask(store, decision.taskId);
  if (!task) return err('task_not_found', `决策指向的任务 ${decision.taskId} 不存在`);

  // ★ 先核对「这条 proposal 针对的状态还在不在」。不先核对，授权会拿**现在的**状态去判，
  //   报错名就成了 `nothing_to_claim` 之类——真实原因是 proposal 过期，不是没权限。
  if (decision.from && decision.from !== task.status) {
    await putDecision(store, { ...decision, status: 'stale', rejectRule: 'stale_proposal', decidedAt: at || iso() });
    return err('stale_proposal', `任务已在 ${task.status}，这条 proposal 针对的是 ${decision.from}`);
  }

  const auth = authorize(actor.fill, actor.position, {
    kind: task.kind, from: task.status, to: decision.to, action: decision.claim ? 'claim' : 'transition',
  });
  if (!auth.allowed) {
    await putDecision(store, { ...decision, status: 'rejected', rejectRule: auth.rule, decidedAt: at || iso() });
    return err(auth.rule, auth.why);
  }
  const soa = soaGate(task, actor.fill, decision.to);
  if (!soa.allowed) {
    await putViolation(store, {
      humanId: actor.fill.humanId || actor.fill.id,
      roleId: actor.position.roleId, scope: actor.position.scope,
      rule: soa.rule, taskId: task.id, edge: edgeName(task.status, decision.to),
      note: soa.why, at: at || iso(),
    });
    await putDecision(store, { ...decision, status: 'rejected', rejectRule: soa.rule, decidedAt: at || iso() });
    return err(soa.rule, soa.why);
  }

  const r = decision.claim
    ? commitClaim(task, decision, { at })
    : commitAdvance(task, decision, { at });
  if (!r.applied) {
    await putDecision(store, { ...decision, status: 'stale', rejectRule: r.error.rule, decidedAt: at || iso() });
    return err(r.error.rule, r.error.why);
  }

  // ★ 顺序与文件头一致：先落「已认」的决策，再改任务。崩在中间 = 有依据没生效，
  //   巡检拿 applied 决策 + task.status 仍等于 proposal.from 就能重放 commitAdvance 补上；
  //   反过来（先改任务）崩了就只剩「状态变了但决策还是 pending」，只能靠信任务上的 lastChange。
  await putDecision(store, { ...decision, status: 'applied', decidedBy: actor.fill.id, decidedAt: at || iso() });
  await putTask(store, r.task);
  return { ok: true, task: r.task, decisionId: decision.id };
}

/** 面板/巡检读这块用：待办决策 + 任务看板一次给全。 */
export async function board(store, { status = null, kind = null, space = null } = {}) {
  const tasks = await listTasks(store, { kind, status, space });
  const pending = await listDecisions(store, { status: 'pending' });
  return { tasks, pending };
}

/**
 * 只读权限校验（dry-run `authorize`）：回答「这个 PositionFill 能不能把 <kind> 线的任务
 * 从 from 认领 / 迁到 to」。PLAN :203 要求每次迁移都带 actor 且校验 grants——本函数就是那条校验的
 * 「先问问能不能」版本，让调用方在真落 pending 之前先看权限够不够。
 *
 * ★ 纯查询、零落库：不产 pending、不写违规行、不改任务。与只读 `roleflow_soa_check` 同为读面，
 *   区别是 soa_check 拒绝会留 soa_violation 行，这个「问了无痕」——真要动作走 claim/advance，那里才落库。
 * ★ 解析不出人（no_fill / actor_ambiguous / fill_not_found / fill_without_position）也算一种
 *   「不允许」（allowed:false），不是调用失败；只有存储未就绪才由 index.js 的 withStore 回 ok:false。
 * ★ 判定一律委托 `authorize()`（taskflow.mjs），这里不另写一套授权逻辑——两处各判迟早判歪。
 */
export async function checkPermission(store, {
  fill = null, human = null, position = null, kind = null, from = null, to = null, action = 'transition',
} = {}) {
  const actor = await resolveActor(store, { fill, human, position });
  if (actor.fill === undefined) {
    return { ok: true, allowed: false, rule: actor.rule, why: actor.why, kind, from, to, action };
  }
  const auth = authorize(actor.fill, actor.position, { kind, from, to, action });
  return {
    ok: true,
    allowed: auth.allowed,
    rule: auth.rule,
    why: auth.why,
    kind, from, to, action,
    position: actor.position.id,
    fill: actor.fill.id,
  };
}
