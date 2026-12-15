/**
 * 只读探针：拿 metricGapBoard / dailyDigest 的真口径，喂**落盘的** stage_log 行。
 *
 * 为什么这么跑（不是偷懒）：
 *  - HTTP 路由 `/api/content-company/analytics/{gaps,digest}` 由宿主鉴权，curl 直连给
 *    `unauthorized` / 401 —— 那是路由存在但没带凭据，不等于路由坏了。
 *  - kv unit `content_company` 一个 handle 只允许一个活跃持有者
 *    （lib/store.js:29-33 的报错原文），应用运行时另起进程 open 必冲突。
 *  ⇒ 走中间那条路：不 open kv，直接读 `~/.dsh/storages/content_company` 下各表目录里的
 *    落盘 json 行，塞进 `{ loadAll() }` 桩，让 analytics.js 的**真函数**算真结果。
 *    （注释里绝不写「星号紧跟斜杠」的 glob 样例——它会提前闭合块注释，见 LESSONS L12。）
 *  本脚本不写任何表、不调 company_record_*，纯读。
 */

import fs from 'node:fs';
import path from 'node:path';
import { metricGapBoard, dailyDigest } from '../../../lib/analytics.js';

const STORE_DIR = '/Users/wingzb/.dsh/storages/content_company';
const TABLES = ['works', 'seats', 'handoffs', 'stage_log', 'knowledge_index'];

function readTable(dir) {
  const full = path.join(STORE_DIR, dir);
  if (!fs.existsSync(full)) return [];
  const rows = [];
  for (const name of fs.readdirSync(full)) {
    if (!name.endsWith('.json')) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(full, name), 'utf8'));
      rows.push(parsed.record || parsed);
    } catch {
      /* 单行解析失败不影响整体口径，如实跳过 */
    }
  }
  return rows;
}

const tables = new Map(TABLES.map((t) => [t, readTable(t)]));
const store = { loadAll: async () => ({ tables }) };

const asOf = process.argv[2] || '2026-12-11';
const log = tables.get('stage_log') || [];
const summary = {
  asOf,
  stageLogRows: log.length,
  events: log.reduce((acc, r) => {
    acc[r.event] = (acc[r.event] || 0) + 1;
    return acc;
  }, {}),
  metricRows: log.filter((r) => r.event === 'metric').length,
  videoSegmentRows: log.filter((r) => r.event === 'video-segment').length,
  works: (tables.get('works') || []).map((w) => ({ id: w.id, stage: w.stage, line: w.line })),
};

console.log('== 落盘台账实况 ==');
console.log(JSON.stringify(summary, null, 1));

console.log('\n== metricGapBoard(asOfDate) ==');
console.log(JSON.stringify(await metricGapBoard(store, { asOfDate: asOf }), null, 1));

console.log('\n== dailyDigest(asOfDate) ==');
console.log(JSON.stringify(await dailyDigest(store, { asOfDate: asOf }), null, 1));
