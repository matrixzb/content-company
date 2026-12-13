/**
 * T-P0-2 · 「阶段做没做过」的判定信号（A 刀）+ 内容级前置的口径可见性（C 刀）
 *
 * 为什么改（实测口径，2026-12-10 真跑出来的）：
 *   `checkInputs` 判前置阶段只看 `handoff.completedAt` 非空，而 **全仓没有任何路径写
 *   completedAt**（连 HTTP 路由都没有：`grep -rn "'completedAt'"` 只有读点与测试种子）。
 *   于是第一站派出去之后，`company_next` 与 `company_assign` 就永久报
 *   `missingStages:[<上一站>]` —— 链条走不出第二步，与内容对不对无关。
 *
 *   修法不新造「收单」写路径（那会与「闸门即人工确认点」重复一套口径）：
 *   **闸门本身就在阶段边界上**，派下一单时上一站的闸必须已批；而派单/认单本身就落
 *   stage_log 流水（event 'dispatched'/'claimed'/'forced-assign'）。所以把「做过」的
 *   信号扩成「completedAt **或** 有派单/认单流水」，并把 stage_log 接到三个调用点。
 *
 *   刻意**不**把 'blocked'/'rejected'/'declined' 算做过：那些是「试过了但没过」，
 *   不是做过了（A3 就是测这个别被放宽）。
 *
 * C 刀（口径可见性，不判质量）：内容级前置（`STAGE_INPUT_GLOBS[*].publish` 的
 * `require`）是**关键词粗筛**——实测写过结论但没出现「风控/风险」字样就被打回。
 * 机器只拦空壳与未答条目，质量裁决归 G7（出品人）。这句话以前只在注释里，
 * 回执里看不出「审过了」到了哪一步 ⇒ 现在 `contentCheckLevel` 回读进回执（A5 测）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  checkInputs, stageCompletionSignals, LINE_STAGES, STAGE_REQUIREMENTS,
} from '../lib/tools.js';
import { makeFakeCtx, mkTmp , SIG} from './helpers/fake-ctx.js';

const WORK = '接力片';
const BRIEF_SEAT = 'editor-in-chief';   // seats/editor-in-chief.json：stage brief, gate G0-brief
const BIBLE_SEAT = 'bible-keeper';      // seats/bible-keeper.json：stage bible, gate G1-bible

const at = () => new Date().toISOString();

/**
 * 一条 stage_log 流水（形状对齐 index.js appendGateRow / company_assign 的 dispatched 行）。
 * ⚠ 必须带 id：fake-ctx 的 seedRow 是 `rows.get(table).set(row.id, row)`（helpers/fake-ctx.js:144），
 *   不给 id 会让所有种子行挤在 key `undefined` 上互相覆盖 —— 症状是「明明派过单仍算没做过」，
 *   看着像产品 bug。A5 第一次红就是这个夹具错（教训：夹具的 key 语义要先核对）。
 */
let seqSeed = 0;
const logRow = (stage, event, extra = {}) => ({
  id: `log-${stage}-${event}-${++seqSeed}`,
  work: WORK, line: 'video', unit: null, stage, seq: 1, at: at(), event, actor: 'company', ...extra,
});

// ── A1 纯函数：信号集合本身─────────────────────────────────────────────────
test('A1 stageCompletionSignals：派单/认单/强行指派都算做过，blocked/rejected/declined 不算', () => {
  const rows = [
    logRow('brief', 'dispatched'),
    logRow('bible', 'claimed'),
    logRow('assets', 'forced-assign'),
    logRow('script', 'blocked', { reason: '前置缺失' }),
    logRow('storyboard', 'rejected', { reason: '闸未过' }),
    logRow('qc', 'declined'),
    logRow('brief', 'gate', { decision: 'open' }),
  ];
  const done = stageCompletionSignals([], rows, WORK);
  assert.deepEqual([...done].sort(), ['assets', 'bible', 'brief'],
    `只认 dispatched/claimed/forced-assign，实际 ${JSON.stringify([...done])}`);

  // 别的作品的流水不能串台（两维记账 (work,unit) 的口径）。
  const other = stageCompletionSignals([], [logRow('brief', 'dispatched')], '另一部片');
  assert.equal(other.size, 0, 'work 不匹配的流水不算');

  // completedAt 那一路保留（历史/测试种子用得上），但没有 completedAt 的开放单不算做过。
  const both = stageCompletionSignals(
    [{ work: WORK, stage: 'post', completedAt: at() }, { work: WORK, stage: 'publish' }],
    [], WORK,
  );
  assert.deepEqual([...both], ['post'], '只有 completedAt 非空的算做过');

  // 不传流水/不传 work 时退化到只看 completedAt（调用点没接线时不能崩）。
  assert.equal(stageCompletionSignals([], null, WORK).size, 0);
  assert.equal(stageCompletionSignals([], rows, null).size, 0);
});

// ── A2 真实场景复刻：只有 brief 的派单流水 ⇒ 下一站不该被永拦────────────────
test('A2 只有 brief 的 dispatched 流水（completedAt 恒空，实测就是这态）⇒ 下一站不再 missingStages', () => {
  const root = mkTmp('cc-chain-next');
  try {
    fs.mkdirSync(path.join(root, WORK), { recursive: true });
    fs.writeFileSync(path.join(root, WORK, 'brief.md'), '# 立项\n一句创意 + 目标观众。\n');

    // 旧判据（不传 logRows）就是实测的卡死态：brief 派过了仍算没做。
    const oldWay = checkInputs(path.join(root, WORK), 'bible', [], 'video', []);
    assert.deepEqual(oldWay.missingStages, ['brief'], '不接流水时应复现实测卡死态（brief 算没做）');

    // 接上流水后：brief 算做过，bible 只差它自己的文件前置。
    const chk = checkInputs(path.join(root, WORK), 'bible', [], 'video', [], [logRow('brief', 'dispatched')]);
    assert.deepEqual(chk.missingStages, [], `brief 有派单流水就该算做过，实际 ${JSON.stringify(chk.missingStages)}`);
    assert.deepEqual(chk.missing, [], 'brief.md 在盘上 ⇒ bible 的文件前置该过');
    // G1-bible 是 bible 阶段自己的闸（seats/bible-keeper.json 挂着），与「brief 算不算做过」无关：
    // 这条断言钉住「A 刀只解阶段流水这一维，不顺手把闸也放掉」。
    assert.deepEqual(chk.missingGates, ['G1-bible'],
      `闸仍须已批，实际 ${JSON.stringify(chk.missingGates)}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ── A3 反例：只有 blocked/rejected 流水 ⇒ 仍然算没做过──────────────────────
test('A3 上一站只留下 blocked/rejected 流水 ⇒ 仍报 missingStages（别把「试过」放宽成「做过」）', () => {
  const root = mkTmp('cc-chain-blocked');
  try {
    fs.mkdirSync(path.join(root, WORK), { recursive: true });
    const rows = [logRow('brief', 'blocked', { reason: '前置缺失' }), logRow('brief', 'rejected', { gate: 'G0-brief' })];
    const chk = checkInputs(path.join(root, WORK), 'bible', [], 'video', [], rows);
    assert.deepEqual(chk.missingStages, ['brief'],
      '被拦下的阶段不能算完成，否则闸门形同虚设');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ── A4 工具层：两步派单能连着走（实测当时卡在第二步）───────────────────────
test('A4 工具层接力：brief 派完 → company_next 指向 bible → bible 也能派出去（链条不再自锁）', async () => {
  const works = mkTmp('cc-chain-assign');
  const h = makeFakeCtx({ worksRoot: works, config: { dispatchMode: 'assign' } });
  try {
    fs.mkdirSync(path.join(works, WORK), { recursive: true });
    fs.writeFileSync(path.join(works, WORK, 'brief.md'), '# 立项\n一句创意 + 目标观众。\n');
    h.seedWork({ id: WORK, line: 'video', stage: LINE_STAGES.video[0] });
    // 两站的闸先批掉（G0-brief / G1-bible）。这里只能种子 stage_log 里的 gate 行：
    // **闸的合法写入口是 HTTP `POST /api/content-company/gates/approve`**，工具面没有这个口
    // —— 这正是实测「会话内走不出第一步」的那条（人工闸不代按，测试也不假造放行）。
    for (const g of ['G0-brief', 'G1-bible']) {
      h.seedRow('stage_log', { id: `gate-${g}`, work: WORK, line: 'video', unit: null, stage: 'brief', seq: 1, at: at(), event: 'gate', gate: g, decision: 'approved', actor: 'human' });
    }

    const first = await h.call('company_assign', { ...SIG, work: WORK, stage: 'brief', seat: BRIEF_SEAT });
    assert.equal(first.ok, true, `第一站就该派得出去，实际 ${JSON.stringify(first)}`);

    const nxt = await h.call('company_next', { work: WORK });
    assert.equal(nxt.nextStage, 'bible', `下一席应指向 bible，实际 ${nxt.nextStage}`);
    assert.deepEqual(nxt.missingStages || [], [],
      'brief 已派单 ⇒ bible 不该被 missingStages 拦住（实测就是卡在这里）');
    assert.ok(Array.isArray(nxt.missingGates), 'next 要回读闸状态（旧版不传 gateRows ⇒ 闸信息恒空）');
    assert.equal(nxt.gateBlocked, false, '两站的闸都批过了，不该报闸阻塞');

    const second = await h.call('company_assign', { ...SIG,
      work: WORK, stage: 'bible', seat: BIBLE_SEAT, outputs: ['bible.md'],
    });
    assert.equal(second.ok, true, `第二站派不出去 = 链条仍自锁，实际 ${JSON.stringify(second)}`);

    const snap = h.snapshot();
    const dispatched = (snap.stage_log || []).filter((l) => l.event === 'dispatched');
    assert.deepEqual(dispatched.map((l) => l.stage), ['brief', 'bible'],
      '两站都要留下 dispatched 流水（这是「做过」的判据，不是旁证）');
  } finally {
    await h.dispose();
  }
});

// ── A5 C 刀：内容级前置的口径回读进回执────────────────────────────────────
test('A5 contentCheckLevel：publish 说清只做到关键词粗筛，script 说 existence-only', async () => {
  const root = mkTmp('cc-cclevel');
  try {
    fs.mkdirSync(path.join(root, WORK), { recursive: true });
    const pub = checkInputs(path.join(root, WORK), 'publish', [], 'video');
    assert.match(pub.contentCheckLevel, /keyword-level/,
      `publish 有 require 的输入 ⇒ 要标明只筛空壳与未答条目，实际「${pub.contentCheckLevel}」`);
    assert.match(pub.contentCheckLevel, /人工闸/, '要点名质量裁决归人工闸，别让「文件在」被读成「内容审过了」');

    const scr = checkInputs(path.join(root, WORK), 'script', [], 'video');
    assert.equal(scr.contentCheckLevel, 'existence-only', 'script 只做存在性检查');

    // 工具层回读：放行时也要带出口径（回执里看得见，才有得复核）。
    const h = makeFakeCtx({ worksRoot: root, config: { dispatchMode: 'assign' } });
    try {
      fs.mkdirSync(path.join(root, WORK, 'compliance'), { recursive: true });
      fs.writeFileSync(path.join(root, WORK, 'compliance', 'review-ep1.md'),
        '# 合规审读\n- 镜头 3 有风控风险，需加提示。\n- BGM 版权来源：第三方曲库，授权页待补。\n');
      h.seedWork({ id: WORK, line: 'video', stage: 'post' });
      for (const s of LINE_STAGES.video.slice(0, LINE_STAGES.video.indexOf('publish'))) {
        h.seedRow('stage_log', { ...logRow(s, 'dispatched'), id: `disp-${s}` });
      }
      h.seedRow('stage_log', {
        id: `gate-${'G7-publish-confirm'}`, work: WORK, line: 'video', unit: null, stage: 'publish',
        seq: 9, at: at(), event: 'gate', gate: 'G7-publish-confirm', decision: 'approved', actor: 'human',
      });
      // 席位用 compliance-reader（它的写域就是这条前置，见 E1）；publisher-tool 的写域是
      // post/成片.mp4 + publish/record.md，写 compliance/ 会被写权守卫打回，那是另一条口径。
      const r = await h.call('company_assign', { ...SIG,
        work: WORK, stage: 'publish', seat: 'compliance-reader', outputs: ['compliance/review-ep1.md'],
      });
      assert.equal(r.ok, true, `前置齐 + 闸批了就该放行，实际 ${JSON.stringify(r)}`);
      assert.match(r.contentCheckLevel, /keyword-level/, '放行回执要带内容口径');
    } finally {
      await h.dispose();
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ── A6 两线口径同步：novel 线同样靠流水判定─────────────────────────────────
test('A6 novel 线同样接线：draft 的派单流水让 verify 不再被永拦', () => {
  const root = mkTmp('cc-chain-novel');
  try {
    fs.mkdirSync(path.join(root, WORK), { recursive: true });
    fs.writeFileSync(path.join(root, WORK, 'draft.md'), '# 初稿\n正文。\n');
    const prior = LINE_STAGES.novel.slice(0, LINE_STAGES.novel.indexOf('verify'));
    const rows = prior.map((s) => ({ ...logRow(s, 'dispatched'), line: 'novel' }));
    const chk = checkInputs(path.join(root, WORK), 'verify', [], 'novel', [], rows);
    assert.deepEqual(chk.missingStages, [],
      `novel 线在 draft 之后全部算做过，实际 ${JSON.stringify(chk.missingStages)}`);
    assert.ok(STAGE_REQUIREMENTS.verify.inputs.length > 0, 'verify 有文件前置（这条只测阶段流水，别把文件半边也算过）');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
