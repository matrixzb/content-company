/**
 * P2 Phase 0 底座冒烟测试（设计稿 docs/P2-design.md §五 验收）。
 *
 * 验证三件事：
 *   1. WB core 内联件可加载、纯函数行为正确（text/workspace/llm）；
 *   2. works.js 定位层 projectDir 两级回落（works 行字段 → worksRoot/<id>）；
 *   3. novel/api 单端点路由挂载，state 动作回 {ok:true,value}，错误回 ok:false。
 *
 * 路由集成只用一个 makeFakeCtx（lib/store.js 模块级 sharedHandle + refCount，
 * 同进程多 apply 会复用 handle，见 tests/helpers/fake-ctx.js 文件头约束）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';
import { stateDirOf, readWorkspace } from '../lib/novel/core/workspace.js';
import { chapterNumberOf, charCount } from '../lib/novel/core/text.js';
import { resolveNovelDir, novelCx } from '../lib/novel/works.js';
import { LLM_DEFAULTS, finishReason, resolveRoute } from '../lib/novel/llm.js';

// ── core 内联件：纯函数 ────────────────────────────────────────────────
test('core/text chapterNumberOf 认「第N章」、合并稿回 null', () => {
  assert.equal(chapterNumberOf('第1章.txt'), 1);
  assert.equal(chapterNumberOf('第 8 章 血炼台上.txt'), 8);
  assert.equal(chapterNumberOf('逐弈登仙.txt'), null);
});

test('core/text charCount 计数', () => {
  assert.ok(charCount('你好世界') > 0);
  assert.equal(charCount(''), 0);
});

test('core/workspace stateDirOf 落 .dsh-novel-studio', () => {
  assert.equal(stateDirOf('/tmp/book'), path.join('/tmp/book', '.dsh-novel-studio'));
});

test('core/workspace readWorkspace 读空目录不抛、回空骨架', async () => {
  const empty = mkTmp('cc-novel-empty-');
  const ws = await readWorkspace(empty);
  assert.equal(ws.chapters.length, 0);
  assert.equal(ws.totals.chapters, 0);
});

// ── works.js 定位层：projectDir 两级回落 ───────────────────────────────
test('works.resolveNovelDir 无 store 时回落 worksRoot/<id>', async () => {
  const worksRoot = mkTmp('cc-novel-wr-');
  const dir = await resolveNovelDir({ cfg: { worksRoot } }, '我的书');
  assert.equal(dir, path.resolve(worksRoot, '我的书'));
});

test('works.resolveNovelDir 缺 work 抛错', async () => {
  await assert.rejects(() => resolveNovelDir({ cfg: { worksRoot: '/tmp' } }, ''), /work is required/);
});

test('works.novelCx 返回 projectDir/stateDir/config', async () => {
  const worksRoot = mkTmp('cc-novel-cx-');
  const cx = await novelCx({ cfg: { worksRoot } }, '书甲');
  assert.equal(cx.projectDir, path.resolve(worksRoot, '书甲'));
  assert.equal(cx.stateDir, stateDirOf(cx.projectDir));
  assert.deepEqual(cx.config, {});
});

// ── llm.js 移植件 ──────────────────────────────────────────────────────
test('llm.LLM_DEFAULTS reasoningEffort 默认 off', () => {
  assert.equal(LLM_DEFAULTS.reasoningEffort, 'off');
});

test('llm.finishReason 截断/空正文翻译成人话', () => {
  assert.equal(finishReason('max-tokens', 'x'), '模型输出被长度上限截断');
  assert.equal(finishReason('stop', '   '), '模型只输出了思考、没有正文');
  assert.equal(finishReason('stop', '有正文'), '');
});

test('llm.resolveRoute 配置优先 / 无路由回 null', () => {
  const ctxNoModel = { get: () => undefined };
  assert.deepEqual(resolveRoute(ctxNoModel, { provider: 'p', model: 'm' }), { provider: 'p', model: 'm' });
  assert.equal(resolveRoute(ctxNoModel, {}), null);
});

// ── 路由挂载 + 全链路（单个 makeFakeCtx）───────────────────────────────
test('novel/api 路由：state 回 {ok,value}、projectDir 两级回落、错误回 ok:false', async (t) => {
  const worksRoot = mkTmp('cc-novel-route-');
  const bookDir = mkTmp('cc-novel-book-');
  fs.writeFileSync(path.join(bookDir, '第1章 初露锋芒.txt'), '第一章的正文内容，足够长一些以便字数统计大于零。');
  fs.writeFileSync(path.join(bookDir, '第2章 再起波澜.txt'), '第二章的正文内容。');

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'route-book', projectDir: bookDir }); // 显式 projectDir → 用它
  h.seedWork({ id: 'fallback-book' }); // 无 projectDir → 回落 worksRoot/<id>

  // ① state + 显式 projectDir：读真书目录
  const res = await h.post('/api/content-company/novel/api', { a: 'state', work: 'route-book' });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.value.work, 'route-book');
  assert.equal(res.body.value.projectDir, bookDir);
  assert.equal(res.body.value.stateDir, stateDirOf(bookDir));
  assert.equal(res.body.value.workspace.totals.chapters, 2);
  assert.equal(res.body.value.workspace.chapters[0].chapter, 1);
  assert.ok(res.body.value.workspace.chapters[0].chars > 0);

  // ② state + 无 projectDir：回落 worksRoot/<id>
  const fb = await h.post('/api/content-company/novel/api', { a: 'state', work: 'fallback-book' });
  assert.equal(fb.status, 200);
  assert.equal(fb.body.value.projectDir, path.resolve(worksRoot, 'fallback-book'));

  // ③ 未知动作 → ok:false（route 外壳转 400）
  const unknown = await h.post('/api/content-company/novel/api', { a: 'no-such-action', work: 'route-book' });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.body.ok, false);

  // ④ 缺 work → ok:false
  const noWork = await h.post('/api/content-company/novel/api', { a: 'state' });
  assert.equal(noWork.status, 400);
  assert.equal(noWork.body.ok, false);
});
