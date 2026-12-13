/**
 * 面板载荷 ↔ 路由读取的契约测试（T-PANEL：按钮在，坏在载荷）
 *
 * 这组测试存在的原因不是「路由缺了」，而是**面板发的字段名和路由读的不是同一套**：
 *   · seats/release 路由读 body.seat（index.js:803），面板曾只发 slug: ⇒ slug 恒空 ⇒
 *     `unknown seat: `，按钮永远不可用，还被面板自己显示成「路由未上线」。
 *   · gates/approve 逐条读 item.actor/item.reason，面板只在顶层发 ⇒ 每条人工闸被拒。
 *   · 路由 flat 返回 {ok,approved,refused} 且 HTTP 200，面板 .then 不看 refused ⇒
 *     全拒也弹「批准 × N ok」（假成功）。
 * 所以这里两头都钉：功能面（路由按面板形状必须能过）+ 源码面（面板必须发那些键）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { makeFakeCtx, mkTmp , SIG} from './helpers/fake-ctx.js';

const RELEASE = '/api/content-company/seats/release';
const APPROVE = '/api/content-company/gates/approve';
const SLUG = 'trend-scout';

const busySeat = () => ({
  id: SLUG, slug: SLUG, name: '趋势侦察', kind: 'tool', stage: 'brief', gate: 'G0-brief',
  status: 'busy', currentWork: '某作品', stuckAtGate: 'G0-brief', line: 'novel',
  tools_allow: ['read'], output_contract: { paths: ['library/trends/*.md'] },
});
const ctxFor = () => makeFakeCtx({ worksRoot: mkTmp('cc-panel-contract'), seed: { seats: [busySeat()] } });

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// ── 功能面：路由必须吃得下面板的实际形状 ────────────────────────────────

test('P1 gates/approve：actor/reason 只写在顶层（面板形状）也必须过闸', async () => {
  const h = ctxFor();
  try {
    const r = await h.post(APPROVE, {
      ...SIG, // D17 署名双键：面板真实请求会带（缺键的拒绝行为由 attribution-gate.test.js 专测）
      items: [{ work: '某作品', stage: 'script', gate: 'G-script', unit: 'EP01', seat: 'screenwriter', ...SIG }],
      reason: 'approved from panel', actor: 'panel',
    });
    assert.equal(r.status, 200, `应 200，实际 ${r.status} ${JSON.stringify(r.body)}`);
    const v = r.body.value || {};
    assert.equal((v.refused || []).length, 0,
      `顶层 actor/reason 必须被逐条回退使用，实际 refused=${JSON.stringify(v.refused)}`);
    assert.equal((v.approved || []).length, 1,
      `应过闸 1 条，实际 approved=${JSON.stringify(v.approved)}`);
  } finally {
    await h.dispose();
  }
});

test('P2 gates/approve：一处 actor 都没有时仍须拒（回退不能变成放行）', async () => {
  const h = ctxFor();
  try {
    const r = await h.post(APPROVE, {
      items: [{ work: '某作品', stage: 'script', gate: 'G-script', unit: 'EP01' }],
      reason: '没有署名',
    });
    const v = r.body.value || {};
    assert.equal((v.approved || []).length, 0, '人工闸无 actor 绝不能算过');
    assert.ok((v.refused || []).length === 1, `应拒 1 条，实际 ${JSON.stringify(v)}`);
    assert.match(String(v.refused[0].reason), /actor/, `拒因要点名缺 actor，实际 ${JSON.stringify(v.refused[0])}`);
  } finally {
    await h.dispose();
  }
});

test('P3 seats/release：seat 为主键、slug 作回退，两种载荷都必须可用', async () => {
  for (const body of [{ seat: SLUG, reason: '面板归位' }, { slug: SLUG, reason: '旧载荷' }]) {
    const h = ctxFor();
    try {
      const r = await h.post(RELEASE, { ...SIG, ...body }); // SIG = D17 双键，载荷形状仍按原样测
      assert.equal(r.status, 200, `${JSON.stringify(body)} 应 200，实际 ${r.status} ${JSON.stringify(r.body)}`);
      assert.equal(r.body.value.seat, SLUG, `回执应带 seat，实际 ${JSON.stringify(r.body.value)}`);
      assert.equal(r.body.value.status, 'idle', `席位应归位 idle，实际 ${JSON.stringify(r.body.value)}`);
    } finally {
      await h.dispose();
    }
  }
});

// ── 源码面：面板必须发路由读的那些键（防止再次静默错位）────────────────

test('P4 seats 视图必须发 seat:（曾只发 slug: ⇒ 按钮永不可用）', () => {
  const s = src('../client/views/seats.js');
  assert.match(s, /seat:\s*seat\.slug/, 'client/views/seats.js 的 release 载荷必须含 seat: seat.slug');
  assert.match(s, /missing-route:seats\/release/, '仍要保留路由缺席的提示分支');
  assert.match(s, /seats\/release:fail/, '路由在但拒收时不能伪装成 missing-route');
});

test('P5 gates 视图必须读 refused，不能把被拒显示成已批准', () => {
  const g = src('../client/views/gates.js');
  assert.match(g, /value\.refused|refused\s*=\s*\(value/, 'approve() 必须读回执里的 refused 清单');
  assert.match(g, /gateRefused/, '被拒条目要用 gateRefused 文案显示，不能只弹 ok');
  assert.ok(!/toast\(`\$\{t\('approve'\)\} × \$\{list\.length\} ok`\)/.test(g),
    '不能无条件按请求条数弹成功 toast（HTTP 200 也可能全拒）');
});

test('P6 gateRefused 文案在中英两个 locale 里都存在', () => {
  const p = src('../client/panel.js');
  const hits = (p.match(/gateRefused:/g) || []).length;
  assert.equal(hits, 2, `zh/en 各一份 gateRefused，实际 ${hits} 份`);
});
