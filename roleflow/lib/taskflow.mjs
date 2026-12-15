/**
 * roleflow — 任务卡状态机 + 岗位层授权（M3 第一块，纯函数、不碰 kv）
 *
 * 口径来源（写码前核对，勿凭记忆）：
 *   · docs/PLAN-ROLEFLOW-PLUGIN.md:193 权限挂**岗位**、能力挂**专家**；状态机只认
 *     `PositionFill`，换人不影响可追溯 ⇒ 本文件的授权一律从 fill→position→grants 推。
 *   · :197 SOA 在状态机上硬校验，违规写自有表行（不是事件）⇒ `待验收→已验收` 这里拦。
 *   · :208 任意状态 → `需人工` 进决策队列（这条不需要权限：谁都能升级求助）。
 *   · :220 遇主观取舍建 Decision 不猜。
 *   · :235 / :245 方案 A：写操作先产 pending proposal，真落库只走带 decisionId 的 commit。
 *   · decisions/D23.md：违规写**表行**；`human` 不校验存在性（只原样登记）。
 *
 * ★ 未做的（别当成已做）：kv 表、工具注册、面板路由都在下一块；本文件不读写存储。
 */

/** 任务卡状态机（三条线各一套；状态名与 teamflow 的中文态对齐，但存储各自独立）。 */
export const MACHINES = {
  task: {
    initial: '待办',
    states: ['待办', '开发中', '待测试', '测试中', '待验收', '已验收', '打回', '需人工'],
    transitions: {
      待办: ['开发中', '需人工'],
      开发中: ['待测试', '打回', '需人工'],
      待测试: ['测试中', '打回', '需人工'],
      测试中: ['待验收', '打回', '需人工'],
      待验收: ['已验收', '打回', '需人工'],
      打回: ['开发中', '需人工'],
      已验收: [],
      需人工: [],
    },
    claim: { 待办: '开发中' },
  },
  bug: {
    initial: '待认领',
    states: ['待认领', '处理中', '已修复待验', '已关闭', '重新打开', '需人工'],
    transitions: {
      待认领: ['处理中', '需人工'],
      处理中: ['已修复待验', '重新打开', '需人工'],
      已修复待验: ['已关闭', '重新打开', '需人工'],
      重新打开: ['处理中', '需人工'],
      已关闭: [],
      需人工: [],
    },
    claim: { 待认领: '处理中' },
  },
  req: {
    initial: '待办',
    states: ['待办', '进行中', '待验收', '已验收', '已关闭', '需人工'],
    transitions: {
      待办: ['进行中', '需人工'],
      进行中: ['待验收', '需人工'],
      待验收: ['已验收', '需人工'],
      已验收: ['已关闭'],
      已关闭: [],
      需人工: [],
    },
    claim: { 待办: '进行中' },
  },
};

export const KINDS = Object.keys(MACHINES);

/** 迁移的写法：`from→to`，或 `*`（该岗位在本线上任意迁移都放行）。 */
export function edgeName(from, to) {
  return `${from}→${to}`;
}

function grantList(position, key) {
  const grants = (position && position.grants) || {};
  const value = grants[key];
  return Array.isArray(value) ? value : [];
}

function grantsCover(list, from, to) {
  return list.some((g) => g === '*' || g === edgeName(from, to));
}

/**
 * ★ mayClaim 的**规范词汇是任务线 kind**（PLAN `:168`：`mayClaim: [taskType]`）——
 *   claim 的目标态是状态机自己定的（`machine.claim[from]`），调用方没有「选哪条边」的
 *   余地，所以按 kind 授权才是这句话的意思；`DEFAULT_ROLES` 的种子也是这么种的。
 *   同时兼容边名（存量岗位行按 `待办→开发中` 种过，改词汇会把它们判成无权）。
 */
function claimCovers(list, kind, from, to) {
  return list.some((g) => g === '*' || g === kind || g === edgeName(from, to));
}

/**
 * 这次调用能不能做这个动作。action: 'claim' | 'transition'
 * 返回 { allowed, rule, why } —— rule 是可写进违规行的稳定标识（照 D23 口径）。
 * ★ 状态机不认裸人名：没有 PositionFill 直接拒（:193）。
 */
export function authorize(fill, position, { kind, from, to, action = 'transition' }) {
  if (!fill || !fill.id) return { allowed: false, rule: 'no_fill', why: '调用方没有 PositionFill，状态机不认裸人名' };
  if (!position || !position.id) return { allowed: false, rule: 'fill_without_position', why: `fill ${fill.id} 没挂到岗位` };
  const machine = MACHINES[kind];
  if (!machine) return { allowed: false, rule: 'unknown_kind', why: `未知任务线 ${kind}（只认 ${KINDS.join('/')}）` };
  if (fill.positionId && fill.positionId !== position.id) {
    return { allowed: false, rule: 'fill_position_mismatch', why: `fill ${fill.id} 属于 ${fill.positionId}，不是 ${position.id}` };
  }

  if (action === 'claim') {
    const target = machine.claim && machine.claim[from];
    if (!target) return { allowed: false, rule: 'nothing_to_claim', why: `${kind} 的 ${from} 不是待认领态` };
    if (!claimCovers(grantList(position, 'mayClaim'), kind, from, target)) {
      return {
        allowed: false,
        rule: 'claim_not_granted',
        why: `岗位 ${position.id} 的 mayClaim=${JSON.stringify(grantList(position, 'mayClaim'))} 不覆盖任务线 ${kind}`
          + `（写 kind \`${kind}\`、边名 \`${edgeName(from, target)}\` 或 \`*\` 都行）`,
      };
    }
    return { allowed: true, rule: 'claim_ok', why: '' };
  }

  const legal = (machine.transitions[from] || []).includes(to);
  if (!legal) return { allowed: false, rule: 'illegal_edge', why: `${kind} 不允许 ${edgeName(from, to)}` };
  // :208 升级到需人工不需要授权 —— 谁都该能升级求助，卡住是更大的错
  if (to === '需人工') return { allowed: true, rule: 'escalate_ok', why: '' };
  if (!grantsCover(grantList(position, 'mayTransition'), from, to)) {
    return { allowed: false, rule: 'transition_not_granted', why: `岗位 ${position.id} 没有 ${edgeName(from, to)} 的迁移权` };
  }
  return { allowed: true, rule: 'transition_ok', why: '' };
}

/**
 * SOA 硬校验（:197）：收口态的执行人不得出现在这条任务的开发/测试侧。
 * 只管 `待验收→已验收` 与 `已修复待验→已关闭`，其余放行。
 */
export function soaGate(task, fill, to) {
  const closing = (task.kind === 'task' && task.status === '待验收' && to === '已验收')
    || (task.kind === 'bug' && task.status === '已修复待验' && to === '已关闭');
  if (!closing) return { allowed: true, rule: '', why: '' };
  const actor = actorOf(fill);
  const devSide = [
    ...(Array.isArray(task.devActors) ? task.devActors : []),
    ...(Array.isArray(task.qaActors) ? task.qaActors : []),
  ];
  if (devSide.includes(actor)) {
    return { allowed: false, rule: 'soa_accept_by_dev', why: `${actor} 在这条任务的开发/测试侧，不能再验收它` };
  }
  if (task.acceptBy && task.acceptBy !== actor) {
    return { allowed: false, rule: 'not_accept_by', why: `这条任务的验收人是 ${task.acceptBy}，不是 ${actor}` };
  }
  return { allowed: true, rule: 'soa_ok', why: '' };
}

export function actorOf(fill) {
  return (fill && (fill.actorRef || fill.humanId || fill.id)) || null;
}

/**
 * 这条决策该问谁（M4 决策队列）：新记录直接读 askedFill；
 * 老记录（无 askedFill）走读取回退——transfer ⇒ toFill，其余 ⇒ byFill。
 * 纯函数：不迁移数据、不 bump kv version（AC-1）。回退保证任何历史 pending
 * 都能归组进队列（防僵尸队列第一道闸）；极端情况返回 null，
 * 由调用方（board queue）归入 askedFill:null 孤儿组显式可见。
 * @param {object|null|undefined} decision 决策行（或 pending proposal）
 * @returns {string|null} 被问的 PositionFill id，解析不到为 null
 */
export function askedOf(decision) {
  if (decision?.askedFill) return decision.askedFill;
  return decision?.type === 'transfer' ? (decision.toFill ?? null) : (decision?.byFill ?? null);
}

/**
 * 两段式写的第一段（:235 / :245）：产 pending proposal，**不落库**。
 * 第二段 commitAdvance 带上它才改状态。
 */
export function prepareAdvance(task, { to, fill, position, reason = '', at = null }) {
  const auth = authorize(fill, position, { kind: task.kind, from: task.status, to, action: 'transition' });
  if (!auth.allowed) return { pending: false, error: auth };
  const gate = soaGate(task, fill, to);
  if (!gate.allowed) return { pending: false, error: gate };
  return {
    pending: true,
    proposal: {
      id: `pending-${task.id}-${at || new Date().toISOString()}`,
      kind: 'advance',
      taskId: task.id,
      from: task.status,
      to,
      byFill: fill.id,
      byPosition: position.id,
      reason,
      createdAt: at || new Date().toISOString(),
    },
  };
}

/** 第二段：核对 proposal 与任务当前状态没变，返回**新对象**（不原地改）。 */
export function commitAdvance(task, proposal, { decisionId = null, at = null } = {}) {
  if (!proposal || proposal.kind !== 'advance') {
    return { applied: false, error: { rule: 'bad_proposal', why: 'proposal 缺失或类型不对' } };
  }
  if (proposal.taskId !== task.id) {
    return { applied: false, error: { rule: 'proposal_task_mismatch', why: 'proposal 不是这条任务的' } };
  }
  if (proposal.from !== task.status) {
    return { applied: false, error: { rule: 'stale_proposal', why: `任务已是 ${task.status}，proposal 还写着 ${proposal.from}` } };
  }
  const stamp = at || new Date().toISOString();
  return {
    applied: true,
    task: {
      ...task,
      status: proposal.to,
      updatedAt: stamp,
      lastChange: {
        byFill: proposal.byFill, byPosition: proposal.byPosition,
        from: proposal.from, to: proposal.to, decisionId, reason: proposal.reason || '',
      },
    },
  };
}

/** 认领 = claim 授权 + 该线的 claim 迁移（同样两段式）。 */
export function prepareClaim(task, { fill, position, reason = '', at = null }) {
  const auth = authorize(fill, position, { kind: task.kind, from: task.status, action: 'claim' });
  if (!auth.allowed) return { pending: false, error: auth };
  const to = MACHINES[task.kind].claim[task.status];
  const stamp = at || new Date().toISOString();
  return {
    pending: true,
    proposal: {
      id: `pending-claim-${task.id}-${stamp}`,
      kind: 'advance',
      taskId: task.id,
      from: task.status,
      to,
      byFill: fill.id,
      byPosition: position.id,
      claim: true,
      claimBy: actorOf(fill),
      reason,
      createdAt: stamp,
    },
  };
}

/** commit 认领时顺带把持有人写进任务（两段式的第二段也要落 assignee，否则认领只改状态）。 */
export function commitClaim(task, proposal, { at = null } = {}) {
  const r = commitAdvance(task, proposal, { at });
  if (!r.applied) return r;
  return { applied: true, task: { ...r.task, assigneeFill: proposal.byFill, assigneePosition: proposal.byPosition, claimBy: proposal.claimBy || null } };
}

/**
 * 移交（transfer）：**不直接改 assignee**，产一条 Decision 让接收方自己认（:220）。
 * 回执是 decision 而不是通用 approval —— 判据要的就是这个差别。
 */
export function prepareTransfer(task, { fromFill, toFill, toPosition = null, reason = '', at = null }) {
  if (!task.assigneeFill) return { pending: false, error: { rule: 'unassigned', why: '任务当前无人认领，用 claim 而不是 transfer' } };
  if (!fromFill || fromFill.id !== task.assigneeFill) {
    return { pending: false, error: { rule: 'not_assignee', why: '只有当前持有人能发起移交' } };
  }
  if (!toFill || !toFill.id) return { pending: false, error: { rule: 'no_target', why: '缺少接收方的 PositionFill' } };
  if (toPosition && toFill.positionId && toPosition.id !== toFill.positionId) {
    return { pending: false, error: { rule: 'fill_position_mismatch', why: `fill ${toFill.id} 不属于岗位 ${toPosition.id}` } };
  }
  const stamp = at || new Date().toISOString();
  return {
    pending: true,
    decision: {
      id: `dec-${task.id}-${stamp}`,
      kind: 'decision',
      type: 'transfer',
      taskId: task.id,
      fromFill: fromFill.id,
      toFill: toFill.id,
      toPosition: toPosition ? toPosition.id : (toFill.positionId || null),
      question: `把「${task.title || task.id}」从 ${fromFill.id} 移交给 ${toFill.id}？`,
      reason,
      status: 'pending',
      createdAt: stamp,
    },
  };
}

/** 决策被接收方认下才换持有人。 */
export function applyTransfer(task, decision, { acceptedBy, at = null }) {
  if (!decision || decision.type !== 'transfer') return { applied: false, error: { rule: 'bad_decision', why: '不是移交决策' } };
  if (decision.taskId !== task.id) return { applied: false, error: { rule: 'decision_task_mismatch', why: '决策不是这条任务的' } };
  if (acceptedBy !== decision.toFill) {
    return { applied: false, error: { rule: 'only_target_accepts', why: `只有接收方 ${decision.toFill} 能确认接手，不是 ${acceptedBy}` } };
  }
  const stamp = at || new Date().toISOString();
  return {
    applied: true,
    task: {
      ...task,
      assigneeFill: decision.toFill,
      assigneePosition: decision.toPosition || null,
      updatedAt: stamp,
      transfer: { decisionId: decision.id, from: decision.fromFill, to: decision.toFill, acceptedBy, at: stamp },
    },
  };
}

/** 建一张任务卡（初始态来自状态机，不靠调用方传 status）。 */
export function newTask({ id, kind = 'task', title = '', devActors = [], qaActors = [], acceptBy = null, at = null }) {
  const machine = MACHINES[kind];
  if (!machine) throw new Error(`未知任务线 ${kind}（只认 ${KINDS.join('/')}）`);
  const stamp = at || new Date().toISOString();
  return {
    id,
    kind,
    title,
    status: machine.initial,
    assigneeFill: null,
    assigneePosition: null,
    devActors,
    qaActors,
    acceptBy,
    createdAt: stamp,
    updatedAt: stamp,
  };
}
