/**
 * 契约 5：按秒计价的视频段台账（T1，docs/PLAN-ONE-PLUGIN.md §十一 P0 成本读数线）。
 *
 * 两条被测线：
 *  A. lib/costs.js countVideoSegments —— 去重键必须含**段标识**。
 *     原 bug：键是 work::unit::stage ⇒ 同一集的多段折成 1 段（一段一条流水行也只数到 1）。
 *     修法（实测）：lib/costs.js:150-155 取 segment ?? detail.segment ?? seq: ?? event: ?? row:<index>，
 *     键 `${work}::${unit}::${id}`（lib/costs.js:155）。
 *  B. company_record_video —— 生成岗自觉上报（画布私有存储不读、不猜秒数）。
 *     实测 index.js:519-523：readVideoUnitPrice 返回的是对象，必须取 .unitPricePerSecond，
 *     否则 Number.isFinite(对象)=false ⇒ cents 恒 null（同类硬伤，已修，本测试钉住）。
 *
 * 另加 lead 指定的写权回归（m01114）：doubao-video-tool 的 output_contract.kind
 * 由 clip 改 file —— lib/tools.js:448 `kind !== 'file' ⇒ continue`，
 * kind 不是 file 时 paths 永远不进 matchContractPath，写权守卫等于关闭。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { countVideoSegments, readVideoUnitPrice } from '../lib/costs.js';
import { loadSeats, validateSeat, checkOutputPaths, contractPaths, contractKind } from '../lib/tools.js';
import { makeFakeCtx, SEATS_DIR, mkTmp, PKG_DIR , SIG} from './helpers/fake-ctx.js';

// ── 单价夹具：写一份画布 config.json 形状的临时文件（readVideoUnitPrice 只认这个形状）──
const tmp = mkTmp('cc-price-');
const priceFile = path.join(tmp, 'canvas-config.json');
const writePrice = (price) => fs.writeFileSync(priceFile, JSON.stringify({ production: { videoUnitPricePerSecond: price } }));

const segRow = ({ work = 'ep01', unit = 'EP1', segment, seconds, stage = 'generating', ...rest }) => ({
  id: `${work}-${unit}-seg${segment}`, work, unit, stage,
  event: 'video-segment', segment, ...(seconds === undefined ? {} : { seconds }), ...rest,
});

// ── A. 计数口径 ──────────────────────────────────────────────────────────────

test('同一 (work,unit) 的三段各算一段，秒数相加（原 bug 会折成 1 段）', () => {
  const r = countVideoSegments({
    stageRows: [segRow({ segment: 1, seconds: 10 }), segRow({ segment: 2, seconds: 12 }), segRow({ segment: 3, seconds: 8 })],
    unitPricePerSecond: 6,
  });
  assert.equal(r.segments, 3, `三段应数到 3，实况 ${r.segments}`);
  assert.equal(r.seconds, 30, `秒数应相加到 30，实况 ${r.seconds}`);
  assert.deepEqual(r.notes, [], `段与秒都齐时不该有 note：${r.notes.join('; ')}`);
});

test('单价 6 元/秒 × 30 秒 = 18000 分（不是 0，也不是 180 分）', () => {
  const r = countVideoSegments({
    stageRows: [segRow({ segment: 1, seconds: 10 }), segRow({ segment: 2, seconds: 12 }), segRow({ segment: 3, seconds: 8 })],
    unitPricePerSecond: 6,
  });
  assert.equal(r.cents, 18000, `cents 实况 ${r.cents}`);
});

test('去重只按 (work,unit,segment)：同段重复上报算一次，跨集同号算两段', () => {
  const r = countVideoSegments({
    stageRows: [
      segRow({ segment: 1, seconds: 10 }), segRow({ segment: 1, seconds: 10 }),   // 重复上报
      segRow({ unit: 'EP2', segment: 1, seconds: 10 }),                            // 另一集同号
    ],
    unitPricePerSecond: 6,
  });
  assert.equal(r.segments, 2, `重复段应去重、跨集应分开，实况 ${r.segments}`);
  assert.equal(r.seconds, 20);
});

test('有段无秒 ⇒ segments 有数、cents 仍 null + note（不按 0 计）', () => {
  const r = countVideoSegments({ stageRows: [segRow({ segment: 1 }), segRow({ segment: 2 })], unitPricePerSecond: 6 });
  assert.equal(r.segments, 2);
  assert.equal(r.seconds, null, '没有秒数时不该编出 0');
  assert.equal(r.cents, null, '秒数缺失 ⇒ 金额 unknown');
  assert.ok(r.notes.some((n) => /按秒金额仍为 unknown/.test(n)), `应有 unknown 说明：${r.notes.join('; ')}`);
});

test('有段有秒但读不到单价 ⇒ cents null + note（不猜单价）', () => {
  const r = countVideoSegments({ stageRows: [segRow({ segment: 1, seconds: 10 })], unitPricePerSecond: null });
  assert.equal(r.segments, 1);
  assert.equal(r.cents, null);
  assert.ok(r.notes.some((n) => /读不到每秒单价/.test(n)), `应有单价缺失说明：${r.notes.join('; ')}`);
});

test('没有 segment 标识的旧流水行按 seq/event 分开数，并给出可改进 note', () => {
  const r = countVideoSegments({
    stageRows: [
      { id: 'a', work: 'ep01', unit: 'EP1', stage: 'generating', event: 'advanced', seq: 7, seconds: 10 },
      { id: 'b', work: 'ep01', unit: 'EP1', stage: 'generating', event: 'advanced', seq: 8, seconds: 10 },
    ],
    unitPricePerSecond: 6,
  });
  assert.equal(r.segments, 2, '无标识也不该瞎折成一段');
  assert.ok(r.notes.some((n) => /没有 segment 标识/.test(n)), `应提示补标识：${r.notes.join('; ')}`);
});

// 单价读数本身：文件缺失 ⇒ null + note（不编价）
test('单价文件不存在 ⇒ unitPricePerSecond null + note', () => {
  const r = readVideoUnitPrice({ configPath: path.join(tmp, 'nope.json') });
  assert.equal(r.unitPricePerSecond, null);
  assert.match(r.note, /读不到视频单价/);
});

// ── B. company_record_video 上报口 ──────────────────────────────────────────

writePrice(6);
const f = makeFakeCtx({ config: { canvasConfigPath: priceFile } });

test('上报一段 ⇒ 写 stage_log 流水行（event:video-segment / stage:generating），detail 带 segment+seconds', async () => {
  const res = await f.call('company_record_video', { ...SIG, work: 'ep01', unit: 'EP1', segment: 1, seconds: 10 });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.equal(res.recorded.event, 'video-segment');
  assert.equal(res.recorded.stage, 'generating');
  assert.equal(res.recorded.work, 'ep01');
  assert.equal(res.recorded.unit, 'EP1');
  assert.equal(res.recorded.segment, 1);
  assert.equal(res.recorded.seconds, 10);
  assert.equal(res.recorded.detail.segment, 1, 'detail 也要带 segment（两处读法都得命中）');
  assert.equal(res.recorded.detail.seconds, 10);
  const rows = f.snapshot().stage_log.filter((r) => r.event === 'video-segment');
  assert.equal(rows.length, 1, '流水行应落库一条');
});

test('上报回执带回 ledger 计数与单价（不必再去 /costs 对一遍）', async () => {
  await f.call('company_record_video', { ...SIG, work: 'ep01', unit: 'EP1', segment: 2, seconds: 12 });
  const res = await f.call('company_record_video', { ...SIG, work: 'ep01', unit: 'EP1', segment: 3, seconds: 8 });
  assert.equal(res.ledger.segments, 3, `三段都上报后应数到 3，实况 ${res.ledger.segments}`);
  assert.equal(res.ledger.seconds, 30);
  // 对象 bug 的钉子：单价读数是对象时 cents 会恒 null，这里必须是数出来的金额
  assert.equal(res.ledger.unitPricePerSecond, 6, '单价应是数字 6，不是对象');
  assert.equal(res.ledger.cents, 18000, `cents 实况 ${res.ledger.cents}`);
  assert.equal(res.priceSource, priceFile, '应回显单价来源');
});

test('同段重复上报不重复计数（幂等）', async () => {
  const a = await f.call('company_record_video', { ...SIG, work: 'ep01', unit: 'EP1', segment: 3, seconds: 8 });
  assert.equal(a.ledger.segments, 3, `重复上报后仍是 3 段，实况 ${a.ledger.segments}`);
});

test('seconds 缺失 ⇒ 打回，且不默认 10 秒', async () => {
  const res = await f.call('company_record_video', { ...SIG, work: 'ep01', unit: 'EP1', segment: 9 });
  assert.equal(res.ok, false);
  assert.match(res.error, /seconds 必须是正整数/);
  assert.match(res.error, /不默认 10 秒/);
});

test('seconds = 0 / 负数 / 小数 ⇒ 一律打回', async () => {
  for (const bad of [0, -5, 10.5]) {
    const res = await f.call('company_record_video', { ...SIG, work: 'ep01', unit: 'EP1', segment: 9, seconds: bad });
    assert.equal(res.ok, false, `seconds=${bad} 应打回`);
    assert.match(res.error, /seconds 必须是正整数/);
  }
});

test('缺 unit / 缺 segment ⇒ 打回并说明记账维度', async () => {
  const noUnit = await f.call('company_record_video', { ...SIG, work: 'ep01', segment: 1, seconds: 10 });
  assert.equal(noUnit.ok, false);
  assert.match(noUnit.error, /unit 必填/);
  const noSeg = await f.call('company_record_video', { ...SIG, work: 'ep01', unit: 'EP1', seconds: 10 });
  assert.equal(noSeg.ok, false);
  assert.match(noSeg.error, /segment 必填/);
});

test('保留名 work 打回（与派单同一个口径）', async () => {
  const res = await f.call('company_record_video', { ...SIG, work: '_production', unit: 'EP1', segment: 1, seconds: 10 });
  assert.equal(res.ok, false, '_production 是保留名，不该当 workId 记账');
});

test('works 表里没有该作品 ⇒ 台账仍写，但回执点明未派单', async () => {
  const res = await f.call('company_record_video', { ...SIG, work: 'brand-new', unit: 'EP1', segment: 1, seconds: 10 });
  assert.equal(res.ok, true);
  assert.equal(res.workKnown, false);
  assert.match(res.note, /works 表里没有 brand-new/);
});

test('上报不推进阶段：works 行不被改动', async () => {
  f.seedWork({ id: 'stagecheck', line: 'video', stage: 'generating' });
  const before = f.snapshot().works.find((w) => w.id === 'stagecheck');
  await f.call('company_record_video', { ...SIG, work: 'stagecheck', unit: 'EP1', segment: 1, seconds: 10 });
  const after = f.snapshot().works.find((w) => w.id === 'stagecheck');
  assert.equal(after.stage, before.stage, '上报只写台账，不碰阶段机');
});

test('工具面：company_record_video 已注册（handler 缺了会在这里红）', () => {
  assert.ok(f.tools.has('company_record_video'), `已注册工具：${[...f.tools.keys()].join(', ')}`);
  // 6 = 四个状态/派单/知识口 + 两个自觉上报口（record_video / record_metric，T2 加了后者）
  assert.equal(f.tools.size, 6, `工具面应为 6 个，实况 ${f.tools.size}`);
});

// ── C. lead 指定的写权回归（kind: clip → file）───────────────────────────────

const seats = loadSeats(SEATS_DIR).seats;
const doubao = seats.find((s) => s.slug === 'doubao-video-tool');

test('doubao-video-tool 的 kind 必须是 file（否则 paths 永不判定，守卫关闭）', () => {
  assert.ok(doubao, '席位表里没有 doubao-video-tool');
  assert.equal(contractKind(doubao), 'file', `kind 实况 ${contractKind(doubao)}：非 file 时 checkOutputPaths 直接 continue`);
  assert.deepEqual(contractPaths(doubao), ['post/clips/', 'post/成片.mp4'], `paths 实况 ${contractPaths(doubao).join(', ')}`);
});

test('kind=file 后越界产物被打回、授权内放行', () => {
  const bad = checkOutputPaths(doubao, ['post/other/x.mp4', 'draft/片段.mp4']);
  assert.equal(bad.violations.length, 2, `两条越界都应打回：${JSON.stringify(bad)}`);
  const good = checkOutputPaths(doubao, ['post/clips/a.mp4', 'post/成片.mp4']);
  assert.equal(good.violations.length, 0, `授权内不该打回：${JSON.stringify(good)}`);
  assert.equal(good.ok, true);
});

test('两席 tools_allow 含 company_record_video 且 validateSeat 全表通过', () => {
  for (const slug of ['generation-operator', 'doubao-video-tool']) {
    const seat = seats.find((s) => s.slug === slug);
    assert.ok(seat.tools_allow.includes('company_record_video'), `${slug} 白名单应含上报工具`);
  }
  // company_record_video 属写类工具：声明它的席位必须有可判定 paths（零写权席位声明会被拒）
  for (const seat of seats) assert.deepEqual(validateSeat(seat), [], `${seat.slug}：${validateSeat(seat).join('; ')}`);
});

test('席位表全表再无 kind≠file 的可判定契约（同类硬伤清零）', () => {
  const offenders = seats.filter((s) => contractPaths(s).length > 0 && contractKind(s) !== 'file');
  assert.deepEqual(offenders.map((s) => `${s.slug}:${contractKind(s)}`), [], `实况：${offenders.map((s) => `${s.slug}:${contractKind(s)}`).join(', ')}`);
});

test('dispose 释放存储 handle（同进程多 ctx 的约束见 fake-ctx 注释）', async () => {
  await f.dispose();
  assert.ok(fs.existsSync(PKG_DIR));
});
