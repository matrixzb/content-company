#!/usr/bin/env node
/**
 * analytics-read.mjs — 回流数据「只读」命令行（代理侧取数入口）
 *
 * 为什么不走 HTTP：/api/content-company/analytics/* 挂在宿主 connection 层，
 * 要浏览器会话 cookie（dsh-auth-*，HMAC 签名）才能过鉴权；代理会话拿不到
 * （curl 实测 401 unauthorized）。而 store 的 per-record JSON 就落在磁盘上
 * （~/.dsh/storages/content_company/<table>/<key>.json，{version,record} 信封），
 * 只读扫描即可还原 loadAll() 快照——与插件 in-process 读的是同一份数据。
 *
 * ★ 本脚本绝不写盘：只 readdir + JSON.parse，不碰 putRecord。
 * ★ 合成/演示数据不进这里——要验证计算路径用临时脚本在内存注入（见台账记录）。
 *
 * 用法：
 *   node scripts/analytics-read.mjs gaps    [--date YYYY-MM-DD] [--work X] [--unit Y]
 *   node scripts/analytics-read.mjs digest  [--days N] [--drop-threshold N] [--decline-threshold N] [--date YYYY-MM-DD]
 *   node scripts/analytics-read.mjs series  --work X --unit Y --metric M   # metric 可填 id/label/别名
 *   通用：--store <dir>  覆盖存储根（缺省 ~/.dsh/storages/content_company）
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { metricGapBoard, dailyDigest, metricSeries } from '../lib/analytics.js';
import { TABLES } from '../lib/store.js';

// ── 参数解析 ────────────────────────────────────────────────
const argv = process.argv.slice(2);
const cmd = argv[0];
const opts = {};
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  const next = () => argv[++i];
  if (a === '--date') opts.asOfDate = next();
  else if (a === '--work') opts.work = next();
  else if (a === '--unit') opts.unit = next();
  else if (a === '--metric') opts.metric = next();
  else if (a === '--days') opts.windowDays = Number(next());
  else if (a === '--drop-threshold') opts.dropSecondsThreshold = Number(next());
  else if (a === '--decline-threshold') opts.declinePctThreshold = Number(next());
  else if (a === '--store') opts.storeDir = next();
  else { console.error(`未知参数：${a}`); process.exit(2); }
}
if (!['gaps', 'digest', 'series'].includes(cmd)) {
  console.error('用法：analytics-read.mjs <gaps|digest|series> [选项]（见文件头注释）');
  process.exit(2);
}

// ── 只读 store 桩：扫磁盘还原 loadAll() 快照 ────────────────
const storeDir = opts.storeDir || join(homedir(), '.dsh', 'storages', 'content_company');
if (!existsSync(storeDir)) {
  console.error(`存储目录不存在：${storeDir}（用 --store 指定）`);
  process.exit(1);
}
function readTable(table) {
  const rows = [];
  let dir;
  try { dir = readdirSync(join(storeDir, table)); } catch { return rows; } // 空表/无目录
  for (const f of dir) {
    if (!f.endsWith('.json')) continue;
    try {
      const j = JSON.parse(readFileSync(join(storeDir, table, f), 'utf8'));
      if (j?.record && typeof j.record === 'object') rows.push(j.record);
    } catch { /* 坏文件跳过，不让一颗老鼠屎坏一锅粥 */ }
  }
  return rows;
}
const fakeStore = {
  loadAll: async () => {
    const tables = {};
    for (const t of TABLES) tables[t] = readTable(t);
    return { tables };
  },
};

// ── 执行 ────────────────────────────────────────────────────
let out;
if (cmd === 'gaps') {
  out = await metricGapBoard(fakeStore, opts);
} else if (cmd === 'digest') {
  out = await dailyDigest(fakeStore, opts);
} else {
  if (!opts.work || !opts.unit || !opts.metric) {
    console.error('series 需要 --work --unit --metric 三项');
    process.exit(2);
  }
  out = await metricSeries(fakeStore, { work: opts.work, unit: opts.unit, metric: opts.metric });
}
console.log(JSON.stringify(out, null, 1));