// ⚠️ 2026-12-15：本文件已整体内联进 client/panel.js（宿主 ModuleLoader 不解析相对路径 require），
// 运行时以 panel.js 内联版为准；本文件留档与契约测试，改动须同步 panel.js。
/**
 * 工作台 A · 视图 1「今日焦点」（PLAN §三① / §四 A2-A4）
 * 一屏可扫：当前阶段 + 缺失前置（标红并点名缺什么）+ 待办闸 + 下一步。
 * 数据源：POST /api/content-company/state（company_status 回执）
 *        POST /api/content-company/next（company_next 回执，逐个作品取一次）
 * 本视图只读 + 触发调用，绝不落盘；缺路由就 /diag 回报 missing-route:*。
 * 装配约定见 panel.js 的 loadViews()：全局注册表 __DSH_CC_VIEWS__ 优先，require 兜底。
 */
(function (root) {
  'use strict';

  function create(ui) {
    const { React, h, NS, t, call, report } = ui;

    // 推进/跳过本轮无后端（lead 裁决：budget/advance/stage.skip 本轮不做）
    const pending = (route, ev) => {
      if (ev && ev.preventDefault) ev.preventDefault();
      report(`missing-route:${route}`, 'focus view action clicked but route not implemented');
      ui.toast(`${t('pendingRoute')} → POST ${route}`);
    };

    function NextLine(props) {
      const n = props.next;
      if (!n) return h('p', { className: `${NS}-muted` }, t('loading'));
      if (n.blocked && n.blocked.length) {
        return h('p', { className: `${NS}-missing` },
          `${t('missing')}: ${n.blocked.map((b) => `${b.stage} → ${(b.files || []).join(', ')}`).join(' | ')}`);
      }
      const seats = (n.seats || []).map((s) => s.name || s.slug).join(' / ');
      return h('p', { className: `${NS}-next` },
        h('b', null, t('nextStep')), ': ',
        n.nextStage || n.stage || '—',
        seats ? h('span', { className: `${NS}-muted` }, ` · ${t('seatCanTake')}: ${seats}`) : null,
        n.reason ? h('span', { className: `${NS}-muted` }, ` · ${n.reason}`) : null);
    }

    function render(props) {
      const { state, nextMap } = props;
      const works = state.works || [];
      const gates = works.filter((w) => (w.pendingHumanGates || []).length);

      return h('div', { className: `${NS}-view` },
        h('div', { className: `${NS}-chips` },
          ui.chip(t('works'), state.counts && state.counts.works),
          ui.chip(t('seats'), state.counts && state.counts.seats),
          ui.chip(t('handoffs'), state.counts && state.counts.handoffs),
          ui.chip(t('humanGates'), gates.length),
          ui.costChip(state)),

        works.length === 0
          ? h('p', { className: `${NS}-empty` }, t('noWorks'))
          : h('div', { className: `${NS}-focus-grid` }, works.map((w) => h('article', { key: w.work, className: `${NS}-focus-card` },
            h('div', { className: `${NS}-work-head` },
              h('b', null, w.work),
              h('span', { className: `${NS}-badge` }, `${t('stage')}: ${w.stage}`),
              w.line ? h('span', { className: `${NS}-muted` }, w.line) : null),
            ui.StageBar({ stage: w.stage, line: w.line }),
            NextLine({ next: nextMap[w.work] }),
            (w.missingInputs || []).length
              ? h('p', { className: `${NS}-missing` },
                `${t('missing')}: ${w.missingInputs.map((m) => `${m.stage} → ${(m.files || []).join(', ')}`).join(' | ')}`)
              : null,
            (w.pendingHumanGates || []).length
              ? h('p', { className: `${NS}-gates` }, `${t('humanGates')}: ${w.pendingHumanGates.join(', ')}`)
              : null,
            h('div', { className: `${NS}-actions` },
              h('button', { className: `${NS}-primary`, onClick: (ev) => pending('/advance', ev) }, t('advance')),
              h('button', { onClick: (ev) => pending('/stage/skip', ev) }, t('skipReason')),
              w.canvasProjectId
                ? h('a', { href: `#/canvas/${w.canvasProjectId}${w.canvasId ? `/${w.canvasId}` : ''}` }, t('canvasLink'))
                : h('span', { className: `${NS}-muted` }, t('canvasLinkMissing')))))),

        h('p', { className: `${NS}-foot` },
          `${t('source')}: POST /state + POST /next · worksRoot: ${(state.config && state.config.worksRoot) || '—'}`));
    }

    return { id: 'focus', label: () => t('viewFocus'), render };
  }

  const reg = (root.__DSH_CC_VIEWS__ = root.__DSH_CC_VIEWS__ || {});
  reg.focus = create;
  try {
    if (typeof module === 'object' && module && module.exports) module.exports = create;
  } catch { /* 浏览器脚本环境没有 module */ }
}(typeof window !== 'undefined' ? window : globalThis));
