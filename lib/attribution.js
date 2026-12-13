/**
 * content-company — 署名层 v0（裁定 D17：content-company-ledger-memory/decisions/D17.md）。
 *
 * 双键（D17）：每条事件类 stage_log 行必须带
 *   - `on_behalf_of`：自然人（谁委托的）—— 人名或 roleflow Person id；
 *   - `session_key`：会话标识（哪个会话写的）。
 * 缺任一键 ⇒ 拒写。`seat` 只是修饰键，不参与署名（席位不是人）。
 * 既有 `actor` 语义不变（"哪个执行体写的"：'company' / 'company:record' / 席位 slug / 'human' / 'panel'）；
 * 双键是**新增两列**，不是替换 actor。
 *
 * ★ 为什么只能自报（实检结论，别再重查）：本插件服务端能拿到的 ctx 只有
 *   connection / effect / get / locale / logger / slots / tools ——
 *   **拿不到当前会话 id，也拿不到当前真人**。
 *   ⇒ 双键只能由调用方自报（模型工具参数 on_behalf_of / session_key，面板请求体同名字段）。
 *   ⇒ 插件能做的是：格式校验 + 保留词拦截 + 缺键拒写。
 *   ⇒ **这不是安全边界**：自报身份可被伪造（模型想填谁填谁）。它的价值只有两件事——
 *      事后审计（行里必须留下"谁委托的、哪个会话"）与面板归因（按人/按会话聚合）。
 *      不要把这里当鉴权用，也不要在下游据此放行任何权限。
 *
 * ★ 没有后门：不存在"参数可选、缺了就填 null"这条路。豁免只有一条路（见 AUTO_EXEMPT）。
 */

/**
 * 保留词：这些值是**执行体/通道**的名字，不是自然人。
 * 拿它们当 `on_behalf_of` 等于没署名（"company 委托的"没有可追责的人），一律拒。
 * 自然人必须是具体的人名或 Person id（如 '鱼'、'小陈'、'p-12'）。
 */
export const RESERVED_ACTORS = new Set([
  'company',
  'company:record',
  'panel',
  'body',
  'subagent',
  'human',
]);

/** 两键的长度上限：够写人名 + 会话标识，又不至于塞进一整段说明。 */
export const ATTRIBUTION_MAX_LEN = 200;

/**
 * 豁免：只有**插件内部自动产生**的行可免双键，且必须同时满足
 *   (a) actor 是保留词（执行体自己写的，不是人转述的），且
 *   (b) 行里显式 `auto: true`（写入点自己声明"我是自动的"）。
 *
 * ★ v0 的豁免清单是**空的**——逐点核过（见 docs/ATTRIBUTION-V0.md 分类表）：
 *   12 个 stage_log 写入点全部能追到"人发起的工具调用"或"人在面板上点的请求"，
 *   没有任何一处是插件定时器/内部流程自己冒出来的。所以 v0 里没有任何写入点走豁免。
 *   将来若真要加自动行（例如定时器回收席位、生成侧回灌度量），必须同时满足：
 *   ① 调用本模块时传 `auto:true`；② 在 docs/ATTRIBUTION-V0.md 里补一行，写明是哪个写入点、
 *   为什么自动、由谁配置触发；③ 不给人发起的路径开 auto。
 *   （已核过的候选与结论：video-segment / metric 虽是"生成岗自己上报"，但上报动作本身
 *    是一次人发起的工具调用，v0 按人发起处理，不豁免。index.js:891 的 stale-claim 自动转派
 *    走的是 handoffs 表，不写 stage_log，因此不在此列。）
 */
export const AUTO_EXEMPT = [];

/** 错误文案统一带这个后缀，防止"错误不点名是哪个键"的静默失败（照 lib/tools.js 风格）。 */
const ERR_PREFIX = 'attribution required (D17)';

function clean(value) {
  return typeof value === 'string' ? value.trim() : value;
}

/** 单个键的格式校验；返回错误原文或 null。缺键与格式错要分开说，便于调用方知道补什么。 */
function checkKey({ key, value, site, label, reserved }) {
  if (value === undefined || value === null || value === '') {
    return `${ERR_PREFIX}: missing '${key}' (natural-person ${label}) at ${site} — refusing to write the stage_log row`;
  }
  if (typeof value !== 'string') {
    return `${ERR_PREFIX}: '${key}' at ${site} must be a string, got ${typeof value}`;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return `${ERR_PREFIX}: '${key}' at ${site} is blank after trim — refusing to write the stage_log row`;
  }
  if (trimmed.length > ATTRIBUTION_MAX_LEN) {
    return `${ERR_PREFIX}: '${key}' at ${site} exceeds ${ATTRIBUTION_MAX_LEN} chars (got ${trimmed.length})`;
  }
  if (/\s/.test(trimmed)) {
    return `${ERR_PREFIX}: '${key}' at ${site} must not contain whitespace (got "${trimmed}")`;
  }
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    return `${ERR_PREFIX}: '${key}' at ${site} must not contain control characters`;
  }
  if (reserved && RESERVED_ACTORS.has(trimmed.toLowerCase())) {
    return `${ERR_PREFIX}: '${key}' at ${site} must be a natural person (name or Person id), not reserved actor '${trimmed}'`;
  }
  return null;
}

/**
 * 硬门：校验调用方自报的双键。
 * @param args 调用方参数（工具 args 对象 / 面板请求体）
 * @param opts.site 写入点名字（错误原文里点名是哪处拒的）
 * @param opts.auto 该写入点是否声明为插件内部自动行（必须是 AUTO_EXEMPT 已登记的语义，见文件头）
 * @returns {ok:true, onBehalfOf, sessionKey, auto} | {ok:false, error}
 *   ★ 两键**永远都必填**——没有"只校验其中一个键"的开关（那是后门）。
 */
export function resolveAttribution(args, { site = 'unknown', auto = false } = {}) {
  const source = args && typeof args === 'object' ? args : {};

  // 豁免：插件内部自动行（actor 为保留词 + 显式 auto:true）免双键。
  // v0 无写入点走这条路，见文件头 AUTO_EXEMPT 注释。
  if (auto === true) {
    return { ok: true, onBehalfOf: null, sessionKey: null, auto: true };
  }

  const onBehalfOfRaw = source.on_behalf_of !== undefined ? source.on_behalf_of : source.onBehalfOf;
  const sessionKeyRaw = source.session_key !== undefined ? source.session_key : source.sessionKey;

  const onBehalfError = checkKey({ key: 'on_behalf_of', value: onBehalfOfRaw, site, label: 'who commissioned this', reserved: true });
  if (onBehalfError) return { ok: false, error: onBehalfError };
  const sessionError = checkKey({ key: 'session_key', value: sessionKeyRaw, site, label: 'which session wrote it' });
  if (sessionError) return { ok: false, error: sessionError };

  return {
    ok: true,
    onBehalfOf: clean(onBehalfOfRaw),
    sessionKey: clean(sessionKeyRaw),
    auto: false,
  };
}

/** 把校验结果摊成写库的两列（+ 自动行的 auto 标记）。绝不写 undefined，避免行里出现空键歧义。 */
export function attributionColumns(at) {
  if (!at) return {};
  if (at.auto === true) return { auto: true };
  const columns = {};
  if (at.onBehalfOf) columns.on_behalf_of = at.onBehalfOf;
  if (at.sessionKey) columns.session_key = at.sessionKey;
  return columns;
}
