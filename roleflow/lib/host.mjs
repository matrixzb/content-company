/**
 * host.mjs —— 两段式落库的编排层（store.mjs 文件头注释指到这里）。
 *
 * 分工：taskflow.mjs 是纯函数（不碰 kv），store.mjs 只管读写行，
 * 这里负责「谁在调用 → 有没有权 → 第一段存哪 → 第二段怎么核对」。
 *
 * ★ 落库顺序（D25 第 3 条）：先 putDecision(pending) 再 putTask。
 *   反过来写，第二段崩了就是一条改了状态但查不到依据的任务。
 *
 * M4 决策队列：decision 行携带 askedFill（该问谁）与 subagent_ref（打回续问目标会话）；
 * 第二段 commit/accept 先过身份闸（deps.resolveIdentity 注入，缺省 fail-closed，
 * 不一致 → not_asked + 审计行）；reject/revise/close 给出打回/再提交/关闭出口；
 * board() 增按人 queue（含孤儿组显式可见，防僵尸队列）。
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
  askedOf,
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
 * ③ M4（AC-1）：落库时补 `askedFill`＝byFill（claim/advance 的默认被问人）；
 *    `subagent_ref`（打回续问目标）可选携带，缺省不写键（别给旧形状强加 null）。
 */
async function persistProposal(store, proposal, task, { subagent_ref = null } = {}) {
  await putDecision(store, {
    ...proposal,
    type: proposal.kind || 'advance',
    status: 'pending',
    taskId: task.id,
    askedFill: proposal.byFill || null,
    decidedBy: null,
    decidedAt: null,
    ...(subagent_ref ? { subagent_ref } : {}),
  });
}

/**
 * 第一段：认领（`待办→开发中` 这类待认领态）。
 * 成功只 putDecision，**不动任务行** —— 状态由 commit 改。
 */
export async function claimTask(store, { taskId, fill = null, human = null, position = null, reason = '', at = null, subagent_ref = null } = {}) {
  const actor = await resolveActor(store, { fill, human, position });
  if (actor.fill === undefined) return actor;
  const task = await getTask(store, taskId);
  if (!task) return err('task_not_found', `没有任务 ${taskId}`);

  const r = prepareClaim(task, { fill: actor.fill, position: actor.position, reason, at });
  if (!r.pending) return err(r.error.rule, r.error.why);
  await persistProposal(store, r.proposal, task, { subagent_ref });
  return { ok: true, pending: true, decisionId: r.proposal.id, from: r.proposal.from, to: r.proposal.to };
}

/**
 * 第一段：推进状态。SOA 在这段就查一次（早点拒，省一次 commit），
 * 但**不等于这段过了第二段就一定过** —— commit 会再核对一次 fill/position/grants。
 */
export async function advanceTask(store, { taskId, to, fill = null, human = null, position = null, reason = '', at = null, subagent_ref = null } = {}) {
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
  await persistProposal(store, r.proposal, task, { subagent_ref });
  return { ok: true, pending: true, decisionId: r.proposal.id, from: r.proposal.from, to: r.proposal.to };
}

/** 第一段：移交。只产 Decision，改持有人由接收方 acceptTransfer 认。 */
export async function transferTask(store, {
  taskId, toFill, fromFill = null, human = null, position = null, reason = '', at = null, subagent_ref = null,
} = {}) {
  const actor = await resolveActor(store, { fill: fromFill, human, position });
  if (actor.fill === undefined) return actor;
  const task = await getTask(store, taskId);
  if (!task) return err('task_not_found', `没有任务 ${taskId}`);
  const target = await getFill(store, toFill);
  if (!target) return err('no_target', `接收方 fill ${toFill} 不存在，先 grantPosition`);

  const r = prepareTransfer(task, { fromFill: actor.fill, toFill: target, toPosition: null, reason, at });
  if (!r.pending) return err(r.error.rule, r.error.why);
  // ★ M4（AC-1）：移交的被问人＝接收方；subagent_ref 可选携带（打回续问目标会话）。
  await putDecision(store, {
    ...r.decision,
    askedFill: target.id,
    decidedBy: null, decidedAt: null,
    ...(subagent_ref ? { subagent_ref } : {}),
  });
  return { ok: true, pending: true, decisionId: r.decision.id, question: r.decision.question };
}

/**
 * 接收方认下移交 —— 只有 decision.toFill 本人能认（taskflow:255）。
 * M4：认领先过身份闸（AC-4/5）——会话解析出的人必须是 askedFill（⇒ toFill）绑定的那个人。
 */
export async function acceptTransfer(store, {
  decisionId, fill = null, human = null, position = null, at = null,
  sessionKey = null, type = null, externalId = null,
} = {}, deps = {}) {
  const decision = await getDecision(store, decisionId);
  if (!decision) return err('decision_not_found', `没有决策 ${decisionId}`);
  if (decision.status !== 'pending') return err('decision_not_pending', `决策 ${decisionId} 已是 ${decision.status}`);

  const gate = await identityGate(store, decision, { at, sessionKey, type, externalId }, deps);
  if (!gate.ok) return gate;

  const actor = await resolveActor(store, { fill, human, position });
  if (actor.fill === undefined) return actor;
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
 * ★ M4（AC-4/5/6）：重放之前先过身份闸（identityGate，fail-closed）；
 *   第三参 deps={resolveIdentity} 由 index.js 注入真实实现，测试注入 stub。
 */
export async function commitDecision(store, {
  decisionId, fill = null, human = null, position = null, at = null,
  sessionKey = null, type = null, externalId = null,
} = {}, deps = {}) {
  const decision = await getDecision(store, decisionId);
  if (!decision) return err('decision_not_found', `没有决策 ${decisionId}`);
  if (decision.status !== 'pending') return err('decision_not_pending', `决策 ${decisionId} 已是 ${decision.status}`);
  if (decision.type === 'transfer') return err('use_accept_transfer', '移交决策走 acceptTransfer，不走 commitDecision');

  // ★ M4 身份闸（AC-4/5）：会话绑定核验插在 stale/authorize 之前，fail-closed。
  const gate = await identityGate(store, decision, { at, sessionKey, type, externalId }, deps);
  if (!gate.ok) return gate;

  // ★ M4（AC-5）：移除 `fill || decision.byFill` 隐式默认——「没传人」不再等于「提出者自己」。
  const actor = await resolveActor(store, { fill, human, position });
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

/**
 * ★ M4 身份闸（AC-4/5/6，TECHNICAL §2.1）：第二段确认前的会话绑定核验。
 * 流程：deps.resolveIdentity 解析会话 → person；解析不到一律拒绝
 * （identity_unavailable / not_bound，fail-closed，anti-goal 1）；
 * 解析到则比对 getFill(被问 fill).humanId === person.id，不一致 → not_asked + 审计行。
 * ★ 身份参数（sessionKey/type/externalId）由调用方显式传——不假设 exec 携带会话上下文。
 * ★ 拒绝时决策保持 pending（与 not_proposer 同构：错的人是「这次不行」，不是「案子作废」；
 *   被问人之后仍可处理，出口另有 reject/close）。
 * @param {object} deps `{ resolveIdentity(args) → {ok:true,person}|{ok:false,rule,...} }`；缺省 fail-closed
 * @param {{expectedFill?:string|null, label?:string}} opts revise 的闸是提案人（byFill），其余是被问人（askedOf）
 */
async function identityGate(store, decision, args, deps, { expectedFill = null, label = '被问人' } = {}) {
  const at = (args && args.at) || iso();
  const resolveIdentity = deps && typeof deps.resolveIdentity === 'function' ? deps.resolveIdentity : null;
  if (!resolveIdentity) {
    const why = 'deps.resolveIdentity 未注入：身份闸 fail-closed，一律拒绝（AC-5）';
    await auditIdentityReject(store, decision, 'identity_unavailable', why, null, at);
    return err('identity_unavailable', why);
  }
  let res;
  try {
    res = await resolveIdentity({
      sessionKey: (args && args.sessionKey) || null,
      type: (args && args.type) || null,
      externalId: (args && args.externalId) || null,
    });
  } catch (e) {
    res = { ok: false, rule: 'identity_unavailable', error: `resolveIdentity 抛错：${e && e.message ? e.message : e}` };
  }
  if (!res || res.ok !== true || !res.person || !res.person.id) {
    const rule = res && res.rule === 'not_bound' ? 'not_bound' : 'identity_unavailable';
    const why = (res && (res.error || res.why)) || '会话身份解析不到';
    await auditIdentityReject(store, decision, rule, why, null, at);
    return err(rule, `身份核验未通过：${why}`);
  }
  const personId = res.person.id;
  const asked = expectedFill || askedOf(decision);
  if (!asked) {
    const why = `决策没有 askedFill 且无回退来源，无法核验${label}（孤儿记录，拒绝是 fail-closed 的唯一安全方向）`;
    await auditIdentityReject(store, decision, 'not_asked', why, personId, at);
    return err('not_asked', why);
  }
  const askedRow = await getFill(store, asked);
  if (!askedRow) {
    const why = `被问 fill ${asked} 不存在，无法核验${label}`;
    await auditIdentityReject(store, decision, 'not_asked', why, personId, at);
    return err('not_asked', why);
  }
  if (askedRow.humanId !== personId) {
    const why = `实际身份 ${personId} 不是本决策的${label}（askedFill=${asked}，humanId=${askedRow.humanId}）`;
    await auditIdentityReject(store, decision, 'not_asked', why, personId, at);
    return err('not_asked', why);
  }
  return { ok: true, person: res.person, askedFill: asked };
}

/** 身份闸拒绝的审计行（AC-4「落审计（含实际身份与 askedFill）」）：rule ∈ not_asked/not_bound/identity_unavailable。 */
async function auditIdentityReject(store, decision, rule, why, personId, at) {
  await putViolation(store, {
    humanId: personId || null,
    rule,
    taskId: decision.taskId || null,
    detail: `${why}｜实际身份=${personId || '(未解析出)'}｜askedFill=${askedOf(decision) || '(无)'}`,
    at,
  });
}

/**
 * M4 打回（AC-10）：被问人本人带反馈打回。
 * ★ 打回不改状态（仍 pending），只累加 reworks/reworkRound 并把 awaiting 拨到 'proposer'；
 *   续问（向 subagent_ref 原会话 send_message、不新建子代理）由 index.js handler 层
 *   凭返回的 subagentRef 组装投递，本函数只管落账。
 */
export async function rejectDecision(store, {
  decisionId, feedback = null, at = null,
  sessionKey = null, type = null, externalId = null,
} = {}, deps = {}) {
  if (feedback == null || !String(feedback).trim()) return err('feedback_required', '打回必须带反馈（要改什么）');
  const decision = await getDecision(store, decisionId);
  if (!decision) return err('decision_not_found', `没有决策 ${decisionId}`);
  if (decision.status !== 'pending') return err('decision_not_pending', `决策 ${decisionId} 已是 ${decision.status}，不能打回`);

  const gate = await identityGate(store, decision, { at, sessionKey, type, externalId }, deps);
  if (!gate.ok) return gate;

  const stamp = at || iso();
  const round = (decision.reworkRound || 0) + 1;
  const reworks = [...(Array.isArray(decision.reworks) ? decision.reworks : []), {
    round, feedback: String(feedback).trim(), at: stamp, byFill: gate.askedFill,
  }];
  const updated = { ...decision, reworks, reworkRound: round, awaiting: 'proposer' };
  await putDecision(store, updated);
  return { ok: true, decision: updated, round, subagentRef: decision.subagent_ref || null };
}

/**
 * M4 再提交（AC-10）：打回后原提案人（byFill）原地更新同一条 pending 决策。
 * ★ 同记录、轮次账留在 reworks——续问轮次可追溯；awaiting 拨回 'asked'（再提交后轮到被问人）。
 * ★ 闸与 reject/close 不同口：比对的是提案人（byFill 的 humanId），不是被问人。
 */
export async function reviseDecision(store, {
  decisionId, to = null, reason = null, at = null,
  sessionKey = null, type = null, externalId = null,
} = {}, deps = {}) {
  if (to == null && (reason == null || String(reason).trim() === '')) {
    return err('nothing_to_revise', 'to / reason 至少给一个');
  }
  const decision = await getDecision(store, decisionId);
  if (!decision) return err('decision_not_found', `没有决策 ${decisionId}`);
  if (decision.status !== 'pending') return err('decision_not_pending', `决策 ${decisionId} 已是 ${decision.status}，不能再提交`);

  const gate = await identityGate(store, decision, { at, sessionKey, type, externalId }, deps, {
    expectedFill: decision.byFill || null, label: '提案人',
  });
  if (!gate.ok) return gate;

  const updated = {
    ...decision,
    ...(to != null ? { to } : {}),
    ...(reason != null ? { reason } : {}),
    awaiting: 'asked',
  };
  await putDecision(store, updated);
  return { ok: true, decision: updated };
}

/**
 * M4 关闭出口（TECHNICAL §2.3）：被问人本人关掉死案决策。
 * ★ closed 是终态：立即出 pending 队列（AC-3）；reason 入账、关的人落账，不留死无对证的关闭。
 */
export async function closeDecision(store, {
  decisionId, reason = '', at = null,
  sessionKey = null, type = null, externalId = null,
} = {}, deps = {}) {
  const decision = await getDecision(store, decisionId);
  if (!decision) return err('decision_not_found', `没有决策 ${decisionId}`);
  if (decision.status !== 'pending') return err('decision_not_pending', `只能关闭 pending 决策，${decisionId} 已是 ${decision.status}`);

  const gate = await identityGate(store, decision, { at, sessionKey, type, externalId }, deps);
  if (!gate.ok) return gate;

  const stamp = at || iso();
  const updated = {
    ...decision,
    status: 'closed',
    closedAt: stamp,
    closeReason: reason ? String(reason) : null,
    decidedBy: gate.askedFill,
    decidedAt: stamp,
  };
  await putDecision(store, updated);
  return { ok: true, decision: updated };
}

/**
 * 面板/巡检读这块用：待办决策 + 任务看板一次给全。
 * M4（AC-2/3）：增 `queue` 键——pending 决策按被问人归组的明细
 * （decisionId/type/taskId/question/askedFill/askedHuman/waitingSec/reworkRound/awaiting）；
 * `askedFill` 入参按人过滤；空队列回 [] 不报错；applied/rejected/stale/closed 自然出流。
 * ★ 孤儿防护：askedOf() 解析不到的记录以 askedFill:null 进队显式可见，不静默丢失。
 */
export async function board(store, { status = null, kind = null, space = null, askedFill = null } = {}) {
  const tasks = await listTasks(store, { kind, status, space });
  const pending = await listDecisions(store, { status: 'pending' });
  const now = Date.now();
  const queue = [];
  for (const d of pending) {
    const af = askedOf(d);
    if (askedFill && af !== askedFill) continue;
    let askedHuman = null;
    if (af) {
      const f = await getFill(store, af);
      askedHuman = f ? f.humanId : null;
    }
    const created = d.createdAt ? Date.parse(d.createdAt) : NaN;
    queue.push({
      decisionId: d.id,
      type: d.type || 'advance',
      taskId: d.taskId,
      question: d.question || null,
      askedFill: af,
      askedHuman,
      waitingSec: Number.isNaN(created) ? null : Math.max(0, Math.round((now - created) / 1000)),
      reworkRound: d.reworkRound || 0,
      awaiting: d.awaiting || 'asked',
    });
  }
  return { ok: true, tasks, pending, queue };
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
