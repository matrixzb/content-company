/**
 * roleflow — SOA（职责分离）规则引擎：**纯函数，不碰存储、不碰别的插件**。
 *
 * 为什么是纯函数 + 由调用方传 targetActors：
 *   跨包调用别的插件注册的工具**未证实存在**（已装插件 dist 里 grep
 *   `tools.(invoke|call|callTool|run|execute)(` 零命中，见 cards/D20.md），
 *   而「这个任务上有哪些人已动作」这件事只有事件持有方（content-company 的 stage_log）
 *   知道。本包自己再造一份动作事件流就是 PLAN §11 警告的**第二真相源** ⇒ 不造。
 *   调用方把 actor 列表原样传进来，本包只判规则。
 *
 * 判据来源：docs/PLAN-ROLEFLOW-PLUGIN.md `:169`（quota）、`:170`（soa 互斥对）、
 *   `:172`（RoleHolding 字段）、`:196`（一人多角色＝多条 RoleHolding）、
 *   `:197`（SOA 硬校验点，拒绝并写 soa-violation）、`:198`（委托 delegatedBy）、
 *   `:284`（M2 判据：同人既开发又验收 → 被拒并留 soa-violation；同人跨任务多角色 → 允许）。
 */

export const SCOPE_KINDS = ['global', 'space', 'task'];

/** 规则代号：写进 soa_violations 的 rule 字段，也是工具返回里的 rule 字段。 */
export const RULES = {
  unknownRole: 'unknown-role',
  noHolding: 'no-holding',
  holdingConflict: 'soa-holding-conflict',
  selfApproval: 'soa-self-approval',
};

/** 收口类角色：这些角色的判定要防「同人自批」，所以 actor 没标角色时按安全侧拦（见 evaluate）。 */
export const CLOSING_ROLES = new Set(['accept', 'review', 'qa-gate']);

/** target 可以写 `T1`，也可以写 `{id:'T1', space:'sp', kind:'task'}`；统一成对象。 */
export function parseTarget(raw) {
  if (raw && typeof raw === 'object') {
    return {
      kind: SCOPE_KINDS.includes(raw.kind) ? raw.kind : 'task',
      id: String(raw.id ?? '').trim(),
      space: raw.space ? String(raw.space) : null,
    };
  }
  return { kind: 'task', id: String(raw ?? '').trim(), space: null };
}

/** 授权范围覆不覆盖这个 target：global 全覆盖；space 覆盖同 space；task 只覆盖同 id。 */
export function scopeCovers(scope, target) {
  if (!scope) return false;
  if (scope.kind === 'global') return true;
  if (scope.kind === 'task') return !!scope.id && scope.id === target.id;
  if (scope.kind === 'space') {
    if (!scope.id) return false;
    const targetSpace = target.space || (target.kind === 'space' ? target.id : null);
    return !!targetSpace && scope.id === targetSpace;
  }
  return false;
}

/** 到期只判 expiresAt；`revokedAt` 的行在存储层就被滤掉了。 */
export function holdActive(hold, atIso) {
  if (!hold || hold.revokedAt) return false;
  if (!hold.expiresAt) return true;
  const exp = Date.parse(hold.expiresAt);
  if (!Number.isFinite(exp)) return true;
  const at = Number.isFinite(Date.parse(atIso)) ? Date.parse(atIso) : Date.now();
  return exp > at;
}

/** 某人对该 target 的有效持有（直接授予或受托），多条时取最早那条（授权链更近）。 */
export function holdingFor(holds, humanId, roleId, target, atIso) {
  return (holds || [])
    .filter((h) => h && h.humanId === humanId && h.roleId === roleId
      && holdActive(h, atIso) && scopeCovers(h.scope, target))
    .sort((a, b) => String(a.since || '').localeCompare(String(b.since || '')))[0] || null;
}

/** 互斥对摊平成 `roleId -> Set(与之互斥的 roleId)`（互斥是对称的）。 */
export function mutualMap(roles) {
  const map = new Map();
  const add = (a, b) => {
    if (!map.has(a)) map.set(a, new Set());
    map.get(a).add(b);
  };
  for (const role of roles || []) {
    for (const pair of role.soa || []) {
      if (!Array.isArray(pair) || pair.length !== 2) continue;
      const [a, b] = pair.map(String);
      if (!a || !b || a === b) continue;
      add(a, b);
      add(b, a);
    }
  }
  return map;
}

/** 同一 target 上，这人是否同时持有一对互斥角色（PLAN `:197` 的第一半：先拦在同一件事上）。 */
export function conflictingHoldings(holds, humanId, target, roles, atIso) {
  const mutual = mutualMap(roles);
  const held = (holds || [])
    .filter((h) => h && h.humanId === humanId && holdActive(h, atIso) && scopeCovers(h.scope, target))
    .map((h) => h.roleId);
  const out = [];
  for (const a of held) {
    for (const b of mutual.get(a) || []) {
      if (held.includes(b) && a < b) out.push([a, b]);
    }
  }
  return out;
}

/**
 * 该判定能不能做：一个人能不能以 `role` 的身份对 `target` 动作。
 *
 * @param holds    RoleHolding 行数组（本包存储）
 * @param roles    Role 定义数组（本包存储，含 soa 互斥对）
 * @param targetActors 该 target 上已动作的人：`[{ human, role }]`，由调用方给（见文件头）
 * @returns {allowed, rule?, detail?, via?, held?}
 */
export function evaluate({ human, role, target, targetActors = [], holds = [], roles = [], at }) {
  const atIso = at || new Date().toISOString();
  const t = parseTarget(target);
  const roleDef = (roles || []).find((r) => r.id === role);
  if (!roleDef) {
    return { allowed: false, rule: RULES.unknownRole, detail: `角色 ${role} 未定义` };
  }
  if (!t.id) {
    return { allowed: false, rule: RULES.noHolding, detail: 'target 必填（任务/空间 id）' };
  }

  const holding = holdingFor(holds, human, role, t, atIso);
  if (!holding) {
    return {
      allowed: false,
      rule: RULES.noHolding,
      detail: `${human} 对 ${t.kind}:${t.id} 没有 ${role} 的有效持有（未授予 / 范围不覆盖 / 已过期或已撤销）⇒ 先用 roleflow_role_grant 授予，或改用 roleflow_role_delegate 由持有人委托`,
    };
  }

  const clash = conflictingHoldings(holds, human, t, roles, atIso);
  if (clash.length) {
    return {
      allowed: false,
      rule: RULES.holdingConflict,
      detail: `${human} 在同一件事 ${t.kind}:${t.id} 上同时持有互斥角色：${clash.map(([a, b]) => `${a}↔${b}`).join('、')}`,
      held: clash,
    };
  }

  const partners = mutualMap(roles).get(role) || new Set();
  const seen = (targetActors || [])
    .map((a) => (typeof a === 'string' ? { human: a, role: null } : { human: String(a.human ?? a.humanId ?? ''), role: a.role ?? a.roleId ?? null }))
    .filter((a) => a.human);
  let self = seen.find((a) => a.human === human && a.role && partners.has(a.role));
  if (!self && seen.some((a) => a.human === human && !a.role)) {
    // actor 只给了人名没给角色（调用方的常见形状：持有事件那侧只知道自己是谁）。
    // 这时既不能一律放行（自批就漏了），也不能一律拦（同人同角色重复动作会被误伤）。
    // 折中：**收口类角色**（accept/review/qa-gate）未知即拦——PLAN 的自批条款保护的就是收口的独立性；
    // 非收口角色（dev/qa）遇到未知前任 actor 不拦。需要精确判定就让调用方传 {human, role}。
    if (CLOSING_ROLES.has(role)) {
      const inferred = (holds || []).find(
        (h) => h.humanId === human && holdActive(h, atIso) && scopeCovers(h.scope, t),
      );
      self = { human, role: inferred ? inferred.roleId : '(未知)' };
    }
  }
  if (self) {
    return {
      allowed: false,
      rule: RULES.selfApproval,
      detail: `${human} 已以 ${self.role} 在 ${t.kind}:${t.id} 上动作过，不能再以 ${role} 收口（同人自批，PLAN :197）`,
      actorsSeen: seen,
    };
  }

  return {
    allowed: true,
    // `via` 归一成枚举，面板/台账才能按值分组；委托来源单放 `viaFrom`
    via: holding.delegatedBy ? 'delegated' : 'direct',
    viaFrom: holding.delegatedBy || null,
    held: [{ roleId: role, scope: holding.scope, since: holding.since || null, expiresAt: holding.expiresAt || null }],
    actorsSeen: seen,
  };
}

/** 配额：该角色当前的活持有数（跨 target 计数，PLAN `:169` 的防「一人吞下全部」）。 */
export function activeHoldCount(holds, humanId, roleId, atIso) {
  return (holds || []).filter((h) => h && h.humanId === humanId && h.roleId === roleId && holdActive(h, atIso)).length;
}

export function quotaAllows(roleDef, currentCount) {
  const max = roleDef && roleDef.quota && Number.isFinite(+roleDef.quota.maxConcurrent)
    ? +roleDef.quota.maxConcurrent
    : null;
  if (max === null) return { ok: true, max: null };
  return { ok: currentCount < max, max };
}

/** 委托合法性：受托角色必须是委托人自己对该范围持有的角色（PLAN `:198` 审计链不断）。 */
export function delegationAllowed(holds, delegatorHuman, roleId, target, atIso) {
  return !!holdingFor(holds, delegatorHuman, roleId, parseTarget(target), atIso);
}
