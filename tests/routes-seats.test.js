/**
 * GET/POST /api/content-company/seats —— 席位注册表清单路由契约（2026-12-20）。
 *
 * 这组测试钉住四件事：
 *   S1 注册面：GET+POST 双方法（客户端 callGet 先 GET、call() 走 POST）、buffered 请求体；
 *   S2 GET 无请求体：真宿主 GET 没有 body，request.json() 会 reject——路由必须容住并回 200 双层信封；
 *   S3 正面路径（真 seats/）：{id,name,persona} 三元组全 string、id 唯一、与 loadSeats 的 slug 集合一致、
 *      persona ≤501 字（500+省略号）且等于 notes 或其截断；条数不写死（seats/ 归席位维护者增删）；
 *   S4 降级：seats 目录缺失 → {seats:[],total:0}+errors；目录运行期不可读 → 路由 catch 成空表，一律 200 不 500。
 *
 * 夹具约束（helpers/fake-ctx.js 头注）：lib/store.js 模块级 sharedHandle——每个测试自开自 dispose，
 * 顺序执行（node --test 文件内默认串行），与 seats-release.test.js 同款。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeFakeCtx, mkTmp, SEATS_DIR } from './helpers/fake-ctx.js';
import { loadSeats } from '../lib/tools.js';

const SEATS_ROUTE = '/api/content-company/seats';

/** 合法最小席位（normalizeSeat 必填：slug/name/kind/stage；tool 岗免 expert_source；stage 须在 STAGES 并集内）。 */
function writeSeat(dir, slug, notes) {
  fs.writeFileSync(path.join(dir, `${slug}.json`), JSON.stringify({
    slug, name: `席位-${slug}`, kind: 'tool', stage: 'publish', tools_allow: [], notes,
  }));
}

test('S1 注册面：GET+POST 双方法、buffered 请求体', () => {
  const h = makeFakeCtx();
  const route = h.routes.get(SEATS_ROUTE);
  assert.ok(route, `路由未注册：${SEATS_ROUTE}`);
  assert.deepEqual(route.methods, ['GET', 'POST'], '聊天壳走 callGet（GET 优先），旧 call() 走 POST——双方法都要在');
  assert.equal(route.requestBody, 'buffered');
  return h.dispose();
});

test('S2 GET 无请求体：json() reject 被容住，回 200 双层信封', async () => {
  const h = makeFakeCtx();
  const route = h.routes.get(SEATS_ROUTE);
  // 真宿主 GET 没有 body：request.json() 以 SyntaxError reject；route 助手 catch 后回退 {}。
  const res = await route.fetch({ json: async () => { throw new SyntaxError('Unexpected end of JSON input'); } });
  assert.equal(res.status, 200, 'GET 无 body 不得变成 400/500');
  const body = await res.json();
  assert.equal(body.ok, true, '外层信封（route 助手）');
  assert.equal(body.value.ok, true, '内层业务层（房内风格，与 discussions* 一致）');
  assert.ok(Array.isArray(body.value.seats));
  await h.dispose();
});

test('S3 正面路径（真 seats/）：三元组形状、id 唯一、与 loadSeats 一致、persona 截断口径', async () => {
  const h = makeFakeCtx();
  await h.ready();
  const res = await h.post(SEATS_ROUTE, {});
  assert.equal(res.status, 200);
  const v = res.body.value;
  assert.equal(v.ok, true);
  const expected = loadSeats(SEATS_DIR);
  assert.ok(v.seats.length > 0, '真 seats/ 应有席位（当前 38，但不断言具体数——seats/ 归席位维护者）');
  assert.equal(v.seats.length, expected.seats.length, '条数应与 loadSeats(seatsRoot) 一致');
  assert.equal(v.total, v.seats.length);
  const ids = v.seats.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, '席位 id 应唯一');
  assert.deepEqual([...ids].sort(), expected.seats.map((s) => s.slug).sort(), 'id 集合 = loadSeats 的 slug 集合');
  for (const seat of v.seats) {
    assert.equal(typeof seat.id, 'string');
    assert.equal(typeof seat.name, 'string');
    assert.equal(typeof seat.persona, 'string');
    assert.ok(seat.id && seat.name, `id/name 不得为空：${seat.id}`);
    assert.ok(seat.persona.length <= 501, `persona 应 ≤501 字（500+省略号）：${seat.id} 实得 ${seat.persona.length}`);
    const src = expected.seats.find((s) => s.slug === seat.id);
    const notes = String(src.notes || '');
    const want = notes.length > 500 ? `${notes.slice(0, 500)}…` : notes;
    assert.equal(seat.persona, want, `persona 应等于 notes（>500 截断）：${seat.id}`);
  }
  await h.dispose();
});

test('S4a seats 目录缺失：降级 {seats:[],total:0}，errors 非空，不 500', async () => {
  const ghost = path.join(mkTmp('cc-seats-ghost-'), 'does-not-exist');
  const h = makeFakeCtx({ seatsRoot: ghost });
  await h.ready();
  const res = await h.post(SEATS_ROUTE, {});
  assert.equal(res.status, 200, '目录缺失不是错误，是降级');
  const v = res.body.value;
  assert.equal(v.ok, true);
  assert.deepEqual(v.seats, []);
  assert.equal(v.total, 0);
  assert.ok(Array.isArray(v.seatLoadErrors) && v.seatLoadErrors.length > 0, 'errors 应说明目录缺失');
  assert.match(v.seatLoadErrors[0], /seats dir missing/);
  await h.dispose();
});

test('S4b seats 目录运行期不可读：路由 catch 成空表，仍 200 不 500', async () => {
  const dir = mkTmp('cc-seats-live-');
  writeSeat(dir, 'solo-tool', '测试席：运行期降级用。');
  const h = makeFakeCtx({ seatsRoot: dir });
  await h.ready();
  const before = await h.post(SEATS_ROUTE, {});
  assert.equal(before.body.value.total, 1, '换成文件前应读到 1 席（boot 已过关，只有路由级兜底能接住运行期故障）');
  // 整个目录换成普通文件 ⇒ readdirSync 抛（ENOTDIR）——loadSeats 内部不 catch，路由必须接住。
  fs.rmSync(dir, { recursive: true });
  fs.writeFileSync(dir, 'not-a-directory');
  const after = await h.post(SEATS_ROUTE, {});
  assert.equal(after.status, 200, '读失败也要 200 空表，不得 400/500');
  const v = after.body.value;
  assert.equal(v.ok, true);
  assert.deepEqual(v.seats, []);
  assert.equal(v.total, 0);
  assert.ok(v.seatLoadErrors.some((e) => /unreadable/.test(e)), 'errors 应标明目录不可读');
  await h.dispose();
});

test('S5 persona 截断：>500 字切到 500+省略号（共 501），短 notes 原样', async () => {
  const dir = mkTmp('cc-seats-trunc-');
  const long = '长文。'.repeat(200); // 800 字
  writeSeat(dir, 'long-tool', long);
  writeSeat(dir, 'short-tool', '短。');
  const h = makeFakeCtx({ seatsRoot: dir });
  await h.ready();
  const res = await h.post(SEATS_ROUTE, {});
  const v = res.body.value;
  assert.equal(v.total, 2);
  const byId = Object.fromEntries(v.seats.map((s) => [s.id, s]));
  assert.equal(byId['long-tool'].persona.length, 501, '500 字 + 省略号');
  assert.equal(byId['long-tool'].persona, `${long.slice(0, 500)}…`);
  assert.equal(byId['short-tool'].persona, '短。', '≤500 字原样透传');
  await h.dispose();
});