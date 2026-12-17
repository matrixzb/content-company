/**
 * P2 Phase 2 章节看板核心（chapters）内收测试。
 *
 * 覆盖 lib/novel/chapters.js 四个动作（list/get/save/summary）：
 *   1. 动作表形状与 novelApi 分发约定兼容（hasOwnProperty 查表、handler(body,deps) 两参）；
 *   2. chapter.list：章节清单＋汇总往返、空目录不抛、缺 work 拒绝；
 *   3. chapter.get：读正文、无此章抛错、非法章号拒绝；
 *   4. chapter.save：存正文往返（文件真落盘＋重读一致）、★写前备份原稿、非法输入拒绝；
 *   5. chapter.summary：读（不存在回 exists:false）、存往返、覆盖前备份旧稿、
 *      存完 chapter.list 行 summary.exists 翻真（跨动作联动）、非法输入拒绝；
 *   6. projectDir 两级回落：works 行无 projectDir → worksRoot/<id>。
 *
 * 路由集成只用一个 makeFakeCtx（lib/store.js 模块级 sharedHandle 约束，见 tests/helpers/fake-ctx.js）。
 * 本文件不走 HTTP 路由（api.js 的 ACTIONS 归 lead 收口合并，试点期不动它），
 * 直接以 handler(body, deps) 调——deps.store 用真 kvStore（seedWork 落进去的 works 行可被
 * works.novelCx → loadAll 读到），与生产路由注入的 deps 同构。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';
import { chaptersActions } from '../lib/novel/chapters.js';
import { stateDirOf } from '../lib/novel/core/workspace.js';

// ── 夹具：一本有两章正文的书（正文直接落作品根，phase0 测试同款布局）──────
const CH1_TEXT = '第一章的正文，两段之间空一行。\n\n第二段内容，字数足够统计。';
const CH2_TEXT = '第二章的正文内容。';

function seedBook(bookDir) {
  fs.mkdirSync(bookDir, { recursive: true }); // 回落分支下 worksRoot/<id> 子目录可能还不存在
  fs.writeFileSync(path.join(bookDir, '第1章 初露锋芒.txt'), CH1_TEXT);
  fs.writeFileSync(path.join(bookDir, '第2章 再起波澜.txt'), CH2_TEXT);
  return bookDir;
}

const globOne = (dir, re) => {
  const hit = fs.readdirSync(dir).filter((f) => re.test(f));
  assert.equal(hit.length, 1, `expect exactly 1 file matching ${re} in ${dir}, got ${hit.length}`);
  return path.join(dir, hit[0]);
};

test('chapters 动作表：四动作齐、handler(body,deps) 两参、查表方式与 novelApi 一致', () => {
  assert.deepEqual(Object.keys(chaptersActions).sort(), [
    'chapter.get',
    'chapter.list',
    'chapter.save',
    'chapter.summary',
  ]);
  for (const key of Object.keys(chaptersActions)) {
    // novelApi 的分发就是 Object.prototype.hasOwnProperty.call(ACTIONS, a)（lib/novel/api.js:28）
    assert.equal(Object.prototype.hasOwnProperty.call(chaptersActions, key), true);
    assert.equal(typeof chaptersActions[key], 'function');
    assert.equal(chaptersActions[key].length, 2);
  }
});

// ── chapter.list ────────────────────────────────────────────────────────
test('chapter.list：章节清单＋汇总往返，空目录不抛', async (t) => {
  const worksRoot = mkTmp('cc-ch-wr-');
  const bookDir = mkTmp('cc-ch-book-');
  seedBook(bookDir);
  const emptyDir = mkTmp('cc-ch-empty-');

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'list-book', projectDir: bookDir });
  h.seedWork({ id: 'list-empty', projectDir: emptyDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const res = await chaptersActions['chapter.list']({ work: 'list-book' }, deps);
  assert.equal(res.work, 'list-book');
  assert.equal(res.projectDir, bookDir);
  assert.equal(res.totals.chapters, 2);
  assert.equal(res.chapters.length, 2);
  assert.equal(res.chapters[0].chapter, 1);
  assert.equal(res.chapters[0].title, '第一章的正文，两段之间空一行。'); // 标题取正文首行
  assert.ok(res.chapters[0].chars > 0);
  assert.equal(res.chapters[0].segments, 2); // 空行分段
  assert.equal(res.totals.chars, res.chapters.reduce((s, r) => s + r.chars, 0));

  // 空目录：不抛，回空清单
  const empty = await chaptersActions['chapter.list']({ work: 'list-empty' }, deps);
  assert.equal(empty.chapters.length, 0);
  assert.equal(empty.totals.chapters, 0);

  // 缺 work → 拒绝
  await assert.rejects(() => chaptersActions['chapter.list']({}, deps), /work is required/);
});

// ── chapter.get ─────────────────────────────────────────────────────────
test('chapter.get：读正文往返；无此章抛错；非法章号拒绝', async (t) => {
  const worksRoot = mkTmp('cc-chget-wr-');
  const bookDir = mkTmp('cc-chget-book-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'get-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const res = await chaptersActions['chapter.get']({ work: 'get-book', chapter: 1 }, deps);
  assert.equal(res.chapter, 1);
  assert.equal(res.text, CH1_TEXT);
  assert.equal(res.file, '第1章 初露锋芒.txt');
  assert.ok(res.chars > 0);
  assert.equal(res.segments, 2);

  // 章号是字符串数字也认（WB Number(body.chapter) 同款宽容）
  const str = await chaptersActions['chapter.get']({ work: 'get-book', chapter: '2' }, deps);
  assert.equal(str.chapter, 2);
  assert.equal(str.text, CH2_TEXT);

  await assert.rejects(
    () => chaptersActions['chapter.get']({ work: 'get-book', chapter: 999 }, deps),
    /没有第999章的正文/,
  );
  for (const bad of [0, -1, 'abc', undefined, 1.5, '']) {
    await assert.rejects(
      () => chaptersActions['chapter.get']({ work: 'get-book', chapter: bad }, deps),
      /章号不合法/,
    );
  }
  await assert.rejects(() => chaptersActions['chapter.get']({ chapter: 1 }, deps), /work is required/);
});

// ── chapter.save ────────────────────────────────────────────────────────
test('chapter.save：存正文往返＋★写前备份原稿', async (t) => {
  const worksRoot = mkTmp('cc-chsave-wr-');
  const bookDir = mkTmp('cc-chsave-book-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'save-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const newText = '改过的正文。\n\n第二段也改了。';
  const res = await chaptersActions['chapter.save']({ work: 'save-book', chapter: 1, text: newText }, deps);
  assert.equal(res.chapter, 1);
  assert.ok(res.chars > 0);

  // 正文真的落盘了，重读一致（保存往返）
  const again = await chaptersActions['chapter.get']({ work: 'save-book', chapter: 1 }, deps);
  assert.equal(again.text, newText);

  // ★写前备份：<stateDir>/备份/第N章 <stamp>.txt，里面是改之前的旧稿
  const bak = globOne(path.join(stateDirOf(bookDir), '备份'), /^第1章 .*\.txt$/);
  assert.equal(res.backup, bak);
  assert.equal(fs.readFileSync(bak, 'utf8'), CH1_TEXT);

  // 再存一次：备份累积第二份（旧稿＝上一版），不覆盖第一份
  const second = await chaptersActions['chapter.save']({ work: 'save-book', chapter: 1, text: '第三版正文。' }, deps);
  assert.notEqual(second.backup, bak);
  assert.equal(fs.readFileSync(second.backup, 'utf8'), newText);
  assert.equal(fs.readFileSync(bak, 'utf8'), CH1_TEXT);
});

test('chapter.save：非法输入拒绝（非字符串 / 空白 / 无此章 / 非法章号 / 缺 work）', async (t) => {
  const worksRoot = mkTmp('cc-chsval-wr-');
  const bookDir = mkTmp('cc-chsval-book-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'sval-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };
  const args = (extra) => ({ work: 'sval-book', ...extra });

  await assert.rejects(
    () => chaptersActions['chapter.save'](args({ chapter: 1, text: 123 }), deps),
    /正文必须是字符串/,
  );
  await assert.rejects(
    () => chaptersActions['chapter.save'](args({ chapter: 1 }), deps),
    /正文必须是字符串/,
  );
  await assert.rejects(
    () => chaptersActions['chapter.save'](args({ chapter: 1, text: '   \n ' }), deps),
    /正文是空的，拒绝写入/,
  );
  await assert.rejects(
    () => chaptersActions['chapter.save'](args({ chapter: 99, text: 'x' }), deps),
    /没有第99章的正文/,
  );
  await assert.rejects(() => chaptersActions['chapter.save'](args({ chapter: 0, text: 'x' }), deps), /章号不合法/);
  await assert.rejects(() => chaptersActions['chapter.save']({ chapter: 1, text: 'x' }, deps), /work is required/);

  // 拒绝的调用不落盘、不产生备份
  assert.equal(fs.readFileSync(path.join(bookDir, '第1章 初露锋芒.txt'), 'utf8'), CH1_TEXT);
  assert.equal(fs.existsSync(path.join(stateDirOf(bookDir), '备份')), false);
});

// ── chapter.summary ─────────────────────────────────────────────────────
test('chapter.summary：读（不存在）→ 存往返 → 覆盖前备份旧稿', async (t) => {
  const worksRoot = mkTmp('cc-chsum-wr-');
  const bookDir = mkTmp('cc-chsum-book-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'sum-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };
  const sumPath = path.join(bookDir, '剧情', '第1章 剧情总结.md');

  // 读：还没有总结 → exists:false，不抛
  const none = await chaptersActions['chapter.summary']({ work: 'sum-book', chapter: 1 }, deps);
  assert.equal(none.exists, false);
  assert.equal(none.text, '');
  assert.equal(none.path, sumPath);

  // 存：落 剧情/第N章 剧情总结.md（WB summaryPathOf:1977 同款约定）
  const firstText = '---\nchapter: 1\n---\n\n# 第1章 剧情总结\n主角初露锋芒。';
  const saved = await chaptersActions['chapter.summary']({ work: 'sum-book', chapter: 1, text: firstText }, deps);
  assert.equal(saved.chapter, 1);
  assert.equal(saved.path, sumPath);
  assert.ok(saved.chars > 0);
  assert.equal(saved.backup, ''); // 第一次存没有旧稿可备份
  assert.equal(fs.readFileSync(sumPath, 'utf8'), firstText);

  // 读回：exists:true，正文一致
  const readBack = await chaptersActions['chapter.summary']({ work: 'sum-book', chapter: 1 }, deps);
  assert.equal(readBack.exists, true);
  assert.equal(readBack.text, firstText);
  assert.equal(readBack.chars, saved.chars);
  assert.ok(readBack.mtime !== '');

  // 覆盖存：旧稿先进 <stateDir>/备份/
  const newText = '# 第1章 剧情总结\n改过的总结。';
  const second = await chaptersActions['chapter.summary']({ work: 'sum-book', chapter: 1, text: newText }, deps);
  const bak = globOne(path.join(stateDirOf(bookDir), '备份'), /^第1章 剧情总结 .*\.md$/);
  assert.equal(second.backup, bak);
  assert.equal(fs.readFileSync(bak, 'utf8'), firstText);
  assert.equal(fs.readFileSync(sumPath, 'utf8'), newText);
});

test('chapter.summary：存完 chapter.list 行 summary.exists 翻真（跨动作联动）', async (t) => {
  const worksRoot = mkTmp('cc-chlink-wr-');
  const bookDir = mkTmp('cc-chlink-book-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'link-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const before = await chaptersActions['chapter.list']({ work: 'link-book' }, deps);
  assert.equal(before.chapters[0].summary.exists, false);

  await chaptersActions['chapter.summary'](
    { work: 'link-book', chapter: 1, text: '# 第1章 剧情总结\n有了总结。' },
    deps,
  );
  const after = await chaptersActions['chapter.list']({ work: 'link-book' }, deps);
  assert.equal(after.chapters[0].summary.exists, true);
  assert.equal(after.chapters[0].summary.files.length, 1);
});

test('chapter.summary：非法输入拒绝（非字符串 / 空白 / 非法章号 / 缺 work）', async (t) => {
  const worksRoot = mkTmp('cc-chsval2-wr-');
  const bookDir = mkTmp('cc-chsval2-book-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'sval2-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };
  const args = (extra) => ({ work: 'sval2-book', ...extra });

  await assert.rejects(
    () => chaptersActions['chapter.summary'](args({ chapter: 1, text: 42 }), deps),
    /总结必须是字符串/,
  );
  await assert.rejects(
    () => chaptersActions['chapter.summary'](args({ chapter: 1, text: true }), deps),
    /总结必须是字符串/,
  );
  await assert.rejects(
    () => chaptersActions['chapter.summary'](args({ chapter: 1, text: '  \n ' }), deps),
    /总结是空的，拒绝写入/,
  );
  await assert.rejects(() => chaptersActions['chapter.summary'](args({ chapter: -3 }), deps), /章号不合法/);
  await assert.rejects(() => chaptersActions['chapter.summary']({ chapter: 1 }, deps), /work is required/);

  // 拒绝的调用不落盘
  assert.equal(fs.existsSync(path.join(bookDir, '剧情', '第1章 剧情总结.md')), false);
});

// ── projectDir 两级回落 ─────────────────────────────────────────────────
test('projectDir 两级回落：works 行无 projectDir → worksRoot/<id>', async (t) => {
  const worksRoot = mkTmp('cc-chfb-wr-');
  const bookDir = path.resolve(worksRoot, 'ch-fallback');
  seedBook(bookDir); // 书直接落在 worksRoot/<id> 下

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'ch-fallback' }); // 不带 projectDir
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const list = await chaptersActions['chapter.list']({ work: 'ch-fallback' }, deps);
  assert.equal(list.projectDir, bookDir);
  assert.equal(list.totals.chapters, 2);

  const got = await chaptersActions['chapter.get']({ work: 'ch-fallback', chapter: 2 }, deps);
  assert.equal(got.text, CH2_TEXT);
});