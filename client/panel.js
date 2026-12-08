/**
 * content-company — 看板前端（形态借 dsh-company/client.js 的 load → {name, inject, apply}）。
 *
 * 标题走 locale：这里用 ctx.locale.register 注册内联词典（zh/en）。
 * 说明：包内 locale/*.json 只用于插件详情页的 meta.title/meta.description；
 * 本次文件白名单不含 locale/*.json，故 UI 文案在此注册（见回复里的不确定项）。
 */

window.__ModuleLoader__.load({
  id: 'content-company',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'content-company';
    const API = new URL('api/content-company', document.baseURI).pathname;

    // 自诊断：宿主里看不到 DevTools 时，把本模块的异常回传到 Host 落盘
    // （Host 侧写到包目录 client-diag.log）。诊断通道自身绝不抛。
    const report = (kind, detail) => {
      try {
        fetch(`${API}/diag`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind, detail: String(detail && detail.stack || detail || '') }),
        }).catch(() => {});
      } catch { /* ignore */ }
    };
    report('boot', 'factory evaluated');

    const DICT = {
      zh: {
        title: '内容创作公司',
        works: '作品', seats: '席位', handoffs: '派单', knowledge: '方法论',
        stage: '当前阶段', humanGates: '人工闸待办', missing: '缺失前置',
        noWorks: '尚未登记作品（works 表为空）', loading: '读取中…',
        error: '读取失败', retry: '重试', busy: '在席', idle: '闲置', interrupted: '被打断',
      },
      en: {
        title: 'Content Company',
        works: 'Works', seats: 'Seats', handoffs: 'Dispatches', knowledge: 'Knowledge',
        stage: 'Stage', humanGates: 'Human gates', missing: 'Missing inputs',
        noWorks: 'No works registered (works table empty)', loading: 'Loading…',
        error: 'Load failed', retry: 'Retry', busy: 'busy', idle: 'idle', interrupted: 'interrupted',
      },
    };

    const STAGES = ['brief', 'bible', 'script', 'draft', 'verify', 'qc', 'assets', 'post', 'publish'];

    async function call(op, body) {
      const res = await fetch(`${API}/${op}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const payload = await res.json().catch(() => ({}));
      if (!payload || payload.ok !== true) {
        throw new Error((payload && payload.error && payload.error.message) || 'request failed');
      }
      return payload.value;
    }

    function SeatIcon(props) {
      return h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 },
        h('rect', { x: 3, y: 4, width: 18, height: 12, rx: 2 }),
        h('path', { d: 'M8 20h8M12 16v4' }));
    }

    function StageBar(props) {
      const idx = STAGES.indexOf(props.stage);
      return h('div', { className: `${NS}-stages` },
        STAGES.map((s, i) => h('span', {
          key: s,
          className: `${NS}-stage${i === idx ? ' is-now' : ''}${i < idx ? ' is-done' : ''}`,
          title: s,
        }, s)));
    }

    function Panel(ctx) {
      const t = ctx.locale.bind(NS);
      const [state, setState] = React.useState(null);
      const [error, setError] = React.useState(null);
      const [tick, setTick] = React.useState(0);

      React.useEffect(() => {
        let alive = true;
        setState(null); setError(null);
        call('state', {}).then((value) => { if (alive) setState(value); })
          .catch((e) => { if (alive) setError(e.message); });
        return () => { alive = false; };
      }, [tick]);

      const chip = (label, value) => h('div', { className: `${NS}-chip`, key: label },
        h('b', null, String(value ?? 0)), h('span', null, label));

      if (error) {
        return h('section', { className: NS },
          h('h2', null, t('title')),
          h('p', { className: `${NS}-error` }, `${t('error')}: ${error}`),
          h('button', { onClick: () => setTick((n) => n + 1) }, t('retry')));
      }
      if (!state) return h('section', { className: NS }, h('h2', null, t('title')), h('p', null, t('loading')));

      const gateCount = (state.works || []).reduce((n, w) => n + ((w.pendingHumanGates || []).length ? 1 : 0), 0);

      return h('section', { className: NS },
        h('h2', null, t('title')),
        h('div', { className: `${NS}-chips` },
          chip(t('works'), state.counts && state.counts.works),
          chip(t('seats'), state.counts && state.counts.seats),
          chip(t('handoffs'), state.counts && state.counts.handoffs),
          chip(t('knowledge'), state.counts && state.counts.knowledge),
          chip(t('humanGates'), gateCount)),
        (state.works || []).length === 0
          ? h('p', { className: `${NS}-empty` }, t('noWorks'))
          : h('ul', { className: `${NS}-works` }, (state.works || []).map((w) => h('li', { key: w.work },
            h('div', { className: `${NS}-work-head` }, h('b', null, w.work), h('span', null, `${t('stage')}: ${w.stage}`)),
            StageBar({ stage: w.stage }),
            (w.missingInputs || []).length
              ? h('p', { className: `${NS}-missing` }, `${t('missing')}: ${w.missingInputs.map((m) => `${m.stage}→${m.files.join(',')}`).join(' | ')}`)
              : null,
            (w.pendingHumanGates || []).length
              ? h('p', { className: `${NS}-gates` }, `${t('humanGates')}: ${w.pendingHumanGates.join(', ')}`)
              : null))),
        h('details', { className: `${NS}-seats` },
          h('summary', null, `${t('seats')} (${(state.seats || []).length})`),
          h('ul', null, (state.seats || []).map((s) => h('li', { key: s.slug },
            `${s.name} · ${s.kind} · ${s.stage} · ${t(s.status || 'idle')}${s.currentWork ? ` · ${s.currentWork}` : ''}${s.stuckAtGate ? ` · gate ${s.stuckAtGate}` : ''}`)))),
        h('p', { className: `${NS}-foot` }, `worksRoot: ${(state.config && state.config.worksRoot) || '—'}`));
    }

    function apply(ctx) {
      report('apply', `enter; slotNames=${JSON.stringify(Object.keys(ctx.slots || {}))}`);
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), `${NS}: dictionaries`);
      const t = ctx.locale.bind(NS);
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist', id: NS, order: 30, label: () => t('title'), locale: NS,
      }, SeatIcon));
      // 对齐 dsh-guizang-design 的可用写法：register(描述符, 组件)，
      // 描述符只留 name/key；翻译用闭包里的 t，不靠宿主传 props。
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main', key: NS,
      }, () => Panel(ctx)));
      report('apply', 'both injections registered');
    }

    return { name: 'content-company', inject: ['slots', 'locale'], apply };
  },
});
