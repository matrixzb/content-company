// ⚠️ 2026-12-15：本文件已整体内联进 client/panel.js（宿主 ModuleLoader 不解析相对路径 require），
// 运行时以 panel.js 内联版为准；本文件留档与契约测试，改动须同步 panel.js。
/*
 * views/gates.js — 闸面板（待人工闸列表 + 单条/批量批准）
 * 契约（名字不许改，实现在 p0-lib）：
 *   GET  /api/content-company/gates           → {ok:true, value:{gates:[…]}}
 *   POST /api/content-company/gates/approve   → body {items:[…], reason, actor, on_behalf_of, session_key}
 *                                              （后两个是裁定 D17 的署名双键，见 docs/ATTRIBUTION-V0.md）
 * 路由未上线时：显示 missing-route:<路由名>，绝不本地落盘、绝不伪造成功。
 * 闸 id 用 lib/tools.js 的字面值（12 道），label 由 ui.GATE_LABELS 提供。
 */
(function (root) {
  'use strict';

  function create(ui) {
    const { React, h, NS, t, call, callGet, report, toast, dash, age, GATE_LABELS } = ui;
  const [rows, setRows] = React.useState(null);
  const [note, setNote] = React.useState(null);
  const [picked, setPicked] = React.useState(() => new Set());
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    callGet('gates').then((value) => {
      if (!alive) return;
      setRows(Array.isArray(value) ? value : ((value && value.gates) || []));
    }).catch((e) => {
      if (!alive) return;
      setRows([]);
      setNote(e.message);           // 形如 missing-route:gates (…)
      report('gates:missing-route', e.message);
    });
    return () => { alive = false; };
  }, []);

  const gateId = (g) => g.gate || g.id || g.gateId || 'unknown';
  const keyOf = (g, i) => `${g.work || '?'}|${g.stage || '?'}|${gateId(g)}|${i}`;
  const toggle = (k) => setPicked((prev) => {
    const next = new Set(prev);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });

  // 单条与批量走同一路由，差别只在 items 长度
  function approve(list) {
    if (busy || list.length === 0) return;
    setBusy(true);
    call('gates/approve', {
      items: list.map((g) => ({
        work: g.work, stage: g.stage, gate: gateId(g),
        unit: g.unit, seat: g.seat, gateAt: g.at || g.gateAt,
      })),
      reason: 'approved from panel', actor: 'panel',
    }).then((value) => {
      // 路由逐条返回 approved / refused（HTTP 仍 200）。只看请求成不成功就报「已批准」
      // 会把被拒的条目显示成过闸——refused 非空必须显式显示，不刷成功 toast。
      const approved = (value && value.approved) || [];
      const refused = (value && value.refused) || [];
      if (refused.length) {
        setNote(`${t('gateRefused')}：${refused.map((r) => `${r.gate || '?'}（${r.reason}）`).join('；')}`);
        toast(`${t('gateRefused')} × ${refused.length}`, 'error');
        report('gates/approve:refused', JSON.stringify(refused));
      } else {
        setNote(null);
        toast(`${t('approve')} × ${approved.length || list.length} ok`, 'ok');
      }
      setPicked(new Set());
      setRows(null);
    }).catch((e) => {
      // 失败只提示：不写本地状态、不把闸标成已批准。
      // 别一律写成 missing-route——路由在但拒收时，那个标签会把人引去查错地方。
      setNote(`POST gates/approve · ${e.message}`);
      toast(`gates/approve · ${e.message}`, 'error');
      report('gates/approve:fail', e.message);
    }).finally(() => setBusy(false));
  }

  function row(g, i) {
    const id = gateId(g);
    const k = keyOf(g, i);
    return h('li', { key: k, className: `${NS}-gate-row` },
      h('label', { className: `${NS}-gate-pick` },
        h('input', { type: 'checkbox', checked: picked.has(k), onChange: () => toggle(k) })),
      h('span', { className: `${NS}-gate-id`, title: id }, `${id} · ${(GATE_LABELS || {})[id] || id}`),
      h('span', null, `${t('gateWork')}: ${dash(g.work)}${g.unit ? ` / ${g.unit}` : ''}`),
      h('span', null, `${t('gateStage')}: ${dash(g.stage)}`),
      h('span', { className: `${NS}-muted` }, `${t('gateReason')}: ${dash(g.reason || g.note)}`),
      h('span', { className: `${NS}-muted`, title: dash(g.at || g.gateAt) },
        `${t('gateAt')}: ${(age(g.at || g.gateAt) || dash(g.at || g.gateAt))}`),
      h('button', { className: `${NS}-approve`, disabled: busy, onClick: () => approve([g]) }, t('approve')));
  }

  return {
    id: 'gates',
    render() {
      const list = rows || [];
      const selected = list.filter((g, i) => picked.has(keyOf(g, i)));
      return h('div', { className: `${NS}-gates` },
        h('h3', null, `${t('gatesTitle')} (${list.length})`),
        h('p', { className: `${NS}-muted` }, t('gateHint')),
        note ? h('p', { className: `${NS}-error` }, `${t('missingRouteLabel')}: ${note}`) : null,
        rows === null
          ? h('p', null, t('loading'))
          : list.length === 0
            ? h('p', { className: `${NS}-empty` }, t('noGates'))
            : h('ul', { className: `${NS}-gate-list` }, list.map(row)),
        list.length
          ? h('div', { className: `${NS}-gate-actions` },
            h('button', {
              className: `${NS}-approve`, disabled: busy || selected.length === 0,
              onClick: () => approve(selected),
            }, t('approveSelected').replace('{n}', String(selected.length))),
            busy ? h('span', { className: `${NS}-muted` }, t('gateBusy')) : null,
            h('span', { className: `${NS}-muted` }, `${t('gateRoute')}: POST /api/content-company/gates/approve`))
          : null);
    },
    };
  }

  // 与 seats.js/tree.js/focus.js 同一装配约定：全局注册表优先，module.exports 兜底
  const reg = (root.__DSH_CC_VIEWS__ = root.__DSH_CC_VIEWS__ || {});
  reg.gates = create;
  try {
    if (typeof module === 'object' && module && module.exports) module.exports = create;
  } catch { /* ignore */ }
}(typeof window !== 'undefined' ? window : globalThis));
