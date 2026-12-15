// ⚠️ 2026-12-15：本文件已整体内联进 client/panel.js（宿主 ModuleLoader 不解析相对路径 require），
// 运行时以 panel.js 内联版为准；本文件留档与契约测试，改动须同步 panel.js。
/*
 * views/costs.js — 花费面板（占位优先）
 * 契约（名字不许改，实现在 p0-lib）：
 *   GET /api/content-company/costs → {ok:true, value:{available:false, note}}  ← 当前形态
 *                                    {ok:true, value:{available:true, items:[{scope,tokens,usd,at}]}}
 * available:false → 显示「暂无花费流水」+ 后端 note；绝不自己编数字。
 * 路由未上线 → missing-route:costs（由 ui.callGet 抛出，这里原样显示）。
 */
(function (root) {
  'use strict';

  function create(ui) {
    const { React, h, NS, t, callGet, report, dash, chip } = ui;
  const [data, setData] = React.useState(null);
  const [note, setNote] = React.useState(null);

  React.useEffect(() => {
    let alive = true;
    callGet('costs').then((value) => {
      if (!alive) return;
      setData(value && typeof value === 'object' ? value : { available: false, note: null });
    }).catch((e) => {
      if (!alive) return;
      setData(null);
      setNote(e.message);            // missing-route:costs (…)
      report('costs:missing-route', e.message);
    });
    return () => { alive = false; };
  }, []);

  function unavailable(why) {
    return h('div', { className: `${NS}-costs-empty` },
      h('p', { className: `${NS}-empty` }, t('costsUnavailable')),
      h('p', { className: `${NS}-muted` }, t('costsUnavailableDetail')),
      why ? h('p', { className: `${NS}-muted` }, `${t('costsUnavailableNote')}: ${why}`) : null);
  }

  return {
    id: 'costs',
    render() {
      if (note) return h('div', { className: `${NS}-costs` },
        h('h3', null, t('costsTitle')),
        h('p', { className: `${NS}-error` }, `${t('missingRouteLabel')}: ${note}`),
        unavailable(null));
      if (data === null) return h('div', { className: `${NS}-costs` },
        h('h3', null, t('costsTitle')), h('p', null, t('loading')));
      if (data.available !== true) return h('div', { className: `${NS}-costs` },
        h('h3', null, t('costsTitle')), unavailable(dash(data.note)));

      // available:true 才走表格；缺字段一律 dash()，不补 0
      const items = Array.isArray(data.items) ? data.items : [];
      if (items.length === 0) return h('div', { className: `${NS}-costs` },
        h('h3', null, t('costsTitle')), unavailable(t('noGates')));
      return h('div', { className: `${NS}-costs` },
        h('h3', null, `${t('costsTitle')} (${items.length})`),
        h('table', { className: `${NS}-cost-table` },
          h('thead', null, h('tr', null,
            h('th', null, t('costsScope')), h('th', null, t('costsTokens')),
            h('th', null, t('costsUsd')), h('th', null, t('costsAt')))),
          h('tbody', null, items.map((c, i) => h('tr', { key: i },
            h('td', null, dash(c.scope || c.work || c.unit)),
            h('td', null, dash(c.tokens)),
            h('td', null, dash(c.usd)),
            h('td', { title: dash(c.at) }, dash(c.at))))),
        ),
        h('p', { className: `${NS}-muted` }, chip(t('costsAt'), 'GET /api/content-company/costs')));
    },
    };
  }

  // 装配约定同 seats.js：全局注册表优先，module.exports 兜底
  const reg = (root.__DSH_CC_VIEWS__ = root.__DSH_CC_VIEWS__ || {});
  reg.costs = create;
  try {
    if (typeof module === 'object' && module && module.exports) module.exports = create;
  } catch { /* ignore */ }
}(typeof window !== 'undefined' ? window : globalThis));
