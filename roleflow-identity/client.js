/**
 * roleflow-identity — 只读面板（M0）。
 *
 * 形状借同仓已跑通的 content-company/client/panel.js：
 *   `window.__ModuleLoader__.load({ id: 裸包名, factory })`（浏览器半边模块 id 必须等于
 *   patch 行里的 name，见 roleflow-identity/cordis.patch.yml 注释），
 *   apply 里 `ctx.slots.inject('sidebar.panellist' | 'main', () => ctx.slots.register(...))`。
 * M0 只读：数据只从 GET /api/roleflow-identity/persons 取；写一律走三个工具，
 * 面板不放增删按钮（免「看板悄悄改身份」）。
 */

window.__ModuleLoader__.load({
  id: 'roleflow-identity',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'roleflow-identity';
    const API = new URL('api/roleflow-identity/persons', document.baseURI).pathname;

    const DICT = {
      zh: {
        title: '身份与角色', persons: '人员', loading: '读取中…', error: '读取失败',
        retry: '重试', reload: '刷新', noPersons: '还没有登记人员（用 roleflow_person_add 建第一条）',
        colName: '人', colRoles: '角色', colChannels: '绑定渠道', colUpdated: '更新于',
        noChannels: '未绑渠道（用 roleflow_person_bind）',
        storageUnavailable: '存储未就绪（宿主 storage.backend.json 不可用）',
        hint: 'M0 只读：这里只看，不改。写走 roleflow_person_add / roleflow_person_bind / roleflow_whoami。',
      },
      en: {
        title: 'Identity & roles', persons: 'Persons', loading: 'Loading…', error: 'Load failed',
        retry: 'Retry', reload: 'Reload', noPersons: 'No persons yet (create the first with roleflow_person_add)',
        colName: 'Person', colRoles: 'Roles', colChannels: 'Bound channels', colUpdated: 'Updated',
        noChannels: 'no channel bound (use roleflow_person_bind)',
        storageUnavailable: 'Storage unavailable (host storage.backend.json)',
        hint: 'M0 is read-only. Writes go through roleflow_person_add / roleflow_person_bind / roleflow_whoami.',
      },
    };

    const Badge = (text) => h('span', { className: 'rf-identity-badge' }, text);

    function BadgeIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 },
        h('circle', { cx: 8, cy: 5.5, r: 2.6 }),
        h('path', { d: 'M2.8 13.2c1.1-2.1 3-3.1 5.2-3.1s4.1 1 5.2 3.1' }));
    }

    function Panel(ctx) {
      const t = ctx.locale.bind(NS);
      const [state, setState] = React.useState({ loading: true, persons: [], error: null });

      const refresh = React.useCallback(async () => {
        setState((s) => ({ ...s, loading: true, error: null }));
        try {
          // 只读但也必须 POST：宿主插件路由的可用形态是 methods:['POST'] + requestBody:'buffered'
          // （见 index.js 的注册与 content-company/index.js:693-714）。原来这里发 GET ⇒ HTTP 400。
          const res = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: '{}',
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) {
            setState({ loading: false, persons: body.persons || [], error: body.error || `HTTP ${res.status}` });
            return;
          }
          setState({ loading: false, persons: body.persons || [], error: null });
        } catch (error) {
          setState({ loading: false, persons: [], error: String(error && error.message || error) });
        }
      }, []);

      React.useEffect(() => { refresh(); }, [refresh]);

      if (state.loading) return h('p', { className: 'rf-identity-note' }, t('loading'));
      if (state.error && !state.persons.length) {
        return h('div', { className: 'rf-identity-error' },
          h('p', null, `${t('error')}：${state.error}`),
          h('p', { className: 'rf-identity-note' }, t('storageUnavailable')),
          h('button', { onClick: refresh }, t('retry')));
      }
      if (!state.persons.length) {
        return h('div', null,
          h('p', { className: 'rf-identity-note' }, t('noPersons')),
          h('p', { className: 'rf-identity-note' }, t('hint')));
      }
      return h('div', { className: 'rf-identity' },
        h('table', { className: 'rf-identity-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colName')), h('th', null, t('colRoles')),
            h('th', null, t('colChannels')), h('th', null, t('colUpdated')))),
          h('tbody', null, state.persons.map((p) => h('tr', { key: p.id },
            h('td', null, `${p.name} (${p.id})`),
            h('td', null, (p.roles || []).map((r) => Badge(r))),
            h('td', null, (p.channels || []).length
              ? p.channels.map((c) => Badge(`${c.type}:${c.externalId}`))
              : h('span', { className: 'rf-identity-note' }, t('noChannels'))),
            h('td', null, p.updatedAt || '—'))))),
        h('p', { className: 'rf-identity-foot' },
          t('hint'), ' ', h('button', { onClick: refresh }, t('reload'))));
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), `${NS}: dictionaries`);
      const t = ctx.locale.bind(NS);
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist', id: NS, order: 31, label: () => t('title'), locale: NS,
      }, BadgeIcon));
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: NS }, () => Panel(ctx)));
    }

    return { name: 'roleflow-identity', inject: ['slots', 'locale'], apply };
  },
});
