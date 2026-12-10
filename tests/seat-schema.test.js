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
const rawSeats = files.map((f) => [f, JSON.parse(fs.readFileSync(path.join(SEATS_DIR, f), 'utf8'))]);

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

    // output_contract：对象，paths 必须是数组；元素是非空字符串。
    // 空数组只允许由**显式字段** `write_authority: "none"` 授权（lead m00520）：
    // 光放行空数组会让「刻意零写权」和「漏写 paths」在 schema 层不可区分 ——
    // 将来谁漏填 paths 就静默变成一张零写权席。lib 层 A8 分了两条路，schema 层用同一字段对齐。
    assert.equal(typeof raw.output_contract, 'object', `${file}: output_contract 应是对象`);
    assert.ok(Array.isArray(raw.output_contract.paths), `${file}: output_contract.paths 应是数组（零写权写空数组，不许缺字段）`);
    if (raw.write_authority === 'none') {
      assert.equal(raw.output_contract.paths.length, 0, `${file}: write_authority="none" 时 paths 必须是空数组，实际 ${JSON.stringify(raw.output_contract.paths)}`);
      const writable = raw.tools_allow.filter((t) => t === 'write' || t === 'edit');
      assert.deepEqual(writable, [], `${file}: write_authority="none" 的席位 tools_allow 不该含 write/edit，实际含 ${JSON.stringify(writable)}`);
    } else {
      assert.ok(raw.output_contract.paths.length > 0, `${file}: output_contract.paths 不能为空（零写权必须显式写 write_authority="none"）`);
    }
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

/*
 * 防漂移（lead m00520）：`write_authority` 是「刻意零写权」的唯一语法。
 * 它一旦能取值多样、或被大面积使用，就会变成第二套写权语法（例如有人写 "full"），
 * 与 output_contract.paths 打架 ⇒ 这两条把它锁成一个只表示「无写权」的稀疏标记。
 * 注：`normalizeSeat` 是字段白名单构造，当前**不透传** write_authority ⇒
 * loadSeats() 的 seat 对象上看不到它；因此本文件一律用 raw JSON 断言（lead m00520 明确要求）。
 */
// 名单钉死（不是「不超过 1」这种会随裁决过期的数）：刻意零写权席位 = 计划席 + 画布工具席。
// production-planner：§10.5 排产岗无任何写权。
// canvas-tool：产物在画布里、worksRoot 下没有可判定路径，原先写中文散文路径（matchContractPath
// 结构上永不命中 ⇒ 写权守卫形同虚设），P1/Q3 裁决改成 paths:[] + write_authority:"none"。
const ZERO_WRITE_SLUGS = ['production-planner', 'canvas-tool'];
test('防漂移：带 write_authority 的席位只能是钉死的零写权名单（不许扩散成第二套写权语法）', () => {
  const carriers = rawSeats
    .filter(([, raw]) => raw.write_authority !== undefined)
    .map(([f, raw]) => `${raw.slug}:${f}`);
  assert.deepEqual(
    carriers.map((c) => c.split(':')[0]).sort(),
    [...ZERO_WRITE_SLUGS].sort(),
    `write_authority 只该落在这两席，实际：${carriers.join(', ')}`,
  );
});

test('防漂移：write_authority 若存在只能是 "none"（不许造 "full" 之类第二套语法）', () => {
  const offenders = rawSeats
    .filter(([, raw]) => raw.write_authority !== undefined && raw.write_authority !== 'none')
    .map(([f, raw]) => `${raw.slug}:${JSON.stringify(raw.write_authority)}`);
  assert.deepEqual(offenders, [], `write_authority 只能是 "none"，实际：${offenders.join(', ')}`);
});

