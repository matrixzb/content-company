// B1（2026-12-17 comic 线）：line_stages 按线附加阶段 + seatStagesOf 并集匹配。
// 全部合成夹具——不依赖真实 seats/*.json（continuity-editor 的 comic qc 适配由席位侧另行落盘）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSeat, seatStagesOf, claimEligibility, declineHandoff, forceAssignOnAllDecline } from '../lib/tools.js';

const base = (over = {}) => ({
  slug: 'x', name: 'X 席', kind: 'expert', expert_source: 'custom-test',
  stage: 'verify', tools_allow: [], ...over,
});

test('normalizeSeat: 未声明 line_stages 时给空对象（旧席位行为不变）', () => {
  const seat = normalizeSeat(base(), 't.json');
  assert.deepEqual(seat.line_stages, {});
  assert.deepEqual(seatStagesOf(seat), ['verify']);
});

test('normalizeSeat: 合法 line_stages 透传，seatStagesOf 取并集', () => {
  const seat = normalizeSeat(base({ line_stages: { comic: ['qc'] } }), 't.json');
  assert.deepEqual(seat.line_stages, { comic: ['qc'] });
  assert.deepEqual([...seatStagesOf(seat)].sort(), ['qc', 'verify']);
});

test('normalizeSeat: 主阶段与附加阶段同名时去重', () => {
  const seat = normalizeSeat(base({ line_stages: { comic: ['verify'] } }), 't.json');
  assert.deepEqual(seatStagesOf(seat), ['verify']);
});

test('normalizeSeat: line_stages 违例抛错（fail-closed，不静默丢弃）', () => {
  assert.throws(() => normalizeSeat(base({ line_stages: { manga: ['qc'] } }), 't.json'), /line_stages key manga/);
  assert.throws(() => normalizeSeat(base({ line_stages: { comic: ['no-such-stage'] } }), 't.json'), /line_stages\.comic/);
  assert.throws(() => normalizeSeat(base({ line_stages: { comic: 'qc' } }), 't.json'), /line_stages\.comic/);
  assert.throws(() => normalizeSeat(base({ line_stages: ['qc'] }), 't.json'), /must be an object/);
  assert.throws(() => normalizeSeat(base({ line_stages: 'comic' }), 't.json'), /must be an object/);
});

test('claimEligibility: line_stages 让 comic qc 单可接；不匹配阶段仍拦', () => {
  const seat = normalizeSeat(base({ slug: 'cont', line_stages: { comic: ['qc'] } }), 't.json');
  const ok = claimEligibility({ seat, stage: 'qc', line: 'comic' });
  assert.ok(ok.eligible, ok.reason);
  const bad = claimEligibility({ seat, stage: 'lettering' });
  assert.ok(!bad.eligible);
  assert.ok(bad.blockers.some((b) => b.includes('阶段不匹配')));
});

test('declineHandoff: redirect 目标经 line_stages 覆盖该单阶段则放行', () => {
  const target = normalizeSeat(base({ slug: 'cont', line_stages: { comic: ['qc'] } }), 't.json');
  const me = normalizeSeat(base({ slug: 'other' }), 't.json');
  const other2 = normalizeSeat(base({ slug: 'other2', stage: 'script' }), 't.json');
  const seats = [target, me, other2];
  const r1 = declineHandoff({ handoff: { stage: 'qc', outputs: [] }, seat: me, seats, redirect_to: 'cont', reason: 'r' });
  assert.ok(r1.ok, r1.error);
  const r2 = declineHandoff({ handoff: { stage: 'verify', outputs: [] }, seat: me, seats, redirect_to: 'other2', reason: 'r' });
  assert.ok(!r2.ok);
});

test('forceAssignOnAllDecline: line_stages 覆盖该阶段的席位进强指派候选', () => {
  const cont = normalizeSeat(base({ slug: 'cont', line_stages: { comic: ['qc'] } }), 't.json');
  const r = forceAssignOnAllDecline({ seats: [cont], stage: 'qc' });
  assert.ok(r.seat && r.seat.slug === 'cont', r.reason);
  const r2 = forceAssignOnAllDecline({ seats: [cont], stage: 'lettering' });
  assert.ok(!r2.seat);
});
