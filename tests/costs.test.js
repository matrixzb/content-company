/**
 * 契约：成本读数（docs/PLAN-ONE-PLUGIN.md §十一 P0 / §10.5 成本口径）
 * 路由：POST /api/content-company/costs（index.js:592-606）
 *
 * 三条硬要求（lead 派单 m00106）：
 *  1. 没有流水 ⇒ `{available:false, note}`，**绝不报 0**（0 会被当成「这集没花钱」的假安心）。
 *  2. 一条「按秒估算」行 + 一条「token 实测」行 ⇒ 要能汇总出一个可读合计。
 *  3. 数据源坏掉 ⇒ fail-open：返回 available:false + note，不抛异常（成本读不到不能拖垮公司侧接口）。
 *
 * 数据源接缝（写进注释免得集成时对错口径）：
 *  - 目录：`process.env.DSH_COSTS_DIR`，缺省 `~/.dsh/storages/content_company/costs/`（index.js:595）。
 *  - 宿主 seam 拿不到 per-request usage：插件 storage/tools 里没有逐请求用量的口子，
 *    实测用量只能离线扫 ~/.dsh/sessions/ 下的 *.v4.jsonl.zstd（含子目录）的 usage 字段再落盘成流水行。
 *    所以 costs 是「读已落盘流水」的接口，不是「实时用量」的接口。
 *
 * 假定的汇总接口名（**lib 目前没实现，本文件第 3 组预期红 = 契约缺口**）：
 *  `value.summary = { rows:number, estimateCents:number, measuredCents:number, totalCents:number,
 *                     byWork:[{work, cents, kind}] }`，行内假定
 *  `{ work, unit, kind:'estimate'|'measured', cents|amount, seconds, unitPricePerSecond, usage:{input,output} }`。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';

const COSTS_ROUTE = '/api/content-company/costs';

// 临时目录（含 worksRoot）自建自清：每个用例 finally 里 dispose 后 rmTmpDirs()，
// 否则一次 node --test 会在 os.tmpdir() 下留 8 个空目录（历史泄漏就是这么攒起来的）。
const tmpDirs = [];
function tmpDir(prefix) {
  const dir = mkTmp(prefix);
  tmpDirs.push(dir);
  return dir;
}
function rmTmpDirs() {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop(), { recursive: true, force: true });
}

/** 用 DSH_COSTS_DIR 把成本源指到临时目录（路由每次调用时读 env，index.js:595）。 */
function withCostsDir(dir, fn) {
  const prev = process.env.DSH_COSTS_DIR;
  process.env.DSH_COSTS_DIR = dir;
  return Promise.resolve()
    .then(fn)
    .finally(() => { if (prev === undefined) delete process.env.DSH_COSTS_DIR; else process.env.DSH_COSTS_DIR = prev; });
}

/** 带 body 的版本（T5 要显式指定单价来源，不吃本机真实画布配置）。 */
const costsWith = async (h, body) => {
  const r = await h.post(COSTS_ROUTE, body);
  assert.equal(r.status, 200, `costs 路由应返回 200，实际 ${r.status}`);
  return r.body.value || r.body;
};

const costs = async (h) => {
  const r = await h.post(COSTS_ROUTE, {});
  assert.equal(r.status, 200, `costs 路由应返回 200，实际 ${r.status}`);
  return r.body.value || r.body;
};

test('K1 没有成本流水 ⇒ available:false + note，绝不报 0（目录不存在）', async () => {
  const missing = path.join(tmpDir('cc-costs-missing'), 'nope');
  const h = makeFakeCtx({ worksRoot: tmpDir('cc-costs-1') });
  try {
    await withCostsDir(missing, async () => {
      const v = await costs(h);
      assert.equal(v.available, false, `无流水必须 available:false，实际 ${JSON.stringify(v)}`);
      assert.ok(typeof v.note === 'string' && v.note.length > 0, '必须给出 note 说明为什么没有数');
      assert.match(v.note, /no cost ledger/, `note 应点名「没有账本」，实际 ${v.note}`);
      // 关键：不能出现「0 元」这种假读数
      const flat = JSON.stringify(v);
      assert.doesNotMatch(flat, /"(totalCents|total|cents|amount)":0\b/, `无流水不该给出 0 元读数：${flat}`);
    });
  } finally {
    await h.dispose();
    rmTmpDirs();
  }
});

test('K2 目录存在但没有 .json 流水 ⇒ available:false + note（空账本 ≠ 零成本）', async () => {
  const dir = tmpDir('cc-costs-empty');
  const h = makeFakeCtx({ worksRoot: tmpDir('cc-costs-2') });
  try {
    await withCostsDir(dir, async () => {
      const v = await costs(h);
      assert.equal(v.available, false, `空目录必须 available:false，实际 ${JSON.stringify(v)}`);
      assert.match(String(v.note || ''), /empty|无|没有/, `note 要说明账本为空，实际 ${v.note}`);
    });
  } finally {
    await h.dispose();
    rmTmpDirs();
  }
});

test('K3 一条按秒估算行 + 一条 token 实测行 ⇒ 汇总出合计（假定 summary 字段名）', async () => {
  const dir = tmpDir('cc-costs-rows');
  fs.writeFileSync(path.join(dir, 'ep1-estimate.json'), JSON.stringify({
    work: '某作品', unit: 'ep1', kind: 'estimate', line: 'video', stage: 'generating',
    seconds: 120, unitPricePerSecond: 0.35, cents: 4200, at: '2026-12-10T01:00:00.000Z',
  }));
  fs.writeFileSync(path.join(dir, 'ep1-measured.json'), JSON.stringify({
    work: '某作品', unit: 'ep1', kind: 'measured', source: 'sessions.v4.jsonl.zstd',
    usage: { input: 120000, cached: 90000, output: 8000 }, cents: 1370,
    at: '2026-12-10T01:05:00.000Z',
  }));
  const h = makeFakeCtx({ worksRoot: tmpDir('cc-costs-3') });
  try {
    await withCostsDir(dir, async () => {
      const v = await costs(h);
      assert.equal(v.available, true, `有流水必须 available:true，实际 ${JSON.stringify(v)}`);
      assert.equal(v.rows.length, 2, `应读到两条流水，实际 ${JSON.stringify(v.rows)}`);
      // 契约缺口：路由目前只把 rows 原样吐出，没有任何汇总 ⇒ 下面断言预期红。
      const s = v.summary;
      assert.ok(s && typeof s === 'object',
        `契约缺口：costs 路由未实现汇总（假定 value.summary），实际 ${JSON.stringify(Object.keys(v))}`);
      assert.equal(s.estimateCents, 4200, '按秒估算行应计入 estimateCents');
      assert.equal(s.measuredCents, 1370, 'token 实测行应计入 measuredCents');
      assert.equal(s.totalCents, 5570, '两类行应能相加出合计');
    });
  } finally {
    await h.dispose();
    rmTmpDirs();
  }
});

test('K4 坏流水文件（JSON 损坏）⇒ fail-open：跳过坏行、不抛、其余仍可读', async () => {
  const dir = tmpDir('cc-costs-broken');
  fs.writeFileSync(path.join(dir, 'good.json'), JSON.stringify({ work: '某作品', kind: 'measured', cents: 500 }));
  fs.writeFileSync(path.join(dir, 'broken.json'), '{ this is not json ');
  const h = makeFakeCtx({ worksRoot: tmpDir('cc-costs-4') });
  try {
    await withCostsDir(dir, async () => {
      const v = await costs(h); // 不抛异常本身就是断言：抛了这条会红
      assert.equal(v.available, true, `一条坏行不该让整本账不可读，实际 ${JSON.stringify(v)}`);
      assert.equal(v.rows.length, 1, `坏行应被跳过，实际 ${JSON.stringify(v.rows)}`);
    });
  } finally {
    await h.dispose();
    rmTmpDirs();
  }
});

test('K5 数据源不可用（DSH_COSTS_DIR 指向一个文件而非目录）⇒ available:false + note，不抛', async () => {
  const root = tmpDir('cc-costs-notdir');
  const aFile = path.join(root, 'not-a-dir');
  fs.writeFileSync(aFile, 'x');
  const h = makeFakeCtx({ worksRoot: tmpDir('cc-costs-5') });
  try {
    await withCostsDir(aFile, async () => {
      const v = await costs(h);
      assert.equal(v.available, false, `源不可用必须 available:false，实际 ${JSON.stringify(v)}`);
      assert.ok(typeof v.note === 'string' && v.note.length > 0, '必须说明读失败原因');
      assert.match(v.note, /cost read failed open|not a directory|ENOTDIR/, `note 要给出失败线索，实际 ${v.note}`);
    });
  } finally {
    await h.dispose();
    rmTmpDirs();
  }
});

test('K6 costs 是只读接口：调用不写任何表（公司侧读用不产生副作用）', async () => {
  const dir = tmpDir('cc-costs-readonly');
  fs.writeFileSync(path.join(dir, 'ep1.json'), JSON.stringify({ work: '某作品', kind: 'measured', cents: 100 }));
  const h = makeFakeCtx({ worksRoot: tmpDir('cc-costs-6') });
  try {
    // 只比这三张表：seats / knowledge_index 在 makeFakeCtx→apply 时就已播种，
    // 拿全表做「调用前后相等」会把播种本身当成副作用（第一版就是这么红的）。
    const business = (snap) => JSON.stringify({ works: snap.works, handoffs: snap.handoffs, stage_log: snap.stage_log });
    const before = business(h.snapshot());
    await withCostsDir(dir, () => costs(h));
    assert.equal(business(h.snapshot()), before, '读成本不该改动 works/handoffs/stage_log');
  } finally {
    await h.dispose();
    rmTmpDirs();
  }
});

/* ────────────────────────────────────────────────────────────────────────────
 * T5：预算（estimate）与已花（measured）分列 —— docs/P1-VIDEO-SCOPE.md:82-87
 * 口径（lead 派单）：单价只有一个来源 readVideoUnitPrice；镜数/秒数按优先级
 * stage_log → shot-table 并标 estimateSource；两者都缺 ⇒ 三个 null（不是 0）；
 * 估算绝不进 measuredCents。金额与 lib/costs.js:166 同源（总秒数 × 每秒单价）。
 * ──────────────────────────────────────────────────────────────────────────── */

/** 写一份可解析的分镜表到 works/<work>/storyboard/（T3 的 pattern 口径）。 */
function writeShotTable(worksRoot, work, name = 'shots-1.md') {
  const dir = path.join(worksRoot, work, 'storyboard');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), [
    '| # | 景别 | 画面 | duration |',
    '| 1 | 全景 | 雨夜推门 | 8 |',
    '| 2 | 特写 | 手部 | 3 |',
    '| 3 | 中景 | 街面 | 12 |',
  ].join('\n'));
}

/** 画布单价配置（readVideoUnitPrice 的唯一来源）。 */
function writeCanvasConfig(price = 6) {
  const dir = tmpDir('cc-canvas-cfg');
  const file = path.join(dir, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ production: { videoUnitPricePerSecond: price } }));
  return file;
}

test('T5-1 有 stage_log 段行 ⇒ estimate 按段数出、estimateSource:stage_log', async () => {
  const dir = tmpDir('cc-costs-t5a');
  fs.writeFileSync(path.join(dir, 'ep1-estimate.json'), JSON.stringify({
    work: '邻舟集', unit: 'EP01', kind: 'estimate', line: 'video', stage: 'generating',
    segments: 4, seconds: 40, unitPricePerSecond: 6, cents: 24000,
  }));
  const h = makeFakeCtx({ worksRoot: tmpDir('cc-costs-t5a-w') });
  try {
    await withCostsDir(dir, async () => {
      const b = (await costsWith(h, { canvasConfigPath: writeCanvasConfig(6) })).summary.budget;
      assert.equal(b.estimateSource, 'stage_log', `来源应是 stage_log 上报行，实际 ${JSON.stringify(b)}`);
      assert.equal(b.shots, 4, '镜数取上报的段数');
      assert.equal(b.seconds, 40);
      assert.equal(b.cents, 24000, '40s × 6 元/s = 240 元 = 24000 分');
    });
  } finally { await h.dispose(); rmTmpDirs(); }
});

test('T5-2 无段行但有可解析分镜表 ⇒ 按 shots/seconds 出、estimateSource:shot-table', async () => {
  const dir = tmpDir('cc-costs-t5b');
  fs.writeFileSync(path.join(dir, 'ep1-measured.json'), JSON.stringify({
    work: '邻舟集', unit: 'EP01', kind: 'measured', cents: 1370,
  }));
  const worksRoot = tmpDir('cc-costs-t5b-w');
  writeShotTable(worksRoot, '邻舟集');
  const h = makeFakeCtx({ worksRoot });
  try {
    await withCostsDir(dir, async () => {
      const b = (await costsWith(h, { canvasConfigPath: writeCanvasConfig(6) })).summary.budget;
      assert.equal(b.estimateSource, 'shot-table', `来源应回落到分镜表，实际 ${JSON.stringify(b)}`);
      assert.equal(b.shots, 3);
      assert.equal(b.seconds, 23);
      assert.equal(b.cents, 23 * 6 * 100, '总秒数 × 单价（与 lib/costs.js:166 同源）');
      assert.match(String(b.file), /storyboard\/shots-1\.md/, '必须标出读的是哪张表');
    });
  } finally { await h.dispose(); rmTmpDirs(); }
});

test('T5-3 两个来源都缺 ⇒ shots/seconds/cents 三个 null + note，不出现 0', async () => {
  const dir = tmpDir('cc-costs-t5c');
  fs.writeFileSync(path.join(dir, 'ep1-measured.json'), JSON.stringify({
    work: '邻舟集', unit: 'EP01', kind: 'measured', cents: 1370,
  }));
  const h = makeFakeCtx({ worksRoot: tmpDir('cc-costs-t5c-w') }); // works 下没有这个作品
  try {
    await withCostsDir(dir, async () => {
      const b = (await costsWith(h, { canvasConfigPath: writeCanvasConfig(6) })).summary.budget;
      assert.equal(b.shots, null, `unknown 不是 0，实际 ${JSON.stringify(b)}`);
      assert.equal(b.seconds, null);
      assert.equal(b.cents, null);
      assert.equal(b.estimateSource, null);
      assert.ok(b.notes.join('\n').includes('unknown'), `notes 必须说明为什么 unknown，实际 ${JSON.stringify(b.notes)}`);
      assert.ok(!JSON.stringify(b).includes('"cents":0'), '整个 budget 里不许出现 0 冒充金额');
    });
  } finally { await h.dispose(); rmTmpDirs(); }
});

test('T5-4 单价读不到 ⇒ 镜数/秒数照给、金额 null（不猜价、不按 0 计）', async () => {
  const dir = tmpDir('cc-costs-t5d');
  fs.writeFileSync(path.join(dir, 'ep1-measured.json'), JSON.stringify({ work: '邻舟集', kind: 'measured', cents: 10 }));
  const worksRoot = tmpDir('cc-costs-t5d-w');
  writeShotTable(worksRoot, '邻舟集');
  const h = makeFakeCtx({ worksRoot });
  try {
    await withCostsDir(dir, async () => {
      // 显式把单价源指到一个不存在的文件 ⇒ 这台机器上真有的 6 元配置不能替它兜底
      const missingCfg = path.join(tmpDir('cc-costs-t5d-cfg'), 'absent.json');
      const r = await h.post(COSTS_ROUTE, { canvasConfigPath: missingCfg });
      const b = (r.body.value || r.body).summary.budget;
      assert.equal(b.estimateSource, 'shot-table');
      assert.equal(b.shots, 3, '读不到单价不该连镜数都不给');
      assert.equal(b.seconds, 23);
      assert.equal(b.unitPricePerSecond, null);
      assert.equal(b.cents, null, '单价 unknown ⇒ 金额 null');
      assert.ok(b.notes.join('\n').includes('单价'), 'notes 要点明是单价缺失');
    });
  } finally { await h.dispose(); rmTmpDirs(); }
});

test('T5-5 估算绝不进 measuredCents（只有 estimate 行时实测仍 0）', async () => {
  const dir = tmpDir('cc-costs-t5e');
  fs.writeFileSync(path.join(dir, 'ep1-estimate.json'), JSON.stringify({
    work: '邻舟集', unit: 'EP01', kind: 'estimate', segments: 4, seconds: 40, unitPricePerSecond: 6, cents: 24000,
  }));
  const h = makeFakeCtx({ worksRoot: tmpDir('cc-costs-t5e-w') });
  try {
    await withCostsDir(dir, async () => {
      const v = await costsWith(h, { canvasConfigPath: writeCanvasConfig(6) });
      assert.equal(v.summary.measuredCents, 0, `只有 estimate 行 ⇒ measuredCents 必须仍是 0，实际 ${JSON.stringify(v.summary)}`);
      assert.equal(v.summary.budget.cents, 24000, '金额来自估算侧，不挪进实测侧');
      assert.notEqual(v.summary.budget.cents, v.summary.measuredCents);
    });
  } finally { await h.dispose(); rmTmpDirs(); }
});
