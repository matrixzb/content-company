/**
 * 花费中心的数据源层（PLAN §十一 P0 + §八-7「监控要含钱」）。
 *
 * 分层口径（与 tests/costs.test.js 的注释同源）：
 *  - `/api/content-company/costs` 是「读已落盘流水」的接口，不是「实时用量」的接口：
 *    它只读 costs/ 目录里的流水 json，**不扫盘、不写盘**（K1/K2/K6 靠这条守住）。
 *  - 扫盘聚合走这里，由 `/api/content-company/costs/scan` 显式触发，
 *    聚合结果落成流水行（一份 json 一条），下次 /costs 就读到了。
 *
 * 三条铁律（都写进回执，不靠调用方猜）：
 *  1. **fail-open**：任何一层读不到都在 notes 里说明并继续，绝不 throw——
 *     面板白屏比读数缺一角贵得多。
 *  2. **绝不编数**：没有来源的量（token 单价、视频段数、发布成本）返回 null，
 *     由汇总侧标 unknown，绝不从「秒数 × 猜测单价」反推 cents。
 *  3. **有上限**：只扫最近 windowDays 天、最近 maxSessions 个会话文件，
 *     并在回执里标 scanned/window，避免每次刷新全量扫盘。
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// 分镜表预算（T5②）复用 T3 落地的通配前置与体检，避免两套找文件/解析口径。
// tools.js 只 import node:fs/path，不会反向依赖本文件 ⇒ 无循环 import。
import { STAGE_INPUT_GLOBS, matchAnyInput, resolveWorkDir } from './tools.js';

/** 会话用量扫描的默认边界（刻意保守：面板刷新不该扫全量历史）。 */
export const COST_SCAN_DEFAULTS = {
  windowDays: 30,
  maxSessions: 50,
  maxBytesPerFile: 64 * 1024 * 1024,
};

/** token 用量行：没有单价来源时 cents 必须是 null（不是 0），见铁律 2。 */
export const USAGE_ROW_SOURCE = 'sessions.v4.jsonl.zstd';

/** 空会话（没有 assistant usage）的共用措辞：合并成一条，别把 notes 刷成几十行。 */
export const NO_USAGE_NOTE = '有会话里没有带 usage 的 assistant 行（跳过，没扫不等于没花）';

/** 去重 + 截断：fail-open 的说明要能看完，不能刷爆面板。 */
const dedupeNotes = (notes, max = 12) => {
  const seen = new Map();
  notes.filter(Boolean).forEach((n) => seen.set(n, (seen.get(n) || 0) + 1));
  const out = [...seen.entries()].map(([n, c]) => (c > 1 ? `${n}（×${c}）` : n));
  if (out.length <= max) return out;
  return [...out.slice(0, max), `另 ${out.length - max} 条同类说明未列出`];
};

/**
 * 读画布的每秒单价（`~/.dsh/infinite-canvas/config.json` → production.videoUnitPricePerSecond）。
 * 读不到返回 `{ unitPricePerSecond: null, note }`——不猜价。
 */
export const readVideoUnitPrice = ({ configPath, fsImpl = fs } = {}) => {
  const file = configPath || path.join(process.env.HOME || '', '.dsh', 'infinite-canvas', 'config.json');
  try {
    const cfg = JSON.parse(fsImpl.readFileSync(file, 'utf8'));
    const raw = cfg?.production?.videoUnitPricePerSecond;
    const price = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(price)) return { unitPricePerSecond: null, source: file, note: `${file} 里没有可用的 production.videoUnitPricePerSecond` };
    return { unitPricePerSecond: price, source: file, note: null };
  } catch (error) {
    return { unitPricePerSecond: null, source: file, note: `读不到视频单价（${error.code || error.name}: ${error.message}）` };
  }
};

/** 会话目录下的 session.v4.jsonl.zstd：按 mtime 倒序取，超出窗口的直接不扫。 */
export const listSessionFiles = ({ sessionsRoot, windowDays = COST_SCAN_DEFAULTS.windowDays, maxSessions = COST_SCAN_DEFAULTS.maxSessions, now = Date.now(), fsImpl = fs } = {}) => {
  const found = [];
  const skipped = { unreadableDir: 0, outsideWindow: 0 };
  let rootExists = true;
  try {
    const slugs = fsImpl.readdirSync(sessionsRoot, { withFileTypes: true });
    slugs.forEach((slug) => {
      if (!slug.isDirectory()) return;
      const slugDir = path.join(sessionsRoot, slug.name);
      let sessions = [];
      try { sessions = fsImpl.readdirSync(slugDir, { withFileTypes: true }); } catch { skipped.unreadableDir += 1; return; }
      sessions.forEach((sess) => {
        if (!sess.isDirectory()) return;
        const file = path.join(slugDir, sess.name, 'session.v4.jsonl.zstd');
        let st = null;
        try { st = fsImpl.statSync(file); } catch { return; }
        if (!st.isFile() || !Number.isFinite(st.mtimeMs)) return;
        found.push({ file, slug: slug.name, session: sess.name, mtimeMs: st.mtimeMs, size: st.size });
      });
    });
  } catch (error) {
    rootExists = false;
  }
  const cutoff = now - windowDays * 86400000;
  const inWindow = found.filter((f) => f.mtimeMs >= cutoff);
  skipped.outsideWindow = found.length - inWindow.length;
  inWindow.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const picked = inWindow.slice(0, maxSessions);
  return { files: picked, scannedWindow: { cutoff, windowDays, maxSessions }, skipped, rootExists, discovered: found.length };
};

/**
 * 扫一个 session.v4.jsonl.zstd，累加 assistant 行的 usage。
 * 实测落点：`line.type === 'assistant/message'` 的 `line.data.usage`
 * = `{inputTokens, outputTokens, totalTokens, cacheReadTokens}`（`data.stream.*.chunk.usage` 是同值副本，不重复计）。
 * 任何一步失败都返回 note，不 throw。
 */
export const scanSessionFile = ({ file, maxBytes = COST_SCAN_DEFAULTS.maxBytesPerFile, fsImpl = fs } = {}) => {
  const empty = { usage: null, steps: 0, note: null };
  try {
    const st = fsImpl.statSync(file);
    if (!Number.isFinite(st.size) || st.size > maxBytes) {
      return { ...empty, note: `${path.basename(file)} 超过 ${maxBytes} 字节上限，跳过（没扫不等于没花）` };
    }
    const text = zlib.zstdDecompressSync(fsImpl.readFileSync(file)).toString('utf8');
    let input = 0;
    let output = 0;
    let cacheRead = 0;
    let steps = 0;
    text.split('\n').forEach((line) => {
      if (!line || line.indexOf('usage') < 0) return;
      let obj = null;
      try { obj = JSON.parse(line); } catch { return; }
      const usage = obj?.type === 'assistant/message' ? obj?.data?.usage : null;
      if (!usage || typeof usage !== 'object') return;
      const i = Number(usage.inputTokens);
      const o = Number(usage.outputTokens);
      const c = Number(usage.cacheReadTokens);
      if (!Number.isFinite(i) && !Number.isFinite(o)) return;
      input += Number.isFinite(i) ? i : 0;
      output += Number.isFinite(o) ? o : 0;
      cacheRead += Number.isFinite(c) ? c : 0;
      steps += 1;
    });
    if (!steps) return { usage: null, steps: 0, note: NO_USAGE_NOTE };
    return { usage: { inputTokens: input, outputTokens: output, cacheReadTokens: cacheRead }, steps, note: null };
  } catch (error) {
    return { ...empty, note: `读不了 ${path.basename(file)}（${error.code || error.name}: ${error.message}）— 跳过该文件` };
  }
};

/**
 * 视频按秒计数：只从**自有** works/stage_log 的行里数（`line`/`stage`/`seconds` 已知就数），
 * 画布侧产物没有可靠来源（canvas-data 是 sqlite + 阶段机 json，没有可读的「已完成视频段数」），
 * 数不到就 segments:null + note。绝不猜段数、绝不猜秒数。
 */
export const countVideoSegments = ({ stageRows = [], unitPricePerSecond = null } = {}) => {
  const notes = [];
  const seen = new Set();
  let segments = 0;
  let seconds = 0;
  let untagged = 0;
  stageRows.forEach((row, index) => {
    if (row?.stage !== 'generating' && row?.stage !== 'delivered') return;
    // 去重键必须含**段标识**：只按 work::unit::stage 会把同一集的多段折成一段（真 bug，
    // 一段一条流水行时也只数到 1）。段标识优先取上报的 segment；
    // 没有标识时退回 seq / event 这类可区分值，再退回行序 —— 宁可各算一段，绝不瞎折。
    const seg = row?.segment ?? row?.detail?.segment ?? null;
    if (seg === null) untagged += 1;
    const id = seg ?? (row?.seq != null ? `seq:${row.seq}` : null)
      ?? (row?.event != null ? `event:${row.event}` : null)
      ?? `row:${index}`;
    const key = `${row?.work || ''}::${row?.unit || ''}::${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    segments += 1;
    const s = Number(row?.seconds ?? row?.detail?.seconds);
    if (Number.isFinite(s)) seconds += s;
  });
  if (!segments) notes.push('视频段数 unknown：自有 stage_log 里没有 generating/delivered 行（画布侧段数没有可读来源，不猜）');
  else if (!seconds) notes.push(`已数到 ${segments} 段，但每段秒数没有记录 ⇒ 按秒金额仍为 unknown`);
  if (segments && untagged) notes.push(`${untagged}/${segments} 段的行里没有 segment 标识 ⇒ 按 seq/event 区分计数（同一段若在 generating 与 delivered 各记一行，可能被数成两段；用 company_record_video 上报可避免）`);
  const priceKnown = Number.isFinite(unitPricePerSecond);
  const cents = priceKnown && seconds > 0 ? Math.round(seconds * unitPricePerSecond * 100) : null;
  if (segments && seconds && !priceKnown) notes.push('读不到每秒单价 ⇒ 视频金额标 unknown');
  return { segments, seconds: seconds || null, unitPricePerSecond: priceKnown ? unitPricePerSecond : null, cents, notes };
};

/**
 * 预算的第二来源：**落盘分镜表**（T5②）。stage_log 没上报段行时，
 * 用 T3 的 `matchAnyInput` + `inspectShotTable` 读 `storyboard/shots-*.md`
 * 得出 `{shots, totalSeconds}`——找文件的逻辑一律复用 `STAGE_INPUT_GLOBS`，
 * 这里绝不另写一套 glob（两处口径必须同源，否则 T3 的闸与 T5 的预算会打架）。
 *
 * 金额口径与 `countVideoSegments`:166 **完全一致**：`cents = 总秒数 × 每秒单价`。
 * `shots`（镜数）是**展示的维度**，不参与相乘——分镜表的 totalSeconds 已经是各镜
 * 时长之和，再乘一次镜数会把预算放大一个数量级。
 * @param {{worksRoot:string, workIds?:string[], unitPricePerSecond?:number|null,
 *          line?:string, stage?:string}} opts
 * @returns {{works:Array<{work:string,shots:number|null,seconds:number|null,
 *            unitPricePerSecond:number|null,cents:number|null,source:string,
 *            file:string|null,note:string|null}>, notes:string[]}}
 */
export const countVideoFromShotTables = ({
  worksRoot, workIds = [], unitPricePerSecond = null, line = 'video', stage = 'shots_ready',
} = {}) => {
  const notes = [];
  const works = [];
  const entries = (STAGE_INPUT_GLOBS[line] && STAGE_INPUT_GLOBS[line][stage]) || [];
  if (!entries.length) {
    return { works, notes: [`没有 ${line}.${stage} 的通配前置登记 ⇒ 分镜表预算无从读起（不猜路径）`] };
  }
  if (!worksRoot) return { works, notes: ['worksRoot 未配置 ⇒ 读不到分镜表（不猜路径）'] };
  workIds.filter(Boolean).forEach((workId) => {
    let dir = null;
    try {
      dir = resolveWorkDir(worksRoot, workId);
    } catch (error) {
      notes.push(`${workId}：作品目录名不可用（${error.message}）⇒ 分镜表跳过`);
      return;
    }
    if (!fs.existsSync(dir)) {
      notes.push(`${workId}：works 下没有这个作品目录 ⇒ 镜数/秒数 unknown`);
      return;
    }
    let hit = null;
    let tableNote = null;
    entries.forEach((entry) => {
      if (hit) return;
      const m = matchAnyInput(dir, entry.pattern, entry.label, entry.require || null);
      if (m.matched && Number(m.shots) > 0 && Number(m.totalSeconds) > 0) {
        hit = m;
        return;
      }
      if (m.matched) tableNote = `${workId}：${entry.label} 命中 ${m.matched} 但内容不合格（${m.reason || '镜数或总时长不可解析'}）`;
    });
    if (!hit) {
      notes.push(tableNote || `${workId}：没有可解析的分镜表（${entries.map((e) => e.label).join('、')}）⇒ 预算的镜数/秒数 unknown，不按 0 计`);
      works.push({ work: workId, shots: null, seconds: null, unitPricePerSecond: Number.isFinite(unitPricePerSecond) ? unitPricePerSecond : null, cents: null, source: 'shot-table', file: null, note: '分镜表不可解析 ⇒ unknown' });
      return;
    }
    const priceKnown = Number.isFinite(unitPricePerSecond);
    const cents = priceKnown && hit.totalSeconds > 0 ? Math.round(hit.totalSeconds * unitPricePerSecond * 100) : null;
    works.push({
      work: workId,
      shots: hit.shots,
      seconds: hit.totalSeconds,
      unitPricePerSecond: priceKnown ? unitPricePerSecond : null,
      cents,
      source: 'shot-table',
      file: hit.matched,
      note: cents === null ? '读不到每秒单价 ⇒ 秒数镜数照给、金额 unknown（不猜价、不按 0 计）' : null,
    });
  });
  return { works, notes };
};

/** 发布成本：目前没有任何真实来源（抖音/B 站投稿不产生可读数），一律 null + note。 */
export const publishCostReading = () => ({
  cents: null,
  note: '发布成本 unknown：暂无真实数据源（平台投稿不产生可读数），不编数',
});

/**
 * 把一次扫描的结果落成流水行（一份 json 一条，文件名带时间戳）。
 * 返回 `{ written: [绝对路径], note }`；写失败只记 note，不 throw。
 */
export const writeCostRows = (dir, rows, { fsImpl = fs, stamp = new Date() } = {}) => {
  const written = [];
  const notes = [];
  const tag = stamp.toISOString().replace(/[-:]/g, '').replace(/\..+$/, '');
  try {
    fsImpl.mkdirSync(dir, { recursive: true });
  } catch (error) {
    return { written, note: `写不进 ${dir}（${error.code || error.name}: ${error.message}）— 本次聚合未落盘` };
  }
  rows.forEach((row, i) => {
    try {
      const file = path.join(dir, `${tag}-${String(i + 1).padStart(2, '0')}-${row.kind}-${row.source || 'row'}.json`);
      fsImpl.writeFileSync(file, `${JSON.stringify({ ...row, writtenAt: stamp.toISOString() }, null, 2)}\n`);
      written.push(file);
    } catch (error) {
      notes.push(`第 ${i + 1} 行落盘失败（${error.code || error.name}: ${error.message}）`);
    }
  });
  return { written, note: notes.length ? notes.join('; ') : null };
};

/**
 * 扫盘聚合成流水行：token 实测用量（不含钱）+ 视频按秒估算（有单价+秒数才含钱）。
 * 返回 `{ rows, scanned, window, usageTotals, video, publish, notes }`——
 * `scanned` / `window` 是刻意的自证字段，让面板能看出「这次只扫了最近 N 天 / M 个会话」。
 */
export const collectCostRows = ({
  sessionsRoot,
  stageRows = [],
  windowDays = COST_SCAN_DEFAULTS.windowDays,
  maxSessions = COST_SCAN_DEFAULTS.maxSessions,
  unitPricePerSecond = null,
  now = Date.now(),
  fsImpl = fs,
} = {}) => {
  const notes = [];
  const root = sessionsRoot || path.join(process.env.HOME || '', '.dsh', 'sessions');
  const listing = listSessionFiles({ sessionsRoot: root, windowDays, maxSessions, now, fsImpl });
  if (!listing.rootExists) notes.push(`读不到会话根目录 ${root} ⇒ token 用量本次为 unknown`);
  if (listing.skipped.outsideWindow) notes.push(`${listing.skipped.outsideWindow} 个会话在窗口（${windowDays} 天）外，未扫`);
  if (listing.discovered > listing.files.length + listing.skipped.outsideWindow) {
    notes.push(`窗口内还有 ${listing.discovered - listing.skipped.outsideWindow - listing.files.length} 个会话超出 maxSessions=${maxSessions}，未扫`);
  }
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let steps = 0;
  const perSession = [];
  listing.files.forEach((f) => {
    const scan = scanSessionFile({ file: f.file, fsImpl });
    if (scan.note) notes.push(scan.note);
    if (!scan.usage) return;
    inputTokens += scan.usage.inputTokens;
    outputTokens += scan.usage.outputTokens;
    cacheReadTokens += scan.usage.cacheReadTokens;
    steps += scan.steps;
    perSession.push({ session: f.session, slug: f.slug, mtimeMs: f.mtimeMs, usage: scan.usage, steps: scan.steps });
  });
  const rows = [];
  if (steps) {
    rows.push({
      kind: 'measured',
      source: USAGE_ROW_SOURCE,
      work: null,
      unit: null,
      usage: { input: inputTokens, cached: cacheReadTokens, output: outputTokens },
      cents: null,
      note: 'token 单价没有可读来源 ⇒ 只计用量不折钱（不猜价）',
      window: { days: windowDays, sinceIso: new Date(now - windowDays * 86400000).toISOString() },
      steps,
    });
  } else if (listing.rootExists) {
    notes.push('窗口内没有可读的 usage 数据 ⇒ token 用量本次为 unknown（不是 0）');
  }
  const video = countVideoSegments({ stageRows, unitPricePerSecond });
  video.notes.forEach((n) => notes.push(n));
  if (video.segments) {
    rows.push({
      kind: 'estimate',
      source: 'stage_log.generating',
      work: video.work || null,
      unit: null,
      segments: video.segments,
      seconds: video.seconds,
      unitPricePerSecond: video.unitPricePerSecond,
      cents: video.cents,
      note: video.cents === null ? '秒数或单价缺失 ⇒ 金额 unknown，不按 0 计' : null,
    });
  }
  const publish = publishCostReading();
  notes.push(publish.note);
  return {
    rows,
    scanned: { sessions: listing.files.length, files: listing.files.length, steps, perSession: perSession.length },
    window: { days: windowDays, maxSessions, sinceIso: new Date(now - windowDays * 86400000).toISOString() },
    usageTotals: steps ? { inputTokens, outputTokens, cacheReadTokens, steps } : null,
    video,
    publish,
    notes: dedupeNotes(notes),
  };
};
