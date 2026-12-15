/**
 * tests/commit-hygiene.test.js — 提交面卫生门禁（QA r2 · D6 · P2 类门禁）。
 *
 * 类定义：开发期临时文件（探针/一次性脚本/草稿）混入交付测试目录 tests/。
 * D6 实例：tests/_depth-probe.mjs（修复轮开发 panel.js 时的括号深度探针，untracked）。
 * 判定：tests/ 下每个文件必须 ① 匹配 *.test.js/.mjs/.cjs 测试文件命名，或 ② 在
 * ALLOWED_LEGACY 白名单登记（基线 5b5dca4 既有、git 已跟踪，逐条注明理由）；否则红。
 * 行为：D6 修复前红（_depth-probe.mjs 未登记），移走后绿。新增夹具/辅助脚本必须
 * 先登记白名单再落盘——有意摩擦，防下一次「探针混进 tests/」。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TESTS_DIR = fileURLToPath(new URL('.', import.meta.url));
const TEST_FILE_RE = /\.test\.(mjs|cjs|js)$/;

/** 基线（commit 5b5dca4）既有的非测试夹具，git 已跟踪，非本轮引入。 */
const ALLOWED_LEGACY = new Set([
  '_sig_patch.mjs',      // 维护脚本：为测试文件回填 fake-ctx 的 SIG 导入（基线既有）
  'helpers/fake-ctx.js', // 可复用 fake-ctx 夹具（15+ 测试 import）
  'smoke.sh',            // 仓库根冒烟入口（roleflow/README.md 引用）
]);

function listFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p, base));
    else out.push(relative(base, p));
  }
  return out;
}

test('tests/ 只含测试文件与登记夹具（D6 类门禁）', () => {
  const strays = listFiles(TESTS_DIR)
    .filter(rel => !TEST_FILE_RE.test(rel) && !ALLOWED_LEGACY.has(rel))
    .sort();
  assert.deepEqual(
    strays,
    [],
    'tests/ 下有未登记的非测试文件——一次性开发检查器应归 logs/teamflow/<runId>/scripts/，不进交付测试目录。未登记: ' + strays.join(', '),
  );
});