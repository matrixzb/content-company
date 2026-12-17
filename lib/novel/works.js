/**
 * content-company — novel 作品定位层（P2 内收，取代 dsh-novel-workbench 的全局单作品模型）。
 *
 * WB 用 server/context.js 的 createContext 维护一个全局「当前作品」
 * （cfg.projectDir 显式指定，否则从候选目录向上探测 W.detectProject，结果缓存 30 秒），
 * 是单作品假设。company 天然多作品：每个 novel 动作都带 work（= works 行 id），
 * 这里按 work 解析出 projectDir，不再有全局「当前作品」态，也没有 book.switch。
 *
 * projectDir 解析优先级（设计稿 docs/P2-design.md §2.2）：
 *   1. works 行的 projectDir 字段（works/create 时可显式指定，index.js:1504）；
 *   2. 空则回落 resolveWorkDir(cfg.worksRoot, workId)（= worksRoot/<workId>，
 *      自带保留名 / 单级目录名 / 路径逃逸校验，lib/tools.js:890；允许目录暂缺）。
 */
import { resolveWorkDir } from '../tools.js';
import { loadAll } from '../store.js';
import { stateDirOf } from './core/workspace.js';

/**
 * 解析某作品的正文根目录。
 * @param {{ store?: object|null, cfg?: object }} deps  路由闭包注入的 {store, cfg}
 * @param {string} workId  作品 id（works 行 id）
 * @returns {Promise<string>} projectDir（绝对路径）
 */
export async function resolveNovelDir(deps, workId) {
  const id = String(workId ?? '').trim();
  if (id === '') throw new Error('novel: work is required（novel 动作必须带 work）');
  let configured = '';
  const store = deps && deps.store;
  if (store) {
    try {
      const snap = await loadAll(store);
      const row = (snap.works || []).find((w) => w && w.id === id);
      if (row && typeof row.projectDir === 'string' && row.projectDir.trim() !== '') {
        configured = row.projectDir.trim();
      }
    } catch {
      /* store 读不到（降级只读 / 尚未就绪）就走回落，不阻断 */
    }
  }
  if (configured !== '') return configured;
  const worksRoot = String((deps && deps.cfg && deps.cfg.worksRoot) || '');
  return resolveWorkDir(worksRoot, id);
}

/**
 * novel 上下文：{projectDir, stateDir, config}。
 * config 取 cfg.novel（缺省空对象）——后续 Phase 的模型路由 / 抽卡目录等从这里读。
 */
export async function novelCx(deps, workId) {
  const projectDir = await resolveNovelDir(deps, workId);
  const config = (deps && deps.cfg && deps.cfg.novel) || {};
  return { projectDir, stateDir: stateDirOf(projectDir), config };
}
