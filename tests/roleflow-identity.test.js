/**
 * roleflow-identity（M0 身份层）的接缝测试。
 *
 * 为什么单开一个夹具而不用 tests/helpers/fake-ctx.js：那个夹具 import 了主插件的
 * apply，会顺带打开 content_company 的 kv unit；这里只需要身份层自己的接缝
 * （ctx.get('storage') / tools.register / connection.fetch.register / effect / logger）。
 *
 * 钉住三件事（都是实测踩过或验证不了的）：
 *   1) 面板路由的**可用形态**：methods:['POST'] + requestBody:'buffered'。
 *      实测：写成 methods:['GET']（无 requestBody）时面板打过来是 HTTP 400，
 *      请求根本不进 handler（同仓全 POST 的 content-company 路由正常）。
 *   2) whoami 的渠道匹配：`channels.filter((c) => matchChannel(p, c))` 必须显式传 person。
 *      实测踩过：写成 `.filter(matchChannel)` 时第二参是下标 ⇒ externalId 恒 undefined，
 *      明明已绑定却回 needsBinding。
 *   3) kv 打不开时路由返 503（不是 200 空表，也不是 400）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { apply as applyIdentity } from '../roleflow-identity/index.js';
import { ROUTES } from '../roleflow-identity/index.js';
import { PERSON_TABLE } from '../roleflow-identity/lib/descriptors.mjs';

function fakeKv() {
  const rows = new Map();
  return {
    async loadAll() {
      return { tables: new Map([[PERSON_TABLE, rows]]) };
    },
    async putRecord(table, id, record) {
      if (table !== PERSON_TABLE) throw new Error(`unknown table: ${table}`);
      rows.set(id, { ...record, id });
    },
    async removeRecord(table, id) {
      if (table === PERSON_TABLE) rows.delete(id);
    },
    closeCalls: 0,
    async close() { this.closeCalls += 1; },
  };
}

function makeIdentityCtx({ storage = true } = {}) {
  const kv = storage ? fakeKv() : null;
  const tools = new Map();
  const routes = new Map();
  const effects = [];
  const logs = [];

  const ctx = {
    get(name) {
      if (name !== 'storage') return null;
      if (!kv) return null;
      return {
        backend: {
          get(kind) {
            if (kind !== 'json') return null;
            return { kv: { open: async () => kv } };
          },
        },
      };
    },
    tools: {
      register(def) { tools.set(def.name, def); return () => tools.delete(def.name); },
    },
    connection: {
      fetch: {
        register(route) { routes.set(route.path, route); return () => routes.delete(route.path); },
      },
    },
    // 宿主语义：effect 注册即执行，返回值若是函数则为 disposer（dispose 时调用）。
    // 路由/工具的注册都走 effect，所以必须立即执行，否则 routes 为空（口径同 fake-ctx.js:101）。
    effect(fn) { const d = fn(); if (typeof d === 'function') effects.push(d); },
    logger: {
      info: (m) => logs.push(['info', String(m)]),
      warn: (m) => logs.push(['warn', String(m)]),
      error: (m) => logs.push(['error', String(m)]),
    },
  };

  const call = async (name, args = {}) => {
    const def = tools.get(name);
    if (!def) throw new Error(`tool not registered: ${name}`);
    return def.execute(args, {});
  };

  /** POST 形状（宿主只登记 POST 形态，见 tests/helpers/fake-ctx.js:125-130）。 */
  const post = async (routePath, body = {}) => {
    const route = routes.get(routePath);
    if (!route) throw new Error(`route not registered: ${routePath} (registered: ${[...routes.keys()].join(', ')})`);
    const res = await route.fetch({ json: async () => body });
    return { status: res.status, body: await res.json() };
  };

  const dispose = () => {
    for (const off of effects.splice(0)) {
      try { off(); } catch { /* 释放路径不该制造新故障 */ }
    }
  };

  return { ctx, kv, tools, routes, logs, call, post, dispose };
}

test('roleflow-identity M0：路由形态 / 工具写读 / whoami 命中 / 降级 503', async (t) => {
  await t.test('kv 不可用 ⇒ 面板路由 503（不是 200 空表）', async () => {
    const f = makeIdentityCtx({ storage: false });
    applyIdentity(f.ctx, {});
    const res = await f.post(ROUTES.persons);
    assert.equal(res.status, 503);
    assert.equal(res.body.ok, false);
    assert.deepEqual(res.body.persons, []);
    assert.match(res.body.error, /存储未就绪/);
    f.dispose();
  });

  await t.test('路由形态＝POST + buffered（写回 GET 会被宿主 400 拒）', () => {
    const f = makeIdentityCtx();
    applyIdentity(f.ctx, {});
    const route = f.routes.get(ROUTES.persons);
    assert.ok(route, 'persons 路由必须登记');
    assert.deepEqual(route.methods, ['POST']);
    assert.equal(route.requestBody, 'buffered');
    f.dispose();
  });

  await t.test('工具写 → 面板读：一行一人，渠道内嵌', async () => {
    const f = makeIdentityCtx();
    applyIdentity(f.ctx, {});

    const added = await f.call('roleflow_person_add', { name: '阿乔', roles: ['dev', 'qa'] });
    assert.equal(added.ok, true);
    assert.equal(added.person.name, '阿乔');
    assert.deepEqual(added.person.roles, ['dev', 'qa']);

    // 角色词表外的一律打回（五个固定，D4）
    const bad = await f.call('roleflow_person_add', { name: '路人', roles: ['boss'] });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /roles 至少要一个/);

    const bound = await f.call('roleflow_person_bind', {
      person: '阿乔', type: 'qq', externalId: '10001', sessionKey: 'bridge-A1',
    });
    assert.equal(bound.ok, true);

    // 同一渠道身份不能绑到第二个人（D10：身份没底就不认人）
    const second = await f.call('roleflow_person_add', { name: '别梦', roles: ['review'] });
    assert.equal(second.ok, true);
    const clash = await f.call('roleflow_person_bind', {
      person: '别梦', type: 'qq', externalId: '10001',
    });
    assert.equal(clash.ok, false);
    assert.match(clash.error, /已绑在/);

    const res = await f.post(ROUTES.persons);
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    const names = res.body.persons.map((p) => p.name).sort();
    assert.deepEqual(names, ['别梦', '阿乔']);
    const aqiao = res.body.persons.find((p) => p.name === '阿乔');
    assert.deepEqual(aqiao.channels.map((c) => `${c.type}:${c.externalId}`), ['qq:10001']);
    f.dispose();
  });

  await t.test('whoami：已绑的渠道必须命中（钉住 .filter(matchChannel) 那个坑）', async () => {
    const f = makeIdentityCtx();
    applyIdentity(f.ctx, {});
    await f.call('roleflow_person_add', { name: '阿乔', roles: ['dev'] });
    await f.call('roleflow_person_bind', { person: '阿乔', type: 'qq', externalId: '10002' });

    const hit = await f.call('roleflow_whoami', { type: 'qq', externalId: '10002' });
    assert.equal(hit.ok, true);
    assert.equal(hit.matched, true, '已绑定却回 needsBinding = 老坑复发');
    assert.equal(hit.person.name, '阿乔');

    const miss = await f.call('roleflow_whoami', { type: 'qq', externalId: 'nobody' });
    assert.equal(miss.matched, false);
    assert.equal(miss.needsBinding, true, '认不出绝不猜人');
    f.dispose();
  });
});
