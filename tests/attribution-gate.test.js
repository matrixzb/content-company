/**
 * 署名层 v0（裁定 D17）：缺署名双键 ⇒ **拒写**，而且一行都不留。
 *
 * 为什么单独一个文件：其余测试只证明"带双键时功能照旧"，这里证明的是**门本身**——
 * 缺键时既要不写，也要写清楚是谁缺的（排障时靠错误原文定位，见 lib/attribution.js:59-89）。
 *
 * 四层各自钉住：
 *  U. 纯校验层 lib/attribution.js（错误原文必须点名"缺哪个键 + 哪处写入点拒的"）
 *  T. 工具面 company_record_metric / company_record_video / company_assign
 *     ⇒ 缺键拒写，且 stage_log **零增长**（不能留下半行没人认领的数据）
 *  R. 面板路由面 seats/release、gates/approve
 *     ⇒ 席位状态改写与流水行是同一次动作的两半，缺键时两半都不动
 *  B. 后门封堵：调用方自己在参数里写 auto:true **不算**豁免；
 *     豁免只有"插件内部构造 auto:true"这一条路（v0 豁免清单为空，见 lib/attribution.js 顶部 AUTO_EXEMPT）
 *
 * 本文件刻意不用 helpers 里的 SIG 常量（那是给既有测试调用处补参数用的），
 * 每个用例显式写自己的值——用同一个常量就没法区分"缺哪个键"了。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveAttribution, attributionColumns, RESERVED_ACTORS, ATTRIBUTION_MAX_LEN,
} from '../lib/attribution.js';
import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';

const WHO = '鱼';                 // 自然人：具体人名（保留词不行）
const SESS = 'sess-attr-gate';    // 会话标识：哪个会话写的
const KEYS = (over = {}) => ({ on_behalf_of: WHO, session_key: SESS, ...over });

const logRows = (h) => h.snapshot().stage_log;
const logIds = (h) => new Set(logRows(h).map((r) => r.id));

/* ══ U. 纯校验层：错误必须点名到字段与写入点 ═════════════════════════════ */

test('U1 缺 on_behalf_of：拒，错误原文点名缺的键 + 写入点（site）', () => {
  const r = resolveAttribution({ session_key: SESS }, { site: 'tool:company_record_metric' });
  assert.equal(r.ok, false, `缺 on_behalf_of 必须拒，实际 ${JSON.stringify(r)}`);
  assert.match(r.error, /on_behalf_of/, `错误必须点名缺的是哪个键，实际：${r.error}`);
  assert.match(r.error, /tool:company_record_metric/, `错误必须点名是哪处写入点拒的，实际：${r.error}`);
});

test('U2 缺 session_key：拒，错误点名 session_key + 写入点', () => {
  const r = resolveAttribution({ on_behalf_of: WHO }, { site: 'route:/api/content-company/seats/release' });
  assert.equal(r.ok, false, `缺 session_key 必须拒，实际 ${JSON.stringify(r)}`);
  assert.match(r.error, /session_key/);
  assert.match(r.error, /route:\/api\/content-company\/seats\/release/);
});

test('U3 两键都缺：先点名 on_behalf_of（缺键顺序固定，便于面板逐条提示）', () => {
  const r = resolveAttribution({}, { site: 'unit' });
  assert.equal(r.ok, false);
  assert.match(r.error, /on_behalf_of/, `两键都缺时应先说 on_behalf_of，实际：${r.error}`);
});

test('U4 六个保留执行体词不许当自然人署名（company / company:record / panel / body / subagent / human）', () => {
  for (const word of ['company', 'company:record', 'panel', 'body', 'subagent', 'human']) {
    assert.ok(RESERVED_ACTORS.has(word), `RESERVED_ACTORS 应含 '${word}'，实际 ${[...RESERVED_ACTORS].join(',')}`);
    const r = resolveAttribution({ on_behalf_of: word, session_key: SESS }, { site: 'unit' });
    assert.equal(r.ok, false, `'${word}' 是执行体不是人，必须拒`);
    assert.match(r.error, new RegExp(`reserved actor '${word}'`), `'${word}' 的拒绝理由应说明它是保留执行体，实际：${r.error}`);
  }
});

test('U5 格式校验：空白串 / 串内空白 / 控制字符 / 超长都拒；两端空白自动 trim', () => {
  const blank = resolveAttribution(KEYS({ on_behalf_of: '   ' }), { site: 'unit' });
  assert.equal(blank.ok, false, '全空白应视同缺键');
  const inner = resolveAttribution(KEYS({ on_behalf_of: '老 王' }), { site: 'unit' });
  assert.equal(inner.ok, false, '串内含空白应拒（面板归因按整串匹配，含空格会分裂成两段）');
  const ctrl = resolveAttribution(KEYS({ session_key: 'a\tb' }), { site: 'unit' });
  assert.equal(ctrl.ok, false, '含控制字符应拒');
  const long = resolveAttribution(KEYS({ on_behalf_of: 'x'.repeat(ATTRIBUTION_MAX_LEN + 1) }), { site: 'unit' });
  assert.equal(long.ok, false, `超过 ${ATTRIBUTION_MAX_LEN} 字符应拒`);
  const padded = resolveAttribution(KEYS({ on_behalf_of: `  ${WHO}  `, session_key: `  ${SESS} ` }), { site: 'unit' });
  assert.equal(padded.ok, true, `两端空白应自动 trim：${padded.error}`);
  assert.equal(padded.onBehalfOf, WHO, 'trim 后应存干净值');
  assert.equal(padded.sessionKey, SESS);
});

test('U6 行落列：普通行两列都写；auto 行只写 auto，绝不写 undefined', () => {
  const ok = resolveAttribution(KEYS(), { site: 'unit' });
  assert.deepEqual(attributionColumns(ok), { on_behalf_of: WHO, session_key: SESS });
  const auto = resolveAttribution({}, { site: 'appendGateRow', auto: true });
  assert.equal(auto.ok, true, `插件内部 auto:true 应豁免，实际 ${JSON.stringify(auto)}`);
  assert.equal(auto.onBehalfOf, null, 'auto 行不该有署名');
  assert.deepEqual(attributionColumns(auto), { auto: true }, `auto 行只该带 auto:true，实际 ${JSON.stringify(attributionColumns(auto))}`);
  assert.deepEqual(attributionColumns(null), {}, '没署名时不该塞任何列（undefined 进 JSON 会留脏字段）');
});

/* ══ T. 工具面：缺键拒写 + stage_log 零增长 ═══════════════════════════════ */

const metricArgs = (over = {}) => ({
  work: 'ep01', unit: 'EP1', metric: '完播率', value: 62, source: '抖音创作者后台', ...over,
});

test('T1 company_record_metric 缺 on_behalf_of ⇒ 拒写，stage_log 一行都不增', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-attr-t1') });
  try {
    const before = logIds(h);
    const r = await h.call('company_record_metric', metricArgs({ session_key: SESS }));
    assert.equal(r.ok, false, '缺 on_behalf_of 必须拒');
    assert.match(r.error, /attribution required \(D17\)/, `拒因必须是署名硬门而不是别的，实际：${r.error}`);
    assert.match(r.error, /on_behalf_of/);
    assert.equal(logRows(h).length, before.size,
      `拒写后 stage_log 不能多出行（半行数据没人认领），实际 ${JSON.stringify(logRows(h).filter((x) => !before.has(x.id)))}`);
  } finally { await h.dispose(); }
});

test('T2 company_record_metric 缺 session_key ⇒ 拒写，stage_log 零增长', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-attr-t2') });
  try {
    const before = logIds(h);
    const r = await h.call('company_record_metric', metricArgs({ on_behalf_of: WHO }));
    assert.equal(r.ok, false, '缺 session_key 必须拒');
    assert.match(r.error, /session_key/);
    assert.equal(logRows(h).length, before.size, '拒写后不该留下行');
  } finally { await h.dispose(); }
});

test('T3 on_behalf_of 填保留词（company）⇒ 工具面同样拒', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-attr-t3') });
  try {
    const before = logIds(h);
    const r = await h.call('company_record_metric', metricArgs(KEYS({ on_behalf_of: 'company' })));
    assert.equal(r.ok, false, "署名填 'company'（执行体）必须拒：D17 要的是具体的人");
    assert.match(r.error, /reserved actor 'company'/);
    assert.equal(logRows(h).length, before.size, '拒写后不该留下行');
  } finally { await h.dispose(); }
});

test('T4 两键齐 ⇒ 写入成功，且行里两列都在（不是只回个 ok）', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-attr-t4') });
  try {
    const r = await h.call('company_record_metric', metricArgs(KEYS()));
    assert.equal(r.ok, true, `两键齐应成功：${r.error}`);
    const added = logRows(h).filter((x) => x.on_behalf_of || x.session_key);
    assert.equal(added.length, 1, `应恰好一条带署名的行，实际 ${JSON.stringify(added.map((x) => x.id))}`);
    assert.equal(added[0].on_behalf_of, WHO, '行里 on_behalf_of 必须落原值');
    assert.equal(added[0].session_key, SESS, '行里 session_key 必须落原值');
    assert.equal(added[0].auto, undefined, '人发起的行不该带 auto（带了就是自我豁免）');
    assert.ok(r.recorded, '回执应把写入行带回来（面板/模型据此核对）');
  } finally { await h.dispose(); }
});

test('T5 company_record_video 缺 session_key ⇒ 拒写（写入点名字要出现在错误里，便于定位）', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-attr-t5') });
  try {
    const before = logIds(h);
    const r = await h.call('company_record_video', {
      work: 'ep01', unit: 'EP1', segment: 1, seconds: 10, on_behalf_of: WHO,
    });
    assert.equal(r.ok, false, '缺 session_key 必须拒');
    assert.match(r.error, /tool:company_record_video/, `错误必须点名写入点，实际：${r.error}`);
    assert.equal(logRows(h).length, before.size, '拒写后不该留下行');
  } finally { await h.dispose(); }
});

test('T6 company_assign 缺两键 ⇒ 在任何改写之前就被拒（席位/作品都不被查，也不留行）', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-attr-t6') });
  try {
    const before = logIds(h);
    const r = await h.call('company_assign', { work: '某作品', stage: 'brief', seat: 'editor-in-chief' });
    assert.equal(r.ok, false, '缺双键必须拒');
    assert.match(r.error, /attribution required \(D17\)/, `拒因必须是署名硬门，实际：${r.error}`);
    assert.equal(logRows(h).length, before.size,
      `派单要写 1~5 条流水，缺键时必须一条都不留，实际 ${JSON.stringify(logRows(h).filter((x) => !before.has(x.id)))}`);
  } finally { await h.dispose(); }
});

test('T7 后门封堵：调用方自己在 args 里写 auto:true 不构成豁免', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-attr-t7') });
  try {
    const before = logIds(h);
    const r = await h.call('company_record_metric', metricArgs({ auto: true }));
    assert.equal(r.ok, false, 'auto 只能由插件内部构造；模型自报 auto:true 必须无效');
    assert.match(r.error, /on_behalf_of/);
    assert.equal(logRows(h).length, before.size, '自报 auto 也不能留下行');
  } finally { await h.dispose(); }
});

/* ══ R. 面板路由面：改写与流水是同一次动作的两半 ═══════════════════════════ */

const SLUG = 'trend-scout';
const RELEASE = '/api/content-company/seats/release';
const APPROVE = '/api/content-company/gates/approve';
const busySeat = () => ({
  id: SLUG, slug: SLUG, name: '趋势侦察', kind: 'tool', stage: 'brief', gate: 'G0-brief',
  status: 'busy', currentWork: '某作品', stuckAtGate: 'G0-brief', line: 'novel',
  tools_allow: ['read'], output_contract: { paths: ['library/trends/*.md'] },
});
const panelCtx = () => makeFakeCtx({ worksRoot: mkTmp('cc-attr-r'), seed: { seats: [busySeat()] } });

test('R1 seats/release 缺双键 ⇒ 400 且席位状态照旧 busy（不能只改状态、留一条没人认领的行）', async () => {
  const h = panelCtx();
  try {
    // 基线必须在启动归位之后取：restore()（index.js:112）会把 busy 改写成 interrupted，
    // 抢在它之前读快照会让「被拒的调用没改席位」看起来像改了。
    await h.ready();
    const baseline = h.snapshot().seats.find((s) => s.slug === SLUG);
    const before = logIds(h);
    const r = await h.post(RELEASE, { seat: SLUG, actor: 'panel', reason: '本场无活' });
    assert.equal(r.status, 400, `缺署名应 400，实际 ${r.status} ${JSON.stringify(r.body)}`);
    assert.match(String(r.body.error?.message ?? r.body.error), /on_behalf_of/);
    const seat = h.snapshot().seats.find((s) => s.slug === SLUG);
    assert.equal(seat.status, baseline.status, '席位状态必须与调用前一致（改写与流水同进退）');
    assert.equal(seat.currentWork, baseline.currentWork, 'currentWork 不该被清掉');
    assert.equal(logRows(h).length, before.size, '缺署名时 released 流水一行都不能写');
  } finally { await h.dispose(); }
});

test('R2 gates/approve 缺双键 ⇒ 逐条 refused（理由点名缺的键），stage_log 零增长', async () => {
  const h = panelCtx();
  try {
    const before = logIds(h);
    const r = await h.post(APPROVE, {
      items: [{ work: '某作品', stage: 'script', gate: 'G-script', unit: 'EP01', seat: 'screenwriter' }],
      reason: 'approved from panel', actor: 'panel',
    });
    assert.equal(r.status, 200, `闸接口按条回执，HTTP 仍 200，实际 ${r.status}`);
    const v = r.body.value || {};
    assert.equal((v.refused || []).length, 1, `应逐条拒，实际 ${JSON.stringify(r.body.value)}`);
    assert.match(v.refused[0].reason, /on_behalf_of/, `拒因必须点名缺的键，实际：${v.refused[0].reason}`);
    assert.equal((v.approved || []).length, 0, '缺署名不能有任何一条过闸');
    assert.equal(logRows(h).length, before.size, '拒写的闸行一行都不能留');
  } finally { await h.dispose(); }
});

test('R3 gates/approve 带双键（顶层，面板形状）⇒ 过闸且闸行两列都在', async () => {
  const h = panelCtx();
  try {
    const before = logIds(h);
    const r = await h.post(APPROVE, {
      items: [{ work: '某作品', stage: 'script', gate: 'G-script', unit: 'EP01', seat: 'screenwriter' }],
      reason: 'approved from panel', actor: 'panel', on_behalf_of: WHO, session_key: SESS,
    });
    const v = r.body.value || {};
    assert.equal((v.refused || []).length, 0, `顶层带双键时逐条应回退使用，实际 ${JSON.stringify(v.refused)}`);
    assert.equal((v.approved || []).length, 1, '应恰好一条过闸');
    const added = logRows(h).filter((x) => !before.has(x.id));
    assert.equal(added.length, 1, `应新增一条闸行，实际 ${JSON.stringify(added.map((x) => x.id))}`);
    assert.equal(added[0].on_behalf_of, WHO, '闸行必须落 on_behalf_of');
    assert.equal(added[0].session_key, SESS, '闸行必须落 session_key');
    assert.equal(added[0].actor, 'panel', 'actor 语义不变：写它的执行体仍是 panel（双键是新增两列，不是替换 actor）');
  } finally { await h.dispose(); }
});

test('R4 seats/release 带双键 ⇒ 归位成功且 released 行两列都在（正面路径，证明硬门没把正常动作挡死）', async () => {
  const h = panelCtx();
  try {
    const r = await h.post(RELEASE, { seat: SLUG, actor: '出品人', reason: '本场无活，先归位', ...KEYS() });
    assert.equal(r.status, 200, `带双键应 200，实际 ${r.status} ${JSON.stringify(r.body)}`);
    const seat = h.snapshot().seats.find((s) => s.slug === SLUG);
    assert.equal(seat.status, 'idle', '带双键时正常归位不该被拒');
    const row = logRows(h).find((x) => x.event === 'released');
    assert.ok(row, '应留下 released 流水行');
    assert.equal(row.on_behalf_of, WHO);
    assert.equal(row.session_key, SESS);
  } finally { await h.dispose(); }
});
