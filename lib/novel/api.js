/**
 * content-company — novel 动作分发（P2 内收，裁定 D8：单端点 + body.a 分发）。
 *
 * 路由：POST /api/content-company/novel/api（index.js 挂载），body = {a, ...params, work}。
 * 路由外壳负责 {ok:true,value} / {ok:false,error} 包装（index.js:828 的 route()），
 * 这里只抛 Error，由外壳转 400。
 *
 * Phase 0 骨架：只实现 state（读作品看板骨架），打通 works.js → core → route 全链路。
 * 后续 Phase 逐簇补动作：插图链 portraits（Phase 1）、章节看板（Phase 2）、
 * 候选稿抽卡、成品书库。动作表 ACTIONS 是唯一分发点。
 */
import { readWorkspace } from './core/workspace.js';
import { novelCx } from './works.js';

/** 动作表：a → handler(body, deps)。Phase 0 只挂 state。 */
const ACTIONS = {
  state: novelState,
};

/**
 * novel 动作入口。
 * @param {object} body  {a, work, ...}
 * @param {{ store?: object|null, cfg?: object }} deps  路由闭包注入
 */
export async function novelApi(body, deps) {
  const b = body || {};
  const a = String(b.a || '');
  const handler = Object.prototype.hasOwnProperty.call(ACTIONS, a) ? ACTIONS[a] : undefined;
  if (!handler) throw new Error(`novel: unknown action "${a}"`);
  return handler(b, deps);
}

/** 作品看板骨架：解析正文根 + 读章节/汇总（WB core workspace.readWorkspace，零宿主绑定）。 */
async function novelState(body, deps) {
  const cx = await novelCx(deps, body.work);
  const workspace = await readWorkspace(cx.projectDir);
  return {
    work: String(body.work || ''),
    projectDir: cx.projectDir,
    stateDir: cx.stateDir,
    workspace,
  };
}
