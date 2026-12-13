/**
 * T7 · 发布前置补合规文件 + 闸（B17）的回归测试
 *
 * 验收标准（docs/P1-VIDEO-SCOPE.md §T7 原话）：
 *   「没有合规审读报告时 `company_assign stage:publish` 返回 `ok:false`，
 *    报告落盘且闸批了才放行。」
 *
 * 实现的两个半边（缺一不可）：
 *  - 文件半边（**本任务补的洞**）：`STAGE_INPUT_GLOBS.video.publish` 与
 *    `STAGE_INPUT_GLOBS.novel.publish` = `compliance/review-*.md`（带 require 的内容体检）。
 *    补洞之前 `STAGE_REQUIREMENTS.publish.inputs` 是 `[]` —— 「发布前必上」这句话
 *    在代码里没有任何强制点，整条 B17 可被跳过（缺陷正文见 docs/P1-VIDEO-SCOPE.md:8 B17）。
 *  - 闸半边（**早就在，本任务不新增**）：`GATES['G7-publish-confirm'].stage === 'publish'`
 *    ⇒ `gatesForStage('publish')` 带它；`company_assign` 传了 gateRows，未批即 rejected。
 *    本文件把它当**既有事实**测（D2/C8），不重复造轮子。
 *
 * 口径②（刻意不做的事）：机器只拦**空壳报告**（没有条目行 / 没回答席位 must_answer 的两问），
 * **不判风险对不对、不要求「结论：可发」这类裁决行** —— 那是 G7 出品人的活，
 * 席位 seats/compliance-reader.json 的 notes 也写明「只出风险清单，不触发发布人工闸」。
 *
 * 分组：C 组＝纯函数（表结构 / inspectComplianceReview / checkInputs），
 *       D 组＝工具层 company_assign（验收标准的原口径），
 *       E 组＝与席位契约的口径同步，
 *       G 组＝novel 线**有意**也纳入（与 T3 时的「novel 整条不变」不同，理由见注释）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  checkInputs, matchAnyInput, inspectComplianceReview, STAGE_INPUT_GLOBS, LINE_STAGES,
} from '../lib/tools.js';
import { makeFakeCtx, mkTmp , SIG} from './helpers/fake-ctx.js';

const WORK = '合规片';
const GATE = 'G7-publish-confirm';
const PATTERN = 'compliance/review-*.md';
const SEAT = 'compliance-reader';

/** publish 之前的全部阶段都已完成（唯一变量留给合规文件/闸）。 */
function priorHandoffs(workId, line = 'video') {
  const stages = LINE_STAGES[line];
  return stages.slice(0, stages.indexOf('publish')).map((stage) => ({
    work: workId, stage, from: 'a', to: 'b', inputs: [], outputs: [], completedAt: new Date().toISOString(),
  }));
}

/** 一份**合格**的合规审读清单：有清单条目、两个必答话题都落了地。 */
const GOOD_REVIEW = `# 合规审读 · 第 1 集

## 风险清单
- 镜头 3「摔下台阶」易被判危险动作模仿，建议加「专业动作，请勿模仿」提示。
- 镜头 7 背景音乐未标注出处，存在版权风险，需替换或补授权说明。

## 素材来源
- 场景图由本项目生成，可回溯到提示词记录；BGM 来自第三方曲库，授权页待补链接。
`;

/** 空壳：只有标题与散文，没有清单条目，也没答两问。 */
const SHELL_REVIEW = `# 合规审读

大致看了一遍，感觉问题不大，没什么特别的。
`;

/** 有条目但只答了一问（缺「版权来源」这一问）。 */
const HALF_REVIEW = `# 合规审读 · 第 1 集

- 镜头 3 有危险动作模仿的风控风险，需要加提示。
- 镜头 5 台词涉及医疗建议，建议改写。
`;

/** 表格写法（清单用 Markdown 表）：要算条目，不能把分隔行/表头当条目。 */
const TABLE_REVIEW = `# 合规审读

| 镜 | 风险 |
| --- | --- |
| 3 | 危险动作，平台风控风险 |
| 7 | BGM 版权来源不明 |
`;

function makeWorkDir(worksRoot, workId, { withReview = true, reviewName = 'review-ep1.md', content = GOOD_REVIEW } = {}) {
  const dir = path.join(worksRoot, workId);
  fs.mkdirSync(path.join(dir, 'handoff'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'brief.md'), '# brief\n');
  fs.writeFileSync(path.join(dir, 'bible.md'), '# bible\n');
  fs.writeFileSync(path.join(dir, 'script.md'), '# script\n');
  if (withReview) {
    fs.mkdirSync(path.join(dir, 'compliance'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'compliance', reviewName), content);
  }
  return dir;
}

const approvedRow = (workId, line = 'video') => ({
  id: `${workId}-gate-approved`, work: workId, line, unit: null,
  stage: 'publish', seq: 1, at: new Date().toISOString(),
  event: 'gate', gate: GATE, decision: 'approved', actor: '出品人', reason: '测试批准', humanRequired: true,
});

// ── C 组：纯函数 ─────────────────────────────────────────────────────────────
test('C1 结构：publish 的两条线都登记了合规前置，精确 inputs 未被塞通配', () => {
  for (const line of ['video', 'novel']) {
    const entry = STAGE_INPUT_GLOBS[line]?.publish;
    assert.ok(Array.isArray(entry) && entry.length === 1, `${line} 线 publish 要有一条合规前置`);
    assert.equal(entry[0].pattern, PATTERN, `${line} 线 pattern 要与席位写域一致`);
    assert.equal(entry[0].label, PATTERN, 'label 要与 pattern 一致（打回文字与席位写域同一个口径）');
    assert.equal(entry[0].require.minEntries, 1, '要拦空壳：至少一条清单条目');
    assert.deepEqual(
      entry[0].require.topics.map((t) => t.label),
      ['哪些段落有平台风控风险', '素材版权来源是否可查'],
      '必答话题要与席位 output_contract.must_answer 逐字一致',
    );
  }
});

test('C2 checkInputs（video/publish）：没有 compliance/review-*.md ⇒ missing 点名该文件', () => {
  const root = mkTmp('cc-pub-missing');
  try {
    makeWorkDir(root, WORK, { withReview: false });
    const chk = checkInputs(path.join(root, WORK), 'publish', priorHandoffs(WORK), 'video', []);
    assert.ok(chk.missing.includes(PATTERN), `缺审读报告要落进 missing，实际 ${JSON.stringify(chk.missing)}`);
    assert.deepEqual(chk.missingStages, [], '唯一变量是合规文件，阶段序不该也报错（否则测不到这条）');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C3 checkInputs：报告落盘且合格 ⇒ 前置满足（且不与既有精确 inputs 冲突）', () => {
  const root = mkTmp('cc-pub-ok');
  try {
    makeWorkDir(root, WORK, { withReview: true });
    const chk = checkInputs(path.join(root, WORK), 'publish', priorHandoffs(WORK), 'video', []);
    assert.ok(!chk.missing.includes(PATTERN), `合格报告不该打回，实际 ${JSON.stringify(chk.missing)}`);
    assert.ok(chk.gates.includes(GATE), 'publish 的闸登记是既有口径（闸半边不能被我改坏）');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C4 checkInputs：空壳报告 ⇒ 打回并带原因（缺条目行 + 两问都没答）', () => {
  const root = mkTmp('cc-pub-shell');
  try {
    makeWorkDir(root, WORK, { content: SHELL_REVIEW });
    const chk = checkInputs(path.join(root, WORK), 'publish', priorHandoffs(WORK), 'video', []);
    const hit = chk.missing.find((m) => m.startsWith(PATTERN));
    assert.ok(hit, `空壳报告也要打回，实际 ${JSON.stringify(chk.missing)}`);
    assert.match(hit, /清单没有条目行/, `原因要说清缺条目，实际「${hit}」`);
    assert.match(hit, /未回答/, `原因要点名未答的必答问题，实际「${hit}」`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C5 checkInputs：只答了一问 ⇒ 打回并点名缺哪一问', () => {
  const root = mkTmp('cc-pub-half');
  try {
    makeWorkDir(root, WORK, { content: HALF_REVIEW });
    const chk = checkInputs(path.join(root, WORK), 'publish', priorHandoffs(WORK), 'video', []);
    const hit = chk.missing.find((m) => m.startsWith(PATTERN));
    assert.ok(hit, '只答一问要打回');
    assert.ok(hit.includes('素材版权来源是否可查'), `要点名缺的那一问，实际「${hit}」`);
    assert.ok(!hit.includes('哪些段落有平台风控风险'), '已答的那一问不该被算缺');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C6 matchAnyInput（合规）：表格写法算条目，目录缺失/文件名不符时 null', () => {
  const root = mkTmp('cc-pub-match');
  try {
    const req = STAGE_INPUT_GLOBS.video.publish[0].require;
    assert.equal(matchAnyInput(root, PATTERN, PATTERN, req).matched, null, '没有 compliance 目录 ⇒ 未命中');

    fs.mkdirSync(path.join(root, 'compliance'), { recursive: true });
    fs.writeFileSync(path.join(root, 'compliance', 'notes.md'), GOOD_REVIEW);
    assert.equal(matchAnyInput(root, PATTERN, PATTERN, req).matched, null, '文件名不符（notes.md）仍算缺');

    const tableHit = matchAnyInput(
      (() => {
        const r2 = mkTmp('cc-pub-table');
        fs.mkdirSync(path.join(r2, 'compliance'), { recursive: true });
        fs.writeFileSync(path.join(r2, 'compliance', 'review-ep1.md'), TABLE_REVIEW);
        return r2;
      })(),
      PATTERN, PATTERN, req,
    );
    assert.equal(tableHit.reason, null, `表格写法的清单要算合格，实际「${tableHit.reason}」`);
    assert.equal(tableHit.entries, 2, '表头与分隔行不算条目，只数数据行');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C7 inspectComplianceReview：条目计数与两问判定（有序列表 / 同级标题不算条目）', () => {
  const r1 = inspectComplianceReview(GOOD_REVIEW, STAGE_INPUT_GLOBS.video.publish[0].require);
  assert.equal(r1.ok, true, '合格清单要放行');
  assert.equal(r1.entries, 3, '两条风险 + 一条素材来源 = 3 条条目（bullet 数出来的，不是猜的）');
  assert.deepEqual(r1.missingTopics, []);

  const r2 = inspectComplianceReview('## 小节\n正文一段。\n', { minEntries: 1, topics: [] });
  assert.equal(r2.entries, 0, '只有标题与散文 ⇒ 不算条目');
  assert.equal(r2.ok, false, '空壳要拦住');

  const r3 = inspectComplianceReview('1. 第一项\n2. 第二项\n', { minEntries: 2, topics: [] });
  assert.equal(r3.ok, true, '有序列表也是清单条目');

  const r4 = inspectComplianceReview('- 只有风控段落的清单\n', {
    minEntries: 1,
    topics: [{ label: '哪些段落有平台风控风险', words: ['风控', '风险'] }, { label: '素材版权来源是否可查', words: ['版权'] }],
  });
  assert.equal(r4.ok, false, '只答一问要打回');
  assert.deepEqual(r4.missingTopics, ['素材版权来源是否可查']);
});

test('C8 闸半边未被改动：报告齐但闸未批 ⇒ missingGates 点名 G7、不带前置缺失', () => {
  const root = mkTmp('cc-pub-gateonly');
  try {
    makeWorkDir(root, WORK, { withReview: true });
    const chk = checkInputs(path.join(root, WORK), 'publish', priorHandoffs(WORK), 'video', []);
    assert.deepEqual(chk.missing.filter((m) => m.startsWith(PATTERN)), [], '报告已齐 ⇒ 不该混入前置缺失');
    assert.ok(chk.missingGates.includes(GATE), `闸未批要落进 missingGates，实际 ${JSON.stringify(chk.missingGates)}`);

    const chk2 = checkInputs(path.join(root, WORK), 'publish', priorHandoffs(WORK), 'video', [approvedRow(WORK)]);
    assert.deepEqual(chk2.missingGates, [], '闸批了就不该再打闸');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ── D 组：工具层 company_assign（验收标准的原口径）───────────────────────────
// 刻意用 `dispatchMode:'assign'`：publish 是 humanRequired 的确认类阶段，席位
// seats/compliance-reader.json 只有 `stage:"publish"`、不产出可认领稿件；
// 验收标准写的就是 `company_assign stage:publish`。
test('D1 company_assign stage:publish：无 compliance/review-*.md ⇒ ok:false 并点名缺失', async () => {
  const works = mkTmp('cc-pub-assign-missing');
  const h = makeFakeCtx({ worksRoot: works, config: { dispatchMode: 'assign' } });
  try {
    h.seedWork({ id: WORK, line: 'video', stage: 'post' });
    for (const hd of priorHandoffs(WORK)) h.seedHandoff({ work: hd.work, stage: hd.stage, completedAt: hd.completedAt });
    makeWorkDir(works, WORK, { withReview: false });

    const r = await h.call('company_assign', { ...SIG, work: WORK, stage: 'publish', seat: SEAT });
    assert.equal(r.ok, false, '没有合规审读报告却放行进发布 ⇒ B17 仍是可跳过的建议');
    assert.ok((r.missingInputs || []).includes(PATTERN),
      `missingInputs 要点名审读报告，实际 ${JSON.stringify(r.missingInputs)}`);
    const snap = h.snapshot();
    assert.equal((snap.handoffs || []).filter((x) => x.work === WORK && x.stage === 'publish').length, 0,
      '打回后不该留下 publish 的 handoff');
    assert.ok((snap.stage_log || []).some((l) => l.event === 'blocked' && l.stage === 'publish'),
      'stage_log 要留下 blocked 审计');
  } finally {
    await h.dispose();
  }
});

test('D2 company_assign stage:publish：报告落盘 + 闸已批 ⇒ 放行并写 handoff', async () => {
  const works = mkTmp('cc-pub-assign-pass');
  const h = makeFakeCtx({ worksRoot: works, config: { dispatchMode: 'assign' } });
  try {
    h.seedWork({ id: WORK, line: 'video', stage: 'post' });
    for (const hd of priorHandoffs(WORK)) h.seedHandoff({ work: hd.work, stage: hd.stage, completedAt: hd.completedAt });
    makeWorkDir(works, WORK, { withReview: true });
    h.seedRow('stage_log', approvedRow(WORK));

    const r = await h.call('company_assign', { ...SIG, work: WORK, stage: 'publish', seat: SEAT, outputs: ['compliance/review-ep1.md'] });
    assert.equal(r.ok, true, `报告齐 + 闸批了就该放行，实际 ${JSON.stringify(r)}`);
    assert.ok((h.snapshot().handoffs || []).some((x) => x.work === WORK && x.stage === 'publish'),
      '放行要留下 handoff（否则 publish 阶段没有记录，状态永远停在 post）');
  } finally {
    await h.dispose();
  }
});

test('D3 company_assign stage:publish：空壳报告 ⇒ 打回且原因进了回执（不只是「文件不在」）', async () => {
  const works = mkTmp('cc-pub-assign-shell');
  const h = makeFakeCtx({ worksRoot: works, config: { dispatchMode: 'assign' } });
  try {
    h.seedWork({ id: WORK, line: 'video', stage: 'post' });
    for (const hd of priorHandoffs(WORK)) h.seedHandoff({ work: hd.work, stage: hd.stage, completedAt: hd.completedAt });
    makeWorkDir(works, WORK, { content: SHELL_REVIEW });
    h.seedRow('stage_log', approvedRow(WORK)); // 唯一变量是报告内容

    const r = await h.call('company_assign', { ...SIG, work: WORK, stage: 'publish', seat: SEAT });
    assert.equal(r.ok, false, '空壳报告放行 ⇒ 体检形同虚设');
    assert.match(JSON.stringify(r.missingInputs || []), new RegExp(PATTERN.replace(/[.*+/\\-]/g, '\\$&')));
    assert.match(JSON.stringify(r.missingInputs || []), /清单没有条目行|未回答/,
      `回执要带上不合格原因，让人知道要补什么，实际 ${JSON.stringify(r.missingInputs)}`);
  } finally {
    await h.dispose();
  }
});

// ── E 组：口径与席位契约同步 ────────────────────────────────────────────────
test('E1 前置的 pattern 与席位写域逐字一致（打回文字不能与契约两个口径）', async () => {
  const url = new URL('../seats/compliance-reader.json', import.meta.url);
  const seat = JSON.parse(await fs.promises.readFile(url, 'utf8'));
  assert.deepEqual(seat.output_contract.paths, [PATTERN], '席位写域就是这条前置的 pattern');
  for (const line of ['video', 'novel']) {
    assert.deepEqual(
      STAGE_INPUT_GLOBS[line].publish[0].require.topics.map((t) => t.label),
      seat.output_contract.must_answer,
      `${line} 线必答话题要与席位 must_answer 同步`,
    );
  }
});

// ── G 组：novel 线**有意**也纳入 ─────────────────────────────────────────────
// T3 时这张表只有影像线（当时 novel 没有通配前置）；T7 把 novel.publish 也登记进来，
// 理由：席位没有 line 维度，且 docs/PLAN-ONE-PLUGIN.md:246（A23）与 :270（B17）都写「发布前必上」。
// 代价如实说明：既有网文作品在 company_status 里会如实报 publish 缺这份报告。
test('G1 novel 线 publish 同样要求审读报告（缺了就打回）', () => {
  const root = mkTmp('cc-pub-novel');
  try {
    const dir = makeWorkDir(root, '某网文', { withReview: false });
    const chk = checkInputs(dir, 'publish', priorHandoffs('某网文', 'novel'), 'novel', []);
    assert.ok(chk.missing.includes(PATTERN), `网文线也要拦，实际 ${JSON.stringify(chk.missing)}`);

    const chk2 = checkInputs(dir, 'publish', priorHandoffs('某网文', 'novel'), 'novel', []);
    assert.ok(chk2.lineKnown, 'novel 线要知道自己在哪条线上（否则这条前置不生效）');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('G2 novel 线其余阶段不因这张表多前置（只有 publish 一条）', () => {
  for (const stage of LINE_STAGES.novel) {
    if (stage === 'publish') continue;
    assert.equal((STAGE_INPUT_GLOBS.novel || {})[stage], undefined, `novel 线 ${stage} 不该被加通配前置`);
  }
});
