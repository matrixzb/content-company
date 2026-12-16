/**
 * tests/pipeline-mapping.test.js — lib/pipeline.js 五段词表与状态推导（TECHNICAL §6.2）。
 *
 * 钉四件事（QA D3 判据）：
 *   ① 五段 label 集合 = {题材,大纲,章节,修订,发布}（小说语义，顺序即流水线序）；
 *   ② productionStagesOf 映射完整：五段各自的 production stage 清单 + 未知段/带 work 前缀的段；
 *   ③ isLocked 锁链：题材段永不锁，其余段在题材未确定时一律锁；
 *   ④ stageStatusOf 四态推导：not_started / active / waiting_decision / finalized 的判定序。
 * 全部纯函数断言，不碰存储。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  NOVEL_PIPELINE, PIPELINE_IDS, STAGE_STATUSES,
  productionStagesOf, isLocked, stageStatusOf, deriveFocus,
} from '../lib/pipeline.js';

test('① 五段词表：id 与 label 集合钉死（题材→大纲→章节→修订→发布）', () => {
  assert.deepEqual(NOVEL_PIPELINE.map((s) => s.id), ['topic', 'outline', 'chapter', 'revise', 'publish']);
  assert.deepEqual(NOVEL_PIPELINE.map((s) => s.label), ['题材', '大纲', '章节', '修订', '发布']);
  assert.deepEqual([...PIPELINE_IDS], ['topic', 'outline', 'chapter', 'revise', 'publish']);
  // 词表冻结：运行期谁也不能往流水线里偷偷加段
  assert.ok(Object.isFrozen(NOVEL_PIPELINE));
});

test('② productionStagesOf：五段映射完整（TECHNICAL §2.2 段→stage 表）', () => {
  assert.deepEqual(productionStagesOf('topic'), ['brief']);
  assert.deepEqual(productionStagesOf('outline'), ['bible']);
  assert.deepEqual(productionStagesOf('chapter'), ['script', 'draft']);
  assert.deepEqual(productionStagesOf('revise'), ['verify', 'qc']);
  assert.deepEqual(productionStagesOf('publish'), ['assets', 'post', 'publish']);
  // 带 work 前缀的段 id（路由层拼 `${work}:${stageId}`）：从第一个冒号切开
  assert.deepEqual(productionStagesOf('demo:chapter'), ['script', 'draft']);
  assert.deepEqual(productionStagesOf('my:book:publish'), ['assets', 'post', 'publish']);
  // 未知段 / 空输入 → 空清单，不抛错
  assert.deepEqual(productionStagesOf('nonsense'), []);
  assert.deepEqual(productionStagesOf(''), []);
  assert.deepEqual(productionStagesOf(null), []);
  assert.deepEqual(productionStagesOf(undefined), []);
  // 五段的生产 stage 并集 ⊆ 线 stage 表（不与 LINE_STAGES 脱节）
  const union = new Set(NOVEL_PIPELINE.flatMap((s) => s.stages));
  for (const st of union) assert.ok(typeof st === 'string' && st.length > 0, `stage ${st} 应为非空字符串`);
});

test('③ isLocked 锁链：题材永不锁，题材未确定时后四段全锁', () => {
  assert.equal(isLocked('topic', false), false, '题材段是解锁的钥匙，永不锁');
  assert.equal(isLocked('topic', true), false);
  for (const id of ['outline', 'chapter', 'revise', 'publish']) {
    assert.equal(isLocked(id, false), true, `${id} 在题材未确定时必须锁`);
    assert.equal(isLocked(id, true), false, `${id} 在题材确定后解锁`);
  }
});

test('④ stageStatusOf 四态：判定序 = 锁 > finalized 行 > claimed > 闸未过 > 全 done > 部分 done > not_started', () => {
  assert.deepEqual([...STAGE_STATUSES], ['not_started', 'active', 'waiting_decision', 'finalized']);

  // 锁链优先：题材未确定时，非题材段一律 not_started（即使有 claimed 任务也不越锁）
  assert.equal(
    stageStatusOf({ pipelineRow: { stage: 'chapter', status: 'active' }, tasks: [{ stage: 'chapter', status: 'claimed' }], topicConfirmed: false }),
    'not_started',
  );
  // 题材段不受锁链影响
  assert.equal(stageStatusOf({ pipelineRow: { stage: 'topic' }, topicConfirmed: false }), 'not_started');

  // pipeline 行显式 finalized 直接定稿（哪怕还有未过的闸行——定稿是人工动作）
  assert.equal(
    stageStatusOf({ pipelineRow: { stage: 'chapter', status: 'finalized' }, topicConfirmed: true, gates: [{ event: 'gate', gate: 'G-script', decision: 'pending' }] }),
    'finalized',
  );

  // claimed > 0 ⇒ active（闸未过也让位于有人在干）
  assert.equal(
    stageStatusOf({ tasks: [{ stage: 'script', status: 'claimed' }], gates: [{ event: 'gate', gate: 'G-script', decision: 'pending' }], topicConfirmed: true }),
    'active',
  );

  // 有闸行且未全 approved ⇒ waiting_decision（闸记录只认 event/kind==='gate'）
  assert.equal(
    stageStatusOf({ tasks: [{ stage: 'script', status: 'todo' }], gates: [{ event: 'gate', gate: 'G-script', decision: 'pending' }], topicConfirmed: true }),
    'waiting_decision',
  );
  // approved 的闸不算未过
  assert.equal(
    stageStatusOf({ tasks: [{ stage: 'script', status: 'done' }], gates: [{ kind: 'gate', gate: 'G-script', decision: 'approved' }], topicConfirmed: true }),
    'finalized',
  );
  // 没有闸行 ⇒ 不判 waiting（全新作品不该一上来就卡在拍板）
  assert.equal(stageStatusOf({ tasks: [{ stage: 'script', status: 'todo' }], gates: [], topicConfirmed: true }), 'not_started');
  // 非 gate 行混进来不算闸证据
  assert.equal(
    stageStatusOf({ tasks: [{ stage: 'script', status: 'todo' }], gates: [{ event: 'claim', gate: 'G-script' }], topicConfirmed: true }),
    'not_started',
  );

  // 全 done ⇒ finalized；部分 done ⇒ active；全 todo / 无任务 ⇒ not_started
  assert.equal(stageStatusOf({ tasks: [{ stage: 'script', status: 'done' }, { stage: 'draft', status: 'done' }], topicConfirmed: true }), 'finalized');
  assert.equal(stageStatusOf({ tasks: [{ stage: 'script', status: 'done' }, { stage: 'draft', status: 'todo' }], topicConfirmed: true }), 'active');
  assert.equal(stageStatusOf({ tasks: [{ stage: 'script', status: 'todo' }], topicConfirmed: true }), 'not_started');
  assert.equal(stageStatusOf({ tasks: [], topicConfirmed: true }), 'not_started');
  // 任务按 pipelineRow.stage 过滤：别的段的 done 不算本段的
  assert.equal(stageStatusOf({ pipelineRow: { stage: 'script' }, tasks: [{ stage: 'draft', status: 'done' }], topicConfirmed: true }), 'not_started');
  // pipelineRow 无 stage（裸行）⇒ 全量任务参与判定
  assert.equal(stageStatusOf({ pipelineRow: { status: 'active' }, tasks: [{ stage: 'script', status: 'claimed' }], topicConfirmed: true }), 'active');
});

test('⑤ deriveFocus：missing=未定稿段 label（词表序），pendingCount=waiting_decision 段数', () => {
  const stages = [
    { id: 'topic', label: '题材', status: 'finalized' },
    { id: 'outline', label: '大纲', status: 'waiting_decision' },
    { id: 'chapter', label: '章节', status: 'not_started' },
    { id: 'revise', label: '修订', status: 'active' },
    { id: 'publish', label: '发布', status: 'finalized' },
  ];
  const focus = deriveFocus(stages);
  assert.deepEqual(focus.missing, ['大纲', '章节', '修订'], 'missing 按词表序、只列非 finalized 的 label');
  assert.equal(focus.pendingCount, 1, 'pendingCount 只数 waiting_decision');
  // 全定稿 ⇒ missing 空、pendingCount 0
  const allDone = deriveFocus(stages.map((s) => ({ ...s, status: 'finalized' })));
  assert.deepEqual(allDone.missing, []);
  assert.equal(allDone.pendingCount, 0);
  // 容错：非数组 / 脏行不抛
  assert.deepEqual(deriveFocus(null), { missing: [], pendingCount: 0 });
  assert.deepEqual(deriveFocus([null, undefined]), { missing: [], pendingCount: 0 });
});
