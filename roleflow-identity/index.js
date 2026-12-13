/**
 * roleflow-identity — 第一期 M0：只做身份层（Person + 渠道绑定 + whoami + 只读面板）。
 *
 * 口径来源：docs/PLAN-ROLEFLOW-PLUGIN.md `:281`（M0 范围）、`:316`（骨架与存储单元）、
 *   content-company-ledger-memory/decisions/D4.md（角色五个：开发/测试/审查/验收/质量闸）、
 *   D10.md（身份没底就不认人 —— 体现在 roleflow_whoami 的 needsBinding）。
 * 形态与存储纪律借同仓已跑通的 content-company/index.js（见 lib/host.mjs 注释）。
 *
 * ★ 刻意不导出 Config：宿主把导出的 Config 当 schemastery/zod schema，普通对象会让 entry
 *   激活失败（content-company/index.js:43-49 实测 `… reading 'validate'`）。
 *   配置走 cordis.patch.yml 的 config + apply(ctx, config)（M0 无必填配置，故不读不写）。
 */

import { TOOL_DEFINITIONS, TOOL_NAMES, NS } from './lib/descriptors.mjs';
import {
  openStore, releaseStore, listPersons, addPerson, bindChannel, whoami,
  updatePerson, unbindChannel, deletePerson,
} from './lib/host.mjs';

export const inject = ['tools', 'storage', 'storage.backend.json', 'connection'];

/** 只读路由：面板用它列 Person（一行一人：角色 + 已绑渠道）。写只走工具，面板不改数据。 */
export const ROUTES = { persons: '/api/roleflow-identity/persons' };

export function apply(ctx, config = {}) {
  const cfg = config || {};
  if (cfg.enabled === false) return; // 关了就整包不装：不注册工具、不接存储

  let storePromise = null;
  const store = () => {
    if (!storePromise) storePromise = openStore(ctx);
    return storePromise;
  };
  ctx.effect(() => () => { storePromise = null; releaseStore(); });

  const withStore = (fn) => async (args, exec) => {
    const { store: kv, error } = await store();
    if (!kv) return { ok: false, error: `存储未就绪：${error}` };
    return fn(kv, args || {});
  };

  const handlers = {
    roleflow_person_add: withStore(async (kv, args) => addPerson(kv, args)),
    roleflow_person_bind: withStore(async (kv, args) => bindChannel(kv, args)),
    roleflow_whoami: withStore(async (kv, args) => whoami(kv, args)),
    // M1 补的三个：改身份 / 摘一条渠道 / 删一个人（带 confirm 防误删）。
    // 仍然只写身份层，不建任务、不改阶段、不碰 content-company 的五张表。
    roleflow_person_update: withStore(async (kv, args) => updatePerson(kv, args)),
    roleflow_person_unbind: withStore(async (kv, args) => unbindChannel(kv, args)),
    roleflow_person_delete: withStore(async (kv, args) => deletePerson(kv, args)),
  };
  for (const name of TOOL_NAMES) {
    if (!handlers[name]) ctx.logger?.error?.(`${NS}: 工具 ${name} 缺实现`);
  }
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

  // 形态必须与本仓跑通的写法一致（对照 content-company/index.js:693-714 的 route() 助手）：
  // methods:['POST'] + requestBody:'buffered' + 返回 new Response(JSON.stringify(...))。
  // 实测踩坑：这里原来写 methods:['GET']（无 requestBody），面板打过来是 HTTP 400，
  // 请求根本没进 handler（同仓全 POST 的 content-company 路由正常）。GET 不登记 ⇒ 400。
  ctx.effect(() => ctx.connection.fetch.register({
    path: ROUTES.persons,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      let body = {};
      try { body = await request?.json?.() ?? {}; } catch { body = {}; }
      const { store: kv, error } = await store();
      if (!kv) {
        return new Response(JSON.stringify({ ok: false, error: `存储未就绪：${error}`, persons: [] }), {
          status: 503, headers: { 'content-type': 'application/json' },
        });
      }
      const persons = await listPersons(kv);
      return new Response(JSON.stringify({
        ok: true,
        persons: persons.map((p) => ({
          id: p.id, name: p.name, roles: p.roles || [],
          channels: (p.channels || []).map((c) => ({
            type: c.type, externalId: c.externalId, sessionKey: c.sessionKey || null,
          })),
          createdAt: p.createdAt || null, updatedAt: p.updatedAt || null,
        })),
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  }));

  ctx.logger?.info?.(`${NS}: M0 身份层已挂载（${TOOL_NAMES.join(', ')} + 只读面板路由）`);
}
