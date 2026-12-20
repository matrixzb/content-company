/**
 * content-company — 插件入口（Host 侧）。
 *
 * 形态借 dsh-company（kv.open per-record + restore 归位 + ctx.slots 挂载 + 本地 HTTP 供看板），
 * 语义自定：席位制 + 派单只写状态，不做内容生产、不触发任何生成/人工闸。
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  openStore, releaseStore, loadAll, put, nextSeq,
  WORKS_TABLE, SEATS_TABLE, HANDOFFS_TABLE, STAGE_LOG_TABLE, KNOWLEDGE_TABLE,
  TABLES, TABLE_TASKS, TABLE_PIPELINE, TABLE_TOPICS, TABLE_DISCUSSIONS,
  TABLE_DISCUSSION_MSGS, TABLE_RECRUITS, TABLE_WORK_SETTINGS,
} from './lib/store.js';

// 署名层（裁定 D17）：stage_log 事件行的双键硬门。校验只做格式 + 保留词 + 缺键拒写，
// 身份由调用方自报（ctx 拿不到会话 id 与真人），不是安全边界，见 lib/attribution.js 文件头。
import { resolveAttribution, attributionColumns } from './lib/attribution.js';

import {
  STAGES, STAGE_REQUIREMENTS, LINE_STAGES, stagesOf, TOOL_DEFINITIONS, TOOL_NAMES,
  loadSeats, validateSeat, resolveWorkDir, checkInputs,
  makeHandoff, handoffPath, scanKnowledge, filterKnowledge, readDotState,
  guardDispatch, guardAcceptance, GATES, GATE_IDS, gatesForStage, contractPaths,
  onDemandForStage, isOnDemandSeat, RESERVED_WORK_NAMES, isReservedWorkName,
  claimEligibility, declineHandoff, forceAssignOnAllDecline,
  seatStageOf, seatStagesOf, isOpenHandoff, unpassedGates, seatArtifactRow,
  COMPANY_METRICS, METRIC_NAMES, normalizeMetric, checkMetricValue,
} from './lib/tools.js';

import {
  COST_SCAN_DEFAULTS, readVideoUnitPrice, countVideoSegments, countVideoFromShotTables,
  collectCostRows, writeCostRows, publishCostReading,
} from './lib/costs.js';

import { analyticsRoutes } from './lib/routes-analytics.js';

// 进度看板（A 版）：五区聚合采集器——与 board/build.mjs（B 版）共用同一份逻辑
import { collectSnapshot } from './lib/progress-snapshot.mjs';

import { artifactEvidence } from './lib/gate-evidence.js';

// ── 小说工作台数据底座（TECHNICAL D-蓝图：纯函数模块，路由只是薄胶水）──────────
import { NOVEL_PIPELINE, stageStatusOf, isLocked, productionStagesOf, deriveFocus } from './lib/pipeline.js';
import { findLibraryDir, loadRoster, searchExperts, ccLine } from './lib/experts.js';
import { defaultWorkSettings, mergeWorkSettings, normalizeSwitches, fadeEvidence, conductorEvidence } from './lib/workbench.js';

// P2 内收：dsh-novel-workbench 数据底座（lib/novel/**，单端点 /novel/api 按 body.a 分发）。
// Phase 0 骨架：core 已内联（lib/novel/core/，pipeline.js→novel-stages.js，annotate 除外），
// works.js 定位层（取代 WB 全局单作品）+ api.js 动作壳 + llm.js 模型通道。
import { novelApi } from './lib/novel/api.js';

const PKG_DIR = path.dirname(fileURLToPath(import.meta.url));

export const inject = ['tools', 'storage', 'storage.backend.json', 'connection'];

/** 构建特征串（AC-13~20 契约判据：client/contract-check 都 grep 它）。
 *  ★ 与 client/panel.js 内 BUILD_TAG 必须同值（AC-19 同文件口径；tests/client-views-inline.test.js V2 钉住）。
 *  2026-12-20：随 chat-shell 提交（0b62e42）同步到 cc-workbench-20261220a-chat；
 *  2026-12-20b：招募视图修复（shadowed 计数/岗位空类/重复招募/去向可见）⇒ cc-workbench-20261220b-recruit-fix。
 *  2026-12-20c：线分类服务端唯一口径＋下拉带计数＋卡片中英双语名＋介绍读取（三 bug 收口）。 */
export const BUILD_TAG = 'cc-workbench-20261220c-recruit-fix';

/** 派单/配置里绝不允许出现的闸意图（fail closed，运行期第二道闸）。 */
const GATED_MARKERS = ['confirmText', 'mode:"publish"', 'mode: "publish"', 'awaiting_author', '批准令牌'];

// 刻意不导出 Config：宿主把导出的 Config 当 schemastery/zod schema 处理，
// 普通对象会让 entry 激活失败（实测：TypeError: Cannot read properties of
// undefined (reading 'validate')）。本插件的四个配置项走 cordis.patch.yml 的
// config 覆盖 + apply(ctx, config) 的 DEFAULTS 合并，不需要设置页。
// 要设置页时再按 dsh-doubao-video 的写法导出 z.object({...})，每个字段
// 必须 .extra('volatile', true)，否则 settings.update() 会抛
// "Plugin entry … has no volatile fields"。

const DEFAULTS = {
  worksRoot: '/Users/wingzb/deepseek-harness/works',
  knowledgeRoot: '/Users/wingzb/deepseek-harness/content-company/knowledge',
  seatsRoot: '',
  mirrorHandoff: false,
};

export function apply(ctx, config = {}) {
  const cfg = { ...DEFAULTS, ...(config || {}) };
  const seatsRoot = cfg.seatsRoot ? path.resolve(cfg.seatsRoot) : path.join(PKG_DIR, 'seats');

  let store = null;
  let storeError = null;
  let seatCache = [];
  // boot() 是后台跑的（route handler 用 `await initialized` 自己排队，boot 本身没人 await）。
  // 若释放发生在 boot 写完之前，模块变量会被提前置 null，boot 里的 put(store, …) 就炸成
  // unhandledRejection（实测：TypeError: Cannot read properties of null (reading 'putRecord')）。
  // ⇒ 关闭动作不提前抢：boot 落 finally 时自己补做，写序不变。
  let closingDuringBoot = false;

  // 存储 unit 一个 handle 只允许一个活跃持有者（实测报错：
  // unit 'content_company' is already open; a unit has exactly one live handle）。
  // ⇒ handle 由 lib/store.js 模块级共享 + 引用计数；激活释放时 releaseStore()，
  //   计数归零才 close（不 close 会让之后的激活永远打不开；早于 boot 注册，
  //   保证 open 失败时也有配对的 release）。写法借 dsh-company/index.js:2640。
  ctx.effect(() => async () => {
    // boot 还在跑 ⇒ 让它跑完写序，收尾交给 boot 的 finally（见上面的 closingDuringBoot）
    if (!store) closingDuringBoot = true;
    else { store = null; await releaseStore(); }
  });

  const initialized = boot();

  async function boot() {
    try {
      const opened = await openStore(ctx);
      store = opened.store;
      storeError = opened.error;
      // 本地别名一次定终身：dispose 会在两个 await 之间把模块变量 store 置 null，
      // 每个 await 之后再读模块变量都会拿到 null ⇒ put(null,…) 炸成未处理拒绝。
      const s = store;
      if (!s) {
        ctx.logger?.warn?.(`content-company: storage unavailable (${storeError}); running read-only degraded`);
      }
      const loaded = loadSeats(seatsRoot);
      seatCache = loaded.seats;
      for (const err of loaded.errors) ctx.logger?.warn?.(`content-company: seat file rejected: ${err}`);
      if (s && !closingDuringBoot) {
        await restore(s);
        await refreshKnowledgeIndex(s);
      }
    } finally {
      if (closingDuringBoot) { store = null; await releaseStore(); }
    }
  }

  /** 归位：席位表回填 seats 表；works/handoffs/stage_log 原样留在表里，只修被打断的状态。 */
  async function restore(s = store) {
    const snap = await loadAll(s);
    for (const seat of seatCache) {
      const prior = snap.seats.find((row) => row.slug === seat.slug) || {};
      await put(s, SEATS_TABLE, seat.slug, {
        ...seat,
        currentWork: prior.currentWork || null,
        stuckAtGate: prior.stuckAtGate || null,
        status: prior.status === 'busy' ? 'interrupted' : (prior.status || 'idle'),
        updatedAt: prior.updatedAt || null,
      });
    }
    for (const handoff of snap.handoffs) {
      if (handoff.status === 'running' && !handoff.completedAt) {
        await put(s, HANDOFFS_TABLE, handoff.id, { ...handoff, status: 'interrupted' });
      }
    }
  }

  async function refreshKnowledgeIndex(s = store) {
    const { entries, errors } = scanKnowledge(cfg.knowledgeRoot);
    for (const err of errors) ctx.logger?.warn?.(`content-company: knowledge: ${err}`);
    const snap = await loadAll(s);
    const seen = new Set();
    for (const entry of entries) {
      seen.add(entry.id);
      const prior = snap.knowledge_index.find((k) => k.id === entry.id);
      if (!prior || prior.updatedAt !== entry.updatedAt) await put(s, KNOWLEDGE_TABLE, entry.id, entry);
    }
    for (const stale of snap.knowledge_index) {
      if (!seen.has(stale.id)) await put(s, KNOWLEDGE_TABLE, stale.id, { ...stale, removed: true });
    }
    return entries;
  }

  // 认单制默认开（§十一 P0）：派单口径的唯一读取点。
  // 'claim'（缺省）= 席位先自证有资格才落 handoff；'assign' = 只保留总监指派语义。
  function currentDispatchMode() {
    return cfg.dispatchMode === 'assign' ? 'assign' : 'claim';
  }

  // 名册对称（P2 缓行回收 2026-12-17）：展示口径与认单资格同口径——
  // seatStagesOf 并集（主阶段 ∪ line_stages 附加阶段，lib/tools.js:1108；claimEligibility :1160 即此口径）。
  // 否则带 line_stages 的席位（如 continuity-editor@comic qc）在名册里隐形、认单却接得到。
  function seatsOfStage(stage) {
    return seatCache.filter((s) => seatStagesOf(s).includes(stage));
  }

  async function currentStage(snap, workId) {
    const work = snap.works.find((w) => w.id === workId);
    if (work && work.stage && STAGES.includes(work.stage)) return work.stage;
    const logs = snap.stage_log.filter((l) => l.work === workId).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    const last = logs[logs.length - 1];
    return last && last.stage ? last.stage : 'brief';
  }

  /**
   * 作品属于哪条制作线（novel|video）：works 表的 line 字段为准（C4 两维口径），
   * 没登记 line 的旧行按 novel 判定并在返回里如实标 lineKnown:false，
   * 让上层能看出「这条作品没声明线，前置按网文序算」而不是静默猜。
   */
  function lineOf(snap, workId) {
    const work = snap.works.find((w) => w.id === workId);
    const line = work && work.line ? work.line : null;
    return { line: line || 'novel', lineKnown: Boolean(line && LINE_STAGES[line]) };
  }

  /**
   * 闸记录（§十二 人工闸表落盘处）：闸的批准/打回写进 stage_log，
   * event:'gate' + gate + decision:'approved'|'rejected' + actor + reason。
   * checkInputs / guardDispatch 读这些行来判断某阶段的闸是否已过。
   */
  async function gateRows(storeRef, workId = null) {
    if (!storeRef) return [];
    const rows = await loadAll(storeRef).then((s) => s.stage_log.filter((l) => l.event === 'gate'));
    return workId ? rows.filter((r) => !r.work || r.work === workId) : rows;
  }

  /**
   * 闸覆盖表（AC-5「闸可配置」）：work_settings.flow.gateOverrides ⇒ {stage: gateIds[]}。
   * 没有配置 / 形状不对 ⇒ null（= r1 默认闸表，checkInputs/guardDispatch 零回退）。
   * companyNext/companyDispatch/dispatch-claim 全部经它取覆盖，绝不在调用点各读各的。
   */
  async function gateOverridesOf(snap, workId) {
    try {
      const row = (snap.work_settings || []).find((s) => s && (s.work === workId || s.id === workId));
      const settings = mergeWorkSettings(row, workId);
      const ov = settings.flow && settings.flow.gateOverrides;
      return ov && typeof ov === 'object' && !Array.isArray(ov) ? ov : null;
    } catch {
      return null;
    }
  }

  /** 作品行读取 → 合并缺省的工作台设置（缺行 ⇒ 全缺省，不要求迁移）。 */
  async function settingsOf(snap, workId) {
    const row = (snap.work_settings || []).find((s) => s && (s.work === workId || s.id === workId));
    return mergeWorkSettings(row, workId);
  }

  /** 工作台设置写入（幂等：读-合并-写回；createdAt 只认第一次）。 */
  async function writeSettings(storeRef, workId, patch) {
    const snap = await loadAll(storeRef);
    const cur = await settingsOf(snap, workId);
    const next = {
      ...cur, ...patch, work: workId,
      createdAt: cur.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await put(storeRef, TABLE_WORK_SETTINGS, workId, next);
    return next;
  }

  /**
   * 台账行（work/unit 两维，C4 口径）：看板 claim/assign/done、题材确定、流程变更
   * 各落一行，统一台账查询一律走 stage_log（TECHNICAL §1.2 边界：tasks 表与 handoffs
   * 表是两套并行实体，台账只此一份，防双系统各自记）。署名双键走 D17 硬门。
   */
  async function appendLedgerRow(storeRef, { work, unit = null, stage = null, event, seat = null, actor = 'human', reason = '', extra = {}, attribution }) {
    const snap = await loadAll(storeRef);
    const seq = nextSeq(snap.stage_log);
    const id = `${work || 'global'}-${event}-${seq}`;
    await put(storeRef, STAGE_LOG_TABLE, id, {
      work: work || null, unit: unit || null, stage: stage || null, seq,
      at: new Date().toISOString(), event, seat: seat || null,
      actor, reason,
      ...attributionColumns(attribution), ...extra,
    });
    return { id, seq, event, work: work || null, unit: unit || null };
  }

  // 闸行也是 stage_log 事件行 ⇒ 走 D17 署名硬门（lib/attribution.js）。
  // 触发方：面板 gates/approve（人在闸上点批准/打回）⇒ 人发起，不豁免。
  // `actor` 语义不变（哪个执行体写的，缺省 'human'）；两列是新增的署名双键。
  // 调用方必须把请求体里的 on_behalf_of / session_key 原样传进 attribution；
  // 这里再校验一次是纵深防御：路由已把不合格的先收进 refused[]，所以正常路径不会抛。
  async function appendGateRow(storeRef, { gate, work, line = null, unit = null, actor, reason, decision, batchId = null, humanRequired = true, attribution }) {
    const at = resolveAttribution(attribution, { site: 'appendGateRow' });
    if (!at.ok) throw new Error(at.error);
    const snap = await loadAll(storeRef);
    const seq = nextSeq(snap.stage_log);
    const id = `${work || 'global'}-gate-${gate}-${seq}`;
    await put(storeRef, STAGE_LOG_TABLE, id, {
      work: work || null, line, unit: unit || null,
      stage: GATES[gate]?.stage || null, seq, at: new Date().toISOString(),
      event: 'gate', gate, decision, actor: actor || 'human', reason: reason || '',
      batchId, humanRequired,
      ...attributionColumns(at),
    });
    return { id, seq, gate, decision };
  }

  // ── 工具实现 ───────────────────────────────────────────────────────────────

  async function companyStatus(args = {}) {
    if (!store) return { ok: false, error: `storage unavailable: ${storeError}` };
    const snap = await loadAll(store);
    const worksFilter = args.work ? snap.works.filter((w) => w.id === args.work) : snap.works;
    const works = [];
    for (const work of worksFilter) {
      const stage = await currentStage(snap, work.id);
      let dir = null;
      try { dir = resolveWorkDir(cfg.worksRoot, work.id); } catch { /* 未登记的作品允许缺目录 */ }
      const { line, lineKnown } = lineOf(snap, work.id);
      const order = stagesOf(line);
      const stageIndex = order.indexOf(stage);
      const upcoming = stageIndex >= 0 ? order.slice(stageIndex) : [stage];
      const missingInputs = [];
      const pendingGates = [];
      const pendingGateQueue = [];
      const gRows = snap.stage_log.filter((l) => l.event === 'gate' && (!l.work || l.work === work.id));
      for (const s of upcoming) {
        const chk = dir ? checkInputs(dir, s, snap.handoffs, line, gRows, snap.stage_log) : { missing: ['<work dir not found>'], missingStages: [], humanRequired: STAGE_REQUIREMENTS[s].humanRequired };
        if (chk.missing.length) missingInputs.push({ stage: s, files: chk.missing });
        // 闸口径与 guardDispatch 对齐（2026-12-16 修）：待批队列由「未批准的拦单闸」（missingGates）
        // 驱动，不再被阶段级 humanRequired 把关。brief/bible 阶段 humanRequired=false，但 G0-brief/G1-bible
        // 照样拦派单（guardDispatch 按 gatesForStage 查、不看阶段 humanRequired）；旧口径把这两道闸
        // 挡在面板外，批准人根本没机会批。missingGates 与 guardDispatch/unpassedGates 同一 approved-set
        // 口径，批后重拉即掉队。work dir 缺失时 checkInputs 给不出 missingGates，退回旧口径。
        const unapproved = Array.isArray(chk.missingGates)
          ? chk.missingGates
          : (chk.humanRequired && (chk.gateBlocked ?? true) ? gatesForStage(s) : []);
        if (unapproved.length) {
          pendingGates.push(s);
          // 前置对照（2026-12-16 用户要求）：列出本闸所在阶段及之前各阶段的完成状态，
          // 让批准人一眼确认「前面的工作都完成了」再点批准。完成与否按当前机位判定
          // （线性流水线：机位之前的阶段即已完成）；本闸所在阶段标 current。
          const gateIdx = order.indexOf(s);
          const curIdx = order.indexOf(stage);
          const preconditions = gateIdx >= 0
            ? order.slice(0, gateIdx + 1).map((S) => ({ stage: S, done: order.indexOf(S) < curIdx, current: S === s }))
            : [];
          for (const gid of unapproved) {
            const g = GATES[gid];
            if (g && g.humanRequired !== false) pendingGateQueue.push({ stage: s, gate: gid, name: g.name, approver: g.approver || null, batchable: g.batchable === true, reason: g.reason || null, blocks: g.blocks || null, preconditions });
          }
        }
      }
      works.push({
        work: work.id, stage, dir, line, lineKnown,
        seatsInStage: seatsOfStage(stage).map((s) => s.slug),
        missingInputs, pendingHumanGates: pendingGates, pendingGateQueue,
        handoffs: snap.handoffs.filter((h) => h.work === work.id).length,
      });
    }
    const handoffCounts = { open: 0, interrupted: 0, completed: 0 };
    for (const h of snap.handoffs) {
      if (h.completedAt) handoffCounts.completed += 1;
      else if (h.status === 'interrupted') handoffCounts.interrupted += 1;
      else handoffCounts.open += 1;
    }
    return {
      ok: true,
      storage: { unit: 'content_company', tables: [...TABLES] },
      counts: {
        works: snap.works.length, seats: snap.seats.length,
        handoffs: snap.handoffs.length, stageLog: snap.stage_log.length,
        knowledge: snap.knowledge_index.filter((k) => !k.removed).length,
      },
      handoffCounts,
      seats: snap.seats.map((s) => {
        // 计时字段全部有据可依：认领时间取该席位最新一条未完成 handoff 的 assignedAt，
        // 最后交接取已完成 handoff 的 completedAt，卡在闸取最近一次闸/派单行的时间。
        // 没有任何依据的字段（如 sessionRef）留 null，绝不编造。
        const mine = snap.handoffs.filter((h) => h.to === s.slug);
        const open = mine.filter((h) => !h.completedAt).sort((a, b) => String(a.assignedAt || '').localeCompare(String(b.assignedAt || '')));
        const done = mine.filter((h) => h.completedAt).sort((a, b) => String(a.completedAt || '').localeCompare(String(b.completedAt || '')));
        const logs = snap.stage_log.filter((l) => l.seat === s.slug).sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
        const stuckLog = s.stuckAtGate ? logs.filter((l) => l.gate === s.stuckAtGate || l.event === 'dispatched').pop() : null;
        return {
          slug: s.slug, name: s.name, kind: s.kind, stage: s.stage,
          status: s.status || 'idle', currentWork: s.currentWork || null, stuckAtGate: s.stuckAtGate || null,
          onDemand: isOnDemandSeat(s),
          claimedAt: open.length ? open[open.length - 1].assignedAt || null : null,
          lastHandoffAt: done.length ? done[done.length - 1].completedAt || null : null,
          lastActivityAt: logs.length ? logs[logs.length - 1].at || null : null,
          stuckSince: stuckLog ? stuckLog.at || null : null,
          sessionRef: null,
          // 前端要显示当前派单口径（认单制默认开）。
          // 除「授权可见性」两字段外不加新字段：写权边界（§10.5）必须在读数里可见，
          // 否则它只存在于 seats/*.json，面板与 /status 都看不到某个岗到底能写哪里。
          // writeAuthority 取席位声明原值（未声明 ⇒ null，不编造 'all'）；
          // authorizedPaths 走 contractPaths()，与 lib 侧打回判定同一个口径（零写权岗 ⇒ []）。
          writeAuthority: s.write_authority ?? null,
          authorizedPaths: contractPaths(s),
          dispatchMode: currentDispatchMode(),
        };
      }),
      works,
      externalStateMirror: readDotState(cfg),
      config: { worksRoot: cfg.worksRoot, knowledgeRoot: cfg.knowledgeRoot, seatsRoot, mirrorHandoff: cfg.mirrorHandoff },
      seatLoadErrors: loadSeats(seatsRoot).errors,
    };
  }

  async function companyNext(args = {}) {
    if (!store) return { ok: false, error: `storage unavailable: ${storeError}` };
    const workId = String(args.work || '');
    const snap = await loadAll(store);
    let dir = null;
    try { dir = resolveWorkDir(cfg.worksRoot, workId); } catch (error) { return { ok: false, error: error.message }; }
    const stage = await currentStage(snap, workId);
    const { line, lineKnown } = lineOf(snap, workId);
    const order = stagesOf(line);
    const stageIndex = order.indexOf(stage);
    const nextStage = stageIndex >= 0 && stageIndex < order.length - 1 ? order[stageIndex + 1] : stage;
    // 下一席该派谁之外，还要如实报「缺什么前置、哪些闸没过」：
    // gRows 传进去 missingGates 才有值（旧版不传 ⇒ 闸信息一直是空的）。
    // gateOverrides（AC-5）：作品级流程设定里的闸覆盖表；没配 ⇒ null ⇒ r1 默认闸表零回退。
    const gOver = await gateOverridesOf(snap, workId);
    const chk = checkInputs(dir, nextStage, snap.handoffs, line, snap.stage_log.filter((l) => l.event === 'gate'), snap.stage_log, gOver);
    const seats = seatsOfStage(nextStage).map((s) => ({
      slug: s.slug, name: s.name, kind: s.kind, gate: s.gate,
      humanRequired: s.human_required, outputContract: s.output_contract,
      whitelistProblems: validateSeat(s),
    }));
    return {
      ok: true, work: workId, workDir: dir, currentStage: stage, nextStage, line, lineKnown,
      stageOrder: order,
      seats, missingInputs: chk.missing, missingStages: chk.missingStages,
      // 闸状态一并报出来：以前 next 只报文件与阶段，闸没过只能靠派单被打回才发现。
      gates: chk.gates, missingGates: chk.missingGates, gateBlocked: chk.gateBlocked,
      contentCheckLevel: chk.contentCheckLevel,
      humanRequired: chk.humanRequired, note: chk.note,
    };
  }

  async function companyDispatch(args = {}) {
    if (!store) return { ok: false, error: `storage unavailable: ${storeError}` };
    // 署名双键硬门（裁定 D17）：company_assign 会写 5 条 stage_log 行（blocked / rejected×2 /
    // claim-declined / dispatched），其中 4 条是**拒单侧的审计行**。所以校验必须在最前面、
    // 任何 put 之前：缺任一键整次调用拒写，一条半行都不留。
    // 触发方是工具面（模型替人发起派单），不是插件自发 ⇒ 不豁免。
    const at = resolveAttribution(args, { site: 'tool:company_assign' });
    if (!at.ok) return at;
    const attrCols = attributionColumns(at);
    const workId = String(args.work || '');
    const stage = String(args.stage || '');
    const seatSlug = String(args.seat || '');
    const brief = String(args.brief || '');
    if (!STAGES.includes(stage)) return { ok: false, error: `stage must be one of: ${STAGES.join(', ')}` };

    const seat = seatCache.find((s) => s.slug === seatSlug);
    if (!seat) return { ok: false, error: `unknown seat: ${seatSlug} (see seats/*.json)` };
    const problems = validateSeat(seat);
    if (problems.length) return { ok: false, error: `seat whitelist rejected (fail closed): ${problems.join('; ')}` };
    for (const marker of GATED_MARKERS) {
      if (brief.includes(marker)) {
        return { ok: false, error: `dispatch refused: brief contains gated intent "${marker}" — 生成/发布闸由执行会话自己走人工确认` };
      }
    }

    let dir = null;
    try { dir = resolveWorkDir(cfg.worksRoot, workId); } catch (error) { return { ok: false, error: error.message }; }
    const snap = await loadAll(store);
    // 闸覆盖表（AC-5）：flow/save 写进 work_settings.flow.gateOverrides，这里取出喂给
    // checkInputs / guardDispatch / claimEligibility 三处——派工与读数同一口径。
    const gOver = await gateOverridesOf(snap, workId);
    // 制作线（C2/C4）：显式 args.line 优先并写回 works 行；否则读已登记的 line。
    let { line, lineKnown } = lineOf(snap, workId);
    if (args.line !== undefined && args.line !== null && args.line !== '') {
      const want = String(args.line);
      if (!LINE_STAGES[want]) {
        return { ok: false, error: `line must be one of: ${Object.keys(LINE_STAGES).join(', ')}` };
      }
      line = want;
      lineKnown = true;
    }
    if (!LINE_STAGES[line].includes(stage)) {
      return {
        ok: false,
        error: `stage "${stage}" 不在作品 ${workId} 的制作线 ${line} 的阶段序里（该线：${LINE_STAGES[line].join(' → ')}）。派单时带 ${Object.keys(LINE_STAGES).map((l) => `line:"${l}"`).join(' 或 ')} 给作品定线。`,
      };
    }
    // logRows = snap.stage_log：阶段「做没做过」除 handoff.completedAt 外再认派单/认单流水
    // （completedAt 全仓无写路径，不传这路 ⇒ 第一站之后每一站都被 missingStages 永拦）。
    const chk = checkInputs(dir, stage, snap.handoffs, line, await gateRows(store, workId), snap.stage_log, gOver);
    if (chk.missing.length || chk.missingStages.length) {
      await put(store, STAGE_LOG_TABLE, `${workId}-blocked-${Date.now()}`, {
        work: workId, line, unit: args.unit || null,
        stage, seq: nextSeq(snap.stage_log), at: new Date().toISOString(),
        event: 'blocked', seat: seatSlug, missingInputs: chk.missing, missingStages: chk.missingStages,
        actor: 'company', reason: `前置缺失：${[...chk.missing, ...chk.missingStages].join(', ')}`,
        ...attrCols,
      });
      return {
        ok: false, error: 'missing prerequisites', missingInputs: chk.missing,
        missingStages: chk.missingStages, humanRequired: chk.humanRequired,
      };
    }
    // 闸未过与越权同级（口径统一：输入检查与写权守卫两处不能一个拦一个放）：
    // 落 event:'rejected'、不写 handoff，回执带 missingGates。
    if (chk.missingGates.length) {
      await put(store, STAGE_LOG_TABLE, `${workId}-rejected-${Date.now()}`, {
        work: workId, line, unit: args.unit || null,
        stage, seq: nextSeq(snap.stage_log), at: new Date().toISOString(),
        event: 'rejected', seat: seatSlug, gate: chk.missingGates[0],
        actor: 'company', reason: `阶段 ${stage} 的闸未过：${chk.missingGates.join(', ')}`,
        blocked: chk.missingGates.map((g) => `阶段 ${stage} 的闸未过：${g}`),
        missingGates: chk.missingGates,
        ...attrCols,
      });
      return {
        // 文案要与写权守卫区分开：这里是**人工闸未批**（去 gates/approve 批），
        // 不是产出越权（去改 outputs 契约）。两处混用同一字符串会让调用方修错方向。
        ok: false, error: 'dispatch blocked by unapproved human gate',
        blocked: chk.missingGates.map((g) => `阶段 ${stage} 的闸未过：${g}`),
        gates: chk.gates || [], missingGates: chk.missingGates,
        humanRequired: chk.humanRequired,
      };
    }

    // 写权边界两件套之一（§十一 P0）：派单前按席位 output_contract.paths 校验期望产出，
    // 落在授权目录之外 / 席位没有契约 / 该阶段的闸未过 ⇒ 打回，不写 handoff。
    const gRows = await gateRows(store, workId);
    const guard = guardDispatch({
      seat, stage, outputs: Array.isArray(args.outputs) ? args.outputs : [],
      gateRows: gRows, work: workId, gateOverrides: gOver,
    });
    if (!guard.ok) {
      await put(store, STAGE_LOG_TABLE, `${workId}-rejected-${Date.now()}`, {
        work: workId, line, unit: args.unit || null,
        stage, seq: nextSeq(snap.stage_log), at: new Date().toISOString(),
        event: 'rejected', seat: seatSlug, gate: seat.gate,
        actor: 'company', reason: guard.blocked.join('；'),
        blocked: guard.blocked, violations: guard.contract?.violations || [],
        zeroWrite: guard.zeroWrite === true,
        ...attrCols,
      });
      return {
        ok: false, error: 'dispatch rejected by write-permission guard',
        blocked: guard.blocked, gates: guard.gates,
        violations: guard.contract?.violations || [], unverified: guard.contract?.unverified || [],
        zeroWrite: guard.zeroWrite === true,
      };
    }

    // 认单制（§十一 P0「认单制默认开」）：claim 模式下 company_assign 仍是总监指派语义，
    // 但先过 claimEligibility —— 席位接不了这单就不落 handoff，避免两席同时干同一单。
    if (currentDispatchMode() === 'claim') {
      const elig = claimEligibility({
        seat, stage, work: workId, unit: args.unit || null,
        openHandoffs: snap.handoffs, gateRows: gRows, seats: seatCache,
        prereq: chk, handoffs: snap.handoffs, gateOverrides: gOver,
      });
      if (!elig.eligible) {
        await put(store, STAGE_LOG_TABLE, `${workId}-claim-declined-${Date.now()}`, {
          work: workId, line, unit: args.unit || null,
          stage, seq: nextSeq(snap.stage_log), at: new Date().toISOString(),
          event: 'claim-declined', seat: seatSlug, gate: seat.gate,
          actor: 'company', reason: elig.reason, blocked: elig.blockers,
          dispatchMode: 'claim',
          ...attrCols,
        });
        return {
          ok: false, error: 'dispatch rejected by claim guard',
          blocked: elig.blockers, dispatchMode: 'claim',
        };
      }
    }

    const seq = nextSeq(snap.stage_log);
    const handoffId = `${workId}-${stage}-${seq}`;
    const inputs = Array.isArray(args.inputs) ? args.inputs : [];
    const outputs = Array.isArray(args.outputs) ? args.outputs : [];
    const handoff = {
      ...makeHandoff({
        from: 'company', to: seatSlug, work: workId, stage, inputs, outputs,
        gate: seat.gate, humanRequired: seat.human_required,
        notes: brief,
      }),
      id: handoffId, seq, status: 'assigned',
      line, unit: args.unit || null,
      // C10：断点续跑要能读回「停在哪个状态、能不能续」——公司侧只存状态，不存内容。
      state: 'assigned', resumable: true,
      assignee: args.assignee ? String(args.assignee) : null,
      handoffFile: cfg.mirrorHandoff ? handoffPath(cfg.worksRoot, workId, stage) : null,
    };
    await put(store, HANDOFFS_TABLE, handoffId, handoff);
    await put(store, STAGE_LOG_TABLE, `${workId}-${stage}-${seq}`, {
      work: workId, line, unit: args.unit || null,
      stage, seq, at: new Date().toISOString(),
      event: 'dispatched', seat: seatSlug, gate: seat.gate,
      state: 'assigned', resumable: true,
      assignee: handoff.assignee, humanRequired: seat.human_required,
      ...attrCols,
    });
    await put(store, SEATS_TABLE, seat.slug, {
      ...seat, status: 'busy', currentWork: workId,
      stuckAtGate: seat.human_required ? seat.gate : null,
      updatedAt: new Date().toISOString(),
    });
    const prior = snap.works.find((w) => w.id === workId) || { id: workId };
    await put(store, WORKS_TABLE, workId, {
      ...prior, stage, line, updatedAt: new Date().toISOString(),
    });

    return {
      ok: true, dispatched: handoff, line, lineKnown,
      // C 的可见性：内容级前置只做到关键词粗筛，别让「文件在」被读成「内容审过了」。
      contentCheckLevel: chk.contentCheckLevel,
      executorNote: '公司只写状态；正文/生成由常驻执行会话按其自身人工闸执行。',
    };
  }

  async function companyKnowledge(args = {}) {
    let entries = [];
    let errors = [];
    if (store) {
      entries = await refreshKnowledgeIndex();
      const snap = await loadAll(store);
      entries = entries.length ? entries : snap.knowledge_index.filter((k) => !k.removed);
    } else {
      const scanned = scanKnowledge(cfg.knowledgeRoot);
      entries = scanned.entries;
      errors = scanned.errors;
    }
    const hits = filterKnowledge(entries, args);
    // 宿主对工具返回值做 lossless-JSON 校验：显式 undefined 会被判
    // "value is not lossless JSON"（实测报错原文），所以缺省字段一律不写键。
    const result = { ok: true, scanned: entries.length, hits, knowledgeRoot: cfg.knowledgeRoot };
    if (errors.length) result.errors = errors;
    if (!entries.length) result.hint = 'knowledge/ 目前无带 frontmatter 的 .md —— 先补方法论条目（kind/applies_to/tags）';
    return result;
  }

  // ── 视频段台账（T1 裁定）：段数/秒数由生成岗会话**自觉上报**，画布侧零改代码 ──
  // 为什么要有这个口：按秒计价的成本只能来自「谁生成谁知道」的事实。
  // 画布的 canvas-data 是私有存储（sqlite + 阶段机 json），既没有稳定的「已完成段数」读数，
  // 也不该被插件去读——所以这里只接受上报，数不到就留 unknown（见 countVideoSegments 的 note）。
  async function companyRecordVideo(args = {}) {
    if (!store) return { ok: false, error: `storage unavailable: ${storeError}` };
    // 署名双键硬门（裁定 D17）：按秒计价的台账必须能回指「谁委托这次上报 + 哪个会话上报的」，
    // 否则金额归因不到人。触发方是生成岗自己调工具 ⇒ 人发起，不豁免。
    // 注意：本函数里 `at` 已是时间戳局部名 ⇒ 署名变量用 attr，别撞名。
    const attr = resolveAttribution(args, { site: 'tool:company_record_video' });
    if (!attr.ok) return attr;
    const workId = String(args.work || '');
    if (!workId) return { ok: false, error: 'work 必填（works 目录名）' };
    // 保留名/非法目录名同样打回（与派单同一个口径，见 resolveWorkDir 的保留名清单）。
    let dir = null;
    try { dir = resolveWorkDir(cfg.worksRoot, workId); } catch (error) { return { ok: false, error: error.message }; }

    const unit = String(args.unit || '');
    if (!unit) return { ok: false, error: 'unit 必填（集号/章号）：视频按 (work,unit,segment) 三段记账，缺 unit 会把不同集混成一堆' };

    // segment 必填：它是去重键的段标识。缺失时计数只能退回 seq，同一段跨阶段会被数成两段。
    let segment = null;
    if (Number.isInteger(args.segment) || typeof args.segment === 'string') {
      const raw = typeof args.segment === 'string' ? args.segment.trim() : args.segment;
      if (raw !== '' && raw !== null) segment = raw;
    }
    if (segment === null) {
      return { ok: false, error: 'segment 必填（整数段号或稳定段 id 字符串）：同一 (work,unit) 内不同段要给不同值' };
    }

    // seconds 必须如实给：插件绝不替你编秒数（默认 10 秒就是编数，会把金额算成假数）。
    const rawSeconds = args.seconds;
    const numeric = typeof rawSeconds === 'string' && /^\d+$/.test(rawSeconds.trim()) ? Number(rawSeconds.trim()) : rawSeconds;
    if (!Number.isInteger(numeric) || numeric <= 0) {
      return {
        ok: false,
        error: `seconds 必须是正整数（这一段实际秒数）：收到 ${rawSeconds === undefined ? '缺失' : JSON.stringify(rawSeconds)}。不默认 10 秒——没有真实秒数就让它保持 unknown，别把编的数记进台账`,
      };
    }
    const retryRaw = args.retryCount;
    if (retryRaw !== undefined && (!Number.isInteger(retryRaw) || retryRaw < 0)) {
      return { ok: false, error: `retryCount 要是不小于 0 的整数：收到 ${JSON.stringify(retryRaw)}` };
    }

    const snap = await loadAll(store);
    const { line } = lineOf(snap, workId);
    const seq = nextSeq(snap.stage_log);
    const at = new Date().toISOString();
    const note = args.note === undefined || args.note === null ? null : String(args.note);
    const row = {
      work: workId, line, unit, stage: 'generating', seq, at,
      // event 是新的独立事件：它不是阶段推进，别写成 dispatched/advanced，
      // 否则 checkInputs 的阶段序推进会以为 generating 被「走过一次」就等于生产完成。
      event: 'video-segment', actor: 'company:record',
      seat: args.seat ? String(args.seat) : null,
      segment, seconds: numeric, retryCount: retryRaw ?? 0, note,
      // detail 同步一份：countVideoSegments 与旧流水行都读 detail.seconds/segment，
      // 两处读法都要能命中，否则同一份账在两个读数里不一致。
      detail: { segment, seconds: numeric, retryCount: retryRaw ?? 0, note },
      // 署名双键（D17）：金额与秒数要能回指委托人，缺键在上面就拒了，不会走到这里。
      ...attributionColumns(attr),
    };
    await put(store, STAGE_LOG_TABLE, `${workId}-video-${unit}-${segment}-${seq}`, row);

    const workKnown = snap.works.some((w) => (w.id || w.work) === workId);
    // readVideoUnitPrice 返回的是 {unitPricePerSecond, source, note}，不是数字。
    // 直接把整个对象塞进 countVideoSegments，Number.isFinite 永远 false ⇒ 金额恒为 null（实测踩过）。
    const price = readVideoUnitPrice({ configPath: cfg.canvasConfigPath });
    const counted = countVideoSegments({
      stageRows: [...snap.stage_log, row],
      unitPricePerSecond: price.unitPricePerSecond,
    });
    return {
      ok: true, recorded: row,
      // 回执直接带回「这条账现在被数成几段」，上报方不必再自己去 /costs 对一遍。
      ledger: { segments: counted.segments, seconds: counted.seconds, cents: counted.cents, unitPricePerSecond: counted.unitPricePerSecond },
      priceSource: price.source,
      priceNote: price.note,
      workKnown,
      note: workKnown ? null
        : `works 表里没有 ${workId} 这一行（台账已写，但作品尚未派单登记）：先 company_assign 建线，金额读数才会按该线归集`,
      dir,
    };
  }

  // ── 数据回流台账（T2 裁定）：度量值由跟踪岗**自觉上报**，文件侧不开新目录 ──
  // 为什么要这个口：B15 的完播/3秒留存、B16 的「哪一秒掉点」此前只活在 analytics/*.md 正文里，
  // `/tree` 的节点只有 stages[]，回流数据没有落点 ⇒ 回灌链（B16→B6）不可见（P1-VIDEO-SCOPE.md:33-34）。
  // 取数源不在我们手里（Q4，:128）：公司侧只定义结构，值由会话如实上报，数不到就不上报。
  async function companyRecordMetric(args = {}) {
    if (!store) return { ok: false, error: `storage unavailable: ${storeError}` };
    // 署名双键硬门（裁定 D17）：回流数据要能回指「谁委托这次上报 + 哪个会话上报的」，
    // 否则同一 (work,unit) 上多个来源的数分不清是谁灌的、无法复核。工具面自报 ⇒ 不豁免。
    // （`at` 在本函数里是时间戳 ⇒ 署名变量用 attr。）
    const attr = resolveAttribution(args, { site: 'tool:company_record_metric' });
    if (!attr.ok) return attr;
    const workId = String(args.work || '');
    if (!workId) return { ok: false, error: 'work 必填（works 目录名）' };
    let dir = null;
    try { dir = resolveWorkDir(cfg.worksRoot, workId); } catch (error) { return { ok: false, error: error.message }; }

    // unit 必填：回流数据必须绑到 (work,unit)，否则「第 3 集第 7 秒掉点」无法回灌那集的镜头表。
    const unit = String(args.unit || '');
    if (!unit) return { ok: false, error: 'unit 必填（集号/章号）：回流度量按 (work,unit) 归集，缺 unit 会把不同集的数据混成一堆' };

    // metric 走受控词表：未知名打回并列可用名（不收自由字符串，否则同一指标散成几个键）。
    const norm = normalizeMetric(args.metric);
    if (!norm.ok) return { ok: false, error: norm.error };
    const metric = norm.metric;

    const valueError = checkMetricValue(metric, args.value);
    if (valueError) return { ok: false, error: valueError };
    const numeric = typeof args.value === 'string' ? Number(args.value.trim()) : args.value;

    // source 必填：无来源的数无法复核，读数侧也不替它编（与成本读数「不按 0 计入」同源）。
    const source = typeof args.source === 'string' ? args.source.trim() : '';
    if (!source) {
      return { ok: false, error: 'source 必填（数据从哪来：平台名/人工统计/发布侧回灌）——没有可读来源的数值不进台账' };
    }

    const snap = await loadAll(store);
    const { line } = lineOf(snap, workId);
    const seq = nextSeq(snap.stage_log);
    const at = new Date().toISOString();
    const note = args.note === undefined || args.note === null ? null : String(args.note);
    const row = {
      work: workId, line, unit,
      // stage 恒 null：metric 行不是阶段推进。写成任何真实阶段名会让 tree 把该段
      // 的 stages[] 里凭空多出一态，前置判定就以为那段生产过了。
      stage: null, seq, at,
      event: 'metric', actor: 'company:record',
      seat: args.seat ? String(args.seat) : null,
      metric: metric.id, metricLabel: metric.label, unitKind: metric.unit,
      value: numeric, source, note,
      // detail 同步一份：读数（tree 聚合）与旧流水行读法都要能命中，
      // 同一份账在两个读数里必须一致（与 video-segment 同一口径）。
      detail: { metric: metric.id, metricLabel: metric.label, unitKind: metric.unit, value: numeric, source, note },
      // 署名双键（D17）：缺键在函数开头就拒了，能到这里必然两键齐全。
      ...attributionColumns(attr),
    };
    // 键含 seq ⇒ 同一 (work,unit,metric) 多次上报各留一行（数据会随时间修正，覆盖会丢历史）；
    // 读数侧按 seq 取最新（见 tree 路由的 metricsFor）。
    await put(store, STAGE_LOG_TABLE, `${workId}-metric-${unit}-${metric.id}-${seq}`, row);

    const workKnown = snap.works.some((w) => (w.id || w.work) === workId);
    return {
      ok: true, recorded: row,
      // 回执直接带回「这个 unit 现在的度量集」，上报方不必再去 /tree 对一遍。
      metrics: metricsForUnit([...snap.stage_log, row], workId, unit),
      metricAliases: norm.input === metric.id ? null : `已归一到 ${metric.id}（${metric.label}）`,
      workKnown,
      note: workKnown ? null
        : `works 表里没有 ${workId} 这一行（台账已写，但作品尚未派单登记）：先 company_assign 建线，/tree 才会按该线归集`,
      dir,
    };
  }

  /**
   * 某 (work,unit) 的度量集：同一 metric 取 **seq 最大**的那条（数据会被修正，最新为准），
   * 但要能看到有几条历史（`reports`）与来源，否则「完播率 62%」无法判断是第几次统计。
   */
  function metricsForUnit(stageRows, workId, unit) {
    const latest = new Map();
    const counts = new Map();
    for (const log of stageRows) {
      if (log?.event !== 'metric' || log.work !== workId) continue;
      if ((log.unit || null) !== (unit || null)) continue;
      const id = log.metric || log.detail?.metric;
      if (!id) continue;
      counts.set(id, (counts.get(id) || 0) + 1);
      const prev = latest.get(id);
      if (!prev || (log.seq || 0) >= (prev.seq || 0)) latest.set(id, log);
    }
    const out = {};
    for (const [id, log] of latest) {
      out[id] = {
        value: log.value ?? log.detail?.value ?? null,
        unit: log.unitKind || log.detail?.unitKind || null,
        source: log.source || log.detail?.source || null,
        at: log.at || null,
        reports: counts.get(id) || 1,
      };
    }
    return out;
  }

  // ── 注册（工具面 = TOOL_NAMES；注册失败不静默）────────────────────────────

  const impls = {
    company_status: companyStatus, company_next: companyNext,
    company_assign: companyDispatch, company_knowledge: companyKnowledge,
    company_record_video: companyRecordVideo,
    company_record_metric: companyRecordMetric,
  };
  // 口径改为按声明核对（原来硬写 !== 4，加工具就得改两处，漏改就静默少注册一个 handler）。
  if (TOOL_NAMES.some((n) => !impls[n]) || Object.keys(impls).some((n) => !TOOL_NAMES.includes(n))) {
    ctx.logger?.error?.(`content-company: tool surface must match TOOL_NAMES (${TOOL_NAMES.join(', ')})`);
  }

  for (const def of TOOL_DEFINITIONS) {
    try {
      const off = ctx.tools.register({
        ...def,
        execute(args, exec) {
          const handler = impls[def.name];
          if (!handler) return Promise.resolve({ ok: false, error: `handler missing: ${def.name}` });
          return initialized.then(() => handler(args || {}, exec));
        },
      });
      ctx.effect(() => off);
    } catch (error) {
      ctx.logger?.warn?.(`content-company: tool register failed (${def.name}): ${error.message}`);
    }
  }

  // ── 看板数据接口（形态借 dsh-company 的 connection.fetch）─────────────────

  // methods 默认 ['POST']（全部既有路由）；需要 GET 的路由显式传（如 /seats 注册表面向浏览器直读）。
  const route = (routePath, handler, methods = ['POST']) => {
    ctx.effect(() => ctx.connection.fetch.register({
      path: routePath,
      methods,
      requestBody: 'buffered',
      async fetch(request) {
        let body = {};
        try { body = await request.json(); } catch { body = {}; }
        try {
          await initialized;
          const value = await handler(body || {});
          return new Response(JSON.stringify({ ok: true, value }), {
            status: 200, headers: { 'content-type': 'application/json' },
          });
        } catch (error) {
          return new Response(JSON.stringify({ ok: false, error: { message: error.message } }), {
            status: 400, headers: { 'content-type': 'application/json' },
          });
        }
      },
    }));
  };
  // 客户端自诊断通道：看板空白时，client 侧的异常由 client 自己 POST 回来，
  // 落到包目录 client-diag.log（这样无需 DevTools 也能定位挂载失败）。
  route('/api/content-company/diag', (body) => {
    const line = JSON.stringify({
      at: new Date().toISOString(),
      kind: String(body.kind || '?').slice(0, 60),
      detail: String(body.detail || '').slice(0, 4000),
    });
    ctx.logger?.info?.(`content-company: client diag ${line}`);
    try {
      import('node:fs').then((fs) => fs.appendFileSync(path.join(PKG_DIR, 'client-diag.log'), `${line}\n`));
    } catch { /* 诊断通道本身不能制造新故障 */ }
    return { logged: true };
  });
  route('/api/content-company/state', () => companyStatus({}));
  route('/api/content-company/next', (body) => companyNext({ work: body.work }));
  route('/api/content-company/knowledge', (body) => companyKnowledge(body || {}));

  // ── 闸 / 席位 / 日志 / 成本（§十二 人工闸表 + §十一 P0 写权边界的公司侧接缝）──
  // 刻意只走 connection.fetch 路由，不加第 5 个 company_* 工具：工具面仍是 4 个。

  /** 闸清单 + 该作品已发生的闸记录（谁批的、为什么、何时）。 */
  route('/api/content-company/gates', (body) => {
    const work = body.work ? String(body.work) : null;
    return {
      gates: GATE_IDS.map((id) => ({
        id, stage: GATES[id].stage, humanRequired: GATES[id].humanRequired !== false,
        batchable: GATES[id].batchable === true, note: GATES[id].note || '',
        approver: GATES[id].approver || null, blocks: GATES[id].blocks || null,
      })),
      lines: Object.fromEntries(Object.entries(LINE_STAGES).map(([k, v]) => [k, v])),
      records: gateRows(store, work),
      reservedWorkNames: [...RESERVED_WORK_NAMES],
      onDemandSeats: onDemandForStage(seatCache, body.stage ? String(body.stage) : '').map((s) => s.slug),
      // T8（docs/P1-VIDEO-SCOPE.md:101-105）：把「席位声明的期望产出」和「磁盘上实际有的」
      // 并排列出来。只摊事实——该不该收仍归人工闸，这里绝不下判断。
      // 范围：body.stage 优先 → body.seats 白名单 → 否则「声明了契约」的全部席位（上限 13，超了如实标）。
      ...(() => {
        const want = Array.isArray(body.seats) ? body.seats.map(String) : [];
        const scope = body.stage
          ? seatCache.filter((s) => seatStageOf(s) === String(body.stage))
          : want.length
            ? seatCache.filter((s) => want.includes(s.slug))
            : seatCache.filter((s) => contractPaths(s).length > 0);
        let dir = null;
        try { dir = resolveWorkDir(cfg.worksRoot, work || ''); } catch { dir = null; }
        const CAP = 13;
        // B7：同一套读盘口径（注入 seatArtifactRow，公司侧不写第二份对照）。
        // 只摊「声明的产物在不在盘上」，该不该收仍归人工闸——这里不下判断。
        let b7 = null;
        try {
          b7 = artifactEvidence({ seats: scope.slice(0, CAP), workDir: dir, artifactRow: (s, d) => seatArtifactRow(s, d) });
        } catch (error) {
          b7 = { status: 'unknown', note: `B7 读盘失败：${error.message}` };
        }
        return {
          gateEvidence: b7,
          artifacts: scope.slice(0, CAP).map((s) => seatArtifactRow(s, dir)),
          artifactsScope: {
            by: body.stage ? 'stage' : want.length ? 'seats' : 'declared-contracts',
            seats: scope.length,
            truncated: scope.length > CAP ? scope.length - CAP : 0,
          },
          artifactsNote: work
            ? null
            : '未指定 work ⇒ 所有行 skipped:true（落盘比对需要作品目录，空着不等于都交了）',
        };
      })(),
    };
  });

  /** 批准/打回一个闸：单条 {gate,work,actor,reason} 或批量 items[]（batchable 的闸可整批过）。 */
  route('/api/content-company/gates/approve', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const items = Array.isArray(body.items) ? body.items : [body];
    const done = [];
    const refused = [];
    for (const item of items) {
      const gate = String(item.gate || '');
      if (!GATES[gate]) { refused.push({ gate, reason: 'unknown gate id' }); continue; }
      const decision = item.decision === 'rejected' ? 'rejected' : 'approved';
      // 整批批准时 actor/reason 只在顶层写一次（面板就是这么发的）：逐条回退到顶层，
      // 否则每条都会因「缺 actor」被拒，整批看起来失败——那是载荷形状问题，不是闸的问题。
      const actor = String(item.actor ?? body.actor ?? '');
      const reason = String(item.reason ?? body.reason ?? '');
      // 人工闸：署名（actor）恒必填——没有「谁批的」就不可审计 ⇒ 拒绝写入。
      // 理由口径（2026-12-16 用户裁定）：批准可选——能走到批准闸＝前面的工作已干完且没出差错，
      // 批准不必再强制填理由；驳回必填——打回必须说清为什么，否则执行侧无从改起。
      if (GATES[gate].humanRequired !== false && !actor) {
        refused.push({ gate, reason: 'human gate needs actor（人工闸要有署名）' });
        continue;
      }
      if (decision === 'rejected' && !reason) {
        refused.push({ gate, reason: 'rejection needs a reason（驳回必须填理由）' });
        continue;
      }
      if (items.length > 1 && GATES[gate].batchable !== true && decision === 'approved') {
        refused.push({ gate, reason: 'gate is not batchable（不可整批批准）' });
        continue;
      }
      // 署名双键（裁定 D17）：闸行没有"谁委托 + 哪个会话"就不可归因 ⇒ 整条拒写，一行都不留。
      // 与 actor/reason 同形：批量时顶层写一次，逐条回退到顶层（面板只在顶层带一次）。
      const at = resolveAttribution({
        on_behalf_of: item.on_behalf_of ?? body.on_behalf_of,
        session_key: item.session_key ?? body.session_key,
      }, { site: 'route:/api/content-company/gates/approve' });
      if (!at.ok) { refused.push({ gate, reason: at.error }); continue; }
      done.push(await appendGateRow(store, {
        gate, work: item.work ? String(item.work) : null,
        line: item.line ? String(item.line) : null, unit: item.unit || null,
        actor, reason, decision, batchId: items.length > 1 ? String(body.batchId || 'batch') : null,
        attribution: at,
      }));
    }
    const result = { ok: refused.length === 0, approved: done, refused };
    // 有被拒条目时附 error 摘要——前端 call() 在 ok:false 时抛 value.error，
    // 没这字段面板只能显示笼统「rejected」，用户不知道是哪道闸因何被拒。
    if (refused.length) result.error = refused.map((r) => `${r.gate}: ${r.reason}`).join('; ');
    return result;
  });

  /** 验收侧写权闸（两件套之二）：产物落在契约外 ⇒ verdict:'reject'。 */
  route('/api/content-company/accept', (body) => {
    const seat = seatCache.find((s) => s.slug === String(body.seat || ''));
    const workId = String(body.work || '');
    let dir = null;
    try { dir = resolveWorkDir(cfg.worksRoot, workId); } catch (error) { return { ok: false, error: error.message }; }
    const verdict = guardAcceptance({
      seat, workDir: dir, outputs: Array.isArray(body.outputs) ? body.outputs : [],
    });
    return { ...verdict, work: workId, workDir: dir, contractPaths: contractPaths(seat || {}) };
  });

  /** 席位收单/归位：busy → idle，清掉 currentWork 与 stuckAtGate。 */
  route('/api/content-company/seats/release', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    // 署名双键硬门（裁定 D17）：这是面板上人点的「收单归位」按钮 ⇒ 人发起，不豁免。
    // 校验放在最前面：席位状态改写（SEATS_TABLE）与流水行是同一次动作的两半，
    // 缺署名就整次拒，不能只改了席位状态、留下一条无从归因的行。
    const at = resolveAttribution(body, { site: 'route:/api/content-company/seats/release' });
    if (!at.ok) throw new Error(at.error);
    // 主键是 seat；面板历史版本发的是 slug，留一条回退免得按钮永远「unknown seat」。
    const slug = String(body.seat || body.slug || '');
    const seat = seatCache.find((s) => s.slug === slug);
    if (!seat) throw new Error(`unknown seat: ${slug}`);
    const snap = await loadAll(store);
    const prior = snap.seats.find((s) => s.slug === slug) || { slug, ...seat };
    await put(store, SEATS_TABLE, slug, {
      ...prior, status: 'idle', currentWork: null, stuckAtGate: null,
      releasedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      releaseReason: body.reason ? String(body.reason) : null,
    });
    const releaseSeq = nextSeq(snap.stage_log);
    await put(store, STAGE_LOG_TABLE, `${slug}-released-${releaseSeq}`, {
      work: prior.currentWork || null, line: prior.line || null, unit: body.unit || null,
      stage: prior.stage || null, seq: releaseSeq, at: new Date().toISOString(),
      event: 'released', seat: slug, actor: String(body.actor || 'company'),
      // 归位前的闸要留在日志里：stuckAtGate 被清空后，这是唯一能按闸回溯
      // 「哪张卡被收单清掉」的记录（缺了它，卡住原因就永久丢失）。
      gate: prior.stuckAtGate || null,
      reason: body.reason ? String(body.reason) : '收单归位',
      ...attributionColumns(at),
    });
    return { ok: true, seat: slug, status: 'idle' };
  });

  /** 阶段日志回读（只读）：log?work=&event=&limit= */
  route('/api/content-company/log', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const snap = await loadAll(store);
    let rows = snap.stage_log;
    if (body.work) rows = rows.filter((l) => l.work === String(body.work));
    if (body.event) rows = rows.filter((l) => l.event === String(body.event));
    if (body.seat) rows = rows.filter((l) => l.seat === String(body.seat));
    rows = rows.sort((a, b) => (a.seq || 0) - (b.seq || 0));
    const limit = Number.isFinite(Number(body.limit)) ? Number(body.limit) : 200;
    return { total: rows.length, rows: rows.slice(-limit) };
  });

  /**
   * 认单入口（§十一 P0「认单制默认开」）：席位对 (work,stage,unit) 这一单接单或拒单。
   * accept ⇒ 过 claimEligibility + guardDispatch 后落 handoff（status:'claimed'）；
   * decline ⇒ 走 declineHandoff，拒单必须指归属，否则不落盘。
   */
  route('/api/content-company/dispatch/claim', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    // 署名双键硬门（裁定 D17）：接单/拒单都是席位执行会话替人在面板上点的 ⇒ 人发起，不豁免。
    // 校验放最前：这两条路都要改 handoffs 表 + 写一条流水（同一次动作的两半），
    // 缺署名就整次拒写，不能只改单子状态、留下一条无从归因的行。
    const at = resolveAttribution(body, { site: 'route:/api/content-company/dispatch/claim' });
    if (!at.ok) throw new Error(at.error);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const stage = String(body.stage || '');
    if (!STAGES.includes(stage)) throw new Error(`unknown stage: ${stage}`);
    const seatSlug = String(body.seat || '');
    const seat = seatCache.find((s) => s.slug === seatSlug);
    if (!seat) throw new Error(`unknown seat: ${seatSlug}`);
    const unit = body.unit == null ? null : String(body.unit);
    const decision = String(body.decision || 'accept');
    if (decision !== 'accept' && decision !== 'decline') throw new Error('decision must be "accept" | "decline"');

    const snap = await loadAll(store);
    // lineOf 返回 {line, lineKnown}：这里必须解构，否则 checkInputs 收到对象 ⇒ 按并集保守判定
    const { line } = lineOf(snap, workId);
    const mine = snap.handoffs.filter((h) => h.work === workId && h.stage === stage && (h.unit || null) === unit);
    const gRows = await gateRows(store, workId);

    if (decision === 'decline') {
      const target = mine.find((h) => isOpenHandoff(h) && h.to === seatSlug) || mine.find(isOpenHandoff) || null;
      const res = declineHandoff({
        handoff: target, seat, seats: seatCache,
        redirect_to: body.redirect_to, reason: body.reason,
      });
      if (!res.ok) return { ok: false, error: res.error, violations: res.violations || [] };
      const seq = nextSeq(snap.stage_log);
      await put(store, HANDOFFS_TABLE, target.id, {
        ...target, ...res.patch, status: 'declined',
        completedAt: null, // 拒单不是完成：单仍在路上，归属看 redirectTo
      });
      await put(store, STAGE_LOG_TABLE, `${workId}-${stage}-declined-${seq}`, {
        work: workId, line, unit, stage, seq, at: new Date().toISOString(),
        event: 'declined', seat: seatSlug, gate: seat.gate, actor: seatSlug,
        handoff: target.id, redirect_to: res.patch.redirectTo,
        reason: res.patch.declineReason, dispatchMode: currentDispatchMode(),
        ...attributionColumns(at),
      });
      return { ok: true, declined: target.id, redirectTo: res.patch.redirectTo, seat: seatSlug };
    }

    // accept：先自证有资格（阶段匹配 / 没别人在干 / 前置 / 闸），再过写权闸。
    const elig = claimEligibility({
      seat, stage, work: workId, unit, openHandoffs: snap.handoffs,
      gateRows: gRows, seats: seatCache, handoffs: snap.handoffs, worksRoot: cfg.worksRoot, line,
      // 这条路径自己算前置（没传 prereq），所以也得把流水给它，否则 completedAt 那路恒空。
      logRows: snap.stage_log,
      gateOverrides: await gateOverridesOf(snap, workId),
    });
    if (!elig.eligible) {
      return { ok: false, error: 'claim refused', blocked: elig.blockers, dispatchMode: currentDispatchMode() };
    }
    const outputs = Array.isArray(body.outputs) && body.outputs.length
      ? body.outputs
      : (mine.find(isOpenHandoff)?.outputs || []);
    const guard = guardDispatch({ seat, stage, outputs, gateRows: gRows, work: workId, gateOverrides: await gateOverridesOf(snap, workId) });
    if (!guard.ok) {
      return {
        ok: false, error: 'claim rejected by write-permission guard',
        blocked: guard.blocked, gates: guard.gates,
        violations: guard.contract?.violations || [], unverified: guard.contract?.unverified || [],
        zeroWrite: guard.zeroWrite === true,
      };
    }
    const seq = nextSeq(snap.stage_log);
    const handoffId = `${workId}-${stage}-${seq}`;
    const inputs = Array.isArray(body.inputs) ? body.inputs : (mine.find(isOpenHandoff)?.inputs || []);
    await put(store, HANDOFFS_TABLE, handoffId, {
      ...makeHandoff({
        from: seatSlug, to: seatSlug, work: workId, stage, inputs, outputs,
        gate: seat.gate, humanRequired: seat.human_required,
        notes: body.reason ? String(body.reason) : '认单制接单',
      }),
      id: handoffId, seq, status: 'claimed', claimedBy: seatSlug,
      line, unit, state: 'claimed', resumable: true, forced: false,
      handoffFile: cfg.mirrorHandoff ? handoffPath(cfg.worksRoot, workId, stage) : null,
    });
    await put(store, STAGE_LOG_TABLE, `${workId}-${stage}-claimed-${seq}`, {
      work: workId, line, unit, stage, seq, at: new Date().toISOString(),
      event: 'claimed', seat: seatSlug, gate: seat.gate, actor: seatSlug,
      handoff: handoffId, dispatchMode: currentDispatchMode(),
      ...attributionColumns(at),
    });
    const prior = snap.seats.find((s) => s.slug === seatSlug) || { slug: seatSlug, ...seat };
    await put(store, SEATS_TABLE, seatSlug, {
      ...prior, status: 'busy', currentWork: workId,
      claimedAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    });
    return { ok: true, claimed: handoffId, seat: seatSlug, stage, work: workId, unit, forced: false };
  });

  /**
   * 收单（全员拒单 ⇒ 总监强指派）：汇总该单的全部拒单，无人可接就拒绝硬塞。
   */
  route('/api/content-company/dispatch/resolve', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    // 署名双键硬门（裁定 D17）：强制指派（全员拒单后收单硬塞）是总监——也就是人——在面板上按的钮
    // ⇒ 人发起，不豁免。行里的 actor:'director' 只说"哪个执行体写的"，与署名两列各司其职（D17：actor 语义不变）。
    const at = resolveAttribution(body, { site: 'route:/api/content-company/dispatch/resolve' });
    if (!at.ok) throw new Error(at.error);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const stage = String(body.stage || '');
    if (!STAGES.includes(stage)) throw new Error(`unknown stage: ${stage}`);
    const unit = body.unit == null ? null : String(body.unit);

    const snap = await loadAll(store);
    const { line } = lineOf(snap, workId);
    const mine = snap.handoffs.filter((h) => h.work === workId && h.stage === stage && (h.unit || null) === unit);
    const held = mine.find(isOpenHandoff);
    if (held) return { ok: true, resolved: 'already-assigned', handoff: held.id, seat: held.to };

    const declines = mine.filter((h) => h.status === 'declined');
    if (!declines.length) return { ok: false, error: `没有可收的拒单（work=${workId} stage=${stage} unit=${unit || '-'}）` };

    const outputs = [...new Set(declines.flatMap((h) => h.outputs || []))];
    const pick = forceAssignOnAllDecline({
      seats: seatCache, stage, work: workId, unit, declines, openHandoffs: snap.handoffs, outputs,
    });
    if (!pick.seat) {
      return { ok: false, error: pick.reason, forced: false, candidates: pick.candidates };
    }
    const seat = seatCache.find((s) => s.slug === pick.seat.slug);
    const gRows = await gateRows(store, workId);
    const guard = guardDispatch({ seat, stage, outputs, gateRows: gRows, work: workId, gateOverrides: await gateOverridesOf(snap, workId) });
    if (!guard.ok) {
      return {
        ok: false, error: 'forced assign rejected by write-permission guard',
        blocked: guard.blocked, gates: guard.gates, forced: false,
        violations: guard.contract?.violations || [], unverified: guard.contract?.unverified || [],
        zeroWrite: guard.zeroWrite === true,
      };
    }
    const seq = nextSeq(snap.stage_log);
    const handoffId = `${workId}-${stage}-${seq}`;
    await put(store, HANDOFFS_TABLE, handoffId, {
      ...makeHandoff({
        from: 'director', to: seat.slug, work: workId, stage,
        inputs: declines[0]?.inputs || [], outputs,
        gate: seat.gate, humanRequired: seat.human_required,
        notes: pick.reason,
      }),
      id: handoffId, seq, status: 'assigned', line, unit,
      state: 'assigned', resumable: true, forced: true,
      forcedBy: declines.map((h) => h.declinedBy || h.to).filter(Boolean),
      handoffFile: cfg.mirrorHandoff ? handoffPath(cfg.worksRoot, workId, stage) : null,
    });
    await put(store, STAGE_LOG_TABLE, `${workId}-${stage}-forced-${seq}`, {
      work: workId, line, unit, stage, seq, at: new Date().toISOString(),
      event: 'forced-assign', seat: seat.slug, gate: seat.gate, actor: 'director',
      handoff: handoffId, forced: true, reason: pick.reason,
      // forceAssignOnAllDecline 不回传拒单名单，拒单方直接从拒单行取（不编造）
      declinedBy: declines.map((h) => h.declinedBy || h.to).filter(Boolean),
      dispatchMode: currentDispatchMode(),
      ...attributionColumns(at),
    });
    return { ok: true, forced: true, seat: seat.slug, handoff: handoffId, reason: pick.reason, openCount: pick.openCount };
  });

  /** 派单口径（claim=席位自认 / assign=总监指派）：只改配置里的 dispatchMode。 */
  // 认单制默认开（§十一）：dispatchMode 不再是只写不读的配置项，
  // 缺省即 'claim'；显式配 'assign' 才退回纯指派语义。
  route('/api/content-company/config', async (body) => {
    if (body.dispatchMode !== undefined) {
      const mode = String(body.dispatchMode);
      if (mode !== 'claim' && mode !== 'assign') throw new Error('dispatchMode must be "claim" | "assign"');
      cfg.dispatchMode = mode;
    }
    return {
      dispatchMode: currentDispatchMode(),
      worksRoot: cfg.worksRoot, seatsRoot, mirrorHandoff: cfg.mirrorHandoff,
    };
  });

  /** 作品树（C4 两维口径）：按 (work, unit) 归组，给出各 unit 当前阶段。 */
  route('/api/content-company/tree', async () => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const snap = await loadAll(store);
    const nodes = new Map();
    for (const work of snap.works) {
      const { line } = lineOf(snap, work.id);
      for (const log of snap.stage_log.filter((l) => l.work === work.id)) {
        const key = `${work.id}::${log.unit || '-'}`;
        const node = nodes.get(key) || { work: work.id, unit: log.unit || null, line, stages: [], metrics: {} };
        // metric 行 stage 恒 null ⇒ 这里天然不会给 stages[] 凭空添一态；它只填 metrics。
        if (log.stage && !node.stages.includes(log.stage)) node.stages.push(log.stage);
        nodes.set(key, node);
      }
      const key = `${work.id}::-`;
      if (!nodes.has(key)) nodes.set(key, { work: work.id, unit: null, line, stages: [work.stage || 'brief'], metrics: {} });
      // 度量按 (work,unit) 归集后挂到节点上：回灌链（B16 哪一秒掉点 → B6 分镜）要在树上看得见。
      for (const node of nodes.values()) {
        if (node.work !== work.id) continue;
        const m = metricsForUnit(snap.stage_log, work.id, node.unit);
        if (Object.keys(m).length) node.metrics = m;
      }
    }
    return { works: snap.works.length, nodes: [...nodes.values()], metricVocabulary: METRIC_NAMES };
  });

  /**
   * 流水行汇总（§十一 P0 成本口径）：按秒估算与 token 实测两类行分开计数，再相加出合计。
   * 口径是刻意的：
   *  - cents 缺失 / 非数字 / 未知 kind ⇒ **跳过该行并在 notes 里说明**，不按 0 计入
   *    （按 0 计入会把「读不到」伪装成「没花钱」，与 K1 的绝不报 0 同源）。
   *  - 汇总不猜单位价格：cents 缺了也不从 seconds × unitPricePerSecond 反推，
   *    那是生成侧该写清的东西，读数侧不替它编。
   * 返回 `{ rows, estimateCents, measuredCents, totalCents, byWork, counted, skipped, notes }`。
   */
  const summarizeCostRows = (rows) => {
    const notes = [];
    let estimateCents = 0;
    let measuredCents = 0;
    let counted = 0;
    let skipped = 0;
    const byWorkMap = new Map();
    rows.forEach((row, i) => {
      const kind = row?.kind === 'estimate' || row?.kind === 'measured' ? row.kind : null;
      if (!kind) {
        skipped += 1;
        notes.push(`row ${i}: unknown kind ${JSON.stringify(row?.kind ?? null)} — 不计入合计`);
        return;
      }
      const raw = row.cents ?? row.amount;
      const cents = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(cents)) {
        skipped += 1;
        notes.push(`row ${i}: cents missing or non-numeric — 跳过该行，不按 0 计入`);
        return;
      }
      if (kind === 'estimate') estimateCents += cents;
      else measuredCents += cents;
      counted += 1;
      const work = typeof row.work === 'string' && row.work ? row.work : '未署名作品';
      const key = `${work}::${kind}`;
      const agg = byWorkMap.get(key) || { work, cents: 0, kind };
      agg.cents += cents;
      byWorkMap.set(key, agg);
    });
    if (skipped) notes.push(`${skipped} 行未计入合计（cents 缺失/非数字/未知 kind）`);
    return {
      rows: rows.length,
      estimateCents,
      measuredCents,
      totalCents: estimateCents + measuredCents,
      byWork: [...byWorkMap.values()].sort((a, b) => b.cents - a.cents),
      counted,
      skipped,
      notes,
    };
  };

  /** 从已落盘流水行里回读 token 合计（`usage:{input,cached,output}`）；没有行就 null。 */
  const usageTotalsFromRows = (rows) => {
    let input = 0;
    let cached = 0;
    let output = 0;
    let seen = 0;
    rows.forEach((row) => {
      const u = row?.usage;
      if (!u || typeof u !== 'object') return;
      const i = Number(u.input);
      const c = Number(u.cached);
      const o = Number(u.output);
      if (!Number.isFinite(i) && !Number.isFinite(o)) return;
      input += Number.isFinite(i) ? i : 0;
      cached += Number.isFinite(c) ? c : 0;
      output += Number.isFinite(o) ? o : 0;
      seen += 1;
    });
    return seen ? { rows: seen, inputTokens: input, cacheReadTokens: cached, outputTokens: output } : null;
  };

  /** 从流水行里回读视频按秒的量与钱；缺哪个都是 null，不从别处猜。 */
  const videoFromRows = (rows) => {
    let segments = 0;
    let seconds = 0;
    let cents = 0;
    let centsKnown = false;
    let price = null;
    rows.forEach((row) => {
      if (row?.kind !== 'estimate' || !Number.isFinite(Number(row.segments))) return;
      segments += Number(row.segments);
      const s = Number(row.seconds);
      if (Number.isFinite(s)) seconds += s;
      const p = Number(row.unitPricePerSecond);
      if (Number.isFinite(p)) price = p;
      const c = Number(row.cents);
      if (Number.isFinite(c)) { cents += c; centsKnown = true; }
    });
    if (!segments) return { segments: null, seconds: null, unitPricePerSecond: null, cents: null, note: '视频按秒：流水里没有可数的行（unknown，不是 0）' };
    return {
      segments,
      seconds: seconds || null,
      unitPricePerSecond: price,
      cents: centsKnown ? cents : null,
      note: centsKnown ? null : '视频金额 unknown：秒数或单价没落到流水里（不按 0 计）',
    };
  };

  /**
   * 预算（estimate）读数：与上面的 measured（已花）分开算，绝不混进 summary.measuredCents。
   * 两个来源按优先级取，且必须标 `estimateSource`：
   *  1. `stage_log`：T1 由 company_record_video 上报的段行（`videoFromRows` 回读）；
   *  2. `shot-table`：落盘分镜表（`countVideoFromShotTables` 读 STAGE_INPUT_GLOBS 那条 pattern）。
   * 单价只有一个来源（`readVideoUnitPrice`）；读不到就金额 null，镜数/秒数照给。
   * 金额口径与 lib/costs.js:166 同源：`cents = 总秒数 × 每秒单价`，镜数只作展示维度。
   */
  const videoBudgetReading = (rows, { canvasConfigPath, price = null } = {}) => {
    const p = price || readVideoUnitPrice({ configPath: canvasConfigPath });
    const unit = Number.isFinite(p.unitPricePerSecond) ? p.unitPricePerSecond : null;
    const notes = [];
    if (p.note) notes.push(p.note);
    const fromRows = videoFromRows(rows);
    let shots = null;
    let seconds = null;
    let estimateSource = null;
    let file = null;
    let works = null;
    if (fromRows.segments) {
      shots = fromRows.segments;
      seconds = fromRows.seconds;
      estimateSource = 'stage_log';
      if (!seconds) notes.push('stage_log 有段行但没有秒数 ⇒ 预算金额 unknown（不按 0 计）');
    } else {
      const workIds = [...new Set(rows.map((r) => r && r.work).filter(Boolean))];
      const t = countVideoFromShotTables({ worksRoot: cfg.worksRoot, workIds, unitPricePerSecond: unit });
      notes.push(...t.notes);
      works = t.works;
      const good = t.works.filter((w) => Number(w.shots) > 0 && Number(w.seconds) > 0);
      if (good.length) {
        shots = good.reduce((a, w) => a + w.shots, 0);
        seconds = good.reduce((a, w) => a + w.seconds, 0);
        estimateSource = 'shot-table';
        file = good.map((w) => `${w.work}/${w.file}`).join('、');
      } else {
        notes.push('两个来源都没有（stage_log 无段行、分镜表不可读）⇒ shots/seconds/cents 全 null，不出现 0');
      }
    }
    const cents = seconds && unit !== null ? Math.round(seconds * unit * 100) : null;
    if (seconds && unit === null) notes.push('单价 unknown ⇒ 秒数照给、金额 null（不猜价）');
    return {
      shots,
      seconds,
      unitPricePerSecond: unit,
      unitPriceSource: p.source,
      cents,
      estimateSource,
      formula: 'cents = 总秒数 × 每秒单价（镜数只作展示维度，不再乘一次）',
      file,
      works,
      notes,
    };
  };

  /** 成本读数（最小可用版）：无数据就 available:false，绝不报 0。 */
  route('/api/content-company/costs', async (body = {}) => {
    try {
      const fs = await import('node:fs');
      const dir = process.env.DSH_COSTS_DIR || path.join(process.env.HOME || '', '.dsh', 'storages', 'content_company', 'costs');
      if (!fs.existsSync(dir)) return { available: false, note: `no cost ledger at ${dir}（还没产生过按秒计费的生成）` };
      const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
      if (!files.length) return { available: false, note: `cost ledger dir ${dir} is empty` };
      const rows = files.map((f) => {
        try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; }
      }).filter(Boolean);
      const summary = summarizeCostRows(rows);
      // 只读已落盘流水：不扫盘、不写盘（面板每次刷新都会打这条，扫盘走 /costs/scan）。
      // 附加字段是**增补**，现有 available/rows/summary/note 的名字与形状都不动（client 依赖）。
      return {
        available: rows.length > 0,
        source: dir,
        rows,
        summary: {
          ...summary,
          usageTotals: usageTotalsFromRows(rows),
          video: videoFromRows(rows),
          // 预算（estimate）与已花（measured）分列：budget 里的钱绝不进 summary.measuredCents。
          budget: videoBudgetReading(rows, { canvasConfigPath: body.canvasConfigPath }),
          publish: publishCostReading(),
        },
        hint: '要看最新用量：调 /api/content-company/costs/scan（会扫会话流水并落盘成流水行）',
      };
    } catch (error) {
      return { available: false, note: `cost read failed open: ${error.message}` };
    }
  });

  /**
   * 扫盘聚合（显式触发，不在读数路径上）：会话 token 实测用量 + 视频按秒估算，
   * 结果写成 costs/ 流水行（一份 json 一条，文件名带时间戳），下次 /costs 就读到。
   * 上限与窗口都在回执里自证（scanned / window），任何一层失败只写 note。
   */
  route('/api/content-company/costs/scan', async (body = {}) => {
    try {
      const fs = await import('node:fs');
      const dir = body.costsDir || process.env.DSH_COSTS_DIR
        || path.join(process.env.HOME || '', '.dsh', 'storages', 'content_company', 'costs');
      const sessionsRoot = body.sessionsRoot || path.join(process.env.HOME || '', '.dsh', 'sessions');
      const windowDays = Number.isFinite(Number(body.windowDays)) ? Number(body.windowDays) : COST_SCAN_DEFAULTS.windowDays;
      const maxSessions = Number.isFinite(Number(body.maxSessions)) ? Number(body.maxSessions) : COST_SCAN_DEFAULTS.maxSessions;
      const price = readVideoUnitPrice({ configPath: body.canvasConfigPath });
      const snap = await loadAll(store);
      const collected = collectCostRows({
        sessionsRoot, stageRows: snap.stage_log, windowDays, maxSessions,
        unitPricePerSecond: price.unitPricePerSecond,
      });
      const notes = [price.note, ...collected.notes].filter(Boolean);
      const written = collected.rows.length
        ? writeCostRows(dir, collected.rows)
        : { written: [], note: '本次没有可落盘的流水行（没有读到用量，也没有可数的视频段）——不写空行' };
      if (written.note) notes.push(written.note);
      return {
        available: collected.rows.length > 0,
        costsDir: dir,
        scanned: collected.scanned,
        window: collected.window,
        usageTotals: collected.usageTotals,
        video: collected.video,
        publish: collected.publish,
        unitPriceSource: price.source,
        written: written.written,
        notes,
      };
    } catch (error) {
      return { available: false, note: `cost scan failed open: ${error.message}` };
    }
  });

  // ── 小说工作台 21 条路由（AC-1~12 数据面；全部纯函数模块 + 薄胶水，BUILD_TAG 同文件导出）──
  // 口径约定：
  // · 写 stage_log 的路由（topics/confirm、board/*、flow/save）必须带署名双键（D17 硬门），
  //   缺键整次拒写（throw → 400），一行不留；只读路由不要求。
  // · 题材确定 = topics 行置 confirmed + work_settings 解锁 + stage_log 台账行，
  //   **不造 M4 pending 提案**（TECHNICAL §2.1：决策队列专属任务流提案，防口径分裂）。
  // · 看板（tasks 表）与派工（handoffs 表）是两套并行实体（TECHNICAL §1.2）：
  //   看板动作只写 tasks 表 + stage_log 台账行，不写 handoffs；统一台账查询走 stage_log。

  /** M1 作品家：作品清单（可选按 work 过滤）。TECHNICAL §2.1：works 行带 stage/pendingCount/updatedAt + settings。 */
  route('/api/content-company/works', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const snap = await loadAll(store);
    const want = body.work ? String(body.work) : null;
    const works = [];
    for (const w of snap.works.filter((x) => !want || x.id === want)) {
      const stage = await currentStage(snap, w.id);
      const settings = await settingsOf(snap, w.id);
      const pendingCount = snap.stage_log.filter((l) => l.event === 'gate' && l.decision !== 'approved' && (!l.work || l.work === w.id)).length;
      works.push({ ...w, stage, pendingCount, updatedAt: w.updatedAt || w.createdAt || null, settings });
    }
    return { ok: true, works, total: works.length };
  });

  /** M0 作品家：登记新作品（name 即作品 id；保留词/重名拒收）。 */
  route('/api/content-company/works/create', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const name = String(body.name || '').trim();
    if (!name) throw new Error('name is required');
    if (isReservedWorkName(name)) throw new Error(`reserved work name: ${name}（保留词不可登记）`);
    const snap = await loadAll(store);
    if (snap.works.some((w) => w.id === name)) return { ok: false, error: `work already exists: ${name}` };
    const line = body.line ? String(body.line) : 'novel';
    if (!LINE_STAGES[line]) throw new Error(`line must be one of: ${Object.keys(LINE_STAGES).join(', ')}`);
    const row = {
      id: name, name, line,
      projectDir: body.projectDir ? String(body.projectDir) : null,
      createdAt: new Date().toISOString(),
    };
    await put(store, WORKS_TABLE, name, row);
    // 同步落 work_settings 缺省行（TECHNICAL §2.1 works/create：写 works 行 + 缺省设置行）。
    const settings = await writeSettings(store, name, defaultWorkSettings(name));
    return { ok: true, work: row, settings };
  });

  /** P2 内收：novel 工作台单端点（裁定 D8：body.a 分发）。Phase 0 骨架只实现 state。 */
  route('/api/content-company/novel/api', (body) => novelApi(body || {}, { store, cfg }));

  /** M2 总览：五段流水线状态 + 焦点（deriveFocus）。题材未确定 ⇒ 后四段 not_started（锁链）。 */
  route('/api/content-company/pipeline', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const snap = await loadAll(store);
    const settings = await settingsOf(snap, workId);
    const tasks = snap.tasks.filter((t) => t.work === workId);
    const gateRowsAll = snap.stage_log.filter((l) => (l.event === 'gate' || l.kind === 'gate') && (!l.work || l.work === workId));
    const gOver = settings.flow && settings.flow.gateOverrides && typeof settings.flow.gateOverrides === 'object' ? settings.flow.gateOverrides : null;
    // 段内闸行口径：该段的 production stage 集合 ∩ 闸行；有覆盖表时按覆盖表过滤闸 id。
    const gatesForSegment = (segId) => {
      const prodStages = productionStagesOf(`${workId}:${segId}`);
      return gateRowsAll.filter((r) => {
        if (!prodStages.includes(r.stage)) return false;
        if (gOver && Object.prototype.hasOwnProperty.call(gOver, r.stage)) {
          const allowed = Array.isArray(gOver[r.stage]) ? gOver[r.stage] : [];
          return allowed.includes(r.gate);
        }
        return true;
      });
    };
    const stages = NOVEL_PIPELINE.map(({ id, label, stages: prodStages }) => {
      const pipelineRow = snap.pipeline.find((p) => p.work === workId && p.stage === id) || null;
      // 任务卡的 stage 是制作阶段（script/draft…），按段的制作阶段集合归段。
      const segTasks = tasks.filter((t) => prodStages.includes(t.stage));
      const status = stageStatusOf({
        pipelineRow,
        tasks: segTasks,
        gates: gatesForSegment(id),
        topicConfirmed: Boolean(settings.topicConfirmed),
      });
      // 产出物口径：该段制作阶段的已完成派工（handoffs.completedAt）——只摊事实。
      const outputs = snap.handoffs
        .filter((hh) => hh.work === workId && prodStages.includes(hh.stage) && hh.completedAt)
        .map((hh) => ({ id: hh.id, stage: hh.stage, to: hh.to, outputs: hh.outputs || [], completedAt: hh.completedAt }));
      return { id, label, productionStages: prodStages, status, locked: isLocked(id, settings.topicConfirmed), tasks: segTasks, outputs };
    });
    return { ok: true, work: workId, focus: deriveFocus(stages), stages, topicConfirmed: Boolean(settings.topicConfirmed) };
  });

  /** M3 题材：候选清单 + 确定状态。 */
  route('/api/content-company/topics', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const snap = await loadAll(store);
    const settings = await settingsOf(snap, workId);
    const topics = snap.topics.filter((t) => t.work === workId).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    return { ok: true, work: workId, topics, confirmed: Boolean(settings.topicConfirmed), topicId: settings.topicId || null };
  });

  /** M3 题材：录入候选（讨论产出或手动录入都走这里，PRD Q7 两条都留）。 */
  route('/api/content-company/topics/add', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const title = String(body.title || '').trim();
    if (!title) throw new Error('title is required');
    const snap = await loadAll(store);
    const seq = nextSeq(snap.topics);
    const id = `${workId}-topic-${seq}`;
    const row = {
      id, work: workId, seq, title,
      // TECHNICAL §2.1：intro + supports[]（讨论产出/手动录入两条来源都走这里，PRD Q7）。
      intro: body.intro != null ? String(body.intro) : (body.desc != null ? String(body.desc) : ''),
      supports: Array.isArray(body.supports) ? body.supports.map(String) : [],
      source: body.source ? String(body.source) : 'manual',
      status: 'candidate',
      createdAt: new Date().toISOString(),
    };
    await put(store, TABLE_TOPICS, id, row);
    return { ok: true, topic: row };
  });

  /** M3 题材：确定题材 = 唯一解锁点（topics 行 confirmed + work_settings 解锁 + 台账行；不占 M4 队列）。 */
  route('/api/content-company/topics/confirm', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const at = resolveAttribution(body, { site: 'route:/api/content-company/topics/confirm' });
    if (!at.ok) throw new Error(at.error);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    // TECHNICAL §2.1 body {work,id}；topicId 为兼容别名。
    const topicId = String(body.id || body.topicId || '');
    if (!topicId) throw new Error('id is required');
    const snap = await loadAll(store);
    const topic = snap.topics.find((t) => t.id === topicId && t.work === workId);
    if (!topic) return { ok: false, error: `unknown topic: ${topicId} (work=${workId})` };
    // topics 行置 confirmed（含 confirmedAt/confirmedBy；其余候选不动，历史保留）。
    const confirmedBy = String(body.actor || 'human');
    const nextTopic = { ...topic, status: 'confirmed', confirmedAt: new Date().toISOString(), confirmedBy };
    await put(store, TABLE_TOPICS, topic.id, nextTopic);
    // work_settings 解锁（topicConfirmed=true + topicId）——唯一解锁点。
    await writeSettings(store, workId, { topicConfirmed: true, topicId });
    // 台账行：决策记录 = topics 行 + stage_log 行（event:topic_confirmed，TECHNICAL §2.1）。
    const reason = body.reason ? String(body.reason) : '';
    const ledger = await appendLedgerRow(store, {
      work: workId, unit: null, stage: null, event: 'topic_confirmed', seat: null,
      actor: confirmedBy,
      reason: `题材确定：${topic.title}${reason ? `（${reason}）` : ''}`,
      extra: { topicId, decision: 'approved', confirmedBy },
      attribution: at,
    });
    return { ok: true, work: workId, topic: nextTopic, ledgerRowId: ledger.id, unlocked: true };
  });

  /** M8 创作讨论：讨论清单（含消息）。 */
  route('/api/content-company/discussions', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const snap = await loadAll(store);
    const msgs = snap.discussion_msgs.filter((m) => m.work === workId);
    const discussions = snap.discussions
      .filter((d) => d.work === workId)
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
      .map((d) => {
        const messages = msgs.filter((m) => m.discussionId === d.id).sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
        return { ...d, msgCount: messages.length, messages };
      });
    return { ok: true, work: workId, discussions, total: discussions.length };
  });

  /** M8 创作讨论：开一个讨论。 */
  route('/api/content-company/discussions/create', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    // TECHNICAL §2.1 body {work,topic,seats[]}；title 为兼容别名。
    const title = String(body.title || body.topic || '').trim();
    if (!title) throw new Error('title (or topic) is required');
    const snap = await loadAll(store);
    const seq = nextSeq(snap.discussions);
    const id = `${workId}-disc-${seq}`;
    const row = {
      id, work: workId, seq, title,
      kind: body.kind ? String(body.kind) : 'creation',
      topic: body.topic != null ? String(body.topic) : (body.topicId ? String(body.topicId) : null),
      seats: Array.isArray(body.seats) ? body.seats.map(String) : [],
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    await put(store, TABLE_DISCUSSIONS, id, row);
    return { ok: true, discussion: row };
  });

  /** M8 创作讨论：回一条消息。 */
  route('/api/content-company/discussions/reply', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    // TECHNICAL §2.1 body {id,seat,text}；discussionId/actor 为兼容别名。
    const discussionId = String(body.id || body.discussionId || '');
    const text = String(body.text || '').trim();
    if (!discussionId) throw new Error('id is required');
    if (!text) throw new Error('text is required');
    const snap = await loadAll(store);
    const disc = snap.discussions.find((d) => d.id === discussionId && (!workId || d.work === workId));
    if (!disc) return { ok: false, error: `unknown discussion: ${discussionId}` };
    const seq = nextSeq(snap.discussion_msgs);
    const id = `${discussionId}-msg-${seq}`;
    const row = {
      id, discussionId, work: disc.work, seq, text,
      seat: body.seat ? String(body.seat) : null,
      actor: body.seat ? String(body.seat) : (body.actor ? String(body.actor) : 'human'),
      at: new Date().toISOString(),
    };
    await put(store, TABLE_DISCUSSION_MSGS, id, row);
    return { ok: true, msg: row };
  });

  /** M8 创作讨论：收束一个讨论（to:'decision' 同题材确定语义：conclusion + stage_log 决策行）。 */
  route('/api/content-company/discussions/conclude', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const discussionId = String(body.id || body.discussionId || '');
    if (!discussionId) throw new Error('id is required');
    const to = body.to === 'decision' || body.to === 'task' ? body.to : null;
    const snap = await loadAll(store);
    const disc = snap.discussions.find((d) => d.id === discussionId);
    if (!disc) return { ok: false, error: `unknown discussion: ${discussionId}` };
    const next = {
      ...disc, status: 'concluded',
      conclusion: body.conclusion ? String(body.conclusion) : '',
      conclusionTo: to,
      concludedAt: new Date().toISOString(),
    };
    await put(store, TABLE_DISCUSSIONS, discussionId, next);
    // to:'decision' ⇒ 落 stage_log 决策行（TECHNICAL §2.1「discussions/conclude to:'decision' 同语义」）。
    let ledgerRowId = null;
    if (to === 'decision') {
      const at = resolveAttribution(body, { site: 'route:/api/content-company/discussions/conclude' });
      if (!at.ok) throw new Error(at.error);
      const ledger = await appendLedgerRow(store, {
        work: disc.work, unit: null, stage: null, event: 'discussion_decision', seat: null,
        actor: String(body.actor || 'human'),
        reason: `讨论转决策：${disc.title}${next.conclusion ? `（${next.conclusion}）` : ''}`,
        extra: { discussionId, decision: 'approved' },
        attribution: at,
      });
      ledgerRowId = ledger.id;
    }
    return { ok: true, discussion: next, ledgerRowId };
  });

  /** M4 专家招募：名册检索（库缺失 ⇒ experts.available:false 空态，不抛错）+ 团队名单。 */
  route('/api/content-company/recruits', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const dir = await findLibraryDir({ packageDir: PKG_DIR });
    const roster = await loadRoster(dir);
    const search = searchExperts(roster, { q: body.q, occupation: body.occupation, line: body.line, limit: body.limit });
    // 分类下拉计数：全量 live 名册按 ccLine 归组（非截断后），点开分类所见即计数。
    const lineCounts = { novel: 0, film: 0, comic: 0, shared: 0 };
    for (const e of (roster ? roster.entries : [])) { const k = ccLine(e); lineCounts[k] = (lineCounts[k] || 0) + 1; }
    const snap = await loadAll(store);
    const team = snap.recruits.filter((r) => r.work === workId).sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    // 专家去向：跨项目按专家聚合 recruit 行——回答「招募完以后去哪里了」（用户反馈：点完招募看不到去向）。
    const placementsMap = new Map();
    for (const r of snap.recruits) {
      if (r.status === 'removed') continue;
      const key = r.expertId ? `id:${r.expertId}` : `name:${r.name}`;
      if (!placementsMap.has(key)) {
        placementsMap.set(key, {
          expertId: r.expertId || '', name: r.name || '',
          expertTitle: r.expertTitle || '', works: [],
        });
      }
      placementsMap.get(key).works.push({
        work: r.work, seatId: r.seatId || null, fillId: r.fillId || null,
        status: r.status || 'recruited', createdAt: r.createdAt || null,
      });
    }
    const placements = [...placementsMap.values()].sort((a, b) => String(a.name || a.expertId).localeCompare(String(b.name || b.expertId)));
    // TECHNICAL §2.1：{experts:{available,entries[],occupations[],total}, team:[recruit行], placements:[专家去向]}。
    return {
      ok: true, work: workId,
      experts: {
        available: Boolean(roster),
        total: roster ? roster.total : 0,
        shown: (search.results || []).length,
        entries: search.results || [],
        occupations: roster ? roster.occupations : [],
        lineCounts,
      },
      libraryMissing: !roster,
      team,
      placements,
    };
  });

  /** M4 专家招募：登记一名已选专家（TECHNICAL §2.1 body {work,expertId,seatId?,fillId?}；name 为兼容别名）。 */
  route('/api/content-company/recruits/add', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const expertId = body.expertId ? String(body.expertId) : '';
    const name = String(body.name || '').trim();
    if (!expertId && !name) throw new Error('expertId or name is required');
    const snap = await loadAll(store);
    // 同项目去重：同一专家（同 expertId，或无 id 时同 name）不得在同一项目重复入册。
    const dup = snap.recruits.find((r) => r.work === workId && r.status !== 'removed' && (
      expertId ? r.expertId === expertId : String(r.name || '') === name));
    if (dup) {
      return { ok: false, error: `该专家已在「${workId}」团队中（${dup.id} · ${dup.createdAt || ''}）——同项目不重复招募` };
    }
    // 只传 expertId 时从名册回填可读姓名/头衔（团队列表与去向视图不显示裸 id）。
    let expertTitle = '';
    let resolvedName = name;
    if (expertId) {
      const dir = await findLibraryDir({ packageDir: PKG_DIR });
      const roster = await loadRoster(dir);
      const hit = roster && roster.entries.find((e) => e.id === expertId);
      if (hit) { expertTitle = hit.title || ''; resolvedName = name || hit.title || hit.name; }
    }
    const seq = nextSeq(snap.recruits);
    const id = `${workId}-recruit-${seq}`;
    const row = {
      id, work: workId, seq, name: resolvedName, expertId, expertTitle,
      seatId: body.seatId ? String(body.seatId) : null,
      fillId: body.fillId ? String(body.fillId) : null,
      role: body.role ? String(body.role) : '',
      note: body.note ? String(body.note) : '',
      status: 'recruited',
      createdAt: new Date().toISOString(),
    };
    await put(store, TABLE_RECRUITS, id, row);
    return { ok: true, recruit: row };
  });

  /** M4 专家介绍：读 curated 人设稿（enriched md）开头；库缺失/无人设 ⇒ intro 空串，不抛错。 */
  route('/api/content-company/experts/intro', async (body) => {
    const id = String(body.id || '');
    if (!id) throw new Error('id is required');
    const dir = await findLibraryDir({ packageDir: PKG_DIR });
    const roster = await loadRoster(dir);
    const hit = roster && roster.entries.find((e) => e.id === id);
    if (!hit || !hit.enriched) return { ok: true, id, intro: '' };
    try {
      const text = fs.readFileSync(path.join(dir, hit.enriched), 'utf8');
      return { ok: true, id, intro: text.slice(0, 1500) };
    } catch { return { ok: true, id, intro: '' }; }
  });

  /** M5 任务看板：任务卡清单（tasks 表；可按 unit 过滤）+ 在办派工摘要。 */
  route('/api/content-company/board', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const unit = body.unit == null ? null : String(body.unit);
    const snap = await loadAll(store);
    const tasks = snap.tasks
      .filter((t) => t.work === workId && (unit == null || (t.unit || null) === unit))
      .sort((a, b) => (a.seq || 0) - (b.seq || 0));
    const handoffs = snap.handoffs
      .filter((h) => h.work === workId && !h.completedAt)
      .map((h) => ({ id: h.id, stage: h.stage, unit: h.unit || null, to: h.to, status: h.status }));
    // TECHNICAL §2.1 契约：columns:{todo,claimed,done} 三列分桶（tasks/handoffs 保留为附加明细）。
    const columns = { todo: [], claimed: [], done: [] };
    for (const t of tasks) (columns[t.status] || columns.todo).push(t);
    return { ok: true, work: workId, columns, tasks, handoffs };
  });

  /** M5 任务看板：认单（todo/待认 ⇒ claimed；卡不存在则按 (work,unit,stage) 建一张）。 */
  route('/api/content-company/board/claim', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const at = resolveAttribution(body, { site: 'route:/api/content-company/board/claim' });
    if (!at.ok) throw new Error(at.error);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const stage = String(body.stage || '');
    if (!STAGES.includes(stage)) throw new Error(`unknown stage: ${stage} (see STAGES)`);
    const unit = body.unit == null ? null : String(body.unit);
    const seat = body.seat ? String(body.seat) : null;
    const snap = await loadAll(store);
    let task = snap.tasks.find((t) => t.work === workId && t.stage === stage && (t.unit || null) === unit);
    if (!task) {
      const seq = nextSeq(snap.tasks);
      task = {
        id: `${workId}-${stage}-${unit || 'all'}-${seq}`,
        work: workId, unit, stage,
        title: body.title ? String(body.title) : `${stage} 任务`,
        status: 'todo', seat: null,
        createdAt: new Date().toISOString(),
      };
    }
    if (task.status === 'done') return { ok: false, error: `task already done: ${task.id}` };
    if (task.seat && seat && task.seat !== seat) return { ok: false, error: `task already claimed by ${task.seat}: ${task.id}` };
    const next = { ...task, status: 'claimed', seat: seat || task.seat, claimedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await put(store, TABLE_TASKS, task.id, next);
    const ledger = await appendLedgerRow(store, {
      work: workId, unit, stage, event: 'claim', seat: next.seat,
      actor: String(body.actor || 'human'), reason: `认单：${stage}${unit ? `（unit=${unit}）` : ''}`,
      extra: { taskId: task.id }, attribution: at,
    });
    return { ok: true, task: next, ledger };
  });

  /** M5 任务看板：总监指派（席位必须存在；tasks 表 + 台账行，不写 handoffs——两套实体边界 §1.2）。 */
  route('/api/content-company/board/assign', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const at = resolveAttribution(body, { site: 'route:/api/content-company/board/assign' });
    if (!at.ok) throw new Error(at.error);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const stage = String(body.stage || '');
    if (!STAGES.includes(stage)) throw new Error(`unknown stage: ${stage} (see STAGES)`);
    const seatSlug = String(body.seat || '');
    if (!seatSlug) throw new Error('seat is required');
    if (!seatCache.some((s) => s.slug === seatSlug)) return { ok: false, error: `unknown seat: ${seatSlug} (see seats/*.json)` };
    const unit = body.unit == null ? null : String(body.unit);
    const snap = await loadAll(store);
    let task = snap.tasks.find((t) => t.work === workId && t.stage === stage && (t.unit || null) === unit);
    if (!task) {
      const seq = nextSeq(snap.tasks);
      task = {
        id: `${workId}-${stage}-${unit || 'all'}-${seq}`,
        work: workId, unit, stage,
        title: body.title ? String(body.title) : `${stage} 任务`,
        status: 'todo', seat: null,
        createdAt: new Date().toISOString(),
      };
    }
    if (task.status === 'done') return { ok: false, error: `task already done: ${task.id}` };
    const next = { ...task, status: 'claimed', seat: seatSlug, assignedBy: 'director', claimedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await put(store, TABLE_TASKS, task.id, next);
    const ledger = await appendLedgerRow(store, {
      work: workId, unit, stage, event: 'assign', seat: seatSlug,
      actor: String(body.actor || 'human'), reason: `指派 ${seatSlug}：${stage}${unit ? `（unit=${unit}）` : ''}`,
      extra: { taskId: task.id }, attribution: at,
    });
    return { ok: true, task: next, ledger };
  });

  /** M5 任务看板：完工（taskId 优先，否则按 (work,unit,stage) 找；claimed ⇒ done）。 */
  route('/api/content-company/board/done', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const at = resolveAttribution(body, { site: 'route:/api/content-company/board/done' });
    if (!at.ok) throw new Error(at.error);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const snap = await loadAll(store);
    let task = null;
    if (body.taskId) {
      task = snap.tasks.find((t) => t.id === String(body.taskId) && t.work === workId);
      if (!task) return { ok: false, error: `unknown task: ${body.taskId}` };
    } else {
      const stage = String(body.stage || '');
      if (!STAGES.includes(stage)) throw new Error(`unknown stage: ${stage} (see STAGES)`);
      const unit = body.unit == null ? null : String(body.unit);
      task = snap.tasks.find((t) => t.work === workId && t.stage === stage && (t.unit || null) === unit);
      if (!task) return { ok: false, error: `no task for (work=${workId}, stage=${stage}, unit=${unit || '-'})` };
    }
    if (task.status === 'done') return { ok: false, error: `task already done: ${task.id}` };
    const next = { ...task, status: 'done', completedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await put(store, TABLE_TASKS, task.id, next);
    const ledger = await appendLedgerRow(store, {
      work: workId, unit: task.unit || null, stage: task.stage, event: 'done', seat: task.seat || null,
      actor: String(body.actor || 'human'), reason: `完工：${task.stage} 任务${task.unit ? `（unit=${task.unit}）` : ''}`,
      extra: { taskId: task.id }, attribution: at,
    });
    return { ok: true, task: next, ledger };
  });

  /** 进度看板（A 版）：五区聚合快照（lib/progress-snapshot.mjs；60s 缓存 + 在飞去重；含 live 测试）。 */
  let progressCache = null;
  let progressInflight = null;
  route('/api/content-company/progress', async () => {
    if (progressCache && Date.now() - progressCache.at < 60000) return progressCache.snap;
    if (!progressInflight) {
      progressInflight = collectSnapshot({ withTests: true })
        .then((snap) => { progressCache = { at: Date.now(), snap }; progressInflight = null; return snap; })
        .catch((e) => { progressInflight = null; throw e; });
    }
    return progressInflight;
  });

  /** M6 岗位工作台：席位详情（校验问题/写权/台账摘要）。 */
  route('/api/content-company/seats-detail', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const snap = await loadAll(store);
    const wantSeat = body.seat ? String(body.seat) : null;
    const seats = (wantSeat ? seatCache.filter((s) => s.slug === wantSeat) : seatCache).map((s) => ({
      slug: s.slug, name: s.name, kind: s.kind, stage: s.stage,
      status: s.status || 'idle',
      problems: validateSeat(s),
      writeAuthority: s.write_authority ?? null,
      authorizedPaths: contractPaths(s),
      onDemand: isOnDemandSeat(s),
      tasks: snap.tasks.filter((t) => t.work === workId && t.seat === s.slug),
      handoffs: snap.handoffs.filter((h) => h.work === workId && h.to === s.slug).map((h) => ({
        id: h.id, stage: h.stage, status: h.status, completedAt: h.completedAt || null,
      })),
    }));
    return { ok: true, work: workId, seats, seatLoadErrors: loadSeats(seatsRoot).errors };
  });

  /** 席位注册表（只读清单，GET/POST）：聊天壳/岗位选择器只要 {id,name,persona}。
   *  纯磁盘读——每次 fresh loadSeats（不走 boot 缓存，磁盘改动即时可见）；
   *  persona 取席位 notes（职责描述，seats/*.json 无 system_prompt/persona 字段），>500 字截断加省略号。
   *  降级口径：seats 目录缺失 → loadSeats 自给空表；目录运行期不可读（readdirSync 抛）→ 此处 catch 成空表。
   *  一律 200 {ok:true, seats:[]}，绝不 500。注意：apply 时目录就不可读则 boot 拒、全路由 400（既有房规，非本路由能兜）。 */
  route('/api/content-company/seats', () => {
    let loaded;
    try {
      loaded = loadSeats(seatsRoot);
    } catch {
      loaded = { seats: [], errors: [`seats dir unreadable: ${seatsRoot}`] };
    }
    const seats = loaded.seats.map((s) => {
      const notes = String(s.notes || '');
      return { id: s.slug, name: s.name, persona: notes.length > 500 ? `${notes.slice(0, 500)}…` : notes };
    });
    return { ok: true, seats, total: seats.length, seatLoadErrors: loaded.errors };
  }, ['GET', 'POST']);

  /** M4 流程设定：读当前覆盖表 + 五段→制作阶段映射 + 闸清单（供 UI 摆闸）。 */
  route('/api/content-company/flow', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const snap = await loadAll(store);
    const settings = await settingsOf(snap, workId);
    const flow = settings.flow && typeof settings.flow === 'object' ? settings.flow : { gateOverrides: {} };
    return {
      ok: true, work: workId, flow,
      pipeline: NOVEL_PIPELINE.map(({ id, label, stages }) => ({ id, label, productionStages: stages })),
      stages: [...STAGES],
      gates: GATE_IDS.map((gid) => ({ id: gid, stage: GATES[gid]?.stage || null, humanRequired: GATES[gid]?.humanRequired !== false })),
    };
  });

  /** M4 流程设定：保存闸覆盖表（AC-5 真实驱动派工：覆盖表进 checkInputs/guardDispatch/claimEligibility）。 */
  route('/api/content-company/flow/save', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const at = resolveAttribution(body, { site: 'route:/api/content-company/flow/save' });
    if (!at.ok) throw new Error(at.error);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const raw = body.gateOverrides;
    if (raw != null && (typeof raw !== 'object' || Array.isArray(raw))) throw new Error('gateOverrides must be an object {stage: gateIds[]}');
    const gateOverrides = raw && typeof raw === 'object' ? raw : {};
    // 校验：stage 必须是已知阶段；闸 id 必须在 GATE_IDS 内（未知闸收进 refused，不静默吃掉）。
    const refused = [];
    for (const [stage, gates] of Object.entries(gateOverrides)) {
      if (stage !== null && !STAGES.includes(stage)) { refused.push({ stage, reason: 'unknown stage' }); continue; }
      if (!Array.isArray(gates)) { refused.push({ stage, reason: 'gate list must be an array' }); continue; }
      for (const g of gates) {
        if (!GATE_IDS.includes(String(g))) refused.push({ stage, gate: g, reason: 'unknown gate id' });
      }
    }
    if (refused.length) return { ok: false, error: 'flow/save refused', refused };
    await writeSettings(store, workId, { flow: { gateOverrides } });
    const ledger = await appendLedgerRow(store, {
      work: workId, unit: null, stage: null, event: 'flow-change', seat: null,
      actor: String(body.actor || 'human'),
      reason: `流程设定变更：覆盖 ${Object.keys(gateOverrides).length} 个阶段的闸表`,
      extra: { gateOverrides }, attribution: at,
    });
    return { ok: true, work: workId, flow: { gateOverrides }, ledger };
  });

  /** M10 开关读数：意图（work_settings.switches）+ 证据（落盘扫描）分列——反死开关。 */
  route('/api/content-company/switches', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const snap = await loadAll(store);
    const settings = await settingsOf(snap, workId);
    const bookDir = body.book ? String(body.book) : workId;
    const [fade, conductor] = await Promise.all([
      fadeEvidence(cfg.worksRoot, bookDir).catch((error) => ({ lastEventCardAt: null, note: `evidence scan failed: ${error.message}` })),
      conductorEvidence(cfg.worksRoot, bookDir).catch((error) => ({ runCount: 0, note: `evidence scan failed: ${error.message}` })),
    ]);
    // TECHNICAL §2.1 契约形状：switches:{fade:{on,evidence:{lastEventCardAt}}, conductor:{on,evidence:{runCount}}}。
    const fadeEvidenceOut = { lastEventCardAt: fade.lastEventCardAt ?? null };
    if (fade.note) fadeEvidenceOut.note = fade.note;
    const conductorEvidenceOut = { runCount: conductor.runCount ?? 0 };
    if (conductor.note) conductorEvidenceOut.note = conductor.note;
    return {
      ok: true, work: workId,
      switches: {
        fade: { on: Boolean(settings.switches && settings.switches.fade && settings.switches.fade.on), evidence: fadeEvidenceOut },
        conductor: { on: Boolean(settings.switches && settings.switches.conductor && settings.switches.conductor.on), evidence: conductorEvidenceOut },
      },
      bookDir,
      topicConfirmed: Boolean(settings.topicConfirmed), topicId: settings.topicId || null,
    };
  });

  /** M10 开关保存：只写意图层（TECHNICAL §2.1：body {work, which:'fade'|'conductor', on}）；证据行另由落盘扫描给出，意图≠证据。 */
  route('/api/content-company/switches/save', async (body) => {
    if (!store) throw new Error(`storage unavailable: ${storeError}`);
    const workId = String(body.work || '');
    if (!workId) throw new Error('work is required');
    const which = String(body.which || '');
    if (which !== 'fade' && which !== 'conductor') throw new Error("which must be 'fade' or 'conductor'");
    if (typeof body.on !== 'boolean') throw new Error('on must be a boolean');
    // writeSettings 是浅合并 ⇒ switches 整对象替换：先读现值再手工合，不冲掉另一把开关。
    const snap = await loadAll(store);
    const cur = await settingsOf(snap, workId);
    const nextSwitches = { ...normalizeSwitches(cur.switches), [which]: { on: body.on } };
    const settings = await writeSettings(store, workId, { switches: nextSwitches });
    return { ok: true, work: workId, switches: settings.switches };
  });

  // ── 回流数据读数（实现见 lib/analytics.js，参数校验见 lib/routes-analytics.js）──
  // 三条读数都不联网、不写盘、不造数：缺数只回 note/skipped，参数不合法回 refused（中文说明）。
  // 键名即路由后缀，故得到 /analytics/gaps（该采哪些数）、/analytics/series（单条历史）、
  // /analytics/digest 与别名 /analytics/daily（当日体检）。
  for (const [name, handler] of Object.entries(analyticsRoutes)) {
    route(`/api/content-company/${name}`, (body) => handler(store, body));
  }

  // 收尾只有一条路径：上面的 ctx.effect disposer（+ boot 的 finally 补做）。
  // 这里曾另有一个无条件 `store = null` 的 disposer，它会在 boot 写完之后、
  // effect disposer 之前先把 store 抽掉 —— 同一次释放两个收尾者，写序必炸。
}
