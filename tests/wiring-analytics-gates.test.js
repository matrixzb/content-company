/**
 * 接线测试：读数路由（/analytics/*）与 B7 闸证据（/gates 的 gateEvidence）。
 *
 * 为什么单开一个文件：lib/analytics.js、lib/gate-evidence.js 各自的单元测试只测纯函数，
 * 测不到「路由真的注册上了 + 参数校验挡住了瞎猜 + 没把 T8 原有形状冲掉」这三件事——
 * 而这三件事恰恰是上一轮翻车的地方（面板按钮点了没反应，报错文案把载荷错伪装成路由缺席，
 * 见 lessons/L2.md）。所以这里打的是 HTTP 形状，不是函数调用。
 *
 * 判的几件事：
 *   ① 路由名：/analytics/gaps、/analytics/series、/analytics/digest、/analytics/daily 都注册了
 *      （别名与主名共用实现，两处口径不会漂移）。
 *   ② 空台账不炸：gaps 给 items:[] + 中文 reason；daily 给空 units；都不 return 0 冒充有数。
 *   ③ 参数不合法一律 refused（中文说明），绝不落到 400 的 error 通道——看板要能读懂的原因。
 *   ④ /gates 带上 gateEvidence（B7），且 artifacts / artifactsScope / artifactsNote 三个旧 key 不丢
 *      （client/views/gates.js 宽容取法 ⇒ 加字段零破坏）。
 *   ⑤ B7 与 artifacts 用的是同一套读盘口径（注入 seatArtifactRow，公司侧不写第二份对照）。
 *
 * 跑法：node --test tests/wiring-analytics-gates.test.js
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { makeFakeCtx, SEATS_DIR, mkTmp } from './helpers/fake-ctx.js';

const ANALYTICS_ROUTES = [
  '/api/content-company/analytics/gaps',
  '/api/content-company/analytics/series',
  '/api/content-company/analytics/digest',
  '/api/content-company/analytics/daily',
];

test('W-1 路由都注册上了（名字写错当场就红）', async () => {
  const f = makeFakeCtx({});
  for (const p of ANALYTICS_ROUTES) {
    assert.ok(f.routes.has(p), `缺路由 ${p}；已注册：${[...f.routes.keys()].join(', ')}`);
  }
  await f.dispose(); // 必须 await：不等待会让 boot 的写在测试结束后才落地（假红/假绿都可能）
});

test('W-2 空台账：gaps 给 items:[] 并说明为什么没数，不报 0 冒充有数', async () => {
  const f = makeFakeCtx({});
  const res = await f.post('/api/content-company/analytics/gaps', {});
  assert.equal(res.status, 200, `路由包装不该走 400：${JSON.stringify(res.body)}`);
  assert.equal(res.body.ok, true);
  const value = res.body.value;
  assert.ok(Array.isArray(value.items), 'items 必须是数组（面板直接 map）');
  assert.equal(value.items.length, 0, '没有 video-segment 行就不该凭空列出该采的数');
  assert.ok(Array.isArray(value.skipped) && value.skipped.length > 0, '没数要给出为什么没数');
  assert.match(value.skipped[0].reason, /video-segment/, '原因要能指向下一步（先上报段）');
  await f.dispose();
});

test('W-3 参数不合法走 refused（中文可读），不落 400 的 error 通道', async () => {
  const f = makeFakeCtx({});
  const badDate = await f.post('/api/content-company/analytics/gaps', { asOfDate: '2026/13/40' });
  assert.equal(badDate.status, 200, 'refused 是业务判定，不该伪装成请求失败');
  assert.equal(badDate.body.ok, true);
  assert.equal(badDate.body.value.ok, false);
  assert.match(badDate.body.value.refused, /asOfDate/);

  const missingMetric = await f.post('/api/content-company/analytics/series', { work: 'demo', unit: 'EP01' });
  assert.equal(missingMetric.body.value.ok, false);
  assert.match(missingMetric.body.value.refused, /metric/, '缺 metric 就不知道看哪条数，宁缺不猜');
  await f.dispose();
});

test('W-4 daily 与 digest 同一份实现、同一形状（别名不漂移）', async () => {
  const f = makeFakeCtx({});
  const daily = await f.post('/api/content-company/analytics/daily', {});
  const digest = await f.post('/api/content-company/analytics/digest', {});
  assert.deepEqual(daily.body.value, digest.body.value, '别名与主名必须给同一份读数');
  for (const key of ['asOfDate', 'windowDays', 'from', 'to', 'thresholds', 'units', 'skipped', 'notes']) {
    assert.ok(key in daily.body.value, `daily 缺字段 ${key}`);
  }
  const t = daily.body.value.thresholds;
  assert.equal(t.dropSeconds, 3, '掉点秒阈值默认 3（写死在 analytics.js，别被顺手改掉）');
  assert.equal(t.declinePct, 5, '下滑百分点阈值默认 5');
  await f.dispose();
});

test('W-5 /gates 带出 gateEvidence（B7），且 T8 三个旧 key 不被冲掉', async () => {
  const f = makeFakeCtx({ seatsRoot: SEATS_DIR });
  f.seedWork({ id: 'demo', line: 'video', stage: 'qc' });
  const res = await f.post('/api/content-company/gates', { work: 'demo' });
  assert.equal(res.status, 200);
  const value = res.body.value;
  for (const legacy of ['gates', 'records', 'artifacts', 'artifactsScope', 'artifactsNote']) {
    assert.ok(legacy in value, `旧 key ${legacy} 不能丢（client/views/gates.js 在读）`);
  }
  const b7 = value.gateEvidence;
  assert.ok(b7 && typeof b7 === 'object', 'gateEvidence 必须存在');
  assert.ok(['present', 'partial', 'missing', 'unknown'].includes(b7.status), `status 取值越界：${b7.status}`);
  assert.ok(typeof b7.note === 'string' && b7.note.length > 0, 'B7 无论判成什么都要有一句人话');
  await f.dispose();
});

test('W-7 激活与释放抢拍不炸：boot 还没写完就 dispose，未处理拒绝必须为零', async () => {
  // 回归锁：这里刻意「激活后一句话不说直接 dispose」。boot() 的 restore()/refreshKnowledgeIndex()
  // 走的是模块变量 store，先前的写法会在 dispose 把它置 null 之后继续写，炸成
  // TypeError: Cannot read properties of null (reading 'putRecord')（unhandledRejection，
  // 生产上表现为插件释放后偶发未处理拒绝，测试里表现为整文件假失败）。
  const before = process.listenerCount('uncaughtException') + process.listenerCount('unhandledRejection');
  let unexpected = 0;
  const onRejection = () => { unexpected += 1; };
  process.on('unhandledRejection', onRejection);
  try {
    const f = makeFakeCtx({ seatsRoot: SEATS_DIR });
    await f.dispose();          // 不等 boot 写完：抢的就是这个拍
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
  } finally {
    process.off('unhandledRejection', onRejection);
  }
  assert.equal(unexpected, 0, '释放期间出现了未处理拒绝（boot 的写序没被护栏挡住）');
  assert.equal(
    process.listenerCount('uncaughtException') + process.listenerCount('unhandledRejection'),
    before, '夹具不该往进程上挂常驻监听器',
  );
});

test('W-6 B7 只此一套读盘口径：work 目录不存在时 unknown，不自己另判一套', async () => {
  const ghost = mkTmp('cc-b7-ghost');
  fs.rmSync(ghost, { recursive: true, force: true }); // 目录刻意不存在
  const f = makeFakeCtx({ seatsRoot: SEATS_DIR, worksRoot: ghost });
  f.seedWork({ id: 'demo', line: 'video', stage: 'qc' });
  const res = await f.post('/api/content-company/gates', { work: 'demo' });
  const b7 = res.body.value.gateEvidence;
  assert.equal(b7.status, 'unknown', '没目录就无从读盘，不能判成 missing');
  assert.match(b7.note, /作品目录/, '要说清是无从读盘，而不是都没交');
  // 同一口径：artifacts 行的 skipped 与 B7 的 skipped 计数不该互相矛盾
  const rows = res.body.value.artifacts;
  assert.ok(Array.isArray(rows) && rows.length > 0, 'artifacts 行仍在（T8 的对照没被换掉）');
  assert.equal(b7.skipped, rows.filter((r) => r.skipped).length, '两处 skipped 计数必须同源');
  await f.dispose();
});
