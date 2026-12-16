#!/usr/bin/env node
/**
 * board/build.mjs — 进度看板构建器（B 版：静态快照）
 *
 * 单一事实源纪律：看板所有数字都从**落盘状态聚合**而来，不手抄。
 * 唯一手维文件是 board/waiting.json（外部等待清单——它的本体就是「人账」，
 * 每条带 from 出处）。其余全部自动：刷新 = 重跑本脚本。
 *
 * 数据源（全部只读）：
 *   teamflow backlog   ~/.dsh/teamflow/ws-content-company-fb770417/backlog/*.json
 *   company 存储       ~/.dsh/storages/content_company/{works,stage_log,seats,handoffs}/*.json
 *   company 插件 lib   node_modules/content-company/lib/tools.js（LINE_STAGES / STAGE_REQUIREMENTS / loadSeats——与工具同一代码路径）
 *   roleflow 存储      ~/.dsh/storages/roleflow_role/（decisions 等表；缺目录 = 空队列）
 *   目标树             content-company-ledger-memory/goals/g*.md（卡片文件本身，不读 INDEX 缓存）
 *   台账               content-company-ledger-memory/LEDGER.md（最后一条 = 当前焦点）
 *   git / 测试         execSync 现场跑（测试 0.4s，直接 live）
 *
 * 用法：node board/build.mjs [--no-tests] [--out board/board.html]
 * 产物：board/board.html（给人看）＋ board/snapshot.json（给将来 A 版面板复用）
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const PROJ = '/Users/wingzb/deepseek-harness/content-company';
const MEM = path.join(PROJ, 'content-company-ledger-memory');
const HOME = process.env.HOME || '/Users/wingzb';
const TF_BACKLOG = path.join(HOME, '.dsh/teamflow/ws-content-company-fb770417/backlog');
const CC_STORE = path.join(HOME, '.dsh/storages/content_company');
const RF_STORE = path.join(HOME, '.dsh/storages/roleflow_role');
const WORKS_ROOT = path.join(HOME, 'deepseek-harness/works');
const PLUGIN_TOOLS = path.join(HOME, '.dsh/profiles/desktop/node_modules/content-company/lib/tools.js');

const SKIP_TESTS = process.argv.includes('--no-tests');
const outIdx = process.argv.indexOf('--out');
const OUT_HTML = outIdx > -1 ? process.argv[outIdx + 1] : path.join(PROJ, 'board/board.html');
const OUT_SNAP = path.join(PROJ, 'board/snapshot.json');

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
const nowMs = Date.now();
function dur(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m} 分`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} 小时`;
  const d = Math.floor(h / 24);
  return d < 30 ? `${d} 天` : `${Math.floor(d / 30)} 个月`;
}
const iso = (s) => (s ? new Date(s) : null);
const fmtDate = (s) => { const d = iso(s); return d ? `${d.getMonth() + 1}/${d.getDate()}` : ''; };
const fmtDateTime = (s) => { const d = iso(s); return d ? d.toLocaleString('zh-CN', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; };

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
  const tasks = tfRecords(path.join(TF_BACKLOG, 'tasks.json'), 'tasks');
  const bugs = tfRecords(path.join(TF_BACKLOG, 'bugs.json'), 'bugs');
  const reqs = tfRecords(path.join(TF_BACKLOG, 'requirements.json'), 'requirements');
  return { tasks, bugs, reqs, root: TF_BACKLOG };
}

async function collectCompany() {
  const works = listJsonDir(path.join(CC_STORE, 'works')).map((j) => j.record || j);
  const stageLog = listJsonDir(path.join(CC_STORE, 'stage_log')).map((j) => j.record || j)
    .sort((a, b) => (iso(b.at)?.getTime() || 0) - (iso(a.at)?.getTime() || 0));
  const handoffs = listJsonDir(path.join(CC_STORE, 'handoffs')).map((j) => j.record || j)
    .sort((a, b) => (iso(b.dispatchedAt)?.getTime() || 0) - (iso(a.dispatchedAt)?.getTime() || 0));
  let plugin = null, seatErr = null;
  try {
    plugin = await import(pathToFileURL(PLUGIN_TOOLS).href);
    // 席位定义在项目 seats/（loadSeats 的口径）；storages/seats 是运行态（{version,record} 包装，
    // 带 status/currentWork/stuckAtGate）——两边按 slug 合并，与 company_status 同构。
    const seatsDir = path.join(PROJ, 'seats');
    const r = plugin.loadSeats(seatsDir);
    const defs = (r && r.seats) || [];
    seatErr = (r && r.errors) || [];
    const stateBySlug = new Map(listJsonDir(path.join(CC_STORE, 'seats')).map((j) => j.record || j).filter((s) => s && s.slug).map((s) => [s.slug, s]));
    const seats = defs.map((d) => {
      const st = stateBySlug.get(d.slug) || {};
      return { ...d, status: st.status || 'idle', currentWork: st.currentWork || null, stuckAtGate: st.stuckAtGate || null, lastActivityAt: st.updatedAt || null };
    });
    return { works, stageLog, handoffs, seats, seatErr, LINE_STAGES: plugin.LINE_STAGES, STAGE_REQUIREMENTS: plugin.STAGE_REQUIREMENTS, libOk: true };
  } catch (e) {
    return { works, stageLog, handoffs, seats: [], seatErr: [String(e.message)], LINE_STAGES: null, STAGE_REQUIREMENTS: null, libOk: false, libErr: String(e.message) };
  }
}

function collectRoleflow() {
  const decisionsDir = path.join(RF_STORE, 'decisions');
  let decisions = [];
  try { decisions = listJsonDir(decisionsDir).map((j) => j.record || j); } catch { /* 表未建 = 空队列 */ }
  const persons = listJsonDir(path.join(HOME, '.dsh/storages/roleflow_person/persons')).map((j) => j.record || j);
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
      return {
        id: head?.[1] || f.replace('.md', ''),
        status: normGoalStatus(head?.[2]),
        title: title?.[1]?.trim() || '',
        updatedAt: upd?.[1]?.trim() || '',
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
  try {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    entries = lines.map((l, i) => {
      const m = l.match(/^## (\d{4}-\d{2}-\d{2} \d{2}:\d{2}) \[([^\]]+)\] (.+)$/);
      return m ? { line: i + 1, date: m[1], tag: m[2], title: m[3].trim() } : null;
    }).filter(Boolean);
  } catch { /* 台账缺失 */ }
  const manifest = readJsonSafe(path.join(PROJ, '.dsh-ledger.json')) || {};
  const lineCount = (() => { try { return fs.readFileSync(file, 'utf8').split('\n').length; } catch { return 0; } })();
  return { entries, revision: manifest.revision ?? null, lineCount, maxLines: null };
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

function collectTests() {
  if (SKIP_TESTS) return { skipped: true };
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

function pipelineState(work, LINE_STAGES, STAGE_REQUIREMENTS) {
  if (!work || !LINE_STAGES) return null;
  const stages = LINE_STAGES[work.line] || [];
  const cur = work.stage;
  const curIdx = stages.indexOf(cur);
  return stages.map((s, i) => {
    const req = (STAGE_REQUIREMENTS && STAGE_REQUIREMENTS[s]) || {};
    const workDir = path.join(WORKS_ROOT, work.id);
    const inputs = (req.inputs || []).map((p) => ({ pat: p, ok: inputExists(workDir, p) }));
    const state = curIdx < 0 ? 'future' : (i < curIdx ? 'done' : (i === curIdx ? 'current' : 'future'));
    return { stage: s, state, humanRequired: !!req.humanRequired, gate: req.gate || null, inputs, note: req.note || '' };
  });
}

// ---------------------------------------------------------------- 渲染

function renderHtml(snap) {
  const genAt = new Date().toLocaleString('zh-CN', { hour12: false });

  // ---- 区1 总体进度
  const phaseChip = { done: ['已完成', 'ok'], active: ['进行中', 'active'], pending: ['未开工', 'idle'], paused: ['暂停', 'warn'] };
  const roadmapHtml = ROADMAP.map((p) => {
    const [label, cls] = phaseChip[p.status] || ['?', 'idle'];
    return `<div class="phase ${cls}"><div class="phase-head"><b>${esc(p.id)}</b> ${esc(p.name)} <span class="chip ${cls}">${label}</span></div><div class="phase-note">${esc(p.note)}</div></div>`;
  }).join('');
  const goalCount = { active: 0, done: 0, paused: 0, other: 0 };
  for (const g of snap.goals) { if (goalCount[g.status] !== undefined) goalCount[g.status]++; else goalCount.other++; }
  const focus = snap.ledger.entries.length ? snap.ledger.entries[snap.ledger.entries.length - 1] : null;

  // ---- 区2 三线流水线
  const lineBlock = (line, label) => {
    const w = snap.company.works.find((x) => x.line === line);
    const stages = pipelineState(w, snap.company.LINE_STAGES, snap.company.STAGE_REQUIREMENTS) || [];
    if (!w) {
      return `<div class="line"><div class="line-title">${esc(label)} <span class="muted">无登记作品</span></div><div class="stages">${stages.map((s) => `<span class="stage future">${esc(s.stage)}</span>`).join('')}</div></div>`;
    }
    return `<div class="line"><div class="line-title">${esc(label)} · <b>${esc(w.id)}</b> <span class="muted">当前段：${esc(w.stage)}</span></div>
      <div class="stages">${stages.map((s) => {
        const miss = s.inputs.filter((i) => !i.ok);
        const cls = s.state === 'done' ? 'done' : s.state === 'current' ? 'current' : 'future';
        const warn = miss.length ? ` title="前置缺：${esc(miss.map((m) => m.pat).join(', '))}"` : '';
        return `<span class="stage ${cls}${s.humanRequired ? ' gate' : ''}"${warn}>${esc(s.stage)}${s.humanRequired ? '🔒' : ''}</span>`;
      }).join('')}</div>
      <div class="muted small">🔒=人工闸；悬停看前置缺口。作品目录：${esc(WORKS_ROOT)}/${esc(w.id)}</div></div>`;
  };
  const openHandoffs = snap.company.handoffs.filter((h) => !h.completedAt);
  const handoffHtml = openHandoffs.length
    ? openHandoffs.map((h) => `<div class="handoff">⏸ <b>${esc(h.to)}</b> · ${esc(h.work)} · ${esc(h.stage)} · 闸 ${esc(h.gate || '—')} <span class="muted">派于 ${fmtDateTime(h.dispatchedAt)}</span></div>`).join('')
    : '<div class="muted small">无进行中派单</div>';
  // 席位级卡点（运行态）：works 表没登记的线（如视频线 smoke 测试）卡在哪个席位上
  const stuckSeats = snap.company.seats.filter((s) => (s.status && s.status !== 'idle') || s.stuckAtGate);
  const stuckHtml = stuckSeats.length
    ? stuckSeats.map((s) => `<div class="handoff">🛑 <b>${esc(s.name)}</b>（${esc(s.slug)}）· ${esc(s.currentWork || '—')}${s.stuckAtGate ? ` · 闸 ${esc(s.stuckAtGate)}` : ''} · <span class="chip warn">${esc(s.status)}</span></div>`).join('')
    : '';

  // ---- 区3 任务看板
  const card = (t, kind) => {
    const at = t.updatedAt || t.endedAt;
    const dwell = at ? dur(nowMs - iso(at).getTime()) : '—';
    const assign = [t.devAssign && `dev:${t.devAssign}`, t.qaAssign && `qa:${t.qaAssign}`, t.acceptBy && `验收:${t.acceptBy}`].filter(Boolean).join(' · ');
    const usage = t.usage ? ` · token ${esc(JSON.stringify(t.usage))}` : '';
    return `<details class="card ${kind}"><summary><span class="card-title">${esc(t.title)}</span><span class="muted small">#${esc(t.id)}</span></summary>
      <div class="card-body"><div>${esc(assign || '未分派')}${usage}</div>
      <div class="muted small">更新 ${fmtDateTime(at)} · 停留 ${dwell}${t.retries ? ` · 重试 ${t.retries}` : ''}${t.humanIntervention ? ' · ⚠ 需人工介入' : ''}</div>
      ${t.spec ? `<div class="spec">${esc(String(t.spec).slice(0, 400))}${String(t.spec).length > 400 ? '…' : ''}</div>` : ''}</div></details>`;
  };
  const colHtml = (colKey, label, items, kind) => {
    const red = TASK_RED.includes(colKey) || BUG_RED.includes(colKey);
    return `<div class="col${red ? ' red' : ''}"><div class="col-head">${esc(label)} <span class="count">${items.length}</span></div>${items.map((t) => card(t, kind)).join('') || '<div class="muted small empty-col">—</div>'}</div>`;
  };
  const mainTasks = snap.teamflow.tasks.filter((t) => t.type !== 'subtask');
  const subTasks = snap.teamflow.tasks.filter((t) => t.type === 'subtask');
  const SUB_COLS = [...TASK_COLS, { key: 'done', label: '已完成' }]; // 子任务以 done 收尾（与主任务卡的 accepted 不同）
  const boardHtml = TASK_COLS.map((c) => colHtml(c.key, c.label, mainTasks.filter((t) => t.status === c.key), 'task')).join('')
    + colHtml('__red', '打回/需人工', mainTasks.filter((t) => TASK_RED.includes(t.status)), 'task');
  const subBoardHtml = SUB_COLS.map((c) => colHtml(c.key, c.label, subTasks.filter((t) => t.status === c.key), 'sub')).join('')
    + colHtml('__red', '打回/需人工', subTasks.filter((t) => TASK_RED.includes(t.status)), 'sub');
  const bugBoardHtml = BUG_COLS.map((c) => colHtml(c.key, c.label, snap.teamflow.bugs.filter((t) => t.status === c.key), 'bug')).join('')
    + colHtml('__red', '需人工/重开', snap.teamflow.bugs.filter((t) => BUG_RED.includes(t.status)), 'bug');
  const reqBand = snap.teamflow.reqs.map((r) => `<span class="chip ${r.status === 'accepted' ? 'ok' : 'active'}">${esc(r.id)} ${esc(r.status)}</span>`).join(' ');

  // ---- 区4 等待与阻塞
  const decHtml = snap.roleflow.decisions.length
    ? snap.roleflow.decisions.map((d) => `<div class="wait-item">❓ <b>${esc(d.id)}</b> · 问 ${esc((d.askedFill && d.askedFill.humanId) || '?')} · ${esc(d.to || '')} <span class="muted">悬 ${dur(nowMs - (iso(d.createdAt)?.getTime() || nowMs))}</span></div>`).join('')
    : `<div class="muted small">无待拍板决策（roleflow decisions 表${snap.roleflow.decisionsTableExists ? '为空' : '未建'}）。</div>`;
  const gateRows = [];
  for (const w of snap.company.works) {
    const stages = pipelineState(w, snap.company.LINE_STAGES, snap.company.STAGE_REQUIREMENTS) || [];
    for (const s of stages.filter((x) => x.humanRequired)) {
      const miss = s.inputs.filter((i) => !i.ok);
      gateRows.push(`<div class="gate-row"><b>${esc(w.id)}</b> · ${esc(s.stage)}${s.gate ? ` (${esc(s.gate)})` : ''} ${miss.length ? `<span class="chip warn">前置缺 ${esc(miss.map((m) => m.pat).join(', '))}</span>` : '<span class="chip ok">前置齐</span>'}<div class="muted small">${esc(s.note)}</div></div>`);
    }
  }
  const waitHtml = snap.waiting.map((it) => {
    const sinceDays = it.since ? dur(nowMs - iso(it.since).getTime()) : '—';
    return `<div class="wait-item">⏳ ${esc(it.what)}<div class="muted small">等${esc(it.waiter)} · 已 ${sinceDays} · 出处：${esc(it.from)}</div></div>`;
  }).join('') || '<div class="muted small">等待清单为空</div>';

  // ---- 区5 活动流＋健康度
  const events = [];
  for (const s of snap.company.stageLog.slice(0, 14)) events.push({ t: iso(s.at)?.getTime() || 0, icon: '📌', html: `<b>${esc(s.work)}</b> · ${esc(s.event)}${s.seat ? ` · ${esc(s.seat)}` : ''}${s.reason ? ` · ${esc(String(s.reason).slice(0, 60))}` : ''} <span class="muted">${fmtDateTime(s.at)}</span>` });
  for (const c of snap.git.commits.slice(0, 8)) events.push({ t: 0, icon: '⚙', html: `<code>${esc(c.hash)}</code> ${esc(c.subject)} <span class="muted">${esc(c.date)}</span>`, raw: c.date });
  for (const e of snap.ledger.entries.slice(-6)) events.push({ t: 0, icon: '📒', html: `台账 <span class="muted">${esc(e.date)}</span> [${esc(e.tag)}] ${esc(e.title)}` });
  const health = snap.health;
  const testChip = health.tests.skipped ? '<span class="chip idle">测试未跑</span>'
    : health.tests.fail ? `<span class="chip warn">测试 ${health.tests.pass}/${health.tests.tests} 过</span>`
    : `<span class="chip ok">测试 ${health.tests.pass}/${health.tests.tests} 全绿</span>`;
  const gitChip = health.git.ahead === null ? '<span class="chip idle">git 不可读</span>'
    : `<span class="chip ${health.git.dirty ? 'warn' : 'ok'}">工作区${health.git.dirty ? `脏 ${health.git.dirty} 处` : '干净'}</span> <span class="chip active">ahead ${health.git.ahead}${health.git.behind ? ` · behind ${health.git.behind}` : ''}</span>`;
  const ledgerChip = health.ledger.revision === null ? '<span class="chip idle">台账不可读</span>'
    : `<span class="chip ${health.ledger.lineCount >= 280 ? 'warn' : 'ok'}">台账 rev${health.ledger.revision} · ${health.ledger.lineCount} 行</span>`;

  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>content-company 进度看板</title>
<style>
:root{--bg:#0f1115;--panel:#171a21;--line:#262b36;--tx:#d7dce4;--mut:#8a93a3;--ok:#3fb96f;--act:#4d9fec;--warn:#e0a63f;--red:#e05c5c;--idle:#565e6c}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:14px/1.55 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:1440px;margin:0 auto;padding:18px}
header{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px}
h1{font-size:19px;margin:0}h2{font-size:14px;margin:0 0 8px;color:var(--mut);font-weight:600}
.muted{color:var(--mut)}.small{font-size:12px}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:12px}
.chip{display:inline-block;padding:1px 8px;border-radius:999px;font-size:12px;border:1px solid var(--line)}
.chip.ok{color:var(--ok);border-color:var(--ok)}.chip.active{color:var(--act);border-color:var(--act)}
.chip.warn{color:var(--warn);border-color:var(--warn)}.chip.idle{color:var(--idle)}
.grid3{display:grid;grid-template-columns:300px 1fr 330px;gap:12px;align-items:start}
@media(max-width:1100px){.grid3{grid-template-columns:1fr}}
/* 区1 */
.phases{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
@media(max-width:900px){.phases{grid-template-columns:repeat(2,1fr)}}
.phase{border:1px solid var(--line);border-radius:8px;padding:8px 10px}
.phase.active{border-color:var(--act)}.phase.done{opacity:.85}.phase-note{color:var(--mut);font-size:12px;margin-top:4px}
.focus{margin-top:10px;padding:8px 10px;border-left:3px solid var(--act);background:#1b212c;border-radius:0 8px 8px 0}
/* 区2 */
.line{margin-bottom:12px}.line-title{margin-bottom:6px}
.stages{display:flex;flex-wrap:wrap;gap:4px}
.stage{padding:2px 8px;border-radius:6px;font-size:12px;border:1px solid var(--line);color:var(--idle)}
.stage.done{color:var(--ok);border-color:var(--ok)}.stage.current{color:#fff;background:var(--act);border-color:var(--act)}
.stage.gate{border-style:dashed}
.handoff{padding:6px 8px;border:1px dashed var(--warn);border-radius:6px;margin-top:6px;font-size:13px}
/* 区3 */
.board{display:grid;grid-template-columns:repeat(7,minmax(120px,1fr));gap:8px;overflow-x:auto}
.col{background:#12151b;border:1px solid var(--line);border-radius:8px;padding:6px;min-height:90px}
.col.red{border-color:var(--red)}.col-head{font-size:12px;color:var(--mut);margin-bottom:6px;display:flex;justify-content:space-between}
.count{background:#232a36;border-radius:999px;padding:0 7px}
.card{background:#1b2029;border:1px solid var(--line);border-radius:6px;padding:6px 8px;margin-bottom:6px;font-size:12px}
.card summary{cursor:pointer}.card-title{display:block}
.card-body{margin-top:6px;border-top:1px dashed var(--line);padding-top:6px}
.spec{color:var(--mut);margin-top:4px;white-space:pre-wrap}
.empty-col{padding:8px 4px}
.bugdot{color:var(--warn)}
/* 区4 */
.wait-item{padding:7px 8px;border:1px solid var(--line);border-radius:6px;margin-bottom:6px;font-size:13px}
.gate-row{padding:6px 0;border-bottom:1px dashed var(--line);font-size:13px}
/* 区5 */
.tl{max-height:260px;overflow-y:auto}.tl-item{padding:4px 0;border-bottom:1px dashed var(--line);font-size:13px}
.health{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}
footer{color:var(--mut);font-size:12px;margin-top:10px}
code{background:#232a36;padding:0 4px;border-radius:4px}
</style></head><body><div class="wrap">
<header><h1>content-company · 进度看板</h1><span class="muted small">生成于 ${genAt} · 数据全部从落盘聚合 · 重建：node board/build.mjs</span></header>

<div class="panel"><h2>区1 · 总体进度</h2>
<div class="phases">${roadmapHtml}</div>
${focus ? `<div class="focus"><b>当前焦点</b>（台账最后一条 · ${esc(focus.date)}）：${esc(focus.title)}</div>` : ''}
<div class="small muted" style="margin-top:8px">目标树：active ${goalCount.active} · done ${goalCount.done} · paused ${goalCount.paused}${goalCount.other ? ` · 其他 ${goalCount.other}` : ''}（卡片共 ${snap.goals.length} 张）</div>
</div>

<div class="grid3">
<div class="panel"><h2>区2 · 三线流水线</h2>
${lineBlock('novel', '网文线（九段）')}
${lineBlock('video', '视频线（画布十态）')}
${stuckHtml}
<div class="line"><div class="line-title">漫画线 <span class="muted">未开工</span></div><div class="muted small">先决：T2 数据回流拍板悬＋feat/comic-line 分支未建（见区4 等待清单）</div></div>
<h2 style="margin-top:12px">进行中派单（open handoffs）</h2>${handoffHtml}
</div>

<div class="panel"><h2>区3 · 任务看板</h2>
<div class="small muted" style="margin-bottom:6px">需求：${reqBand || '无'}</div>
<div class="board">${boardHtml}</div>
<h2 style="margin-top:12px">子任务</h2>
<div class="board">${subBoardHtml}</div>
<h2 style="margin-top:12px">缺陷线</h2>
<div class="board">${bugBoardHtml}</div>
</div>

<div class="panel"><h2>区4 · 等待与阻塞</h2>
<div class="small muted">待拍板决策（roleflow）</div>${decHtml}
<div class="small muted" style="margin-top:10px">人工闸 · 前置对照（期望 vs 实际落盘）</div>${gateRows.join('') || '<div class="muted small">无人工闸阶段</div>'}
<div class="small muted" style="margin-top:10px">外部等待清单（人工维护，带出处）</div>${waitHtml}
</div>
</div>

<div class="panel"><h2>区5 · 活动流＋健康度</h2>
<div class="health">${testChip} ${gitChip} ${ledgerChip} <span class="chip ${openHandoffs.length ? 'warn' : 'ok'}">open 派单 ${openHandoffs.length}</span> <span class="chip ${snap.waiting.length ? 'warn' : 'ok'}">外部等待 ${snap.waiting.length}</span></div>
<div class="tl">${events.map((e) => `<div class="tl-item">${e.icon} ${e.html}</div>`).join('')}</div>
</div>

<footer>单一事实源：teamflow backlog／content_company 存储／roleflow 存储／目标树卡片／LEDGER.md／git／测试现场跑。唯一手维文件 board/waiting.json。路线图骨架静态（计划本体），完成状态注出处。</footer>
</div></body></html>`;
}

// ---------------------------------------------------------------- 主流程

async function main() {
  const [teamflow, company, roleflow, goals, ledger, git, waiting] = await Promise.all([
    Promise.resolve(collectTeamflow()), collectCompany(), Promise.resolve(collectRoleflow()),
    Promise.resolve(collectGoals()), Promise.resolve(collectLedger()), Promise.resolve(collectGit()),
    Promise.resolve(collectWaiting()),
  ]);
  const tests = collectTests();
  const health = { tests, git, ledger };

  const snap = {
    generatedAt: new Date().toISOString(),
    teamflow, company: { ...company, seatErrCount: company.seatErr.length }, roleflow, goals, ledger, git, waiting, health, roadmap: ROADMAP,
  };
  fs.mkdirSync(path.dirname(OUT_SNAP), { recursive: true });
  fs.writeFileSync(OUT_SNAP, JSON.stringify(snap, null, 1));
  fs.writeFileSync(OUT_HTML, renderHtml(snap));
  console.log(`[board] snapshot → ${OUT_SNAP}`);
  console.log(`[board] html     → ${OUT_HTML}`);
  console.log(`[board] works=${company.works.length} tasks=${teamflow.tasks.length} bugs=${teamflow.bugs.length} decisions=${roleflow.decisions.length} goals=${goals.length} tests=${tests.skipped ? 'skip' : `${tests.pass}/${tests.tests}`}`);
  if (!company.libOk) console.log(`[board] ⚠ 插件 lib 导入失败：${company.libErr}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
