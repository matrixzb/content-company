/**
 * 契约 1：保留名不当 workId（docs/PLAN-ONE-PLUGIN.md §10.5 共用层目录）。
 * 被测：lib/tools.js resolveWorkDir / isReservedWorkName / RESERVED_WORK_NAMES，
 * 以及工具层 company_assign 是否把保留名打回（index.js:199 走 resolveWorkDir）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  resolveWorkDir, isReservedWorkName, RESERVED_WORK_NAMES,
} from '../lib/tools.js';
import { makeFakeCtx , SIG} from './helpers/fake-ctx.js';

const WORKS = '/tmp/cc-works-fixture';

test('RESERVED_WORK_NAMES 至少含 _production / library / handoff', () => {
  assert.ok(Array.isArray(RESERVED_WORK_NAMES) || RESERVED_WORK_NAMES instanceof Set,
    'RESERVED_WORK_NAMES 应是数组或 Set（契约假定 lib/tools.js 导出）');
  for (const name of ['_production', 'library', 'handoff']) {
    assert.ok([...RESERVED_WORK_NAMES].includes(name), `保留名清单缺 ${name}`);
  }
});

test('resolveWorkDir 对三个保留名抛错（不返回路径）', () => {
  for (const name of ['_production', 'library', 'handoff']) {
    assert.throws(() => resolveWorkDir(WORKS, name), /reserved|保留/i,
      `resolveWorkDir 应拒绝保留名 "${name}"`);
  }
});

test('下划线开头的其它名字也保留（_internal 之类）', () => {
  assert.equal(isReservedWorkName('_whatever'), true);
  assert.throws(() => resolveWorkDir(WORKS, '_drafts'), /reserved|保留/i);
});

test('正常作品名仍然通过，并落在 worksRoot 下', () => {
  const dir = resolveWorkDir(WORKS, '我的小说');
  assert.equal(dir, path.join(WORKS, '我的小说'));
});

test('既有的路径穿越防护没有被保留名检查挤掉', () => {
  for (const bad of ['a/b', '../x', '..', '/abs']) {
    assert.throws(() => resolveWorkDir(WORKS, bad), /.*/, `应拒绝 ${bad}`);
  }
});

// 用真实存在的席位 slug，免得被「unknown seat」抢先打回、看不出保留名的判定顺序。
// seats/ 由另一名成员维护，故这里运行时取，不写死 slug。
function anyBriefSeatSlug() {
  const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'seats');
  const raws = fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const hit = raws.find((s) => s.stage === 'brief') || raws[0];
  return { slug: hit.slug, stage: hit.stage };
}

test('工具层：company_assign 用保留名当 work 会被打回（ok:false + 保留名理由）', async () => {
  const h = makeFakeCtx({ worksRoot: WORKS });
  const { slug, stage } = anyBriefSeatSlug();
  try {
    for (const name of ['_production', 'library', 'handoff']) {
      const r = await h.call('company_assign', { ...SIG, work: name, stage, seat: slug });
      assert.equal(r.ok, false, `company_assign(work="${name}") 应被拒绝`);
      assert.match(String(r.error), /reserved|保留/,
        `拒绝理由应写明保留名（seat=${slug} stage=${stage}，实际: ${r.error}）`);
    }
    // 对照组：同一个席位 + 非保留名，不该因保留名报错
    const ok = await h.call('company_assign', { ...SIG, work: '正常作品名', stage, seat: slug });
    assert.ok(!/reserved|保留/.test(String(ok.error || '')), `非保留名不该被保留名拦下：${ok.error}`);
  } finally {
    await h.dispose();
  }
});
