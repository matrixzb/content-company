// 三级下钻树（阶段→子项→任务）：里程碑手维护清单＋目标 KR live 解析＋teamflow 需求
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoadmapTree, ROADMAP } from '../lib/progress-snapshot.mjs';

const tf = {
  reqs: [
    { id: 'req-1', title: '治理延续', status: 'accepted' },
    { id: 'req-2', title: '小说工作台', status: 'running' },
  ],
  tasks: [
    { id: 'task-1', reqId: 'req-1', type: 'task', status: 'accepted' },
    { id: 'dev-1', reqId: 'req-1', type: 'subtask', status: 'done' },
    { id: 'dev-2', reqId: 'req-1', type: 'subtask', status: 'running' },
  ],
};
const goals = [{ id: 'g1', title: 'P1 影像线最小治理闭环（T1–T8 全部入库；不存在 T9）', status: 'done', krs: [
  { text: 'T1 ✅ 4cc055c 视频段台账可数 + 写权守卫生效', done: true },
  { text: 'T2 ⬜ 尚未落地', done: false },
] }];

test('P1 子项三来源齐：里程碑＋目标 KR＋teamflow 需求，聚合正确', () => {
  const tree = buildRoadmapTree(tf, goals);
  const p1 = tree.find((g) => g.id === 'P1');
  const ids = p1.items.map((i) => i.reqId);
  assert.ok(ids.includes('P1-share'), 'MILESTONES 手维护项进树');
  assert.ok(ids.includes('T1') && ids.includes('T2'), '目标 KR 进树（标题前缀匹配阶段）');
  assert.ok(ids.includes('req-1'), 'teamflow 需求照旧');
  const it = p1.items.find((i) => i.reqId === 'req-1');
  assert.equal(it.total, 3);
  assert.equal(it.done, 2); // task-1(accepted)＋dev-1(done)；dev-2(running) 未完
  assert.equal(it.tasks[0].type, 'task');
  assert.equal(it.tasks[1].type, 'subtask');
  // doneItems＝T1(done)＋req-1(accepted)＝2；P1-share/T2 未完
  assert.equal(p1.doneItems, 2);
});

test('未映射需求进额外科目组，状态推导', () => {
  const tree = buildRoadmapTree(tf, goals);
  const extra = tree.find((g) => g.id === 'extra');
  assert.ok(extra, '额外科目组存在');
  assert.equal(extra.items[0].reqId, 'req-2');
  assert.equal(extra.status, 'active'); // req-2 running → 非终态 → active
});

test('里程碑/KR 子项都带 source；阶段前缀严格匹配不误吸', () => {
  const g2 = [{ id: 'g2', title: 'P1.5 漫画线工作台', status: 'active', krs: [{ text: 'C1 ✅ x', done: true }] }];
  const tree = buildRoadmapTree({ tasks: [], reqs: [] }, g2);
  const p15 = tree.find((g) => g.id === 'P1.5');
  const p1 = tree.find((g) => g.id === 'P1');
  assert.ok(p15.items.some((i) => i.reqId === 'C1'), 'KR 进 P1.5');
  assert.ok(!p1.items.some((i) => i.reqId === 'C1'), 'P1 不误吸 P1.5 的 KR');
  for (const g of tree) for (const it of g.items) if (!it.tasks.length) assert.ok(it.source, `${it.reqId} 无任务必带出处`);
});

test('P0 里程碑全 done 带出处；空 teamflow 不抛错', () => {
  const tree = buildRoadmapTree({ tasks: [], reqs: [] }, []);
  assert.equal(tree.length, ROADMAP.length);
  const p0 = tree.find((g) => g.id === 'P0');
  assert.ok(p0.items.length >= 1, 'P0 有手维护里程碑');
  assert.ok(p0.items.every((i) => i.status === 'done' && i.source));
});