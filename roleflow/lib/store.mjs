/**
 * roleflow — 存储层（只此一处开 kv）+ 角色持有的读写。
 *
 * 照抄 roleflow-identity/lib/host.mjs 的实测口径：
 *   · kv unit 一个 handle 只允许一个活跃持有者（报错原文：
 *     unit '…' is already open; a unit has exactly one live handle）
 *     ⇒ 模块级共享 handle + 引用计数，归零才 close。
 *   · loadAll() 的表行可能是 Map / Array / 普通对象，rowsOf 归一。
 *   · kv 没有 removeRecord ⇒ 撤销/删除落 `revokedAt` / `removed` 标记行，不物理删。
 *
 * ★ 已知限制（写进 README 与 cards/D20.md）：本包**不校验** `human` 是否存在于
 *   roleflow-identity 的 `roleflow_person` 单元 —— 跨包读没打通，去开同一个 unit 会撞
 *   「一个 handle 只允许一个活跃持有者」。所以 human 只做原样登记 + 回显。
 */

import {
  STORE_UNIT, TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS,
  DEFAULT_ROLES, ROLE_IDS, parseScope,
} from './descriptors.mjs';

/**
 * M3 新表（同一 kv unit 内，`docs/PLAN-ROLEFLOW-PLUGIN.md:285`）。
 * ★ 加表要同时改下面 `openStore` 的 `tables` 清单——只加常量不改清单，
 *   写的时候会拿到「table not in layout」，而读路径可能静默回空行。
 */
export const TABLE_POSITIONS = 'positions';
export const TABLE_FILLS = 'fills';
export const TABLE_TASKS = 'tasks';
export const TABLE_DECISIONS = 'decisions';
/** M4 决策队列：inbox（第 8 张表，只增不改；行结构与投递语义见 TECHNICAL.md §1.2）。 */
export const TABLE_INBOX = 'inbox';
import {
  evaluate, activeHoldCount, quotaAllows, delegationAllowed, mutualMap, holdActive, parseTarget,
  conflictingHoldings, RULES,
} from './soa.js';

const now = () => new Date().toISOString();

/**
 * 存储键安全（2026-12-15 真宿主实测）：JSON 存储后端要求 per-record key 匹配
 * /^[A-Za-z0-9_-]+$/，不匹配即抛 `per-record key 'wingzb.dev.*' is not path-safe`。
 * 而行 id 天生含不安全字符：human 可中文（小陈）、scopeTag 含 `.`/`:`/`*`、
 * 防撞后缀含 `#`、岗位 id 形如 `dev.*`、fill id 形如 `fill-小陈-dev.*`。
 * ⇒ 存储键一律 base64url(row.id)：字母表恰为 [A-Za-z0-9_-]、单射（不同 row.id ⇒ 不同键）、
 * 确定性（撤销回写 {...h} 时同键命中同一条记录）。
 * ★ 读路径全部全表扫描按行内 `id` 字段匹配（rowsOf + find），从不按存储键反查
 *   ⇒ 换键法不影响任何 get/list/去重逻辑；row.id 仍保持人读形态。
 */
function safeKey(id) {
  return Buffer.from(String(id), 'utf8').toString('base64url');
}

export function rowsOf(state, table) {
  const rows = state && state.tables ? (state.tables.get ? state.tables.get(table) : state.tables[table]) : null;
  if (!rows) return [];
  if (rows instanceof Map) return [...rows.values()];
  if (Array.isArray(rows)) return rows;
  return Object.values(rows);
}

function live(rows) {
  return (rows || []).filter((r) => r && r.id && !r.id.startsWith('_') && !r.removed);
}

let sharedHandle = null;
let sharedError = null;
let refCount = 0;
const seededStores = new WeakSet();   // ★ 按 store 实例记种子（模块级布尔会让第二个假 store 跳过种子，测试里 roles 变空）

export async function openStore(ctx) {
  refCount += 1;
  if (sharedHandle) return { store: sharedHandle, error: null };
  sharedError = null;
  const storage = ctx.get('storage');
  if (!storage || !storage.backend) {
    sharedError = 'storage service unavailable';
    return { store: null, error: sharedError };
  }
  const backend = storage.backend.get('json');
  if (!backend || !backend.kv || !backend.kv.open) {
    sharedError = 'storage.backend.json unavailable';
    return { store: null, error: sharedError };
  }
  try {
    const store = await backend.kv.open({
      name: STORE_UNIT,
      version: 1,
      layout: 'per-record',
      tables: [TABLE_ROLES, TABLE_HOLDS, TABLE_VIOLATIONS, TABLE_POSITIONS, TABLE_FILLS, TABLE_TASKS, TABLE_DECISIONS, TABLE_INBOX],
    });
    sharedHandle = store;
    return { store, error: null };
  } catch (error) {
    sharedError = error.message;
    return { store: null, error: sharedError };
  }
}

export function releaseStore() {
  refCount = Math.max(0, refCount - 1);
  if (refCount > 0 || !sharedHandle) return;
  const store = sharedHandle;
  sharedHandle = null;
  Promise.resolve(store.close?.()).catch(() => {});
}

/** 首次用到就写角色种子；已有行一律保留（改角色走表里的行，不靠代码重置）。 */
export async function ensureSeed(store) {
  if (!store || seededStores.has(store)) return;
  const state = await store.loadAll();
  const roles = live(rowsOf(state, TABLE_ROLES));
  if (!roles.length) {
    for (const role of DEFAULT_ROLES) await store.putRecord(TABLE_ROLES, safeKey(role.id), { ...role, createdAt: now(), updatedAt: now() });
  }
  seededStores.add(store);
}

export async function listRoles(store) {
  // 「存储打开即有五个默认角色」是测试与面板共同的预期 ⇒ 读路径自己补种子，
  // 不要求每个调用点先 remember 调 ensureSeed（漏调一次就是空角色表 + 判定全哑）。
  await ensureSeed(store);
  const state = await store.loadAll();
  const rows = live(rowsOf(state, TABLE_ROLES));
  // 种子写的是 PLAN :170 的 `soa` 成对形状；消费方（面板、测试、判定摘要）要的是摊平后的
  // `mutuallyExclusiveWith`。在这里一次性派生，别在每个调用点各摊一遍（各摊各的容易口径分叉）。
  const mutual = mutualMap(rows);
  return rows.map((r) => ({ ...r, mutuallyExclusiveWith: [...(mutual.get(r.id) || [])] }));
}

/** includeInactive=false ⇒ 只回活持有（未撤销且未过期）。 */
export async function listHolds(store, { human = null, includeInactive = false } = {}) {
  const state = await store.loadAll();
  const at = now();
  return live(rowsOf(state, TABLE_HOLDS))
    .filter((h) => !human || h.humanId === human)
    .filter((h) => includeInactive || holdActive(h, at))
    .map((h) => ({
      ...h,
      // inactive 是给面板/巡检一眼用的归一标记（撤销过 or 过期过）；
      // expired 单独留着，好区分「到期自动失效」和「被人摘掉」。
      inactive: !holdActive(h, at),
      expired: !!h.expiresAt && Date.parse(h.expiresAt) <= Date.parse(at),
    }));
}

/** 读被拒判定：可按人 / 按 rule 过滤，按 createdAt 倒序（最近的先看到）。
 *  limit 默认 50：违规行只增不删，无上限地全量吐给面板/台账迟早撑不住。 */
export async function listViolations(store, args = {}) {
  const state = await store.loadAll();
  let rows = live(rowsOf(state, TABLE_VIOLATIONS));
  if (args.human) rows = rows.filter((v) => v.humanId === String(args.human));
  if (args.rule) rows = rows.filter((v) => v.rule === String(args.rule));
  rows.sort((a, b) => String(b.createdAt || b.at || '').localeCompare(String(a.createdAt || a.at || '')));
  const limit = Number.isInteger(args.limit) && args.limit > 0 ? args.limit : 50;
  return rows.slice(0, limit);
}

/** 计数不要走 listViolations——它带 limit（默认 50），计数会被截断成假数。 */
export async function countViolations(store) {
  const state = await store.loadAll();
  return live(rowsOf(state, TABLE_VIOLATIONS)).length;
}

function scopeTag(scope) {
  return scope && scope.kind !== 'global' ? `${scope.kind}:${scope.id}` : '*';
}

function holdId(human, role, scope, taken) {
  const base = `${human}.${role}.${scopeTag(scope)}`;
  if (!taken.has(base)) return base;
  for (let n = 2; n < 50; n += 1) if (!taken.has(`${base}#${n}`)) return `${base}#${n}`;
  return `${base}#${Date.now().toString(36)}`;
}

/** 两个授权范围算不算**覆盖到同一件事**（互斥判定的范围口径）。
 *  global ⊂ 一切；task 只认同 id；space 只认同 space id。
 *  space × task 判不出（持有行不带所属 space）⇒ 返回 false，交给 soaCheck 在事项上判。 */
export function scopesClash(a, b) {
  if (!a || !b) return false;
  if (a.kind === 'global' || b.kind === 'global') return true;
  if (a.kind === 'task' && b.kind === 'task') return !!a.id && a.id === b.id;
  if (a.kind === 'space' && b.kind === 'space') return !!a.id && a.id === b.id;
  return false;
}

export async function grantRole(store, args = {}) {
  const human = String(args.human || '').trim();
  const role = String(args.role || '').trim();
  if (!human) return { ok: false, error: 'human 必填（被授权人）' };
  if (!ROLE_IDS.includes(role)) return { ok: false, error: `role 取值 ${ROLE_IDS.join(' / ')}` };
  const scope = parseScope(args.scope);
  if (!scope) return { ok: false, error: 'scope 取值：global / space:<id> / task:<id>' };
  if (args.expiresAt && !Number.isFinite(Date.parse(args.expiresAt))) {
    return { ok: false, error: 'expiresAt 不是可解析的时间（ISO 字符串）' };
  }

  await ensureSeed(store);
  const roles = await listRoles(store);
  const roleDef = roles.find((r) => r.id === role);
  const at = now();
  const holds = await listHolds(store, { includeInactive: false });

  const dup = holds.find((h) => h.humanId === human && h.roleId === role
    && scopeTag(h.scope) === scopeTag(scope));
  if (dup) return { ok: false, error: `${human} 已持有 ${role}（scope=${scopeTag(scope)}，since=${dup.since}）`, hold: dup };

  const quota = quotaAllows(roleDef, activeHoldCount(holds, human, role, at));
  if (!quota.ok) {
    return {
      ok: false,
      error: `配额已满：${human} 的 ${role} 最多同时持有 ${quota.max} 个（当前活持有 ${activeHoldCount(holds, human, role, at)} 条，quota.maxConcurrent=${quota.max}）`,
      quota: { max: quota.max, held: activeHoldCount(holds, human, role, at) },
    };
  }

  // 互斥对在**同一事项**上不许并存（PLAN `docs/PLAN-ROLEFLOW-PLUGIN.md:197` 前半段；
  // 跨事项多角色是允许的，见 `:284` 判据②）⇒ 授权这一步就挡，别等状态机撞墙才发现。
  // 「同一事项」按 scope 相交判：global 与谁都相交；task 认同 id；space 认同 space id。
  // space 与 task 相交不了（事项行里没有 space 信息），这种歧义留给 soaCheck 在事项上判，
  // 不在授权时瞎猜——宁可漏挡到判定层，也不要误挡掉合法的跨层级授权。
  const mutual = mutualMap(roles);
  const clash = holds.filter((h) => h.humanId === human && h.roleId !== role
    && (mutual.get(role)?.has(h.roleId) || mutual.get(h.roleId)?.has(role))
    && scopesClash(scope, h.scope));
  if (clash.length) {
    const list = clash.map((h) => `${h.roleId}@${scopeTag(h.scope)}`).join('、');
    return {
      ok: false,
      error: `已否决：${human} 在同一事项上已持有 ${list}，与 ${role}@${scopeTag(scope)} 互斥（${RULES.holdingConflict}）。`
        + `要么换人，要么先用 roleflow_role_revoke 撤掉其一，要么用 roleflow_role_delegate 交给别人做。`,
      conflicts: clash.map((h) => ({ role: h.roleId, scope: scopeTag(h.scope), holdId: h.id })),
    };
  }

  const taken = new Set((await listHolds(store, { includeInactive: true })).map((h) => h.id));
  const row = {
    id: holdId(human, role, scope, taken),
    humanId: human, roleId: role, scope,
    since: at,
    expiresAt: args.expiresAt ? new Date(Date.parse(args.expiresAt)).toISOString() : null,
    delegatedBy: null,
    // 审计链两头：grantedBy = 谁给的（人工授权时是操作人，委托时是委托人），
    // delegatedBy = 谁委托的（非委托为 null）。缺一头，事后就查不到「这权限哪来的」。
    grantedBy: args.grantedBy ? String(args.grantedBy) : null,
    reason: args.reason ? String(args.reason) : '',
    createdAt: at, updatedAt: at,
  };
  await store.putRecord(TABLE_HOLDS, safeKey(row.id), row);
  return { ok: true, hold: row, quota: { max: quota.max, held: activeHoldCount(holds, human, role, at) + 1 } };
}

export async function revokeRoles(store, args = {}) {
  const human = String(args.human || '').trim();
  if (!human) return { ok: false, error: 'human 必填（被撤销人）' };
  const role = args.role ? String(args.role).trim() : null;
  if (role && !ROLE_IDS.includes(role)) return { ok: false, error: `role 取值 ${ROLE_IDS.join(' / ')}` };
  const scope = args.scope ? parseScope(args.scope) : null;
  if (args.scope && !scope) return { ok: false, error: 'scope 取值：global / space:<id> / task:<id>' };

  const at = now();
  const all = await listHolds(store, { includeInactive: true });
  const hit = all.filter((h) => h.humanId === human
    && (!role || h.roleId === role)
    && (!scope || scopeTag(h.scope) === scopeTag(scope))
    && holdActive(h, at));
  if (!hit.length) return { ok: false, error: `没有匹配的活持有（human=${human}${role ? ` role=${role}` : ''}${scope ? ` scope=${scopeTag(scope)}` : ''}）` };
  for (const h of hit) {
    await store.putRecord(TABLE_HOLDS, safeKey(h.id), { ...h, revokedAt: at, revokeReason: args.reason ? String(args.reason) : '', updatedAt: at });
  }
  // 级联：委托来的权力跟着委托人的权力走（PLAN `:198` 的审计链）。
  // 委托人自己没了这条（同角色 + 同范围）的持有，经他委托出去的子持有就同时失效——
  // 否则撤掉委托人已撤销、受托人还继续行使，链子当场断掉。
  // 只对**本次被撤的那些 (角色, 范围)** 级联：只撤 accept@task-1 不应带走他委托的 qa@task-2。
  const revokedKeys = new Set(hit.map((h) => `${h.roleId}|${scopeTag(h.scope)}`));
  const cascade = all.filter((h) => holdActive(h, at) && h.delegatedBy === human
    && revokedKeys.has(`${h.roleId}|${scopeTag(h.scope)}`)
    && !hit.some((x) => x.id === h.id));
  for (const h of cascade) {
    await store.putRecord(TABLE_HOLDS, safeKey(h.id), {
      ...h, revokedAt: at, updatedAt: at,
      revokeReason: `级联撤销：委托人 ${human} 的 ${h.roleId}@${scopeTag(h.scope)} 已被撤销`,
    });
  }
  return {
    ok: true,
    revoked: hit.map((h) => h.id),
    count: hit.length,
    // 委托子持有单独报数：面板要能看出「这次撤了几条是他自己的、几条是被带走的」
    cascaded: cascade.map((h) => ({ id: h.id, humanId: h.humanId, roleId: h.roleId })),
    cascadeCount: cascade.length,
  };
}

export async function delegateRole(store, args = {}) {
  const from = String(args.from || '').trim();
  const to = String(args.to || '').trim();
  const role = String(args.role || '').trim();
  if (!from || !to) return { ok: false, error: 'from / to 都必填（委托人 → 受托人）' };
  if (from === to) return { ok: false, error: '委托不能给自己' };
  if (!ROLE_IDS.includes(role)) return { ok: false, error: `role 取值 ${ROLE_IDS.join(' / ')}` };
  const scope = parseScope(args.scope);
  if (!scope) return { ok: false, error: 'scope 必填且要落到具体事项：space:<id> / task:<id>（裸 id 按事项处理）' };
  if (scope.kind === 'global') return { ok: false, error: '委托不能是 global（PLAN :198 要保留可追溯的具体事项）' };
  if (args.expiresAt && !Number.isFinite(Date.parse(args.expiresAt))) {
    return { ok: false, error: 'expiresAt 不是可解析的时间（ISO 字符串）' };
  }

  await ensureSeed(store);
  const at = now();
  const holds = await listHolds(store, { includeInactive: false });
  if (!delegationAllowed(holds, from, role, { kind: scope.kind, id: scope.id }, at)) {
    return {
      ok: false,
      // 打回要给出下一步能用的工具名，否则调用方只能猜怎么补
      error: `${from} 自己对 ${scopeTag(scope)} 没有有效的 ${role} 持有，委托不出去（PLAN :198：审计链不能凭空长出来）⇒ 先用 roleflow_role_grant 授予 ${from} 这个 ${role}`,
    };
  }

  const dup = holds.find((h) => h.humanId === to && h.roleId === role && scopeTag(h.scope) === scopeTag(scope));
  if (dup) return { ok: false, error: `${to} 在 ${scopeTag(scope)} 上已有 ${role}（since=${dup.since}）`, hold: dup };

  const roles = await listRoles(store);
  const roleDef = roles.find((r) => r.id === role);
  const quota = quotaAllows(roleDef, activeHoldCount(holds, to, role, at));
  if (!quota.ok) {
    return {
      ok: false,
      error: `委托被拒：${to} 的 ${role} 最多同时持有 ${quota.max} 个（当前活持有 ${activeHoldCount(holds, to, role, at)} 条，受托方吃自己的额度）`,
    };
  }

  const taken = new Set((await listHolds(store, { includeInactive: true })).map((h) => h.id));
  const row = {
    id: holdId(to, role, scope, taken),
    humanId: to, roleId: role, scope,
    since: at,
    expiresAt: args.expiresAt ? new Date(Date.parse(args.expiresAt)).toISOString() : null,
    delegatedBy: from,
    grantedBy: from,
    reason: args.reason ? String(args.reason) : '',
    createdAt: at, updatedAt: at,
  };
  await store.putRecord(TABLE_HOLDS, safeKey(row.id), row);
  return { ok: true, hold: row, chain: `${from} → ${to}` };
}

/** 判定 + 拒绝留痕：违规写一行 soa_violations（PLAN :197「拒绝并写一条 soa-violation 事件」）。 */
export async function soaCheck(store, args = {}) {
  const human = String(args.human || '').trim();
  const role = String(args.role || '').trim();
  const targetRaw = args.target;
  if (!human) return { ok: false, error: 'human 必填' };
  if (!role) return { ok: false, error: 'role 必填' };
  if (!targetRaw) return { ok: false, error: 'target 必填（task:<id> / space:<id>）' };

  await ensureSeed(store);
  const roles = await listRoles(store);
  const holds = await listHolds(store, { includeInactive: false });
  const actors = Array.isArray(args.targetActors) ? args.targetActors : [];

  const verdict = evaluate({
    human, role, target: targetRaw, targetActors: actors,
    holds, roles, at: args.at || now(),
  });

  if (!verdict.allowed) {
    const parsed = parseTarget(targetRaw);
    // 事项没所属 space 时**不要**把 `space: null` 写进行里：读侧（面板/台账）会把
    // 「没有这个键」和「值为 null」当成两种状态，深比较与筛选都会因此错位。
    const target = parsed.space === null ? { kind: parsed.kind, id: parsed.id } : parsed;
    // 行上的时间戳必须跟**判定时刻**一致：`evaluate` 用的是 `args.at || now()`（上面），
    // 这里若一律取 now()，回填判定（at 传历史时间）就会记出一条比判定还新的违规，
    // 「按 createdAt 倒序看最近违规」和跨台账对账都会错开。
    const at = args.at || now();
    const row = await putViolation(store, {
      at, humanId: human, roleId: role, target,
      rule: verdict.rule, detail: verdict.detail || '',
      // 违规时也把判定通道记下来（direct / delegated）：委托链上的自批是最容易漏的一种，
      // 事后只看 detail 读不出「他是绕道拿到的」。
      via: verdict.via ?? null, viaFrom: verdict.viaFrom ?? null,
      actorsSeen: actors.map((a) => (typeof a === 'string' ? { human: a, role: null } : { human: String(a.human ?? a.humanId ?? ''), role: a.role ?? a.roleId ?? null })),
      viaSession: args.viaSession ? String(args.viaSession) : null,
    });
    return { ok: true, ...verdict, violationId: row.id, violationCount: await countViolations(store) };
  }
  return { ok: true, ...verdict, violationCount: await countViolations(store) };
}

/**
 * 写一条违规/被拒行（巡检与面板共用的读路径就是这张表）。
 * ★ 从 `soaCheck` 里抽出来是因为 M3 的任务线 SOA 拒绝也要落到同一处：
 *   「谁想推哪一步被 SOA 挡了」和「谁兼了不该兼的角色」在巡检里必须看得见，
 *   两处各写各的 id 规则就会分叉（同一条重复判定该覆盖还是该 `#2`，只能有一份答案）。
 * 行形状与 `soaCheck` 原有的一致；同 base id 冲突时追加 `#2…#49`。
 */
export async function putViolation(store, args = {}) {
  const at = args.at || now();
  const target = args.target || null;
  const state = await store.loadAll();
  const taken = new Set(live(rowsOf(state, TABLE_VIOLATIONS)).map((v) => v.id));
  const base = `${args.humanId || '?'}.${args.roleId || '?'}.${scopeTag(target)}.${args.rule || 'unknown'}`;
  let id = base;
  for (let n = 2; taken.has(id) && n < 50; n += 1) id = `${base}#${n}`;
  const row = {
    id, at,
    humanId: args.humanId || null, roleId: args.roleId || null, target,
    rule: args.rule || 'unknown', detail: args.detail || '',
    via: args.via ?? null, viaFrom: args.viaFrom ?? null,
    actorsSeen: args.actorsSeen || [],
    viaSession: args.viaSession ? String(args.viaSession) : null,
    // M3 的任务线拒绝带上事项与提案，巡检能一眼看出「是哪条状态边被挡」；
    // M2 的判定行没这两个键（保持原形状，别让旧读侧深比较失配）。
    ...(args.taskId ? { taskId: args.taskId, edge: args.edge || null } : {}),
    createdAt: at,
  };
  await store.putRecord(TABLE_VIOLATIONS, safeKey(id), row);
  return row;
}

/**
 * 同一人、同一事项上并存的持有：面板要看得见。
 * `mutual: true` = 这两个角色互斥（正常走不到这儿，`grantRole`/`soaCheck` 会当场拒；
 * 只有角色定义事后被改才会出现，出现了就必须显出来）。
 */
export function holdOverlaps(roles, holds) {
  const mutual = mutualMap(roles);
  const byHuman = new Map();
  for (const h of holds) {
    if (!byHuman.has(h.humanId)) byHuman.set(h.humanId, []);
    byHuman.get(h.humanId).push(h);
  }
  const out = new Map();
  for (const [human, mine] of byHuman.entries()) {
    for (const a of mine) {
      for (const b of mine) {
        if (a.roleId === b.roleId) continue;
        if (scopeTag(a.scope) !== scopeTag(b.scope)) continue;
        if (!out.has(a.roleId)) out.set(a.roleId, []);
        out.get(a.roleId).push({
          human,
          target: a.scope,
          withRole: b.roleId,
          mutual: (mutual.get(a.roleId) || new Set()).has(b.roleId),
          holdId: a.id,
          otherHoldId: b.id,
        });
      }
    }
  }
  return out;
}

export async function roleSummary(store) {
  await ensureSeed(store);
  const roles = await listRoles(store);
  const holds = await listHolds(store, { includeInactive: false });
  const mutual = mutualMap(roles);
  const overlaps = holdOverlaps(roles, holds);
  return {
    roles: roles.map((r) => ({
      id: r.id, label: r.label || null, grants: r.grants || [],
      soa: r.soa || [], mutuallyExclusiveWith: [...(mutual.get(r.id) || [])],
      quota: r.quota || null,
      activeHolders: [...new Set(holds.filter((h) => h.roleId === r.id).map((h) => h.humanId))],
      conflicts: overlaps.get(r.id) || [],
    })),
    activeHolds: holds.length,
  };
}

/* ---------------------------------------------------------------------------
 * M3：岗位（Position）/ 任务（Task）/ 决策（Decision）三张表。
 * 这里只做**存取**，不判权限也不推状态——判定在 `taskflow.mjs`（纯函数），
 * 两段式的落库顺序在 `host.mjs`（它才知道哪一步已经写进 kv）。
 * ------------------------------------------------------------------------- */

export async function listPositions(store) {
  const state = await store.loadAll();
  return live(rowsOf(state, TABLE_POSITIONS));
}

export async function getPosition(store, id) {
  const state = await store.loadAll();
  const row = rowsOf(state, TABLE_POSITIONS).find((r) => r && r.id === id);
  return row && !row.removed ? row : null;
}

/**
 * 岗位授权写入口。`grants` 的形状是**对象**：`{mayClaim:[], mayTransition:[]}`，
 * 元素是 `'*'` 或 `'待办→开发中'` 这种**边名**（`taskflow.edgeName`），不是状态名——
 * 写成数组或写状态名都会被 `authorize` 判成「没授权」，静默失效比报错难查。
 */
export async function putPosition(store, position) {
  await store.putRecord(TABLE_POSITIONS, safeKey(position.id), { ...position, updatedAt: now() });
  return position;
}

/* fills = PositionFill（人 × 岗位 的持有）。任务线只认这里的行，
 * 不认 M2 的 `roleHolding`：PLAN:193 把权限挂在岗位上，兼任（holding）只影响 SOA 判定面。 */
export async function listFills(store, { human = null, positionId = null } = {}) {
  const state = await store.loadAll();
  return live(rowsOf(state, TABLE_FILLS))
    .filter((f) => (!human || f.humanId === human) && (!positionId || f.positionId === positionId));
}

export async function getFill(store, id) {
  const state = await store.loadAll();
  const row = rowsOf(state, TABLE_FILLS).find((r) => r && r.id === id);
  return row && !row.removed ? row : null;
}

export async function putFill(store, fill) {
  await store.putRecord(TABLE_FILLS, safeKey(fill.id), { ...fill, updatedAt: now() });
  return fill;
}

export async function getTask(store, id) {
  const state = await store.loadAll();
  const row = rowsOf(state, TABLE_TASKS).find((r) => r && r.id === id);
  return row && !row.removed ? row : null;
}

export async function listTasks(store, { kind, status, space } = {}) {
  const state = await store.loadAll();
  return live(rowsOf(state, TABLE_TASKS)).filter((t) =>
    (!kind || t.kind === kind) && (!status || t.status === status) && (!space || t.space === space));
}

export async function putTask(store, task) {
  await store.putRecord(TABLE_TASKS, safeKey(task.id), { ...task, updatedAt: now() });
  return task;
}

export async function getDecision(store, id) {
  const state = await store.loadAll();
  const row = rowsOf(state, TABLE_DECISIONS).find((r) => r && r.id === id);
  return row && !row.removed ? row : null;
}

export async function listDecisions(store, { status, taskId } = {}) {
  const state = await store.loadAll();
  return live(rowsOf(state, TABLE_DECISIONS))
    .filter((d) => (!status || d.status === status) && (!taskId || d.taskId === taskId))
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}

export async function putDecision(store, decision) {
  await store.putRecord(TABLE_DECISIONS, safeKey(decision.id), { ...decision, updatedAt: now() });
  return decision;
}

/**
 * M4 决策队列：inbox（第 8 张表）——**只增不改**（TECHNICAL.md §1.2）。
 * 行形状：{ id, decisionId, askedFill, humanId, channel,
 *   result: 'delivered'|'failed'|'skipped', reason, createdAt }
 * · reason 在 result !== 'delivered' 时必填（AC-8「如实记录」/ AC-11「明示原因」）；
 * · 行的拼装是写侧（notify.mjs queueDelivery）的职责，本层只管落账与查询；
 * · createdAt 缺省补当前时间（照 putViolation 的追加型行惯例，不加 updatedAt——只增不改）。
 */
export async function putInbox(store, row) {
  const record = { ...row, createdAt: row.createdAt || now() };
  await store.putRecord(TABLE_INBOX, safeKey(record.id), record);
  return record;
}

export async function getInbox(store, id) {
  const state = await store.loadAll();
  const row = rowsOf(state, TABLE_INBOX).find((r) => r && r.id === id);
  return row && !row.removed ? row : null;
}

export async function listInbox(store, { humanId = null, askedFill = null, undeliveredOnly = false } = {}) {
  const state = await store.loadAll();
  return live(rowsOf(state, TABLE_INBOX))
    .filter((r) =>
      (!humanId || r.humanId === humanId) &&
      (!askedFill || r.askedFill === askedFill) &&
      (!undeliveredOnly || r.result !== 'delivered'))
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}
