// ⚠️ 2026-12-15：本文件已整体内联进 client/panel.js（宿主 ModuleLoader 不解析相对路径 require），
// 运行时以 panel.js 内联版为准；本文件留档与契约测试，改动须同步 panel.js。
/**
 * 工作台 A · 视图 2「拆解树」（PLAN §三② / §四 B2：作品 → 阶段 → 席位 → 产物路径）
 * 主数据源：POST /api/content-company/tree（lead 已裁决给 p0-lib，档位②）
 *   期望回执：{works:[{work,line,units:[{unit,stage,handoffs:[{stage,seat,status,inputs,outputs,gateId,dispatchedAt,completedAt}]}]}]}
 * 兜底数据源：POST /state 的 works[]（只有 work/stage/line/handoffs 计数）→ 渲染到「阶段」层，
 *   并明确标出「更细的 unit/产物路径 等待 /tree」。产物路径绝不猜、绝不编。
 */
(function (root) {
  'use strict';

  function create(ui) {
    const { React, h, NS, t, call, report } = ui;
    const [tree, setTree] = React.useState(null);
    const [treeError, setTreeError] = React.useState(null);
    const [open, setOpen] = React.useState({});
    const [tick, setTick] = React.useState(0);

    React.useEffect(() => {
      let alive = true;
      call('tree', {}).then((v) => { if (alive) { setTree(v); setTreeError(null); } })
        .catch((e) => {
          if (!alive) return;
          setTreeError(e.message);
          report('missing-route:tree', e.message);
        });
      return () => { alive = false; };
    }, [tick]);

    const toggle = (key) => setOpen((o) => ({ ...o, [key]: !o[key] }));

    const row = (label, value, cls) => (value
      ? h('div', { className: `${NS}-kv ${cls || ''}` }, h('span', null, label), h('code', null, String(value)))
      : null);

    function Handoff(ho, key) {
      return h('div', { key, className: `${NS}-handoff` },
        h('span', { className: `${NS}-badge` }, ho.stage || '—'),
        h('span', null, ho.seat || '—'),
        h('span', { className: `${NS}-muted` }, ho.status || 'open'),
        (ho.outputs || []).length
          ? h('div', { className: `${NS}-paths` }, ho.outputs.map((p) => h('code', { key: p }, p)))
          : h('span', { className: `${NS}-muted` }, t('noOutputs')),
        (ho.inputs || []).length ? row(t('missing'), (ho.inputs || []).join(', '), 'is-warn') : null);
    }

    function fromTree(data) {
      return (data.works || []).map((w) => {
        const wk = `w:${w.work}`;
        return h('details', { key: wk, open: open[wk] !== false, className: `${NS}-node` },
          h('summary', { onClick: () => toggle(wk) },
            h('b', null, w.work), h('span', { className: `${NS}-muted` }, `${w.line || '—'} · ${t('units')}: ${(w.units || []).length}`)),
          (w.units || []).map((u) => {
            const uk = `${wk}/u:${u.unit}`;
            return h('details', { key: uk, open: open[uk] !== false, className: `${NS}-node is-unit` },
              h('summary', { onClick: () => toggle(uk) }, h('b', null, u.unit || '—'), h('span', { className: `${NS}-muted` }, u.stage || '')),
              (u.handoffs || []).length
                ? h('div', { className: `${NS}-kids` }, u.handoffs.map((ho, i) => Handoff(ho, `${uk}/${ho.stage}#${i}`)))
                : h('p', { className: `${NS}-muted` }, t('noHandoffs'))));
        }));
      });
    }

    // 兜底：/tree 缺失时用 state.works → 只展开到「阶段 + 本阶段席位」
    function fromState(state) {
      return (state.works || []).map((w) => {
        const wk = `w:${w.work}`;
        const stages = ui.lineStages(w.line, w.stage);
        return h('details', { key: wk, open: open[wk] !== false, className: `${NS}-node` },
          h('summary', { onClick: () => toggle(wk) },
            h('b', null, w.work), h('span', { className: `${NS}-badge` }, w.stage),
            h('span', { className: `${NS}-muted` }, `${t('handoffs')}: ${w.handoffs ?? 0}`)),
          h('div', { className: `${NS}-kids` }, stages.map((s) => {
            const seats = (state.seats || []).filter((x) => x.stage === s);
            return h('div', { key: s, className: `${NS}-handoff${s === w.stage ? ' is-now' : ''}` },
              h('span', { className: `${NS}-badge` }, s),
              seats.length
                ? h('span', null, seats.map((x) => `${x.name}(${x.slug})`).join(' / '))
                : h('span', { className: `${NS}-muted` }, t('noSeat')),
              h('span', { className: `${NS}-muted` }, t('pathPending')));
          })));
      });
    }

    function render(props) {
      const body = tree ? fromTree(tree) : fromState(props.state);
      return h('div', { className: `${NS}-view` },
        h('div', { className: `${NS}-actions` },
          h('button', { onClick: () => setTick((n) => n + 1) }, t('retry')),
          treeError
            ? h('span', { className: `${NS}-warn` }, `${t('treeFallback')}: ${treeError}`)
            : h('span', { className: `${NS}-muted` }, t('treeLive'))),
        body.length ? h('div', { className: `${NS}-tree` }, body) : h('p', { className: `${NS}-empty` }, t('noWorks')),
        h('p', { className: `${NS}-foot` },
          `${t('source')}: POST /tree → state.works 兜底 · 产物路径只在 /tree 回执里出现，缺失时标「待接入」`));
    }

    return { id: 'tree', label: () => t('viewTree'), render };
  }

  const reg = (root.__DSH_CC_VIEWS__ = root.__DSH_CC_VIEWS__ || {});
  reg.tree = create;
  try {
    if (typeof module === 'object' && module && module.exports) module.exports = create;
  } catch { /* ignore */ }
}(typeof window !== 'undefined' ? window : globalThis));
