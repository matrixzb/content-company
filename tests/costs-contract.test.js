/**
 * 成本读数的**形状向后兼容契约**与 fail-open（PLAN §十一 P0；p0-lib 正在接真实数据源）。
 *
 * 刻意只断言字段存在性与类型，不断言任何 token 数字、行数或文件名——
 * 这样 p0-lib 改动前（读 costs 目录里的 json 流水）与改动后（扫 sessions 聚合再写自有流水）
 * 同一份测试都应成立。真正会被打破的是：把 available 改成别的类型、
 * 把 rows 从数组改成对象/undefined、把 note 从字符串改成对象、或者读不到数据时 throw。
 *
 * 数据源指向：`process.env.DSH_COSTS_DIR`（路由每次调用时读 env）。
 * 现有 tests/costs.test.js 已覆盖 K1-K6（空账本、汇总、只读），本文件只补形状与 fail-open，不重复。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';

const COSTS_PATH = '/api/content-company/costs';

// 临时目录自己建在 os.tmpdir() 下，用例结束时随 dispose 一起清掉（不在用户机器上留垃圾）。
const tmpDirs = [];
function tmpDir(prefix) {
  const dir = mkTmp(prefix);
  tmpDirs.push(dir);
  return dir;
}
function rmTmpDirs() {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop(), { recursive: true, force: true });
}

/** 把成本源指到某个目录并在结束后还原 env（不还原会污染同文件后续用例）。 */
async function withCostsDir(dir, fn) {
  const prev = process.env.DSH_COSTS_DIR;
  process.env.DSH_COSTS_DIR = dir;
  try {
    return await fn();
  } finally {
    if (prev === undefined) delete process.env.DSH_COSTS_DIR;
    else process.env.DSH_COSTS_DIR = prev;
  }
}

/**
 * client/views/costs.js 依赖的四个字段：available:boolean、rows:array、
 * summary:object|undefined、note:string|缺。缺席允许，出现就必须是这个类型。
 */
function assertCostsShape(value, label) {
  assert.equal(typeof value, 'object', `${label}: 回执应是对象`);
  assert.notEqual(value, null, `${label}: 回执不应是 null`);
  assert.ok('available' in value, `${label}: 必须带 available 字段`);
  assert.equal(typeof value.available, 'boolean', `${label}: available 必须是 boolean`);
  if ('rows' in value && value.rows !== undefined) {
    assert.ok(Array.isArray(value.rows), `${label}: rows 一旦出现必须是数组`);
  }
  if ('summary' in value && value.summary !== undefined) {
    assert.equal(typeof value.summary, 'object', `${label}: summary 一旦出现必须是对象`);
    assert.notEqual(value.summary, null, `${label}: summary 不应是 null`);
    assert.ok(!Array.isArray(value.summary), `${label}: summary 不应是数组`);
  }
  if ('note' in value && value.note !== undefined) {
    assert.equal(typeof value.note, 'string', `${label}: note 一旦出现必须是字符串`);
  }
}

test('C7 /costs 回执四字段形状（available:boolean / rows:array / summary:object|undef / note:string|缺）', async () => {
  const h = makeFakeCtx({});
  try {
    const emptyDir = tmpDir('cc-costs-empty-');
    await withCostsDir(emptyDir, async () => {
      const res = await h.post(COSTS_PATH, {});
      assert.equal(res.status, 200, '空账本也应是 200，不是错误码');
      assert.equal(res.body.ok, true, '路由本身不应判失败');
      assertCostsShape(res.body.value, '空目录回执');
    });

    const goodDir = tmpDir('cc-costs-good-');
    fs.writeFileSync(
      path.join(goodDir, 'row-1.json'),
      JSON.stringify({ kind: 'estimate', work: 'demo', cents: 1200, note: '按秒估算' }),
      'utf8',
    );
    await withCostsDir(goodDir, async () => {
      const res = await h.post(COSTS_PATH, {});
      assert.equal(res.body.ok, true, '有流水时路由不应判失败');
      assertCostsShape(res.body.value, '有流水回执');
      assert.equal(res.body.value.available, true, '有可读流水时 available 应为 true');
      assert.ok(Array.isArray(res.body.value.rows), '有可读流水时 rows 必须是数组');
    });
  } finally {
    await h.dispose();
    rmTmpDirs();
    
  }
});

test('C8 fail-open：DSH_COSTS_DIR 指向不存在的目录 ⇒ 不 throw、available:false 且 note 说明', async () => {
  const h = makeFakeCtx({});
  try {
    const missing = path.join(tmpDir('cc-costs-missing-'), 'nope');
    const res = await withCostsDir(missing, () => h.post(COSTS_PATH, {}));
    assert.equal(res.status, 200, '数据源缺失不应变成错误码');
    assert.equal(res.body.ok, true, '数据源缺失不应让路由判失败（fail-open）');
    assertCostsShape(res.body.value, '缺失目录回执');
    assert.equal(res.body.value.available, false, '读不到数据绝不能报成可用');
    assert.equal(typeof res.body.value.note, 'string', '读不到时必须留 note 说明原因');
    assert.ok(res.body.value.note.length > 0, 'note 不应是空串');
  } finally {
    await h.dispose();
    rmTmpDirs();
    
  }
});

test('C9 fail-open：流水里有坏 json（截断 / 非 json）⇒ 坏行跳过、好行仍在、仍不 throw', async () => {
  const h = makeFakeCtx({});
  try {
    const dir = tmpDir('cc-costs-mixed-');
    fs.writeFileSync(path.join(dir, 'bad-truncated.json'), '{"kind":"estimate","cents":1', 'utf8');
    fs.writeFileSync(path.join(dir, 'bad-text.json'), '这不是 json\n', 'utf8');
    fs.writeFileSync(
      path.join(dir, 'good.json'),
      JSON.stringify({ kind: 'measured', work: 'demo', cents: 3400 }),
      'utf8',
    );
    const res = await withCostsDir(dir, () => h.post(COSTS_PATH, {}));
    assert.equal(res.body.ok, true, '一条坏流水不该把整个读数打回');
    assertCostsShape(res.body.value, '好坏混合回执');
    assert.ok(Array.isArray(res.body.value.rows), 'rows 仍应是数组');
    assert.ok(res.body.value.rows.length >= 1, '好行不该被坏行带走');
    assert.equal(res.body.value.available, true, '还有好行时不该报成不可用');
  } finally {
    await h.dispose();
    rmTmpDirs();
    
  }
});

test('C10 fail-open：整目录全是坏 json ⇒ available:false 且有 note，绝不报 0 成本', async () => {
  const h = makeFakeCtx({});
  try {
    const dir = tmpDir('cc-costs-allbad-');
    fs.writeFileSync(path.join(dir, 'a.json'), '{', 'utf8');
    fs.writeFileSync(path.join(dir, 'b.json'), 'null null', 'utf8');
    const res = await withCostsDir(dir, () => h.post(COSTS_PATH, {}));
    assert.equal(res.body.ok, true, '全是坏流水也不该 throw / 不该 5xx');
    assertCostsShape(res.body.value, '全坏回执');
    assert.equal(res.body.value.available, false, '一条都读不到时应 available:false，而不是把 0 当成本');
  } finally {
    await h.dispose();
    rmTmpDirs();
    
  }
});
