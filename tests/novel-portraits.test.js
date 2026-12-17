/**
 * P2 Phase 1 插图链（portraits）内收测试。
 *
 * 覆盖 lib/novel/portraits.js 三个动作（list/save/delete）：
 *   1. 动作表形状与 novelApi 分发约定兼容（hasOwnProperty 查表、handler(body,deps) 两参）；
 *   2. list：只回卡片「立绘」字段点到的图＋othersCount；路径校验（目录外/非 json/不存在/缺 work）；
 *   3. save：dataURL 落盘、卡片字段自动追加、写卡前备份、同名去重、非法数据拒绝；
 *   4. delete：★删除即备份（rename 进 <stateDir>/备份/立绘/）、卡片字段摘除、各种非法输入拒绝；
 *   5. projectDir 两级回落：works 行显式 projectDir → 用它；空 → worksRoot/<id>。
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
import { portraitsActions } from '../lib/novel/portraits.js';
import { stateDirOf } from '../lib/novel/core/workspace.js';

// 1×1 透明 PNG（服务器只校验 mime/扩展名/大小，不解码像素）。
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYAAAAAsBAQDJgvpkAAAAAElFTkSuQmCC';
const PNG = Buffer.from(PNG_B64, 'base64');
const DATA_URL = 'data:image/png;base64,' + PNG_B64;

// ── 夹具：一本有 人物卡 + 立绘 的书 ─────────────────────────────────────
function seedBook(bookDir) {
  const picDir = path.join(bookDir, '人物', '立绘');
  fs.mkdirSync(picDir, { recursive: true });
  fs.writeFileSync(
    path.join(bookDir, '人物', '角色A.json'),
    JSON.stringify({ 姓名: '角色A', 立绘: '立绘/角色A-正面.png' }, null, 2),
  );
  fs.writeFileSync(path.join(picDir, '角色A-正面.png'), PNG);
  fs.writeFileSync(path.join(picDir, '别人家的.png'), PNG); // 目录里但没挂到这张卡
  return picDir;
}

const readCard = (bookDir) =>
  JSON.parse(fs.readFileSync(path.join(bookDir, '人物', '角色A.json'), 'utf8'));

const globOne = (dir, re) => {
  const hit = fs.readdirSync(dir).filter((f) => re.test(f));
  assert.equal(hit.length, 1, `expect exactly 1 file matching ${re} in ${dir}, got ${hit.length}`);
  return path.join(dir, hit[0]);
};

test('portraits 动作表：三动作齐、handler(body,deps) 两参、查表方式与 novelApi 一致', () => {
  assert.deepEqual(Object.keys(portraitsActions).sort(), ['portraits.delete', 'portraits.list', 'portraits.save']);
  for (const key of ['portraits.list', 'portraits.save', 'portraits.delete']) {
    // novelApi 的分发就是 Object.prototype.hasOwnProperty.call(ACTIONS, a)（lib/novel/api.js:28）
    assert.equal(Object.prototype.hasOwnProperty.call(portraitsActions, key), true);
    assert.equal(typeof portraitsActions[key], 'function');
    assert.equal(portraitsActions[key].length, 2);
  }
});

test('portraits.list：只回卡片点到的图，othersCount 计未挂上的', async (t) => {
  const worksRoot = mkTmp('cc-art-wr-');
  const bookDir = mkTmp('cc-art-book-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'art-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const res = await portraitsActions['portraits.list']({ work: 'art-book', path: '人物/角色A.json' }, deps);
  assert.equal(res.rel, path.join('人物', '角色A.json'));
  assert.equal(res.card, '角色A.json');
  assert.equal(res.name, '角色A');
  assert.equal(res.dir, '人物/立绘');
  assert.equal(res.field, '立绘/角色A-正面.png');
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].file, '角色A-正面.png');
  assert.equal(res.items[0].bytes, PNG.length);
  assert.equal(res.items[0].mime, 'image/png');
  assert.ok(res.items[0].dataUrl.startsWith('data:image/png;base64,'));
  assert.equal(res.othersCount, 1); // 别人家的.png 没挂到这张卡
});

test('portraits.list：路径校验（目录外 / 非 json / 不存在 / 缺 work）', async (t) => {
  const worksRoot = mkTmp('cc-art-val-');
  const bookDir = mkTmp('cc-art-valb-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'val-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  await assert.rejects(
    () => portraitsActions['portraits.list']({ work: 'val-book', path: '../escape.json' }, deps),
    /只能操作作品目录里的文件/,
  );
  fs.writeFileSync(path.join(bookDir, '人物', ' readme.md'), '# hi');
  await assert.rejects(
    () => portraitsActions['portraits.list']({ work: 'val-book', path: '人物/ readme.md' }, deps),
    /角色卡是 \.json 文件/,
  );
  await assert.rejects(
    () => portraitsActions['portraits.list']({ work: 'val-book', path: '人物/没有这张卡.json' }, deps),
    /角色卡不存在/,
  );
  await assert.rejects(
    () => portraitsActions['portraits.list']({ path: '人物/角色A.json' }, deps),
    /work is required/,
  );
});

test('portraits.save：落盘 + 卡片字段追加 + 写卡前备份', async (t) => {
  const worksRoot = mkTmp('cc-art-save-');
  const bookDir = mkTmp('cc-art-saveb-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'save-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const res = await portraitsActions['portraits.save'](
    { work: 'save-book', path: '人物/角色A.json', name: '背面.png', data: DATA_URL },
    deps,
  );
  assert.equal(res.file, '角色A-背面.png');
  assert.equal(res.rel, '立绘/角色A-背面.png');
  assert.equal(res.items.length, 2);
  assert.equal(res.othersCount, 1);

  // 图真的落盘了
  const pic = path.join(bookDir, '人物', '立绘', '角色A-背面.png');
  assert.ok(fs.existsSync(pic));
  assert.deepEqual(fs.readFileSync(pic), PNG);

  // 卡片「立绘」字段自动追加（；分隔）
  const card = readCard(bookDir);
  assert.equal(card.立绘, '立绘/角色A-正面.png；立绘/角色A-背面.png');
  assert.equal(card.姓名, '角色A'); // 其它字段不动

  // ★写卡前备份：stateDir/备份/ 里有改之前的旧卡（只含正面）
  const bakDir = path.join(stateDirOf(bookDir), '备份');
  const bak = globOne(bakDir, /^人物_角色A\.json .*\.json$/);
  const oldCard = JSON.parse(fs.readFileSync(bak, 'utf8'));
  assert.equal(oldCard.立绘, '立绘/角色A-正面.png');
  assert.equal(res.backup, bak);
});

test('portraits.save：同名自动去重（-2），非法数据拒绝', async (t) => {
  const worksRoot = mkTmp('cc-art-dup-');
  const bookDir = mkTmp('cc-art-dupb-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'dup-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };
  const args = (extra) => ({ work: 'dup-book', path: '人物/角色A.json', ...extra });

  const first = await portraitsActions['portraits.save'](args({ name: '背面.png', data: DATA_URL }), deps);
  const second = await portraitsActions['portraits.save'](args({ name: '背面.png', data: DATA_URL }), deps);
  assert.equal(first.file, '角色A-背面.png');
  assert.equal(second.file, '角色A-背面-2.png');
  const card = readCard(bookDir);
  assert.equal(card.立绘.split('；').length, 3); // 正面 + 背面 + 背面-2

  await assert.rejects(() => portraitsActions['portraits.save'](args({ name: 'x.png', data: 'not-a-dataurl' }), deps), /图片数据不合法/);
  await assert.rejects(
    () => portraitsActions['portraits.save'](args({ name: 'x.bmp', data: 'data:image/bmp;base64,' + PNG_B64 }), deps),
    /只支持 png \/ jpg \/ webp \/ gif \/ avif/,
  );
  await assert.rejects(() => portraitsActions['portraits.save'](args({ name: 'x.png', data: 'data:image/png;base64,' }), deps), /图片数据不合法/);
});

test('portraits.delete：★删除即备份（移进 备份/立绘/），卡片字段摘除', async (t) => {
  const worksRoot = mkTmp('cc-art-del-');
  const bookDir = mkTmp('cc-art-delb-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'del-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const res = await portraitsActions['portraits.delete']({ work: 'del-book', path: '人物/角色A.json', file: '角色A-正面.png' }, deps);
  assert.equal(res.file, '角色A-正面.png');

  // 原位置没了
  assert.equal(fs.existsSync(path.join(bookDir, '人物', '立绘', '角色A-正面.png')), false);
  // 备份里有了（<stateDir>/备份/立绘/<名> <stamp>.png）
  const bakDir = path.join(stateDirOf(bookDir), '备份', '立绘');
  const bak = globOne(bakDir, /^角色A-正面 .*\.png$/);
  assert.equal(res.backup, bak);
  assert.deepEqual(fs.readFileSync(bak), PNG);

  // 卡片字段摘掉正面、保留别人没挂的不动
  const card = readCard(bookDir);
  assert.equal(card.立绘, '');

  // 清单同步：这张卡 0 张、目录里还有 1 张没挂的
  assert.equal(res.items.length, 0);
  assert.equal(res.othersCount, 1);
});

test('portraits.delete：非法输入拒绝（缺 file / 路径符 / 非图片 / 不存在）', async (t) => {
  const worksRoot = mkTmp('cc-art-dval-');
  const bookDir = mkTmp('cc-art-dvalb-');
  seedBook(bookDir);

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'dval-book', projectDir: bookDir });
  const deps = { store: h.kvStore, cfg: { worksRoot } };
  const args = (extra) => ({ work: 'dval-book', path: '人物/角色A.json', ...extra });

  await assert.rejects(() => portraitsActions['portraits.delete'](args({}), deps), /要指定删哪张图/);
  await assert.rejects(() => portraitsActions['portraits.delete'](args({ file: '../x.png' }), deps), /文件名不合法/);
  await assert.rejects(() => portraitsActions['portraits.delete'](args({ file: 'note.txt' }), deps), /只能删图片/);
  await assert.rejects(() => portraitsActions['portraits.delete'](args({ file: '没有这张.png' }), deps), /这张图已经不在了/);
});

test('projectDir 两级回落：works 行无 projectDir → worksRoot/<id>', async (t) => {
  const worksRoot = mkTmp('cc-art-fb-');
  const bookDir = path.resolve(worksRoot, 'art-fallback');
  seedBook(bookDir); // 书直接落在 worksRoot/<id> 下

  const h = makeFakeCtx({ worksRoot });
  t.after(() => h.dispose());
  await h.ready();
  h.seedWork({ id: 'art-fallback' }); // 不带 projectDir
  const deps = { store: h.kvStore, cfg: { worksRoot } };

  const res = await portraitsActions['portraits.list']({ work: 'art-fallback', path: '人物/角色A.json' }, deps);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].file, '角色A-正面.png');
  assert.equal(res.dir, '人物/立绘');
});