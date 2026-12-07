/**
 * content-company — 工具面（只有 4 个工具）。
 *
 * 硬约束：
 *  - 这些工具**绝不**触发任何生成或人工闸（不碰豆包 confirmText、画布批准令牌、
 *    beat awaiting_author、抖音 mode:"publish"）。派单只写 handoffs + stage_log。
 *  - 工具白名单 fail closed：席位 tools_allow 里的名字必须在 KNOWN_TOOLS 里显式登记，
 *    未登记一律拒绝（宁可漏不可错）。
 *  - 作品正文在 worksRoot/<作品名>，插件只读，不写作品正文。
 */

import fs from 'node:fs';
import path from 'node:path';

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
export const LINES = ['novel', 'video'];

export const LINE_STAGES = {
  novel: ['brief', 'bible', 'script', 'draft', 'verify', 'qc', 'assets', 'post', 'publish'],
  video: ['brief', 'bible', 'assets', 'script', 'storyboard', 'shots_ready', 'generating', 'qc', 'post', 'publish'],
};

/** 网文插图时机（独立于视频线的 assets）：正文过终审后才配图，不反向影响视频线。 */
export const ILLUSTRATION = { line: 'novel', stage: 'assets', afterStage: 'qc', note: '网文插图：qc 之后' };

/** 两线阶段的并集，只用于枚举校验与席位 stage 字段合法性。 */
export const STAGES = [...new Set([...LINE_STAGES.video, ...LINE_STAGES.novel])];

/** 某条线的阶段序；未知 line 时退回并集（保守：判定会如实报缺）。 */
export function stagesOf(line) {
  return LINE_STAGES[line] || STAGES;
}

/** 每阶段的前置：work 目录里必须存在的文件（相对路径），以及是否需要人工闸。 */
export const STAGE_REQUIREMENTS = {
  brief: { inputs: [], humanRequired: false, note: '立项：把创意落成 brief.md' },
  bible: { inputs: ['brief.md'], humanRequired: false, note: '设定集：世界观/角色/场景/道具' },
  script: { inputs: ['bible.md'], humanRequired: false, note: '剧本/大纲成稿' },
  draft: { inputs: ['script.md'], humanRequired: false, note: '正文（章）——由常驻执行会话写，不在公司 session 内做' },
  verify: { inputs: ['draft'], humanRequired: false, note: '连续性/设定一致性校对' },
  qc: { inputs: ['draft', 'verify'], humanRequired: false, note: '去味改写 + 审稿人终审' },
  assets: { inputs: ['bible.md'], humanRequired: true, note: '媒体资产（角色/场景参考图）：视频线在 script 之前，人工闸在执行侧（画布 G1）' },
  storyboard: { inputs: ['script.md'], humanRequired: false, note: '画布拆镜：内容来自上游剧本连线，不复制剧本全文' },
  shots_ready: { inputs: ['script.md'], humanRequired: false, note: '分镜表已拆完，G2 校验通过（闸号 canvas:G2）' },
  generating: { inputs: ['script.md'], humanRequired: true, note: '按秒计费的批量生成：需画布批准令牌（quoteId=预算指纹），公司侧绝不代按' },
  post: { inputs: [], humanRequired: true, note: '剪辑/字幕/配音：外部能力席位，人工闸在执行侧' },
  publish: { inputs: [], humanRequired: true, note: '发布：默认 draft/private，公司只记录不投递（≡ 画布 delivered）' },
};

/**
 * fail-closed 工具白名单：只登记**已在参照物源码里核实过**的名字。
 * 未列出的名字在 company_assign 里会被拒绝（见 validateSeat）。
 * 不确定存在的外部工具名（豆包/发布器）故意不登记——见 seats/*.json 的 notes 与 README 说明。
 */
export const KNOWN_TOOLS = new Set([
  // DSH 内置（本会话可见）
  'read', 'glob', 'grep', 'write', 'edit', 'bash', 'web_search', 'web_fetch', 'present',
  // dsh-workflow-canvas：已在 node_modules/dsh-workflow-canvas/index.js 里 grep 到 name: '...'
  'canvas_generate', 'canvas_inspect', 'canvas_patch', 'canvas_preset', 'canvas_workflow',
  // 以下名字取自本机运行中的工具目录（可见但未在插件源码里 grep 核对）——
  // 只登记【只读/自检】类，生成与投递类一律不进白名单。
  'canvas_list_projects', 'canvas_node_status', 'canvas_layout_get', 'canvas_production_status',
  'doubao_status', 'doubao_ffmpeg_status', 'doubao_selfcheck', 'doubao_delivery',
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

export function normalizeSeat(raw, file) {
  if (!raw || typeof raw !== 'object') throw new Error(`${file}: not an object`);
  const required = ['slug', 'name', 'kind', 'stage'];
  for (const key of required) {
    if (!raw[key]) throw new Error(`${file}: missing field ${key}`);
  }
  if (raw.kind !== 'expert' && raw.kind !== 'tool') throw new Error(`${file}: kind must be expert|tool`);
  if (raw.kind === 'expert' && !raw.expert_source) throw new Error(`${file}: expert seat needs expert_source`);
  if (!STAGES.includes(raw.stage)) throw new Error(`${file}: stage ${raw.stage} not in ${STAGES.join(',')}`);
  if (!Array.isArray(raw.tools_allow)) throw new Error(`${file}: tools_allow must be an array`);
  return {
    slug: raw.slug,
    name: raw.name,
    kind: raw.kind,
    expert_source: raw.expert_source || null,
    tools_allow: raw.tools_allow,
    output_contract: raw.output_contract || null,
    stage: raw.stage,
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
  for (const intent of FORBIDDEN_INTENTS) {
    if (String(seat.notes || '').includes(intent) && !/人工闸|不触发|绝不/.test(String(seat.notes || ''))) {
      problems.push(`seat notes mention a gated intent without stating it stays on the executor: ${intent}`);
    }
  }
  return problems;
}

// ── 作品定位：显式 workId（= worksRoot 下的目录名），插件只读 ────────────────

export function resolveWorkDir(worksRoot, workId) {
  if (!workId || typeof workId !== 'string') throw new Error('workId is required (the works dir name)');
  if (workId.includes('/') || workId.includes('..') || path.isAbsolute(workId)) {
    throw new Error(`workId must be a single dir name under worksRoot, got: ${workId}`);
  }
  const dir = path.join(worksRoot, workId);
  const resolved = path.resolve(dir);
  if (!resolved.startsWith(path.resolve(worksRoot) + path.sep)) {
    throw new Error(`workId escapes worksRoot: ${workId}`);
  }
  return resolved;
}

/**
 * 检查阶段前置：文件存在性（只读）+ 该阶段是否有未通过的闸门记录。
 * line 决定用哪条阶段序（C2）：video 线按画布十态，novel 线按网文序。
 * 未知 line 不猜——如实回 line 错误，让上层把它当成缺失前置报出来。
 */
export function checkInputs(workDir, stage, handoffs, line = 'novel') {
  const spec = STAGE_REQUIREMENTS[stage] || { inputs: [], humanRequired: false, note: '' };
  const missing = [];
  for (const rel of spec.inputs) {
    if (!fs.existsSync(path.join(workDir, rel))) missing.push(rel);
  }
  const unknownLine = !LINE_STAGES[line];
  const done = (handoffs || []).filter((h) => h && h.work && h.stage && h.completedAt);
  const order = stagesOf(line);
  // stage 不属于这条线时不能靠 slice(-1) 蒙混：整条线都算未过，并如实说明。
  const idx = order.indexOf(stage);
  const priorStages = idx >= 0 ? order.slice(0, idx) : order;
  const missingStages = priorStages.filter((s) => !done.some((h) => h.work === path.basename(workDir) && h.stage === s));
  return {
    missing,
    missingStages,
    line: line || null,
    lineKnown: !unknownLine,
    humanRequired: spec.humanRequired,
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

// ── 4 个工具的定义 ───────────────────────────────────────────────────────────

export const TOOL_NAMES = ['company_status', 'company_next', 'company_assign', 'company_knowledge'];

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
        line: { type: 'string', enum: LINES, description: '制作线：novel=网文序（插图在 qc 后）/ video=画布十态镜像（assets 在 script 前）。首次派单请带上，会写进 works 行' },
        unit: { type: 'string', description: '可选：章号或集号（works/stage_log 按 (work, unit) 两维记账，C4）' },
        seat: { type: 'string', description: '席位 slug（seats/*.json 里的 slug）' },
        assignee: { type: 'string', description: '可选：显式指派的执行会话 id；不填=席位认领语义' },
        brief: { type: 'string', description: '给执行会话的任务说明（写进 handoff.notes，不在公司 session 内执行）' },
        inputs: { type: 'array', items: { type: 'string' }, description: '输入文件绝对路径' },
        outputs: { type: 'array', items: { type: 'string' }, description: '期望产出绝对路径' },
      },
      required: ['work', 'stage', 'seat'],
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
];
