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
  checkInputs, matchAnyInput, inspectShotTable, STAGE_INPUT_GLOBS, STAGE_REQUIREMENTS,
  gatesForStage, GATES, LINE_STAGES,
} from '../lib/tools.js';
import { makeFakeCtx, mkTmp , SIG} from './helpers/fake-ctx.js';

const GATE = 'G5-canvas-approve';
const WORK = '测试影像作品';

/** 影像线里 shots_ready 之前的所有阶段（除目标阶段外）都已完成的 handoffs。 */
function priorHandoffs(workId, line = 'video') {
  const completedAt = new Date().toISOString();
  return LINE_STAGES[line]
    .slice(0, LINE_STAGES[line].indexOf('shots_ready'))
    .map((stage) => ({ work: workId, stage, from: 'a', to: 'b', inputs: [], outputs: [], completedAt }));
}

/**
 * 正例分镜表（表格写法，字段对齐席位契约 seats/storyboard-artist.json 的
 * must_answer「每镜的景别/运镜/时长」与画布侧 shots 语义——镜号从 1 递增、
 * duration 为正数秒，见 infinite-canvas production.js:367-369）。
 * 时长刻意混写三种常见口径（`8s` / `0:06` / `5 秒`），因为识别要兼容它们。
 */
const SHOTS_TABLE = `# EP01 分镜表

| 镜号 | 景别 | 画面 | 运镜 | 时长 |
| --- | --- | --- | --- | --- |
| 1 | 全景 | 雨夜街口，陈拾撑伞立在霓虹下 | 缓推 | 8s |
| 2 | 中景 | 陈拾回头，身后空无一人 | 固定 | 0:06 |
| 3 | 特写 | 地上湿透的快递单，字迹晕开 | 下摇 | 5 秒 |
`;

/** 标题式写法（同一份内容的另一种常见排版），也要能解析。 */
const SHOTS_HEADINGS = `# EP01 分镜表

### 镜头 1：雨夜街口（全景，缓推，8s）
### 镜头 2：陈拾回头（中景，固定，0:06）
### 镜头 3：湿透的快递单（特写，下摇，5 秒）
`;

/** 只有两镜：镜数不足（<3）。 */
const SHOTS_TOO_FEW = `# EP01 分镜表

| 镜号 | 景别 | 画面 | 时长 |
| --- | --- | --- | --- |
| 1 | 全景 | 雨夜街口 | 8s |
| 2 | 中景 | 陈拾回头 | 6s |
`;

/** 三镜但整列时长是占位符：缺可解析时长（按秒金额与预算单会失真）。 */
const SHOTS_NO_DURATION = `# EP01 分镜表

| 镜号 | 景别 | 画面 | 运镜 | 时长 |
| --- | --- | --- | --- | --- |
| 1 | 全景 | 雨夜街口 | 缓推 | — |
| 2 | 中景 | 陈拾回头 | 固定 | 待定 |
| 3 | 特写 | 湿透的快递单 | 下摇 |  |
`;

/** 造作品目录：写到哪一步由 stages 参数决定（script.md / storyboard/shots-*.md）。 */
function makeWorkDir(worksRoot, workId, { withScript = true, withShots = false, shotsName = 'shots-ep1.md', shotsContent = SHOTS_TABLE } = {}) {
  const dir = path.join(worksRoot, workId);
  fs.mkdirSync(path.join(dir, 'handoff'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'brief.md'), '# 立项\n');
  fs.writeFileSync(path.join(dir, 'bible.md'), '# 设定集\n');
  if (withScript) fs.writeFileSync(path.join(dir, 'script.md'), '# 剧本\n');
  if (withShots) {
    fs.mkdirSync(path.join(dir, 'storyboard'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'storyboard', shotsName), shotsContent);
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
  // novel 线当时整条不在这张表里 ⇒ 任何阶段都不因这张表多前置。
  // 例外（T7 · B17 有意加的）：`novel.publish` 登记了 `compliance/review-*.md`，
  // 口径与理由见 tests/publish-compliance-gate.test.js 的 G 组注释。
  for (const stage of LINE_STAGES.novel) {
    if (stage === 'publish') continue;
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
// 这里刻意用 `dispatchMode:'assign'`：**shots_ready 是 assign-only（总监指派）阶段，不配席位**
// （口径见 docs/SEAT-MAP.md 三节末条）。依据：`normalizeTrigger`（lib/tools.js:286-295）只认单个
// `trigger.stage`，`seatStageOf`（lib/tools.js:767-768）= `trigger.stage || stage` ⇒ 给
// storyboard-artist 挂 shots_ready 会把它从 storyboard 阶段摘走，破坏真正的分镜认领。
// 所以此处不是"绕开 claim"：claim 口径下本就没有可认领 shots_ready 的席位（index.js:128 默认 claim）。
test('D1 company_assign stage:shots_ready：无 storyboard/shots-*.md ⇒ ok:false 并点名缺失', async () => {
  const works = mkTmp('cc-shots-assign-missing');
  const h = makeFakeCtx({ worksRoot: works, config: { dispatchMode: 'assign' } });
  try {
    h.seedWork({ id: WORK, line: 'video', stage: 'storyboard' });
    for (const hd of priorHandoffs(WORK)) h.seedHandoff({ work: hd.work, stage: hd.stage, completedAt: hd.completedAt });
    makeWorkDir(works, WORK, { withShots: false });

    const r = await h.call('company_assign', { ...SIG,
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

    const r = await h.call('company_assign', { ...SIG,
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

    const r = await h.call('company_assign', { ...SIG,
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
    const r = await h.call('company_assign', { ...SIG, work: '某网文', stage: 'shots_ready', seat: 'storyboard-artist' });
    assert.equal(r.ok, false);
    assert.match(String(r.error), /不在作品/, 'novel 线阶段序里没有 shots_ready，理由要如实说明');
  } finally {
    await h.dispose();
  }
});

// ── H 组：口径① —— 前置从「文件存在」升级为「内容可解析」（只查可解析性，不查质量）
test('H1 合规分镜表：表格写法解析得出 3 镜、总时长 19 秒', () => {
  const r = inspectShotTable(SHOTS_TABLE, { minShots: 3, needDuration: true });
  assert.equal(r.ok, true, `合规表被打回：${JSON.stringify(r)}`);
  assert.equal(r.shots, 3, '镜号行数');
  assert.equal(r.badDuration, 0, '不该有缺时长的镜');
  assert.equal(r.totalSeconds, 19, '8s + 0:06 + 5 秒 = 19 秒（合计要能得出来）');
});

test('H2 标题式写法同样认（不能只认我自己造的格式）', () => {
  const r = inspectShotTable(SHOTS_HEADINGS, { minShots: 3, needDuration: true });
  assert.equal(r.ok, true, `标题式写法应能解析：${JSON.stringify(r)}`);
  assert.equal(r.totalSeconds, 19);
});

test('H3 镜数不足（只有 2 镜）⇒ 打回并说明实际镜数', () => {
  const r = inspectShotTable(SHOTS_TOO_FEW, { minShots: 3, needDuration: true });
  assert.equal(r.ok, false, '两镜不该算拆镜完成');
  assert.match(r.reason, /镜号行不足 3 个（实际 2 个）/);
});

test('H4 缺时长（时长列是占位符）⇒ 打回，原因写清缺几镜', () => {
  const r = inspectShotTable(SHOTS_NO_DURATION, { minShots: 3, needDuration: true });
  assert.equal(r.ok, false, '整列没有秒数必须打回（按秒金额与预算单会失真）');
  assert.match(r.reason, /缺可解析时长（3\/3 镜没有秒数）/);
});

test('H5 checkInputs：合规分镜表放行，缺时长/镜数不足按原因打回', () => {
  const root = mkTmp('cc-shots-parse');
  try {
    const okDir = makeWorkDir(root, '合规片', { withShots: true, shotsContent: SHOTS_TABLE });
    const okChk = checkInputs(okDir, 'shots_ready', priorHandoffs('合规片'), 'video', []);
    assert.deepEqual(okChk.missing, [], `合规分镜表仍被打回：${JSON.stringify(okChk.missing)}`);

    const fewDir = makeWorkDir(root, '镜数少', { withShots: true, shotsContent: SHOTS_TOO_FEW });
    const fewChk = checkInputs(fewDir, 'shots_ready', priorHandoffs('镜数少'), 'video', []);
    assert.ok(fewChk.missing.some((m) => m === 'storyboard/shots-*.md:镜号行不足 3 个（实际 2 个）'),
      `missing 要带原因：${JSON.stringify(fewChk.missing)}`);

    const noDurDir = makeWorkDir(root, '缺时长', { withShots: true, shotsContent: SHOTS_NO_DURATION });
    const noDurChk = checkInputs(noDurDir, 'shots_ready', priorHandoffs('缺时长'), 'video', []);
    assert.ok(noDurChk.missing.some((m) => m.startsWith('storyboard/shots-*.md:缺可解析时长')),
      `missing 要说清缺哪一条，不能只回文件名：${JSON.stringify(noDurChk.missing)}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('H6 company_assign 把原因原样透出（硬 fail）', async () => {
  const works = mkTmp('cc-shots-assign-parse');
  const h = makeFakeCtx({ worksRoot: works });
  try {
    h.seedWork({ id: WORK, line: 'video', stage: 'storyboard' });
    for (const hd of priorHandoffs(WORK)) h.seedHandoff({ work: hd.work, stage: hd.stage, completedAt: hd.completedAt });
    makeWorkDir(works, WORK, { withShots: true, shotsContent: SHOTS_NO_DURATION });
    h.seedRow('stage_log', approvedRow(WORK));

    const r = await h.call('company_assign', { ...SIG,
      work: WORK, stage: 'shots_ready', seat: 'storyboard-artist', outputs: ['storyboard/shots-ep1.md'],
    });
    assert.equal(r.ok, false, '缺时长的分镜表必须硬 fail');
    const txt = JSON.stringify(r);
    assert.match(txt, /缺可解析时长/, `打回理由要透到派单回执：${txt}`);
    assert.ok(!(h.snapshot().handoffs || []).some((x) => x.work === WORK && x.stage === 'shots_ready'),
      '打回不留 handoff');
  } finally {
    await h.dispose();
  }
});

test('H7 novel 线不受 require 影响：同样的烂分镜表放在网文目录里也不打回', () => {
  const root = mkTmp('cc-shots-novel-parse');
  try {
    const dir = path.join(root, '某网文');
    fs.mkdirSync(path.join(dir, 'draft'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'verify'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'storyboard'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'storyboard', 'shots-ep1.md'), SHOTS_NO_DURATION);
    const chk = checkInputs(dir, 'qc', [], 'novel', []);
    assert.deepEqual(chk.missing, [], `novel 线前置不该变：${JSON.stringify(chk.missing)}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ── H8/H9：表格行的裸数字时长（lead m01362 的假 fail）
test('H8 混合写法（标题 + 表格裸数字 duration: 12）必须放行，合计 23 秒', () => {
  const mixed = [
    '### 镜头 1：雨夜推门（8s）',
    '### 镜头 2：特写手部（0:03）',
    '| 3 | 全景 |  street | duration: 12 |',
  ].join('\n');
  const r = inspectShotTable(mixed, { minShots: 3, needDuration: true });
  assert.equal(r.ok, true, `合法表被误伤：${JSON.stringify(r)}`);
  assert.equal(r.shots, 3);
  assert.equal(r.badDuration, 0);
  assert.equal(r.totalSeconds, 23, '8 + 3 + 12 = 23 秒');
});

test('H8b 表格时长列就是裸数字（最常见的画布口径）也要认', () => {
  const plain = [
    '| 镜号 | 景别 | 画面 | 时长 |',
    '| --- | --- | --- | --- |',
    '| 1 | 全景 | 雨夜街口 | 8 |',
    '| 2 | 中景 | 陈拾回头 | 6.5 |',
    '| 3 | 特写 | 湿透的快递单 | 12 |',
  ].join('\n');
  const r = inspectShotTable(plain, { minShots: 3, needDuration: true });
  assert.equal(r.ok, true, `裸秒数应认：${JSON.stringify(r)}`);
  assert.equal(r.totalSeconds, 26.5, '8 + 6.5 + 12 = 26.5 秒');
});

test('H9 表格只有镜号、其余格没有数字 ⇒ 仍然判缺（放开不能过头）', () => {
  const noNum = [
    '| 镜号 | 景别 | 画面 | 时长 |',
    '| --- | --- | --- | --- |',
    '| 1 | 全景 | 雨夜街口 | — |',
    '| 2 | 中景 | 陈拾回头 | 待定 |',
    '| 3 | 特写 | 湿透的快递单 |  |',
  ].join('\n');
  const r = inspectShotTable(noNum, { minShots: 3, needDuration: true });
  assert.equal(r.ok, false, '只有镜号没有数字格必须还是打回');
  assert.match(r.reason, /缺可解析时长（3\/3 镜没有秒数）/);
  assert.equal(r.totalSeconds, 0);
});

test('H10 标题式/列表式行不吃裸数字（那里的数字歧义，维持严格）', () => {
  const r = inspectShotTable('### 镜头 1：雨夜街口（全景，缓推）\n- 镜 2：第 5 次回头\n#### Shot 3 特写',
    { minShots: 3, needDuration: true });
  assert.equal(r.ok, false, '标题/列表行的裸数字不该被当时长');
  assert.match(r.reason, /缺可解析时长（3\/3 镜没有秒数）/);
});
