/**
 * 契约骨架：席位收单/归位（docs/PLAN-ONE-PLUGIN.md §10.5 席位生命周期 + §十一 P0 三处新能力之一）
 * 路由：POST /api/content-company/seats/release（index.js:525-544）
 *
 * 文档里**没有**写 seats/release 的段落（grep 过 docs/PLAN-ONE-PLUGIN.md 无「收单/归位/busy/stuckAtGate」），
 * 所以本文件按 lead 给的口径写「接口存在 + 回执形状」（m00089/m00109），并只把明显该有却没有的
 * 一条留作预期红（R6：归位日志不带闸名）。R6 的红因标注「契约缺口」，不改 lib。
 *
 * 假定的回执形状（已按实现写，对账用）：
 *   `body = { ok:true, value:{ ok:true, seat:string, status:'idle' } }`（外层是 index.js:435 的统一信封）
 *   失败：`{ ok:false, error:{ message } }` + HTTP 400（index.js:439）
 *   seats 表行：`{ …prior, status:'idle', currentWork:null, stuckAtGate:null,
 *                 releasedAt:ISO, updatedAt:ISO, releaseReason:string|null }`
 *   stage_log 行：id `${slug}-released-${ts}`，`{ event:'released', seat, actor:'company'|body.actor,
 *                 reason, work, line, unit, stage, seq }`
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeFakeCtx, mkTmp , SIG} from './helpers/fake-ctx.js';

const ROUTE = '/api/content-company/seats/release';
const SLUG = 'trend-scout'; // 真实席位（stage=brief），seats/ 归 p0-seats 维护，这里只读

const ctxFor = (seatRow) => makeFakeCtx({
  worksRoot: mkTmp('cc-release'),
  seed: { seats: [seatRow] },
});
// 调用处补 D17 署名双键（裁定 D17）：真实面板请求会带 on_behalf_of / session_key，
// 这里统一在 helper 里补上；本文件断言一律不动（缺键的拒绝行为由 tests/attribution-gate.test.js 专测）。
const release = (h, body) => h.post(ROUTE, { ...SIG, ...body });
const seatRow = (h, slug = SLUG) => h.snapshot().seats.find((s) => s.slug === slug);
const releasedLog = (h) => h.snapshot().stage_log.filter((r) => r.event === 'released');

// seats 表是 per-record（lib/store.js layout:'per-record'），行 id 就是 slug；
// 夹具的 seed 用 row.id 建索引，漏 id 会让这条 seed 进不了表、测到的是 apply() 播种的真席位行。
const busySeat = (over = {}) => ({
  id: SLUG, slug: SLUG, name: '趋势侦察', kind: 'tool', stage: 'brief', gate: 'G0-brief',
  status: 'busy', currentWork: '某作品', stuckAtGate: 'G0-brief', line: 'novel',
  tools_allow: ['read'], output_contract: { paths: ['library/trends/*.md'] }, ...over,
});

test('R1 收单归位：busy ⇒ idle，清掉 currentWork 与 stuckAtGate，留下 releasedAt', async () => {
  const h = ctxFor(busySeat());
  try {
    const r = await release(h, { seat: SLUG, actor: '出品人', reason: '本场无活，先归位' });
    assert.equal(r.status, 200, `应 200，实际 ${r.status} ${JSON.stringify(r.body)}`);
    assert.equal(r.body.ok, true, `回执应 ok:true，实际 ${JSON.stringify(r.body)}`);
    assert.deepEqual(r.body.value, { ok: true, seat: SLUG, status: 'idle' },
      `回执形状假定 {ok,seat,status:'idle'}，实际 ${JSON.stringify(r.body.value)}`);
    const s = seatRow(h);
    assert.equal(s.status, 'idle', '席位状态应回到 idle');
    assert.equal(s.currentWork, null, 'currentWork 应清空（否则下次派单仍认为它在忙）');
    assert.equal(s.stuckAtGate, null, 'stuckAtGate 应清空（闸被打回后归位要一并清掉卡点）');
    assert.match(String(s.releasedAt), /^\d{4}-\d{2}-\d{2}T/, `releasedAt 应是 ISO 时间，实际 ${s.releasedAt}`);
    assert.equal(s.releaseReason, '本场无活，先归位');
  } finally {
    await h.dispose();
  }
});

test('R2 归位必须落 stage_log：event=released + actor 缺省 company + reason 缺省文案', async () => {
  const h = ctxFor(busySeat());
  try {
    await release(h, { seat: SLUG });
    const logs = releasedLog(h);
    assert.equal(logs.length, 1, `应恰好一条 released 日志，实际 ${JSON.stringify(logs)}`);
    const row = logs[0];
    assert.equal(row.seat, SLUG);
    assert.equal(row.actor, 'company', '未带 actor 时应有缺省值（审计不能是空）');
    assert.ok(typeof row.reason === 'string' && row.reason.length > 0, 'reason 不能为空');
    assert.equal(row.work, '某作品', '日志要带上它刚才在做的作品，便于回溯');
    assert.ok(Number.isInteger(row.seq), `seq 应是整数序号，实际 ${row.seq}`);
  } finally {
    await h.dispose();
  }
});

test('R3 未知席位 ⇒ 400 + ok:false + 点名 slug（不能静默成功）', async () => {
  const h = ctxFor(busySeat());
  try {
    const r = await release(h, { seat: 'no-such-seat', actor: '出品人' });
    assert.equal(r.status, 400, `未知席位应 400，实际 ${r.status}`);
    assert.equal(r.body.ok, false);
    assert.match(r.body.error.message, /unknown seat/, `错误应点名 unknown seat，实际 ${JSON.stringify(r.body.error)}`);
    assert.match(r.body.error.message, /no-such-seat/, '错误里要带上被拒的 slug');
    assert.equal(releasedLog(h).length, 0, '失败不能留下 released 日志');
  } finally {
    await h.dispose();
  }
});

test('R4 幂等：idle 席位再收单仍 idle，且不写坏契约字段', async () => {
  const h = ctxFor(busySeat({ status: 'idle', currentWork: null, stuckAtGate: null }));
  try {
    const r1 = await release(h, { seat: SLUG, reason: '第一次' });
    const r2 = await release(h, { seat: SLUG, reason: '第二次（幂等）' });
    assert.equal(r2.body.value.status, 'idle', `重复收单应仍是 idle，实际 ${JSON.stringify(r2.body.value)}`);
    assert.equal(r1.body.value.seat, r2.body.value.seat);
    const s = seatRow(h);
    // 收单只改状态，不许把席位身份/契约写丢（seats 表行是从 prior 展开的，回归防线）
    for (const k of ['slug', 'name', 'kind', 'stage', 'gate', 'output_contract', 'tools_allow']) {
      assert.ok(s[k] !== undefined, `收单后席位应保留 ${k}`);
    }
    assert.equal(s.slug, SLUG);
    assert.equal(releasedLog(h).length, 2, '两次收单应各留一条日志（幂等不等于抹历史）');
  } finally {
    await h.dispose();
  }
});

test('R5 只改状态：收单不动 works / handoffs（读用与状态用分离）', async () => {
  const h = makeFakeCtx({
    worksRoot: mkTmp('cc-release-5'),
    seed: { seats: [busySeat()], works: [{ id: '某作品', line: 'novel', stage: 'brief' }] },
  });
  try {
    const worksBefore = JSON.stringify(h.snapshot().works);
    const handoffsBefore = JSON.stringify(h.snapshot().handoffs);
    await release(h, { seat: SLUG, actor: '出品人' });
    assert.equal(JSON.stringify(h.snapshot().works), worksBefore, '收单不该改 works 表');
    assert.equal(JSON.stringify(h.snapshot().handoffs), handoffsBefore, '收单不该改 handoffs 表');
  } finally {
    await h.dispose();
  }
});

test('R6 卡在人工闸上的席位归位时，日志要带上卡住的闸名（当前预期红·契约缺口）', async () => {
  const h = ctxFor(busySeat({ stuckAtGate: 'G-script' }));
  try {
    await release(h, { seat: SLUG, actor: '出品人', reason: '剧本被打回，先收单' });
    const row = releasedLog(h)[0];
    assert.ok(row, '应有一条 released 日志');
    // 契约缺口：归位日志只写 reason 自由文本，不带 gate 字段 ⇒ 事后无法按闸检索「哪张卡被收单清掉了」。
    assert.equal(row.gate, 'G-script',
      '契约缺口：seats/release 的 stage_log 不带 gate（stuckAtGate 被清掉后闸信息就丢了）');
  } finally {
    await h.dispose();
  }
});
