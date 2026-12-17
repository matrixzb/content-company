/**
 * 契约 3：G-script 剧本闸（docs/PLAN-ONE-PLUGIN.md §10.5:293-331、§十一 P0:335）。
 *
 * 口径（以代码为准，lead 已确认闸 id 就是 G-script）：
 *  - lib/tools.js 的 GATES['G-script'] = { stage:'script', approver:'出品人', batchable:true }
 *  - STAGE_REQUIREMENTS.script = { inputs:['bible.md'], humanRequired:true, gate:'G-script', batchable:true }
 *  - gatesForStage('script') = ['G-script']
 *    ⇒ 实现把「G-script 未过」挂在 **进入 script 阶段的派单** 上（checkInputs 的 gate 判定 +
 *      guardDispatch 的闸判定）。文档说的「过 G-script 才能进分镜/进审稿」在代码里体现为：
 *      script 这一段的闸不过，script 派单不进，后续阶段更无从谈起（后续阶段还要 missingStages）。
 *      这条差异我在报告里点名，测试按实现断言，不擅自改成文档口径。
 *
 * 两组：C 组＝纯函数（checkInputs / guardDispatch），D 组＝工具层 company_assign + 路由 gates、gates/approve。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  checkInputs, guardDispatch, gatesForStage, normalizeSeat,
  GATES, GATE_IDS, STAGE_REQUIREMENTS,
} from '../lib/tools.js';
import { makeFakeCtx, SEATS_DIR, mkTmp , SIG} from './helpers/fake-ctx.js';

const seatOf = (slug) => normalizeSeat(
  JSON.parse(fs.readFileSync(path.join(SEATS_DIR, `${slug}.json`), 'utf8')), `${slug}.json`,
);

/** 造一个「script 阶段只差闸」的作品目录：bible.md 有、brief/bible 的 handoff 已完成。 */
function makeWorkReadyForScript(worksRoot, workId) {
  const dir = path.join(worksRoot, workId);
  fs.mkdirSync(path.join(dir, 'handoff'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'bible.md'), '# 设定集（测试夹具）\n');
  const completedAt = new Date().toISOString();
  return [
    { work: workId, stage: 'brief', from: 'a', to: 'b', inputs: [], outputs: [], completedAt },
    { work: workId, stage: 'bible', from: 'a', to: 'b', inputs: [], outputs: [], completedAt },
  ];
}

// ── C 组：纯函数层 ──────────────────────────────────────────────────────────
test('C1 G-script 注册在 lib 里：stage=script、人工闸、可整批批准', () => {
  assert.ok(GATES['G-script'], 'GATES 里没有 G-script');
  assert.equal(GATES['G-script'].stage, 'script');
  assert.equal(GATES['G-script'].batchable, true, 'G-script 应可整批批准（§10.5）');
  assert.notEqual(GATES['G-script'].humanRequired, false, 'G-script 是人工闸，不能被标成自动过');
  assert.deepEqual(gatesForStage('script'), ['G-script']);
  assert.equal(STAGE_REQUIREMENTS.script.gate, 'G-script');
  assert.equal(STAGE_REQUIREMENTS.script.humanRequired, true);
});

test('C2 前置都齐但闸未批 ⇒ checkInputs 判定 gateBlocked，missingGates 点名 G-script', () => {
  const works = mkTmp('cc-gscript-pure');
  const workId = '某作品';
  const handoffs = makeWorkReadyForScript(works, workId);

  const chk = checkInputs(path.join(works, workId), 'script', handoffs, 'novel', []);
  assert.deepEqual(chk.missing, [], 'bible.md 已存在，不该报缺输入');
  assert.deepEqual(chk.missingStages, [], 'brief/bible 已完成，不该报缺阶段');
  assert.deepEqual(chk.gates, ['G-script']);
  assert.deepEqual(chk.missingGates, ['G-script']);
  assert.equal(chk.gateBlocked, true, '闸未过必须显式可判定，不能被 missing/missingStages 掩盖');
  assert.equal(chk.batchable, true);
});

test('C3 闸批了（approved 行）⇒ missingGates 清空、gateBlocked=false，可继续', () => {
  const works = mkTmp('cc-gscript-pass');
  const workId = '某作品';
  const handoffs = makeWorkReadyForScript(works, workId);
  const approvedRows = [{
    work: workId, event: 'gate', kind: 'gate', gate: 'G-script', decision: 'approved',
    stage: 'script', actor: '出品人（测试）', reason: '测试：剧本方向确认',
  }];

  const chk = checkInputs(path.join(works, workId), 'script', handoffs, 'novel', approvedRows);
  assert.deepEqual(chk.missingGates, [], `闸已批却仍判未过：${JSON.stringify(chk.missingGates)}`);
  assert.equal(chk.gateBlocked, false);
});

test('C4 闸行存在但 decision=rejected ⇒ 不算过闸（打回不能被当批准）', () => {
  const works = mkTmp('cc-gscript-reject');
  const workId = '某作品';
  const handoffs = makeWorkReadyForScript(works, workId);
  const rows = [{
    work: workId, event: 'gate', kind: 'gate', gate: 'G-script', decision: 'rejected',
    actor: '出品人（测试）', reason: '测试：打回重写',
  }];
  const chk = checkInputs(path.join(works, workId), 'script', handoffs, 'novel', rows);
  assert.deepEqual(chk.missingGates, ['G-script'], 'rejected 的闸行不得被当成批准');
  assert.equal(chk.gateBlocked, true);
});

test('C5 guardDispatch：产出落在授权目录内但 G-script 未过 ⇒ 打回并点名闸', () => {
  const seat = seatOf('screen-writer');
  const g = guardDispatch({
    seat, stage: 'script',
    outputs: ['script/screenplay-ep1.md'], // screen-writer 声明 script/screenplay-*.md 之内
    gateRows: [], work: '某作品',
  });
  assert.equal(g.ok, false, '闸未过却放行 ⇒ G-script 闸失效');
  assert.ok(g.blocked.some((b) => /G-script/.test(b)), `blocked 应点名 G-script，实际 ${JSON.stringify(g.blocked)}`);
  // 反证：这条不是写权造成的，写权本身是干净的
  const clean = guardDispatch({ seat, stage: 'script', outputs: ['script/screenplay-ep1.md'], gateRows: [], work: '某作品' });
  assert.deepEqual(clean.contract.violations, [], `写权不该报错（否则测不到闸）：${JSON.stringify(clean.contract.violations)}`);
});

test('C6 guardDispatch：G-script 批准后同一派单放行', () => {
  const seat = seatOf('screen-writer');
  const rows = [{ event: 'gate', kind: 'gate', gate: 'G-script', decision: 'approved', work: '某作品' }];
  const g = guardDispatch({ seat, stage: 'script', outputs: ['script/screenplay-ep1.md'], gateRows: rows, work: '某作品' });
  assert.equal(g.ok, true, `闸已批仍被打回：${JSON.stringify(g.blocked)}`);
});

// ── D 组：工具 / 路由层 ─────────────────────────────────────────────────────
test('D1 company_assign 进 script 阶段：G-script 未批 ⇒ 打回（不写 handoff）', async () => {
  const works = mkTmp('cc-gscript-tool');
  const h = makeFakeCtx({ worksRoot: works });
  try {
    h.seedWork({ id: '某作品', line: 'novel', stage: 'bible' });
    h.seedHandoff({ work: '某作品', stage: 'brief', completedAt: new Date().toISOString() });
    h.seedHandoff({ work: '某作品', stage: 'bible', completedAt: new Date().toISOString() });
    fs.mkdirSync(path.join(works, '某作品'), { recursive: true });
    fs.writeFileSync(path.join(works, '某作品', 'bible.md'), '# 设定集\n');

    const r = await h.call('company_assign', { ...SIG,
      work: '某作品', stage: 'script', seat: 'screen-writer', outputs: ['script/screenplay-ep1.md'],
    });
    assert.equal(r.ok, false, '剧本未过闸就放行进 script ⇒ G-script 闸在工具层失效');
    /*
     * 12-11 翻向（原断言钉的是 'dispatch rejected by write-permission guard'）：
     * 这一路走的是**人工闸未批**分支，与写权越权是两件事——本用例自己就断言
     * violations 为空（"唯一变量是闸"），却钉着写权守卫的文案，等于把误导固化。
     * 写权越权的文案仍由 tests/write-boundary.test.js B1 钉住，两条各归各位。
     */
    assert.equal(r.error, 'dispatch blocked by unapproved human gate',
      `应被派单闸打回（并说清是闸不是写权），实际 error=${r.error}`);
    assert.ok((r.blocked || []).some((b) => /G-script/.test(b)),
      `回执要写明卡在哪个闸，实际 blocked=${JSON.stringify(r.blocked)}`);
    assert.deepEqual((r.violations || []), [], '不该混入写权违规（唯一变量是闸）');

    const snap = h.snapshot();
    const handoffs = (snap.handoffs || []).filter((x) => x.work === '某作品' && x.stage === 'script');
    assert.equal(handoffs.length, 0, '打回后不该留下 script 的 handoff');
    assert.ok((snap.stage_log || []).some((l) => l.event === 'rejected' && /G-script/.test(String(l.reason))),
      'stage_log 要留下 rejected 审计（带闸名）');
  } finally {
    await h.dispose();
  }
});

test('D2 gates 路由列出 12 个闸与 G-script 的属性（人工闸 + 可整批批准）', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-gates-route') });
  try {
    const r = await h.post('/api/content-company/gates', { work: '某作品' });
    assert.equal(r.status, 200);
    const gv = r.body.value || r.body;
    assert.equal(gv.gates.length, GATE_IDS.length, `闸清单应是 ${GATE_IDS.length} 项，实际 ${gv.gates.length}`);
    const gs = r.body.value.gates.find((g) => g.id === 'G-script');
    assert.ok(gs, 'gates 路由没返回 G-script');
    assert.equal(gs.stage, 'script');
    assert.equal(gs.humanRequired, true, 'G-script 是人工闸');
    assert.equal(gs.batchable, true);
  } finally {
    await h.dispose();
  }
});

test('D3 gates/approve：批准理由可选（不填也能过）· 驳回必填理由 · 署名恒必填', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-gate-approve') });
  try {
    // 缺 actor ⇒ 拒（理由填了也白搭：不可审计的批准不算过闸）。
    const noActor = await h.post('/api/content-company/gates/approve', { ...SIG,
      gate: 'G-script', work: '某作品', reason: '方向可以',
    });
    assert.equal(noActor.status, 200);
    const v1 = noActor.body.value || noActor.body;
    assert.ok((v1.refused || []).length >= 1, `缺 actor 的人工闸批准应被拒绝，实际 ${JSON.stringify(noActor.body)}`);
    assert.match(JSON.stringify(v1.refused), /actor/, `拒绝理由要点名 actor，实际 ${JSON.stringify(v1.refused)}`);
    assert.equal((v1.approved || []).length, 0, '被拒的批准不能落库');

    // 批准缺 reason ⇒ 放行（2026-12-16 用户裁定：能走到批准闸＝前面的活已干完且没出差错，批准不再强制填理由）。
    const approveNoReason = await h.post('/api/content-company/gates/approve', { ...SIG,
      gate: 'G-script', work: '某作品', actor: '出品人（测试）',
    });
    const v2 = approveNoReason.body.value || approveNoReason.body;
    assert.deepEqual(v2.refused || [], [], `批准缺 reason 不该被拒，实际 ${JSON.stringify(approveNoReason.body)}`);
    assert.equal((v2.approved || []).length, 1, '批准缺 reason 应放行并落库（理由可选）');

    // 驳回缺 reason ⇒ 拒（打回必须说清哪儿不行，否则执行侧无从改起）。
    const rejectNoReason = await h.post('/api/content-company/gates/approve', { ...SIG,
      gate: 'G-script', work: '某作品', actor: '出品人（测试）', decision: 'rejected',
    });
    const v3 = rejectNoReason.body.value || rejectNoReason.body;
    assert.ok((v3.refused || []).length >= 1, `驳回缺 reason 应被拒绝，实际 ${JSON.stringify(rejectNoReason.body)}`);
    assert.match(JSON.stringify(v3.refused), /reason/, `拒绝理由要点名 reason，实际 ${JSON.stringify(v3.refused)}`);

    // 驳回带 reason ⇒ 放行并落库（decision=rejected）。
    const rejectOk = await h.post('/api/content-company/gates/approve', { ...SIG,
      gate: 'G-script', work: '某作品', actor: '出品人（测试）', decision: 'rejected', reason: '人物设定与设定集不符',
    });
    const v4 = rejectOk.body.value || rejectOk.body;
    assert.deepEqual(v4.refused || [], [], `驳回带 reason 不该被拒，实际 ${JSON.stringify(rejectOk.body)}`);
    assert.equal((v4.approved || []).length, 1, '驳回带 reason 应放行并落库');
  } finally {
    await h.dispose();
  }
});

test('D4 gates/approve 批过 G-script ⇒ 同一派单从打回转放行（闸是唯一的门）', async () => {
  const works = mkTmp('cc-gscript-flow');
  const h = makeFakeCtx({ worksRoot: works });
  try {
    h.seedWork({ id: '某作品', line: 'novel', stage: 'bible' });
    h.seedHandoff({ work: '某作品', stage: 'brief', completedAt: new Date().toISOString() });
    h.seedHandoff({ work: '某作品', stage: 'bible', completedAt: new Date().toISOString() });
    fs.mkdirSync(path.join(works, '某作品'), { recursive: true });
    fs.writeFileSync(path.join(works, '某作品', 'bible.md'), '# 设定集\n');

    const before = await h.call('company_assign', { ...SIG,
      work: '某作品', stage: 'script', seat: 'screen-writer', outputs: ['script/screenplay-ep1.md'],
    });
    assert.equal(before.ok, false, '过闸前必须打回');

    const ap = await h.post('/api/content-company/gates/approve', { ...SIG,
      gate: 'G-script', work: '某作品', actor: '出品人（测试）', reason: '测试：剧本方向确认',
    });
    const apv = ap.body.value || ap.body;
    assert.equal((apv.approved || apv.done || []).length, 1, `批准应落库，实际 ${JSON.stringify(ap.body)}`);

    const after = await h.call('company_assign', { ...SIG,
      work: '某作品', stage: 'script', seat: 'screen-writer', outputs: ['script/screenplay-ep1.md'],
    });
    assert.equal(after.ok, true, `过闸后应可继续，实际 error=${after.error} blocked=${JSON.stringify(after.blocked)}`);
  } finally {
    await h.dispose();
  }
});

test('D5 G-script 不可与不可批量批准的闸混在同一批里（batchable 只对可批的闸生效）', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-gate-batch') });
  try {
    const r = await h.post('/api/content-company/gates/approve', { ...SIG,
      items: [
        { gate: 'G-script', work: '某作品', actor: '出品人（测试）', reason: '整批批准' },
        { gate: 'G7-publish-confirm', work: '某作品', actor: '出品人（测试）', reason: '整批批准' },
      ],
    });
    const bv = r.body.value || r.body;
    assert.equal((bv.approved || bv.done || []).filter((d) => d.gate === 'G-script').length, 1,
      `G-script 可批量批准，应落库，实际 ${JSON.stringify(r.body)}`);
    assert.ok((bv.refused || []).some((x) => x.gate === 'G7-publish-confirm'),
      `不可 batchable 的闸混进批量批准要被拒，实际 ${JSON.stringify(r.body)}`);
  } finally {
    await h.dispose();
  }
});
