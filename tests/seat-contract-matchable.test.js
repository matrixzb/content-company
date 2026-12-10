/**
 * 契约 6（§十一 P1 / 用户裁决 Q3＝改成可判定路径）：工具席位的 output_contract.paths
 * 必须是 matchContractPath **结构上可能命中**的形态，否则写权守卫形同虚设。
 *
 * 红因分开标：
 *  A. publisher-tool：每条声明路径都要能命中一个真实样例（含中文文件名的 `post/成片.mp4`
 *     也算合法——它是真实文件名，不是散文），且越界样例必须被打回。
 *  B. canvas-tool：产物在画布里、worksRoot 里没有可判定路径 ⇒ 按裁决改成
 *     write_authority:"none" + paths:[]（刻意零写权 deny-all）。任何本地产出路径必须被打回，
 *     且不能被当成「漏写契约」。
 *  C. 反向守卫：seats/*.json 里不许再出现「中文散文当路径」这种永不可命中的声明
 *     （判定方法：声明若不含 `/` 结尾目录、也不含扩展名，就无法命中任何样例 ⇒ 红）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  matchContractPath, contractPaths, checkOutputPaths, isZeroWriteSeat,
  normalizeSeat, validateSeat, guardDispatch,
} from '../lib/tools.js';
import { SEATS_DIR } from './helpers/fake-ctx.js';

const rawSeat = (slug) => JSON.parse(fs.readFileSync(path.join(SEATS_DIR, `${slug}.json`), 'utf8'));

// ── A. publisher-tool：声明可命中 + 越界必打回 ──────────────────────────
const PUB = rawSeat('publisher-tool');

test('publisher-tool 通过 validateSeat（白名单里的工具名都真实存在）', () => {
  const seat = normalizeSeat(PUB, 'publisher-tool.json');
  const problems = validateSeat(seat);
  assert.deepEqual(problems, [], `validateSeat 报问题：${JSON.stringify(problems)}`);
  // 投递类工具绝不进白名单（KNOWN_TOOLS 刻意未登记，写了会被 fail-closed 打回）
  for (const t of ['douyin_upload', 'doubao_generate_confirm', 'canvas_run_node']) {
    assert.ok(!PUB.tools_allow.includes(t), `publisher-tool 白名单不该含投递/确认类工具 ${t}`);
  }
  // 但要能写本席唯一产出 publish/record.md
  assert.ok(PUB.tools_allow.includes('write'), 'publisher-tool 需要 write 才能落盘 publish/record.md');
});

test('publisher-tool 每条声明路径都能被 matchContractPath 命中（不是散文）', () => {
  const declared = contractPaths(PUB);
  assert.ok(declared.length >= 1, 'publisher-tool 应声明至少一条产出路径');
  for (const p of declared) {
    // 目录前缀形态（dir/）用一个真实文件样例；文件形态（带扩展名）用自身作样例
    const sample = p.endsWith('/') ? `${p}sample.md` : p;
    assert.ok(
      matchContractPath(sample, p),
      `声明 ${p} 结构上无法命中任何路径（样例 ${sample} 未命中）⇒ 写权守卫失效`,
    );
  }
});

test('publisher-tool 样例命中 + 越界样例必须被 checkOutputPaths 打回', () => {
  const inScope = checkOutputPaths(PUB, ['post/成片.mp4', 'publish/record.md']);
  assert.deepEqual(inScope.violations, [], `应全部在授权内，实际：${JSON.stringify(inScope.violations)}`);

  const out = ['post/subtitles/x.srt', 'library/prompts/x.md', 'seats/canvas-tool.json', '/etc/passwd'];
  const r = checkOutputPaths(PUB, out);
  assert.equal(r.ok, false, '越界产出必须被打回');
  const flagged = new Set(r.violations.map((v) => v.path));
  for (const p of out) assert.ok(flagged.has(p), `越界路径 ${p} 未被标记，实际：${JSON.stringify(r.violations)}`);

  // 派单侧同样要打回（不只是纯函数层）
  const g = guardDispatch({ seat: PUB, stage: 'publish', outputs: ['library/prompts/x.md'], gateRows: [{ gate: 'G7-publish-confirm', kind: 'gate', decision: 'approved' }], work: 'demo' });
  assert.equal(g.ok, false, 'guardDispatch 应拦住越界产出');
  assert.ok(g.blocked.some((b) => b.includes('产出越权')), `blocked 应含「产出越权」，实际：${JSON.stringify(g.blocked)}`);
});

// ── B. canvas-tool：刻意零写权（deny-all），不是漏写契约 ────────────────
const CT = rawSeat('canvas-tool');

test('canvas-tool 是刻意零写权（paths:[] + write_authority:none），不是漏写契约', () => {
  assert.equal(CT.write_authority, 'none', 'canvas-tool 应显式声明 write_authority:"none"');
  assert.ok(Array.isArray(CT.output_contract.paths) && CT.output_contract.paths.length === 0,
    `canvas-tool paths 应为 []（实际 ${JSON.stringify(CT.output_contract.paths)}）`);
  const seat = normalizeSeat(CT, 'canvas-tool.json');
  assert.ok(isZeroWriteSeat(seat), 'isZeroWriteSeat 应为 true（否则会被当成漏写契约）');
  assert.deepEqual(validateSeat(seat), [], 'canvas-tool 不该被 validateSeat 打回');
  assert.equal(contractPaths(seat).length, 0, '零写权席位不该有任何授权路径');
});

test('canvas-tool 任何本地产出路径一律打回，且不给「未声明契约」那条错', () => {
  const r = checkOutputPaths(CT, ['画布项目/分镜表节点', 'storyboard/shots-1.md', 'post/成片.mp4']);
  assert.equal(r.ok, false, '零写权 ⇒ 任何产出都是越权');
  assert.equal(r.violations.length, 3, `应 3 条全打回，实际 ${JSON.stringify(r.violations)}`);
  assert.ok(r.violations.every((v) => /零写权/.test(v.reason)), `原因要自解释，实际：${JSON.stringify(r.violations)}`);

  const g = guardDispatch({ seat: CT, stage: 'assets', outputs: ['storyboard/shots-1.md'], gateRows: [{ gate: 'G5-canvas-approve', kind: 'gate', decision: 'approved' }], work: 'demo' });
  assert.equal(g.zeroWrite, true, 'guardDispatch 要能区分零写权（true）与漏写契约（false）');
  assert.ok(!g.blocked.some((b) => b.includes('未声明 output_contract.paths')),
    `零写权不该报「未声明契约」，实际：${JSON.stringify(g.blocked)}`);
  assert.ok(g.blocked.some((b) => b.includes('产出越权')), `应拦下产出，实际：${JSON.stringify(g.blocked)}`);

  // 没有产出时仍可派（只核对画布状态）
  const clean = guardDispatch({ seat: CT, stage: 'assets', outputs: [], gateRows: [{ gate: 'G5-canvas-approve', kind: 'gate', decision: 'approved' }], work: 'demo' });
  assert.equal(clean.ok, true, `无产出时不该拦，实际：${JSON.stringify(clean.blocked)}`);
});

// ── C. 反向守卫：任何席位都不许再写永不可命中的散文路径 ─────────────────
test('全部席位声明的每条 paths 至少能命中一个自身样例（散文路径 ⇒ 红）', () => {
  const files = fs.readdirSync(SEATS_DIR).filter((f) => f.endsWith('.json'));
  const bad = [];
  for (const f of files) {
    const seat = normalizeSeat(JSON.parse(fs.readFileSync(path.join(SEATS_DIR, f), 'utf8')), f);
    for (const p of contractPaths(seat)) {
      const sample = p.endsWith('/') ? `${p}x.md` : p;
      if (!matchContractPath(sample, p)) bad.push(`${f}: ${p}`);
    }
  }
  assert.deepEqual(bad, [], `以下声明结构上不可判定：\n${bad.join('\n')}`);
});
