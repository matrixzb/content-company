/**
 * roleflow — 角色层 + 岗位层 + 任务状态机（M2 角色/SOA；M3 Position/PositionFill
 * + 任务卡两段式 claim/advance/transfer + commit；M4 决策队列：身份闸 deps 注入
 * + pending 后两级投递（notify）+ reject/revise/close/inbox 四工具装配）。
 *
 * 挂载形态照抄同仓已装成功的 roleflow-identity/index.js：
 *   `inject` 只声明真正用的服务；`ctx.tools.register({...def, execute})` + `ctx.effect(() => off)`；
 *   面板数据路由用 `methods:['POST'] + requestBody:'buffered'`（GET 没登记 ⇒ HTTP 400）。
 * ★ 刻意不导出 `Config`：entry 激活要 `Config.validate`，普通对象会崩在
 *   「… reading 'validate'」（roleflow-identity/index.js 记的同一坑）。
 *
 * ★ 跨包边界（decisions/D20.md）：本包**不调用**别的插件注册的工具（未证实可用），
 *   也不开 roleflow-identity 的 `roleflow_person` 单元（一个 unit 只允许一个活跃 handle）。
 *   SOA 判定要的「该事项上已动作的人」由调用方（content-company 的 stage_log）传进来。
 */

import { TOOL_DEFINITIONS, NS } from './lib/descriptors.mjs';
import {
  openStore, releaseStore, grantRole, revokeRoles, delegateRole,
  listHolds, soaCheck, roleSummary, listViolations,
  getDecision, getFill, putInbox, listInbox,
} from './lib/store.mjs';
import {
  grantPosition, revokePosition, positionBoard,
  createTask, claimTask, advanceTask, transferTask, commitDecision, acceptTransfer,
  rejectDecision, reviseDecision, closeDecision, board, checkPermission,
} from './lib/host.mjs';
import { askedOf } from './lib/taskflow.mjs';
import { queueDelivery } from './lib/notify.mjs';
import { loadIdentityHost, resolvePerson } from './lib/identity.mjs';

// Cordis 服务注入声明（缺了它 entry 激活会抛「cannot get property "tools" without inject」）。
// 服务集对齐同仓已激活的 roleflow-identity/index.js:20；本包实际用到：
//   tools（:109 ctx.tools.register）、connection（:119 ctx.connection.fetch.register）、
//   storage（lib/store.mjs:58 ctx.get('storage')）+ 其 json 后端。
export const inject = ['tools', 'storage', 'storage.backend.json', 'connection'];

/**
 * HTTP 路由清单（AC-9：拍板台的写路径全部有 GUI transport，但**工具面保持 21 不变**——
 * 路由只是 transport，校验链与 whoami 身份闸逐字复用 lib/host.mjs，绝不二次实现）。
 * commit/reject/revise/close/inbox 五条与同名工具走同一批 host 函数 + 同一 identityDeps。
 */
export const ROUTES = {
  overview: '/api/roleflow/overview',
  commit: '/api/roleflow/commit',
  reject: '/api/roleflow/reject',
  revise: '/api/roleflow/revise',
  close: '/api/roleflow/close',
  inbox: '/api/roleflow/inbox',
};

export function apply(ctx, config = {}) {
  const cfg = config || {};
  if (cfg.enabled === false) return;

  // 懒开存储：宿主在 entry activate 阶段就调 tools.register，此刻 await storage 会死锁。
  let storePromise = null;
  const store = () => {
    if (!storePromise) storePromise = openStore(ctx);
    return storePromise;
  };
  ctx.effect(() => () => {
    storePromise = null;
    releaseStore();
  });

  const withStore = async (fn) => {
    const { store: kv, error } = await store();
    if (!kv) return { ok: false, error: `存储未就绪：${error}` };
    const r = await fn(kv);
    // ★ 单点归一：lib 层（store/host/taskflow）的错误形状是 `{ok:false, rule, why}`，
    //   而 descriptors 的 `baseWrite` 向调用方承诺了 `error` 字段（M3 前一直是空的）。
    //   在这里补一次，比在每个 handler 里各拼一遍强 —— 漏一个就等于回执里没原因。
    if (r && r.ok === false && !r.error && (r.rule || r.why)) {
      return { ...r, error: [r.rule, r.why].filter(Boolean).join('：') };
    }
    return r;
  };

  // ---- M4：身份闸 deps + 两级投递 transport（TECHNICAL §2.1/§2.4，AC-4/5/7/8/9）----
  // 身份宿主预热必须懒：与 storePromise 同理（见上）——激活期 await storage 会死锁，
  // 而 loadIdentityHost 内部要走 roleflow-identity 的 openStore(ctx)。幂等 + 失败也
  // 缓存（fail-closed 安全方向）；resolvePerson/channelsForPerson 未加载时自己 fail-closed。
  let identityPromise = null;
  const ensureIdentity = () => {
    if (!identityPromise) identityPromise = loadIdentityHost(ctx);
    return identityPromise;
  };
  // 身份闸真适配：host 函数第三参 deps={resolveIdentity}（TECHNICAL §2.1，默认缺注入即
  // identity_unavailable 拒绝）；resolvePerson 自身 fail-closed，这里只包一层懒加载。
  const identityDeps = {
    resolveIdentity: async (args) => { await ensureIdentity(); return resolvePerson(args); },
  };

  // 会话推送 transport（best-effort）：sessions.get 验会话在生 + subagents.sendMessage 投递
  //（宿主契约经 cordis_inspect 证实：sendMessage(sender:Agent, targetId:SessionId,
  // content:ContentBlock[], options:{signal})，目标在树外/不可恢复会 throw ⇒ 可达性属
  // 开发期验证项 V1，失败如实回 failed、收件箱承载，不阻塞主链）。
  // ★ 三个宿主服务一律按 optional 取（ctx.get + undefined 检查）、不进 inject 硬依赖——
  //   服务缺失只降级投递，不让本包激活失败（AC-8）。
  // ★ sender 每次现取 currentInitiator()（工具执行发生在发起者的驱动链内）；取不到 ⇒
  //   如实回 failed，不猜身份（D19 只读口径）。
  const PUSH_TIMEOUT_MS = 10_000;
  const transport = {
    async pushSummary(sessionKey, text) {
      try {
        const sessions = ctx.get('sessions');
        const subagents = ctx.get('subagents');
        if (!sessions || typeof sessions.get !== 'function'
          || !subagents || typeof subagents.sendMessage !== 'function') {
          return { ok: false, reason: '宿主服务不可用（sessions/subagents 未注册）' };
        }
        if (!sessionKey || !sessions.get(sessionKey)) return { ok: false, reason: '会话已失效（sessions.get 未命中）' };
        const agents = ctx.get('agents');
        const sender = agents && typeof agents.currentInitiator === 'function' ? agents.currentInitiator() : null;
        if (!sender || !sender.id) return { ok: false, reason: '取不到发起者（agents.currentInitiator 为空）' };
        await subagents.sendMessage(
          sender, sessionKey, [{ type: 'text', text: String(text) }],
          { signal: AbortSignal.timeout(PUSH_TIMEOUT_MS) },
        );
        return { ok: true };
      } catch (error) {
        return { ok: false, reason: `投递抛错：${error && error.message ? error.message : error}` };
      }
    },
  };
  const notifyDeps = { transport };

  /** pending 产生后的两级投递（AC-7/8/9）：queueDelivery 自身不抛错，这里再包一层
   *  getDecision 可能的存储读错——投递环节任何失败都不得污染主回执（AC-8）。 */
  const deliverPending = async (kv, decisionId) => {
    try {
      await ensureIdentity(); // notify 缺省 channelsForPerson 依赖身份已加载（未加载 ⇒ [] ⇒ skipped）
      const d = await getDecision(kv, decisionId);
      if (d) await queueDelivery(notifyDeps, kv, d);
    } catch { /* 投递失败不阻塞决策生成（AC-8）；inbox 侧由 queueDelivery 尽力落账 */ }
  };

  /** 打回续问（AC-10/11）：向 subagent_ref 原会话推反馈（同一会话续问、不新建子代理）；
   *  ref 缺失/会话失效 ⇒ 降级收件箱给提案人记一行（TECHNICAL §2.4 步③：打回不断线）。
   *  成功推送不另落 inbox——续问内容已入 reworks 账、会话消息本身即送达凭证。
   *  任何异常不冒泡（AC-8 同义）。
   *  ★ 返回值契约（/api/roleflow/reject 路由要把它放进 followup 字段，AC-9）：
   *    成功 ⇒ {ok:true, session:ref}；降级 ⇒ {ok:false, degraded:'inbox', reason}。
   *    工具 handler 忽略返回值（roleflow_decision_reject 行为零变化）。 */
  const rejectFollowup = async (kv, result) => {
    try {
      const d = (result && result.decision) || {};
      const ref = result && result.subagentRef;
      // 被问人一律走 askedOf 读取回退（新记录直读 askedFill；老记录 transfer⇒toFill、
      // 其余⇒byFill）——与 notify.mjs 口径一致，防 transfer 决策的降级行错记提案人。
      const asked = askedOf(d);
      let humanId = null;
      if (asked) {
        try { const f = await getFill(kv, asked); humanId = (f && f.humanId) || null; } catch { /* 解析不到留 null */ }
      }
      const base = {
        id: `rjx-${d.id || 'unknown'}-${Date.now()}`,
        decisionId: d.id || null,
        askedFill: asked, humanId,
      };
      if (!ref) {
        await putInbox(kv, {
          ...base, channel: 'inbox', result: 'skipped',
          reason: 'subagent_ref 缺失（无法向原会话续问，收件箱承载；AC-10 打回不断线）',
        });
        return { ok: false, degraded: 'inbox', reason: 'subagent_ref 缺失，收件箱承载' };
      }
      const reworks = Array.isArray(d.reworks) ? d.reworks : [];
      const last = reworks.length ? reworks[reworks.length - 1] : null;
      const text = [
        '[roleflow] 待答决策被打回，请修改后再提交',
        `决策: ${d.id || '-'}`, `任务: ${d.taskId || '-'}`, `轮次: ${result.round}`,
        `打回反馈: ${(last && last.feedback) || '（见 reworks 账）'}`,
        `如何处理: roleflow_decision_revise 原地再提交（decisionId=${d.id || '-'}）`,
      ].join('\n');
      const push = await transport.pushSummary(ref, text);
      if (!push.ok) {
        await putInbox(kv, {
          ...base, channel: `subagent:${ref}`, result: 'failed',
          reason: `原会话投递失败（${push.reason || '未知'}），收件箱承载（AC-11 明示原因）`,
        });
        return { ok: false, degraded: 'inbox', reason: `原会话投递失败（${push.reason || '未知'}），收件箱承载` };
      }
      return { ok: true, session: ref };
    } catch (error) {
      // 续问环节异常不冒泡（AC-8），但路由侧要能看到降级事实：收件箱已尽力、原因如实记。
      return { ok: false, degraded: 'inbox', reason: `续问环节异常：${error && error.message ? error.message : error}` };
    }
  };

  const handlers = {
    roleflow_role_list: () => withStore(async (kv) => ({ ok: true, ...(await roleSummary(kv)) })),
    roleflow_role_grant: (a) => withStore((kv) => grantRole(kv, a)),
    roleflow_role_revoke: (a) => withStore((kv) => revokeRoles(kv, a)),
    roleflow_role_delegate: (a) => withStore((kv) => delegateRole(kv, a)),
    roleflow_role_holds: (a) => withStore(async (kv) => ({
      ok: true,
      holds: await listHolds(kv, { human: a.human || null, includeInactive: !!a.includeInactive }),
    })),
    roleflow_soa_check: (a) => withStore((kv) => soaCheck(kv, a)),
    // 违规账要能被工具查到：PLAN :284 的判据是「被拒**并留** soa-violation」——
    // 只能经面板路由读的话，调用方（content-company 的 stage_log）事后拿不到证据。
    roleflow_soa_violations: (a) => withStore(async (kv) => ({
      ok: true,
      violations: await listViolations(kv, {
        human: a.human || null, rule: a.rule || null,
        limit: Number.isInteger(a.limit) && a.limit > 0 ? a.limit : undefined,
      }),
    })),

    // ---- M3：岗位层（权限挂岗位，能力挂人）----
    roleflow_position_grant: (a) => withStore((kv) => grantPosition(kv, a)),
    roleflow_position_list: (a) => withStore((kv) => positionBoard(kv, { human: a.human || null })),
    roleflow_position_revoke: (a) => withStore((kv) => revokePosition(kv, a)),

    // ---- M3：任务卡与状态机（★ 全是两段式：本组工具只产 pending，写状态由 commit 做）----
    roleflow_task_create: (a) => withStore((kv) => createTask(kv, a)),
    // M4（AC-7）：ok 后两级投递——inbox 必落 + 会话推送 best-effort；投递失败不改主回执。
    roleflow_task_claim: async (a) => withStore(async (kv) => {
      const r = await claimTask(kv, a);
      if (r && r.ok === true && r.decisionId) await deliverPending(kv, r.decisionId);
      return r;
    }),
    roleflow_task_advance: async (a) => withStore(async (kv) => {
      const r = await advanceTask(kv, a);
      if (r && r.ok === true && r.decisionId) await deliverPending(kv, r.decisionId);
      return r;
    }),
    roleflow_task_transfer: async (a) => withStore(async (kv) => {
      const r = await transferTask(kv, a);
      if (r && r.ok === true && r.decisionId) await deliverPending(kv, r.decisionId);
      return r;
    }),
    // board() 只回 {tasks,pending}；输出 schema 还要求 ok（descriptors required:[ok,tasks,pending]）。
    // 漏 ok 会被 DSH 判 invalid output（missing required property value.ok）——同 role_list/soa_violations 在 handler 补 ok 的写法。
    roleflow_task_board: (a) => withStore(async (kv) => ({
      ok: true,
      ...(await board(kv, {
        kind: a.kind || null, status: a.status || null, space: a.space || null,
        askedFill: a.askedFill || null, // M4：按被问人过滤决策队列（AC-2）
      })),
    })),
    // 只读权限校验（dry-run authorize）：先问「能不能」，不落 pending、不写违规行、不改任务。
    roleflow_permission_check: (a) => withStore((kv) => checkPermission(kv, a)),

    /**
     * ★ commit 按决策类型分派，不给调用方两个名字（PLAN :235 就叫 `roleflow_commit`）：
     *   transfer 的落库动作只有**接收方**能认（taskflow 的 `only_target_accepts`），
     *   走 acceptTransfer；claim/advance 走 commitDecision（它自己核对 from 还成不成立）。
     *   分派读的是 `decision.type`，不是调用方自报的 kind —— 自报就能挑一条宽松的支路。
     */
    roleflow_commit: async (a) => withStore(async (kv) => {
      const d = await getDecision(kv, a.decisionId);
      if (!d) return { ok: false, error: '没有这条决策（decision_not_found）：先 roleflow_task_board 看 pending 里的 id' };
      // M4（AC-4/5）：a 携带 sessionKey/type/externalId，host 身份闸 whoami 解析后与
      // askedFill.humanId 比对；deps 注入真适配（fail-closed：解析不到一律拒绝）。
      return d.type === 'transfer'
        ? acceptTransfer(kv, a, identityDeps)
        : commitDecision(kv, a, identityDeps);
    }),

    // ---- M4：决策队列出口（AC-9/10/11；闸全在 host 层 whoami 比对，handler 只做装配 + 投递）----
    roleflow_decision_reject: async (a) => withStore(async (kv) => {
      const r = await rejectDecision(kv, a, identityDeps);
      if (r && r.ok === true) await rejectFollowup(kv, r); // 向 subagent_ref 原会话续问；失败降级收件箱
      return r;
    }),
    roleflow_decision_revise: (a) => withStore((kv) => reviseDecision(kv, a, identityDeps)),
    roleflow_decision_close: (a) => withStore((kv) => closeDecision(kv, a, identityDeps)),
    roleflow_decision_inbox: (a) => withStore(async (kv) => ({
      ok: true,
      items: await listInbox(kv, {
        humanId: a.human || null, askedFill: a.askedFill || null,
        undeliveredOnly: a.undeliveredOnly === true,
      }),
    })),
  };

  for (const def of TOOL_DEFINITIONS) {
    const handler = handlers[def.name];
    if (!handler) continue;
    const off = ctx.tools.register({
      ...def,
      execute(args, exec) {
        return handler(args || {}, exec);
      },
    });
    ctx.effect(() => off);
  }

  // 面板只读入口（只读展示，写一律走工具 —— 角色变更要留可追溯的调用记录）。
  ctx.effect(() => ctx.connection.fetch.register({
    path: ROUTES.overview,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch() {
      const body = await withStore(async (kv) => {
        const summary = await roleSummary(kv);
        const holds = await listHolds(kv, { includeInactive: false });
        const violations = (await listViolations(kv)).slice(-10).reverse();
        // M3 起面板还要看见「谁在位、任务到哪一步、有哪些 pending 等人 commit」——
        // 看板工具 `roleflow_task_board`（本文件 :86）读的是同一个 `board()`，
        // 两处不能各算各的。（原注释指向 `tools/roleflow.js`，那个文件不存在。）
        const { positions, fills } = await positionBoard(kv, {});
        const b = await board(kv, {});
        return {
          ok: true, ...summary, holds, violations,
          positions, fills,
          tasks: b.tasks.slice(0, 20),
          pending: b.pending,
          queue: b.queue, // M4（AC-13）：身份面板按 askedHuman 聚合待答数读这里
        };
      });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  }), `${NS}: routes`);

  // ---- AC-9：拍板台的 GUI transport（5 条决策路由）------------------------------------
  // ★ 与工具面同一批 host 函数 + 同一 identityDeps（whoami→比对 askedFill→not_asked+审计），
  //   路由层零业务逻辑：只做 body 解析、withStore 归一、Response 包装。
  //   身份解析不到 ⇒ identity_unavailable；不一致 ⇒ not_asked（host 层已落审计行），
  //   绝不代批——这两条语义与 roleflow_commit 等工具逐字同源（M4 不回退）。
  const route = (routePath, handler) => {
    ctx.effect(() => ctx.connection.fetch.register({
      path: routePath,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        let body = {};
        try { body = await request.json(); } catch { body = {}; }
        try {
          const value = await withStore((kv) => handler(body || {}, kv));
          return new Response(JSON.stringify(value), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        } catch (error) {
          return new Response(JSON.stringify({ ok: false, error: { message: error.message } }), {
            status: 400,
            headers: { 'content-type': 'application/json' },
          });
        }
      },
    }), `${NS}: routes ${routePath}`);
  };

  /** 批准：与 roleflow_commit 同一分派（transfer ⇒ acceptTransfer，其余 ⇒ commitDecision）。 */
  route(ROUTES.commit, async (body, kv) => {
    const d = await getDecision(kv, body.decisionId);
    if (!d) {
      return {
        ok: false, rule: 'decision_not_found', why: '没有这条决策',
        error: '没有这条决策（decision_not_found）：先 roleflow_task_board 看 pending 里的 id',
      };
    }
    return d.type === 'transfer'
      ? acceptTransfer(kv, body, identityDeps)
      : commitDecision(kv, body, identityDeps);
  });

  /** 打回：回执 {ok, value, followup}——followup 明示续问成功（session）还是降级收件箱（reason）。 */
  route(ROUTES.reject, async (body, kv) => {
    const r = await rejectDecision(kv, body, identityDeps);
    if (!r || r.ok !== true) return r || { ok: false, rule: 'no_result', why: 'rejectDecision 无结果' };
    const followup = await rejectFollowup(kv, r);
    return {
      ok: true,
      value: r.decision || null,
      followup: followup || { ok: false, degraded: 'inbox', reason: '续问未产生结果（异常已被捕获）' },
    };
  });

  /** 原地再提交：更新同一记录（不新建提案），与 roleflow_decision_revise 同链。 */
  route(ROUTES.revise, (body, kv) => reviseDecision(kv, body, identityDeps));

  /** 关闭：仅 pending 可关，与 roleflow_decision_close 同链。 */
  route(ROUTES.close, (body, kv) => closeDecision(kv, body, identityDeps));

  /** 收件箱（只读）：与 roleflow_decision_inbox 同过滤口径。 */
  route(ROUTES.inbox, async (body, kv) => ({
    ok: true,
    items: await listInbox(kv, {
      humanId: body.human || null,
      askedFill: body.askedFill || null,
      undeliveredOnly: body.undeliveredOnly === true,
    }),
  }));
}
