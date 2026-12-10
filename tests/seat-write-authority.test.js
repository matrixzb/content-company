/**
 * 契约 4：写权边界要在运行时可见（docs/PLAN-ONE-PLUGIN.md §10.5 写权边界两件套）。
 * 被测：lib/tools.js 的 normalizeSeat 是否把 seats/*.json 里的
 *   `write_authority`（实况：只有 production-planner 写了 "none"）
 *   与 `output_contract.paths`（授权目录清单）
 * 原样带出——带不出来 ⇒ /seats、/tree 一类读数看不到授权目录，§10.5 就只活在 JSON 里。
 * 断言只读真表（seats/ 不改动），也不改任何既有测试。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadSeats, normalizeSeat, validateSeat,
  contractPaths, isZeroWriteSeat, zeroWriteReason, checkOutputPaths,
} from '../lib/tools.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SEATS = path.join(HERE, '..', 'seats');

const { seats, errors } = loadSeats(SEATS);
assert.equal(errors.length, 0, `seats/*.json 应全部解析通过：${errors.join('; ')}`);
assert.ok(seats.length >= 10, `席位表异常少：${seats.length}`);

const bySlug = new Map(seats.map((s) => [s.slug, s]));
const get = (slug) => {
  const seat = bySlug.get(slug);
  assert.ok(seat, `席位表里没有 ${slug}`);
  return seat;
};

// ① 至少一个岗带出非空授权目录
test('normalizeSeat 带出非空 output_contract.paths（bible-keeper）', () => {
  const seat = get('bible-keeper');
  const paths = contractPaths(seat);
  assert.ok(Array.isArray(paths) && paths.length > 0, 'bible-keeper 应有非空授权目录');
  for (const p of ['bible.md', 'characters/', 'scenes/', 'props/']) {
    assert.ok(paths.includes(p), `bible-keeper 授权目录缺 ${p}（实况：${paths.join(', ')}）`);
  }
  assert.equal(isZeroWriteSeat(seat), false, 'bible-keeper 有写权，不该被判零写权');
});

// ② 没有 write_authority 字段的岗 ⇒ null，且不崩
test('无 write_authority 字段的岗带出 null（不是编造的空数组）', () => {
  for (const slug of ['asset-librarian', 'prompt-curator', 'bible-keeper']) {
    const seat = get(slug);
    assert.equal(seat.write_authority, null, `${slug} 未声明 write_authority，应带出 null`);
  }
  // 最小 raw 走同一构造函数：缺字段 ⇒ null，字段存在 ⇒ 原样带出
  const minimal = normalizeSeat({
    slug: 'tmp-seat', name: '临时', kind: 'tool', stage: 'brief',
    tools_allow: ['read'], output_contract: { kind: 'file', paths: ['tmp/'] },
  }, 'tmp-seat.json');
  assert.equal(minimal.write_authority, null);
  assert.deepEqual(minimal.output_contract.paths, ['tmp/']);
  const declared = normalizeSeat({
    slug: 'tmp-seat2', name: '临时2', kind: 'tool', stage: 'brief', write_authority: 'none',
    tools_allow: ['read'], output_contract: { kind: 'file', paths: [] },
  }, 'tmp-seat2.json');
  assert.equal(declared.write_authority, 'none', '声明值要原样带出，不改写成 boolean');
});

// ③ 三新岗的授权目录与 PLAN §10.5（docs/PLAN-ONE-PLUGIN.md:311-315）一致
test('asset-librarian 授权目录 = library/assets/…（§10.5）', () => {
  const seat = get('asset-librarian');
  const paths = contractPaths(seat);
  assert.equal(paths.length, 3, `应为三条授权目录，实况 ${paths.length}：${paths.join(', ')}`);
  for (const p of paths) {
    assert.ok(p.startsWith('library/assets/'), `asset-librarian 越出共用层：${p}`);
  }
  assert.ok(paths.includes('library/assets/index.md'));
  assert.ok(paths.some((p) => p.startsWith('library/assets/refs/')), '应有 refs/<角色>/ 授权');
  assert.ok(paths.some((p) => p.startsWith('library/assets/audit/')), '应有 audit/<日期>.md 授权');
  // 明确禁止写的目录要被打回
  const bad = checkOutputPaths(seat, ['post/clips/a.mp4', 'characters/陈拾.md']);
  assert.equal(bad.violations.length, 2, `post/clips/ 与 characters/ 应打回：${JSON.stringify(bad)}`);
});

test('prompt-curator 授权目录 = library/prompts/…（§10.5）', () => {
  const seat = get('prompt-curator');
  const paths = contractPaths(seat);
  assert.ok(paths.length >= 3, `至少模板/changelog/ledger 三类，实况 ${paths.length}`);
  for (const p of paths) assert.ok(p.startsWith('library/prompts/'), `prompt-curator 越出共用层：${p}`);
  const bad = checkOutputPaths(seat, ['draft/Chapter_001.md', 'brief.md']);
  assert.equal(bad.violations.length, 2, `draft/ 与 brief.md 应打回：${JSON.stringify(bad)}`);
});

test('production-planner 零写权（write_authority:none + paths 空数组）', () => {
  const seat = get('production-planner');
  assert.equal(seat.write_authority, 'none', 'planner 必须显式声明零写权');
  assert.deepEqual(contractPaths(seat), [], 'planner 的 paths 应为 []（刻意零写权）');
  assert.equal(isZeroWriteSeat(seat), true, 'isZeroWriteSeat 应判 planner 为零写权');
  assert.match(zeroWriteReason(seat), /零写权/);
  // 任何产物路径都要打回，包括 PLAN 表里提到的 production/*.md
  const bad = checkOutputPaths(seat, [
    'production/schedule.md', 'production/budget.md', 'production/seat-load.md',
    'works/我的小说/brief.md',
  ]);
  assert.equal(bad.violations.length, 4, `零写权席位任何落盘都应打回：${JSON.stringify(bad)}`);
  assert.equal(bad.zeroWrite, true);
  // 写权不变量：tools_allow 里不许出现写工具
  for (const t of seat.tools_allow) {
    assert.notEqual(t, 'write', 'planner 不许声明 write');
    assert.notEqual(t, 'edit', 'planner 不许声明 edit');
    assert.notEqual(t, 'ledger_write', 'planner 不许声明 ledger_write');
  }
});

// 全表体检：授权目录可判定 + 零写权不变量成立
test('全部席位通过 validateSeat（写权无法判定的契约会被拒）', () => {
  for (const seat of seats) {
    const problems = validateSeat(seat);
    assert.deepEqual(problems, [], `${seat.slug} 席位校验失败：${problems.join('; ')}`);
  }
});

test('席位表里 write_authority 只有零写权名单声明（读数不猜）', () => {
  // P1/Q3 裁决后名单 = production-planner（排产无写权）+ canvas-tool（画布产物无本地可判定路径，
  // 散文路径改成 paths:[] 的刻意 deny-all）。见 tests/seat-contract-matchable.test.js。
  const declared = seats.filter((s) => s.write_authority !== null).map((s) => s.slug);
  assert.deepEqual(declared.sort(), ['canvas-tool', 'production-planner'],
    `write_authority 声明应与实况一致，实况：${declared.join(', ') || '(无)'}`);
});
