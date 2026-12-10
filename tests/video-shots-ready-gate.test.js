/**
 * 契约 T3：G2 闸在影像线的落地（B6 分镜质量，docs/P1-VIDEO-SCOPE.md:70-75）。
 *
 * 验收标准（文档原文）：「未登记分镜（无 `storyboard/shots-*.md` 或闸未过）时
 *  `company_assign stage:shots_ready` 返回 `ok:false` + `missingGates`」。
 *
 * 实现的两个半边（都已核对代码）：
 *  - 闸半边：gatesForStage('shots_ready') 已回 ['G5-canvas-approve']
 *    （GATES['G5-canvas-approve'].alsoStages 含 shots_ready/assets）⇒ 不新建闸 id。
 *  - 文件半边：STAGE_REQUIREMENTS.shots_ready.inputs 是精确路径 ['script.md']，
 *    checkInputs 只做 fs.existsSync ⇒ 通配进不了 inputs。
 *    新增 STAGE_INPUT_GLOBS.video.shots_ready = [{pattern:'storyboard/shots-*.md'}]
 *    + matchAnyInput() 做单 `*`（不跨 /）的目录内匹配；缺失时 label 落进 missing。
 *  - novel 线不在这张表里 ⇒ 行为逐字节不变（G3 组专门反证）。
 *
 * 三组：C 组＝纯函数（STAGE_INPUT_GLOBS / matchAnyInput / checkInputs），
 *       D 组＝工具层 company_assign（真实打回/放行 + stage_log 审计），
 *       G 组＝novel 线不受影响。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  checkInputs, matchAnyInput, STAGE_INPUT_GLOBS, STAGE_REQUIREMENTS,
  gatesForStage, GATES, LINE_STAGES,
} from '../lib/tools.js';
import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';

const GATE = 'G5-canvas-approve';
const WORK = '测试影像作品';

/** 影像线里 shots_ready 之前的所有阶段（除目标阶段外）都已完成的 handoffs。 */
function priorHandoffs(workId, line = 'video') {
  const completedAt = new Date().toISOString();
  return LINE_STAGES[line]
    .slice(0, LINE_STAGES[line].indexOf('shots_ready'))
    .map((stage) => ({ work: workId, stage, from: 'a', to: 'b', inputs: [], outputs: [], completedAt }));
}

/** 造作品目录：写到哪一步由 stages 参数决定（script.md / storyboard/shots-*.md）。 */
function makeWorkDir(worksRoot, workId, { withScript = true, withShots = false, shotsName = 'shots-ep1.md' } = {}) {
  const dir = path.join(worksRoot, workId);
  fs.mkdirSync(path.join(dir, 'handoff'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'brief.md'), '# 立项\n');
  fs.writeFileSync(path.join(dir, 'bible.md'), '# 设定集\n');
  if (withScript) fs.writeFileSync(path.join(dir, 'script.md'), '# 剧本\n');
  if (withShots) {
    fs.mkdirSync(path.join(dir, 'storyboard'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'storyboard', shotsName), '# 分镜表\n');
  }
  return dir;
}

const approvedRow = (workId) => ({
  id: `${workId}-gate-approved`, work: workId, line: 'video', unit: null,
  stage: GATES[GATE].stage, seq: 1, at: new Date().toISOString(),
  event: 'gate', gate: GATE, decision: 'approved', actor: '出品人', reason: '测试批准', humanRequired: true,
});

// ── C 组：纯函数 ─────────────────────────────────────────────────────────────
test('C1 结构：通配前置只登记在 video 线 shots_ready，且精确 inputs 未被改动', () => {
  assert.deepEqual(
    (STAGE_INPUT_GLOBS.video.shots_ready || []).map((g) => g.pattern),
    ['storyboard/shots-*.md'],
    '影像线 shots_ready 要有分镜表通配前置',
  );
  // novel 线整条不在这张表里 ⇒ 任何阶段都不因这张表多前置
  for (const stage of LINE_STAGES.novel) {
    assert.equal((STAGE_INPUT_GLOBS.novel || {})[stage], undefined, `novel 线 ${stage} 不该被加通配前置`);
  }
  assert.deepEqual(STAGE_REQUIREMENTS.shots_ready.inputs, ['script.md'], '精确 inputs 不能被塞通配（existsSync 会当字面名）');
});

test('C2 matchAnyInput：命中分镜表、忽略不同名/不同目录的文件、目录缺失时 null', () => {
  const root = mkTmp('cc-shots-glob');
  try {
    assert.equal(matchAnyInput(root, 'storyboard/shots-*.md').matched, null, '空目录（连 storyboard 都没有）⇒ 未命中');

    fs.mkdirSync(path.join(root, 'storyboard'), { recursive: true });
    fs.writeFileSync(path.join(root, 'storyboard', 'notes.md'), '# 不是分镜表\n');
    assert.equal(matchAnyInput(root, 'storyboard/shots-*.md').matched, null, '只有非分镜表文件 ⇒ 仍算缺');

    fs.writeFileSync(path.join(root, 'storyboard', 'shots-ep2.md'), '# 分镜表\n');
    fs.writeFileSync(path.join(root, 'storyboard', 'shots-ep1.md'), '# 分镜表\n');
    const hit = matchAnyInput(root, 'storyboard/shots-*.md');
    assert.equal(hit.matched, 'storyboard/shots-ep1.md', '命中要给出可核对的相对路径（排序取首）');
    assert.equal(hit.pattern, 'storyboard/shots-*.md');

    // `*` 不跨目录分隔符：storyboard/x/shots-ep1.md 不算 shots_ready 的分镜表
    const nested = mkTmp('cc-shots-glob-nested');
    fs.mkdirSync(path.join(nested, 'storyboard', 'x'), { recursive: true });
    fs.writeFileSync(path.join(nested, 'storyboard', 'x', 'shots-ep1.md'), '# 放错层\n');
    assert.equal(matchAnyInput(nested, 'storyboard/shots-*.md').matched, null, '`*` 不得跨 / 匹配');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C3 checkInputs（video/shots_ready）：缺分镜表 ⇒ missing 点名 storyboard/shots-*.md', () => {
  const root = mkTmp('cc-shots-missing');
  try {
    makeWorkDir(root, WORK, { withShots: false });
    const chk = checkInputs(path.join(root, WORK), 'shots_ready', priorHandoffs(WORK), 'video', []);
    assert.ok(chk.missing.includes('storyboard/shots-*.md'),
      `缺分镜表要落进 missing，实际 missing=${JSON.stringify(chk.missing)}`);
    assert.deepEqual(chk.missingStages, [], '唯一变量是分镜表文件，阶段序不该也报错（否则测不到这条）');
    assert.equal(chk.lineKnown, true);
    // 闸半边（前置事实）：闸 id 不用新建
    assert.deepEqual(gatesForStage('shots_ready'), [GATE]);
    assert.deepEqual(chk.missingGates, [GATE], '没有 approved 闸行 ⇒ missingGates 含 G5-canvas-approve');
    assert.equal(chk.gateBlocked, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C4 checkInputs（video/shots_ready）：有分镜表 + 闸已批 ⇒ 前置与闸都干净', () => {
  const root = mkTmp('cc-shots-ready');
  try {
    makeWorkDir(root, WORK, { withShots: true });
    const chk = checkInputs(path.join(root, WORK), 'shots_ready', priorHandoffs(WORK), 'video', [approvedRow(WORK)]);
    assert.deepEqual(chk.missing, [], `分镜表已落盘仍被打回：${JSON.stringify(chk.missing)}`);
    assert.deepEqual(chk.missingGates, [], '闸已批 ⇒ 不该再报缺闸');
    assert.equal(chk.gateBlocked, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C5 checkInputs：script.md 缺失与分镜表缺失各记一条（不互相掩盖）', () => {
  const root = mkTmp('cc-shots-both');
  try {
    makeWorkDir(root, WORK, { withScript: false, withShots: false });
    const chk = checkInputs(path.join(root, WORK), 'shots_ready', priorHandoffs(WORK), 'video', []);
    assert.deepEqual(chk.missing, ['script.md', 'storyboard/shots-*.md'],
      `两条前置都要如实报出，实际 ${JSON.stringify(chk.missing)}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ── D 组：工具层 company_assign（验收标准的原口径）─────────────────────────
test('D1 company_assign stage:shots_ready：无 storyboard/shots-*.md ⇒ ok:false 并点名缺失', async () => {
  const works = mkTmp('cc-shots-assign-missing');
  const h = makeFakeCtx({ worksRoot: works, config: { dispatchMode: 'assign' } });
  try {
    h.seedWork({ id: WORK, line: 'video', stage: 'storyboard' });
    for (const hd of priorHandoffs(WORK)) h.seedHandoff({ work: hd.work, stage: hd.stage, completedAt: hd.completedAt });
    makeWorkDir(works, WORK, { withShots: false });

    const r = await h.call('company_assign', {
      work: WORK, stage: 'shots_ready', seat: 'storyboard-artist', outputs: ['storyboard/shots-ep1.md'],
    });
    assert.equal(r.ok, false, '没有落盘分镜表却放行进 shots_ready ⇒ 前置失效');
    assert.ok((r.missingInputs || []).includes('storyboard/shots-*.md'),
      `missingInputs 要点名分镜表，实际 ${JSON.stringify(r.missingInputs)}`);
    const snap = h.snapshot();
    assert.equal((snap.handoffs || []).filter((x) => x.work === WORK && x.stage === 'shots_ready').length, 0,
      '打回后不该留下 shots_ready 的 handoff');
    assert.ok((snap.stage_log || []).some((l) => l.event === 'blocked' && l.stage === 'shots_ready'),
      'stage_log 要留下 blocked 审计');
  } finally {
    await h.dispose();
  }
});

test('D2 company_assign stage:shots_ready：闸未过（无 approved 的 G5-canvas-approve）⇒ ok:false + missingGates', async () => {
  const works = mkTmp('cc-shots-assign-gate');
  const h = makeFakeCtx({ worksRoot: works, config: { dispatchMode: 'assign' } });
  try {
    h.seedWork({ id: WORK, line: 'video', stage: 'storyboard' });
    for (const hd of priorHandoffs(WORK)) h.seedHandoff({ work: hd.work, stage: hd.stage, completedAt: hd.completedAt });
    makeWorkDir(works, WORK, { withShots: true }); // 分镜表齐 ⇒ 唯一变量是闸

    const r = await h.call('company_assign', {
      work: WORK, stage: 'shots_ready', seat: 'storyboard-artist', outputs: ['storyboard/shots-ep1.md'],
    });
    assert.equal(r.ok, false, 'G2 侧闸未过却放行 ⇒ 闸在工具层失效');
    assert.ok((r.missingGates || []).includes(GATE),
      `回执要带 missingGates 且点名 ${GATE}，实际 ${JSON.stringify(r.missingGates)}`);
    assert.deepEqual((r.missingInputs || []), [], '不该混入前置缺失（唯一变量是闸）');
  } finally {
    await h.dispose();
  }
});

test('D3 company_assign stage:shots_ready：分镜表已落盘 + 闸已批 ⇒ 放行并写 handoff', async () => {
  const works = mkTmp('cc-shots-assign-pass');
  const h = makeFakeCtx({ worksRoot: works, config: { dispatchMode: 'assign' } });
  try {
    h.seedWork({ id: WORK, line: 'video', stage: 'storyboard' });
    for (const hd of priorHandoffs(WORK)) h.seedHandoff({ work: hd.work, stage: hd.stage, completedAt: hd.completedAt });
    makeWorkDir(works, WORK, { withShots: true });
    h.seedRow('stage_log', approvedRow(WORK));

    const r = await h.call('company_assign', {
      work: WORK, stage: 'shots_ready', seat: 'storyboard-artist', outputs: ['storyboard/shots-ep1.md'],
    });
    assert.equal(r.ok, true, `两项前置都齐仍被打回：${JSON.stringify(r)}`);
    assert.ok((h.snapshot().handoffs || []).some((x) => x.work === WORK && x.stage === 'shots_ready'),
      '放行要留下 handoff');
  } finally {
    await h.dispose();
  }
});

// ── G 组：novel 线不受影响 ───────────────────────────────────────────────────
test('G1 novel 线：qc 阶段的前置与旧版一致（不因为通配表多东西）', () => {
  const root = mkTmp('cc-shots-novel');
  try {
    const dir = path.join(root, '某网文');
    fs.mkdirSync(path.join(dir, 'draft'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'verify'), { recursive: true });
    const chk = checkInputs(dir, 'qc', [], 'novel', []);
    assert.deepEqual(chk.missing, [], `novel 线 qc 前置不该变：${JSON.stringify(chk.missing)}`);
    assert.deepEqual(chk.gates, ['G4-review', 'G4-deflash'], 'novel 线 qc 的闸登记是既有口径，不该被这张表改动');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('G2 novel 线派单 shots_ready 仍按「不在这条线的阶段序里」打回（旧行为不变）', async () => {
  const works = mkTmp('cc-shots-novel-assign');
  const h = makeFakeCtx({ worksRoot: works });
  try {
    h.seedWork({ id: '某网文', line: 'novel', stage: 'draft' });
    const r = await h.call('company_assign', { work: '某网文', stage: 'shots_ready', seat: 'storyboard-artist' });
    assert.equal(r.ok, false);
    assert.match(String(r.error), /不在作品/, 'novel 线阶段序里没有 shots_ready，理由要如实说明');
  } finally {
    await h.dispose();
  }
});
