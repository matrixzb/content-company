/**
 * switches-evidence.test.js —— lib/workbench.js 纯函数契约（TECHNICAL §1.2 / D5）。
 *
 * 钉住三件事：
 * ① defaultWorkSettings / mergeWorkSettings 的 schema 与「只补不改」合并；
 * ② normalizeSwitches 对旧形状（novelFade / 直写布尔）的兼容归一，绝不抛；
 * ③ fadeEvidence / conductorEvidence 在目录不存在时回「尚未触发」而不是抛错
 *    （AC-10/AC-11 反死开关判据：开关只声明意图，证据由落盘事实回答）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  defaultWorkSettings,
  normalizeSwitches,
  mergeWorkSettings,
  fadeEvidence,
  conductorEvidence,
} from '../lib/workbench.js';

test('defaultWorkSettings：缺省 schema 全字段（switches 双开关关、topicConfirmed 关）', () => {
  const s = defaultWorkSettings('demo');
  assert.equal(s.work, 'demo');
  assert.deepEqual(s.switches, { fade: { on: false }, conductor: { on: false } });
  assert.equal(s.topicConfirmed, false);
  assert.equal(s.topicId, '');
  assert.equal(s.createdAt, '');
  assert.equal(s.updatedAt, '');
});

test('normalizeSwitches：新形状直通；旧键 novelFade 当 fade 读；直写布尔归一；垃圾输入不抛', () => {
  assert.deepEqual(normalizeSwitches({ fade: { on: true }, conductor: { on: false } }),
    { fade: { on: true }, conductor: { on: false } });
  // 旧形状（r2 中途落过盘）：novelFade 布尔
  assert.deepEqual(normalizeSwitches({ novelFade: true, conductor: false }),
    { fade: { on: true }, conductor: { on: false } });
  // fade 键存在时优先于 novelFade
  assert.deepEqual(normalizeSwitches({ fade: { on: false }, novelFade: true }),
    { fade: { on: false }, conductor: { on: false } });
  // 直写布尔
  assert.deepEqual(normalizeSwitches({ fade: true, conductor: true }),
    { fade: { on: true }, conductor: { on: true } });
  // 垃圾输入一律回全关，绝不抛
  for (const junk of [undefined, null, 42, 'x', [], { fade: null }]) {
    assert.deepEqual(normalizeSwitches(junk), { fade: { on: false }, conductor: { on: false } });
  }
});

test('mergeWorkSettings：只补字段不改已有值；switches 一律归一；work 以入参为准', () => {
  const stored = { topicConfirmed: true, topicId: 'demo-topic-1', switches: { novelFade: true }, work: '别的' };
  const merged = mergeWorkSettings(stored, 'demo');
  assert.equal(merged.work, 'demo'); // work 以入参为准，不被存行带跑
  assert.equal(merged.topicConfirmed, true); // 已有值不动
  assert.equal(merged.topicId, 'demo-topic-1');
  assert.deepEqual(merged.switches, { fade: { on: true }, conductor: { on: false } }); // 旧键归一
  assert.equal(merged.createdAt, ''); // 缺字段补齐
  // 无存行 ⇒ 全缺省
  assert.deepEqual(mergeWorkSettings(null, 'demo'), defaultWorkSettings('demo'));
});

test('fadeEvidence：目录不存在 ⇒ {lastEventCardAt:null}（尚未触发），不抛', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cc-fade-'));
  const ev = await fadeEvidence(root);
  assert.deepEqual(ev, { lastEventCardAt: null });
  // 空目录存在也一样
  await mkdir(join(root, '.dsh-novel-fade', 'demo', 'book1'), { recursive: true });
  assert.deepEqual(await fadeEvidence(root), { lastEventCardAt: null });
});

test('fadeEvidence：有事件卡文件 ⇒ 回 ISO 时间；bookDir 过滤只认该书', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cc-fade2-'));
  const card = join(root, '.dsh-novel-fade', 'demo', 'book1', 'card-001.md');
  await mkdir(join(root, '.dsh-novel-fade', 'demo', 'book1'), { recursive: true });
  await writeFile(card, '# 事件卡\n', 'utf8');
  const ev = await fadeEvidence(root);
  assert.ok(typeof ev.lastEventCardAt === 'string' && ev.lastEventCardAt.includes('T'),
    `期望 ISO 时间，实得 ${ev.lastEventCardAt}`);
  assert.ok(!Number.isNaN(Date.parse(ev.lastEventCardAt)));
  // 指定 bookDir 命中
  const scoped = await fadeEvidence(root, 'book1');
  assert.ok(scoped.lastEventCardAt);
  // 指定别的书 ⇒ 无证据
  assert.deepEqual(await fadeEvidence(root, 'bookX'), { lastEventCardAt: null });
});

test('conductorEvidence：runs 目录不存在 ⇒ {runCount:0}，不抛', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cc-cond-'));
  assert.deepEqual(await conductorEvidence(root), { runCount: 0 });
});

test('conductorEvidence：数 runs/* 运行目录；bookDir 作用域优先、空则回落全局', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cc-cond2-'));
  const runs = join(root, '.dsh-novel-conductor', 'runs');
  await mkdir(join(runs, 'run-20261215-001'), { recursive: true });
  await mkdir(join(runs, 'run-20261215-002'), { recursive: true });
  await mkdir(join(runs, 'book1'), { recursive: true });
  await mkdir(join(runs, 'book1', 'run-a'), { recursive: true });
  assert.deepEqual(await conductorEvidence(root), { runCount: 3 }); // 全局：两个 run + book1
  assert.deepEqual(await conductorEvidence(root, 'book1'), { runCount: 1 }); // 作用域命中
  assert.deepEqual(await conductorEvidence(root, 'nosuch'), { runCount: 3 }); // 作用域空 ⇒ 回落全局
});