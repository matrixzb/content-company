/**
 * roleflow — 角色层 + 岗位层 + 任务状态机（M2 角色/SOA；M3 Position/PositionFill
 * + 任务卡两段式 claim/advance/transfer + commit）。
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
} from './lib/store.mjs';
import {
  grantPosition, revokePosition, positionBoard,
  createTask, claimTask, advanceTask, transferTask, commitDecision, acceptTransfer, board, checkPermission,
} from './lib/host.mjs';

// Cordis 服务注入声明（缺了它 entry 激活会抛「cannot get property "tools" without inject」）。
// 服务集对齐同仓已激活的 roleflow-identity/index.js:20；本包实际用到：
//   tools（:109 ctx.tools.register）、connection（:119 ctx.connection.fetch.register）、
//   storage（lib/store.mjs:58 ctx.get('storage')）+ 其 json 后端。
export const inject = ['tools', 'storage', 'storage.backend.json', 'connection'];

export const ROUTES = { overview: '/api/roleflow/overview' };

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
    roleflow_task_claim: (a) => withStore((kv) => claimTask(kv, a)),
    roleflow_task_advance: (a) => withStore((kv) => advanceTask(kv, a)),
    roleflow_task_transfer: (a) => withStore((kv) => transferTask(kv, a)),
    // board() 只回 {tasks,pending}；输出 schema 还要求 ok（descriptors required:[ok,tasks,pending]）。
    // 漏 ok 会被 DSH 判 invalid output（missing required property value.ok）——同 role_list/soa_violations 在 handler 补 ok 的写法。
    roleflow_task_board: (a) => withStore(async (kv) => ({
      ok: true,
      ...(await board(kv, {
        kind: a.kind || null, status: a.status || null, space: a.space || null,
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
      const { getDecision } = await import('./lib/store.mjs');
      const d = await getDecision(kv, a.decisionId);
      if (!d) return { ok: false, error: '没有这条决策（decision_not_found）：先 roleflow_task_board 看 pending 里的 id' };
      return d.type === 'transfer' ? acceptTransfer(kv, a) : commitDecision(kv, a);
    }),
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
        };
      });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  }), `${NS}: routes`);
}
