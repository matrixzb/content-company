/**
 * tests/experts-roster.test.js — lib/experts.js 专家名册读取与检索（TECHNICAL §6.2）。
 *
 * 钉三件事（QA D3 判据）：
 *   ① roster.json 缺失 / dir 为空 / JSON 损坏 ⇒ loadRoster 回 null 不抛（招募页显空态，不显错误）；
 *   ② searchExperts 的 enriched 优先排序（有画像的排前面）；
 *   ③ limit 钳制：0/负数 ⇒ 30/1，超上限 ⇒ 200。
 * 另钉：无 id 条目被过滤、occupations 计数降序、q 多字段模糊匹配、公共出口不带 enriched 内部字段。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadRoster, searchExperts, findLibraryDir } from '../lib/experts.js';

function tmpRoster(raw) {
  const dir = mkdtempSync(join(tmpdir(), 'cc-experts-'));
  if (raw !== undefined) writeFileSync(join(dir, 'roster.json'), typeof raw === 'string' ? raw : JSON.stringify(raw), 'utf8');
  return dir;
}

const ROSTER = {
  entries: [
    { id: 'e1', name: '悬疑老编辑', title_zh: '资深编辑', occupation: 'editor', enriched: 'deep persona…' },
    { id: 'e2', name: '科幻写手', title_zh: '写手', occupation: 'writer' },
    { id: 'e3', name: '市场观察员', title_zh: '市场分析', occupation: 'market' },
    { name: '没有 id 的条目' }, // 必须被过滤
    { id: 'e4', name: '古风写手', title_zh: '写手', occupation: 'writer' },
  ],
};

test('① 优雅降级：dir 空 / 目录不存在 / roster.json 缺失 / JSON 损坏 ⇒ null，绝不抛', async () => {
  assert.equal(await loadRoster(''), null, '空 dir 直接 null');
  assert.equal(await loadRoster(null), null);
  assert.equal(await loadRoster(join(tmpdir(), 'cc-definitely-missing-dir')), null, '目录不存在 null');
  const noFile = tmpRoster(undefined); // 目录在、roster.json 不在
  assert.equal(await loadRoster(noFile), null, 'roster.json 缺失 null');
  rmSync(noFile, { recursive: true, force: true });
  const broken = tmpRoster('{ this is not json !!!');
  assert.equal(await loadRoster(broken), null, 'JSON 损坏 null（不抛错）');
  rmSync(broken, { recursive: true, force: true });
});

test('①b 正常读取：无 id 条目被过滤，occupations 按 count 降序', async () => {
  const dir = tmpRoster(ROSTER);
  const roster = await loadRoster(dir);
  rmSync(dir, { recursive: true, force: true });
  assert.ok(roster, '正常 roster 不该回 null');
  assert.equal(roster.total, 4, '无 id 条目必须被过滤（5 进 4 出）');
  assert.ok(roster.entries.every((e) => e.id), '出口条目必须都有 id');
  // writer×2 > editor×1 = market×1（降序；同数保持插入序稳定即可，这里只断言 writer 在最前）
  assert.equal(roster.occupations[0].occupation, 'writer');
  assert.equal(roster.occupations[0].count, 2);
  const counts = roster.occupations.map((o) => o.count);
  assert.deepEqual(counts, [...counts].sort((a, b) => b - a), 'occupations 必须按 count 降序');
});

test('①c shadowed 重复条目不计入 live 名册（面板总数对齐库 live 口径）', async () => {
  const dir = tmpRoster({
    entries: [
      { id: 'a', name: 'A', title_zh: '甲', occupation: 'writer' },
      { id: 'b', name: 'B', occupation: 'writer', shadowed: true },
      { id: 'c', name: 'C', occupation: 'editor', shadowed: true },
    ],
  });
  const roster = await loadRoster(dir);
  rmSync(dir, { recursive: true, force: true });
  assert.equal(roster.total, 1, 'shadowed 必须被排除（900 进 642 出口的同款口径）');
  assert.deepEqual(roster.entries.map((e) => e.id), ['a']);
  assert.equal(roster.occupations.length, 1);
  assert.equal(roster.occupations[0].count, 1);
});

test('② searchExperts：enriched 优先排前；null roster 回空态', () => {
  const dir = tmpRoster(ROSTER);
  // 同步检索用内存 roster（loadRoster 已核过），这里直接构造
  return loadRoster(dir).then((roster) => {
    rmSync(dir, { recursive: true, force: true });
    // null roster ⇒ 空态不抛
    const empty = searchExperts(null, { q: '写手' });
    assert.equal(empty.total, 0);
    assert.deepEqual(empty.results, []);

    const res = searchExperts(roster, { q: '' });
    assert.equal(res.total, 4);
    // enriched 的 e1 必须排第一（有画像优先）
    assert.equal(res.results[0].id, 'e1', 'enriched 条目必须排最前');
    assert.equal(res.results[0].hasPersona, true, 'hasPersona 标记画像存在');
    for (const r of res.results.slice(2)) assert.equal(r.hasPersona, false);
    // 公共出口不泄漏内部 enriched 字段
    for (const r of res.results) assert.ok(!('enriched' in r), 'results 是 publicEntry，不该带 enriched');

    // q 多字段匹配：名字 / 职称 / id / 职业（大小写不敏感）
    assert.equal(searchExperts(roster, { q: '科幻' }).total, 1);
    assert.equal(searchExperts(roster, { q: 'E3' }).total, 1, 'id 匹配（大小写不敏感）');
    assert.equal(searchExperts(roster, { q: '写手' }).total, 2, 'title_zh 匹配到两条 writer');
    assert.equal(searchExperts(roster, { q: '查无此人' }).total, 0);
    // occupation 精确过滤
    assert.equal(searchExperts(roster, { occupation: 'writer' }).total, 2);
    assert.equal(searchExperts(roster, { occupation: 'nobody' }).total, 0);
  });
});

test('③ limit 钳制：0/负数 ⇒ 30（Number(0)||30），超上限 ⇒ 200，limit=1 ⇒ 1', async () => {
  const dir = tmpRoster({
    entries: Array.from({ length: 250 }, (_, i) => ({ id: `e${i}`, name: `专家${i}`, occupation: 'writer' })),
  });
  const roster = await loadRoster(dir);
  rmSync(dir, { recursive: true, force: true });
  assert.equal(roster.total, 250);
  assert.equal(searchExperts(roster, { q: '', limit: 0 }).results.length, 30, 'limit=0 走缺省 30');
  assert.equal(searchExperts(roster, { q: '', limit: -5 }).results.length, 1, '负数钳到下限 1');
  assert.equal(searchExperts(roster, { q: '', limit: 500 }).results.length, 200, '超上限钳到 200');
  assert.equal(searchExperts(roster, { q: '', limit: 7 }).results.length, 7);
  // total 永远是全量命中数，不被 limit 截断
  assert.equal(searchExperts(roster, { q: '', limit: 7 }).total, 250);
});

test('④ findLibraryDir：configured 目录含 roster.json 时直接命中', () => {
  const dir = tmpRoster(ROSTER);
  // configured 命中即回，不再扫其他候选（其它候选在本机可能存在，避免不确定）
  return Promise.resolve(findLibraryDir({ configured: dir })).then((hit) => {
    rmSync(dir, { recursive: true, force: true });
    assert.equal(hit, dir, 'configured 目录有 roster.json 必须原样返回');
  });
});
