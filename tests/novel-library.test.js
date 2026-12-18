/**
 * P2 Phase 4 成品书库簇（library）内收测试。
 *
 * 覆盖 lib/novel/library.js 28 个动作（files/file/dir/rules/learn 存储层）：
 *   1. 动作表形状：28 动作齐、handler(body,deps) 两参、查表方式与 novelApi 一致；
 *   2. files 组：list/checklist/dirs/bind/move 正常＋错误路径（缺 work、非法归属）；
 *   3. file 组：read/save/create/delete/append 落盘往返＋备份＋越界拒绝＋路径符注入拒绝；
 *   4. dir 组：list/discover/candidateOf（多作品适配：works 行父目录起点、current 标记）；
 *   5. rules 组：get/save/reset/delete/restore/purge/purgeAll 与 core/rules.js 联动；
 *   6. learn 存储层：import(txt)/uploadBegin/Chunk/Finish/setMeta/get/list/delete，
 *      learnRoot 注入临时目录（绝不碰真 ~/.dsh），taskId 白名单拒绝穿越。
 *
 * 路由集成只用一个 makeFakeCtx（lib/store.js 模块级 sharedHandle 约束）。
 * 不走 HTTP 路由（ACTIONS 归 lead 收口），直接以 handler(body, deps) 调。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';
import { libraryActions } from '../lib/novel/library.js';
import { stateDirOf } from '../lib/novel/core/workspace.js';
import { DEFAULT_RULES } from '../lib/novel/core/rules.js';

const A = libraryActions;
const call = (name, body, deps) => A[name](body, deps);

// ── 夹具：一本设定齐全的书（files.checklist 的 11 项大部分能指认到）────────
function seedBook(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '大纲.md'), '# 大纲\n全书章节骨架。');
  fs.mkdirSync(path.join(dir, '设定'), { recursive: true });
  fs.writeFileSync(path.join(dir, '设定', '立项.md'), '# 立项');
  fs.writeFileSync(path.join(dir, '设定', '世界观.md'), '# 世界观');
  fs.writeFileSync(path.join(dir, '设定', '人物设定.md'), '# 人物总表');
  fs.writeFileSync(path.join(dir, '设定', '_口径.md'), '# 口径');
  fs.writeFileSync(path.join(dir, '设定', '道具与增益台账.md'), '# 台账');
  fs.writeFileSync(path.join(dir, '设定', '00-原始设定案.md'), '# 原始设定案');
  fs.mkdirSync(path.join(dir, '人物'), { recursive: true });
  fs.writeFileSync(path.join(dir, '人物', '阿岩.json'), JSON.stringify({ name: '阿岩' }));
  fs.mkdirSync(path.join(dir, '剧情'), { recursive: true });
  fs.writeFileSync(path.join(dir, '剧情', '第1章 剧情总结.md'), '# 第1章总结');
  fs.writeFileSync(path.join(dir, '第1章 初露锋芒.txt'), '第一章正文。');
  fs.writeFileSync(path.join(dir, '第2章 再起波澜.txt'), '第二章正文。');
  fs.writeFileSync(path.join(dir, '说明.md'), '# 项目说明');
  return dir;
}

function harness(t, seed = {}) {
  const worksRoot = mkTmp('cc-lib-wr-');
  const learnRoot = mkTmp('cc-lib-learn-');
  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  return { h, worksRoot, learnRoot, deps: { store: null, cfg: { worksRoot, novel: { learnRoot } }, seed } };
}

async function ready(h, deps) {
  await h.ready();
  deps.store = h.kvStore;
  return deps;
}

// ── 动作表形状 ──────────────────────────────────────────────────────────
test('library 动作表：28 动作齐、handler(body,deps) 两参、查表方式与 novelApi 一致', () => {
  assert.deepEqual(Object.keys(A).sort(), [
    'dir.candidateOf', 'dir.discover', 'dir.list',
    'file.append', 'file.create', 'file.delete', 'file.read', 'file.save',
    'files.bind', 'files.checklist', 'files.dirs', 'files.list', 'files.move',
    'learn.delete', 'learn.get', 'learn.import', 'learn.list', 'learn.setMeta',
    'learn.uploadBegin', 'learn.uploadChunk', 'learn.uploadFinish',
    'rules.delete', 'rules.get', 'rules.purge', 'rules.purgeAll', 'rules.reset', 'rules.restore', 'rules.save',
  ].sort());
  assert.equal(Object.keys(A).length, 28);
  for (const key of Object.keys(A)) {
    assert.equal(Object.prototype.hasOwnProperty.call(A, key), true);
    assert.equal(typeof A[key], 'function');
    assert.equal(A[key].length, 2);
  }
});

// ── files 组 ────────────────────────────────────────────────────────────
test('files.list：列根目录 .md 与 设定/人物/剧情 的 .md/.json；缺 work 拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'lib-book', projectDir: bookDir });

  const res = await call('files.list', { work: 'lib-book' }, deps);
  assert.equal(res.work, 'lib-book');
  assert.equal(res.projectDir, bookDir);
  const names = res.files.map((f) => f.name);
  assert.ok(names.includes('大纲.md'));
  assert.ok(names.includes('说明.md'));
  assert.ok(names.includes('世界观.md')); // 来自 设定/
  assert.ok(names.includes('阿岩.json')); // 来自 人物/
  assert.ok(names.includes('第1章 剧情总结.md')); // 来自 剧情/
  assert.ok(!names.includes('第1章 初露锋芒.txt')); // 根目录只收 .md

  await assert.rejects(() => call('files.list', {}, deps), /work is required/u);
});

test('files.checklist：11 项清单、multi 项收文件、剧情总结按章号排序；缺 work 拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'ck', projectDir: bookDir });

  const res = await call('files.checklist', { work: 'ck' }, deps);
  assert.equal(res.items.length, 11);
  const byKey = Object.fromEntries(res.items.map((i) => [i.key, i]));

  assert.equal(byKey['大纲'].exists, true);
  assert.equal(byKey['大纲'].rel, '大纲.md');
  assert.equal(byKey['立项'].exists, true);
  assert.equal(byKey['世界观'].exists, true);
  assert.equal(byKey['人物设定'].exists, true);
  assert.equal(byKey['写作口径'].exists, true);
  assert.equal(byKey['项目说明'].exists, true);
  assert.equal(byKey['原始设定案'].exists, true);

  // multi 项
  assert.equal(byKey['角色卡'].multi, true);
  assert.ok(byKey['角色卡'].files.some((f) => f.name === '阿岩.json'));
  assert.equal(byKey['剧情总结'].multi, true);
  const zongjie = byKey['剧情总结'].files.map((f) => f.name);
  assert.deepEqual(zongjie, ['第1章 剧情总结.md']);

  // 未归类文件：种子书都归了类，others 应为空
  assert.deepEqual(res.others, []);

  await assert.rejects(() => call('files.checklist', {}, deps), /work is required/u);
});

test('files.checklist：未归类文件进 others；文件归属绑定后单项类指认绑定件', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = mkTmp('cc-lib-book-');
  seedBook(bookDir);
  fs.writeFileSync(path.join(bookDir, '随记.md'), '一篇没归类的随记');
  h.seedWork({ id: 'ck2', projectDir: bookDir });

  const first = await call('files.checklist', { work: 'ck2' }, deps);
  assert.ok(first.others.some((f) => f.name === '随记.md'));

  // 绑定 随记.md 到 项目说明（替代默认位置）→ 再查时它不再在 others，且单项类指认绑定件
  await call('files.bind', { work: 'ck2', assignments: { 项目说明: ['随记.md'] } }, deps);
  const second = await call('files.checklist', { work: 'ck2' }, deps);
  assert.ok(!second.others.some((f) => f.name === '随记.md'));
  assert.equal(second.items.find((i) => i.key === '项目说明').rel, '随记.md');
});

test('files.dirs：目录树深度 2、跳过 . 与 _ 前缀；缺 work 拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  fs.mkdirSync(path.join(bookDir, '.hidden'), { recursive: true });
  fs.mkdirSync(path.join(bookDir, '_scratch'), { recursive: true });
  fs.mkdirSync(path.join(bookDir, '设定', '细纲'), { recursive: true });
  h.seedWork({ id: 'dirs', projectDir: bookDir });

  const res = await call('files.dirs', { work: 'dirs' }, deps);
  assert.ok(res.dirs.includes('设定'));
  assert.ok(res.dirs.includes('设定/细纲'));
  assert.ok(res.dirs.includes('人物'));
  assert.ok(!res.dirs.includes('.hidden'));
  assert.ok(!res.dirs.includes('_scratch'));

  await assert.rejects(() => call('files.dirs', {}, deps), /work is required/u);
});

test('files.bind：写文件归属；非对象拒绝、无有效键拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'bind', projectDir: bookDir });

  const res = await call('files.bind', { work: 'bind', assignments: { 角色卡: ['人物/阿岩.json', '人物/阿岩.json'] } }, deps);
  assert.equal(res.saved, 1);
  assert.deepEqual(res.map['角色卡'], ['人物/阿岩.json']); // 去重

  await assert.rejects(() => call('files.bind', { work: 'bind', assignments: 'no' }, deps), /没有要保存的归属/u);
  await assert.rejects(() => call('files.bind', { work: 'bind', assignments: { 不存在的类: ['x'] } }, deps), /没有有效的归属/u);
});

test('files.move：类别间挪文件（只改归属）；非法类别/不在类别拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'mv', projectDir: bookDir });
  await call('files.bind', { work: 'mv', assignments: { 角色卡: ['人物/阿岩.json'] } }, deps);

  const res = await call('files.move', { work: 'mv', key: '角色卡', rel: '人物/阿岩.json', to: '人物设定' }, deps);
  assert.equal(res.from, '角色卡');
  assert.equal(res.to, '人物设定');
  assert.deepEqual(res.map['角色卡'], []);
  assert.deepEqual(res.map['人物设定'], ['人物/阿岩.json']);

  await assert.rejects(() => call('files.move', { work: 'mv', key: '角色卡', rel: 'x', to: '人物设定' }, deps), /没有这个文件/u);
  await assert.rejects(() => call('files.move', { work: 'mv', key: '角色卡', rel: 'y', to: '不存在的类' }, deps), /没有这个类别/u);
  await assert.rejects(() => call('files.move', { work: 'mv', rel: 'y', to: '人物设定' }, deps), /要指定从哪个类别移出/u);
});

// ── file 组 ─────────────────────────────────────────────────────────────
test('file.read：读文本往返；越界/非文本/不存在拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'rd', projectDir: bookDir });

  const res = await call('file.read', { work: 'rd', path: '大纲.md' }, deps);
  assert.equal(res.text, '# 大纲\n全书章节骨架。');
  assert.equal(res.bytes, Buffer.byteLength('# 大纲\n全书章节骨架。', 'utf8'));

  await assert.rejects(() => call('file.read', { work: 'rd', path: '../../etc/passwd' }, deps), /只能读写作品目录里的文件/u);
  await assert.rejects(() => call('file.read', { work: 'rd', path: 'x.png' }, deps), /只能读写 \.md \/ \.txt \/ \.json 文件/u);
  await assert.rejects(() => call('file.read', { work: 'rd', path: '没有这个文件.md' }, deps), /文件不存在/u);
  await assert.rejects(() => call('file.read', { path: '大纲.md' }, deps), /work is required/u);
});

test('file.save：新建落盘；覆盖旧件先备份（备份不覆盖）；非字符串拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'sv', projectDir: bookDir });

  // 新建
  const created = await call('file.save', { work: 'sv', path: '新章.md', text: '新内容' }, deps);
  assert.equal(created.saved, true);
  assert.equal(fs.readFileSync(path.join(bookDir, '新章.md'), 'utf8'), '新内容');
  assert.equal(fs.existsSync(path.join(stateDirOf(bookDir), '备份')), false); // 新建无备份

  // ★ 确定性修 flaky：stampNow（library.js:82）是秒级时间戳，备份名＝「扁平路径＋时间戳」；
  //   两次覆盖只有落在同一秒才撞名、触发 -2（backupTo，library.js:147）。原测试跨秒边界必红。
  //   冻结 Date.toISOString 钉死同一秒，确定性走进 -2 分支。
  const origToISO = Date.prototype.toISOString;
  Date.prototype.toISOString = () => '2026-01-01T00:00:00.000Z';
  try {
  // 覆盖 → 备份原稿
  const over = await call('file.save', { work: 'sv', path: '大纲.md', text: '新大纲' }, deps);
  assert.equal(over.saved, true);
  const bakDir = path.join(stateDirOf(bookDir), '备份');
  const baks = fs.readdirSync(bakDir).filter((f) => /大纲\.md/.test(f));
  assert.equal(baks.length, 1);
  assert.equal(fs.readFileSync(path.join(bakDir, baks[0]), 'utf8'), '# 大纲\n全书章节骨架。');

  // 再覆盖 → 备份撞名追加 -2，旧备份永不覆盖
  await call('file.save', { work: 'sv', path: '大纲.md', text: '第三版' }, deps);
  const baks2 = fs.readdirSync(bakDir).filter((f) => /大纲\.md/.test(f)).sort();
  assert.ok(baks2.some((f) => /-2\.md$/u.test(f)), `expect -2 backup, got ${baks2}`);
  assert.equal(fs.readFileSync(path.join(bakDir, baks[0]), 'utf8'), '# 大纲\n全书章节骨架。');

  } finally {
    Date.prototype.toISOString = origToISO;
  }

  await assert.rejects(() => call('file.save', { work: 'sv', path: 'x.md', text: 42 }, deps), /内容必须是字符串/u);
  await assert.rejects(() => call('file.save', { work: 'sv', path: '../x.md', text: 'x' }, deps), /只能读写作品目录里的文件/u);
});

test('file.create：建文件（父目录自动建）；同名/隐藏目录/非法扩展拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'cr', projectDir: bookDir });

  const res = await call('file.create', { work: 'cr', path: '设定/细纲/第一卷.md', text: '# 细纲' }, deps);
  assert.equal(res.created, true);
  assert.equal(fs.readFileSync(path.join(bookDir, '设定', '细纲', '第一卷.md'), 'utf8'), '# 细纲');

  await assert.rejects(() => call('file.create', { work: 'cr', path: '大纲.md' }, deps), /已经存在同名文件/u);
  await assert.rejects(() => call('file.create', { work: 'cr', path: '.hidden/x.md' }, deps), /不能建在隐藏目录里/u);
  await assert.rejects(() => call('file.create', { work: 'cr', path: 'x.png' }, deps), /只能建 \.md \/ \.txt \/ \.json 文件/u);
  await assert.rejects(() => call('file.create', { work: 'cr' }, deps), /要填文件名/u);
});

test('file.append：追加＋备份；空内容/不存在拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'ap', projectDir: bookDir });
  fs.writeFileSync(path.join(bookDir, '随记.md'), '第一段');

  const res = await call('file.append', { work: 'ap', path: '随记.md', text: '第二段' }, deps);
  assert.equal(res.appended, true);
  assert.equal(fs.readFileSync(path.join(bookDir, '随记.md'), 'utf8'), '第一段\n\n第二段\n');
  const bakDir = path.join(stateDirOf(bookDir), '备份');
  assert.ok(fs.readdirSync(bakDir).some((f) => /随记/.test(f))); // 追加前备份了原稿

  await assert.rejects(() => call('file.append', { work: 'ap', path: '随记.md', text: '   ' }, deps), /要追加的内容是空的/u);
  await assert.rejects(() => call('file.append', { work: 'ap', path: '不存在.md', text: 'x' }, deps), /文件不存在/u);
});

test('file.delete：移入回收站＋索引＋清归属；路径符注入/非法扩展/不存在拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'del', projectDir: bookDir });
  fs.writeFileSync(path.join(bookDir, '随记.md'), '要删的');
  await call('files.bind', { work: 'del', assignments: { 项目说明: ['随记.md'] } }, deps);

  const res = await call('file.delete', { work: 'del', path: '随记.md' }, deps);
  assert.equal(res.deleted, true);
  assert.equal(fs.existsSync(path.join(bookDir, '随记.md')), false);

  const trashDir = path.join(bookDir, '回收站', '设定文件');
  const trashed = fs.readdirSync(trashDir).filter((f) => /随记\.md$/.test(f));
  assert.equal(trashed.length, 1);
  assert.equal(fs.readFileSync(path.join(trashDir, trashed[0]), 'utf8'), '要删的');
  const index = JSON.parse(fs.readFileSync(path.join(trashDir, '索引.json'), 'utf8'));
  assert.equal(index[0].rel, '随记.md');

  // 文件归属里的记录被清掉
  const map = JSON.parse(fs.readFileSync(path.join(stateDirOf(bookDir), '文件归属.json'), 'utf8'));
  assert.deepEqual(map['项目说明'], []);

  await assert.rejects(() => call('file.delete', { work: 'del', path: '../escape.md' }, deps), /只能删作品目录里的文件/u);
  await assert.rejects(() => call('file.delete', { work: 'del', path: 'x.png' }, deps), /只能删 \.md \/ \.txt \/ \.json 文件/u);
  await assert.rejects(() => call('file.delete', { work: 'del', path: '不在.md' }, deps), /文件不存在/u);
  await assert.rejects(() => call('file.delete', { work: 'del' }, deps), /要指定文件/u);
});

// ── dir 组 ──────────────────────────────────────────────────────────────
test('dir.list：列目录＋作品根 marks；不存在目录拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'dl', projectDir: bookDir });

  const res = await call('dir.list', { path: bookDir }, deps);
  assert.equal(res.isProject, true);
  assert.equal(res.self.kind, 'project');
  const markKeys = res.marks.map((m) => m.key);
  assert.ok(markKeys.includes('剧情'));
  assert.ok(markKeys.includes('设定'));
  assert.ok(res.items.some((i) => i.name === '设定' && i.kind === 'dir'));

  await assert.rejects(() => call('dir.list', { path: path.join(bookDir, '没有这个目录') }, deps), /读不到这个目录/u);
});

test('dir.list：带 work 时缺省起点 = 作品父目录（多作品适配）', async (t) => {
  const worksRoot = mkTmp('cc-lib-wr-');
  const parent = mkTmp('cc-lib-parent-');
  const bookDir = path.join(parent, '书A');
  seedBook(bookDir);
  fs.mkdirSync(path.join(parent, '书B'), { recursive: true });

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'bookA', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const res = await call('dir.list', { work: 'bookA' }, deps);
  assert.equal(res.path, parent);
  assert.ok(res.items.some((i) => i.name === '书A'));
  assert.ok(res.items.some((i) => i.name === '书B'));
});

test('dir.discover：从 works 行父目录扫出作品根并标 current；显式 from 也认', async (t) => {
  const worksRoot = mkTmp('cc-lib-wr-');
  const parent = mkTmp('cc-lib-parent-');
  const bookDir = path.join(parent, '书A');
  seedBook(bookDir);
  fs.mkdirSync(path.join(parent, '书B', '正文'), { recursive: true }); // 第二本，未登记

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'bookA', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const res = await call('dir.discover', {}, deps);
  const byPath = Object.fromEntries(res.found.map((f) => [f.path, f]));
  assert.equal(byPath[bookDir].current, true);
  assert.equal(byPath[path.join(parent, '书B')].current, false);

  const fromRes = await call('dir.discover', { from: parent, depth: 2 }, deps);
  assert.ok(fromRes.found.some((f) => f.path === bookDir));

  // 空起点（无 works 行、无 worksRoot——多作品适配下不做 Documents/HOME 回落）→ 拒绝
  const h2 = makeFakeCtx({ worksRoot: mkTmp('cc-lib-wr2-') });
  t.after(() => h2.dispose());
  await h2.ready();
  await assert.rejects(
    () => call('dir.discover', {}, { store: h2.kvStore, cfg: {} }),
    /要指定作品目录/u,
  );
});

test('dir.candidateOf：下一章候选位置 = 状态目录/候选稿/第N章；坏目录拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'cd', projectDir: bookDir });

  const res = await call('dir.candidateOf', { projectDir: bookDir }, deps);
  assert.equal(res.projectDir, bookDir);
  assert.equal(res.chapterCount, 2);
  assert.equal(res.nextChapter, 3);
  assert.equal(res.candidateDir, path.join(bookDir, stateDirOf(bookDir), '候选稿', '第3章'));

  await assert.rejects(() => call('dir.candidateOf', {}, deps), /要指定作品目录/u);
  await assert.rejects(() => call('dir.candidateOf', { projectDir: '/没有这个目录' }, deps), /读不到这个目录/u);
});

// ── rules 组 ────────────────────────────────────────────────────────────
test('rules.get：缺省给 DEFAULT_RULES；save/reset/delete/restore/purge 全链', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'rl', projectDir: bookDir });

  const g0 = await call('rules.get', { work: 'rl' }, deps);
  assert.deepEqual(g0.items, DEFAULT_RULES);
  assert.equal(g0.fromDefaults, true);
  assert.equal(g0.active, DEFAULT_RULES.length);
  assert.ok(Array.isArray(g0.mustDo) && Array.isArray(g0.mustNot));
  assert.equal(typeof g0.block, 'string');

  // save 自定义 → 持久化（item 形状照 core/rules.js：{id, side, text, on}）
  const mine = [
    { id: 'r1', side: 'do', text: '每章结尾留钩子', on: true },
    { id: 'r2', side: 'dont', text: '不写总结式收尾', on: true },
  ];
  const sv = await call('rules.save', { work: 'rl', items: mine }, deps);
  assert.equal(sv.items.length, 2);
  const g1 = await call('rules.get', { work: 'rl' }, deps);
  assert.deepEqual(g1.items, mine);
  assert.equal(g1.fromDefaults, false);

  // delete → 进回收站；restore → 回来。
  // ★ core 语义：loadStore 见 items=[] 就当「没存过」回落出厂缺省（core/rules.js:108）——
  //   所以链条里始终留 ≥1 条，否则删光后 restore 会从「缺省+回收站」拼出 11+N 条。
  const del = await call('rules.delete', { work: 'rl', id: 'r1' }, deps);
  assert.equal(del.items.length, 1);
  assert.equal(del.trash.length, 1);
  const rest = await call('rules.restore', { work: 'rl', id: 'r1' }, deps);
  assert.equal(rest.items.length, 2);
  assert.deepEqual(rest.trash, []);

  // purge → 真删（r1 已不在回收站，trash 保持空）
  const pur = await call('rules.purge', { work: 'rl', id: 'r1' }, deps);
  assert.equal(pur.items.length, 2);
  assert.equal(pur.trash.length, 0);

  // reset → 回到缺省（saveStore 会补 fallback id，按文本比对）
  await call('rules.reset', { work: 'rl' }, deps);
  const g2 = await call('rules.get', { work: 'rl' }, deps);
  assert.equal(g2.items.length, DEFAULT_RULES.length);
  assert.deepEqual(g2.items.map((x) => x.text), DEFAULT_RULES.map((x) => x.text));

  // 错误路径
  await assert.rejects(() => call('rules.save', { work: 'rl', items: 'no' }, deps), /不是数组/u);
  await assert.rejects(() => call('rules.delete', { work: 'rl', id: '没有这条' }, deps), /没有这条指令/u);
  await assert.rejects(() => call('rules.get', {}, deps), /work is required/u);
});

test('rules.purgeAll：清空回收站', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const bookDir = seedBook(mkTmp('cc-lib-book-'));
  h.seedWork({ id: 'pa', projectDir: bookDir });

  // DEFAULT_RULES 条目没有 id（cloneDefaults 只 spread），先存一条带 id 的再删
  await call('rules.save', { work: 'pa', items: [{ id: 'px', side: 'do', text: '临时规则', on: true }] }, deps);
  await call('rules.delete', { work: 'pa', id: 'px' }, deps);
  const res = await call('rules.purgeAll', { work: 'pa' }, deps);
  assert.deepEqual(res.trash, []);
  assert.ok(res.removed >= 1);
});

// ── learn 存储层 ────────────────────────────────────────────────────────
// 长度要超过 targetChars 下限（2000）才会分块：'第二段'×700 = 2100 字
const NOVEL_TEXT = '第一章 起点\n\n主角走进森林。\n\n' + '第二段'.repeat(700) + '\n\n第二章 转折\n\n新的冲突出现。';

test('learn.import：txt 入库（全书/meta/chunks/块）；非 txt/空/无文件名拒绝', async (t) => {
  const { h, deps, learnRoot } = harness(t);
  await ready(h, deps);

  const data = Buffer.from(NOVEL_TEXT, 'utf8').toString('base64');
  const res = await call('learn.import', { name: '测试书.txt', data, targetChars: 2000 }, deps);
  assert.ok(res.taskId);
  assert.equal(res.name, '测试书.txt');
  assert.ok(res.chunkCount >= 2); // targetChars=2000，NOVEL_TEXT 两段应分块

  const taskDir = path.join(learnRoot, res.taskId);
  assert.equal(fs.readFileSync(path.join(taskDir, '全书.txt'), 'utf8'), NOVEL_TEXT);
  const meta = JSON.parse(fs.readFileSync(path.join(taskDir, 'meta.json'), 'utf8'));
  assert.equal(meta.name, '测试书.txt');
  assert.equal(meta.chunkCount, res.chunkCount);
  const chunks = JSON.parse(fs.readFileSync(path.join(taskDir, 'chunks.json'), 'utf8'));
  assert.equal(chunks.length, res.chunkCount);
  assert.ok(chunks.every((c) => typeof c.index === 'number' && typeof c.chars === 'number'));
  assert.ok(fs.existsSync(path.join(taskDir, '块', '1.txt')));

  await assert.rejects(() => call('learn.import', { name: '书.docx', data }, deps), /暂只支持 \.txt/u);
  await assert.rejects(() => call('learn.import', { name: '书.txt', data: '' }, deps), /文件大小不合法/u);
  await assert.rejects(() => call('learn.import', { name: '', data }, deps), /要带文件名/u);
  await assert.rejects(() => call('learn.import', { name: 'x.txt', data: '!!!!' }, deps), /文件是空的/u); // 非法 base64 → 空 buffer
});

test('learn.uploadBegin/Chunk/Finish：分片上传入库；会话不存在拒绝', async (t) => {
  const { h, deps, learnRoot } = harness(t);
  await ready(h, deps);

  const part1 = Buffer.from('第一部分\n\n', 'utf8').toString('base64');
  const part2 = Buffer.from('第二部分', 'utf8').toString('base64');
  const begin = await call('learn.uploadBegin', { name: '分片书.txt' }, deps);
  assert.ok(begin.uploadId);

  await call('learn.uploadChunk', { uploadId: begin.uploadId, index: 0, data: part1 }, deps);
  await call('learn.uploadChunk', { uploadId: begin.uploadId, index: 1, data: part2 }, deps);
  // 空片校验要在 finish 之前（finish 会清掉本会话的片文件）
  await assert.rejects(() => call('learn.uploadChunk', { uploadId: begin.uploadId, index: 2, data: '' }, deps), /这一片是空的/u);
  const fin = await call('learn.uploadFinish', { uploadId: begin.uploadId }, deps);
  assert.ok(fin.taskId);
  assert.ok(fs.existsSync(path.join(learnRoot, fin.taskId, 'meta.json')));

  await assert.rejects(() => call('learn.uploadChunk', { uploadId: 'no-such', index: 0, data: part1 }, deps), /上传会话不存在/u);
  await assert.rejects(() => call('learn.uploadFinish', { uploadId: 'no-such' }, deps), /上传会话不存在/u);
  await assert.rejects(() => call('learn.uploadBegin', { name: '书.docx' }, deps), /暂只支持 \.txt/u);
});

test('learn.setMeta/get/list/delete：元信息改查删全链；taskId 白名单拒绝穿越', async (t) => {
  const { h, deps, learnRoot } = harness(t);
  await ready(h, deps);

  const data = Buffer.from(NOVEL_TEXT, 'utf8').toString('base64');
  const imp = await call('learn.import', { name: '元信息书.txt', data }, deps);

  const meta = await call('learn.setMeta', { taskId: imp.taskId, type: '玄幻', author: '测试', tags: ['修仙', '无敌'] }, deps);
  assert.equal(meta.meta.type, '玄幻');
  assert.equal(meta.meta.author, '测试');
  assert.deepEqual(meta.meta.tags, ['修仙', '无敌']);

  const g = await call('learn.get', { taskId: imp.taskId }, deps);
  assert.equal(g.meta.name, '元信息书.txt');
  assert.equal(g.chunks.length, imp.chunkCount);

  const list = await call('learn.list', {}, deps);
  assert.equal(list.tasks.length, 1);
  assert.equal(list.tasks[0].taskId, imp.taskId);
  assert.equal(list.tasks[0].name, '元信息书.txt');

  const del = await call('learn.delete', { taskId: imp.taskId }, deps);
  assert.equal(del.deleted, true);
  assert.equal(fs.existsSync(path.join(learnRoot, imp.taskId)), false);
  const list2 = await call('learn.list', {}, deps);
  assert.equal(list2.tasks.length, 0);

  // taskId 白名单：路径穿越一律拒绝（加固，workbench 无此校验）
  await assert.rejects(() => call('learn.get', { taskId: '../../etc' }, deps), /任务 id 不合法/u);
  await assert.rejects(() => call('learn.delete', { taskId: '..' }, deps), /任务 id 不合法/u);
  await assert.rejects(() => call('learn.get', {}, deps), /要指定任务/u);
  await assert.rejects(() => call('learn.get', { taskId: 'no-such-task' }, deps), /找不到这个任务/u);
});

test('learn.delete：真删任务目录；不存在拒绝', async (t) => {
  const { h, deps } = harness(t);
  await ready(h, deps);
  const data = Buffer.from(NOVEL_TEXT, 'utf8').toString('base64');
  const imp = await call('learn.import', { name: '待删书.txt', data }, deps);
  const res = await call('learn.delete', { taskId: imp.taskId }, deps);
  assert.equal(res.deleted, true);
  await assert.rejects(() => call('learn.delete', { taskId: imp.taskId }, deps), /找不到这个任务/u);
});