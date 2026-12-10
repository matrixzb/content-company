/**
 * works 为空时 /tree 与 /next 仍要给出**可用回执**（数组是空数组而不是 undefined、不 throw）。
 *
 * 为什么要钉这条：p0-lib 正在改成本与视图接线（client/panel.js 挂 focus/tree 页签），
 * 面板初次打开、还没有任何作品时就要渲染一次。若这两条路由在空库上 return undefined
 * 或抛错，页签会白屏。断言同样只锁形状（类型 + 空数组），不锁任何条目数。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFakeCtx } from './helpers/fake-ctx.js';

const TREE_PATH = '/api/content-company/tree';
const NEXT_PATH = '/api/content-company/next';

test('T1 /tree 在 works 为空时返回空数组回执（nodes:[]，不是 undefined）', async () => {
  const h = makeFakeCtx({});
  try {
    const res = await h.post(TREE_PATH, {});
    assert.equal(res.status, 200, '空库不该变成错误码');
    assert.equal(res.body.ok, true, '空库不该让路由判失败');
    const v = res.body.value;
    assert.equal(typeof v, 'object', '回执应是对象');
    assert.notEqual(v, null, '回执不应是 null');
    assert.ok('nodes' in v, '回执必须带 nodes 字段');
    assert.ok(Array.isArray(v.nodes), 'nodes 必须是数组（空库时应是空数组）');
    assert.equal(v.nodes.length, 0, '空库时 nodes 应是空数组');
    if ('works' in v && v.works !== undefined) {
      assert.equal(typeof v.works, 'number', 'works 计数一旦出现应是数字');
    }
  } finally {
    await h.dispose();
  }
});

test('T2 /next 在 works 为空时返回可用回执：seats/stageOrder/missing* 都是数组', async () => {
  const h = makeFakeCtx({});
  try {
    const res = await h.post(NEXT_PATH, { work: 'demo' });
    assert.equal(res.status, 200, '空库上问下一席不该报错');
    assert.equal(res.body.ok, true, '路由本身不应判失败');
    const v = res.body.value;
    assert.equal(typeof v, 'object', '回执应是对象');
    assert.notEqual(v, null, '回执不应是 null');
    // 这一条是面板能否渲染的关键：没有作品时也给出下一步的候选席与缺口清单
    for (const key of ['seats', 'stageOrder', 'missingInputs', 'missingStages']) {
      assert.ok(key in v, `/next 回执应带 ${key} 字段`);
      assert.ok(Array.isArray(v[key]), `${key} 必须是数组（空库时应是空数组）`);
    }
    if (v.note !== undefined) assert.equal(typeof v.note, 'string', 'note 一旦出现应是字符串');
    for (const key of ['currentStage', 'nextStage']) {
      if (key in v && v[key] !== undefined) assert.equal(typeof v[key], 'string', `${key} 应是字符串`);
    }
  } finally {
    await h.dispose();
  }
});

test('T3 /next 缺 work 参数 ⇒ fail closed（ok:false + error 字符串），但不 throw', async () => {
  const h = makeFakeCtx({});
  try {
    const res = await h.post(NEXT_PATH, {});
    assert.equal(res.status, 200, '参数缺失不该用错误码表达');
    assert.equal(res.body.ok, true, '路由本身跑通了');
    const v = res.body.value;
    assert.equal(v.ok, false, '缺 workId 应明确判失败，而不是返回半个回执');
    assert.equal(typeof v.error, 'string', '判失败必须带可读 error');
  } finally {
    await h.dispose();
  }
});
