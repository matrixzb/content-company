/**
 * 可复用的 fake-ctx 夹具（零依赖，node:test 直接跑）。
 *
 * 为什么要自己造 ctx：本插件不导出可单测的内部函数集合，行为全部挂在
 * ctx.tools.register 的 handler 上；宿主真实 ctx 在测试里拿不到（要 kv unit、
 * storage 服务、slots 挂载）。所以这里只实现 index.js 真正用到的那几个 seam：
 *   ctx.get('storage')            → storage.backend.get('json').kv.open(...)
 *   ctx.tools.register({name,execute}) → 收进 Map，测试用 call(name,args) 调
 *   ctx.effect(fn)                → 收进数组，dispose() 时依次 await
 *   ctx.connection.fetch.register → 收进 Map，routes.get(path) 可拿来打 HTTP 形状
 *   ctx.logger.{info,warn,error}  → 静音收集进 logs
 * 存储用内存 Map 模拟（lib/store.js 的 rowsOf 接受 Map/Array/对象三种形态，
 * 见 lib/store.js:18-24；这里给 Map，最接近真实 kv per-record）。
 *
 * ⚠ 已知约束：lib/store.js 用模块级 sharedHandle + refCount（lib/store.js:35-37），
 * 同一进程内多次 apply() 会复用同一个 handle。故夹具提供 dispose()（跑 effect
 * disposer → releaseStore → 计数归零才 close）。每个测试文件请只开一个 ctx，
 * 或成对 dispose；node --test 默认每个文件一个进程，跨文件天然隔离。
 *
 * 签名（稳定契约，别的测试文件按它写）：
 *   makeFakeCtx({ seatsRoot, worksRoot, knowledgeRoot, config, seed })
 *     seed = { works:[row…], handoffs:[row…], stage_log:[row…], knowledge_index:[row…] }
 *   → { ctx, call(name,args), tools, routes, logs, rows, seedRow(table,row),
 *       seedHandoff({work,stage,…}), seedWork({id,line,stage,…}), snapshot(), dispose(), dirs }
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { apply } from '../../index.js';
import { TABLES } from '../../lib/store.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PKG_DIR = path.resolve(HERE, '..', '..');
export const SEATS_DIR = path.join(PKG_DIR, 'seats');
/** 三个新岗的契约夹具（不是 seats/ 里的真文件；seats/ 归另一名成员）。 */
export const FIXTURE_SEATS_DIR = path.join(PKG_DIR, 'tests', 'fixtures', 'seats');

// 裁定 D17 的署名双键：既有测试的**调用处**统一补这两个参数（断言一律不动）。
// 值刻意写成"具体的人名 + 会话标识"，因为 on_behalf_of 填保留词会被硬门打回（见 lib/attribution.js）。
// 需要测硬门本身（缺键 / 保留词）的用例请显式传自己的值，别用这个常量。
export const SIG = { on_behalf_of: '鱼', session_key: 'sess-regression' };

export function mkTmp(prefix = 'cc-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function makeFakeCtx({ seatsRoot, worksRoot, knowledgeRoot, config = {}, seed = {} } = {}) {
  const worksDir = worksRoot || mkTmp('cc-works-');
  const knowledgeDir = knowledgeRoot ?? path.join(PKG_DIR, 'knowledge');
  const seats = seatsRoot || SEATS_DIR;

  const rows = new Map(TABLES.map((t) => [t, new Map()]));
  for (const [table, list] of Object.entries(seed)) {
    if (!rows.has(table)) throw new Error(`seed unknown table: ${table}`);
    for (const row of list || []) rows.get(table).set(row.id, { ...row });
  }

  const kvStore = {
    async loadAll() { return { tables: rows }; },
    async putRecord(table, id, record) {
      if (!TABLES.includes(table)) throw new Error(`unknown table: ${table}`);
      // 镜像真宿主：存储键必须 path-safe（漏包 safeKey 的回归当场红，见 lib/store.js safeKey）。
      if (!/^[A-Za-z0-9_-]+$/.test(String(id))) throw new Error(`per-record key '${id}' is not path-safe (must match /^[a-zA-Z0-9_-]+$/)`);
      rows.get(table).set(id, { ...record });
    },
    async removeRecord(table, id) { rows.get(table)?.delete(id); },
    closeCalls: 0,
    async close() { this.closeCalls += 1; },
  };

  const tools = new Map();
  const routes = new Map();
  const effects = [];
  const logs = [];

  const ctx = {
    get(name) {
      if (name === 'storage') {
        return {
          backend: {
            get(kind) {
              if (kind !== 'json') return null;
              return { kv: { open: async () => kvStore } };
            },
          },
        };
      }
      return undefined;
    },
    tools: {
      register(def) {
        tools.set(def.name, def);
        return () => tools.delete(def.name);
      },
    },
    connection: {
      fetch: {
        register(route) {
          routes.set(route.path, route);
          return () => routes.delete(route.path);
        },
      },
    },
    // 宿主语义：effect 注册即执行，返回值若是函数则为 disposer（dispose 时调用）。
    // 路由/工具的注册都走 effect，所以必须立即执行，否则 routes 为空。
    effect(fn) { const d = fn(); if (typeof d === 'function') effects.push(d); },
    logger: {
      info: (m) => logs.push(['info', m]),
      warn: (m) => logs.push(['warn', m]),
      error: (m) => logs.push(['error', m]),
    },
  };

  const cfg = {
    worksRoot: worksDir,
    knowledgeRoot: knowledgeDir,
    seatsRoot: seats,
    ...config,
  };

  const disposeFn = apply(ctx, cfg);

  async function call(name, args = {}) {
    const def = tools.get(name);
    if (!def) throw new Error(`tool not registered: ${name} (registered: ${[...tools.keys()].join(', ')})`);
    return def.execute(args, {});
  }

  async function post(routePath, body = {}) {
    const route = routes.get(routePath);
    if (!route) throw new Error(`route not registered: ${routePath} (registered: ${[...routes.keys()].join(', ')})`);
    const res = await route.fetch({ json: async () => body });
    return { status: res.status, body: await res.json() };
  }

  return {
    ctx,
    tools,
    routes,
    logs,
    kvStore,
    /**
     * 等启动归位跑完再读快照。apply() 里的 boot（open store → restore()，index.js:103/112）
     * 是异步的，而路由 handler 内部才 `await initialized`；所以「POST 之前读 snapshot」
     * 会读到 restore 之前的旧值（seed 的 busy），POST 之后就变成 interrupted —— 看着像
     * 被拒的调用改了席位，其实是夹具抢跑。任何要断言「这次调用没有副作用」的用例，
     * 取基线之前先 await ready()。
     */
    async ready() { await post('/api/content-company/log'); },
    dirs: { worksRoot: worksDir, knowledgeRoot: knowledgeDir, seatsRoot: seats },
    call,
    post,
    seedRow(table, row) { rows.get(table).set(row.id, { ...row }); return row; },
    seedHandoff({ work, stage, completedAt = new Date().toISOString(), gate, id = `${work}-${stage}`, ...rest }) {
      return this.seedRow('handoffs', { id, work, stage, completedAt, ...(gate ? { gate } : {}), ...rest });
    },
    seedWork({ id, line = 'novel', stage, ...rest }) {
      return this.seedRow('works', { id, workId: id, line, ...(stage ? { stage } : {}), ...rest });
    },
    snapshot() {
      const out = {};
      for (const t of TABLES) out[t] = [...rows.get(t).values()];
      return out;
    },
    async dispose() {
      for (const fn of effects.splice(0).reverse()) await fn();
      if (typeof disposeFn === 'function') await disposeFn();
    },
  };
}
