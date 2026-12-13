/**
 * 契约 5：认单制（§十一 P0「认单制默认开」，口径见 docs/0002 的 2026-12-10 修订）。
 *
 * 三层：
 *  A. 纯函数 claimEligibility / declineHandoff / forceAssignOnAllDecline（lib/tools.js:643/:696/:740）
 *  B. 工具层 company_assign 在 claim 模式下是否真跑 claimEligibility（不合格 ⇒ 不落 handoff）
 *  C. 路由 /dispatch/claim（accept / decline）与 /dispatch/resolve（全员拒单 ⇒ 强指派）
 *
 * 席位口径取自 seats/*.json 原文（seats/ 归 p0-seats，本测试只读）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  claimEligibility, declineHandoff, forceAssignOnAllDecline,
  seatStageOf, isOpenHandoff, unpassedGates, gatesForStage,
} from '../lib/tools.js';
import { makeFakeCtx, SEATS_DIR, mkTmp , SIG} from './helpers/fake-ctx.js';

const seatOf = (slug) => JSON.parse(fs.readFileSync(path.join(SEATS_DIR, `${slug}.json`), 'utf8'));
const ALL_SEATS = fs.readdirSync(SEATS_DIR).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(fs.readFileSync(path.join(SEATS_DIR, f), 'utf8')));

const CHIEF = seatOf('editor-in-chief');        // stage=brief, gate=G0-brief, paths=['brief.md']
const ARCHITECT = seatOf('story-architect');    // stage=script, gate=G-script
const WRITER = seatOf('screen-writer');         // stage=script, gate=G-script
const WORK = '认单测试作品';

/** 让「闸」不再是变量：把该阶段全部闸写成已批。 */
const approvedGates = (stage, work = WORK) =>
  gatesForStage(stage).map((g) => ({ kind: 'gate', gate: g, decision: 'approved', work }));

function seedApprovedGate(h, gate, work = WORK, stage = null) {
  h.seedRow('stage_log', {
    work, line: 'novel', unit: null, stage: stage || gatesForStage(gate)[0] || null, seq: 1,
    at: new Date().toISOString(), event: 'gate', kind: 'gate',
    gate, decision: 'approved', actor: 'test', reason: '测试预置：闸已过',
  });
}

/**
 * 把「前置」也变成常量：script 阶段要 bible.md 存在 + novel 线上 brief/bible 两阶段有已完成 handoff。
 * 不满足时 company_assign 会先以 missing prerequisites 打回（那是另一条闸，会盖掉认单判定），
 * 所以 B/C 组必须先调它，红的才是认单本身。
 */
function readyForScript(works, h, work = WORK) {
  fs.mkdirSync(path.join(works, work), { recursive: true });
  fs.writeFileSync(path.join(works, work, 'bible.md'), '# 设定集（测试预置）\n');
  h.seedWork({ id: work, line: 'novel', stage: 'bible' });
  h.seedHandoff({ work, stage: 'brief', to: 'editor-in-chief' });
  h.seedHandoff({ work, stage: 'bible', to: 'editor-in-chief' });
  seedApprovedGate(h, 'G-script', work, 'script');
}

// ── A 组：纯函数 ──────────────────────────────────────────────────────────

test('A0 辅助口径：seatStageOf / isOpenHandoff / unpassedGates', () => {
  assert.equal(seatStageOf(ARCHITECT), 'script');
  assert.equal(seatStageOf({ stage: 'brief', trigger: { stage: 'qc' } }), 'qc', '按需岗归属 trigger.stage');
  assert.equal(isOpenHandoff({ completedAt: null, status: 'assigned' }), true);
  assert.equal(isOpenHandoff({ completedAt: null, status: 'declined' }), false, '已拒单不再占位');
  assert.equal(isOpenHandoff({ completedAt: '2026-12-10T00:00:00Z' }), false);
  assert.deepEqual(unpassedGates('brief', null), [], 'gateRows=null ⇒ 不判闸');
  assert.deepEqual(unpassedGates('brief', []), gatesForStage('brief'), '无闸行 ⇒ 全部未过');
});

test('A1 claimEligibility：阶段不匹配 ⇒ 不接并点名两边阶段', () => {
  const r = claimEligibility({ seat: CHIEF, stage: 'script', openHandoffs: [], gateRows: approvedGates('script') });
  assert.equal(r.eligible, false);
  assert.ok(Array.isArray(r.blockers) && r.blockers.length >= 1, '应返回 blockers[]');
  assert.match(r.reason, /阶段不匹配：该单是 script，席位 editor-in-chief 登记在 brief ⇒ 不接/);
});

test('A2 claimEligibility：同一单已有席位在干 ⇒ 不接（防两席同时干）', () => {
  const r = claimEligibility({
    seat: WRITER, stage: 'script', work: WORK, unit: null,
    openHandoffs: [{ work: WORK, stage: 'script', unit: null, to: 'story-architect', completedAt: null, status: 'assigned' }],
    gateRows: approvedGates('script'),
  });
  assert.equal(r.eligible, false);
  assert.match(r.reason, /同一单已有席位在干：story-architect/);
});

test('A2b claimEligibility：别人已完成的单不占位（同阶段可以再认）', () => {
  const r = claimEligibility({
    seat: WRITER, stage: 'script', work: WORK,
    openHandoffs: [{ work: WORK, stage: 'script', unit: null, to: 'story-architect', completedAt: '2026-12-01T00:00:00Z' }],
    gateRows: approvedGates('script'),
  });
  assert.equal(r.eligible, true, `应可接，实际 ${r.reason}`);
});

test('A3 claimEligibility：本阶段的闸未过 ⇒ 不接（认单不绕闸）', () => {
  const r = claimEligibility({ seat: WRITER, stage: 'script', work: WORK, openHandoffs: [], gateRows: [] });
  assert.equal(r.eligible, false);
  assert.match(r.reason, /阶段 script 的闸未过：G-script ⇒ 不接/);
});

test('A4 claimEligibility：前置缺失 ⇒ 不接（传算好的 prereq）', () => {
  const r = claimEligibility({
    seat: WRITER, stage: 'script', work: WORK, openHandoffs: [], gateRows: approvedGates('script'),
    prereq: { missing: ['structure/outline.md'], missingStages: ['bible'] },
  });
  assert.equal(r.eligible, false);
  assert.match(r.reason, /前置文件缺失：structure\/outline\.md ⇒ 不接/);
  assert.match(r.reason, /前置阶段未完成：bible ⇒ 不接/);
});

test('A5 claimEligibility：全部合格 ⇒ eligible 且 reason 说明可接', () => {
  const r = claimEligibility({
    seat: WRITER, stage: 'script', work: WORK, openHandoffs: [],
    gateRows: approvedGates('script'), prereq: { missing: [], missingStages: [] },
  });
  assert.equal(r.eligible, true, r.reason);
  assert.deepEqual(r.blockers, []);
  assert.match(r.reason, /可接：screen-writer 在 script 有资格认单/);
});

test('A6 claimEligibility：席位缺失 / stage 非法 ⇒ fail closed', () => {
  assert.equal(claimEligibility({ seat: null, stage: 'script' }).eligible, false);
  assert.deepEqual(claimEligibility({ seat: null, stage: 'script' }).blockers, ['seat not found']);
  const bad = claimEligibility({ seat: WRITER, stage: '不存在阶段' });
  assert.equal(bad.eligible, false);
  assert.match(bad.reason, /stage 不存在阶段 不是合法阶段 ⇒ 不接/);
});

test('A7 declineHandoff：说不出归属的拒单不算拒单（不落盘）', () => {
  const handoff = { stage: 'script', to: 'screen-writer', outputs: ['script/screenplay-01.md'] };
  const r = declineHandoff({ handoff, seat: WRITER, seats: ALL_SEATS, redirect_to: '', reason: '手头满' });
  assert.equal(r.ok, false);
  assert.equal(r.patch, undefined, '被拒的拒单不得产出可落盘字段');
  assert.match(r.error, /拒单必须指归属：screen-writer 没有给 redirect_to（说不清该谁接就不算拒单）/);
});

test('A8 declineHandoff：归属必须是席位表里、阶段匹配、契约接得了的席位', () => {
  const handoff = { stage: 'script', to: 'screen-writer', outputs: ['script/screenplay-01.md'] };
  assert.match(declineHandoff({ handoff, seat: WRITER, seats: ALL_SEATS, redirect_to: '不存在席' }).error,
    /redirect_to 不存在席 不在席位表里 ⇒ 不能把单甩给不存在的席位/);
  assert.match(declineHandoff({ handoff, seat: WRITER, seats: ALL_SEATS, redirect_to: 'screen-writer' }).error,
    /redirect_to 不能是拒单席位自己：screen-writer/);
  assert.match(declineHandoff({ handoff, seat: WRITER, seats: null, redirect_to: 'story-architect' }).error,
    /seats 缺失 ⇒ 无法核对归属（fail closed）/);
  // 阶段不匹配：editor-in-chief 登记在 brief
  assert.match(declineHandoff({ handoff, seat: WRITER, seats: ALL_SEATS, redirect_to: 'editor-in-chief' }).error,
    /redirect_to editor-in-chief 接不了这一单：它登记在 brief，该单是 script/);
  // 阶段匹配但产出越权：story-architect 只授权 structure/
  assert.match(declineHandoff({ handoff, seat: WRITER, seats: ALL_SEATS, redirect_to: 'story-architect' }).error,
    /产出越权 script\/screenplay-01\.md/);
});

test('A9 declineHandoff：合格的拒单返回可落盘的 patch（函数本身不写盘）', () => {
  // story-architect 的契约是 structure/，所以这一单的产出写成它的授权范围
  const handoff = { stage: 'script', to: 'screen-writer', outputs: ['structure/outline.md'] };
  const r = declineHandoff({ handoff, seat: WRITER, seats: ALL_SEATS, redirect_to: 'story-architect', reason: '这一稿我更接不了' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.patch.declinedBy, 'screen-writer');
  assert.equal(r.patch.redirectTo, 'story-architect');
  assert.equal(r.patch.declineReason, '这一稿我更接不了');
  assert.match(r.patch.declinedAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('A10 forceAssignOnAllDecline：全员拒单 ⇒ 选阶段匹配 + 契约能接 + 在干最少的席', () => {
  const open = [
    { work: WORK, stage: 'script', unit: null, to: 'story-architect', completedAt: null },
    { work: WORK, stage: 'script', unit: null, to: 'story-architect', completedAt: null },
  ];
  // 这一单的产出落在 story-architect 的契约里、不落 screen-writer 的 ⇒ 候选只有前者
  const declines = [{ handoff: { stage: 'script', outputs: ['structure/outline.md'] } }];
  const r = forceAssignOnAllDecline({ seats: [ARCHITECT, WRITER], stage: 'script', work: WORK, declines, openHandoffs: open });
  assert.equal(r.forced, true);
  assert.equal(r.seat && r.seat.slug, 'story-architect', `实际 ${JSON.stringify(r.candidates)}`);
  assert.equal(r.openCount, 2);
  assert.deepEqual(r.candidates, ['story-architect'], '候选只列契约能接的席位');
  assert.match(r.reason, /全员拒单 ⇒ 总监强指派 story-architect/);
});

test('A10b forceAssignOnAllDecline：两席都能接时选在干最少的那个', () => {
  const declines = [{ handoff: { stage: 'script', outputs: [] } }];
  const open = [{ work: WORK, stage: 'script', unit: null, to: 'story-architect', completedAt: null }];
  const r = forceAssignOnAllDecline({ seats: [ARCHITECT, WRITER], stage: 'script', work: WORK, declines, openHandoffs: open });
  assert.equal(r.seat && r.seat.slug, 'screen-writer', `应选在干最少的 screen-writer，实际 ${JSON.stringify(r.candidates)}`);
  assert.equal(r.openCount, 0);
});

test('A11 forceAssignOnAllDecline：无人能接 ⇒ seat:null，绝不硬塞', () => {
  const r = forceAssignOnAllDecline({
    seats: [ARCHITECT, WRITER], stage: 'script', work: WORK,
    outputs: ['post/final.mp4'], openHandoffs: [],
  });
  assert.equal(r.seat, null);
  assert.equal(r.forced, false);
  assert.deepEqual(r.candidates, []);
  assert.match(r.reason, /没有席位能接这一单（stage=script）/);
});

// ── B 组：company_assign 是否真读认单判定 ────────────────────────────────

test('B1 company_assign 默认 claim：给阶段不匹配的席位派单 ⇒ 不落 handoff', async () => {
  const works = mkTmp('cc-claim-assign');
  fs.mkdirSync(path.join(works, WORK), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    readyForScript(works, h);
    const r = await h.call('company_assign', { ...SIG,
      work: WORK, stage: 'script', seat: 'editor-in-chief', outputs: ['brief.md'],
    });
    assert.equal(r.ok, false, 'claim 模式下阶段不匹配的指派应被拒');
    assert.equal(r.error, 'dispatch rejected by claim guard', `实际回执 ${JSON.stringify(r)}`);
    assert.equal(r.dispatchMode, 'claim', '回执应说明当前口径');
    const hands = h.snapshot().handoffs.filter((x) => x.work === WORK && x.completedAt == null);
    assert.equal(hands.length, 0, `不该落 handoff，实际 ${JSON.stringify(hands)}`);
    const log = h.snapshot().stage_log.filter((x) => x.event === 'claim-declined');
    assert.ok(log.length >= 1, '应留下 claim-declined 审计行');
    assert.match(log[0].reason, /阶段不匹配/);
  } finally {
    await h.dispose();
  }
});

test('B2 company_assign：席位合格时指派语义仍在（兜底不丢）', async () => {
  const works = mkTmp('cc-assign-claim-ok');
  fs.mkdirSync(path.join(works, WORK), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    readyForScript(works, h);
    const r = await h.call('company_assign', { ...SIG,
      work: WORK, stage: 'script', seat: 'story-architect', outputs: ['structure/outline.md'],
    });
    assert.equal(r.ok, true, `合格指派应放行，实际 ${JSON.stringify(r)}`);
    assert.equal(h.snapshot().handoffs.filter((x) => x.work === WORK && x.completedAt == null).length, 1);
  } finally {
    await h.dispose();
  }
});

test('B3 dispatchMode=assign 时不跑认单判定（口径可切回）', async () => {
  const works = mkTmp('cc-assign-mode');
  fs.mkdirSync(path.join(works, WORK), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works, config: { dispatchMode: 'assign' } });
  try {
    readyForScript(works, h);
    const r = await h.call('company_assign', { ...SIG,
      work: WORK, stage: 'script', seat: 'editor-in-chief', outputs: ['brief.md'],
    });
    const hands = h.snapshot().handoffs.filter((x) => x.work === WORK && x.completedAt == null);
    if (r.ok === false) {
      assert.notEqual(r.error, 'dispatch rejected by claim guard', 'assign 模式不应被认单闸打回');
    }
    assert.equal(hands.length, 1, `assign 模式应照旧落 handoff（写权内），实际 ${JSON.stringify(hands)}`);
  } finally {
    await h.dispose();
  }
});

test('B4 配置口径：缺省是 claim，可切 assign，非法值报错（走 /api/content-company/config）', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-config-claim') });
  try {
    const got = await h.post('/api/content-company/config', {});
    assert.equal(got.status, 200, `路由应可达，实际 ${JSON.stringify(got.body)}`);
    const v = got.body.value || got.body;
    assert.equal(v.dispatchMode, 'claim', `缺省应 claim，实际 ${JSON.stringify(v)}`);
    const set = await h.post('/api/content-company/config', { dispatchMode: 'assign' });
    assert.equal((set.body.value || set.body).dispatchMode, 'assign');
    const bad = await h.post('/api/content-company/config', { dispatchMode: '随便' });
    assert.notEqual(bad.status, 200, '非法口径应报错');
    // 状态视图要如实报告当前口径（前端据此显示「认单中 / 指派中」）
    const st = await h.call('company_status', {});
    assert.ok(Array.isArray(st.seats) && st.seats.length, `seats[] 应存在，实际 ${Object.keys(st)}`);
    assert.equal(st.seats[0].dispatchMode, 'assign', 'seats[] 每行应带 dispatchMode');
  } finally {
    await h.dispose();
  }
});

// ── C 组：认单 / 拒单 / 收口路由 ─────────────────────────────────────────

test('C1 /dispatch/claim accept：合格席位认单 ⇒ handoff status=claimed', async () => {
  const works = mkTmp('cc-claim-accept');
  fs.mkdirSync(path.join(works, WORK), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    readyForScript(works, h);
    const r = await h.post('/api/content-company/dispatch/claim', { ...SIG,
      work: WORK, stage: 'script', seat: 'screen-writer', decision: 'accept',
      outputs: ['script/screenplay-01.md'],
    });
    assert.equal(r.status, 200, `路由应可达，实际 ${JSON.stringify(r.body)}`);
    const v = r.body.value || r.body;
    assert.equal(v.ok, true, `认单应成功，实际 ${JSON.stringify(v)}`);
    const hands = h.snapshot().handoffs.filter((x) => x.work === WORK && x.completedAt == null);
    assert.equal(hands.length, 1, JSON.stringify(hands));
    assert.equal(hands[0].to, 'screen-writer');
    assert.equal(hands[0].status, 'claimed');
    assert.ok(h.snapshot().stage_log.some((x) => x.event === 'claimed'), '应有 claimed 审计行');
  } finally {
    await h.dispose();
  }
});

test('C2 /dispatch/claim decline：说不出归属的拒单被打回且不写盘', async () => {
  const works = mkTmp('cc-claim-decline-bad');
  fs.mkdirSync(path.join(works, WORK), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    readyForScript(works, h);
    const pre = await h.post('/api/content-company/dispatch/claim', { ...SIG,
      work: WORK, stage: 'script', seat: 'screen-writer', decision: 'accept',
      outputs: ['script/screenplay-01.md'],
    });
    assert.equal((pre.body.value || pre.body).ok, true, JSON.stringify(pre.body));
    const r = await h.post('/api/content-company/dispatch/claim', { ...SIG,
      work: WORK, stage: 'script', seat: 'screen-writer', decision: 'decline', reason: '手头满',
    });
    const v = r.body.value || r.body;
    assert.equal(v.ok, false, '无 redirect_to 的拒单应被打回');
    assert.match(JSON.stringify(v), /拒单必须指归属/);
    const hands = h.snapshot().handoffs.filter((x) => x.work === WORK && x.completedAt == null);
    assert.equal(hands.length, 1, '拒单被拒后不得新增 handoff');
    assert.notEqual(hands[0].status, 'declined', '被拒的拒单不得把在干的单标成 declined');
  } finally {
    await h.dispose();
  }
});

test('C3 /dispatch/claim decline 带归属 ⇒ 原单标 declined 并记下 redirect_to', async () => {
  const works = mkTmp('cc-claim-decline-ok');
  const h = makeFakeCtx({ worksRoot: works });
  try {
    readyForScript(works, h);
    // 不写 outputs：拒单要能把单甩给 story-architect，写死 screen-writer 的产出会判它越权
    await h.post('/api/content-company/dispatch/claim', { ...SIG,
      work: WORK, stage: 'script', seat: 'screen-writer', decision: 'accept',
    });
    const r = await h.post('/api/content-company/dispatch/claim', { ...SIG,
      work: WORK, stage: 'script', seat: 'screen-writer', decision: 'decline',
      redirect_to: 'story-architect', reason: '结构这块架构师更合适',
    });
    const v = r.body.value || r.body;
    assert.equal(v.ok, true, `带归属的拒单应成立，实际 ${JSON.stringify(v)}`);
    const hands = h.snapshot().handoffs.filter((x) => x.work === WORK && x.completedAt == null);
    assert.equal(hands.length, 1, '拒单不应新建 handoff');
    assert.equal(hands[0].status, 'declined');
    assert.equal(hands[0].completedAt ?? null, null, '拒单不是完成，completedAt 须为 null');
    assert.equal(hands[0].redirectTo, 'story-architect');
  } finally {
    await h.dispose();
  }
});

test('C4 /dispatch/resolve：全员拒单 ⇒ 总监强指派一人并带 forced:true', async () => {
  const works = mkTmp('cc-claim-resolve');
  fs.mkdirSync(path.join(works, WORK), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    readyForScript(works, h);
    const accept = await h.post('/api/content-company/dispatch/claim', { ...SIG,
      work: WORK, stage: 'script', seat: 'screen-writer', decision: 'accept',
    });
    assert.equal((accept.body.value || accept.body).ok, true, JSON.stringify(accept.body));
    const decline = await h.post('/api/content-company/dispatch/claim', { ...SIG,
      work: WORK, stage: 'script', seat: 'screen-writer', decision: 'decline',
      redirect_to: 'story-architect', reason: '我接不了',
    });
    assert.equal((decline.body.value || decline.body).ok, true, JSON.stringify(decline.body));

    const r = await h.post('/api/content-company/dispatch/resolve', { ...SIG, work: WORK, stage: 'script' });
    const v = r.body.value || r.body;
    assert.equal(v.ok, true, `收口应强指派，实际 ${JSON.stringify(v)}`);
    assert.equal(v.forced, true);
    // 候选是两个 script 岗（都阶段匹配、契约能接），选谁由「在干最少」定，但必须在候选里
    assert.ok(['story-architect', 'screen-writer'].includes(v.seat), `应指派 stage=script 的席位，实际 ${v.seat}`);
    const forced = h.snapshot().handoffs.filter((x) => x.work === WORK && x.forced === true);
    assert.equal(forced.length, 1, JSON.stringify(h.snapshot().handoffs));
    assert.equal(forced[0].to, v.seat);
    assert.ok(h.snapshot().stage_log.some((x) => x.event === 'forced-assign'), '应有 forced-assign 审计行');
  } finally {
    await h.dispose();
  }
});

test('C5 /dispatch/resolve：没人可接时不硬指派', async () => {
  const works = mkTmp('cc-claim-resolve-none');
  fs.mkdirSync(path.join(works, WORK), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    readyForScript(works, h);
    const r = await h.post('/api/content-company/dispatch/resolve', { ...SIG, work: WORK, stage: 'script' });
    const v = r.body.value || r.body;
    assert.equal(v.ok, false, `没有拒单/无人可接都不应指派，实际 ${JSON.stringify(v)}`);
    assert.equal(h.snapshot().handoffs.filter((x) => x.work === WORK && x.completedAt == null).length, 0,
      '没人可接时不该落任何未完成 handoff');
  } finally {
    await h.dispose();
  }
});
