/**
 * roleflow/lib/identity.mjs — 跨包只读身份适配（M4 决策队列 · T3）。
 *
 * D19 口径：roleflow 对身份层**只读**——动态 import roleflow-identity/lib/host.mjs，
 * 复用其 openStore（模块级 sharedHandle+refCount ⇒ 同进程单 handle，不会双开；
 * 开发期验证项 V2 确认宿主加载下确为同一实例）与 whoami/listPersons（V3 已核：三者均导出）。
 * 不共表：persons 留在 `roleflow_person` 单元，roleflow 绝不写它。
 *
 * ★ fail-closed（anti-goal 1：批准绑定不能形同虚设）：
 *   模块加载失败 / ctx 缺失 / 存储不可用 / 依赖成员缺失 / 未先加载 / whoami 抛错
 *   ⇒ 一律 { ok:false, rule:'identity_unavailable' }，绝不降级放行。
 *   whoami 明确未绑定 ⇒ { ok:false, rule:'not_bound' }。
 *   whoami 多命中（ambiguous，渠道身份撞了）⇒ 契约的 rule 只有两值，归入
 *   identity_unavailable 并带 ambiguous:true + candidates（绑定存在但解析不出唯一人，
 *   标 not_bound 会误导审计去查不存在的「缺绑定」）。
 *
 * ★ 用法（index.js 装配，懒加载口径同 index.js:38-43 的 storePromise——
 *   apply 阶段 await storage 会死锁，故只可在 handler 内触发）：
 *     import { loadIdentityHost, resolvePerson, channelsForPerson } from './lib/identity.mjs';
 *     // 第一个需要身份的 handler 里：
 *     await loadIdentityHost(ctx);            // 幂等：并发/重复调用共享同一 promise
 *     // 注入 host 函数第三参 deps：
 *     const deps = { resolveIdentity: (args) => resolvePerson(args) };
 *     // notify.mjs 通道解析同理：await loadIdentityHost(ctx) 后 channelsForPerson(humanId)。
 *   未先 loadIdentityHost(ctx) 就调 resolvePerson/channelsForPerson ⇒ fail-closed。
 */

/** 跨包相对路径：roleflow/lib/ → 仓库根 → roleflow-identity/lib/host.mjs */
const IDENTITY_HOST_PATH = '../../roleflow-identity/lib/host.mjs';

/** 加载结果缓存（promise 形态 ⇒ 并发调用只加载一次；失败也缓存，口径同 index.js storePromise）。 */
let loadPromise = null;

async function doLoad(ctx) {
  if (!ctx || typeof ctx.get !== 'function') {
    return { ok: false, rule: 'identity_unavailable', error: 'ctx 缺失：loadIdentityHost(ctx) 需要 cordis 上下文（openStore 靠 ctx.get(\'storage\')）' };
  }
  let host;
  try {
    host = await import(IDENTITY_HOST_PATH);
  } catch (error) {
    return { ok: false, rule: 'identity_unavailable', error: `identity 模块加载失败：${error && error.message ? error.message : error}` };
  }
  // V3 前置核对：三个依赖成员缺一不可（openStore 开单元、whoami 判身份、listPersons 读渠道）。
  if (!host || typeof host.openStore !== 'function' || typeof host.whoami !== 'function' || typeof host.listPersons !== 'function') {
    return { ok: false, rule: 'identity_unavailable', error: 'identity host 缺少 openStore/whoami/listPersons 导出' };
  }
  try {
    const { store, error } = await host.openStore(ctx);
    if (!store) {
      return { ok: false, rule: 'identity_unavailable', error: error || 'identity 存储单元不可用' };
    }
    return { ok: true, host, store };
  } catch (error) {
    return { ok: false, rule: 'identity_unavailable', error: `identity 存储打开失败：${error && error.message ? error.message : error}` };
  }
}

/**
 * 动态 import 身份宿主并打开其存储单元（幂等、并发安全）。
 * @param {object} ctx cordis 上下文（须有 ctx.get('storage')）
 * @returns {Promise<{ok:true,host:object,store:object}|{ok:false,rule:'identity_unavailable',error:string}>}
 */
export function loadIdentityHost(ctx) {
  if (!loadPromise) loadPromise = doLoad(ctx);
  return loadPromise;
}

/** 内部：取已加载状态；未加载/加载失败 ⇒ null（调用方据此 fail-closed）。 */
async function loadedState() {
  if (!loadPromise) return null;
  const st = await loadPromise;
  return st && st.ok ? st : null;
}

/**
 * 会话身份解析（TECHNICAL §2.1 步 2）：{sessionKey} 或 {type,externalId} → person。
 * 解析不到一律拒绝：缺身份参数 / 模块不可用 / whoami 抛错 ⇒ identity_unavailable；
 * whoami 明确未绑定 ⇒ not_bound；多命中 ⇒ identity_unavailable + ambiguous:true。
 * @param {{sessionKey?:string, type?:string, externalId?:string}} args
 * @returns {Promise<{ok:true,person:{id:string,name:string,roles:string[]}}|{ok:false,rule:'identity_unavailable'|'not_bound',error:string,ambiguous?:boolean,candidates?:Array}>}
 */
export async function resolvePerson(args = {}) {
  const st = await loadedState();
  if (!st) {
    return { ok: false, rule: 'identity_unavailable', error: 'identity 未加载或不可用：先调 loadIdentityHost(ctx)' };
  }
  const sessionKey = args && args.sessionKey ? String(args.sessionKey).trim() : '';
  const type = args && args.type ? String(args.type).trim() : '';
  const externalId = args && args.externalId ? String(args.externalId).trim() : '';
  if (!sessionKey && !(type && externalId)) {
    // 缺身份参数：与「模块不可用」同归 identity_unavailable（TECHNICAL §2.1 步 2）。
    return { ok: false, rule: 'identity_unavailable', error: '缺身份参数：需 sessionKey 或 type+externalId 之一' };
  }
  let res;
  try {
    res = await st.host.whoami(st.store, { sessionKey, type, externalId });
  } catch (error) {
    return { ok: false, rule: 'identity_unavailable', error: `whoami 抛错：${error && error.message ? error.message : error}` };
  }
  if (!res || res.ok === false) {
    // 防御兜底：whoami 对空参回 ok:false——上面参数检查已拦，这里只防宿主行为变化。
    return { ok: false, rule: 'identity_unavailable', error: (res && res.error) || 'whoami 不可用' };
  }
  if (res.matched && res.person) {
    return { ok: true, person: res.person };
  }
  if (res.needsBinding) {
    return { ok: false, rule: 'not_bound', error: res.reason || '没有这条渠道身份的绑定记录' };
  }
  if (res.ambiguous) {
    return {
      ok: false, rule: 'identity_unavailable', ambiguous: true, candidates: res.candidates || [],
      error: `身份解析多命中，无法唯一确定（fail-closed）：${res.reason || ''}`,
    };
  }
  // 其余未匹配形态（理论上 whoami 不产出）：一律按不可解析拒绝，不猜人。
  return { ok: false, rule: 'not_bound', error: res.reason || '身份不可解析' };
}

/**
 * 人的已绑定会话通道（TECHNICAL §2.4 步 1：askedFill→humanId→sessionKey 列表）。
 * 只读 persons 行内嵌 channels，只取非空 sessionKey、去重、按绑定顺序。
 * ★ 任何失败（未加载/存储不可用/人不存在/无会话绑定）一律回 []——
 *   空列表 = 不推会话（AC-7「未验证绑定不投递」），由 notify.mjs 落 inbox 记 skipped，
 *   绝不抛错、绝不猜通道（anti-goal 5 的投递侧由 notify 兜底，这里只保证安全方向）。
 * @param {string} personId
 * @returns {Promise<string[]>}
 */
export async function channelsForPerson(personId) {
  const st = await loadedState();
  if (!st) return [];
  const key = String(personId || '').trim();
  if (!key) return [];
  try {
    const persons = await st.host.listPersons(st.store);
    const person = (persons || []).find((p) => p && p.id === key);
    if (!person) return [];
    const keys = [];
    for (const c of (person.channels || [])) {
      const sk = c && c.sessionKey ? String(c.sessionKey).trim() : '';
      if (sk && !keys.includes(sk)) keys.push(sk);
    }
    return keys;
  } catch {
    return [];
  }
}