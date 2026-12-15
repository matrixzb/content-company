/**
 * lib/pipeline.js —— 小说创作五段流水线（纯函数，不碰宿主、不碰 kv）。
 *
 * 为什么独立成纯函数模块（TECHNICAL D-蓝图 / AC-1、AC-2 判据锚点）：
 *   五段词表与状态推导是「产品语义」，与存储、路由、宿主服务都无关；
 *   独立出来才能被 route handler、client、单测三方共用同一口径，
 *   也才能用 node --test 直接钉死（tests/pipeline-mapping.test.js）。
 *
 * ★ 语义污染红线（DESIGN §0.8 反面清单第 1 条）：阶段名永远只有
 *   「题材 / 大纲 / 章节 / 修订 / 发布」；「开发中 / 测试中 / 验收」等
 *   软件阶段词不得作为小说阶段名出现。任务卡可以用「待办 / 进行中 / 已完成」，
 *   但那是任务状态（见 lib/store.js tasks 表 status），不得冒充阶段名。
 *
 * ★ 锁链规则（TECHNICAL §2.1，防口径分裂）：题材未确定 ⇒ 除题材外全部段锁定
 *   （isLocked）；topics/confirm 是唯一解锁点，解锁动作在路由层落台账行，
 *   本模块只回答「锁没锁」，不产生任何副作用。
 */

/**
 * 五段流水线词表（唯一权威清单；AC-1 的 grep 判据就是这五个 label）。
 * stages = 该段覆盖的制作线阶段（lib/tools.js LINE_STAGES.novel 的词），
 * 供 productionStagesOf 做「流水线段 → 制作阶段」映射（AC-2）。
 */
export const NOVEL_PIPELINE = Object.freeze([
  { id: 'topic', label: '题材', stages: Object.freeze(['brief']) },
  { id: 'outline', label: '大纲', stages: Object.freeze(['bible']) },
  { id: 'chapter', label: '章节', stages: Object.freeze(['script', 'draft']) },
  { id: 'revise', label: '修订', stages: Object.freeze(['verify', 'qc']) },
  { id: 'publish', label: '发布', stages: Object.freeze(['assets', 'post', 'publish']) },
]);

/** 五段 id 清单（词表校验用；client/路由不再各抄一份）。 */
export const PIPELINE_IDS = Object.freeze(NOVEL_PIPELINE.map((s) => s.id));

/** 四态状态词（stageStatusOf 的返回值域；client 徽标按它渲染）。 */
export const STAGE_STATUSES = Object.freeze(['not_started', 'active', 'waiting_decision', 'finalized']);

/**
 * 制作线阶段 → 流水线段的反向映射由 productionStagesOf 正向给；
 * 这里只做「段 id → 制作阶段清单」的查表（未知段回空数组，不抛错）。
 */
const PRODUCTION_STAGES = new Map(NOVEL_PIPELINE.map((s) => [s.id, s.stages]));

/**
 * pipeline 行 id 形如 `<work>:<stage>`（TECHNICAL §1.2 pipeline 表）。
 * work 名本身可能含 ':'，所以从**最后一个**冒号切开，后半全算段 id（段 id 本身不含 ':'）。
 */
export function productionStagesOf(pipelineId) {
  const raw = String(pipelineId == null ? '' : pipelineId);
  const idx = raw.lastIndexOf(':');
  const stage = idx >= 0 ? raw.slice(idx + 1) : raw;
  return [...(PRODUCTION_STAGES.get(stage) || [])];
}

/**
 * 锁链判定：题材段永不锁；其余段在题材未确定时一律锁。
 * @param {string} stageId 五段 id 之一
 * @param {boolean} topicConfirmed work_settings.topicConfirmed
 */
export function isLocked(stageId, topicConfirmed) {
  if (stageId === 'topic') return false;
  return !topicConfirmed;
}

/**
 * 单段状态推导（四态，AC-2 判据）。输入全是只读事实，无任何宿主依赖：
 *   pipelineRow  —— pipeline 表该行（可空：还没落过行 ⇒ 按未开始算）
 *   tasks        —— tasks 表该作品的任务行（已按作品过滤；可空）
 *   gates        —— 该段相关闸的记录行（event:'gate'；可空 ⇒ 不判闸）
 *   topicConfirmed —— 锁链事实（false ⇒ 未解锁段一律 not_started）
 *
 * 判定顺序（锁链 > 显式定稿 > 有活干 > 卡在闸 > 全部干完）：
 *   1. 未解锁（非题材段且题材未确定）      ⇒ not_started（锁着的段没有进度可言）
 *   2. pipelineRow.status === 'finalized' ⇒ finalized（显式定稿是最强事实）
 *   3. 该段有 claimed 任务                 ⇒ active（有人在干就是进行中）
 *   4. 有未过闸记录                        ⇒ waiting_decision（闸证据挡着该段出流）
 *   5. 该段任务全部 done 且至少一条        ⇒ finalized（推导定稿；显式定稿优先）
 *   6. 该段有 done 任务                    ⇒ active（干了一部分）
 *   7. 其余（只有 todo / 没有任务）        ⇒ not_started（还没开工）
 *
 * @returns {'not_started'|'active'|'waiting_decision'|'finalized'}
 */
export function stageStatusOf({ pipelineRow = null, tasks = [], gates = [], topicConfirmed = false } = {}) {
  const stage = pipelineRow && pipelineRow.stage ? String(pipelineRow.stage) : null;
  if (stage && stage !== 'topic' && !topicConfirmed) return 'not_started';
  if (pipelineRow && pipelineRow.status === 'finalized') return 'finalized';
  const list = Array.isArray(tasks) ? tasks : [];
  const stageTasks = stage ? list.filter((t) => t && t.stage === stage) : list;
  const claimed = stageTasks.filter((t) => t.status === 'claimed');
  const done = stageTasks.filter((t) => t.status === 'done');
  const gateRows = (Array.isArray(gates) ? gates : [])
    .filter((r) => r && (r.event === 'gate' || r.kind === 'gate'));
  // 闸记录只认 decision==='approved' 为过闸（与 tools.js guardDispatch/unpassedGates 同口径）；
  // 没有闸行 ⇒ 没有闸证据 ⇒ 不判 waiting（全新作品不该一上来就「卡在拍板」）。
  const approved = new Set(gateRows.filter((r) => r.decision === 'approved').map((r) => r.gate));
  const unpassed = gateRows.filter((r) => !approved.has(r.gate));
  if (claimed.length > 0) return 'active';
  if (unpassed.length > 0) return 'waiting_decision';
  if (stageTasks.length > 0 && done.length === stageTasks.length) return 'finalized';
  if (done.length > 0) return 'active';
  return 'not_started';
}

/**
 * 焦点推导（M2 总览的 focus 栏）：
 *   missing     —— 还没定稿的段 label（按词表序；「现在缺什么」一眼可读）
 *   pendingCount—— 处于 waiting_decision 的段数（「几段卡在拍板」）
 * @param {Array<{id:string,label:string,status:string}>} stages 五段状态行
 */
export function deriveFocus(stages) {
  const list = Array.isArray(stages) ? stages : [];
  const missing = list
    .filter((s) => s && s.status !== 'finalized')
    .map((s) => s.label || s.id || '');
  const pendingCount = list.filter((s) => s && s.status === 'waiting_decision').length;
  return { missing, pendingCount };
}
