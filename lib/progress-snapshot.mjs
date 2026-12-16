/**
 * lib/progress-snapshot.mjs — 进度看板采集器（A 版宿主路由与 B 版 board/build.mjs 共用）
 *
 * 单一事实源纪律：看板所有数字都从**落盘状态聚合**而来，不手抄。
 * 唯一手维文件是 board/waiting.json（外部等待清单——它的本体就是「人账」，
 * 每条带 from 出处）。其余全部自动：刷新 = 重新采集。
 *
 * 数据源（全部只读）：
 *   teamflow backlog   ~/.dsh/teamflow/ws-content-company…/backlog 下 *.json（目录自动探测，优先 fb770417）
 *   company 存储       ~/.dsh/storages/content_company/{works,stage_log,seats,handoffs}/*.json
 *   company 插件 lib   ./tools.js（LINE_STAGES / STAGE_REQUIREMENTS / loadSeats——与工具同一代码路径）
 *   roleflow 存储      ~/.dsh/storages/roleflow_role/（decisions 等表；缺目录 = 空队列）
 *   目标树             content-company-ledger-memory/goals/g*.md（卡片文件本身，不读 INDEX 缓存）
 *   台账               content-company-ledger-memory/LEDGER.md（最后一条 = 当前焦点）
 *   git / 测试         execSync 现场跑（测试 ~0.4s，直接 live；宿主路由侧另加 60s 缓存）
 *
 * 消费方：
 *   index.js route /api/content-company/progress —— collectSnapshot({withTests:true})，60s 缓存
 *   board/build.mjs —— collectSnapshot({withTests:!--no-tests}) + renderHtml
 *
 * 快照形状（A/B 两版共用的契约）：
 *   { generatedAt, teamflow:{tasks,bugs,reqs,root}, company:{works,stageLog,handoffs,seats,seatErr,
 *     seatErrCount,LINE_STAGES,STAGE_REQUIREMENTS,libOk}, roleflow:{decisions,persons,decisionsTableExists},
 *     goals:[{id,status,title,updatedAt}], ledger:{entries,revision,lineCount},
 *     git:{ahead,behind,dirty,commits}, waiting:[{what,waiter,since,from}],
 *     health:{tests,git,ledger}, roadmap:[{id,name,status,note}],
 *     pipelines:[{id,line,stage,stages:[{stage,state,humanRequired,gate,inputs,note}]}],
 *     gateRows:[{work,stage,gate,missing,note}] }
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

import { loadSeats, LINE_STAGES, STAGE_REQUIREMENTS } from './tools.js';

const PROJ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEM = path.join(PROJ, 'content-company-ledger-memory');
const HOME = process.env.HOME || '/Users/wingzb';
const CC_STORE = path.join(HOME, '.dsh/storages/content_company');
const RF_STORE = path.join(HOME, '.dsh/storages/roleflow_role');
const RF_PERSON_STORE = path.join(HOME, '.dsh/storages/roleflow_person');
const WORKS_ROOT = path.join(HOME, 'deepseek-harness/works');

// ---------------------------------------------------------------- 小工具

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const readJsonSafe = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const listJsonDir = (dir) => {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => readJsonSafe(path.join(dir, f))).filter(Boolean);
  } catch { return []; }
};
// teamflow 文件形状兼容：顶层数组 或 {tasks|bugs|requirements: [...]}
const tfRecords = (file, key) => {
  const j = readJsonSafe(file);
  if (!j) return [];
  if (Array.isArray(j)) return j;
  return Array.isArray(j[key]) ? j[key] : [];
};
const iso = (s) => (s ? new Date(s) : null);
const fmtDate = (s) => { const d = iso(s); return d ? `${d.getMonth() + 1}/${d.getDate()}` : ''; };
const fmtDateTime = (s) => { const d = iso(s); return d ? d.toLocaleString('zh-CN', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; };
function dur(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m} 分`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} 小时`;
  const d = Math.floor(h / 24);
  return d < 30 ? `${d} 天` : `${Math.floor(d / 30)} 个月`;
}

// teamflow 工作区目录自动探测（ws id 随工作区路径变；优先已知的 fb770417，探测不到用缺省路径→空集合）
function tfBacklogDir() {
  const base = path.join(HOME, '.dsh/teamflow');
  try {
    const dirs = fs.readdirSync(base).filter((d) => d.startsWith('ws-content-company'));
    if (dirs.includes('ws-content-company-fb770417')) return path.join(base, 'ws-content-company-fb770417', 'backlog');
    if (dirs.length) return path.join(base, dirs[0], 'backlog');
  } catch { /* teamflow 目录缺失 */ }
  return path.join(base, 'ws-content-company-fb770417', 'backlog');
}

// 迷你 glob：支持 'draft'（目录/文件存在）、'brief.md'、'compliance/review-*.md'
function inputExists(workDir, pat) {
  const full = path.join(workDir, pat);
  if (fs.existsSync(full)) return true;
  if (!pat.includes('*')) return false;
  const dir = path.dirname(full);
  const re = new RegExp('^' + pat.split('/').pop().split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
  try { return fs.readdirSync(dir).some((f) => re.test(f)); } catch { return false; }
}

// ---------------------------------------------------------------- 采集器

function collectTeamflow() {
  const root = tfBacklogDir();
  const tasks = tfRecords(path.join(root, 'tasks.json'), 'tasks');
  const bugs = tfRecords(path.join(root, 'bugs.json'), 'bugs');
  const reqs = tfRecords(path.join(root, 'requirements.json'), 'requirements');
  return { tasks, bugs, reqs, root };
}

function collectCompany() {
  const works = listJsonDir(path.join(CC_STORE, 'works')).map((j) => j.record || j);
  const stageLog = listJsonDir(path.join(CC_STORE, 'stage_log')).map((j) => j.record || j)
    .sort((a, b) => (iso(b.at)?.getTime() || 0) - (iso(a.at)?.getTime() || 0));
  const handoffs = listJsonDir(path.join(CC_STORE, 'handoffs')).map((j) => j.record || j)
    .sort((a, b) => (iso(b.dispatchedAt)?.getTime() || 0) - (iso(a.dispatchedAt)?.getTime() || 0));
  // 席位定义在项目 seats/（loadSeats 的口径）；storages/seats 是运行态（{version,record} 包装，
  // 带 status/currentWork/stuckAtGate）——两边按 slug 合并，与 company_status 同构。
  let seats = [];
  let seatErr = [];
  try {
    const r = loadSeats(path.join(PROJ, 'seats'));
    const defs = (r && r.seats) || [];
    seatErr = (r && r.errors) || [];
    const stateBySlug = new Map(listJsonDir(path.join(CC_STORE, 'seats')).map((j) => j.record || j).filter((s) => s && s.slug).map((s) => [s.slug, s]));
    seats = defs.map((d) => {
      const st = stateBySlug.get(d.slug) || {};
      return { ...d, status: st.status || 'idle', currentWork: st.currentWork || null, stuckAtGate: st.stuckAtGate || null, lastActivityAt: st.updatedAt || null };
    });
  } catch (e) {
    seatErr = [String((e && e.message) || e)];
  }
  return { works, stageLog, handoffs, seats, seatErr, LINE_STAGES, STAGE_REQUIREMENTS, libOk: true };
}

function collectRoleflow() {
  const decisionsDir = path.join(RF_STORE, 'decisions');
  let decisions = [];
  try { decisions = listJsonDir(decisionsDir).map((j) => j.record || j); } catch { /* 表未建 = 空队列 */ }
  const persons = listJsonDir(path.join(RF_PERSON_STORE, 'persons')).map((j) => j.record || j);
  return { decisions, persons, decisionsTableExists: fs.existsSync(decisionsDir) };
}

function collectGoals() {
  const dir = path.join(MEM, 'goals');
  let cards = [];
  try {
    cards = fs.readdirSync(dir).filter((f) => /^g\d+\.md$/.test(f)).map((f) => {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      const head = text.match(/^## 目标 (\S+) · (\S+)/m);
      const title = text.match(/^- title: (.+)$/m);
      const upd = text.match(/^- 更新于: (.+)$/m);
      const krs = [...text.matchAll(/^- 关键结果: (.+)$/gm)].map((m) => ({ text: m[1].trim(), done: /✅|\[x\]/i.test(m[1]) }));
      return {
        id: head?.[1] || f.replace('.md', ''),
        status: normGoalStatus(head?.[2]),
        title: title?.[1]?.trim() || '',
        updatedAt: upd?.[1]?.trim() || '',
        krs,
      };
    });
  } catch { /* goals 目录缺失 */ }
  return cards;
}

// 卡片状态词表：插件规范是 root/active/paused/done/dropped，但盘上存在中文写法（g1 = 已完成）——
// 两种都认，认不出归 other（看板显示原文，不猜）。
function normGoalStatus(raw) {
  const s = (raw || '').trim();
  const map = { done: 'done', 已完成: 'done', 完成: 'done', active: 'active', 进行中: 'active', paused: 'paused', 暂停: 'paused', 已暂停: 'paused', dropped: 'dropped', 已弃: 'dropped', root: 'root', 根: 'root' };
  return map[s] || s || '?';
}

function collectLedger() {
  const file = path.join(MEM, 'LEDGER.md');
  let entries = [];
  let lineCount = 0;
  try {
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split('\n');
    lineCount = lines.length;
    entries = lines.map((l, i) => {
      const m = l.match(/^## (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) \[([^\]]+)\] (.+)$/);
      return m ? { line: i + 1, date: m[1], tag: m[2], title: m[3].trim() } : null;
    }).filter(Boolean);
  } catch { /* 台账缺失 */ }
  const manifest = readJsonSafe(path.join(PROJ, '.dsh-ledger.json')) || {};
  return { entries, revision: manifest.revision ?? null, lineCount };
}

function git(args) {
  try { return execSync(`git ${args}`, { cwd: PROJ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return null; }
}

function collectGit() {
  const ahead = git('rev-list --count origin/main..main');
  const behind = git('rev-list --count main..origin/main');
  const dirty = git('status --porcelain');
  const log = git('log -n 12 --pretty=format:%h\u001f%ad\u001f%s --date=format:%m-%d\\ %H:%M');
  return {
    ahead: ahead === null ? null : Number(ahead),
    behind: behind === null ? null : Number(behind),
    dirty: dirty === null ? null : (dirty ? dirty.split('\n').length : 0),
    commits: (log || '').split('\n').filter(Boolean).map((l) => {
      const [h, d, s] = l.split('\u001f');
      return { hash: h, date: d, subject: s };
    }),
  };
}

function collectTests(withTests) {
  if (!withTests) return { skipped: true };
  let out = '';
  try {
    out = execSync('node --test --test-reporter=tap tests/', { cwd: PROJ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120000 });
  } catch (e) { out = (e.stdout || '') + ''; } // 有失败时退出码非 0，stdout 仍有计数
  const grab = (k) => { const m = out.match(new RegExp(`^# ${k} (\\d+)$`, 'm')); return m ? Number(m[1]) : null; };
  return { tests: grab('tests'), pass: grab('pass'), fail: grab('fail'), skipped: false };
}

function collectWaiting() {
  const j = readJsonSafe(path.join(PROJ, 'board/waiting.json'));
  return j && Array.isArray(j.items) ? j.items : [];
}

// 路线图骨架：计划本身是静态的（docs/PLAN-ONE-PLUGIN.md §十一）；
// 完成状态尽量由目标树/落盘推导，推导不了的在 note 里写出处——不假装全自动。
const ROADMAP = [
  { id: 'P0', name: '基础治理', status: 'done', note: '三插件激活修复／身份登记／角色授权／IM 桥接通／A3 面板目视确认（12-15，目标树＋台账）' },
  { id: 'P1', name: '影像线最小治理闭环', status: 'active', note: 'T1–T8 全部入库（目标 g1 · 12-11 done）；数据回流代码就绪（de1cf34）但用户已暂停；共用层岗会话化无验收记录' },
  { id: 'P1.5', name: '漫画线', status: 'pending', note: '未开工；先决：T2 数据回流拍板悬＋feat/comic-line 分支未建（见等待清单）' },
  { id: 'P2', name: '规模化 / 内容化', status: 'pending', note: '未开工' },
];

// 阶段↔需求归属（手维护）：teamflow 需求按阶段分组；映射不到的需求进「额外科目」组。
// 路线图骨架是计划本体，归属同属计划的一部分——改归属在这里改，并在台账注记理由。
const PHASE_MEMBERS = {
  P0: [],
  P1: ['req-1'],            // req-1＝content-company 治理延续（M4 决策队列等）——归 P1 治理闭环；要改归属改这里
  'P1.5': [],
  P2: [],
};
const EXTRA_GROUP = { id: 'extra', name: '额外科目（路线图外）', note: '未映射到任何阶段的需求（如小说工作台转向）——状态由 teamflow 推导' };

// 里程碑子项（手维护）：teamflow／目标树覆盖不到的命名工作包（M1-M4 等）。
// status ∈ done/pending/active；source 必填（台账／提交／文档出处）——没出处的不收。
const MILESTONES = {
  P0: [
    { id: 'M1', name: 'M1 三件套（身份 CRUD／面板两列只读／stage_log 署名双键）', status: 'done', source: '台账 12-13～14 史实指针（D18-D20 裁定）' },
    { id: 'M2', name: 'M2 角色/持有/SOA/违规行＋7 工具', status: 'done', source: 'docs/ACCEPT-M2.md（12-14）' },
    { id: 'M3', name: 'M3 岗位层＋任务状态机＋两段式 commit（16 工具）', status: 'done', source: 'roleflow/lib/host.mjs·决策卡 D25/D26（12-14）' },
    { id: 'M4', name: 'M4 决策队列＋三级投递＋按人通知', status: 'done', source: '提交 1ab362e（12-15 19:36）' },
    { id: 'P0-fix', name: '三插件激活修复（bundle 撞名／inject／descriptors type）', status: 'done', source: '台账 12-15（descriptors.mjs:287 等）' },
    { id: 'P0-im', name: 'IM 桥微信绑定＋whoami 回测', status: 'done', source: '台账 12-15 15:28（decisions/D15）' },
    { id: 'P0-a3', name: 'A3 面板目视确认（P0 全绿）', status: 'done', source: '台账 12-15 23:03（用户目视）' },
  ],
  P1: [
    { id: 'P1-share', name: '共用层岗会话化', status: 'pending', source: '台账 P1 note（无验收记录）' },
  ],
  'P1.5': [
    { id: 'C1', name: '代码层开第三条线（LINES＋LINE_STAGES.comic＋works line）', status: 'pending', source: 'PLAN §10.6／台账漫画线盘点 rev420' },
    { id: 'C2', name: '现有 11 席 stages 补 comic 段名', status: 'pending', source: '同上（seats/*.json，stage 须在 STAGES 并集 lib/tools.js:42）' },
    { id: 'C3', name: '新增专家 panel-artist 分格师＋letterer 字形对白', status: 'pending', source: '同上（36→38 岗，§10.0-③ 三件套）' },
    { id: 'C4', name: '工作台 C 页面复用一页五区骨架', status: 'pending', source: '同上' },
  ],
  P2: [],
};

// 三级下钻树：阶段 → 子项（需求）→ 任务（主任务＋子任务平铺，子任务带 type 标记）。
// 状态全部实时读盘；手维护的只有 PHASE_MEMBERS 归属与 MILESTONES 清单（目标卡 KR 为 live 解析）。
const REQ_DONE = new Set(['accepted', 'closed']);
function buildRoadmapTree(teamflow, goals) {
  const reqs = (teamflow && teamflow.reqs) || [];
  const tasks = (teamflow && teamflow.tasks) || [];
  const itemOf = (r) => {
    const list = tasks.filter((t) => t.reqId === r.id).sort((a, b) =>
      (a.type === 'subtask' ? 1 : 0) - (b.type === 'subtask' ? 1 : 0) || String(a.id).localeCompare(String(b.id)));
    const tasksOut = list.map((t) => ({ id: t.id, title: t.title, type: t.type || 'task', status: t.status }));
    return {
      reqId: r.id, title: r.title, status: r.status,
      total: tasksOut.length,
      done: tasksOut.filter((t) => t.status === (t.type === 'subtask' ? 'done' : 'accepted')).length,
      tasks: tasksOut,
    };
  };
  const groups = ROADMAP.map((p) => {
    const ids = PHASE_MEMBERS[p.id] || [];
    const msItems = (MILESTONES[p.id] || []).map((m) => ({ reqId: m.id, title: m.name, status: m.status, source: m.source, total: 0, done: 0, tasks: [] }));
    const krItems = ((goals || []).filter((g) => g.title && g.title.startsWith(`${p.id} `)).flatMap((g) => (g.krs || []).map((kr, i) => {
      const m = kr.text.match(/^([A-Za-z]+\d+)/);
      const rid = m ? m[1] : (kr.text.split(/[：:，,；;\s（(]/)[0] || `${g.id}-KR${i + 1}`);
      return { reqId: rid, title: kr.text, status: kr.done ? 'done' : 'pending', source: `目标 ${g.id} 关键结果`, total: 0, done: 0, tasks: [] };
    })));
    const reqItems = reqs.filter((r) => ids.includes(r.id)).map(itemOf);
    const items = [...msItems, ...krItems, ...reqItems];
    return { ...p, items, doneItems: items.filter((i) => i.status === 'done' || REQ_DONE.has(i.status)).length };
  });
  const mapped = new Set(Object.values(PHASE_MEMBERS).flat());
  const extraItems = reqs.filter((r) => !mapped.has(r.id)).map(itemOf);
  if (extraItems.length) {
    const allDone = extraItems.every((i) => REQ_DONE.has(i.status));
    groups.push({
      ...EXTRA_GROUP,
      status: allDone ? 'done' : 'active',
      items: extraItems,
      doneItems: extraItems.filter((i) => i.status === 'done' || REQ_DONE.has(i.status)).length,
    });
  }
  return groups;
}

// ---------------------------------------------------------------- 派生

// 任务线状态机（teamflow）：英文内部态 → 中文列
const TASK_COLS = [
  { key: 'pending', label: '待办' },
  { key: 'running', label: '开发中' },
  { key: 'testable', label: '待测试' },
  { key: 'testing', label: '测试中' },
  { key: 'pending-acceptance', label: '待验收' },
  { key: 'accepted', label: '已验收' },
];
const TASK_RED = ['rework', 'needs-human'];
const TASK_RED_LABEL = { rework: '打回', 'needs-human': '需人工' };
const BUG_COLS = [
  { key: 'open', label: '待认领' },
  { key: 'claimed', label: '处理中' },
  { key: 'fixed', label: '已修复待验' },
  { key: 'verified', label: '已关闭' },
];
const BUG_RED = ['reopened', 'needs-human'];

function pipelineState(work, stagesDef, requirements) {
  if (!work || !stagesDef) return null;
  const stages = (stagesDef[work.line] || []);
  const cur = work.stage;
  const curIdx = stages.indexOf(cur);
  return stages.map((s, i) => {
    const req = (requirements && requirements[s]) || {};
    const workDir = path.join(WORKS_ROOT, work.id);
    const inputs = (req.inputs || []).map((p) => ({ pat: p, ok: inputExists(workDir, p) }));
    const state = curIdx < 0 ? 'future' : (i < curIdx ? 'done' : (i === curIdx ? 'current' : 'future'));
    return { stage: s, state, humanRequired: !!req.humanRequired, gate: req.gate || null, inputs, note: req.note || '' };
  });
}

// 每作品的流水线状态（客户端直接渲染，不再算——派生逻辑只留这一份）
function buildPipelines(company) {
  return (company.works || []).map((w) => ({
    id: w.id, line: w.line, stage: w.stage,
    stages: pipelineState(w, company.LINE_STAGES, company.STAGE_REQUIREMENTS) || [],
  }));
}

// 人工闸 · 前置对照行（期望 vs 实际落盘）
function buildGateRows(pipelines) {
  const rows = [];
  for (const p of pipelines) {
    for (const s of (p.stages || []).filter((x) => x.humanRequired)) {
      rows.push({
        work: p.id, stage: s.stage, gate: s.gate || null,
        missing: s.inputs.filter((i) => !i.ok).map((i) => i.pat),
        note: s.note || '',
      });
    }
  }
  return rows;
}

// ---------------------------------------------------------------- 总装

export async function collectSnapshot({ withTests = true } = {}) {
  const teamflow = collectTeamflow();
  const company = collectCompany();
  const roleflow = collectRoleflow();
  const goals = collectGoals();
  const ledger = collectLedger();
  const gitInfo = collectGit();
  const waiting = collectWaiting();
  const tests = collectTests(withTests);
  const pipelines = buildPipelines(company);
  return {
    generatedAt: new Date().toISOString(),
    teamflow,
    company: { ...company, seatErrCount: company.seatErr.length },
    roleflow,
    goals,
    ledger,
    git: gitInfo,
    waiting,
    health: { tests, git: gitInfo, ledger },
    roadmap: ROADMAP,
    roadmapTree: buildRoadmapTree(teamflow, goals),
    pipelines,
    gateRows: buildGateRows(pipelines),
  };
}

export {
  PROJ, MEM, HOME, CC_STORE, RF_STORE, WORKS_ROOT,
  esc, readJsonSafe, listJsonDir, tfRecords, iso, fmtDate, fmtDateTime, dur,
  inputExists, normGoalStatus, pipelineState, buildPipelines, buildGateRows,
  ROADMAP, PHASE_MEMBERS, buildRoadmapTree, TASK_COLS, TASK_RED, TASK_RED_LABEL, BUG_COLS, BUG_RED,
};
