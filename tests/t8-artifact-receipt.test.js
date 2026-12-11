/**
 * T8：闸清单与验收回执带出「期望产出 vs 实际落盘」（docs/P1-VIDEO-SCOPE.md:101-105）。
 *
 * 判的三件事：
 *   ① skip 短路不再静默 —— skipped:true 必须同时带 skipReason，且三种情形分得开
 *      （没声明 paths / 契约 kind 不是 file / 作品目录没定）。否则面板上的空格会被读成「没交」。
 *   ② must_answer 随回执走（席位声明的必答项）——只摊事实、不翻 verdict：
 *      答没答归 G7 人工闸判，机器只负责把它摆到台面上。
 *   ③ /gates 的 artifacts 与 /accept 的回执形状：加 key 不破旧 key
 *      （client/views/gates.js:23 只读 value.gates，宽容取法 ⇒ 加字段零破坏）。
 *
 * 跑法：node --test tests/t8-artifact-receipt.test.js
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  loadSeats, scanContractOutputs, guardAcceptance, seatArtifactRow, contractMustAnswer,
} from '../lib/tools.js';
import { makeFakeCtx, SEATS_DIR, mkTmp } from './helpers/fake-ctx.js';

const { seats, errors: seatErrors } = loadSeats(SEATS_DIR);
const bySlug = (slug) => seats.find((s) => s.slug === slug);

const SKIP_NO_PATHS = 'no declared output paths（该席未声明 output_contract.paths，落盘核对不适用）';
const SKIP_NO_DIR = 'work dir not resolved（作品目录不存在或 workId 不合法）';

test('夹具先站住：真席位表能加载，要用的席位都在', () => {
  assert.deepEqual(seatErrors, [], `seats/ 加载报错：${seatErrors.join('; ')}`);
  for (const slug of ['canvas-tool', 'publisher-tool', 'storyboard-artist']) {
    assert.ok(bySlug(slug), `seats/${slug}.json 应存在且可解析`);
  }
});

test('T8-1 零写权席位（paths:[]）：skipped 要带 skipReason + zeroWrite，不能只给空数组', () => {
  const scan = scanContractOutputs(bySlug('canvas-tool'), mkTmp('cc-t8-zero'));
  assert.equal(scan.skipped, true);
  assert.equal(scan.skipReason, SKIP_NO_PATHS);
  assert.equal(scan.zeroWrite, true, 'paths:[] 是刻意零写权，要和「漏写契约」分得开');
  assert.deepEqual(scan.missing, [], '零写权不得凭空造出缺失项（否则等于替画布编产出）');
});

test('T8-2 契约 kind 不是 file：skipReason 带出 kind，不判缺失', () => {
  const seat = { slug: 'x', output_contract: { kind: 'publish', paths: ['whatever/*'] } };
  const scan = scanContractOutputs(seat, mkTmp('cc-t8-kind'));
  assert.equal(scan.skipped, true);
  assert.equal(scan.contractKind, 'publish');
  assert.match(scan.skipReason, /^contract kind "publish"/);
  assert.deepEqual(scan.missing, []);
});

test('T8-3 作品目录没定：skipReason 与前两种分得开（空着 ≠ 没交）', () => {
  const seat = bySlug('publisher-tool');
  const scan = scanContractOutputs(seat, null);
  assert.equal(scan.skipped, true);
  assert.equal(scan.skipReason, SKIP_NO_DIR);
  const row = seatArtifactRow(seat, null);
  assert.deepEqual(row.expected, ['post/成片.mp4', 'publish/record.md'], '跳过比对也要把席位声明的期望原样列出来');
  assert.equal(row.skipReason, SKIP_NO_DIR);
});

test('T8-4 must_answer 随验收回执走，但不参与判定', () => {
  const seat = bySlug('publisher-tool');
  const dir = mkTmp('cc-t8-accept');
  fs.mkdirSync(path.join(dir, 'post'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'publish'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'post/成片.mp4'), 'x');
  fs.writeFileSync(path.join(dir, 'publish/record.md'), 'x');
  const v = guardAcceptance({
    seat, workDir: dir, outputs: ['post/成片.mp4', 'publish/record.md'],
  });
  assert.equal(v.verdict, 'accept', `契约内且都已落盘 ⇒ 应 accept（实为 ${v.verdict}）`);
  assert.equal(v.contractKind, 'file');
  assert.deepEqual(v.mustAnswer, contractMustAnswer(seat), '回执要原样回显该岗必答项');
  assert.equal(v.skipReason, null, '能比对时不该带 skipReason');
});

test('T8-5 零写权席位验收不因「缺文件」判 incomplete，但要说清为什么没法比对', () => {
  const v = guardAcceptance({ seat: bySlug('canvas-tool'), workDir: mkTmp('cc-t8-canvas'), outputs: [] });
  assert.equal(v.verdict, 'accept', '零写权席位没有应产出物，不该被判没交活');
  assert.equal(v.skipReason, SKIP_NO_PATHS);
  assert.equal(v.mustAnswer.length, 3, '画布岗的三条必答（分镜清单来源 / G1 / G2）要跟着回执走');
});

test('T8-6 seatArtifactRow：字段齐全，found/missing 与 scan 同一口径', () => {
  const dir = mkTmp('cc-t8-row');
  fs.mkdirSync(path.join(dir, 'storyboard'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'storyboard/shots-01.md'), 'x');
  const seat = bySlug('storyboard-artist');
  const row = seatArtifactRow(seat, dir);
  assert.equal(row.seat, 'storyboard-artist');
  assert.equal(row.stage, 'storyboard');
  assert.equal(row.contractKind, 'file');
  assert.ok(row.expected.length > 0);
  assert.ok(row.found.length > 0, '已落盘的应出现在 found');
  assert.equal(row.skipped, false, '能比对就不该带 skipped');
  assert.equal(row.skipReason, null);
  assert.ok(Array.isArray(row.mustAnswer));
  const scan = scanContractOutputs(seat, dir);
  assert.deepEqual(row.missing, scan.missing, '行里的 missing 必须与 scan 同一口径（两处不能各判各的）');
});

test('T8-7 /gates 回执带 artifacts + scope + note，旧 key 一个不少', async () => {
  const works = mkTmp('cc-t8-gates');
  fs.mkdirSync(path.join(works, 'T8测试'), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    h.seedWork({ id: 'T8测试', line: 'video', stage: 'assets' });
    const r = await h.post('/api/content-company/gates', { work: 'T8测试', stage: 'assets' });
    assert.equal(r.status, 200);
    const v = r.body.value ?? r.body;
    for (const old of ['gates', 'lines', 'records', 'reservedWorkNames', 'onDemandSeats']) {
      assert.ok(old in v, `旧 key ${old} 不能被挤掉（面板只读 gates）`);
    }
    assert.ok(Array.isArray(v.artifacts) && v.artifacts.length > 0, 'assets 阶段应有对照行');
    const canvas = v.artifacts.find((a) => a.seat === 'canvas-tool');
    assert.ok(canvas, 'canvas-tool 归 assets（seats/canvas-tool.json 的 stage），应出现在对照里');
    assert.equal(canvas.skipped, true);
    assert.equal(canvas.skipReason, SKIP_NO_PATHS);
    assert.equal(canvas.mustAnswer.length, 3);
    assert.equal(v.artifactsScope.by, 'stage');
    assert.equal(v.artifactsScope.seats, v.artifacts.length);
    assert.equal(v.artifactsScope.truncated, 0);

    // 不给 work：必须显式说「没比对」，不能让空格被读成「没交」。
    const bare = await h.post('/api/content-company/gates', { stage: 'assets' });
    const bv = bare.body.value ?? bare.body;
    assert.match(bv.artifactsNote, /未指定 work/);
    assert.ok(bv.artifacts.length > 0 && bv.artifacts.every((a) => a.skipped === true));
    assert.ok(bv.artifacts.every((a) => a.skipReason), '每行都要说清为什么没比对');
    // assets 阶段里没有 publisher-tool（它归 publish），所以按「有声明 paths」筛：
    const withPaths = bv.artifacts.filter((a) => a.expected.length > 0);
    assert.ok(withPaths.length > 0, 'assets 阶段应有声明 paths 的岗');
    assert.ok(withPaths.every((a) => a.skipReason === SKIP_NO_DIR), '有声明 paths 却没作品目录 ⇒ 原因就是目录没定');
  } finally {
    await h.dispose();
  }
});

test('T8-8 /accept 回执带 mustAnswer + contractKind（验收人看得见要问什么）', async () => {
  const works = mkTmp('cc-t8-acc');
  fs.mkdirSync(path.join(works, 'T8测试2'), { recursive: true });
  const h = makeFakeCtx({ worksRoot: works });
  try {
    const r = await h.post('/api/content-company/accept', { seat: 'publisher-tool', work: 'T8测试2', outputs: [] });
    assert.equal(r.status, 200);
    const v = r.body.value ?? r.body;
    assert.ok(v.contractPaths, '旧 key contractPaths 保留');
    assert.equal(v.contractKind, 'file');
    assert.equal(v.mustAnswer.length, 3);
    // 作品目录存在但两样应产出物都没落盘 ⇒ 这才是真的「没交齐」，不能被 skip 掩盖。
    assert.equal(v.verdict, 'incomplete', `期望 incomplete（实为 ${v.verdict}）`);
    assert.equal(v.skipReason, null, '能比对时不该出现 skipReason');
    assert.deepEqual(v.missing, ['post/成片.mp4', 'publish/record.md']);
  } finally {
    await h.dispose();
  }
});
