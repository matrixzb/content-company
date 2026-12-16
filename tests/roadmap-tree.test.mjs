// 三级下钻树（阶段→子项→任务）：归属映射／主子任务聚合／未映射需求进额外科目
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

test('P1 子项聚合：主任务在前、done/total 计数正确', () => {
  const tree = buildRoadmapTree(tf);
  const p1 = tree.find((g) => g.id === 'P1');
  assert.ok(p1, 'P1 组存在');
  assert.equal(p1.items.length, 1);
  const it = p1.items[0];
  assert.equal(it.reqId, 'req-1');
  assert.equal(it.total, 3);
  assert.equal(it.done, 2); // task-1(accepted)＋dev-1(done)；dev-2(running) 未完
  assert.equal(it.tasks[0].type, 'task');
  assert.equal(it.tasks[1].type, 'subtask');
  assert.equal(p1.doneItems, 1); // req-1 accepted → 子项完结
});

test('未映射需求进额外科目组，状态推导', () => {
  const tree = buildRoadmapTree(tf);
  const extra = tree.find((g) => g.id === 'extra');
  assert.ok(extra, '额外科目组存在');
  assert.equal(extra.items[0].reqId, 'req-2');
  assert.equal(extra.status, 'active'); // req-2 running → 非终态 → active
});

test('无需求的阶段 items 空、树形完整', () => {
  const tree = buildRoadmapTree(tf);
  assert.equal(tree.length, ROADMAP.length + 1);
  assert.equal(tree.find((g) => g.id === 'P0').items.length, 0);
  assert.equal(tree.find((g) => g.id === 'P0').doneItems, 0);
});

test('空 teamflow 不抛错、无额外科目组', () => {
  const tree = buildRoadmapTree({ tasks: [], reqs: [] });
  assert.equal(tree.length, ROADMAP.length);
});
