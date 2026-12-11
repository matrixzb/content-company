/**
 * 回流数据的每日跟踪与趋势分析（纯函数，不联网）。
 *
 * 口径（用户裁定：回流数据每天都要拿、持续跟踪、给后续动作调整提供辅助决策）：
 * - 取数由外部完成（平台接口优先，没有接口就浏览器截图 + 视觉识别），本文件只回答两件事：
 *   ① 今天缺哪些数（`metricGapBoard`）；② 已上报的数说明了什么（`dailyDigest`）。
 * - **绝不编造数值**：没有上报行的指标一律进 `noData`/`lastValue:null`，不给结论。
 * - 数据源只有 stage_log 的两类流水行（由 lib/tools.js 的 company_record_* 写入）：
 *   · `event:'video-segment'`：这段视频已生成（带 `segment`/`seconds`）⇒ 定义「可跟踪对象」。
 *   · `event:'metric'`：一条回流读数（带 `metric`/`value`/`unitKind`/`source`）⇒ 跟踪的数据。
 * - 「跟踪指标」按 lib/tools.js 里 `COMPANY_METRICS[].lines` 分组（video 线看视频指标、novel 线看网文指标），
 *   不在本文件另立一套指标名；`(work,unit)` 的 line 取自 works 行，取不到时按 video 处理（对象本身来自 video-segment 行）。
 */

import { loadAll } from './store.js';
import { COMPANY_METRICS, normalizeMetric } from './tools.js';

/** 默认分析窗口（天）：含当天，往前推 windowDays-1 天。 */
export const DEFAULT_WINDOW_DAYS = 7;
/** 默认异常阈值：掉点秒超过该秒数即判异常（观众在哪一秒走，太靠后说明镜头偏长）。 */
export const DEFAULT_DROP_SECONDS_THRESHOLD = 3;
/** 默认异常阈值：百分比类指标相对前一窗口下滑超过该百分点数即判异常。 */
export const DEFAULT_DECLINE_PCT_THRESHOLD = 5;

/** 「为什么要这个数」——写给人看的，出现在缺数清单里（措辞要对得上能采取的动作）。 */
const WHY = {
  'completion-rate': '完播率决定分镜表要不要改节奏：完播掉了问题通常在前几秒的钩子和镜头长度，不在配音',
  'retention-3s': '3 秒留存是开场钩子的直接读数：掉了我只要换首镜/第一句台词，不必动整场戏',
  'drop-seconds': '掉点秒给出观众在哪一秒走：只有拿到具体秒数，才能把问题落到某一格分镜上',
  'like-to-follow': '点赞转粉率衡量看完愿不愿意留下来：低说明结尾缺下一集的钩子，跟片长无关',
  'comment-sentiment': '评论区情绪是内容问题的先行指标：情绪转负往往早于完播下滑，先看清在骂什么再改',
  'read-through-rate': '追读率决定章尾悬念要不要重排：追读掉了，问题在这一话结尾没有未解的问题',
  'finish-rate': '完读率衡量一话能不能读完：低了要砍中段铺垫，不是改开头',
  'pay-conversion-rate': '付费转化率决定卡点位置：掉了先看卡在付费点前那一话的钩子强度',
  'hot-item-adopted': '采纳热点条目是选题命中的计数：不记就回答不了「热点进剧本后到底有没有用」，也没法判断要不要换热点源',
};

// ── 小工具：本地日 / 数值 / 行字段读取 ────────────────────────────────

/** 时间戳 → Date（接受 Date / 毫秒 / ISO 串 / 裸 YYYY-MM-DD）；解析不了给 null。 */
function toDate(ts) {
  if (ts instanceof Date) return Number.isNaN(ts.getTime()) ? null : ts;
  if (typeof ts === 'number' && Number.isFinite(ts)) return new Date(ts);
  if (typeof ts === 'string') {
    // 裸 YYYY-MM-DD 也必须过 NaN 关：`2026-13-40` 这种形状合法、语义非法的串
    // `new Date()` 给 Invalid Date，漏过去会在 localDay 的 toISOString() 炸成
    // RangeError，metricGapBoard 里 `asOfDate 不是合法日期` 那条守卫永远够不到。
    if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) {
      const bare = new Date(`${ts}T00:00:00Z`);
      return Number.isNaN(bare.getTime()) ? null : bare;
    }
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

/**
 * 该时间戳落在哪一天（**本地日**，不是 UTC 日）。
 * @param {*} ts ISO 串 / Date / 毫秒 / YYYY-MM-DD
 * @param {number} [tzOffsetMinutes] 东加西减的分钟数；缺省用运行机器的时区偏移
 * @returns {string|null} `YYYY-MM-DD`；解析不了给 null（调用方不得据此造数）
 */
export function localDay(ts, tzOffsetMinutes = -new Date().getTimezoneOffset()) {
  const d = toDate(ts);
  if (!d) return null;
  const off = Number.isFinite(tzOffsetMinutes) ? tzOffsetMinutes : -new Date().getTimezoneOffset();
  return new Date(d.getTime() + off * 60000).toISOString().slice(0, 10);
}

/** 两个 `YYYY-MM-DD` 相差的天数（to − from）；任一非法给 null。 */
function dayDiff(fromDay, toDay) {
  const a = Date.parse(`${fromDay}T00:00:00Z`);
  const b = Date.parse(`${toDay}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

/** 窗口结束日往前推 n-1 天 = 窗口起始日（含两端）。 */
function windowStart(endDay, days) {
  const base = Date.parse(`${endDay}T00:00:00Z`);
  if (Number.isNaN(base)) return null;
  return new Date(base - (days - 1) * 86400000).toISOString().slice(0, 10);
}

/** 按 unitKind 决定显示精度：情绪分保留 3 位，其余 2 位（避免把 -0.03 抹成 0）。 */
function roundValue(v, unitKind) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const digits = unitKind === 'score' ? 3 : 2;
  const p = 10 ** digits;
  return Math.round(v * p) / p;
}

const metricOf = (row) => row?.metric ?? row?.detail?.metric ?? null;
const valueOf = (row) => row?.value ?? row?.detail?.value ?? null;
const sourceOf = (row) => row?.source ?? row?.detail?.source ?? null;
const segmentOf = (row) => row?.segment ?? row?.detail?.segment ?? null;

/** 请求里的指标名（id/label/别名）→ 指标定义；不合法给 null。 */
function metricDef(name) {
  const n = normalizeMetric(name);
  return n.ok ? n.metric : null;
}

/** 某 (work,unit) 该跟踪哪些指标：按 COMPANY_METRICS 的 lines 分组，line 认不出来按 video 处理。 */
export function trackedMetrics(line) {
  const l = line === 'novel' ? 'novel' : 'video';
  return COMPANY_METRICS.filter((m) => (m.lines || []).includes(l));
}

/** 读台账并归一：可跟踪对象（有 video-segment 行的 work::unit）+ 全部 metric 行 + works 里的 line。 */
async function readLedger(store, opts = {}) {
  const snap = await loadAll(store);
  const stageLog = snap.stage_log || [];

  // works 行 → line。主键与 index.js:150 的 lineOf 同一口径（先 id，再兼容 workId/work）。
  // 注意：**不读 stage_log 行自带的 line** —— lineOf 对未登记作品会回落成 'novel'（index.js:152），
  // 拿它分组会把视频段错配到网文指标上。works 里查不到 line 时按 video 处理（对象来自 video-segment 行）。
  const lineByWork = new Map();
  for (const w of snap.works || []) {
    const key = w?.id ?? w?.workId ?? w?.work ?? null;
    if (key && !lineByWork.has(key)) lineByWork.set(key, w?.line ?? null);
  }

  const skipped = [];
  const units = new Map(); // `${work}::${unit}` → {work, unit, line, lineKnown, segments, segmentIds:Set}
  for (const row of stageLog) {
    if (row?.event !== 'video-segment') continue;
    const work = row?.work ?? null;
    const unit = row?.unit ?? null;
    if (!work) {
      skipped.push({ work: null, unit, reason: '该 video-segment 行没有 work ⇒ 无法归属到作品，不能按集跟踪' });
      continue;
    }
    if (!unit) {
      skipped.push({ work, unit: null, reason: '该 video-segment 行没有 unit ⇒ 无法按集跟踪（上报时要带集号，如 EP01）' });
      continue;
    }
    const key = `${work}::${unit}`;
    if (!units.has(key)) {
      const line = lineByWork.has(work) ? lineByWork.get(work) : null;
      units.set(key, {
        work, unit,
        line: line ?? 'video',
        lineKnown: Boolean(line),
        segments: 0,
        segmentIds: new Set(),
      });
    }
    const u = units.get(key);
    const seg = segmentOf(row);
    // 与 lib/costs.js 同一口径：同一段多次上报只数一次，没写 segment 的按行计
    if (seg === null || seg === undefined || seg === '') u.segments += 1;
    else if (!u.segmentIds.has(String(seg))) { u.segmentIds.add(String(seg)); u.segments += 1; }
  }

  const metricRows = stageLog.filter((r) => r?.event === 'metric');
  const asOfDate = opts.asOfDate ?? localDay(new Date(), opts.tzOffsetMinutes);
  return { snap, stageLog, lineByWork, units: [...units.values()], metricRows, asOfDate, skipped };
}

/** metric 行是否属于这个 (work,unit,指标定义)；库里存的是 id，历史行也可能是 label/别名，两边都归一后比。 */
function rowMatches(row, work, unit, def) {
  if ((row?.work ?? null) !== work) return false;
  if ((row?.unit ?? null) !== unit) return false;
  const raw = metricOf(row);
  if (raw === null || raw === undefined) return false;
  if (raw === def.id || raw === def.label) return true;
  const n = normalizeMetric(raw);
  return n.ok ? n.metric.id === def.id : false;
}

/** 该 (work,unit) 某指标的 metric 行，按 (seq, at) 升序。 */
function matchedRows(rows, work, unit, def) {
  const hit = rows.filter((r) => rowMatches(r, work, unit, def));
  hit.sort((a, b) => {
    const sa = Number(a?.seq ?? 0) - Number(b?.seq ?? 0);
    if (sa !== 0) return sa;
    return String(a?.at ?? '') < String(b?.at ?? '') ? -1 : 1;
  });
  return hit;
}

// ── ① 缺数清单：今天该采哪些数 ───────────────────────────────────────

/**
 * 今天该采哪些数（缺数清单）。
 *
 * 口径：可跟踪对象 = 台账里出现过 `event:'video-segment'` 行的每个 `(work,unit)`；
 * 跟踪指标 = 该对象 line 对应的 `COMPANY_METRICS` 分组（line 未知按 video）。
 * 某指标在**当天**（`opts.asOfDate`，本地日，默认今天）没有任何 `event:'metric'` 上报行 ⇒ 进 `items`。
 * 只报缺什么，绝不给建议数值：没上报过 ⇒ `lastValue:null`、`lastDay:null`、`gapDays:null`。
 *
 * @param {object} store lib/store.js 的 kv store 句柄
 * @param {object} [opts] `{asOfDate?:'YYYY-MM-DD', tzOffsetMinutes?:number, work?:string, unit?:string}`
 * @returns {Promise<{items:Array<{work,unit,metric,metricId,unitKind,segments,lastValue,lastDay,gapDays,why,line,asOfDate}>, skipped:Array<{work,unit,reason}>}>}
 */
export async function metricGapBoard(store, opts = {}) {
  if (!store) return { items: [], skipped: [{ work: null, unit: null, reason: '存储未就绪 ⇒ 读不到台账，无法给出缺数清单' }] };
  const badDay = opts.asOfDate !== undefined && localDay(opts.asOfDate, opts.tzOffsetMinutes) === null;
  if (badDay) return { items: [], skipped: [{ work: null, unit: null, reason: `asOfDate 不是合法日期（要 YYYY-MM-DD，实际 ${String(opts.asOfDate)}）` }] };

  const g = await readLedger(store, opts);
  const { asOfDate } = g;
  if (asOfDate === null) {
    return { items: [], skipped: [{ work: null, unit: null, reason: '算不出「今天」是哪一天：asOfDate 与机器时区都不可用' }] };
  }
  if (!g.units.length) {
    return {
      items: [],
      skipped: g.skipped.length ? g.skipped : [{
        work: null, unit: null,
        reason: '台账里没有任何 video-segment 行 ⇒ 没有已生成的视频段可跟踪（先用 company_record_video 上报段，再等回流）',
      }],
    };
  }

  const items = [];
  for (const u of g.units) {
    if (opts.work && u.work !== opts.work) continue;
    if (opts.unit && u.unit !== opts.unit) continue;
    for (const def of trackedMetrics(u.line)) {
      const hit = matchedRows(g.metricRows, u.work, u.unit, def);
      const days = hit.map((r) => localDay(r?.at, opts.tzOffsetMinutes)).filter(Boolean);
      if (days.includes(asOfDate)) continue; // 当天已上报 ⇒ 不进清单
      const lastDay = days.length ? days[days.length - 1] : null;
      items.push({
        work: u.work,
        unit: u.unit,
        metric: def.label,
        metricId: def.id,
        unitKind: def.unit,
        segments: u.segments,
        lastValue: hit.length ? roundValue(valueOf(hit[hit.length - 1]), def.unit) : null,
        lastDay,
        gapDays: lastDay === null ? null : dayDiff(lastDay, asOfDate),
        why: WHY[def.id] || '这个数是持续跟踪项：每天都有读数才能看出趋势',
        line: u.line,
        asOfDate,
      });
    }
  }
  return { items, skipped: g.skipped };
}

// ── ② 单指标时间序列 ────────────────────────────────────────────────

/**
 * 某 (work,unit) 某指标的按日序列（同日多条取**最新**，按 seq 判定，seq 相同取 at 较晚的那条）。
 *
 * @param {object} store kv store 句柄
 * @param {{work:string, unit:string, metric:string}} sel work/unit/metric 三项必填（metric 可填 id、label 或别名）
 * @returns {Promise<Array<{day:string, value:number|null, source:string|null, ts:string|null}>>} 按 day 升序；无数据给 `[]`
 */
export async function metricSeries(store, sel = {}) {
  if (!store) return [];
  const { work, unit, metric } = sel;
  if (!work || !unit || !metric) return [];
  const def = metricDef(metric);
  if (!def) return [];
  const snap = await loadAll(store);
  const rows = matchedRows((snap.stage_log || []).filter((r) => r?.event === 'metric'), work, unit, def);
  const byDay = new Map();
  for (const r of rows) {
    const day = localDay(r?.at);
    if (!day) continue;
    byDay.set(day, r); // rows 已按 (seq,at) 升序 ⇒ 后写的覆盖先写的
  }
  return [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([day, r]) => ({ day, value: roundValue(valueOf(r), def.unit), source: sourceOf(r), ts: r?.at ?? null }));
}

// ── ③ 逐对象分析：最新值 / 窗口均值 / 环比方向 / 异常 ────────────────

/** 异常提示：写成能直接执行的下一步（点명席位用 seats/ 里真实 slug + 中文 name）。 */
function hintFor(def, kind, ctx) {
  const { latest, delta, windowDays, unit } = ctx;
  const pct = (v) => `${Math.abs(roundValue(v, 'percent'))} 个百分点`;
  if (kind === 'drop-seconds') {
    return `掉点集中在第 ${latest} 秒 ⇒ 这一秒所在的镜头偏长：把该集分镜表按秒数映射到镜号，下一集同类镜头缩到 4–6 秒（storyboard-artist 分镜师重拆这一格），改完下一集仍报掉点秒看是否左移`;
  }
  if (def.id === 'completion-rate') {
    return `完播率比前 ${windowDays} 天窗口低 ${pct(delta)} ⇒ 先补当天的掉点秒定位到具体秒，再让 readthrough-analyst 数据分析师对比同题材同期基线；没定位前不要先改配音或重做素材`;
  }
  if (def.id === 'retention-3s') {
    return `3 秒留存比前 ${windowDays} 天窗口低 ${pct(delta)} ⇒ 问题在开场：下一集首镜给冲突、第一句台词前置，开场镜头控制在 2 个以内（storyboard-artist 分镜师 + dop 摄影指导落实），改后连看 3 天 3 秒留存是否回到基线`;
  }
  if (def.id === 'read-through-rate') {
    return `追读率比前 ${windowDays} 天窗口低 ${pct(delta)} ⇒ 章尾缺未解的问题：下一话（${unit}）结尾补一个钩子（lead-writer 主笔调整章末），同时看完读率是否同步下滑，同步掉则是中段铺垫太长不是结尾问题`;
  }
  return `${def.label} 比前 ${windowDays} 天窗口低 ${pct(delta)} ⇒ 交给 readthrough-analyst 数据分析师定位变化发生在哪一天，再对着那天的发布/剪辑改动查原因`;
}

/**
 * 逐 `(work,unit)` 的回流分析（趋势 + 异常 + 下一步建议）。
 *
 * 口径：
 * - 对象与 `metricGapBoard` 同一套（有 video-segment 行的 `(work,unit)`）；跟踪指标按 line 分组。
 * - 窗口 = 含 `opts.asOfDate`（默认今天）往前 `windowDays`（默认 7）天；均值只算窗口内的上报值。
 * - 环比方向 `trend` 比较本窗口均值与**前一等长窗口**均值：up/down/flat；前窗口无数据 ⇒ `unknown`。
 * - 异常只有两条规则（阈值可调，口径写死避免自造标准）：
 *   ① `掉点秒` 最新值 > `dropSecondsThreshold`（默认 3 秒）⇒ baseline=阈值、delta=latest−阈值；
 *   ② `完播率`/`3 秒留存`/`追读率` 最新值比前一窗口均值低超过 `declinePctThreshold`（默认 5 个百分点）
 *      ⇒ baseline=前窗口均值、delta=latest−前窗口均值；两窗口都得有数据才判。
 *   其余指标只报数值不做判定（本项目没给它们标准，不自造）。
 * - **窗口内没有任何上报值的指标进 `noData`（只列指标名），不给任何数值结论**；
 *   窗口外有旧值的另记在 `stale`（说明是数据旧了不是没有数据）。
 *
 * @param {object} store kv store 句柄
 * @param {object} [opts] `{asOfDate?, tzOffsetMinutes?, windowDays?, dropSecondsThreshold?, declinePctThreshold?, work?, unit?}`
 * @returns {Promise<{asOfDate,windowDays,from,to,thresholds,units:Array,skipped:Array,notes:Array}>}
 */
export async function dailyDigest(store, opts = {}) {
  const windowDays = Number.isFinite(+opts.windowDays) && +opts.windowDays > 0 ? Math.trunc(+opts.windowDays) : DEFAULT_WINDOW_DAYS;
  const dropThreshold = Number.isFinite(+opts.dropSecondsThreshold) ? +opts.dropSecondsThreshold : DEFAULT_DROP_SECONDS_THRESHOLD;
  const declinePct = Number.isFinite(+opts.declinePctThreshold) ? +opts.declinePctThreshold : DEFAULT_DECLINE_PCT_THRESHOLD;
  const DECLINE = new Set(['completion-rate', 'retention-3s', 'read-through-rate']);

  if (!store) {
    return { asOfDate: null, windowDays, from: null, to: null, thresholds: { dropSeconds: dropThreshold, declinePct }, units: [], skipped: [{ work: null, unit: null, reason: '存储未就绪 ⇒ 读不到台账' }], notes: [] };
  }
  const g = await readLedger(store, opts);
  const { asOfDate } = g;
  if (asOfDate === null) {
    return { asOfDate: null, windowDays, from: null, to: null, thresholds: { dropSeconds: dropThreshold, declinePct }, units: [], skipped: g.skipped, notes: ['算不出「今天」是哪一天：asOfDate 与机器时区都不可用'] };
  }
  const from = windowStart(asOfDate, windowDays);
  const prevTo = windowStart(from, 1); // 前一窗口结束日 = 本窗口起始日前一天
  const prevFrom = windowStart(prevTo, windowDays);
  const notes = [];
  if (!g.units.length) {
    notes.push('台账里没有任何 video-segment 行 ⇒ 没有已生成的视频段可分析（先用 company_record_video 上报段）');
  }

  const units = [];
  for (const u of g.units) {
    if (opts.work && u.work !== opts.work) continue;
    if (opts.unit && u.unit !== opts.unit) continue;
    const metrics = [];
    const anomalies = [];
    const noData = [];
    const stale = [];
    for (const def of trackedMetrics(u.line)) {
      const rows = matchedRows(g.metricRows, u.work, u.unit, def);
      const inWindow = [];
      let lastEver = null;
      let lastEverDay = null;
      for (const r of rows) {
        const day = localDay(r?.at, opts.tzOffsetMinutes);
        if (!day) continue;
        lastEver = valueOf(r);
        lastEverDay = day;
        // 窗口起点算不出来（asOfDate 是 `2026-13-40` 这种语义非法串）⇒ 不做边界过滤，
        // 否则 `'2026-12-09' >= null` 恒 false，明明有读数也会被误报成「没数据」。
        if (from === null || (day >= from && day <= asOfDate)) inWindow.push({ day, value: valueOf(r) });
      }
      if (!inWindow.length) {
        noData.push(def.label);
        if (lastEverDay !== null) stale.push({ metric: def.label, lastDay: lastEverDay, gapDays: dayDiff(lastEverDay, asOfDate) });
        continue;
      }
      // 同日多条按 (seq,at) 已升序 ⇒ 末位即当天最新
      const byDay = new Map();
      for (const p of inWindow) byDay.set(p.day, p.value);
      const vals = [...byDay.values()].filter((v) => Number.isFinite(v));
      const lastPoint = inWindow[inWindow.length - 1];
      const latest = roundValue(lastPoint.value, def.unit);
      const mean = vals.length ? roundValue(vals.reduce((a, b) => a + b, 0) / vals.length, def.unit) : null;

      const prevRows = rows.filter((r) => {
        const day = localDay(r?.at, opts.tzOffsetMinutes);
        return day !== null && day >= prevFrom && day <= prevTo;
      });
      const prevByDay = new Map();
      for (const r of prevRows) {
        const day = localDay(r?.at, opts.tzOffsetMinutes);
        prevByDay.set(day, valueOf(r));
      }
      const prevVals = [...prevByDay.values()].filter((v) => Number.isFinite(v));
      const prevMean = prevVals.length ? roundValue(prevVals.reduce((a, b) => a + b, 0) / prevVals.length, def.unit) : null;
      const deltaVsPrevWindow = (prevMean !== null && Number.isFinite(lastPoint.value)) ? roundValue(lastPoint.value - prevMean, def.unit) : null;
      let trend = 'unknown';
      if (mean !== null && prevMean !== null) trend = mean > prevMean ? 'up' : (mean < prevMean ? 'down' : 'flat');

      let anomaly = null;
      if (def.id === 'drop-seconds' && Number.isFinite(lastPoint.value) && lastPoint.value > dropThreshold) {
        anomaly = {
          metric: def.label, latest, baseline: dropThreshold,
          delta: roundValue(lastPoint.value - dropThreshold, def.unit),
          hint: hintFor(def, 'drop-seconds', { latest, delta: lastPoint.value, windowDays, unit: u.unit }),
        };
      } else if (DECLINE.has(def.id) && prevMean !== null && Number.isFinite(lastPoint.value)
        && (prevMean - lastPoint.value) > declinePct) {
        anomaly = {
          metric: def.label, latest, baseline: prevMean,
          delta: roundValue(lastPoint.value - prevMean, def.unit),
          hint: hintFor(def, 'decline', { latest, delta: prevMean - lastPoint.value, windowDays, unit: u.unit }),
        };
      }
      if (anomaly) anomalies.push(anomaly);
      metrics.push({
        metric: def.label, metricId: def.id, unitKind: def.unit,
        latest, latestDay: lastPoint.day, n: byDay.size,
        mean, prevWindow: { from: prevFrom, to: prevTo, mean: prevMean, n: prevByDay.size },
        trend, deltaVsPrevWindow, anomaly,
        source: sourceOf(rows[rows.length - 1]),
      });
    }
    units.push({
      work: u.work, unit: u.unit, line: u.line, lineKnown: u.lineKnown, segments: u.segments,
      window: { from, to: asOfDate, days: windowDays },
      metrics, anomalies, noData, stale,
    });
  }

  return {
    asOfDate, windowDays, from, to: asOfDate,
    thresholds: { dropSeconds: dropThreshold, declinePct },
    units, skipped: g.skipped, notes,
  };
}
