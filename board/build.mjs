#!/usr/bin/env node
/**
 * board/build.mjs — 进度看板构建器（B 版：静态快照）
 *
 * 单一事实源纪律：看板所有数字都从**落盘状态聚合**而来，不手抄。
 * 唯一手维文件是 board/waiting.json（外部等待清单——它的本体就是「人账」，
 * 每条带 from 出处）。其余全部自动：刷新 = 重跑本脚本。
 *
 * 采集逻辑与 A 版宿主路由 /api/content-company/progress 共用
 * lib/progress-snapshot.mjs（同一份代码路径）；本文件只负责渲染与落盘。
 *
 * 用法：node board/build.mjs [--no-tests] [--out board/board.html]
 * 产物：board/board.html（给人看）＋ board/snapshot.json（给 A 版面板复用）
 */

import path from 'node:path';
import fs from 'node:fs';
import {
  collectSnapshot, pipelineState, ROADMAP, TASK_COLS, TASK_RED, BUG_COLS, BUG_RED,
  esc, dur, iso, fmtDateTime, WORKS_ROOT,
} from '../lib/progress-snapshot.mjs';

const PROJ = '/Users/wingzb/deepseek-harness/content-company';

const SKIP_TESTS = process.argv.includes('--no-tests');
const outIdx = process.argv.indexOf('--out');
const OUT_HTML = outIdx > -1 ? process.argv[outIdx + 1] : path.join(PROJ, 'board/board.html');
const OUT_SNAP = path.join(PROJ, 'board/snapshot.json');

const nowMs = Date.now();

// ---------------------------------------------------------------- 渲染

function renderHtml(snap) {
  const genAt = new Date().toLocaleString('zh-CN', { hour12: false });

  // ---- 区1 总体进度
  const phaseChip = { done: ['已完成', 'ok'], active: ['进行中', 'active'], pending: ['未开工', 'idle'], paused: ['暂停', 'warn'] };
  const stChip = (s) => phaseChip[s === 'done' || s === 'accepted' || s === 'closed' ? 'done' : (s === 'running' ? 'active' : (s === 'pending' ? 'pending' : 'paused'))] || ['?', 'idle'];
  const roadmapHtml = (snap.roadmapTree || []).map((p) => {
    const [label, cls] = phaseChip[p.status] || ['?', 'idle'];
    const items = (p.items || []).map((it) => {
      const [il, ic] = stChip(it.status);
      if (!(it.tasks || []).length) {
        return it.source
          ? `<div class="tree-item-static"><b>${esc(it.reqId)}</b> ${esc(it.title)} <span class="chip ${ic}">${il}</span> <span class="tree-src">${esc(it.source)}</span></div>`
          : `<div class="tree-item-static"><b>${esc(it.reqId)}</b> ${esc(it.title)} <span class="chip ${ic}">${il}</span> <span class="tree-src">无任务</span></div>`;
      }
      const tks = it.tasks.map((tk) => {
        const [tl, tc] = stChip(tk.status);
        return `<div class="tree-task${tk.type === 'subtask' ? ' is-sub' : ''}">${tk.type === 'subtask' ? '└ ' : ''}<b>${esc(tk.id)}</b> ${esc(tk.title)} <span class="chip ${tc}">${tl}</span></div>`;
      }).join('');
      return `<details class="phase-item"><summary><b>${esc(it.reqId)}</b> ${esc(it.title)} <span class="chip ${ic}">${il}</span> <span class="tree-count">任务 ${it.done}/${it.total}</span></summary>${tks}</details>`;
    }).join('');
    const count = (p.items || []).length ? `<span class="tree-count">子项 ${p.doneItems}/${p.items.length} 完成</span>` : '<span class="tree-count">无 teamflow 记录</span>';
    return `<details class="phase ${cls}"${p.status === 'active' ? ' open' : ''}><summary class="phase-head"><b>${esc(p.id)}</b> ${esc(p.name)} <span class="chip ${cls}">${label}</span> ${count}</summary><div class="phase-note">${esc(p.note || '')}</div>${items || '<div class="phase-note">本阶段无子项记录</div>'}</details>`;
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
.phases{display:flex;flex-direction:column;gap:8px}
.phase{border:1px solid var(--line);border-radius:8px;padding:8px 10px}
.phase>summary,.phase-item>summary{cursor:pointer;list-style:none}
.phase>summary::-webkit-details-marker,.phase-item>summary::-webkit-details-marker{display:none}
.phase.active{border-color:var(--act)}.phase.done{opacity:.85}.phase-note{color:var(--mut);font-size:12px;margin-top:4px}
.phase-item{border-top:1px dashed var(--line);margin-top:6px;padding-top:6px;font-size:13px}
.phase-item[open]>summary{margin-bottom:4px}
.tree-task{color:var(--mut);font-size:12px;overflow:hidden;padding:2px 0 2px 14px;text-overflow:ellipsis;white-space:nowrap}
.tree-task.is-sub{opacity:.85;padding-left:28px}
.tree-count{color:var(--mut);font-size:12px;margin-left:6px}
.tree-item-static{padding:3px 0 3px 6px;font-size:13px}
.tree-src{color:var(--mut);font-size:12px;margin-left:6px}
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

<footer>单一事实源：teamflow backlog／content_company 存储／roleflow 存储／目标树卡片／LEDGER.md／git／测试现场跑。唯一手维文件 board/waiting.json。路线图骨架静态（计划本体），完成状态注出处；阶段↔需求归属手维护（progress-snapshot.mjs PHASE_MEMBERS），点阶段/子项逐级展开。</footer>
</div></body></html>`;
}

// ---------------------------------------------------------------- 主流程

async function main() {
  const snap = await collectSnapshot({ withTests: !SKIP_TESTS });
  fs.mkdirSync(path.dirname(OUT_SNAP), { recursive: true });
  fs.writeFileSync(OUT_SNAP, JSON.stringify(snap, null, 1));
  fs.writeFileSync(OUT_HTML, renderHtml(snap));
  const { company, teamflow, roleflow, goals, health } = snap;
  console.log(`[board] snapshot → ${OUT_SNAP}`);
  console.log(`[board] html     → ${OUT_HTML}`);
  console.log(`[board] works=${company.works.length} tasks=${teamflow.tasks.length} bugs=${teamflow.bugs.length} decisions=${roleflow.decisions.length} goals=${goals.length} tests=${health.tests.skipped ? 'skip' : `${health.tests.pass}/${health.tests.tests}`}`);
  if (!company.libOk) console.log(`[board] ⚠ 插件 lib 导入失败：${company.libErr}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
