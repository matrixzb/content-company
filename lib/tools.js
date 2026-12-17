/**
 * content-company — 工具面（只有 4 个工具）。
 *
 * 硬约束：
 *  - 这些工具**绝不**触发任何生成或人工闸（不碰豆包 confirmText、画布批准令牌、
 *    beat awaiting_author、抖音 mode:"publish"）。派单只写 handoffs + stage_log。
 *  - 工具白名单 fail closed：席位 tools_allow 里的名字必须在 KNOWN_TOOLS 里显式登记，
 *    未登记一律拒绝（宁可漏不可错）。
 *  - 作品正文在 worksRoot/<作品名>，插件只读，不写作品正文。
 *
 * 书写纪律（本项目已三次踩坑，务必遵守）：块注释里**绝不能**出现「星号紧跟斜杠」
 * 的 glob 写法——它会把注释提前闭合，造成整个文件级 SyntaxError
 * （已知三次：lib/tools.js:293、tests/write-boundary.test.js:53、tests/costs.test.js:13）。
 * 注释与文档里要写路径样例时，用 <日期>/<会话>、dir/ 前缀、dir/* 这类形式替代。
 */

import fs from 'node:fs';
import path from 'node:path';
import { gateEvidence } from './gate-evidence.js';

/**
 * 阶段口径（C2 已定，ADR-0004 口径写进 docs/stage-map.md）：
 * **一条线一条序**，不存在全公司统一的阶段序。
 * - video 线**按画布十态镜像**（不重编号）：assets 在 script **之前**——
 *   画布靠角色/场景参考图保跨镜一致性，先出资产再拆镜是它的前提，
 *   与网文线（插图在 qc 之后）方向相反，混用会让视频线的前置判定全线误报。
 *   权威来源：@ninkch/dsh-infinite-canvas/production.js:27 PRODUCTION_STAGES。
 * - novel 线保留 design.md §2 的序，插图（assets）排在 qc 之后，另立一列
 *   `ILLUSTRATION`，只作时机说明，不参与视频线判定。
 * - 映射：画布 `delivered` ≡ 本插件 `publish`；画布闸号一律带前缀
 *   （`canvas:G2` / `doubao:G2`，C5），阶段名不共享闸号。
 * works / stage_log 行必须带 (work, line, chapter|episode) 两维（C4）。
 */
export const LINES = ['novel', 'video', 'comic'];

export const LINE_STAGES = {
  novel: ['brief', 'bible', 'script', 'draft', 'verify', 'qc', 'assets', 'post', 'publish'],
  video: ['brief', 'bible', 'assets', 'script', 'storyboard', 'shots_ready', 'generating', 'qc', 'post', 'publish'],
  // 漫画线十段（docs/PLAN-ONE-PLUGIN.md §10.6，2026-12-17 落盘）：C1 brief / C2 bible / C3 assets /
  // C4 script / C5 storyboard（分格脚本，≠影视分镜）/ C6 generating / C7 lettering（三线唯一新段名）/
  // C8 qc / C9 post / C10 publish。一条线一条序（docs/stage-map.md C2 裁定），不复用视频线序。
  comic: ['brief', 'bible', 'assets', 'script', 'storyboard', 'generating', 'lettering', 'qc', 'post', 'publish'],
};

/** 网文插图时机（独立于视频线的 assets）：正文过终审后才配图，不反向影响视频线。 */
export const ILLUSTRATION = { line: 'novel', stage: 'assets', afterStage: 'qc', note: '网文插图：qc 之后' };

/** 三线阶段的并集，只用于枚举校验与席位 stage 字段合法性。 */
export const STAGES = [...new Set([...LINE_STAGES.video, ...LINE_STAGES.novel, ...LINE_STAGES.comic])];

/**
 * 回流度量的**受控词表**（§2 T2 / B15 数据跟踪 + B16 反馈回灌）。
 *
 * 为什么要词表而不是自由字符串：验收标准写着「写不进未知 metric 名要报错而不是静默」
 * （`docs/P1-VIDEO-SCOPE.md:66`）。自由字符串会让「完播率」「完播」「completion」
 * 变成三个互不相认的键，拆解树上同一指标长出三行，回流数据就永远对不齐——
 * 这正是 B16「哪一秒掉点 → 回灌 B6」那条链断掉的形状。
 * - `id` 是落库与读数用的稳定键；`aliases` 只作为**输入别名**（含中文名），不入库。
 * - `unit` 决定数值语义：`percent` 是 0–100 的百分数（不是 0–1 的小数），
 *   `seconds` 是绝对秒数（掉点位置用这个），`count` 是计数，`score` 是 [-1,1] 的情绪分。
 * - `lines` 只作说明（哪些线常用），**不做硬限制**：网文线也会看完读率。
 */
export const COMPANY_METRICS = [
  { id: 'completion-rate', label: '完播率', unit: 'percent', min: 0, max: 100, aliases: ['完播率', '完播'], lines: ['video'] },
  { id: 'retention-3s', label: '3 秒留存', unit: 'percent', min: 0, max: 100, aliases: ['3秒留存', '3 秒留存', '三秒留存'], lines: ['video'] },
  { id: 'drop-seconds', label: '掉点秒', unit: 'seconds', min: 0, max: 10 * 3600, aliases: ['掉点秒', '掉点位置', '掉点秒数'], lines: ['video'] },
  { id: 'like-to-follow', label: '点赞转粉率', unit: 'percent', min: 0, max: 100, aliases: ['点赞转粉率', '点赞转粉'], lines: ['video'] },
  { id: 'comment-sentiment', label: '评论区情绪', unit: 'score', min: -1, max: 1, aliases: ['评论区情绪', '情绪倾向'], lines: ['video', 'novel'] },
  { id: 'read-through-rate', label: '追读率', unit: 'percent', min: 0, max: 100, aliases: ['追读率', '追读'], lines: ['novel'] },
  { id: 'finish-rate', label: '完读率', unit: 'percent', min: 0, max: 100, aliases: ['完读率', '完读'], lines: ['novel'] },
  { id: 'pay-conversion-rate', label: '付费转化率', unit: 'percent', min: 0, max: 100, aliases: ['付费转化率', '付费转化'], lines: ['novel'] },
  { id: 'hot-item-adopted', label: '采纳热点条目', unit: 'count', min: 0, max: Number.MAX_SAFE_INTEGER, aliases: ['采纳热点条目', '采纳热点'], lines: ['video', 'novel'] },
];

const METRIC_INDEX = new Map();
for (const m of COMPANY_METRICS) {
  METRIC_INDEX.set(m.id, m);
  METRIC_INDEX.set(m.label, m);
  for (const a of m.aliases) METRIC_INDEX.set(a, m);
}

/** 允许出现在报错提示里的别名（给调用方看清能填什么）。 */
export const METRIC_NAMES = COMPANY_METRICS.map((m) => m.label);

/**
 * 把输入的 metric 名归一到词表条目。未知名**报错并列出可用名**，不静默收下。
 * @returns {{ ok: true, metric: typeof COMPANY_METRICS[number], input: string } | { ok: false, error: string }}
 */
export function normalizeMetric(raw) {
  const input = typeof raw === 'string' ? raw.trim() : raw;
  if (!input) return { ok: false, error: `metric 必填（可用名：${METRIC_NAMES.join(' / ')}）` };
  const hit = METRIC_INDEX.get(input) || METRIC_INDEX.get(String(input).toLowerCase());
  if (!hit) {
    return { ok: false, error: `未知 metric：${JSON.stringify(raw)}。回流度量走受控词表，可用名：${METRIC_NAMES.join(' / ')}（或对应 id，如 ${COMPANY_METRICS.map((m) => m.id).join(' / ')}）——不收自由字符串，否则同一指标会散成互不相认的几个键` };
  }
  return { ok: true, metric: hit, input };
}

/**
 * 按条目的 unit 校验数值。数字字符串（'42.5'）接受；NaN/布尔/字符串非数一律打回。
 * 打回而不是截断：越界值通常是单位搞错（0–1 的小数 vs 百分数），静默收下就是把错数记账。
 * @returns {string | null} 错误说明；通过返回 null
 */
export function checkMetricValue(metric, raw) {
  if (raw === undefined || raw === null || raw === '') return 'value 必填（该度量的实际数值）：没有真实读数就别上报，插件不替你编数';
  const numeric = typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) {
    return `value 必须是有限数字：收到 ${JSON.stringify(raw)}（${metric.unit} 口径）`;
  }
  if (numeric < metric.min || numeric > metric.max) {
    const unitHint = metric.unit === 'percent' ? '，percent 口径是 0–100 的百分数（不是 0–1 的小数）' : '';
    return `value 越界：${numeric} 不在 [${metric.min}, ${metric.max}] 内（${metric.label} 是 ${metric.unit} 口径${unitHint}）`;
  }
  if (metric.unit === 'count' && !Number.isInteger(numeric)) {
    return `value 必须是整数计数（${metric.label} 是 count 口径）：收到 ${numeric}`;
  }
  if (metric.unit === 'count' && numeric < 0) return `value 不能为负计数：收到 ${numeric}`;
  return null;
}

/** 某条线的阶段序；未知 line 时退回并集（保守：判定会如实报缺）。 */
export function stagesOf(line) {
  return LINE_STAGES[line] || STAGES;
}

/** 每阶段的前置：work 目录里必须存在的文件（相对路径），以及是否需要人工闸。 */
export const STAGE_REQUIREMENTS = {
  brief: { inputs: [], humanRequired: false, note: '立项：把创意落成 brief.md' },
  bible: { inputs: ['brief.md'], humanRequired: false, note: '设定集：世界观/角色/场景/道具' },
  // G-script 剧本闸（docs/PLAN-ONE-PLUGIN.md:309）：剧本/正文初稿在进分镜或进审稿
  // **之前**必须由出品人过闸。它是方向闸，不替代 G2/G3/G4 的质量复核（PLAN:318）。
  script: {
    inputs: ['bible.md'], humanRequired: true, gate: 'G-script', batchable: true,
    note: '剧本/大纲成稿：过 G-script（人工闸，可整批批准）后才能进分镜/进审稿',
  },
  draft: { inputs: ['script.md'], humanRequired: false, note: '正文（章）——由常驻执行会话写，不在公司 session 内做' },
  verify: { inputs: ['draft'], humanRequired: false, note: '连续性/设定一致性校对' },
  qc: { inputs: ['draft', 'verify'], humanRequired: false, note: '去味改写 + 审稿人终审' },
  assets: { inputs: ['bible.md'], humanRequired: true, note: '媒体资产（角色/场景参考图）：视频线在 script 之前，人工闸在执行侧（画布 G1）' },
  storyboard: { inputs: ['script.md'], humanRequired: false, note: '画布拆镜：内容来自上游剧本连线，不复制剧本全文' },
  shots_ready: { inputs: ['script.md'], humanRequired: false, note: '分镜表已拆完，G2 校验通过（闸号 canvas:G2）' },
  generating: { inputs: ['script.md'], humanRequired: true, note: '按秒计费的批量生成：需画布批准令牌（quoteId=预算指纹），公司侧绝不代按' },
  // 漫画线 C7（docs/PLAN-ONE-PLUGIN.md §10.6）：对白气泡与字效，三线唯一新段名。
  // 前置暂不挂文件：comic 成稿目录约定未定，不硬造；C 岗复核归编剧，非人工闸（§10.6 人工闸仅 C1/C9/C10 出品人）。
  lettering: { inputs: [], humanRequired: false, note: '对白气泡与字效（comic C7）：气泡文案与位置标注／拟声字效／竖滑断句' },
  post: { inputs: [], humanRequired: true, note: '剪辑/字幕/配音：外部能力席位，人工闸在执行侧' },
  publish: { inputs: [], humanRequired: true, note: '发布：默认 draft/private，公司只记录不投递（≡ 画布 delivered）' },
};

/**
 * 发布前的合规审读前置（docs/PLAN-ONE-PLUGIN.md:246 A23 与 :270 B17 都标「发布前必上」，
 * 落地口径见 docs/P1-VIDEO-SCOPE.md §T7）。两条线共用同一份常量：席位
 * seats/compliance-reader.json 只有 `stage:"publish"`、没有 line 维度，网文板与业务板
 * 都写了「发布前必上」⇒ 缺审读就能放行发布，在两条线上是同一个洞。
 * **闸半边早就在**：`GATES['G7-publish-confirm'].stage === 'publish'` ⇒
 * `gatesForStage('publish')` 带它，`company_assign`（index.js:321 传 gateRows）未批即
 * rejected（index.js:336）。缺的只有文件半边：`STAGE_REQUIREMENTS.publish.inputs` 是
 * `[]`，`compliance/review-*.md` 从来没被当前置要求过，所以 B17 可被整轮跳过。
 * label 与席位契约 `output_contract.paths[0]` 逐字一致：打回文字与写域同一个口径。
 */
const COMPLIANCE_REVIEW_PRE = Object.freeze({
  pattern: 'compliance/review-*.md',
  label: 'compliance/review-*.md',
  require: Object.freeze({
    minEntries: 1,
    topics: Object.freeze([
      Object.freeze({ label: '哪些段落有平台风控风险', words: Object.freeze(['风控', '风险']) }),
      Object.freeze({ label: '素材版权来源是否可查', words: Object.freeze(['版权', '授权', '来源', '出处']) }),
    ]),
  }),
});

/**
 * 按线的**通配前置**（docs/P1-VIDEO-SCOPE.md §T3 / B6 分镜质量）。
 * `STAGE_REQUIREMENTS[stage].inputs` 是**精确相对路径**数组，`checkInputs` 只做
 * `fs.existsSync` —— 分镜表这种「一集一份、文件名带集号」的产出塞不进 inputs
 * （`storyboard/shots-*.md` 走 existsSync 会被当成字面文件名，永远判缺）。
 * 所以另立一张表：只有登记了通配的 (line, stage) 才多这一道前置，
 * **没有登记的线/阶段行为完全不变**（T3 时 novel 整条不在此表内；T7 起 novel.publish
 * 也登记，见下——那一条是有意的，不是漏改）。
 * 形状：line → stage → [{ pattern: '目录/前缀*后缀', label, require? }]；
 * pattern 里只有一个 `*`（匹配同目录内任意字符，不跨目录分隔符），label 是打回时
 * 写进 missing / blocked 台账的口径文字。
 * `require` 把前置从「文件存在」升级为「文件内容可解析」（docs/P1-VIDEO-SCOPE.md §T3
 * 口径①，用户已批准）：只校验**可解析性**，绝不判断镜头写得好不好。三条硬规则：
 * `minShots` 数得出多少个镜号行（低于它打回）、`needDuration` 每个镜号行都要带
 * 可解析的秒数、合计总时长要能得出来。时长为什么是硬 fail：按秒计费的金额
 * （T1）与预算单（T5）都直接吃这个数，缺了金额就是假的。
 * 合规前置（§T7 / B17）走同一张表、另一种 `require`：`topics` 是席位 must_answer 的
 * 两问，`minEntries` 要清单真的有条目行——机器只拦「空壳文件冒充审读」，
 * 风险判得对不对仍归 G7 的出品人（见 inspectComplianceReview）。
 */
export const STAGE_INPUT_GLOBS = {
  video: {
    // 影像线的 shots_ready = 「拆镜已完成」：没有落盘的分镜表就谈不上 G2 质量校验；
    // 表在但数不出镜号/秒数，同样不算拆完（画布侧 gateStoryboard 也是这么判的：
    // `Number(s.duration) > 0` 否则 fails「缺少时长（duration 必须为正数）」）。
    shots_ready: [
      {
        pattern: 'storyboard/shots-*.md',
        label: 'storyboard/shots-*.md',
        require: { minShots: 3, needDuration: true },
      },
    ],
    // 影像线的 publish = 「发布前必上」的 B17：没有落盘的合规审读清单就不能进发布。
    publish: [COMPLIANCE_REVIEW_PRE],
  },
  novel: {
    // 网文线的 publish 同一道前置（A23 也标「发布前必上」，席位没有 line 维度）。
    // 这是这张表里 novel 的第一条登记，所以 novel 其余阶段仍与旧版逐字节一致。
    publish: [COMPLIANCE_REVIEW_PRE],
  },
  comic: {
    // 漫画线 C10 上架循例挂合规审读（A23「发布前必上」线别无关，席位没有 line 维度）。
    publish: [COMPLIANCE_REVIEW_PRE],
  },
};

/** 通配（单个 `*`，不跨 `/`）编译成正则；`*` 以外的字符按字面处理。 */
function globToRegExp(pattern) {
  const escaped = String(pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
  return new RegExp(`^${escaped}$`);
}

/**
 * 镜号行识别：兼容分镜表 md 的三种常见写法（口径对齐画布侧 shots 语义——
 * 镜号从 1 递增、每镜一个 `duration` 正数秒，见 infinite-canvas `production.js:369`）：
 *  - 标题式：`## 镜 3` / `### 镜头12：雨夜` / `#### Shot 12`
 *  - 列表式：`- 镜 3` / `【镜 3】` / `镜号：3`
 *  - 表格式：`| 3 | 全景 | … |` / `| 镜3 | … |`（首格是镜号）
 * @returns {boolean} 这一行是不是镜号行
 */
function isShotLine(line) {
  const s = String(line).trim();
  if (!s) return false;
  if (/^\|/.test(s)) return /^\|\s*(?:镜\s*号?\s*)?\d{1,3}\s*(?:\||$)/.test(s);
  return /^(?:[-*+]\s+|#{1,6}\s+|【)?(?:镜\s*号?\s*[:：]?\s*\d{1,3}|镜头\s*\d{1,3}|shot\s*\d{1,3})\b/i.test(s);
}

/**
 * 从一行里解析时长秒数：兼容 `8s` / `8 秒` / `duration: 8` / `0:08`（分:秒），
 * 以及**表格行里除镜号格外**的裸数字（`| 3 | 全景 | 街 | 12 |`）。
 *
 * 裸数字只对以 `|` 开头的行放开：`isShotLine` 已经确认首格是镜号，所以同一行里
 * 后面格子的数字基本只能是时长格——画布侧 shots 的 `duration` 本来就是纯数字秒
 * （见 infinite-canvas production.js:369），不认就会把合法表判成不合格、误伤闸。
 * 取舍：一行里若同时有多个数字格，取**第一个**非首格的数字当时长（常见表格里
 * 时长列就在景别/画面/运镜之后）；代价是「画面」列里写了裸数字（如 `3 个人`）
 * 且该行没有带单位的时长时会被误读成时长——但这比把合法表整批打回代价小。
 * 标题式 / 列表式行不放行裸数字：那里的裸数字（`镜头 2：第 5 次回头`）确实歧义。
 * @returns {number|null} 秒数（正数），解析不出给 null
 */
function parseSecondsOnLine(line) {
  const s = String(line);
  const mmss = s.match(/(?:时长|duration|长度|长)?\s*[:：]?\s*\b(\d{1,2}):([0-5]\d)\b/i);
  if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
  const unit = s.match(/(\d+(?:\.\d+)?)\s*(?:s\b|sec\b|secs?\b|秒)/i);
  if (unit) return positiveSeconds(unit[1]);
  if (/^\s*\|/.test(s)) {
    // 表格行：丢掉镜号格（首格，isShotLine 已保证它是镜号），按格序找第一个裸数字
    const cells = s.split('|');
    if (cells.length && cells[0].trim() === '') cells.shift(); // 行首 `|` 切出的空串
    cells.shift(); // 镜号格
    for (const cell of cells) {
      const bare = cell.match(/\d+(?:\.\d+)?/);
      if (bare) return positiveSeconds(bare[0]);
    }
  }
  return null;
}

/** 秒数字符串 → 正数秒，非正数一律当「没时长」。 */
function positiveSeconds(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * 分镜表内容体检：**只查可解析性，不查质量**（镜写得好不好归 G2 / 画布 gateStoryboard）。
 * @param {string} text 文件正文
 * @param {{minShots?:number, needDuration?:boolean}} require
 * @returns {{ok:boolean, reason:string|null, shots:number, badDuration:number, totalSeconds:number}}
 */
export function inspectShotTable(text, require = {}) {
  const minShots = Number(require.minShots) > 0 ? Number(require.minShots) : 0;
  const lines = String(text).split(/\r?\n/);
  let shots = 0;
  let badDuration = 0;
  let totalSeconds = 0;
  for (const line of lines) {
    if (!isShotLine(line)) continue;
    shots += 1;
    const sec = parseSecondsOnLine(line);
    if (sec === null) badDuration += 1;
    else totalSeconds += sec;
  }
  if (!shots) return { ok: false, reason: '没有任何镜号行', shots, badDuration, totalSeconds };
  if (shots < minShots) {
    return { ok: false, reason: `镜号行不足 ${minShots} 个（实际 ${shots} 个）`, shots, badDuration, totalSeconds };
  }
  if (require.needDuration && badDuration) {
    return { ok: false, reason: `缺可解析时长（${badDuration}/${shots} 镜没有秒数）`, shots, badDuration, totalSeconds };
  }
  if (require.needDuration && !(totalSeconds > 0)) {
    return { ok: false, reason: '总时长不可解析（合计为 0）', shots, badDuration, totalSeconds };
  }
  return { ok: true, reason: null, shots, badDuration, totalSeconds };
}

/**
 * 合规审读清单的体检：**只查「清单真在、两个必答话题落了地」，不判风险本身**
 * （docs/P1-VIDEO-SCOPE.md §T7 口径②；席位 seats/compliance-reader.json 的 notes 也写明
 * 「只出风险清单，不触发发布人工闸」——风险判得对不对归 G7-publish-confirm 的出品人）。
 * 所以这里拦的是空壳：交一份只有标题、没有条目、没答必答问题的文件不能放行发布。
 * 条目行 = 无序/有序列表行或表格数据行（Markdown 表格的分隔行 `| --- |` 不计，
 * 且只有表头没有数据行的表也不算条目——分隔行之后的 `|` 行才是数据行）。
 * @param {string} text 文件正文
 * @param {{minEntries?:number, topics?:{label:string, words:string[]}[]}} require
 * @returns {{ok:boolean, reason:string|null, entries:number, missingTopics:string[]}}
 */
export function inspectComplianceReview(text, require = {}) {
  const minEntries = Number(require.minEntries) > 0 ? Number(require.minEntries) : 1;
  const lines = String(text).split(/\r?\n/);
  let entries = 0;
  let inTableBody = false; // 分隔行之后才是数据行，用来把表头与 `| --- |` 排除掉
  for (const line of lines) {
    if (/^\s*(?:[-*+]|\d+[.)、])\s+\S/.test(line)) {
      entries += 1;
      continue;
    }
    if (/^\s*\|[\s|:]*-[\s|:-]*\|?\s*$/.test(line)) {
      inTableBody = true;
      continue;
    }
    if (/^\s*\|/.test(line)) {
      if (inTableBody) entries += 1;
      continue;
    }
    if (!line.trim()) inTableBody = false;
  }
  const flat = String(text).toLowerCase();
  const missingTopics = (require.topics || [])
    .filter((t) => !(t.words || []).some((w) => flat.includes(String(w).toLowerCase())))
    .map((t) => t.label);
  const reasons = [];
  if (entries < minEntries) reasons.push(`清单没有条目行（实际 ${entries} 条，至少 ${minEntries} 条）`);
  if (missingTopics.length) reasons.push(`未回答「${missingTopics.join('、')}」`);
  return { ok: !reasons.length, reason: reasons.join('；') || null, entries, missingTopics };
}

/**
 * 某阶段的通配前置是否命中：在 workDir 下按 pattern 的目录段列目录、比对文件名；
 * 条目带 `require` 时还要读回正文做可解析性体检（见 inspectShotTable）。
 * @returns {{pattern:string, label:string, matched:string|null, reason:string|null, shots?:number, totalSeconds?:number}}
 *  `matched` 是命中的相对路径；`reason` 只在「文件在但内容不合格」时给出，供上层拼进 missing。
 */
export function matchAnyInput(workDir, pattern, label = pattern, require = null) {
  const rel = String(pattern);
  const slash = rel.lastIndexOf('/');
  const dirRel = slash >= 0 ? rel.slice(0, slash) : '.';
  const nameRe = globToRegExp(slash >= 0 ? rel.slice(slash + 1) : rel);
  let names = [];
  try {
    names = fs.readdirSync(path.join(workDir, dirRel));
  } catch {
    names = []; // 目录不存在 = 一条都没命中，交给上层记进 missing
  }
  const hits = names.filter((n) => nameRe.test(n)).sort().map((n) => (slash >= 0 ? `${dirRel}/${n}` : n));
  if (!hits.length) return { pattern: rel, label: label || rel, matched: null, reason: null };
  if (!require) return { pattern: rel, label: label || rel, matched: hits[0], reason: null };
  // 内容体检：同目录多份文件时（一集一份表 / 一集一份审读），只要有一份合格就算前置满足。
  // 体检器按 require 的形状选：带 `topics` 的是合规清单，否则是分镜表——两条前置共用
  // 同一套「命中即读、读不通继续找下一份、都不合格才把 reason 交出去」的流程。
  const isCompliance = Array.isArray(require.topics);
  const inspect = isCompliance ? inspectComplianceReview : inspectShotTable;
  let firstFail = null;
  for (const hit of hits) {
    let text = '';
    try {
      text = fs.readFileSync(path.join(workDir, hit), 'utf8');
    } catch {
      continue; // 读不动的文件不算命中也不算打回原因
    }
    const r = inspect(text, require);
    if (r.ok) {
      const extra = isCompliance
        ? { entries: r.entries, missingTopics: r.missingTopics }
        : { shots: r.shots, totalSeconds: r.totalSeconds };
      return { pattern: rel, label: label || rel, matched: hit, reason: null, ...extra };
    }
    if (!firstFail) firstFail = { hit, reason: r.reason, shots: r.shots || 0 };
  }
  return { pattern: rel, label: label || rel, matched: firstFail ? firstFail.hit : hits[0], reason: firstFail ? firstFail.reason : '内容不可解析', shots: firstFail ? firstFail.shots : 0, totalSeconds: 0 };
}

/**
 * fail-closed 工具白名单：只登记**已在参照物源码里核实过**的名字。
 * 未列出的名字在 company_assign 里会被拒绝（见 validateSeat）。
 * 不确定存在的外部工具名（豆包/发布器）故意不登记——见 seats/*.json 的 notes 与 README 说明。
 */
/**
 * 会写文件的工具名：write_authority:'none' 的席位不许在 tools_allow 里声明它们。
 * 口径（lead 裁决 m00758）：这条不变量守的是「本席不得落盘」，不是「不得写产出」。
 * `ledger_write` 计入写权工具——它写的是台账而非作品产出，但零写权席一落盘就不是
 * 零写权该有的行为；漏了它，零写权席只要声明 ledger_write 就绕过不变量，
 * 这正是 fail-closed 白名单该拦的情况。`write`/`edit` 保持原样。
 * `company_record_video` 同理计入——它写的是自有 stage_log 流水行（视频段台账），
 * 不是作品产物，但它确实落盘；零写权席不该有任何落盘路径。
 * `company_record_metric` 同理（T2 回流台账行）：写的是 stage_log 的 metric 行，
 * 不是产出，但它落盘——零写权席同样不得声明。
 */
export const WRITE_TOOLS = new Set(['write', 'edit', 'ledger_write', 'company_record_video', 'company_record_metric']);

export const KNOWN_TOOLS = new Set([
  // DSH 内置（本会话可见）
  'read', 'glob', 'grep', 'write', 'edit', 'bash', 'web_search', 'web_fetch', 'present',
  // dsh-workflow-canvas：已在 node_modules/dsh-workflow-canvas/index.js 里 grep 到 name: '...'
  'canvas_generate', 'canvas_inspect', 'canvas_patch', 'canvas_preset', 'canvas_workflow',
  // 以下名字取自本机运行中的工具目录（可见但未在插件源码里 grep 核对）——
  // 只登记【只读/自检】类，生成与投递类一律不进白名单。
  'canvas_list_projects', 'canvas_node_status', 'canvas_layout_get', 'canvas_production_status',
  'doubao_status', 'doubao_ffmpeg_status', 'doubao_selfcheck', 'doubao_delivery',
  // 资产库 / 提示词策展 / 排产三个岗所需（lead 裁决 m00129 #3，名字均在本机运行中的工具目录可见）。
  // 仍是只读或本地产物类：不登记任何生成、投递、确认类工具（doubao_generate_confirm、douyin_upload 等一律不进）。
  'canvas_list_assets', 'canvas_import_asset', 'doubao_reuse_assets',
  'image_import_asset', 'image_compile_prompt',
  // P2 缓行回收（2026-12-17）：封面席 C9 复用 image_cover_plan 的平台预设与标题安全区
  // （docs/PLAN-ONE-PLUGIN.md §10.3）。它只出构图建议、不合成图片，符合上面「只读/本地产物类」准则。
  'image_cover_plan',
  'canvas_skill_pack', 'doubao_style_lock',
  // 排产岗做状态核对用本公司自己的只读工具。
  'company_status', 'company_next', 'company_knowledge',
  // 视频段台账（§十一 P0 / T1 裁定）：生成岗**自觉上报**自己生成的段数与秒数，
  // 写的是自有 stage_log 流水行（画布侧零改代码、绝不读画布私有存储）。
  // 它是本公司的写类工具（写台账行不是产物），因此计入 WRITE_TOOLS(:84)——
  // 零写权席声明它同样会被 :238 那道不变式拦掉。
  'company_record_video',
  // 数据回流台账（§2 T2 / B15+B16）：跟踪岗自觉上报度量值（完播率/掉点秒等），
  // 写的同样是自有 stage_log 流水行（event:'metric'），文件侧不开新目录
  // （仍归各自 analytics/perf-*.md、audience/drop-points.md）。计入 WRITE_TOOLS 同上。
  'company_record_metric',
  // dsh-ledger-memory：本机已装（~/.dsh/profiles/desktop/node_modules/dsh-ledger-memory）。
  // 这四个名字在该插件源码里 grep 得到（README.md:236 的工具表 + lib/card-ops.js 的引用），
  // 登记理由：排产/台账岗要在项目台账里读状态、写台账行，此前因白名单缺名被 validateSeat
  // fail-closed 拒掉席位声明。登记只是「声明合法」，不等于运行时放行——见 validateSeat 的
  // 唯一引用点 lib/tools.js:212；真正的公司侧工具面是 TOOL_NAMES（只有 4 个）。
  // 边界注意：ledger_write 会写文件（写的是台账不是产出），因此已计入 WRITE_TOOLS(:84)——
  // 该不变式守的是「本席不得落盘」而不是「不得写产出」，漏了它零写权席声明 ledger_write
  // 就能绕过（拦截实现在 :238）。零写权席 production-planner 因此只声明 read/log/status。
  'ledger_read', 'ledger_write', 'ledger_log', 'ledger_status',
]);

/** 绝不允许经由公司工具面触发的闸/生成参数（防御性断言，写进 stage_log 的拒绝理由）。 */
export const FORBIDDEN_INTENTS = [
  'confirmText', 'mode:"publish"', 'mode: "publish"', 'awaiting_author', '批准令牌', 'generate_video',
];

// ── 席位表：从插件包内 seats/*.json 读入（不写死在代码里）───────────────────

export function loadSeats(seatsDir) {
  if (!fs.existsSync(seatsDir)) return { seats: [], errors: [`seats dir missing: ${seatsDir}`] };
  const seats = [];
  const errors = [];
  for (const file of fs.readdirSync(seatsDir).sort()) {
    if (!file.endsWith('.json')) continue;
    const full = path.join(seatsDir, file);
    try {
      const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
      const seat = normalizeSeat(raw, file);
      seats.push(seat);
    } catch (error) {
      errors.push(`${file}: ${error.message}`);
    }
  }
  return { seats, errors };
}

/**
 * 席位类型只有 `expert` / `tool` 两种（与既有 36 个 seats/*.json 一致）。
 * 常驻 / 按需 / 外聘是**岗位属性**，写在 notes 开头（如「按需：…」），不改 kind——
 * 这样 loadSeats() 在任何时刻都能跑通（lead 裁决 m00129 #2）。
 */
export const SEAT_KINDS = Object.freeze(['expert', 'tool']);

/**
 * 按需岗标记：seats/*.json 的 notes 开头写「编成：按需。触发条件：…」（也有写成「按需：」的），
 * 这里两种都认。kind 不动（只有 expert/tool），岗位属性只走 notes + trigger。
 */
export const ON_DEMAND_MARKER = /(?:编成\s*[：:]?\s*)?按需/;

/**
 * 按需岗的触发条件（§十一 P0「27 岗名单（含按需岗触发条件）」）：
 * 本轮只要求**能在数据结构里表达**，不实现事件触发器——上层用 onDemandForStage 查表即可。
 * trigger 是**可选**字段：不传就是普通岗，传了则做宽松格式校验（不做语义判断），
 * 所以 seats/*.json 现在没有 trigger 也完全照旧通过。
 */
export function normalizeTrigger(raw, file) {
  const t = raw.trigger;
  if (t === undefined || t === null) return null;
  if (typeof t !== 'object' || Array.isArray(t)) {
    throw new Error(`${file}: trigger must be an object {stage, when, requires[], after[]}`);
  }
  if (t.stage && !STAGES.includes(t.stage)) {
    throw new Error(`${file}: trigger.stage ${t.stage} not in ${STAGES.join(',')}`);
  }
  for (const key of ['requires', 'after']) {
    if (t[key] !== undefined && !Array.isArray(t[key])) throw new Error(`${file}: trigger.${key} must be an array`);
  }
  return {
    stage: t.stage || raw.stage || null,
    when: t.when || '',
    requires: t.requires || [],
    after: t.after || [],
    note: t.note || '',
  };
}

/**
 * 是否按需岗：**结构字段优先** —— 声明了 `trigger` 即为按需岗（§10.3 的条件触发岗现已把条件写进
 * `trigger`，notes 里可以不再出现「按需」二字）；没有 `trigger` 时回落到 notes 标记，
 * 保证只有 notes 说明、尚未补结构字段的旧席位判定不变。
 * 为什么要优先结构：ON_DEMAND_MARKER 是对 notes 的「按需」二字做子串匹配，
 * notes 里任何含该词的常驻说明都会被误命中（sound-designer 实例，lead 裁决采 (b)）。
 * kind 仍只有 expert/tool，岗位属性走 trigger + notes。
 */
export function isOnDemandSeat(seat) {
  if (seat?.trigger) return true;
  return ON_DEMAND_MARKER.test(String(seat?.notes || ''));
}

/** 阶段序里此刻该出现的按需岗（查表，不是事件触发器）。 */
export function onDemandForStage(seats, stage) {
  return (seats || []).filter((s) => isOnDemandSeat(s) && (s.trigger?.stage || s.stage) === stage);
}

export function normalizeSeat(raw, file) {
  if (!raw || typeof raw !== 'object') throw new Error(`${file}: not an object`);
  const required = ['slug', 'name', 'kind', 'stage'];
  for (const key of required) {
    if (!raw[key]) throw new Error(`${file}: missing field ${key}`);
  }
  if (!SEAT_KINDS.includes(raw.kind)) throw new Error(`${file}: kind must be ${SEAT_KINDS.join('|')}`);
  if (raw.kind === 'expert' && !raw.expert_source) throw new Error(`${file}: expert seat needs expert_source`);
  if (!STAGES.includes(raw.stage)) throw new Error(`${file}: stage ${raw.stage} not in ${STAGES.join(',')}`);
  if (!Array.isArray(raw.tools_allow)) throw new Error(`${file}: tools_allow must be an array`);
  // line_stages（B1，2026-12-17 comic 线）：按线的附加阶段，如 {"comic":["qc"]}。
  // 主阶段唯一，但同一席可在别的线兼任附加阶段（continuity-editor=漫画 C8 质检）。
  // fail-closed：形状违例即抛，不做未知字段那样的静默丢弃。
  if (raw.line_stages !== undefined && raw.line_stages !== null) {
    if (typeof raw.line_stages !== 'object' || Array.isArray(raw.line_stages)) {
      throw new Error(`${file}: line_stages must be an object (line -> stage name array)`);
    }
    for (const [line, stages] of Object.entries(raw.line_stages)) {
      if (!LINES.includes(line)) throw new Error(`${file}: line_stages key ${line} not in ${LINES.join(',')}`);
      if (!Array.isArray(stages) || stages.some((s) => !STAGES.includes(s))) {
        throw new Error(`${file}: line_stages.${line} must be an array of stage names within ${STAGES.join(',')}`);
      }
    }
  }
  return {
    slug: raw.slug,
    name: raw.name,
    kind: raw.kind,
    expert_source: raw.expert_source || null,
    tools_allow: raw.tools_allow,
    output_contract: raw.output_contract || null,
    // 显式写权声明（seats 侧新增，紧跟 kind）：'none' = 刻意零写权。
    // normalizeSeat 是字段白名单构造，不透传 ⇒ loadSeats() 出来的 seat 上这个字段会消失，lib 判定用不到。
    write_authority: raw.write_authority ?? null,
    stage: raw.stage,
    // 按线附加阶段（B1）：上面已校验，未声明时给 {}；seatStagesOf() 统一主＋附加。
    line_stages: raw.line_stages || {},
    // 按需岗的触发条件（§十一 P0）：本轮只要求能在数据结构里表达，不实现事件触发器。
    // trigger = { stage, when, requires[], after[], note }；可选字段，旧 seats/*.json 没有也照旧通过。
    onDemand: isOnDemandSeat({ notes: raw.notes, trigger: raw.trigger }),
    trigger: normalizeTrigger(raw, file),
    gate: raw.gate || `G-${raw.stage}`,
    human_required: raw.human_required === true
      || raw.stage === 'assets' || raw.stage === 'post' || raw.stage === 'publish'
      // 按秒计费的批量生成：批准令牌只在画布 UI，公司侧绝不代按。
      || raw.stage === 'generating',
    notes: raw.notes || '',
    seat_file: file,
  };
}

/** fail closed：席位白名单里出现未登记名字 → 拒绝派单。 */
export function validateSeat(seat) {
  const problems = [];
  for (const tool of seat.tools_allow || []) {
    if (!KNOWN_TOOLS.has(tool)) problems.push(`tool not in KNOWN_TOOLS whitelist: ${tool}`);
  }
  // 写权不变量（两条可判定的路径，别混成一句话）：
  //  paths 字段存在且是数组（含 []）⇒ 合法声明；[] = 刻意零写权，产出由 checkOutputPaths 逐条打回。
  //  output_contract 缺失 / paths 字段不存在 / 非数组 ⇒ 漏写契约，写权无法判定，报 problem。
  //  write_authority:'none' 再收紧一层：paths 必须是 []，且 tools_allow 不许含 write/edit。
  if (seat.write_authority === 'none') {
    const c = seat.output_contract;
    if (!c || !Array.isArray(c.paths) || c.paths.length !== 0) {
      problems.push(`write_authority:none 席位不许声明 output_contract.paths（应为 []）：${seat.slug}`);
    }
    for (const t of seat.tools_allow || []) {
      if (WRITE_TOOLS.has(t)) problems.push(`write_authority:none 席位的 tools_allow 不许含 ${t}：${seat.slug}`);
    }
  } else {
    const c = seat.output_contract;
    if (!c || !Array.isArray(c.paths)) {
      problems.push(`seat has no usable output_contract.paths (写权无法判定): ${seat.slug}`);
    }
  }
  // 模式语法单一来源（lib）：含 <> 的声明视为非法，当场红，不进匹配器。
  for (const p of invalidContractPatterns(seat)) {
    problems.push(`invalid contract path pattern: contains <> — 只支持 dir/ 前缀与 * 通配，请写显式 glob（如 library/assets/refs/*/）: ${p}`);
  }
  for (const intent of FORBIDDEN_INTENTS) {
    if (String(seat.notes || '').includes(intent) && !/人工闸|不触发|绝不/.test(String(seat.notes || ''))) {
      problems.push(`seat notes mention a gated intent without stating it stays on the executor: ${intent}`);
    }
  }
  return problems;
}

/**
 * 保留名（§十-共用层 / §十一 P0 写权边界两件套）：worksRoot 同级还有共用层目录，
 * 作品名一旦被叫成这些名字，`works/<作品>/handoff/` 之类就会与共用层撞名，
 * 派单与验收会指到别人的目录里去。所以这些名字**不能当 workId**。
 * 下划线开头的名字一并保留：`_` 前缀在本仓约定里是「非作品」的内部目录。
 */
export const RESERVED_WORK_NAMES = Object.freeze(['_production', 'library', 'handoff']);

export function isReservedWorkName(name) {
  if (typeof name !== 'string') return false;
  const n = name.trim();
  if (!n) return false;
  return RESERVED_WORK_NAMES.includes(n) || n.startsWith('_');
}

/**
 * 闸登记表（§十二 9 道，全部集中在拍板台）。
 * key = 运行时闸 id（与 seats/*.json 的 `gate` 字段同一口径，seats 是运行权威）；
 * `docsName` 记文档里的编号，两处编号在 doubao/publish 上不一致，集成时按 seats 为准。
 * G-script 是本轮新增：stage='script'，batchable=true（可整批过，留清单预览与理由）。
 */
export const GATES = Object.freeze({
  'G0-brief': { name: 'G0 brief', stage: 'brief', approver: '出品人', batchable: false, blocks: '立项与预算（场/镜/秒/预估金额）', reason: '涉及钱' },
  'G1-bible': { name: 'G1 bible', stage: 'bible', approver: '出品人', batchable: true, blocks: '设定集（世界观/风格/角色场景道具）' },
  'G-script': { name: 'G-script（新）', stage: 'script', approver: '出品人', batchable: true, blocks: '剧本/正文初稿——进分镜或进审稿之前必须先过人', addedBy: 'PLAN-ONE-PLUGIN.md:309' },
  'G2-draft': { name: 'G2 draft', stage: 'draft', approver: '总编 + 人', batchable: true, blocks: '稿件质量闸（字数/结构/占位）', docsName: 'G2 draft' },
  'G3-continuity': { name: 'G3 continuity', stage: 'verify', approver: '总编 + 人', batchable: true, blocks: '连续性结论', docsName: 'G3 continuity+reader' },
  'G3-reader': { name: 'G3 reader', stage: 'verify', approver: '总编 + 人', batchable: true, blocks: '读者模拟结论', docsName: 'G3 continuity+reader' },
  'G4-review': { name: 'G4 review', stage: 'qc', approver: '审稿人 + 人', batchable: true, blocks: '审稿', docsName: 'G4 review+deflash' },
  'G4-deflash': { name: 'G4 deflash', stage: 'qc', approver: '审稿人 + 人', batchable: true, blocks: '去 AI 味', docsName: 'G4 review+deflash' },
  'G5-canvas-approve': { name: 'G5 canvas-approve', stage: 'storyboard', approver: '出品人', batchable: true, blocks: '分镜表/生成参数批准', alsoStages: ['shots_ready', 'assets'] },
  'G6-doubao-confirm': { name: 'G4.5/G4.6 doubao', stage: 'generating', approver: '出品人', batchable: false, blocks: '视频生成审计 + 按秒付费确认', reason: '涉及钱', alsoStages: ['post'], docsName: 'G4.5/G4.6 doubao' },
  'G7-publish-confirm': { name: 'G6 publish-confirm', stage: 'publish', approver: '出品人', batchable: false, blocks: '发布（默认停在投稿前、默认仅自己可见）', docsName: 'G6 publish-confirm' },
  'G-list': { name: 'G-list', stage: null, approver: '出品人', batchable: false, blocks: '改岗位名单 / 改流程 / 改提示词模板版本', reason: '涉及流程' },
});

/** 闸 id 清单（登记顺序 = §十二 表序，前端拍板台按它排）。 */
export const GATE_IDS = Object.freeze(Object.keys(GATES));

/**
 * 某阶段要过哪些闸（含 alsoStages 回挂）。未知/无闸阶段回空数组。
 *
 * gateOverrides（TECHNICAL AC-5「闸可配置」）：`{ [stage]: string[] }` 的**整表替换**覆盖——
 *   传了 `{}`/null/缺省 ⇒ 与 r1 默认 GATES 逐字节一致（278 条基线测试零回退）；
 *   某 stage 键存在 ⇒ 该阶段的闸清单完全由覆盖值决定（`[]` = 该阶段关闸，
 *   checkInputs/guardDispatch/unpassedGates 同口径跟着变），未列出的 stage 仍走默认。
 * 覆盖值只认闸 id 字符串数组；非数组值按「关闸」（[]）处理，不抛错。
 */
export function gatesForStage(stage, gateOverrides = null) {
  if (!stage) return [];
  if (gateOverrides && typeof gateOverrides === 'object' && Object.prototype.hasOwnProperty.call(gateOverrides, stage)) {
    const list = gateOverrides[stage];
    return Array.isArray(list) ? [...list] : [];
  }
  const out = [];
  for (const [id, g] of Object.entries(GATES)) {
    if (g.stage === stage || (g.alsoStages || []).includes(stage)) out.push(id);
  }
  return out;
}

/** 闸是否允许批量批准（G0/G6-doubao/G7-publish/G-list 涉及钱或流程，一律否）。 */
export function gateBatchable(gateId) {
  const g = GATES[gateId];
  return !!g && g.batchable === true;
}

/**
 * 过闸记录（写 stage_log 用；`reason` 与 `actor` 是 tests 要求的字段）。
 * 公司侧只**记账**，绝不代替执行会话触发真实闸：批量批准也只是把多条记账一次写完。
 */
export function makeGateRecord({ gate, work, line, unit, actor, reason, batchId, decision = 'approved', humanRequired = true }) {
  if (!GATES[gate]) throw new Error(`unknown gate id: ${gate} (see GATE_IDS)`);
  if (!actor) throw new Error(`gate ${gate} approval needs an actor`);
  if (!reason) throw new Error(`gate ${gate} approval needs a reason`);
  if (!gateBatchable(gate) && batchId) throw new Error(`gate ${gate} is not batchable（${GATES[gate].reason || '不可批量'}）`);
  return {
    id: `${work || 'global'}-${gate}-${Date.now()}`,
    kind: 'gate', gate, work: work || null, line: line || null, unit: unit || null,
    actor, reason, batchId: batchId || null, decision, humanRequired,
    at: new Date().toISOString(),
  };
}

// ── 写权边界：席位 output_contract.paths 决定产物能落在哪些目录 ──────────────

/**
 * 模式语法只有两套写法：`dir/` 前缀 与 `*` 通配（lib 单一来源）。
 * `<角色>`/`<日期>` 这类占位符**不是**模式语法：让 `<>` 当通配等于往匹配器里塞第二套语法，
 * 两套语法迟早不一致。所以含 `<` 或 `>` 的声明一律视为非法模式（fail closed：不匹配、并在校验层报错）。
 * 席位侧要表达「每集一个文件」请写显式 glob：`script/screenplay-*.md`；
 * 要表达「某目录下全部」用目录声明（结尾一个斜杠，如 `library/assets/refs` + 斜杠）。
 */
export function isInvalidContractPattern(pattern) {
  return typeof pattern === 'string' && /[<>]/.test(pattern);
}

/** 席位声明里的非法模式（含 <>）；给校验层与告警用，不参与匹配。 */
export function invalidContractPatterns(seat) {
  const c = (seat && seat.output_contract) || {};
  return Array.isArray(c.paths) ? c.paths.filter(isInvalidContractPattern) : [];
}

/**
 * 席位是否**刻意零写权**：output_contract 对象存在，且 paths 字段存在且是空数组。
 * 两种语义必须分开（裁决口径）：
 *  - paths 为 [] ⇒ 合法声明，语义是「本席没有任何写权」，任何产出路径一律打回（deny-all）；
 *  - output_contract 缺失 / paths 字段不存在 / 非数组 ⇒ 漏写契约，写权无法判定，上层 fail-closed。
 * 把这两类混成一条错误串，会让「文档明令零写权」的岗（production-planner）被当成漏写契约。
 */
export function isZeroWriteSeat(seat) {
  const c = seat && seat.output_contract;
  return !!c && Array.isArray(c.paths) && c.paths.length === 0;
}

/** 零写权打回原因（错误串要能自解释，不要只说「越权」）。 */
export function zeroWriteReason(seat) {
  return `席位 ${seat && seat.slug ? seat.slug : '?'} 声明为零写权（output_contract.paths 为空），不得产出任何文件`;
}

/** 席位声明的授权输出目录/文件（相对内容仓）；没声明回空数组＝不可验收。含 <> 的非法声明不入内。 */
export function contractPaths(seat) {
  const c = (seat && seat.output_contract) || {};
  return Array.isArray(c.paths)
    ? c.paths.filter((p) => typeof p === 'string' && p.trim() && !isInvalidContractPattern(p))
    : [];
}

/** 席位 output_contract 的类型（file/clip/publish/canvas…）。 */
export function contractKind(seat) {
  return String((seat && seat.output_contract && seat.output_contract.kind) || 'file');
}

/**
 * 席位声明的「必答问题」（P1-视频线① T1 的 must_answer，docs/P1-VIDEO-SCOPE.md:24）。
 * 机器答不了「这场是不是该收」这种判断，但必须把它**回显到人面前**——
 * 否则人工闸批的是空气。/gates 与 /accept 的回执都靠它。
 */
export function contractMustAnswer(seat) {
  const value = (seat && seat.output_contract && seat.output_contract.must_answer);
  return Array.isArray(value) ? value.map(String) : [];
}

/**
 * 单条路径是否落在声明内：支持 `dir/` 前缀与 `*` 通配（`draft/ch-*.md`）。
 * 只比较相对路径，绝不看绝对路径（绝对路径一律不算命中）。
 */
export function matchContractPath(target, pattern) {
  if (typeof target !== 'string' || typeof pattern !== 'string') return false;
  if (isInvalidContractPattern(pattern)) return false; // 非法模式一律不匹配（不静默放行，也不当通配）
  if (path.isAbsolute(target) || target.includes('\\')) return false;
  const t = target.replace(/^\.\//, '').replace(/\\/g, '/');
  const p = pattern.trim().replace(/^\.\//, '');
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (p.endsWith('/')) {
    const dir = p.slice(0, -1);
    // 目录声明里也可以带通配（`library/assets/refs/*/`＝refs 下任一子目录里的文件）。
    if (dir.includes('*')) return new RegExp('^' + dir.split('*').map(esc).join('[^/]*') + '/').test(t);
    return t === dir || t.startsWith(p);
  }
  if (!p.includes('*')) return t === p;
  return new RegExp('^' + p.split('*').map(esc).join('[^/]*') + '$').test(t);
}

/**
 * 校验一批产物路径是否落在席位授权目录内（派单与验收两处都调它）。
 * 返回 {ok, contractKind, checked, violations[], unverified[]}：
 * - violations：明确越权（写到授权目录之外）→ 上层拒绝或打回；
 * - unverified：非 file 契约（canvas/clip/publish）无法用路径判定，如实标「路径不可判」，不假装通过也不误杀。
 * - invalidPatterns：声明里含 <> 的非法模式（不参与匹配，只如实报出）。
 */
export function checkOutputPaths(seat, targets) {
  const paths = contractPaths(seat);
  const kind = contractKind(seat);
  const list = Array.isArray(targets) ? targets : (targets ? [targets] : []);
  const invalid = invalidContractPatterns(seat);
  const violations = [];
  const unverified = [];
  // 刻意零写权（paths:[]）：deny-all，不是 allow-all —— 任何产出路径都是越权。
  if (isZeroWriteSeat(seat)) {
    for (const t of list) {
      violations.push({ path: typeof t === 'string' && t ? t : String(t), reason: zeroWriteReason(seat) });
    }
    return {
      ok: list.length === 0, contractKind: kind, checked: list.length,
      violations, unverified, invalidPatterns: invalid, zeroWrite: true, note: zeroWriteReason(seat),
    };
  }
  if (!paths.length) {
    const note = invalid.length
      ? `seat output_contract.paths are all invalid patterns (contain <>): ${invalid.join(', ')} — 改成显式 glob 才能判写权`
      : 'seat declares no output_contract.paths — cannot verify write scope';
    return { ok: list.length === 0, contractKind: kind, checked: list.length, violations, unverified: list.slice(), invalidPatterns: invalid, note };
  }
  for (const t of list) {
    if (!t || typeof t !== 'string') { violations.push({ path: String(t), reason: 'not a string path' }); continue; }
    if (kind !== 'file') { unverified.push(t); continue; }
    if (!paths.some((p) => matchContractPath(t, p))) {
      violations.push({ path: t, reason: `outside output_contract.paths of seat ${seat.slug || '?'}: ${paths.join(', ')}` });
    }
  }
  return { ok: violations.length === 0, contractKind: kind, checked: list.length, violations, unverified, invalidPatterns: invalid };
}

/**
 * 产物落盘校验（验收侧）：把 workDir 下的实际文件与契约比对。
 * 只读 fs；目录声明按「该目录下有文件」判定。返回 {ok, missing[], found[]}。
 */
export function scanContractOutputs(seat, workDir) {
  const paths = contractPaths(seat);
  const missing = [];
  const found = [];
  // skipped 必须带上**为什么**跳过：否则 missing/found 都是空的，会被读成「都交了」。
  let skipReason = null;
  if (!paths.length) skipReason = 'no declared output paths（该席未声明 output_contract.paths，落盘核对不适用）';
  else if (contractKind(seat) !== 'file') skipReason = `contract kind "${contractKind(seat)}" 不是 file（产出不落在 workDir 里，落盘核对不适用）`;
  else if (!workDir) skipReason = 'work dir not resolved（作品目录不存在或 workId 不合法）';
  if (skipReason) {
    // 零写权席位没有「应产出」的东西可比对：这里如实标 skipped，
    // 真正的打回由 checkOutputPaths 对产出路径做（workDir 里的文件属于别的席位，不能算到本席头上）。
    return {
      ok: true, skipped: true, contractKind: contractKind(seat), skipReason, missing, found,
      zeroWrite: isZeroWriteSeat(seat) || undefined,
    };
  }
  for (const p of paths) {
    const abs = path.join(workDir, p);
    if (!path.resolve(abs).startsWith(path.resolve(workDir) + path.sep)) { missing.push(p); continue; }
    if (p.includes('*')) {
      const dir = path.dirname(abs);
      const hit = fs.existsSync(dir) && fs.readdirSync(dir).some((f) => matchContractPath(f, path.basename(p)));
      hit ? found.push(p) : missing.push(p);
    } else if (p.endsWith('/')) {
      const inner = fs.existsSync(abs) && fs.readdirSync(abs).length > 0;
      inner ? found.push(p) : missing.push(p);
    } else if (fs.existsSync(abs)) {
      found.push(p);
    } else {
      missing.push(p);
    }
  }
  return { ok: missing.length === 0, skipped: false, contractKind: 'file', missing, found };
}

/**
 * 一席的「期望产出 vs 实际落盘」对照行（P1-视频线④ T8，docs/P1-VIDEO-SCOPE.md:101-105）。
 * 只描述事实：expected 是席位声明，missing/found 是磁盘实况，skipReason 说明为何没法比对。
 * 判断（该不该收）仍归人工闸——这里把料摊开，不替人下结论。
 */
export function seatArtifactRow(seat, workDir) {
  const scan = scanContractOutputs(seat, workDir);
  return {
    seat: (seat && seat.slug) || null,
    stage: (seat && seat.stage) || null,
    contractKind: scan.contractKind,
    expected: contractPaths(seat),
    mustAnswer: contractMustAnswer(seat),
    skipped: scan.skipped,
    skipReason: scan.skipReason || null,
    zeroWrite: scan.zeroWrite === true,
    missing: scan.missing,
    found: scan.found,
  };
}

// ── 作品定位：显式 workId（= worksRoot 下的目录名），插件只读 ────────────────

export function resolveWorkDir(worksRoot, workId) {
  if (!workId || typeof workId !== 'string') throw new Error('workId is required (the works dir name)');
  if (workId.includes('/') || workId.includes('..') || path.isAbsolute(workId)) {
    throw new Error(`workId must be a single dir name under worksRoot, got: ${workId}`);
  }
  if (isReservedWorkName(workId)) {
    throw new Error(`workId "${workId}" is a reserved name (共用层/内部目录: ${RESERVED_WORK_NAMES.join(', ')}；下划线开头一律保留) — 不能用它当作品名`);
  }
  const dir = path.join(worksRoot, workId);
  const resolved = path.resolve(dir);
  if (!resolved.startsWith(path.resolve(worksRoot) + path.sep)) {
    throw new Error(`workId escapes worksRoot: ${workId}`);
  }
  return resolved;
}

/**
 * 某作品「哪些阶段算做过」的信号集合（checkInputs 的 missingStages 用它）。
 * 两路信号：
 * ① handoff.completedAt 非空 —— 收单（实测：过去全仓无写路径，故此路恒空）；
 * ② stage_log 里该 (work,stage) 有过派单/认单流水：event 'dispatched'|'claimed'|'forced-assign'。
 * 刻意只认这三个 event：'blocked'/'rejected'/'declined' 都不算做过。
 */
export function stageCompletionSignals(handoffs, logRows, work) {
  const done = new Set();
  if (!work) return done;
  for (const h of handoffs || []) {
    if (h && h.work === work && h.stage && h.completedAt) done.add(h.stage);
  }
  for (const r of logRows || []) {
    if (r && r.work === work && r.stage
      && (r.event === 'dispatched' || r.event === 'claimed' || r.event === 'forced-assign')) {
      done.add(r.stage);
    }
  }
  return done;
}

/**
 * 检查阶段前置：文件存在性（只读）+ 该阶段是否有未通过的闸门记录。
 * line 决定用哪条阶段序（C2）：video 线按画布十态，novel 线按网文序。
 * 未知 line 不猜——如实回 line 错误，让上层把它当成缺失前置报出来。
 * gateRows（可选，stage_log 里 kind==='gate' 的行）：本阶段登记了闸（如 script→G-script）
 * 时，必须有 decision==='approved' 的行才能往下走；不传该参数时行为与旧版一致，
 * 只把闸名报出来（missingGates 给空数组），不破坏既有 company_* 调用。
 * logRows（可选，stage_log 行）：**补「单子收不了」的洞**。实测（2026-12-10 端到端）：
 * 全仓没有任何路径写 handoff.completedAt（grep 只见读、无写），所以 `done` 恒空 ⇒
 * 每个后续阶段都被 missingStages 永拦，链条走不出第一步（handoffCounts 实测 2 open / 0 completed）。
 * 现补两路信号：① completedAt（收单，将来由收单入口写）；② 该阶段有过派单/认单流水
 * （event:'dispatched' | 'claimed' | 'forced-assign'，见 index.js:421/:884/:949）。
 * 不传 logRows 时行为与旧版逐字节一致。文件前置与人工闸仍是硬门，这里只放宽「做没做过」的判定。
 * gateOverrides（可选，末位追加）：见 gatesForStage——不传 = r1 默认闸表，零回退。
 */
export function checkInputs(workDir, stage, handoffs, line = 'novel', gateRows = null, logRows = null, gateOverrides = null) {
  const spec = STAGE_REQUIREMENTS[stage] || { inputs: [], humanRequired: false, note: '' };
  const missing = [];
  for (const rel of spec.inputs) {
    if (!fs.existsSync(path.join(workDir, rel))) missing.push(rel);
  }
  // 通配前置（按线登记，见 STAGE_INPUT_GLOBS）：只有登记过的 (line, stage) 才多这道检查，
  // novel 线整条不在这张表里 ⇒ 行为与旧版逐字节一致。缺失时把 label 记进 missing，
  // 于是 company_assign 现有的 `chk.missing.length` 分支直接就能打回（不加新返回字段）。
  // 条目带 `require` 时，文件在但内容不可解析也算缺，并把原因一起写进 missing
  // （形如 `storyboard/shots-*.md:缺可解析时长`），让打回说的是人话而不是一个文件名。
  for (const g of (STAGE_INPUT_GLOBS[line] || {})[stage] || []) {
    const m = matchAnyInput(workDir, g.pattern, g.label, g.require || null);
    if (!m.matched) missing.push(m.label);
    else if (m.reason) missing.push(`${m.label}:${m.reason}`);
  }
  const unknownLine = !LINE_STAGES[line];
  const work = path.basename(workDir);
  // 阶段完成信号（见上面 logRows 的注释）：completedAt 之外再认派单/认单流水。
  const doneStages = stageCompletionSignals(handoffs, logRows, work);
  const order = stagesOf(line);
  // stage 不属于这条线时不能靠 slice(-1) 蒙混：整条线都算未过，并如实说明。
  const idx = order.indexOf(stage);
  const priorStages = idx >= 0 ? order.slice(0, idx) : order;
  const missingStages = priorStages.filter((s) => !doneStages.has(s));
  const gates = spec.gate ? [spec.gate, ...gatesForStage(stage, gateOverrides)] : gatesForStage(stage, gateOverrides);
  const uniqGates = [...new Set(gates)];
  let missingGates = [];
  if (gateRows !== null && uniqGates.length) {
    const approved = new Set((gateRows || [])
      // 闸行在 stage_log 里是 event:'gate'（appendGateRow 写的），kind:'gate' 为兼容旧形。
      .filter((r) => r && (r.event === 'gate' || r.kind === 'gate') && r.decision === 'approved' && (!r.work || r.work === work))
      .map((r) => r.gate));
    missingGates = uniqGates.filter((g) => !approved.has(g));
  }
  return {
    missing,
    missingStages,
    line: line || null,
    lineKnown: !unknownLine,
    // 内容级前置的口径（C 的可见性）：有 require 的 (line,stage) 说清它只做到哪一步，
    // 免得「compliance/review 已就位」被误读成「内容审过了」。质量判断仍归人工闸（G7）。
    contentCheckLevel: ((STAGE_INPUT_GLOBS[line] || {})[stage] || []).some((g) => g.require)
      ? 'keyword-level（只筛空壳与未答条目，不判结论质量；质量归人工闸）'
      : 'existence-only',
    humanRequired: spec.humanRequired,
    gates: uniqGates,
    missingGates,
    gateBlocked: uniqGates.length > 0 && missingGates.length > 0,
    batchable: uniqGates.some((g) => gateBatchable(g)),
    note: unknownLine
      ? `未知制作线 line=${line}（应为 ${LINES.join('|')}），阶段前置按并集保守判定`
      : idx < 0
        ? `stage=${stage} 不在线 ${line} 的阶段序里（该线：${order.join(' → ')}），整条线按未完成判定`
        : spec.note,
  };
}

// ── handoff 契约 ─────────────────────────────────────────────────────────────
// handoff/<work>/<stage>.json  { from, to, work, stage, inputs, outputs, gate, humanRequired, notes }

export function handoffPath(worksRoot, workId, stage) {
  return path.join(worksRoot, workId, 'handoff', `${stage}.json`);
}

export function makeHandoff({ from, to, work, stage, inputs, outputs, gate, humanRequired, notes }) {
  return {
    from, to, work, stage,
    inputs: Array.isArray(inputs) ? inputs : [],
    outputs: Array.isArray(outputs) ? outputs : [],
    gate: gate || `G-${stage}`,
    humanRequired: humanRequired === true,
    notes: notes || '',
    dispatchedAt: new Date().toISOString(),
    completedAt: null,
  };
}

/**
 * 派单侧写权闸（§十一 P0 写权边界两件套之一）：席位没有授权目录、或期望产出
 * 落在 output_contract.paths 之外 ⇒ 直接打回，不写 handoff。
 * 无 network、无 GUI，纯函数，tests 可直接调。
 * @returns {{ok:boolean, blocked:string[], contract:{ok:boolean,contractKind:string,violations:Array,unverified:Array}, zeroWrite:boolean, gates:string[], humanRequired:boolean}}
 */
export function guardDispatch({ seat, stage, outputs, gateRows = null, work = null, gateOverrides = null }) {
  const blocked = [];
  if (!seat) return { ok: false, blocked: ['seat not found — fail closed，不派给未知席位'], contract: null, gates: gatesForStage(stage, gateOverrides), humanRequired: false };
  const contract = checkOutputPaths(seat, outputs);
  if (!contractPaths(seat).length && !isZeroWriteSeat(seat)) {
    // 只在「漏写契约」时报这条；paths:[] 是合法的零写权声明，走下面的越权打回。
    blocked.push(`席位 ${seat.slug} 未声明 output_contract.paths —— 写权无法判定，先补契约再派`);
  }
  for (const v of contract.violations) {
    blocked.push(`产出越权：${v.path}（${v.reason}）`);
  }
  const gates = gatesForStage(stage, gateOverrides);
  const approved = new Set((gateRows || [])
    .filter((r) => r && (r.event === 'gate' || r.kind === 'gate') && r.decision === 'approved' && (!work || !r.work || r.work === work))
    .map((r) => r.gate));
  const unpassed = gates.filter((g) => !approved.has(g));
  if (unpassed.length) blocked.push(`阶段 ${stage} 的闸未过：${unpassed.join(', ')}`);
  return {
    ok: blocked.length === 0,
    blocked,
    contract,
    // 刻意零写权（paths:[]）与漏写契约在工具层也要能一眼分开：
    // true ⇒ deny-all 那条路；false/缺省 ⇒ 契约缺失或越权那条路。
    zeroWrite: contract.zeroWrite === true,
    gates,
    humanRequired: seat.human_required === true,
  };
}

/**
 * 验收侧写权闸：已落盘的产物必须都能在契约内，且契约声明的路径确实存在。
 * 越权 ⇒ 打回（handoff 标 rejected + 原因）；缺文件 ⇒ 标 missing，不假装完成。
 * @param {{seat:object, workDir:string|null, outputs:string[], config?:object}} [options]
 *   config 可省；传了就用于定位豆包/画布状态目录（config.doubaoStateDir / canvasStateDir），
 *   不传则按 env DOUBAO_HOME → DSH_HOME → ~/.dsh 取（与豆包、画布插件同一口径）。
 * @returns {{ok:boolean, verdict:'accept'|'reject'|'incomplete', violations:Array, missing:Array, found:Array, unverified:Array}}
 */
export function guardAcceptance({ seat, workDir, outputs, config = {} }) {
  if (!seat) {
    return {
      ok: false, verdict: 'reject', violations: [{ path: '*', reason: 'seat not found — 无法比对写权' }],
      missing: [], found: [], unverified: [],
      contractKind: null, skipReason: 'seat not found — 契约无法比对', mustAnswer: [],
    };
  }
  const check = checkOutputPaths(seat, outputs);
  const scan = scanContractOutputs(seat, workDir);
  const violations = check.violations;
  // 验收回执必须自带契约事实（T8）：kind / 为何没法比对 / 该席的必答题。
  const facts = {
    contractKind: scan.contractKind,
    skipReason: scan.skipReason || null,
    mustAnswer: contractMustAnswer(seat),
    // 读盘证据（G-script 引用式 / B7 参考图 / B10 BGM / B11 画布预演）：存在性一律由读盘给出。
    // 上面的 missing/found 是「写权比对」（席位自报的 outputs 在不在契约内），
    // 下面这坨不看席位回抄——G-script 只引用豆包的通过记录，公司侧不重建 12 字段校验（Q6）。
    // B7 复用 seatArtifactRow：对照逻辑只此一套，别再写第二份。
    // 缺数据只写 unknown + note，绝不造数、绝不因此挡住验收（闸该不该收仍归人工）。
    gateEvidence: gateEvidence({
      workDir, seats: [seat], stage: seat.stage || null, config, artifactRow: seatArtifactRow,
    }),
  };
  if (violations.length) return { ok: false, verdict: 'reject', violations, missing: scan.missing, found: scan.found, unverified: check.unverified, zeroWrite: check.zeroWrite || undefined, ...facts };
  if (!scan.skipped && !scan.ok) {
    return { ok: false, verdict: 'incomplete', violations: [], missing: scan.missing, found: scan.found, unverified: check.unverified, ...facts };
  }
  return { ok: true, verdict: 'accept', violations: [], missing: [], found: scan.found, unverified: check.unverified, ...facts };
}

// ── 认单制（§十一「认单制默认开」）─────────────────────────────────────────
// 用户裁决推翻 ADR 0002 的「不借认单语义」：席位可以自己接单/拒单，
// 全员拒单才由总监强指派。这一层全是纯函数（无 network、无 GUI），
// 路由侧只负责落盘，所以 tests 可以直接调这三个函数断言同一口径。

/** 席位在阶段序里的归属阶段：按需岗取 trigger.stage，普通岗取 stage（口径同 onDemandForStage）。 */
export function seatStageOf(seat) {
  return seat?.trigger?.stage || seat?.stage || null;
}

/**
 * 席位可接单的全部阶段名 = 主阶段（trigger.stage 优先，口径同 seatStageOf）
 * ∪ line_stages 各线附加阶段，去重（B1，2026-12-17 comic 线：continuity-editor 借此接 comic C8 qc 单）。
 * 无 line_stages 的席位返回 [主阶段]，行为与旧的相等比较逐字节一致。
 */
export function seatStagesOf(seat) {
  const primary = seatStageOf(seat);
  const set = new Set(primary ? [primary] : []);
  for (const stages of Object.values(seat?.line_stages || {})) {
    for (const s of stages || []) set.add(s);
  }
  return [...set];
}

/** 未完成的 handoff（同 (work,stage,unit) 只允许一席在干）。已拒单的不再占位。 */
export function isOpenHandoff(handoff) {
  return !!handoff && handoff.completedAt == null && handoff.status !== 'declined';
}

/** 闸未过清单（口径与 guardDispatch 里的 unpassed 完全一致）。gateOverrides 见 gatesForStage。 */
export function unpassedGates(stage, gateRows, work = null, gateOverrides = null) {
  if (gateRows === null || gateRows === undefined) return [];
  const approved = new Set((gateRows || [])
    .filter((r) => r && (r.event === 'gate' || r.kind === 'gate') && r.decision === 'approved' && (!work || !r.work || r.work === work))
    .map((r) => r.gate));
  return gatesForStage(stage, gateOverrides).filter((g) => !approved.has(g));
}

/**
 * 席位认单资格判定（认单制默认开的第一道判定）。
 * @param {object} p
 * @param {object} p.seat 要认单的席位
 * @param {string} p.stage 该单的阶段
 * @param {string|null} p.work 作品 id
 * @param {string|null} p.unit 章/集号（可为空）
 * @param {Array} p.openHandoffs 全部 handoff（内部按 isOpenHandoff 过滤）
 * @param {Array|null} p.gateRows 闸记录行（stage_log 里的 event:'gate'）；null ⇒ 不判闸
 * @param {Array|null} p.seats 席位表（保留给上层，本函数不强依赖）
 * @param {object|null} p.prereq 已算好的 checkInputs 结果（给了就不再算一遍）
 * @param {Array|null} p.handoffs 前置判定用的全量 handoff（含已完成的）
 * @param {string|null} p.worksRoot 给了就自己算 checkInputs（需本地目录，无网络）
 * @param {string} p.line 制作线
 * @param {object|null} p.gateOverrides 闸覆盖表（见 gatesForStage）；不传 = 默认闸表
 * @returns {{eligible:boolean, reason:string, blockers:string[]}}
 */
export function claimEligibility({
  seat, stage, work = null, unit = null,
  openHandoffs = [], gateRows = null, seats = null,
  prereq = null, handoffs = null, worksRoot = null, line = 'novel', logRows = null, gateOverrides = null,
} = {}) {
  const blockers = [];
  if (!seat || !seat.slug) return { eligible: false, reason: '席位不存在 ⇒ 不接（fail closed）', blockers: ['seat not found'] };
  if (!STAGES.includes(stage)) {
    return { eligible: false, reason: `stage ${stage} 不是合法阶段 ⇒ 不接`, blockers: [`stage ${stage} unknown`] };
  }

  const seatStage = seatStageOf(seat);
  if (!seatStagesOf(seat).includes(stage)) {
    blockers.push(`阶段不匹配：该单是 ${stage}，席位 ${seat.slug} 登记在 ${seatStage || '(未登记)'} ⇒ 不接`);
  }

  const same = (openHandoffs || []).filter((h) => isOpenHandoff(h)
    && (!work || h.work === work)
    && h.stage === stage
    && (h.unit || null) === (unit || null));
  const takenBy = same.filter((h) => h.to && h.to !== seat.slug).map((h) => h.to);
  if (takenBy.length) {
    blockers.push(`同一单已有席位在干：${[...new Set(takenBy)].join(', ')}（work=${work || '-'} stage=${stage} unit=${unit || '-'}）⇒ 不接`);
  }

  let chk = prereq;
  if (!chk && worksRoot && work) {
    try {
      chk = checkInputs(resolveWorkDir(worksRoot, work), stage, handoffs || openHandoffs, line, gateRows, logRows, gateOverrides);
    } catch (error) {
      blockers.push(`前置无法判定：${error.message} ⇒ 不接`);
      chk = null;
    }
  }
  if (chk) {
    if (chk.missing?.length) blockers.push(`前置文件缺失：${chk.missing.join(', ')} ⇒ 不接`);
    if (chk.missingStages?.length) blockers.push(`前置阶段未完成：${chk.missingStages.join(', ')} ⇒ 不接`);
  }

  const unpassed = unpassedGates(stage, gateRows, work, gateOverrides);
  if (unpassed.length) blockers.push(`阶段 ${stage} 的闸未过：${unpassed.join(', ')} ⇒ 不接`);

  return {
    eligible: blockers.length === 0,
    reason: blockers.length ? blockers.join('；') : `可接：${seat.slug} 在 ${stage} 有资格认单`,
    blockers,
  };
}

/**
 * 拒单必须指归属（§十一 认单制）：说不出该谁接的拒单不算拒单，不落盘。
 * @returns {{ok:boolean, error?:string, patch?:{declinedBy:string, declinedAt:string, declineReason:string, redirectTo:string}}}
 */
export function declineHandoff({ handoff, seat, seats, redirect_to, reason }) {
  if (!handoff) return { ok: false, error: 'no handoff to decline — 拒单要指明拒的是哪一单' };
  if (!seat || !seat.slug) return { ok: false, error: 'declining seat missing — 不知道是谁拒的' };
  const to = String(redirect_to || '').trim();
  if (!to) {
    return { ok: false, error: `拒单必须指归属：${seat.slug} 没有给 redirect_to（说不清该谁接就不算拒单）` };
  }
  if (to === seat.slug) return { ok: false, error: `redirect_to 不能是拒单席位自己：${to}` };
  const pool = Array.isArray(seats) && seats.length ? seats : null;
  if (!pool) return { ok: false, error: 'seats 缺失 ⇒ 无法核对归属（fail closed）' };
  const target = pool.find((s) => s && s.slug === to);
  if (!target) return { ok: false, error: `redirect_to ${to} 不在席位表里 ⇒ 不能把单甩给不存在的席位` };

  const stage = handoff.stage;
  const targetStage = seatStageOf(target);
  if (stage && !seatStagesOf(target).includes(stage)) {
    return { ok: false, error: `redirect_to ${to} 接不了这一单：它登记在 ${targetStage || '(未登记)'}，该单是 ${stage}` };
  }
  const check = checkOutputPaths(target, handoff.outputs || []);
  if (check.violations.length) {
    return {
      ok: false,
      error: `redirect_to ${to} 接不了这一单：产出越权 ${check.violations.map((v) => v.path).join(', ')}`,
      violations: check.violations,
    };
  }

  return {
    ok: true,
    patch: {
      declinedBy: seat.slug,
      declinedAt: new Date().toISOString(),
      declineReason: String(reason || ''),
      redirectTo: to,
    },
  };
}

/**
 * 全员拒单 ⇒ 总监强指派一人（认单制的收口）。
 * 选席口径：阶段匹配（主阶段或 line_stages 附加阶段，B1）+ 契约接得了这些产出 + 当前 open handoff 最少（并集打平按 slug）。
 * 找不到就返回 seat:null，绝不硬塞给接不了的席位。
 * @returns {{seat:object|null, reason:string, forced:boolean, openCount?:number, candidates?:string[]}}
 */
export function forceAssignOnAllDecline({
  seats, stage, work = null, unit = null, declines = [],
  openHandoffs = [], outputs = null,
} = {}) {
  const pool = Array.isArray(seats) ? seats : [];
  const wanted = Array.isArray(outputs) && outputs.length
    ? outputs
    : [...new Set((declines || []).flatMap((d) => d?.handoff?.outputs || d?.outputs || []))];

  const candidates = pool
    .filter((s) => s && seatStagesOf(s).includes(stage))
    .map((s) => ({
      seat: s,
      open: (openHandoffs || []).filter((h) => isOpenHandoff(h) && h.to === s.slug
        && (!work || h.work === work)
        && (h.unit || null) === (unit || null)).length,
      contract: checkOutputPaths(s, wanted),
    }))
    .filter((c) => !c.contract.violations.length)
    .sort((a, b) => (a.open - b.open) || String(a.seat.slug).localeCompare(String(b.seat.slug)));

  if (!candidates.length) {
    return {
      seat: null, forced: false,
      reason: `没有席位能接这一单（stage=${stage}）：阶段匹配的席位里没有一个的 output_contract 能覆盖产出 ${wanted.join(', ') || '(无产出声明)'} ⇒ 不硬指派`,
      candidates: [],
    };
  }
  const pick = candidates[0];
  return {
    seat: pick.seat,
    forced: true,
    openCount: pick.open,
    candidates: candidates.map((c) => c.seat.slug),
    reason: `全员拒单 ⇒ 总监强指派 ${pick.seat.slug}（stage=${stage}，当前在干 ${pick.open} 单，最少；候选 ${candidates.map((c) => c.seat.slug).join(', ')}）`,
  };
}

// ── knowledge/：本地 frontmatter 过滤（kind, applies_to, tags）──────────────

export function parseFrontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/.exec(text);
  if (!m) return { meta: null, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    const raw = kv[2].trim();
    if (raw.startsWith('[') && raw.endsWith(']')) {
      meta[kv[1]] = raw.slice(1, -1).split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    } else {
      meta[kv[1]] = raw.replace(/^["']|["']$/g, '');
    }
  }
  return { meta, body: text.slice(m[0].length) };
}

export function scanKnowledge(knowledgeRoot) {
  const entries = [];
  const errors = [];
  if (!fs.existsSync(knowledgeRoot)) return { entries, errors: [`knowledge dir missing: ${knowledgeRoot}`] };
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.name.endsWith('.md')) {
        try {
          const { meta, body } = parseFrontmatter(fs.readFileSync(full, 'utf8'));
          if (!meta || !meta.kind) { errors.push(`${full}: no YAML frontmatter kind`); continue; }
          entries.push({
            id: path.relative(knowledgeRoot, full),
            kind: meta.kind,
            applies_to: Array.isArray(meta.applies_to) ? meta.applies_to : meta.applies_to ? [meta.applies_to] : [],
            tags: Array.isArray(meta.tags) ? meta.tags : meta.tags ? [meta.tags] : [],
            title: meta.title || path.basename(ent.name, '.md'),
            excerpt: body.trim().slice(0, 400),
            path: full,
            updatedAt: fs.statSync(full).mtime.toISOString(),
          });
        } catch (error) { errors.push(`${full}: ${error.message}`); }
      }
    }
  };
  walk(knowledgeRoot);
  return { entries, errors };
}

export function filterKnowledge(entries, { stage, seat, kind, tags, query, limit = 6 }) {
  const tagSet = Array.isArray(tags) ? tags : tags ? [tags] : [];
  const q = (query || '').toLowerCase();
  const scored = entries
    .map((e) => {
      let score = 0;
      if (stage && e.applies_to.includes(stage)) score += 3;
      if (seat && e.applies_to.includes(seat)) score += 3;
      if (kind && e.kind === kind) score += 2;
      for (const t of tagSet) if (e.tags.includes(t)) score += 1;
      if (q) {
        const hay = `${e.title} ${e.tags.join(' ')} ${e.excerpt}`.toLowerCase();
        if (hay.includes(q)) score += 2; else score -= 5;
      }
      return { ...e, score };
    })
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return scored;
}

// ── 外部能力状态镜像（只读 dot 目录，不写、不触发）──────────────────────────

export function readDotState(config = {}) {
  const home = process.env.HOME || '';
  const roots = {
    canvas: config.canvasStateDir || path.join(home, '.dsh', 'infinite-canvas'),
    beat: config.beatStateDir || path.join(home, '.dsh-novel-beat'),
    fade: config.fadeStateDir || path.join(home, '.dsh-novel-fade'),
  };
  const mirror = {};
  for (const [name, dir] of Object.entries(roots)) {
    mirror[name] = fs.existsSync(dir) ? { dir, present: true } : { dir, present: false };
  }
  return mirror;
}

// ── 公司侧工具面（6 个）─────────────────────────────────────────────────────
// 前 4 个是状态面；后 2 个是**自觉上报口**：
//   company_record_video  视频段台账（T1 裁定：段数/秒数由生成岗自己上报，画布侧零改代码）
//   company_record_metric 回流度量台账（T2：完播率/掉点秒等挂到 (work,unit) 节点，文件侧不开新目录）
// 两者都只写自有 stage_log 流水行，绝不读画布/发布侧的私有存储。

export const TOOL_NAMES = ['company_status', 'company_next', 'company_assign', 'company_knowledge', 'company_record_video', 'company_record_metric'];

/**
 * 宿主 ctx.tools.register 强制要求每个工具声明 output { schema, render }
 * （实测报错原文：tool "company_status" must declare output { schema, render, presentationMeta? }）。
 * 本插件的返回是异构的（ok/error/各种表），所以 schema 取宽松对象，
 * render 直接把结果 JSON 化成一行可读文本 —— 形态借 dsh-company 的 output.render。
 */
const jsonOutput = (label) => ({
  schema: { type: 'object' },
  render(_args, value) {
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 1);
    return [{ type: 'text', text: `${label}\n${text}` }];
  },
});

export const TOOL_DEFINITIONS = [
  {
    name: 'company_status',
    description: '读真实落盘状态：works/seats/handoffs 计数、每个作品当前阶段、缺失前置、人工闸待办计数。不触发任何生成。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { work: { type: 'string', description: '可选：只看某部作品（works 目录名）' } },
      required: [],
    },
    output: jsonOutput('公司状态（只读落盘）'),
  },
  {
    name: 'company_next',
    description: '给定作品，返回下一席（席位 slug/name/kind）与缺失的前置条件。只读，不派单。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: { work: { type: 'string', description: '作品目录名（worksRoot 下）' } },
      required: ['work'],
    },
    output: jsonOutput('下一席与缺失前置'),
  },
  {
    name: 'company_assign',
    description: '派单给席位（指派+认领混合）：写 handoffs 记录与 stage_log，更新席位长期状态。只写状态，绝不执行内容生产、绝不触发人工闸。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        work: { type: 'string', description: '作品目录名' },
        stage: { type: 'string', enum: STAGES, description: '要推进的阶段（必须属于该作品的 line 阶段序）' },
        line: { type: 'string', enum: LINES, description: '制作线：novel=网文序（插图在 qc 后）/ video=画布十态镜像（assets 在 script 前）/ comic=漫画十段（含新段名 lettering）。首次派单请带上，会写进 works 行' },
        unit: { type: 'string', description: '可选：章号或集号（works/stage_log 按 (work, unit) 两维记账，C4）' },
        seat: { type: 'string', description: '席位 slug（seats/*.json 里的 slug）' },
        assignee: { type: 'string', description: '可选：显式指派的执行会话 id；不填=席位认领语义' },
        brief: { type: 'string', description: '给执行会话的任务说明（写进 handoff.notes，不在公司 session 内执行）' },
        inputs: { type: 'array', items: { type: 'string' }, description: '输入文件绝对路径' },
        outputs: { type: 'array', items: { type: 'string' }, description: '期望产出绝对路径' },
        // 署名双键（裁定 D17，lib/attribution.js）：缺任一键整次派单拒写，不留半行。
        on_behalf_of: { type: 'string', maxLength: 200, description: '署名双键之一：**谁委托这次派单**——自然人名或 roleflow Person id（如 "鱼" / "p-12"）。不许填执行体名（company / company:record / panel / body / subagent / human）。★ 调用方自报，可被伪造，不是鉴权，只用于事后审计与面板归因' },
        session_key: { type: 'string', maxLength: 200, description: '署名双键之二：**哪个会话写的**（发起这次调用的会话标识）。与 on_behalf_of 同为必填，缺任一键拒写 stage_log 行' },
      },
      required: ['work', 'stage', 'seat', 'on_behalf_of', 'session_key'],
    },
    output: jsonOutput('派单回执（只写状态，不执行生产）'),
  },
  {
    name: 'company_knowledge',
    description: '读 knowledge/ 下带 YAML frontmatter（kind, applies_to, tags）的方法论，本地 frontmatter 过滤后返回命中条目。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        stage: { type: 'string', enum: STAGES, description: '按阶段过滤 applies_to' },
        seat: { type: 'string', description: '按席位 slug 过滤 applies_to' },
        kind: { type: 'string', description: '按 frontmatter kind 过滤' },
        tags: { type: 'array', items: { type: 'string' } },
        query: { type: 'string', description: '关键词（标题/标签/摘要）' },
        limit: { type: 'integer', minimum: 1, maximum: 20 },
      },
      required: [],
    },
    output: jsonOutput('知识条目（knowledge/ frontmatter 过滤）'),
  },
  {
    name: 'company_record_video',
    description: '视频段台账：生成岗**自觉上报**刚生成的视频段（写一条 stage_log 流水行 event:video-segment / stage:generating，detail 带 segment 与 seconds）。只写台账行，不触发任何生成。seconds 缺失或非正整数会被拒绝——插件不替你编秒数。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        work: { type: 'string', description: '作品目录名（worksRoot 下）' },
        unit: { type: 'string', description: '集号/章号（与 works/stage_log 的 (work,unit) 两维记账一致）' },
        segment: { type: ['integer', 'string'], description: '段标识（第几段，或该段的稳定 id）；同一 (work,unit) 内不同段必须给不同值，否则会被数成一段' },
        seconds: { type: 'integer', minimum: 1, description: '这一段实际多少秒（正整数）。必填：缺失/为 0/负数/小数一律打回，不默认 10 秒' },
        retryCount: { type: 'integer', minimum: 0, description: '可选：这一段重试了几次（如实填，不影响计费）' },
        note: { type: 'string', description: '可选：备注（来源、尾帧衔接等）' },
        // 署名双键（裁定 D17）：上报是一次人发起的工具调用 ⇒ 必须署名。
        on_behalf_of: { type: 'string', maxLength: 200, description: '署名双键之一：**谁委托这次上报**（自然人名或 Person id）。不许填 company / company:record 等执行体名。★ 自报字段，不是鉴权，只用于事后审计与面板归因' },
        session_key: { type: 'string', maxLength: 200, description: '署名双键之二：**哪个会话上报的**（会话标识）。缺任一键拒写台账行，且不落半行数据' },
      },
      required: ['work', 'unit', 'segment', 'seconds', 'on_behalf_of', 'session_key'],
    },
    output: jsonOutput('视频段上报回执（stage_log 流水行）'),
  },
  {
    name: 'company_record_metric',
    description: '数据回流台账：跟踪岗**自觉上报**一条度量值（写一条 stage_log 流水行 event:metric，detail 带 metric/value/source），让它挂到 (work,unit) 节点上——`/api/content-company/tree` 的节点会带出 `metrics`（同一度量取 seq 最新，并报有几条历史）。metric 走**受控词表**（完播率 / 3 秒留存 / 掉点秒 / 点赞转粉率 / 评论区情绪 / 追读率 / 完读率 / 付费转化率 / 采纳热点条目），未知名一律打回，不收自由字符串；value 按该度量的口径校验（percent 是 0–100 不是 0–1），越界打回不截断。只写台账行，不推阶段、不改文件（文件侧仍归各自 analytics/、audience/）。',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        work: { type: 'string', description: '作品目录名（worksRoot 下）' },
        unit: { type: 'string', description: '集号/章号（回流数据必须绑到 (work,unit)，否则「哪一秒掉点」无法回灌分镜）' },
        metric: { type: 'string', description: `度量名（受控词表）：${METRIC_NAMES.join(' / ')}` },
        value: { type: ['number', 'string'], description: '实际数值（数字或纯数字字符串）。按该度量口径校验：percent 0–100、seconds ≥0、count 非负整数、score -1..1' },
        source: { type: 'string', description: '数据从哪来（平台名/人工统计/发布侧回灌）。必填可读来源——无来源的数无法复核，读数侧也不替它编' },
        note: { type: 'string', description: '可选：备注（样本量、统计时段等）' },
        // 署名双键（裁定 D17）：度量是一条人发起的上报，必须能回指"谁委托的、哪个会话"。
        on_behalf_of: { type: 'string', maxLength: 200, description: '署名双键之一：**谁委托这次上报**（自然人名或 Person id）。不许填 company / company:record 等执行体名。★ 自报字段，不是鉴权，只用于事后审计与面板归因' },
        session_key: { type: 'string', maxLength: 200, description: '署名双键之二：**哪个会话上报的**（会话标识）。缺任一键拒写台账行，且不落半行数据' },
      },
      required: ['work', 'unit', 'metric', 'value', 'source', 'on_behalf_of', 'session_key'],
    },
    output: jsonOutput('度量上报回执（stage_log 流水行 + 该 unit 当前度量集）'),
  },
];
