// analytics.js 的指标缺口看板 / 日报 / localDay 行为契约（对象级断言，不测「字段存在」）
// 跑法：node --test tests/analytics-metrics.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  localDay,
  trackedMetrics,
  metricGapBoard,
  metricSeries,
  dailyDigest,
} from '../lib/analytics.js';
import { COMPANY_METRICS } from '../lib/tools.js';

// 造数统一钉死：asOfDate 2026-12-10、窗口 7 天（from 2026-12-04）、tz 偏移固定 0，
// 读数落在 2026-11-30（上一窗口）与 2026-12-09（本窗口）。不依赖机器时区。
const AS_OF = '2026-12-10';
const TZ0 = 0;
const opts = (extra = {}) => ({ asOfDate: AS_OF, tzOffsetMinutes: TZ0, ...extra });

let seq = 0;
const segment = (work, unit, seconds = 10, at = '2026-12-09T03:00:00Z') =>
  ({ work, unit, event: 'video-segment', segment: 1, seconds, at, seq: ++seq });
const metricDef = (name) =>
  COMPANY_METRICS.find((m) => m.id === name) || COMPANY_METRICS.find((m) => m.label === name);
const reading = (work, unit, metric, value, source = '平台', at = '2026-12-09T02:00:00Z') => {
  const def = metricDef(metric);
  return {
    work, unit, event: 'metric',
    metric: def ? def.label : metric,
    value,
    unitKind: def ? def.unitKind : undefined,
    source, at, seq: ++seq,
  };
};
// 假 store：只喂 works + stage_log 两张表（analytics 只看这两类流水行）
const store = (works, log) => ({
  loadAll: async () => ({ tables: new Map([['works', works], ['stage_log', log]]) }),
});
const unitOf = (digest, unit) => digest.units.find((u) => u.unit === unit);
const metricOf = (unit, id) => unit.metrics.find((m) => m.metricId === id);

const VIDEO_IDS = ['completion-rate', 'retention-3s', 'drop-seconds', 'like-to-follow', 'comment-sentiment', 'hot-item-adopted'];
const NOVEL_IDS = ['comment-sentiment', 'read-through-rate', 'finish-rate', 'pay-conversion-rate', 'hot-item-adopted'];
const FULL_VALUES = {
  'completion-rate': 88, 'retention-3s': 90, 'drop-seconds': 2.5, 'like-to-follow': 1.2,
  'comment-sentiment': 0.4, 'hot-item-adopted': 3, 'read-through-rate': 60, 'finish-rate': 40,
  'pay-conversion-rate': 6,
};

test('1 有 video-segment 但零读数：全进缺口清单/noData，lastValue 为 null，不出任何数值结论', async () => {
  const st = store([{ id: 'show', line: 'video' }], [segment('show', 'EP01')]);
  const tracked = trackedMetrics('video');

  const board = await metricGapBoard(st, opts());
  assert.deepEqual(board.skipped, []);
  assert.equal(board.items.length, tracked.length);
  assert.deepEqual(board.items.map((i) => i.metricId).sort(), tracked.map((m) => m.id).sort());
  for (const item of board.items) {
    assert.equal(item.work, 'show');
    assert.equal(item.unit, 'EP01');
    assert.equal(item.line, 'video');
    assert.equal(item.asOfDate, AS_OF);
    assert.equal(item.lastValue, null);
    assert.equal(item.lastDay, null);
    assert.equal(item.gapDays, null);
    assert.equal(typeof item.why, 'string');
    assert.ok(item.why.length > 0, '缺口清单要带上为什么要这个指标');
  }
  // 零读数 ⇒ 清单里一个数值都不许出现
  assert.deepEqual(board.items.map((i) => i.lastValue), tracked.map(() => null));

  const digest = await dailyDigest(st, opts());
  assert.equal(digest.asOfDate, AS_OF);
  assert.equal(digest.windowDays, 7);
  assert.equal(digest.from, '2026-12-04');
  assert.equal(digest.to, AS_OF);
  assert.deepEqual(digest.thresholds, { dropSeconds: 3, declinePct: 5 });
  assert.deepEqual(digest.skipped, []);
  assert.equal(digest.units.length, 1);
  const u = digest.units[0];
  assert.equal(u.work, 'show');
  assert.equal(u.unit, 'EP01');
  assert.equal(u.line, 'video');
  assert.equal(u.lineKnown, true);
  assert.equal(u.segments, 1);
  assert.deepEqual(u.window, { from: '2026-12-04', to: AS_OF, days: 7 });
  assert.deepEqual(u.noData, tracked.map((m) => m.label));
  assert.deepEqual(u.metrics, []);
  assert.deepEqual(u.anomalies, []);
  assert.deepEqual(u.stale, []);
});

test('2 读数齐全（今天都报过）：缺口清单为空数组，noData 是空数组（不是「字段存在」）', async () => {
  const works = [{ id: 'show', line: 'video' }];
  const TODAY = '2026-12-10T02:00:00Z';
  const log = [
    segment('show', 'EP01'),
    ...trackedMetrics('video').map((m) => reading('show', 'EP01', m.id, FULL_VALUES[m.id], '平台', TODAY)),
  ];

  const board = await metricGapBoard(store(works, log), opts());
  assert.deepEqual(board.items, []);
  assert.deepEqual(board.skipped, []);

  const digest = await dailyDigest(store(works, log), opts());
  assert.equal(digest.units.length, 1);
  const u = digest.units[0];
  assert.deepEqual(u.noData, []);
  assert.deepEqual(u.stale, []);
  assert.deepEqual(u.anomalies, []);
  assert.equal(u.metrics.length, VIDEO_IDS.length);
  assert.deepEqual(u.metrics.map((m) => m.metricId).sort(), [...VIDEO_IDS].sort());
  for (const m of u.metrics) {
    assert.equal(m.latestDay, '2026-12-10');
    assert.equal(typeof m.latest, 'number');
    assert.equal(m.n, 1);
  }
  assert.equal(metricOf(u, 'completion-rate').latest, 88);

  // 反证：读数只到昨天 ⇒ 缺口清单按「今天没报」把 6 个指标全列出来，gapDays=1
  const staleLog = [
    segment('show', 'EP01'),
    ...trackedMetrics('video').map((m) => reading('show', 'EP01', m.id, FULL_VALUES[m.id])),
  ];
  const staleBoard = await metricGapBoard(store(works, staleLog), opts());
  assert.equal(staleBoard.items.length, VIDEO_IDS.length);
  for (const item of staleBoard.items) {
    assert.equal(item.lastDay, '2026-12-09');
    assert.equal(item.gapDays, 1);
    assert.equal(typeof item.lastValue, 'number');
  }

  // 网文序：跟踪的是追读率/完读率/付费转化率那一组，同样齐全 ⇒ 空清单
  const novelWorks = [{ id: 'book', line: 'novel' }];
  const novelLog = [
    segment('book', 'CH01'),
    ...trackedMetrics('novel').map((m) => reading('book', 'CH01', m.id, FULL_VALUES[m.id], '平台', TODAY)),
  ];
  assert.deepEqual((await metricGapBoard(store(novelWorks, novelLog), opts())).items, []);
  const nu = (await dailyDigest(store(novelWorks, novelLog), opts())).units[0];
  assert.equal(nu.line, 'novel');
  assert.equal(nu.lineKnown, true);
  assert.deepEqual(nu.noData, []);
  assert.deepEqual(nu.stale, []);
  assert.equal(nu.metrics.length, NOVEL_IDS.length);
});

test('3 store 缺失：items 为空数组 + 一条非空中文原因，不 throw', async () => {
  const board = await metricGapBoard(null, opts());
  assert.deepEqual(board.items, []);
  assert.equal(board.skipped.length, 1);
  assert.equal(typeof board.skipped[0].reason, 'string');
  assert.ok(board.skipped[0].reason.length > 0);

  const digest = await dailyDigest(null, opts());
  assert.equal(digest.asOfDate, null);
  assert.equal(digest.from, null);
  assert.equal(digest.to, null);
  assert.deepEqual(digest.units, []);
  assert.equal(digest.skipped.length, 1);
  assert.ok(digest.skipped[0].reason.length > 0);
});

test('4 非法 asOfDate（2026-13-40）：应进 skipped 而不是 throw', async () => {
  const st = store([{ id: 'show', line: 'video' }], [
    segment('show', 'EP01'),
    reading('show', 'EP01', 'completion-rate', 88),
  ]);
  let board;
  try {
    board = await metricGapBoard(st, { asOfDate: '2026-13-40' });
  } catch (err) {
    assert.fail(
      `实现 bug（待裁决）：metricGapBoard 对非法 asOfDate 抛了 ${err.constructor.name}: ${err.message}`
      + ' —— 契约要求进 skipped。根因：lib/analytics.js:41 toDate 的裸 YYYY-MM-DD 分支对 2026-13-40'
      + ' 返回 Invalid Date（:40 的注释承诺「解析不了给 null」），Invalid Date 走到 localDay 内'
      + ' lib/analytics.js:62 的 toISOString() 即抛，:195 的 badDay 守卫（asOfDate 不是合法日期…）永远够不到',
    );
  }
  assert.deepEqual(board.items, []);
  assert.equal(board.skipped.length, 1);
  assert.ok(board.skipped[0].reason.length > 0);

  // 非法日期只坏掉窗口边界：asOfDate 原样带出、from 为 null，窗口判定一律 unknown
  const digest = await dailyDigest(st, { asOfDate: '2026-13-40', tzOffsetMinutes: TZ0 });
  assert.equal(digest.asOfDate, '2026-13-40');
  assert.equal(digest.from, null);
  assert.deepEqual(digest.skipped, []);
  const u = digest.units[0];
  assert.deepEqual(u.window, { from: null, to: '2026-13-40', days: 7 });
  // 夹具里只报了完播率一个指标 ⇒ 另外 5 个本就该进 noData（与日期合法与否无关，
  // 对齐 test 5 的口径）。这条断言真正锁住的是：**报了数的指标不能因为窗口起点算不出来
  // 就被误判成没数据** —— 漏 NaN 时 `day >= null` 恒 false，完播率也会掉进 noData。
  assert.deepEqual(u.noData, ['3 秒留存', '掉点秒', '点赞转粉率', '评论区情绪', '采纳热点条目']);
  const cr = metricOf(u, 'completion-rate');
  assert.equal(cr.latestDay, '2026-12-09');
  assert.equal(cr.trend, 'unknown');
  assert.equal(cr.prevWindow.mean, null);
});

test('5 趋势：两窗口对比的 trend 取值钉死（up / flat / unknown），同日按 seq 取最新', async () => {
  const st = store([{ id: 'show', line: 'video' }], [
    segment('show', 'EP01'),
    reading('show', 'EP01', 'completion-rate', 80, '平台', '2026-11-30T02:00:00Z'),
    reading('show', 'EP01', 'completion-rate', 70, '平台', '2026-12-09T01:00:00Z'),
    reading('show', 'EP01', 'completion-rate', 85, '人工', '2026-12-09T02:00:00Z'),
    reading('show', 'EP01', 'retention-3s', 76, '平台', '2026-11-30T02:00:00Z'),
    reading('show', 'EP01', 'retention-3s', 76, '平台', '2026-12-09T02:00:00Z'),
    reading('show', 'EP01', 'like-to-follow', 1.2, '平台', '2026-12-09T02:00:00Z'),
  ]);
  const digest = await dailyDigest(st, opts());
  const u = digest.units[0];
  assert.deepEqual(u.noData, ['掉点秒', '评论区情绪', '采纳热点条目']);

  const up = metricOf(u, 'completion-rate');
  assert.equal(up.trend, 'up');
  assert.equal(up.latest, 85);
  assert.equal(up.source, '人工');
  assert.equal(up.mean, 85);
  assert.equal(up.n, 1);
  assert.deepEqual(up.prevWindow, { from: '2026-11-28', to: '2026-12-04', mean: 80, n: 1 });
  assert.equal(up.deltaVsPrevWindow, 5);

  const flat = metricOf(u, 'retention-3s');
  assert.equal(flat.trend, 'flat');
  assert.equal(flat.deltaVsPrevWindow, 0);
  assert.equal(flat.mean, 76);

  const unknown = metricOf(u, 'like-to-follow');
  assert.equal(unknown.trend, 'unknown');
  assert.equal(unknown.prevWindow.mean, null);
  assert.equal(unknown.prevWindow.n, 0);

  // 序列同样按天收敛、同日按 seq 取最新（70 在 01:00、85 在 02:00 ⇒ 当天取 85）
  assert.deepEqual(await metricSeries(st, {
    work: 'show', unit: 'EP01', metric: '完播率', from: '2026-11-01', to: AS_OF, tzOffsetMinutes: TZ0,
  }), [
    { day: '2026-11-30', value: 80, source: '平台', ts: '2026-11-30T02:00:00Z' },
    { day: '2026-12-09', value: 85, source: '人工', ts: '2026-12-09T02:00:00Z' },
  ]);
});

test('6 异常判定：掉点秒 > 3 秒标异常；下滑 ≤ 5 个百分点不标（阈值是严格大于）', async () => {
  const st = store([{ id: 'show', line: 'video' }], [
    segment('show', 'EP01'),
    reading('show', 'EP01', 'drop-seconds', 7.5),
    // EP02：80 → 76，下滑 4 个百分点 ⇒ 趋势下行但不算异常
    segment('show', 'EP02'),
    reading('show', 'EP02', 'completion-rate', 80, '平台', '2026-11-30T02:00:00Z'),
    reading('show', 'EP02', 'completion-rate', 76),
    // EP03：75 → 70，恰好下滑 5 个百分点（等于阈值）⇒ 仍不标异常
    segment('show', 'EP03'),
    reading('show', 'EP03', 'completion-rate', 75, '平台', '2026-11-30T02:00:00Z'),
    reading('show', 'EP03', 'completion-rate', 70),
  ]);
  const digest = await dailyDigest(st, opts());
  assert.deepEqual(digest.notes, []);

  const ep01 = unitOf(digest, 'EP01');
  assert.equal(ep01.anomalies.length, 1);
  assert.deepEqual(
    { metric: ep01.anomalies[0].metric, latest: ep01.anomalies[0].latest, baseline: ep01.anomalies[0].baseline, delta: ep01.anomalies[0].delta },
    { metric: '掉点秒', latest: 7.5, baseline: 3, delta: 4.5 },
  );
  assert.equal(typeof ep01.anomalies[0].hint, 'string');
  assert.ok(ep01.anomalies[0].hint.includes('7.5'));
  assert.equal(metricOf(ep01, 'drop-seconds').anomaly.metric, '掉点秒');

  const ep02 = unitOf(digest, 'EP02');
  assert.deepEqual(ep02.anomalies, []);
  const cr2 = metricOf(ep02, 'completion-rate');
  assert.equal(cr2.trend, 'down');
  assert.equal(cr2.deltaVsPrevWindow, -4);
  assert.equal(cr2.anomaly, null);

  const ep03 = unitOf(digest, 'EP03');
  assert.deepEqual(ep03.anomalies, []);
  const cr3 = metricOf(ep03, 'completion-rate');
  assert.equal(cr3.trend, 'down');
  assert.equal(cr3.deltaVsPrevWindow, -5);
  assert.equal(cr3.anomaly, null);
});

test('7 localDay：固定 tzOffsetMinutes 下的跨午夜/跨年边界确定，不依赖机器时区', () => {
  assert.equal(localDay('2026-12-31T23:30:00Z', 0), '2026-12-31');
  assert.equal(localDay('2026-12-31T23:30:00Z', 480), '2027-01-01');
  assert.equal(localDay('2026-12-31T23:30:00Z', -600), '2026-12-31');
  assert.equal(localDay('2027-01-01T02:00:00Z', 0), '2027-01-01');
  assert.equal(localDay('2027-01-01T02:00:00Z', -300), '2026-12-31');
  // 裸日期串按 UTC 零点解释：本机时区不得把它挪走一天
  assert.equal(localDay('2026-03-05', 0), '2026-03-05');
  assert.equal(localDay('2026-03-05', 480), '2026-03-05');
  assert.equal(localDay('2026-03-05', -300), '2026-03-04');
  // 数字与 Date 入参同口径
  assert.equal(localDay(Date.UTC(2026, 11, 31, 23, 30), 480), '2027-01-01');
  assert.equal(localDay(new Date('2026-12-31T23:30:00Z'), 480), '2027-01-01');
  // 认不出的输入返回 null（不抛）
  assert.equal(localDay('not-a-date', 480), null);
  assert.equal(localDay('', 0), null);
  assert.equal(localDay(null, 0), null);
  // 默认参数就是本机偏移：与显式传本机偏移结果一致（不假设具体时区）
  const ts = Date.UTC(2026, 10, 1, 12, 0);
  assert.equal(localDay(ts), localDay(ts, -new Date().getTimezoneOffset()));

  // 同一对时间戳：+08:00 口径下算同一天，UTC 口径下差一天（窗口边界就卡在这里）
  assert.equal(localDay('2026-12-31T23:30:00Z', 480), localDay('2027-01-01T01:00:00Z', 480));
  assert.notEqual(localDay('2026-12-31T23:30:00Z', 0), localDay('2027-01-01T01:00:00Z', 0));
  assert.equal(localDay('2026-12-31T23:30:00Z', -300), localDay('2027-01-01T01:00:00Z', -300));
  // 7 天窗口的边界由输出自证：asOfDate 2026-12-10 ⇒ from 2026-12-04（含首尾 7 天）
  assert.equal(localDay('2026-12-04', 0), '2026-12-04');
  assert.notEqual(localDay('2026-12-03', 0), localDay('2026-12-04', 0));
});

test('8 补充：works 表缺失时 line 回退 video；stage_log 缺 work/unit 进 skipped；trackedMetrics 分组', async () => {
  assert.deepEqual(trackedMetrics('video').map((m) => m.id), VIDEO_IDS);
  assert.deepEqual(trackedMetrics('novel').map((m) => m.id), NOVEL_IDS);
  assert.equal(trackedMetrics('bogus-line').length, VIDEO_IDS.length);

  const board = await metricGapBoard(store([], [
    { ...segment('show', 'EP01'), work: null },
    { ...segment('show', 'EP01'), unit: null },
  ]), opts());
  assert.deepEqual(board.items, []);
  assert.equal(board.skipped.length, 2);
  for (const s of board.skipped) {
    assert.equal(typeof s.reason, 'string');
    assert.ok(s.reason.length > 0);
  }

  const digest = await dailyDigest(store([], [segment('show', 'EP01')]), opts());
  assert.equal(digest.units.length, 1);
  assert.equal(digest.units[0].line, 'video');
  assert.equal(digest.units[0].lineKnown, false);
  assert.deepEqual(digest.units[0].noData, trackedMetrics('video').map((m) => m.label));
});

test('9 sanity：没有 video-segment 就不编造跟踪对象（只进 skipped，units 为空）', async () => {
  const st = store([{ id: 'show', line: 'video' }], [reading('show', 'EP01', 'completion-rate', 90)]);
  const board = await metricGapBoard(st, opts());
  assert.deepEqual(board.items, []);
  assert.equal(board.skipped.length, 1);
  assert.match(board.skipped[0].reason, /video-segment/);
  assert.deepEqual((await dailyDigest(st, opts())).units, []);
});
