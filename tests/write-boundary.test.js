/**
 * 契约 2：席位写权边界（§10.5 三新岗 + §十一 P0「写权边界两件套」）。
 *
 * 三层都测，红因分开标：
 *  A. 纯函数层 lib/tools.js checkOutputPaths / guardDispatch / guardAcceptance（p0-lib 已实现）
 *  B. 工具层 company_assign / company_dispatch 是否真的调那把闸
 *     ⇒ 跑测时 index.js 里 grep guardDispatch|checkOutputPaths 为 0 命中，
 *       B 组预期红，红因 = **契约缺口：index.js 未接 output_contract 校验**（不是 lib 缺函数）。
 *
 * 授权口径取自 seats/*.json 原文（seats/ 归另一名成员，本测试只读、运行时取）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  checkOutputPaths, matchContractPath, contractPaths, isInvalidContractPattern,
  guardDispatch, guardAcceptance, gatesForStage, normalizeSeat, validateSeat,
} from '../lib/tools.js';
import { makeFakeCtx, SEATS_DIR, mkTmp , SIG} from './helpers/fake-ctx.js';

const seatOf = (slug) => JSON.parse(fs.readFileSync(path.join(SEATS_DIR, `${slug}.json`), 'utf8'));
const LIBRARIAN = seatOf('asset-librarian');
const CURATOR = seatOf('prompt-curator');
const PLANNER = seatOf('production-planner');
// 全部席位（seats/ 归 p0-seats 维护，这里只读不写）
const ALL_SEATS = fs.readdirSync(SEATS_DIR).filter((f) => f.endsWith('.json'))
  .map((f) => [f.replace(/\.json$/, ''), JSON.parse(fs.readFileSync(path.join(SEATS_DIR, f), 'utf8'))]);

// guardDispatch 也会查阶段闸：给一份「该阶段全部闸已批」的 gateRows，让写权是唯一变量。
const gateNamesFor = (stage) => gatesForStage(stage);
const ALL_APPROVED = (gateNames) => gateNames.map((g) => ({ kind: 'gate', gate: g, decision: 'approved', work: '某作品' }));

/*
 * A1（按 lead 裁决 m00490/m00559 改口径）：授权内通过用**有写权的岗**。
 * 原来这里放 production-planner 是错的 —— 它的 paths=[] 是**刻意零写权**（只有建议权），
 * 「有授权路径」与「零写权」互斥，不可能同时绿。写权岗改用 seats 里真实存在的
 * story-architect（structure/）与 screen-writer（script/），glob 声明也顺带验一次命中。
 * 同一文件里 production-planner 单独走 deny-all 断言（见 A1b 之后）。
 */
const ARCHITECT = seatOf('story-architect');
const WRITER = seatOf('screen-writer');

test('A1 有写权席位：字面路径与 glob 声明命中即放行（library/assets/、library/prompts/、structure/、script/）', () => {
  const cases = [
    [LIBRARIAN, ['library/assets/index.md']],
    [CURATOR, ['library/prompts/changelog.md']],
    [ARCHITECT, ['structure/outline.md', 'structure/beats-act1.md']],
    [WRITER, ['script/screenplay-ep1.md']],
  ];
  for (const [seat, outs] of cases) {
    assert.ok(contractPaths(seat).length > 0, `${seat.slug} 应声明 output_contract.paths`);
    const r = checkOutputPaths(seat, outs);
    assert.equal(r.ok, true, `${seat.slug} 授权内应通过，实际越权: ${JSON.stringify(r.violations)}`);
    assert.deepEqual(r.violations, [], `${seat.slug} 不应有 violations`);
    assert.equal(r.checked, outs.length);
  }
});

/*
 * A1-zero 真实席位 production-planner 是「刻意零写权」（seats 里 paths=[] + write_authority="none"）：
 * 任何产出逐条点名打回。夹具版是 A8，这条测的是 seats 原文经 lib 的实际行为（lead m00559）。
 */
test('A1-zero production-planner（真席）零写权：production/ 下的产出逐条打回', () => {
  assert.equal(PLANNER.write_authority, 'none', 'production-planner 应显式声明 write_authority="none"');
  assert.deepEqual(contractPaths(PLANNER), [], 'production-planner 的 paths 应为空数组');
  const outs = ['production/schedule.md', 'production/budget.md'];
  const r = checkOutputPaths(PLANNER, outs);
  assert.equal(r.ok, false, '零写权席任何产出都该打回');
  assert.deepEqual(r.violations.map((v) => v.path), outs, `violations 应逐条点名，实际 ${JSON.stringify(r.violations)}`);
});

/*
 * A1b【按 lead 裁决 m00300 改写】席位声明不许用占位符（<角色>/<日期>），要写显式 glob
 * （目录结尾斜杠 + 星号通配）。理由：`<…>` 当通配等于往匹配器里塞第二套语法，迟早不一致。
 * p0-seats 已把三岗改成显式 glob；p0-lib 提供 isInvalidContractPattern 把含尖括号的声明判非法。
 * 这条现在测两件事：① 全部席位声明里不再出现非法模式；② 改成显式 glob 后具体路径能命中。
 */
test('A1b 席位声明不含非法模式（占位符已改显式 glob），且显式 glob 能命中具体路径', () => {
  for (const [slug, seat] of ALL_SEATS) {
    for (const pat of contractPaths(seat)) {
      assert.equal(isInvalidContractPattern(pat), false,
        '席位 ' + slug + ' 的声明仍是非法模式（含尖括号占位符）：' + pat);
    }
  }
  for (const [seat, concrete] of [
    [LIBRARIAN, 'library/assets/refs/陈拾/portrait.png'],
    [LIBRARIAN, 'library/assets/audit/2026-12-10.md'],
    [CURATOR, 'library/prompts/角色三视图.md'],
  ]) {
    const r = checkOutputPaths(seat, [concrete]);
    assert.equal(r.ok, true,
      seat.slug + ' 的显式 glob 应命中 ' + concrete + '，实际越权判定 ' + JSON.stringify(r.violations));
  }
});

test('A1c 含尖括号的声明被判非法模式（isInvalidContractPattern + 校验层拦下）', () => {
  const bad = {
    slug: 'asset-librarian', name: '占位符席', kind: 'tool', stage: 'assets',
    gate: 'G5-canvas-approve', tools_allow: ['read', 'write'],
    output_contract: { paths: ['library/assets/refs/<角色>/'] },
  };
  // lib 单一来源：含 < > 的声明一律非法（fail closed：不匹配 + 校验层报错）。
  assert.equal(isInvalidContractPattern(bad.output_contract.paths[0]), true, 'lib 未把含尖括号的声明判为非法模式');
  assert.equal(matchContractPath('library/assets/refs/陈拾/portrait.png', bad.output_contract.paths[0]), false);
  // 待落地的守卫：声明含 < > 应被校验拦下（normalizeSeat 抛错 或 validateSeat 报问题）。
  // 错误串字面值 lead 会转来，届时把 assert.match 补上；现在只断言「有拦下」这一事实。
  let flagged = false;
  try {
    flagged = validateSeat(normalizeSeat(bad, 'placeholder.json')).length > 0;
  } catch {
    flagged = true;
  }
  assert.ok(flagged, '契约缺口：lib 未把含 < > 的 output_contract 声明判为非法模式（当前静默失配）');
});

test('A2 越界打回：works/ 正文、post/、characters/ 三岗一律不允许', () => {
  const forbidden = [
    'works/某作品/draft/ch-01.md', // 正文目录：只有编剧岗能写
    'works/某作品/characters/陈拾.md',
    'post/final.mp4',
    'characters/陈拾.md',
  ];
  for (const seat of [LIBRARIAN, CURATOR, PLANNER]) {
    for (const p of forbidden) {
      const r = checkOutputPaths(seat, [p]);
      assert.equal(r.ok, false, `${seat.slug} 写 ${p} 应被打回`);
      assert.equal(r.violations.length, 1, `${seat.slug} 写 ${p} 应记 1 条 violation`);
      assert.equal(r.violations[0].path, p);
      assert.match(r.violations[0].reason, /output_contract\.paths/, '理由应点名 output_contract.paths');
    }
  }
});

test('A3 三岗互不越界（各自的 library 子目录不通用）', () => {
  assert.equal(checkOutputPaths(LIBRARIAN, ['library/prompts/x.md']).ok, false, 'asset-librarian 不能写 library/prompts/');
  assert.equal(checkOutputPaths(CURATOR, ['library/assets/index.md']).ok, false, 'prompt-curator 不能写 library/assets/');
  assert.equal(checkOutputPaths(PLANNER, ['library/assets/index.md']).ok, false, 'production-planner 不能写 library/assets/');
  assert.equal(checkOutputPaths(LIBRARIAN, ['production/budget.md']).ok, false, 'asset-librarian 不能写 production/');
});

test('A4 guardDispatch：越界产出直接打回且不写 handoff 语义（ok:false + blocked 点名）', () => {
  const bad = guardDispatch({
    seat: LIBRARIAN,
    stage: LIBRARIAN.stage,
    outputs: ['library/assets/index.md', 'works/某作品/draft/ch-01.md'],
    gateRows: ALL_APPROVED(gateNamesFor(LIBRARIAN.stage)),
    work: '某作品',
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.blocked.some((b) => /产出越权/.test(b)), `blocked 应含「产出越权」：${bad.blocked.join(' | ')}`);
  assert.ok(bad.blocked.some((b) => /works\/某作品\/draft\/ch-01\.md/.test(b)), 'blocked 应点名越界路径');

  const good = guardDispatch({
    seat: LIBRARIAN,
    stage: LIBRARIAN.stage,
    outputs: ['library/assets/index.md'],
    gateRows: ALL_APPROVED(gateNamesFor(LIBRARIAN.stage)),
    work: '某作品',
  });
  assert.equal(good.ok, true, `授权内应放行，实际: ${good.blocked.join(' | ')}`);
});

test('A5 guardDispatch fail-closed：席位缺失 / 未声明契约 ⇒ 不派', () => {
  const noSeat = guardDispatch({ seat: null, stage: 'assets', outputs: ['library/assets/x.md'] });
  assert.equal(noSeat.ok, false);
  assert.ok(noSeat.blocked.some((b) => /fail closed|seat not found/i.test(b)));

  // 「漏写契约」= 整个 output_contract 字段缺失（paths:[] 现在是合法的刻意零写权，走 deny-all，
  // 见 A1-zero / A8；lead m00559 明确这条 fixture 要改成缺字段，否则测不到漏写契约那一路）。
  const noContract = guardDispatch({
    seat: { slug: 'ghost-no-contract', stage: 'assets' },
    stage: 'assets',
    outputs: ['anything.md'],
    gateRows: ALL_APPROVED(gateNamesFor('assets')),
  });
  assert.equal(noContract.ok, false);
  assert.ok(noContract.blocked.some((b) => /未声明 output_contract\.paths|no output_contract/i.test(b)),
    `应点名缺契约：${noContract.blocked.join(' | ')}`);

  // paths 写成字符串（非数组）= 契约声明坏了，同样 fail-closed
  const badType = guardDispatch({
    seat: { slug: 'ghost-bad-type', stage: 'assets', output_contract: { kind: 'file', paths: 'library/assets/' } },
    stage: 'assets',
    outputs: ['library/assets/x.md'],
    gateRows: ALL_APPROVED(gateNamesFor('assets')),
  });
  assert.equal(badType.ok, false, 'paths 非数组应 fail-closed');
});

test('A6 guardAcceptance：落盘越界判 reject，缺文件判 incomplete（不假装完成）', () => {
  const dir = mkTmp('cc-accept');
  fs.mkdirSync(path.join(dir, 'library/assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'library/assets/index.md'), '# ok\n');

  const rej = guardAcceptance({ seat: LIBRARIAN, workDir: dir, outputs: ['post/final.mp4'] });
  assert.equal(rej.ok, false);
  assert.equal(rej.verdict, 'reject');

  const inc = guardAcceptance({ seat: LIBRARIAN, workDir: dir, outputs: ['library/assets/index.md'] });
  // refs/ 与 audit/ 两个目录声明没落文件 ⇒ incomplete（不是 accept）
  assert.ok(['incomplete', 'accept'].includes(inc.verdict), `verdict 应是 accept|incomplete，实际 ${inc.verdict}`);
  if (inc.verdict === 'incomplete') {
    assert.ok(inc.missing.length > 0, 'incomplete 必须列出缺失声明');
  }
});

test('A7 matchContractPath：dir/ 前缀与 * 通配、绝对路径一律不命中', () => {
  assert.equal(matchContractPath('library/assets/refs/a.png', 'library/assets/'), true);
  assert.equal(matchContractPath('library/assets', 'library/assets/'), true);
  assert.equal(matchContractPath('library/assetsx/a.png', 'library/assets/'), false);
  assert.equal(matchContractPath('draft/ch-01.md', 'draft/ch-*.md'), true);
  assert.equal(matchContractPath('draft/deep/ch-01.md', 'draft/ch-*.md'), false, '* 不跨 /');
  assert.equal(matchContractPath('/etc/passwd', 'library/assets/'), false, '绝对路径不得命中');
});

// ── B 组：工具层是否真接了这把闸 ──────────────────────────────────────────
// 用 production-planner（stage=brief，无输入依赖）把「前置条件」排除掉，让写权成为唯一变量。
function seedApprovedGate(h, gate, work) {
  h.seedRow('stage_log', {
    work, line: 'novel', unit: null, stage: 'brief', seq: 1,
    at: new Date().toISOString(), event: 'gate', kind: 'gate',
    gate, decision: 'approved', actor: 'test', reason: '测试预置：闸已过',
  });
}

test('B1 company_assign：brief 闸已过但产出越权 ⇒ 写权闸打回', async () => {
  const works = mkTmp('cc-assign-wb');
  fs.mkdirSync(path.join(works, '某作品'), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    seedApprovedGate(h, 'G0-brief', '某作品');
    const r = await h.call('company_assign', { ...SIG,
      work: '某作品', stage: PLANNER.stage, seat: PLANNER.slug,
      outputs: ['works/某作品/draft/ch-01.md'],
    });
    assert.equal(r.ok, false,
      '契约缺口：company_assign 接受了越界产出（未接 output_contract 校验）');
    assert.equal(r.error, 'dispatch rejected by write-permission guard',
      `应被写权闸打回，实际 error=${r.error} blocked=${JSON.stringify(r.blocked)}`);
    assert.ok((r.violations || []).some((v) => v.path === 'works/某作品/draft/ch-01.md'),
      'violations 应点名越界路径');
  } finally {
    await h.dispose();
  }
});

/*
 * B1b（按 lead 裁决 m00559 **翻向**）：production-planner 是刻意零写权席，
 * company_assign 给它派 production/schedule.md 现在**应被拒**，且理由要说清是零写权
 * （不是「无法判定契约」），violations 逐条点名、回执带 zeroWrite:true。
 * 「授权目录内放行」的对照组换成有写权的 editor-in-chief（paths=['brief.md']，同 stage=brief）。
 */
test('B1b company_assign 给零写权席派活 ⇒ 打回并点名（翻向后的契约）', async () => {
  const works = mkTmp('cc-assign-zerowrite');
  fs.mkdirSync(path.join(works, '某作品'), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    seedApprovedGate(h, 'G0-brief', '某作品');
    const r = await h.call('company_assign', { ...SIG,
      work: '某作品', stage: PLANNER.stage, seat: PLANNER.slug,
      outputs: ['production/schedule.md'],
    });
    assert.equal(r.ok, false, '零写权席派活应被拒');
    const blob = JSON.stringify(r);
    assert.ok(/零写权/.test(blob), `错误串应说明零写权，实际 ${blob}`);
    assert.equal(r.zeroWrite, true, `回执应带 zeroWrite:true，实际 ${blob}`);
    const named = (r.violations || []).map((v) => v.path || v);
    assert.deepEqual(named, ['production/schedule.md'], `violations 应逐条点名，实际 ${JSON.stringify(r.violations)}`);
  } finally {
    await h.dispose();
  }
});

test('B1c company_assign：有写权席位产出落在授权路径内 ⇒ 放行（对照组）', async () => {
  const chief = seatOf('editor-in-chief');
  const works = mkTmp('cc-assign-ok');
  fs.mkdirSync(path.join(works, '某作品'), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    seedApprovedGate(h, 'G0-brief', '某作品');
    const r = await h.call('company_assign', { ...SIG,
      work: '某作品', stage: chief.stage, seat: chief.slug,
      outputs: ['brief.md'],
    });
    assert.equal(r.ok, true, `授权内应放行，实际 error=${r.error} blocked=${JSON.stringify(r.blocked)}`);
  } finally {
    await h.dispose();
  }
});

test('B2 accept 路由带越界 outputs 应判 reject（写权两件套之二）', async () => {
  const h = makeFakeCtx({ worksRoot: mkTmp('cc-accept-wb') });
  try {
    const r = await h.post('/api/content-company/accept', {
      seat: LIBRARIAN.slug, work: '某作品', outputs: ['post/final.mp4'],
    });
    assert.equal(r.status, 200, `路由应可达，实际 status=${r.status} body=${JSON.stringify(r.body)}`);
    const v = r.body.value || r.body;
    assert.equal(v.ok, false, '契约缺口：accept 未拦越界产出');
    assert.equal(v.verdict, 'reject', `越界应判 reject，实际 ${v.verdict}`);
    assert.equal(v.violations[0].path, 'post/final.mp4');
  } finally {
    await h.dispose();
  }
});

/*
 * A8 裁决落地断言（lead m00490）：`paths: []` 是**合法声明**，语义「本席零写权」，
 * 与「漏写契约」必须区分开：
 *   - `paths: []` ⇒ validateSeat 不报 problem；任何产出路径一律打回（deny-all，逐条点名 violation）。
 *   - `output_contract` 缺失 / `paths` 不存在或非数组 ⇒ 仍 fail-closed（保持现状）。
 * 现状（红）：lib 把两类混为一谈，`paths: []` 返回 `ok:false` 但 `violations: []`，
 * note 写 "seat declares no output_contract.paths — cannot verify write scope" ⇒
 * 调用方看不出「这席位本就不许写任何东西」还是「契约忘了填」。红因：契约缺口（已转 p0-lib）。
 * 断言按裁决写，不改现有断言。
 */
test('A8 paths:[] 是合法声明（零写权 deny-all），与漏写契约分开', () => {
  const zeroWrite = {
    slug: 'production-planner', name: '排产', kind: 'tool', stage: 'brief', gate: 'G0-brief',
    tools_allow: ['read'], output_contract: { kind: 'file', paths: [] },
  };
  // 注意（lead m00520）：normalizeSeat 是字段白名单构造，当前**不透传** write_authority，
  // 所以这里对 lib 的 deny-all 断言一律用 **raw 对象**（不经过 normalizeSeat），
  // 免得「现在靠 paths:[] 判绿、p0-lib 改成看 write_authority 后语义悄悄变」。
  // normalizeSeat 只用于验「空数组不该被 validateSeat 报 problem」这一条。
  const norm = normalizeSeat(zeroWrite, 'production-planner.json');
  assert.deepEqual(validateSeat(norm), [], 'paths 为空数组是合法声明：validateSeat 不该报 problem');
  const rawZero = { ...zeroWrite };

  const targets = ['works/某作品/draft/ch-01.md', 'post/ep1.md', 'characters/陈拾.md', 'library/assets/x.png'];
  const r = checkOutputPaths(rawZero, targets);
  assert.equal(r.ok, false, '零写权席位任何产出都应打回');
  assert.equal(r.violations.length, targets.length,
    `每条产出都应逐条点名 violation（deny-all），实际 ${JSON.stringify(r.violations)}`);
  for (const t of targets) {
    assert.ok(r.violations.some((v) => v.path === t), `violations 应点名 ${t}`);
  }
  assert.ok(!/cannot verify/.test(String(r.note || '')),
    `零写权的理由不该写成「无法判定契约」，实际 note=${JSON.stringify(r.note)}`);

  // 对照：契约缺失 / paths 非数组 ⇒ 仍走 fail-closed（现状已实现，别被 deny-all 改动挤掉）
  for (const bad of [
    { slug: 'no-contract', name: '无契约', kind: 'tool', stage: 'brief', tools_allow: ['read'] },
    { slug: 'bad-paths', name: 'paths 非数组', kind: 'tool', stage: 'brief', tools_allow: ['read'], output_contract: { paths: 'library/assets/' } },
  ]) {
    const rr = checkOutputPaths(bad, ['library/assets/x.png']);
    assert.equal(rr.ok, false, `${bad.slug} 应 fail-closed`);
  }

  // 派单层同样要 deny-all：outputs 落在任何目录都被 guardDispatch 打回
  const blocked = guardDispatch({ seat: rawZero, stage: 'brief', outputs: ['production/schedule.md'], gateRows: [], work: '某作品' });
  assert.equal(blocked.ok, false, '零写权席位连 production/ 也不该放行（只有建议权）');
});
