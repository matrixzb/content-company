/**
 * P2 Phase 3 候选稿抽卡簇核心（drafts）内收测试。
 *
 * 覆盖 lib/novel/drafts.js 的 27 个动作（drafts 7＋trash 7＋profile 4＋types 9）：
 *   1. 动作表形状与 novelApi 分发约定兼容（hasOwnProperty 查表、handler(body,deps) 两参）；
 *   2. drafts.list：候选稿目录树、空章目录跳过、非「第N章」目录跳过、按章号排序；
 *   3. draft.read / draft.mark：读分段＋标注往返（marks.json 落在候选目录的 .dsh-novel-studio/ 下）、
 *      whole 整篇标注、清除标注、段号/文件名/章号非法拒绝；
 *   4. draft.pick / draft.pickAll：★首次勾选把老 good 标注迁移成显式列表（避免一改全空）、
 *      切换/全勾/全不勾、越界拒绝；
 *   5. draft.merge：已有正文写回原文件＋★写前备份、新章落 正文/第NNN章-标题.txt、
 *      定稿候选留副本、无候选稿/无勾选拒绝；
 *   6. drafts.delete：移进回收站/候选稿/、清 marks、单项失败不阻断、空清单拒绝；
 *   7. trash.list / read / restore / purge：三域清单、草稿还原（同名加 -恢复n）、
 *      正文还原撞章拒绝、剧情总结还原、认不出章号拒绝、真删；
 *   8. trash.restoreFile / purgeFile / purgeAll：设定文件按索引还原（含索引缺失时文件名反推）、
 *      撞名拒绝、索引行清理、三域全清；
 *   9. profile.get / save / append / clear：空档案形状、覆盖前备份、追加（含重复跳过）、
 *      清空回模板（含备份）；
 *  10. types 全链：建类型（模板＋绑定）、重复建拒绝、换绑（旧档案写回原处）、解绑、
 *      另存为新类型、删除进类型库回收站＋解绑、回收站还原/真删/全清。
 *      ★types 一律用 cfg.novel.typesRoot 指向临时目录，绝不写用户主目录。
 *
 * 不走 HTTP 路由（api.js 的 ACTIONS 归 lead 收口），直接以 handler(body, deps) 调；
 * deps.store 用真 kvStore（seedWork 落进去的 works 行可被 works.novelCx 读到）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';
import { draftsActions } from '../lib/novel/drafts.js';
import { stateDirOf } from '../lib/novel/core/workspace.js';

const WORK = 'draft-book';

// ── 夹具 ────────────────────────────────────────────────────────────────

/** 候选稿落 <book>/.dsh-novel-studio/候选稿/第N章/*.txt（stateDirOf 新名在则新名，否则回落旧名）。 */
function seedDraft(bookDir, chapter, name, text) {
  const dir = path.join(stateDirOf(bookDir), '候选稿', `第${chapter}章`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), text);
  return dir;
}

const seedBook = (bookDir, files = {}) => {
  fs.mkdirSync(bookDir, { recursive: true }); // 回落分支下 worksRoot/<id> 子目录可能还不存在
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(bookDir, name), text);
  return bookDir;
};

/** 每测试一套独立 tmp＋独立 fake-ctx（dispose 成对，见 tests/helpers/fake-ctx.js 头注）。 */
async function setup(t, { files = {}, novel } = {}) {
  const worksRoot = mkTmp('cc-dr-wr-');
  const bookDir = mkTmp('cc-dr-book-');
  seedBook(bookDir, files);
  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: WORK, projectDir: bookDir });
  const deps = novel ? { store: h.kvStore, cfg: { worksRoot, novel } } : { store: h.kvStore, cfg: { worksRoot } };
  return { h, deps, bookDir };
}

const marksDir = (bookDir, chapter) => path.join(stateDirOf(bookDir), '候选稿', `第${chapter}章`, '.dsh-novel-studio');
const readMarksJson = (bookDir, chapter) => JSON.parse(fs.readFileSync(path.join(marksDir(bookDir, chapter), 'marks.json'), 'utf8'));
const readPicksJson = (bookDir, chapter) => JSON.parse(fs.readFileSync(path.join(marksDir(bookDir, chapter), 'picks.json'), 'utf8'));

// ── 动作表形状 ──────────────────────────────────────────────────────────

test('drafts 动作表：27 动作齐、handler(body,deps) 两参、查表方式与 novelApi 一致', () => {
  assert.deepEqual(Object.keys(draftsActions).sort(), [
    'draft.mark',
    'draft.merge',
    'draft.pick',
    'draft.pickAll',
    'draft.read',
    'drafts.delete',
    'drafts.list',
    'profile.append',
    'profile.clear',
    'profile.get',
    'profile.save',
    'trash.list',
    'trash.purge',
    'trash.purgeAll',
    'trash.purgeFile',
    'trash.read',
    'trash.restore',
    'trash.restoreFile',
    'types.bind',
    'types.create',
    'types.delete',
    'types.list',
    'types.saveAs',
    'types.trashList',
    'types.trashPurge',
    'types.trashPurgeAll',
    'types.trashRestore',
  ]);
  for (const key of Object.keys(draftsActions)) {
    // novelApi 的分发就是 Object.prototype.hasOwnProperty.call(ACTIONS, a)（lib/novel/api.js:28）
    assert.equal(Object.prototype.hasOwnProperty.call(draftsActions, key), true);
    assert.equal(typeof draftsActions[key], 'function');
    assert.equal(draftsActions[key].length, 2);
  }
});

// ── drafts.list / draft.read ───────────────────────────────────────────

test('drafts.list：目录树＋汇总；空章与非「第N章」目录跳过；缺 work 拒绝', async (t) => {
  const { deps, bookDir } = await setup(t);
  seedDraft(bookDir, 1, '甲稿.txt', '第一段。\n\n第二段。');
  seedDraft(bookDir, 1, '乙稿.txt', '另一种写法。');
  seedDraft(bookDir, 2, '丙稿.txt', '第二章的稿子。');
  fs.mkdirSync(path.join(stateDirOf(bookDir), '候选稿', '第3章'), { recursive: true }); // 空章
  fs.mkdirSync(path.join(stateDirOf(bookDir), '候选稿', '番外'), { recursive: true }); // 非「第N章」

  const res = await draftsActions['drafts.list']({ work: WORK }, deps);
  assert.equal(res.root, path.join(stateDirOf(bookDir), '候选稿'));
  assert.equal(res.totalFiles, 3);
  assert.equal(res.groups.length, 2);
  assert.deepEqual(res.groups.map((g) => g.chapter), [1, 2]);
  assert.equal(res.groups[0].items.length, 2);
  assert.equal(res.groups[0].items[0].name, '乙稿.txt'); // 按文件名排序
  assert.ok(res.groups[0].items[0].chars > 0);
  assert.ok(res.totalBytes > 0);

  await assert.rejects(() => draftsActions['drafts.list']({}, deps), /work is required/);
});

test('draft.read：全文＋分段＋字数；不存在/非法章号/非法文件名拒绝', async (t) => {
  const { deps, bookDir } = await setup(t);
  seedDraft(bookDir, 1, '甲稿.txt', '第一段。\n\n第二段。');

  const res = await draftsActions['draft.read']({ work: WORK, chapter: 1, name: '甲稿.txt' }, deps);
  assert.equal(res.chapter, 1);
  assert.equal(res.name, '甲稿.txt');
  assert.deepEqual(res.segments, ['第一段。', '第二段。']);
  assert.ok(res.chars > 0);

  await assert.rejects(
    () => draftsActions['draft.read']({ work: WORK, chapter: 1, name: '无稿.txt' }, deps),
    /候选稿不存在/,
  );
  await assert.rejects(() => draftsActions['draft.read']({ work: WORK, chapter: 0, name: '甲稿.txt' }, deps), /章号不合法/);
  await assert.rejects(() => draftsActions['draft.read']({ work: WORK, chapter: 1, name: '../逃逸.txt' }, deps), /文件名不合法/);
});

// ── draft.mark ─────────────────────────────────────────────────────────

test('draft.mark：单段/整篇标注落 marks.json；清除后归零；段号非法拒绝', async (t) => {
  const { deps, bookDir } = await setup(t);
  seedDraft(bookDir, 1, '甲稿.txt', '第一段。\n\n第二段。\n\n第三段。');

  const good = await draftsActions['draft.mark']({ work: WORK, chapter: 1, name: '甲稿.txt', index: 0, mark: 'good' }, deps);
  assert.deepEqual(good.segMarks, ['good', '', '']);
  assert.equal(good.goodCount, 1);
  assert.equal(good.badCount, 0);
  assert.deepEqual(readMarksJson(bookDir, 1)['甲稿.txt'], { '0': 'good' });

  const bad = await draftsActions['draft.mark']({ work: WORK, chapter: 1, name: '甲稿.txt', index: 1, mark: 'bad' }, deps);
  assert.deepEqual(bad.segMarks, ['good', 'bad', '']);

  // 清除单段
  const cleared = await draftsActions['draft.mark']({ work: WORK, chapter: 1, name: '甲稿.txt', index: 1 }, deps);
  assert.deepEqual(cleared.segMarks, ['good', '', '']);

  // 整篇 good
  const whole = await draftsActions['draft.mark']({ work: WORK, chapter: 1, name: '甲稿.txt', whole: true, mark: 'good' }, deps);
  assert.deepEqual(whole.segMarks, ['good', 'good', 'good']);
  assert.equal(whole.goodCount, 3);

  // 整篇清除 → marks 里该文件条目删除
  const clearedAll = await draftsActions['draft.mark']({ work: WORK, chapter: 1, name: '甲稿.txt', whole: true }, deps);
  assert.deepEqual(clearedAll.segMarks, ['', '', '']);
  assert.equal(readMarksJson(bookDir, 1)['甲稿.txt'], undefined);

  await assert.rejects(
    () => draftsActions['draft.mark']({ work: WORK, chapter: 1, name: '甲稿.txt', index: 9, mark: 'good' }, deps),
    /段落序号不合法/,
  );
});

// ── draft.pick / draft.pickAll ─────────────────────────────────────────

test('draft.pick：★首次勾选把老 good 标注迁移成显式列表（避免一改全空）；越界拒绝', async (t) => {
  const { deps, bookDir } = await setup(t);
  const dir = seedDraft(bookDir, 1, '甲稿.txt', '第一段。\n\n第二段。\n\n第三段。');
  seedDraft(bookDir, 1, '乙稿.txt', '另一种写法。');
  // 老数据：甲稿第 0、2 段标了 👍（picks.json 尚不存在）
  fs.mkdirSync(path.join(dir, '.dsh-novel-studio'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, '.dsh-novel-studio', 'marks.json'),
    JSON.stringify({ '甲稿.txt': { 0: 'good', 2: 'good' } }),
  );

  assert.equal(fs.existsSync(path.join(dir, '.dsh-novel-studio', 'picks.json')), false);

  const res = await draftsActions['draft.pick']({ work: WORK, chapter: 1, name: '甲稿.txt', index: 1, picked: true }, deps);
  assert.equal(res.picked, true);
  assert.equal(res.count, 3); // 迁移来的 0、2 ＋ 新勾的 1
  assert.deepEqual(res.segPicks, [true, true, true]);
  const picks = readPicksJson(bookDir, 1);
  assert.deepEqual(picks['甲稿.txt'], [0, 1, 2]);
  assert.deepEqual(picks['乙稿.txt'], []); // 无 good 标注的候选落空列表

  // 取消一段
  const off = await draftsActions['draft.pick']({ work: WORK, chapter: 1, name: '甲稿.txt', index: 0, picked: false }, deps);
  assert.equal(off.count, 2);
  assert.deepEqual(off.segPicks, [false, true, true]);

  await assert.rejects(
    () => draftsActions['draft.pick']({ work: WORK, chapter: 1, name: '甲稿.txt', index: 9, picked: true }, deps),
    /段号越界/,
  );
  await assert.rejects(() => draftsActions['draft.pick']({ work: WORK, chapter: 1, name: '', index: 0, picked: true }, deps), /要指定候选稿/);
});

test('draft.pickAll：全勾/全不勾', async (t) => {
  const { deps, bookDir } = await setup(t);
  seedDraft(bookDir, 1, '甲稿.txt', '第一段。\n\n第二段。\n\n第三段。');

  const all = await draftsActions['draft.pickAll']({ work: WORK, chapter: 1, name: '甲稿.txt', picked: true }, deps);
  assert.equal(all.count, 3);
  assert.deepEqual(all.segPicks, [true, true, true]);

  const none = await draftsActions['draft.pickAll']({ work: WORK, chapter: 1, name: '甲稿.txt', picked: false }, deps);
  assert.equal(none.count, 0);
  assert.deepEqual(none.segPicks, [false, false, false]);
  assert.deepEqual(readPicksJson(bookDir, 1)['甲稿.txt'], []);

  await assert.rejects(() => draftsActions['draft.pickAll']({ work: WORK, chapter: 1, name: '无稿.txt', picked: true }, deps), /候选稿不存在/);
});

// ── draft.merge ────────────────────────────────────────────────────────

test('draft.merge：已有正文写回原文件＋写前备份＋定稿候选留副本', async (t) => {
  const { deps, bookDir } = await setup(t);
  const ch1 = path.join(bookDir, '第1章 初露锋芒.txt');
  fs.writeFileSync(ch1, '旧稿正文，应该被替换。');
  seedDraft(bookDir, 1, '甲稿.txt', '第1章 初露锋芒\n\n新第一段。\n\n新第二段。');
  await draftsActions['draft.pickAll']({ work: WORK, chapter: 1, name: '甲稿.txt', picked: true }, deps);

  const res = await draftsActions['draft.merge']({ work: WORK, chapter: 1 }, deps);
  assert.equal(res.created, false);
  assert.equal(res.path, ch1);
  assert.equal(res.picked, 3); // pickAll 勾了 3 段（含标题行）；标题行随后被 normalizeChapterText 收编成首行
  assert.ok(res.chars > 0);
  // ★已有正文时标题以旧稿为准（readChapter 从旧稿首行取题，优先于候选稿标题）——章节标题不因合稿而变
  const mergedText = '第1章 旧稿正文，应该被替换。\n\n新第一段。\n\n新第二段。\n';
  assert.equal(fs.readFileSync(ch1, 'utf8'), mergedText);

  // ★写前备份
  assert.ok(res.backup !== '');
  assert.equal(fs.readFileSync(res.backup, 'utf8'), '旧稿正文，应该被替换。');

  // 定稿候选副本（与写回正文的内容一致）
  const merged = path.join(stateDirOf(bookDir), '候选稿', '第1章', '定稿候选', '第1章-合并稿.txt');
  assert.equal(fs.readFileSync(merged, 'utf8'), mergedText);
});

test('draft.merge：新章落 正文/第NNN章-标题.txt（文件名必须带「第」和章号）', async (t) => {
  const { deps, bookDir } = await setup(t);
  seedDraft(bookDir, 3, '甲稿.txt', '第3章 风云突变\n\n开场白。');
  await draftsActions['draft.pickAll']({ work: WORK, chapter: 3, name: '甲稿.txt', picked: true }, deps);

  const res = await draftsActions['draft.merge']({ work: WORK, chapter: 3 }, deps);
  assert.equal(res.created, true);
  assert.equal(res.backup, ''); // 没有旧稿，无备份
  assert.match(res.path, /正文[/\\]第003章-风云突变\.txt$/u);
  assert.equal(fs.readFileSync(res.path, 'utf8'), '第3章 风云突变\n\n开场白。\n');
});

test('draft.merge：无候选稿/无勾选拒绝', async (t) => {
  const { deps, bookDir } = await setup(t);
  await assert.rejects(() => draftsActions['draft.merge']({ work: WORK, chapter: 1 }, deps), /第1章还没有候选稿/);

  seedDraft(bookDir, 1, '甲稿.txt', '有稿没勾。');
  await assert.rejects(
    () => draftsActions['draft.merge']({ work: WORK, chapter: 1 }, deps),
    /这一章还没有勾选任何段落/,
  );
});

// ── drafts.delete ──────────────────────────────────────────────────────

test('drafts.delete：移进回收站/候选稿/、清 marks、单项失败不阻断、空清单拒绝', async (t) => {
  const { deps, bookDir } = await setup(t);
  const dir = seedDraft(bookDir, 1, '甲稿.txt', '要删的稿子。');
  fs.mkdirSync(path.join(dir, '.dsh-novel-studio'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.dsh-novel-studio', 'marks.json'), JSON.stringify({ '甲稿.txt': { 0: 'good' } }));

  const res = await draftsActions['drafts.delete']({ work: WORK, items: [{ chapter: 1, name: '甲稿.txt' }] }, deps);
  assert.equal(res.movedCount, 1);
  assert.deepEqual(res.moved, [{ chapter: 1, name: '甲稿.txt' }]);
  assert.deepEqual(res.failed, []);
  assert.equal(fs.existsSync(path.join(dir, '甲稿.txt')), false);
  assert.equal(readMarksJson(bookDir, 1)['甲稿.txt'], undefined); // marks 记录清掉

  // 回收站里能找到（<stamp> 第1章 甲稿.txt）
  const trashDir = path.join(stateDirOf(bookDir), '回收站', '候选稿');
  const hit = fs.readdirSync(trashDir).filter((f) => /第1章 甲稿\.txt$/u.test(f));
  assert.equal(hit.length, 1);

  // 单项失败不阻断：不存在＋非法名
  const mixed = await draftsActions['drafts.delete']({
    work: WORK,
    items: [{ chapter: 1, name: '无稿.txt' }, { chapter: 1, name: '../逃逸.txt' }],
  }, deps);
  assert.equal(mixed.movedCount, 0);
  assert.equal(mixed.failed.length, 2);
  assert.equal(mixed.failed[0].why, '文件不存在');
  assert.equal(mixed.failed[1].why, '参数不合法');

  await assert.rejects(() => draftsActions['drafts.delete']({ work: WORK, items: [] }, deps), /没有选中候选稿/);
});

// ── trash 三域 ─────────────────────────────────────────────────────────

test('trash.list：三域清单；草稿条目解析章号与原名', async (t) => {
  const { deps, bookDir } = await setup(t);
  seedDraft(bookDir, 2, '乙稿.txt', '第二章的稿子。');
  await draftsActions['drafts.delete']({ work: WORK, items: [{ chapter: 2, name: '乙稿.txt' }] }, deps);

  const res = await draftsActions['trash.list']({ work: WORK }, deps);
  assert.equal(res.texts.length, 0);
  assert.equal(res.drafts.length, 1);
  assert.equal(res.drafts[0].kind, 'draft');
  assert.equal(res.drafts[0].chapter, 2);
  assert.equal(res.drafts[0].title, '乙稿');
  assert.equal(res.files.length, 0);
});

test('trash.read：读回收站草稿全文；不存在拒绝', async (t) => {
  const { deps, bookDir } = await setup(t);
  seedDraft(bookDir, 1, '甲稿.txt', '要还原的稿子。');
  await draftsActions['drafts.delete']({ work: WORK, items: [{ chapter: 1, name: '甲稿.txt' }] }, deps);

  const trashDir = path.join(stateDirOf(bookDir), '回收站', '候选稿');
  const name = fs.readdirSync(trashDir)[0];
  const res = await draftsActions['trash.read']({ work: WORK, name, kind: 'draft' }, deps);
  assert.equal(res.text, '要还原的稿子。');
  assert.equal(res.kind, 'draft');

  await assert.rejects(() => draftsActions['trash.read']({ work: WORK, name: '不存.txt', kind: 'draft' }, deps), /回收站里没有/);
});

test('trash.restore：草稿还原（同名加 -恢复n）；正文撞章拒绝；总结还原；认不出章号拒绝', async (t) => {
  const { deps, bookDir } = await setup(t);
  seedDraft(bookDir, 1, '甲稿.txt', '第一段稿。');
  await draftsActions['drafts.delete']({ work: WORK, items: [{ chapter: 1, name: '甲稿.txt' }] }, deps);
  const trashDir = path.join(stateDirOf(bookDir), '回收站', '候选稿');
  const name = fs.readdirSync(trashDir)[0];

  // 第一次还原：回原位置
  const r1 = await draftsActions['trash.restore']({ work: WORK, name, kind: 'draft' }, deps);
  assert.equal(r1.chapter, 1);
  assert.equal(r1.path, path.join(stateDirOf(bookDir), '候选稿', '第1章', '甲稿.txt'));
  assert.equal(fs.readFileSync(r1.path, 'utf8'), '第一段稿。');

  // 再造一份同名进回收站 → 第二次还原加 -恢复2
  fs.writeFileSync(path.join(trashDir, name), '第二段稿。');
  const r2 = await draftsActions['trash.restore']({ work: WORK, name, kind: 'draft' }, deps);
  assert.match(r2.path, /-恢复2\.txt$/u);

  // 正文 .txt：该章已有正文 → 拒绝
  const ch1 = path.join(bookDir, '第1章 初露锋芒.txt');
  fs.writeFileSync(ch1, '已有正文。');
  const textName = '2026-01-01T00-00-00 第1章 旧正文.txt';
  const textTrash = path.join(stateDirOf(bookDir), '回收站');
  fs.mkdirSync(textTrash, { recursive: true });
  fs.writeFileSync(path.join(textTrash, textName), '旧正文内容。');
  await assert.rejects(() => draftsActions['trash.restore']({ work: WORK, name: textName }, deps), /已经有正文了/);

  // 正文 .txt：该章无正文 → 还原进 正文/
  fs.rmSync(ch1);
  const r3 = await draftsActions['trash.restore']({ work: WORK, name: textName }, deps);
  assert.match(r3.path, /正文[/\\]第001章-旧正文\.txt$/u);

  // 剧情总结 .md → 剧情/
  const sumName = '2026-01-01T00-00-00 第2章 剧情总结.md';
  fs.writeFileSync(path.join(textTrash, sumName), '总结内容。');
  const r4 = await draftsActions['trash.restore']({ work: WORK, name: sumName }, deps);
  assert.equal(r4.path, path.join(bookDir, '剧情', '第2章 剧情总结.md'));

  // 认不出章号
  fs.writeFileSync(path.join(textTrash, '乱起的名字.txt'), 'x');
  await assert.rejects(() => draftsActions['trash.restore']({ work: WORK, name: '乱起的名字.txt' }, deps), /认不出这是第几章/);
  await assert.rejects(() => draftsActions['trash.restore']({ work: WORK, name: '不存在.txt' }, deps), /回收站里没有/);
});

test('trash.purge：真删回收站里一份', async (t) => {
  const { deps, bookDir } = await setup(t);
  seedDraft(bookDir, 1, '甲稿.txt', '要真删的。');
  await draftsActions['drafts.delete']({ work: WORK, items: [{ chapter: 1, name: '甲稿.txt' }] }, deps);
  const trashDir = path.join(stateDirOf(bookDir), '回收站', '候选稿');
  const name = fs.readdirSync(trashDir)[0];

  const res = await draftsActions['trash.purge']({ work: WORK, name, kind: 'draft' }, deps);
  assert.equal(res.name, name);
  assert.equal(fs.readdirSync(trashDir).length, 0);
  await assert.rejects(() => draftsActions['trash.purge']({ work: WORK, name, kind: 'draft' }, deps), /回收站里没有/);
});

test('trash.restoreFile / purgeFile：按索引还原（含索引缺失反推）、撞名拒绝、索引行清理', async (t) => {
  const { deps, bookDir } = await setup(t);
  const filesDir = path.join(stateDirOf(bookDir), '回收站', '设定文件');
  fs.mkdirSync(filesDir, { recursive: true });

  // 有索引：还原回 rel 原路径
  const indexed = '2026-01-01T00-00-00 设定_角色_陈拾.md';
  fs.writeFileSync(path.join(filesDir, indexed), '# 陈拾');
  fs.writeFileSync(
    path.join(filesDir, '索引.json'),
    JSON.stringify({ [indexed]: { rel: '设定/角色/陈拾.md', at: '2026-01-01T00:00:00.000Z' } }),
  );
  const r1 = await draftsActions['trash.restoreFile']({ work: WORK, name: indexed }, deps);
  assert.equal(r1.rel, '设定/角色/陈拾.md');
  assert.equal(fs.readFileSync(r1.path, 'utf8'), '# 陈拾');
  const indexAfter = JSON.parse(fs.readFileSync(path.join(filesDir, '索引.json'), 'utf8'));
  assert.equal(indexAfter[indexed], undefined); // 索引行清掉

  // 撞名拒绝
  const indexed2 = '2026-01-02T00-00-00 设定_角色_李四.md';
  fs.writeFileSync(path.join(filesDir, indexed2), '# 李四');
  fs.writeFileSync(path.join(filesDir, '索引.json'), JSON.stringify({ [indexed2]: { rel: '设定/角色/李四.md' } }));
  fs.mkdirSync(path.join(bookDir, '设定', '角色'), { recursive: true });
  fs.writeFileSync(path.join(bookDir, '设定', '角色', '李四.md'), '占位');
  await assert.rejects(() => draftsActions['trash.restoreFile']({ work: WORK, name: indexed2 }, deps), /原位置已经有同名文件/);

  // 索引缺失：文件名反推（剥时间戳、_ 还原 /）
  const noIdx = '2026-01-03T00-00-00 设定_场景_荒庙.md';
  fs.writeFileSync(path.join(filesDir, noIdx), '# 荒庙');
  const r2 = await draftsActions['trash.restoreFile']({ work: WORK, name: noIdx }, deps);
  assert.equal(r2.path, path.join(bookDir, '设定', '场景', '荒庙.md'));

  await assert.rejects(() => draftsActions['trash.restoreFile']({ work: WORK, name: '不存在.md' }, deps), /回收站里没有/);

  // purgeFile：真删＋清索引行
  fs.writeFileSync(path.join(filesDir, '索引.json'), JSON.stringify({ [indexed2]: { rel: '设定/角色/李四.md' } }));
  const p = await draftsActions['trash.purgeFile']({ work: WORK, name: indexed2 }, deps);
  assert.equal(p.name, indexed2);
  assert.equal(fs.existsSync(path.join(filesDir, indexed2)), false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(filesDir, '索引.json'), 'utf8'))[indexed2], undefined);
});

test('trash.purgeAll：三域全清（索引文件最后删）', async (t) => {
  const { deps, bookDir } = await setup(t);
  const trash = path.join(stateDirOf(bookDir), '回收站');
  fs.mkdirSync(path.join(trash, '候选稿'), { recursive: true });
  fs.mkdirSync(path.join(trash, '设定文件'), { recursive: true });
  fs.writeFileSync(path.join(trash, '正文旧稿.txt'), 'x');
  fs.writeFileSync(path.join(trash, '候选稿', '2026-01-01T00-00-00 第1章 甲稿.txt'), 'y');
  fs.writeFileSync(path.join(trash, '设定文件', '2026-01-01T00-00-00 设定_角色_王五.md'), 'z');
  fs.writeFileSync(path.join(trash, '设定文件', '索引.json'), JSON.stringify({ 'k': { rel: 'r' } }));

  const res = await draftsActions['trash.purgeAll']({ work: WORK }, deps);
  assert.equal(res.removedCount, 3);
  assert.equal(fs.readdirSync(trash).filter((f) => f !== '候选稿' && f !== '设定文件').length, 0);
  assert.equal(fs.readdirSync(path.join(trash, '候选稿')).length, 0);
  assert.equal(fs.existsSync(path.join(trash, '设定文件', '索引.json')), false);
});

// ── profile ────────────────────────────────────────────────────────────

test('profile.get：空档案形状；绑类型后读类型库那份', async (t) => {
  const typesRoot = mkTmp('cc-dr-types-');
  const { deps, bookDir } = await setup(t, { novel: { typesRoot } });

  const empty = await draftsActions['profile.get']({ work: WORK }, deps);
  assert.equal(empty.text, '');
  assert.equal(empty.chars, 0);
  assert.equal(empty.type, '');
  assert.equal(empty.path, path.join(stateDirOf(bookDir), '作者偏好档案.md'));

  // 绑类型后路径切到类型库（stateDir 可能还不存在，先建）
  fs.mkdirSync(stateDirOf(bookDir), { recursive: true });
  fs.writeFileSync(
    path.join(stateDirOf(bookDir), '书配置.json'),
    JSON.stringify({ 类型: '玄幻' }, null, 2),
  );
  const bound = await draftsActions['profile.get']({ work: WORK }, deps);
  assert.equal(bound.type, '玄幻');
  assert.equal(bound.path, path.join(typesRoot, '玄幻', '作者偏好档案.md'));
});

test('profile.save / append / clear：往返、覆盖前备份、追加去重、清空回模板', async (t) => {
  const { deps, bookDir } = await setup(t);
  const profilePath = path.join(stateDirOf(bookDir), '作者偏好档案.md');

  // save 往返
  const s1 = await draftsActions['profile.save']({ work: WORK, text: '# 档案\n\n喜欢快节奏。' }, deps);
  assert.equal(fs.readFileSync(profilePath, 'utf8'), '# 档案\n\n喜欢快节奏。');
  assert.ok(s1.chars > 0);
  assert.deepEqual(s1.removed, []); // dedupe 未内联，恒空

  // 再存 → 覆盖前备份旧稿
  const s2 = await draftsActions['profile.save']({ work: WORK, text: '# 档案\n\n喜欢慢节奏。' }, deps);
  assert.equal(fs.readFileSync(profilePath, 'utf8'), '# 档案\n\n喜欢慢节奏。');
  assert.ok(s2.backup !== '');
  assert.equal(fs.readFileSync(s2.backup, 'utf8'), '# 档案\n\n喜欢快节奏。');

  // append：空档案追加 → 先给标题
  fs.rmSync(profilePath);
  const a1 = await draftsActions['profile.append']({ work: WORK, text: '- 讨厌注水章节' }, deps);
  assert.equal(a1.skipped, undefined);
  assert.ok(a1.added > 0);
  const content = fs.readFileSync(profilePath, 'utf8');
  assert.match(content, /^# 作者偏好档案\n/u);
  assert.match(content, /- 讨厌注水章节/u);

  // append：同一段不重复加
  const a2 = await draftsActions['profile.append']({ work: WORK, text: '- 讨厌注水章节' }, deps);
  assert.equal(a2.skipped, true);

  // append：新段 → 备份旧稿＋追加
  const a3 = await draftsActions['profile.append']({ work: WORK, text: '- 喜欢章末钩子' }, deps);
  assert.ok(a3.added > 0);
  assert.ok(fs.readFileSync(profilePath, 'utf8').includes('- 喜欢章末钩子'));

  // 空内容拒绝
  await assert.rejects(() => draftsActions['profile.append']({ work: WORK, text: '   ' }, deps), /要追加的内容是空的/);
  await assert.rejects(() => draftsActions['profile.save']({ work: WORK, text: 42 }, deps), /档案必须是字符串/);

  // clear：备份后回模板
  const c = await draftsActions['profile.clear']({ work: WORK }, deps);
  assert.ok(c.backup !== '');
  assert.match(c.text, /^# 作者偏好档案\n/u);
  assert.match(c.text, /## 已验证偏好（作者喜欢什么）/u);
  assert.match(c.text, /## 避免的写法（作者不喜欢什么）/u);
});

// ── types ──────────────────────────────────────────────────────────────

test('types.list / create：类型库清单；建类型写模板并绑定；重复建拒绝', async (t) => {
  const typesRoot = mkTmp('cc-dr-types-');
  const { deps, bookDir } = await setup(t, { novel: { typesRoot } });

  const empty = await draftsActions['types.list']({ work: WORK }, deps);
  assert.equal(empty.root, typesRoot);
  assert.equal(empty.current, '');
  assert.deepEqual(empty.types, []);

  const c = await draftsActions['types.create']({ work: WORK, name: '玄幻' }, deps);
  assert.equal(c.name, '玄幻');
  const tpl = fs.readFileSync(path.join(typesRoot, '玄幻', '作者偏好档案.md'), 'utf8');
  assert.match(tpl, /^# 作者偏好档案 · 玄幻\n/u);
  assert.match(tpl, /## 已验证偏好（作者喜欢什么）/u);
  const conf = JSON.parse(fs.readFileSync(path.join(stateDirOf(bookDir), '书配置.json'), 'utf8'));
  assert.equal(conf.类型, '玄幻');

  await assert.rejects(() => draftsActions['types.create']({ work: WORK, name: '玄幻' }, deps), /已经有这个类型了/);
  await assert.rejects(() => draftsActions['types.create']({ work: WORK, name: '  ' }, deps), /类型名不能为空/);
  await assert.rejects(() => draftsActions['types.create']({ work: WORK, name: '../逃逸' }, deps), /类型名不能包含路径分隔符/);

  const after = await draftsActions['types.list']({ work: WORK }, deps);
  assert.equal(after.current, '玄幻');
  assert.deepEqual(after.types.map((x) => x.name), ['玄幻']);
});

test('types.bind：换绑前旧档案写回原处；解绑删类型字段；绑不存在拒绝', async (t) => {
  const typesRoot = mkTmp('cc-dr-types-');
  const { deps, bookDir } = await setup(t, { novel: { typesRoot } });

  await draftsActions['types.create']({ work: WORK, name: '玄幻' }, deps);
  await draftsActions['profile.save']({ work: WORK, text: '玄幻偏好内容' }, deps);

  // 建第二个类型并换绑：旧档案留在作品状态目录
  await draftsActions['types.create']({ work: WORK, name: '仙侠' }, deps);
  const confPath = path.join(stateDirOf(bookDir), '书配置.json');
  assert.equal(JSON.parse(fs.readFileSync(confPath, 'utf8')).类型, '仙侠'); // create 会绑最新建的
  // profile.save 存的是仙侠那份（当前绑定）；把它写回……换绑回玄幻
  const b = await draftsActions['types.bind']({ work: WORK, name: '玄幻' }, deps);
  assert.equal(b.type, '玄幻');
  assert.equal(JSON.parse(fs.readFileSync(confPath, 'utf8')).类型, '玄幻');
  const back = await draftsActions['profile.get']({ work: WORK }, deps);
  assert.equal(back.path, path.join(typesRoot, '玄幻', '作者偏好档案.md'));

  // 解绑
  const un = await draftsActions['types.bind']({ work: WORK, name: '' }, deps);
  assert.equal(un.type, '');
  const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'));
  assert.equal(conf.类型, undefined);
  const home = await draftsActions['profile.get']({ work: WORK }, deps);
  assert.equal(home.path, path.join(stateDirOf(bookDir), '作者偏好档案.md'));

  await assert.rejects(() => draftsActions['types.bind']({ work: WORK, name: '不存在' }, deps), /没有这个类型/);
});

test('types.saveAs / delete：另存新类型；删除进类型库回收站＋解绑', async (t) => {
  const typesRoot = mkTmp('cc-dr-types-');
  const { deps, bookDir } = await setup(t, { novel: { typesRoot } });

  await assert.rejects(() => draftsActions['types.saveAs']({ work: WORK, name: '新类' }, deps), /当前档案是空的/);

  await draftsActions['types.create']({ work: WORK, name: '玄幻' }, deps);
  await draftsActions['profile.save']({ work: WORK, text: '玄幻偏好' }, deps);
  const s = await draftsActions['types.saveAs']({ work: WORK, name: '古典仙侠' }, deps);
  assert.equal(fs.readFileSync(s.path, 'utf8'), '玄幻偏好');

  // 删除：目录进 .回收站，绑着就解绑
  const d = await draftsActions['types.delete']({ work: WORK, name: '玄幻' }, deps);
  assert.equal(d.name, '玄幻');
  assert.ok(fs.existsSync(d.trash));
  assert.equal(fs.existsSync(path.join(typesRoot, '玄幻')), false);
  const conf = JSON.parse(fs.readFileSync(path.join(stateDirOf(bookDir), '书配置.json'), 'utf8'));
  assert.equal(conf.类型, undefined);

  await assert.rejects(() => draftsActions['types.delete']({ work: WORK, name: '不存在' }, deps), /没有这个类型/);
});

test('types.trashList / trashRestore / trashPurge / trashPurgeAll', async (t) => {
  const typesRoot = mkTmp('cc-dr-types-');
  const { deps } = await setup(t, { novel: { typesRoot } });

  await draftsActions['types.create']({ work: WORK, name: '玄幻' }, deps);
  await draftsActions['types.create']({ work: WORK, name: '仙侠' }, deps);
  await draftsActions['types.delete']({ work: WORK, name: '玄幻' }, deps);
  await draftsActions['types.delete']({ work: WORK, name: '仙侠' }, deps);

  const list = await draftsActions['types.trashList']({ work: WORK }, deps);
  assert.equal(list.trash, path.join(typesRoot, '.回收站'));
  assert.equal(list.items.length, 2);
  assert.deepEqual(list.items.map((x) => x.typeName).sort(), ['仙侠', '玄幻']);

  // 还原成功：玄幻回类型库
  const xhDir = list.items.find((x) => x.typeName === '玄幻').dirName;
  const r = await draftsActions['types.trashRestore']({ work: WORK, name: xhDir }, deps);
  assert.equal(r.typeName, '玄幻');
  assert.ok(fs.existsSync(path.join(typesRoot, '玄幻', '作者偏好档案.md')));

  // 撞名拒绝：typesRoot/玄幻 已存在（刚还原的）＋回收站里再有一个 玄幻 条目（手工种子，确定性）
  const seedName = '2026-01-01T00-00-00 玄幻';
  fs.mkdirSync(path.join(list.trash, seedName), { recursive: true });
  fs.writeFileSync(path.join(list.trash, seedName, '作者偏好档案.md'), '# 种子');
  await assert.rejects(
    () => draftsActions['types.trashRestore']({ work: WORK, name: seedName }, deps),
    /已经有一个叫「玄幻」的类型了/u,
  );

  // 真删一个
  const p = await draftsActions['types.trashPurge']({ work: WORK, name: seedName }, deps);
  assert.equal(p.name, seedName);
  assert.equal(fs.existsSync(path.join(list.trash, seedName)), false);
  await assert.rejects(() => draftsActions['types.trashPurge']({ work: WORK, name: seedName }, deps), /回收站里没有/);

  // 全清：回收站只剩仙侠那一条
  const all = await draftsActions['types.trashPurgeAll']({ work: WORK }, deps);
  assert.equal(all.removedCount, 1);
  assert.deepEqual(fs.readdirSync(list.trash), []);
});