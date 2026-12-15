// ⚠️ 2026-12-15：本文件已整体内联进 client/panel.js（宿主 ModuleLoader 不解析相对路径 require），
// 运行时以 panel.js 内联版为准；本文件留档与契约测试，改动须同步 panel.js。
/**
 * 工作台 A · 视图 3「岗位席」（PLAN §三③ / §四 B3 认单制）
 * 数据源：POST /state 的 seats[]（company_status 回执）
 *   现有字段：slug,name,kind,stage,status(idle|busy|interrupted),currentWork,stuckAtGate
 *   待补字段（lead 已裁决档位①）：claimedAt,lastHandoffAt,stuckSince,sessionRef
 * 「席位 busy 无回收」缺口：busy 但没有 claimedAt ⇒ 无法算在席时长，这里显式标红说明缺字段，
 *   不发明新状态语义（状态文案仍走 locale 的 idle/busy/interrupted）。
 * 释放/收单按钮：POST /seats/release（档位①）；缺路由就 /diag 回报 + 提示，不落盘。
 */
(function (root) {
  'use strict';

  function create(ui) {
    const { React, h, NS, t, call, report } = ui;
    const DASH = (ui.DASH) || '—';   // 空值占位（与 panel.js 同源），null 不渲染成空或 0
    const [busy, setBusy] = React.useState(null);
    const [note, setNote] = React.useState(null);

    const age = (iso) => {
      if (!iso) return null;
      const ms = Date.now() - new Date(iso).getTime();
      if (!(ms >= 0)) return null;
      const m = Math.round(ms / 60000);
      if (m < 60) return `${m}m`;
      const hr = Math.round(m / 60);
      if (hr < 48) return `${hr}h`;
      return `${Math.round(hr / 24)}d`;
    };

    function release(seat, decision) {
      setBusy(seat.slug);
      setNote(null);
      // 路由主键是 seat（index.js:803 读 body.seat，slug 只作回退）。
      // 这里曾经只发 slug: —— 路由取 body.seat 得到空串，按钮每次都抛 unknown seat。
      call('seats/release', {
        seat: seat.slug,
        work: seat.currentWork || undefined,
        stage: seat.stage || undefined,
        reason: decision === 'reclaim' ? t('reclaimReason') : t('releaseReason'),
      }).then((value) => {
        setNote(`${seat.slug}: ${value && value.seat ? value.seat.status || 'ok' : 'ok'}`);
        ui.refresh();
      }).catch((e) => {
        // 别把所有失败都写成「路由未上线」：路由在但拒收（如 unknown seat）时，
        // 那个标签会把人引去查路由，而不是查载荷。
        const missing = /not found|no such route|missing-route/i.test(e.message || '');
        report(missing ? 'missing-route:seats/release' : 'seats/release:fail', `${seat.slug}: ${e.message}`);
        setNote(missing
          ? `${t('pendingRoute')} POST /api/content-company/seats/release · ${e.message}`
          : `seats/release · ${seat.slug} · ${e.message}`);
      }).finally(() => setBusy(null));
    }

    function card(seat) {
      const status = seat.status || 'idle';
      const isBusy = status === 'busy';
      const noReclaimBasis = isBusy && !seat.claimedAt && !seat.lastHandoffAt;
      return h('article', { key: seat.slug, className: `${NS}-seat is-${status}` },
        h('div', { className: `${NS}-seat-head` },
          h('b', null, seat.name || seat.slug),
          h('span', { className: `${NS}-pill is-${status}` }, t(status)),
          age(seat.claimedAt || seat.stuckSince)
            ? h('span', { className: `${NS}-muted` }, `${t('since')}: ${age(seat.claimedAt || seat.stuckSince)}`) : null),
        h('div', { className: `${NS}-seat-meta` },
          h('span', { className: `${NS}-muted` }, `${seat.slug} · ${seat.kind || '—'} · ${seat.stage || '—'}`),
          seat.currentWork ? h('span', null, `${t('currentWork')}: ${seat.currentWork}`) : null,
          seat.stuckAtGate ? h('span', { className: `${NS}-warn` }, `${t('stuckAtGate')}: ${seat.stuckAtGate}`) : null,
          // 本次新增：三个闸位字段一律可见，后端回 null 显示「—」（不显示空、不显示 0）
          h('span', { className: `${NS}-seat-times`, title: `${seat.claimedAt || DASH} / ${seat.lastHandoffAt || DASH} / ${seat.stuckSince || DASH}` },
            `${t('claimedAt')}: ${age(seat.claimedAt) || DASH}`,
            ` · ${t('lastHandoffAt')}: ${age(seat.lastHandoffAt) || DASH}`,
            ` · ${t('stuckSince')}: ${age(seat.stuckSince) || DASH}`)),
        isBusy && !seat.claimedAt
          ? h('p', { className: `${NS}-warn` }, t('noReclaimBasis')) : null,
        seat.sessionRef
          ? h('a', { className: `${NS}-muted`, href: `#/session/${seat.sessionRef}` }, t('openSession'))
          : h('span', { className: `${NS}-muted` }, t('sessionMissing')),
        h('div', { className: `${NS}-actions` },
          h('button', {
            disabled: busy === seat.slug || status === 'idle',
            onClick: () => release(seat, 'release'),
          }, t('release')),
          h('button', {
            disabled: busy === seat.slug || !isBusy,
            onClick: () => release(seat, 'reclaim'),
          }, t('reclaim'))));
    }

    function render(props) {
      const seats = props.state.seats || [];
      const busyCount = seats.filter((s) => (s.status || 'idle') === 'busy').length;
      const stuck = seats.filter((s) => s.stuckAtGate).length;
      return h('div', { className: `${NS}-view` },
        h('div', { className: `${NS}-chips` },
          ui.chip(t('seats'), seats.length),
          ui.chip(t('busy'), busyCount),
          ui.chip(t('idle'), seats.length - busyCount),
          ui.chip(t('stuckAtGate'), stuck)),
        h('p', { className: `${NS}-warn` }, t('reclaimGap')),
        note ? h('p', { className: `${NS}-note` }, note) : null,
        seats.length === 0
          ? h('p', { className: `${NS}-empty` }, t('noSeats'))
          : h('div', { className: `${NS}-seat-grid` }, seats.map(card)),
        h('p', { className: `${NS}-foot` },
          `${t('source')}: POST /state → seats[]（claimedAt/lastHandoffAt/stuckSince/sessionRef 待 lib 侧补字段）`));
    }

    return { id: 'seats', label: () => t('viewSeats'), render };
  }

  const reg = (root.__DSH_CC_VIEWS__ = root.__DSH_CC_VIEWS__ || {});
  reg.seats = create;
  try {
    if (typeof module === 'object' && module && module.exports) module.exports = create;
  } catch { /* ignore */ }
}(typeof window !== 'undefined' ? window : globalThis));
