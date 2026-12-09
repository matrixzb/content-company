/**
 * 契约 4：seats/*.json 的 schema 校验（遍历仓库全部席位文件）。
 *
 * 必填字段按任务契约：slug / name / kind / stage / gate / output_contract。
 * 现状差异（写测试时实测，见报告）：lib/tools.js:144 normalizeSeat 只强制
 * slug/name/kind/stage + tools_allow 必须是数组，gate 与 output_contract 缺省为
 * null ⇒ 「gate/output_contract 必填」目前只由本测试守住，属契约缺口。
 * seats/ 目录本身归另一名成员维护，本测试只读不写。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { normalizeSeat, validateSeat, SEAT_KINDS, STAGES, GATE_IDS } from '../lib/tools.js';
import { SEATS_DIR } from './helpers/fake-ctx.js';

const files = fs.readdirSync(SEATS_DIR).filter((f) => f.endsWith('.json')).sort();

test('seats/ 里确实有席位文件可校验', () => {
  assert.ok(files.length >= 3, `seats/*.json 太少（${files.length}）：${files.join(', ')}`);
});

for (const file of files) {
  test(`seat schema: ${file}`, () => {
    const raw = JSON.parse(fs.readFileSync(path.join(SEATS_DIR, file), 'utf8'));

    for (const key of ['slug', 'name', 'kind', 'stage', 'gate', 'output_contract']) {
      assert.ok(raw[key] !== undefined && raw[key] !== null, `${file}: 缺必填字段 ${key}`);
    }
    for (const key of ['slug', 'name', 'kind', 'stage', 'gate']) {
      assert.equal(typeof raw[key], 'string', `${file}: ${key} 应是字符串，实际 ${typeof raw[key]}`);
      assert.ok(String(raw[key]).trim().length > 0, `${file}: ${key} 不能是空串`);
    }
    assert.ok(SEAT_KINDS.includes(raw.kind), `${file}: kind "${raw.kind}" 不在 ${SEAT_KINDS.join('|')}`);
    assert.ok(STAGES.includes(raw.stage), `${file}: stage "${raw.stage}" 不在阶段序里`);

    // output_contract：对象，且 paths 是非空字符串数组（写权边界测试依赖它）
    assert.equal(typeof raw.output_contract, 'object', `${file}: output_contract 应是对象`);
    assert.ok(Array.isArray(raw.output_contract.paths), `${file}: output_contract.paths 应是数组`);
    assert.ok(raw.output_contract.paths.length > 0, `${file}: output_contract.paths 不能为空`);
    for (const p of raw.output_contract.paths) {
      assert.equal(typeof p, 'string', `${file}: output_contract.paths 元素应是字符串，实际 ${JSON.stringify(p)}`);
      assert.ok(p.trim().length > 0, `${file}: output_contract.paths 不能有空串`);
    }

    assert.ok(Array.isArray(raw.tools_allow), `${file}: tools_allow 应是数组`);
    if (raw.expert_source !== undefined && raw.expert_source !== null) {
      assert.equal(typeof raw.expert_source, 'string', `${file}: expert_source 应是字符串`);
    }

    // 既有解析器 + 既有校验器不应报错（白名单/危险意图）
    const seat = normalizeSeat(raw, file);
    assert.deepEqual(validateSeat(seat), [], `${file}: validateSeat 报了问题：${validateSeat(seat).join('; ')}`);
  });
}

/**
 * 闸 id 白名单巡检（口径由 lead 定，m00162/m00300）：不用正则，用显式 12 项清单。
 * 清单外的 gate 直接红 —— 拦住「新造闸 id 不登记」。
 * 同时断言 lib 导出的 GATE_IDS 与这份清单完全一致（两侧任一漂移都红）。
 */
const GATE_WHITELIST = [
  'G0-brief', 'G1-bible', 'G-script', 'G2-draft', 'G3-continuity', 'G3-reader',
  'G4-review', 'G4-deflash', 'G5-canvas-approve', 'G6-doubao-confirm',
  'G7-publish-confirm', 'G-list',
];

test('闸 id 白名单：lib 导出的 GATE_IDS 与 12 项清单完全一致', () => {
  assert.deepEqual([...GATE_IDS].sort(), [...GATE_WHITELIST].sort(),
    `GATE_IDS 与白名单不一致：lib 多出 ${GATE_IDS.filter((g) => !GATE_WHITELIST.includes(g))} / 清单多出 ${GATE_WHITELIST.filter((g) => !GATE_IDS.includes(g))}`);
});

test('闸 id 白名单：全部席位的 gate 都在清单内（清单外即红）', () => {
  const offenders = files
    .map((f) => ({ file: f, slug: JSON.parse(fs.readFileSync(path.join(SEATS_DIR, f), 'utf8')).slug }))
    .map((x) => ({ ...x, gate: JSON.parse(fs.readFileSync(path.join(SEATS_DIR, x.file), 'utf8')).gate }))
    .filter((x) => !GATE_WHITELIST.includes(x.gate));
  assert.deepEqual(offenders, [],
    `这些席位的 gate 不在 12 项清单里（请补清单或改席位）：${offenders.map((o) => `${o.slug}:${o.gate}`).join(', ')}`);
});

test('slug 在全部席位里唯一', () => {
  const slugs = files.map((f) => JSON.parse(fs.readFileSync(path.join(SEATS_DIR, f), 'utf8')).slug);
  const dup = slugs.filter((s, i) => slugs.indexOf(s) !== i);
  assert.deepEqual([...new Set(dup)], [], `slug 重复: ${dup.join(', ')}`);
});
