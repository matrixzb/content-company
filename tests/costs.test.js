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
