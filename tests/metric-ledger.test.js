/**
 * 契约 6：数据回流台账（T2，docs/P1-VIDEO-SCOPE.md:61-67 验收口径）。
 *
 * 被测三件事，顺序对应「写不进 → 挂不上 → 看不见」三种失败：
 *  A. 受控词表：未知 metric 名**报错并列可用名**，不静默收下（验收原文：
 *     「写不进未知 metric 名要报错而不是静默」）。自由字符串会让「完播率/完播/completion」
 *     散成三个互不相认的键，回流数据永远对不齐 ⇒ 回灌链（B16 哪一秒掉点 → B6 分镜）断掉。
 *  B. 数值口径：percent 是 0–100 不是 0–1 小数；count 是非负整数；score 是 [-1,1]。
 *     越界**打回不截断**——越界通常是单位搞错，静默收下就是把错数记进台账。
 *  C. 挂到 (work,unit) 节点：`/api/content-company/tree` 的节点带 `metrics`，
 *     且 metric 行的 `stage` 恒 null ⇒ 不会给 stages[] 凭空添一态（否则前置判定
 *     会以为那段生产过了）。
 *
 * 另钉席位口径：company_record_metric 只进三个跟踪岗白名单（readthrough-analyst /
 * audience-listener / benchmark-analyst），生产岗不得上报回流数（无来源的数不进台账）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeMetric, checkMetricValue, COMPANY_METRICS, METRIC_NAMES, loadSeats, validateSeat } from '../lib/tools.js';
import { makeFakeCtx, SEATS_DIR , SIG} from './helpers/fake-ctx.js';

// ── A. 词表 ──────────────────────────────────────────────────────────────────

test('未知 metric 名打回，且错误里列出全部可用名', () => {
  const r = normalizeMetric('完播率2.0');
  assert.equal(r.ok, false, '未知名必须打回');
  for (const name of METRIC_NAMES) {
    assert.ok(r.error.includes(name), `报错应列出可用名 ${name}：${r.error}`);
  }
});

test('中文名归一到稳定 id（完播率 → completion-rate）', () => {
  const r = normalizeMetric('完播率');
  assert.equal(r.ok, true, `中文名应可用：${r.ok && r.error}`);
  assert.equal(r.metric.id, 'completion-rate');
  assert.equal(r.metric.unit, 'percent');
});

test('别名与 id 都能进，落库只用 id', () => {
  for (const raw of ['drop-seconds', '掉点秒', '掉点位置']) {
    const r = normalizeMetric(raw);
    assert.equal(r.ok, true, `${raw} 应被接受`);
    assert.equal(r.metric.id, 'drop-seconds', `${raw} 应归一到 drop-seconds`);
  }
});

// ── B. 数值口径 ──────────────────────────────────────────────────────────────

test('percent 口径收 0–100：62 与 0.62 都合法，120 打回并点明单位', () => {
  const m = normalizeMetric('完播率').metric;
  assert.equal(checkMetricValue(m, 62), null, '62 应通过');
  // 0.62 是合法的 0.62%（完播率确实可能极低）⇒ 不能当单位错误打回；只有越上界才打回。
  assert.equal(checkMetricValue(m, 0.62), null, '0.62 应通过（它是 0.62%）');
  const err = checkMetricValue(m, 120);
  assert.ok(err, '120 应打回');
  assert.match(err, /0–100/, `报错应点明百分数口径：${err}`);
});

test('count 口径要整数：采纳热点条目 3 通过、2.5 打回、负数打回', () => {
  const m = normalizeMetric('采纳热点条目').metric;
  assert.equal(checkMetricValue(m, 3), null);
  assert.ok(checkMetricValue(m, 2.5), '2.5 应打回');
  assert.ok(checkMetricValue(m, -1), '负计数应打回');
});

test('score 口径 [-1,1]：评论区情绪 0.3 通过、1.4 打回', () => {
  const m = normalizeMetric('评论区情绪').metric;
  assert.equal(checkMetricValue(m, 0.3), null);
  assert.ok(checkMetricValue(m, 1.4), '1.4 越界应打回');
});

test('纯数字字符串接受，非数字符串打回', () => {
  const m = normalizeMetric('追读率').metric;
  assert.equal(checkMetricValue(m, '42.5'), null, '42.5 字符串应接受');
  assert.ok(checkMetricValue(m, '很高'), '非数应打回');
  assert.ok(checkMetricValue(m, undefined), '缺 value 应打回（不默认 0）');
});

test('词表内部自洽：每项都有 id/label/unit 且别名不撞别的条目', () => {
  const seen = new Map();
  for (const m of COMPANY_METRICS) {
    assert.ok(m.id && m.label && ['percent', 'seconds', 'count', 'score'].includes(m.unit), `条目不完整：${m.id}`);
    for (const key of [m.id, m.label, ...m.aliases]) {
      const prev = seen.get(key);
      assert.ok(!prev || prev === m.id, `别名 ${key} 同时指向 ${prev} 与 ${m.id}`);
      seen.set(key, m.id);
    }
  }
});

// ── C. 上报 + 挂树 ───────────────────────────────────────────────────────────

const f = makeFakeCtx({});
f.seedWork({ id: 'ep01', line: 'video', stage: 'generating' });

test('上报成功：写流水行，stage 恒 null（不推进任何阶段）', async () => {
  const r = await f.call('company_record_metric', { ...SIG,
    work: 'ep01', unit: 'EP1', metric: '完播率', value: 62, source: '抖音创作者后台',
  });
  assert.equal(r.ok, true, `上报应成功：${r.error}`);
  assert.equal(r.recorded.stage, null, `metric 行不该带阶段：${r.recorded.stage}`);
  assert.equal(r.recorded.event, 'metric');
  assert.equal(r.recorded.metric, 'completion-rate');
  assert.equal(r.recorded.detail.metric, 'completion-rate', 'detail 要同步一份（读数一致性）');
  const log = f.snapshot().stage_log.find((l) => l.event === 'metric');
  assert.ok(log, 'stage_log 里应能读到该行');
});

test('同一度量二次上报不覆盖：取 seq 最新并报 reports=2', async () => {
  const r = await f.call('company_record_metric', { ...SIG,
    work: 'ep01', unit: 'EP1', metric: '完播率', value: 71, source: '抖音创作者后台（修正）',
  });
  assert.equal(r.ok, true, r.error);
  const m = r.metrics['completion-rate'];
  assert.equal(m.value, 71, `应取最新值，实况 ${m.value}`);
  assert.equal(m.reports, 2, `应报有 2 条历史，实况 ${m.reports}`);
});

test('缺 unit / 缺 source 打回：回流数据必须绑到 (work,unit) 且有可读来源', async () => {
  const noUnit = await f.call('company_record_metric', { ...SIG, work: 'ep01', metric: '完播率', value: 62, source: 'x' });
  assert.equal(noUnit.ok, false, '缺 unit 应打回');
  assert.match(noUnit.error, /unit/);
  const noSource = await f.call('company_record_metric', { ...SIG, work: 'ep01', unit: 'EP1', metric: '完播率', value: 62 });
  assert.equal(noSource.ok, false, '缺 source 应打回');
  assert.match(noSource.error, /source/);
});

test('/tree 节点带 metrics，且 metric 行不给 stages[] 凭空添一态', async () => {
  const res = await f.post('/api/content-company/tree');
  assert.equal(res.status, 200);
  const node = res.body.value.nodes.find((n) => n.work === 'ep01' && n.unit === 'EP1');
  assert.ok(node, `应有 EP1 节点：${JSON.stringify(res.body.value.nodes)}`);
  assert.equal(node.metrics['completion-rate'].value, 71, '树上应读到最新度量');
  assert.ok(!node.stages.includes(null) && !node.stages.includes('metric'),
    `stages 不该混进 metric：${JSON.stringify(node.stages)}`);
  assert.deepEqual(res.body.value.metricVocabulary, METRIC_NAMES, '词表应随 /tree 暴露给读数侧');
});

// ── 席位口径 ─────────────────────────────────────────────────────────────────

test('只有三个跟踪岗白名单含 company_record_metric，生产岗不含', () => {
  const { seats, errors } = loadSeats(SEATS_DIR);
  assert.deepEqual(errors, [], `席位装载报错：${errors.join('; ')}`);
  const holders = seats.filter((s) => (s.tools_allow || []).includes('company_record_metric')).map((s) => s.slug).sort();
  assert.deepEqual(holders, ['audience-listener', 'benchmark-analyst', 'readthrough-analyst'], `实况 ${holders.join(', ')}`);
  for (const slug of ['generation-operator', 'script-planner', 'director-producer']) {
    const s = seats.find((x) => x.slug === slug);
    if (!s) continue;
    assert.ok(!(s.tools_allow || []).includes('company_record_metric'), `${slug} 不该能上报回流数`);
  }
});

test('改过的三席仍能通过 validateSeat（白名单名字都在 KNOWN_TOOLS 里）', () => {
  const { seats, errors } = loadSeats(SEATS_DIR);
  assert.deepEqual(errors, [], `装载报错：${errors.join('; ')}`);
  assert.ok(seats.length >= 36, `席位应全部装载，实况 ${seats.length}`);
  for (const s of seats) {
    const problems = validateSeat(s, s.slug);
    assert.deepEqual(problems, [], `validateSeat 报问题：${(problems || []).join('; ')}`);
  }
});
