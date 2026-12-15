/**
 * roleflow — 只读面板（M2）。
 *
 * 形状照抄同仓跑通的 roleflow-identity/client.js:12-131：
 *   `window.__ModuleLoader__.load({ id: 裸包名, factory })`（浏览器模块 id 必须等于
 *   patch 行里的 name，见 roleflow/cordis.patch.yml 注释），
 *   apply 里 `ctx.slots.inject('sidebar.panellist' | 'main', () => ctx.slots.register(...))`。
 * 只读：数据只从 POST /api/roleflow/overview 取；写一律走六个工具
 * （授权/撤销/委托/判定放工具里，面板不放按钮 —— 身份与角色改动要留可追溯的调用记录）。
 */

window.__ModuleLoader__.load({
  id: 'roleflow',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'roleflow';
    const API = new URL('api/roleflow/overview', document.baseURI).pathname;

    const DICT = {
      zh: {
        title: '角色与权限', loading: '读取中…', error: '读取失败', retry: '重试', reload: '刷新',
        colRole: '角色', colGrants: '可做的动作', colMutual: '互斥（同人同事项）', colQuota: '同时最多', colHolders: '当前持有',
        colHuman: '人', colScope: '范围', colSince: '起', colVia: '来源', colExpires: '到期',
        colAt: '时间', colTarget: '事项', colRule: '被拒原因', colDetail: '说明',
        pendingTitle: '待批队列', colType: '类型', colTask: '任务', colChange: '变更',
        colBy: '发起方', colDecision: '提案 ID', colBasis: '依据',
        typeAdvance: '推进', typeClaim: '认领', typeTransfer: '移交',
        noPending: '没有待批提案（推进 / 认领 / 移交都会先落一条 pending 决策）',
        pendingCount: (n) => `共 ${n} 条待批`,
        pendingHint: '这些是等人批的提案：roleflow_task_advance / roleflow_task_claim / roleflow_task_transfer 只产 pending 决策；要拿「提案 ID」跑 roleflow_commit 才真正改任务状态（移交类由接收方认，只有接收人能认）。',
        noRoles: '还没有角色定义（存储打开时会自动写入五个默认角色）',
        noHolds: '还没有角色授权（用 roleflow_role_grant 授第一条）',
        noViolations: '没有被拒的 SOA 记录',
        storageUnavailable: '存储未就绪（宿主 storage.backend.json 不可用）',
        direct: '直接授予', delegated: (from) => `受托于 ${from}`,
        hint: '只读查询台（decisions/D20.md）：判定与授权走 roleflow_role_grant / roleflow_role_revoke / roleflow_role_delegate / roleflow_soa_check。',
      },
      en: {
        title: 'Roles & authority', loading: 'Loading…', error: 'Load failed', retry: 'Retry', reload: 'Reload',
        colRole: 'Role', colGrants: 'Grants', colMutual: 'Mutually exclusive', colQuota: 'Max concurrent', colHolders: 'Holders',
        colHuman: 'Person', colScope: 'Scope', colSince: 'Since', colVia: 'Source', colExpires: 'Expires',
        colAt: 'At', colTarget: 'Target', colRule: 'Rejected by', colDetail: 'Detail',
        pendingTitle: 'Pending approvals', colType: 'Type', colTask: 'Task', colChange: 'Change',
        colBy: 'Proposed by', colDecision: 'Proposal ID', colBasis: 'Basis',
        typeAdvance: 'advance', typeClaim: 'claim', typeTransfer: 'transfer',
        noPending: 'No pending proposals (advance / claim / transfer each file a pending decision first)',
        pendingCount: (n) => `${n} pending`,
        pendingHint: 'These are proposals waiting on a human: roleflow_task_advance / roleflow_task_claim / roleflow_task_transfer only file a pending decision — running roleflow_commit with the Proposal ID is what actually changes the task status (a transfer is accepted by the receiver, and only the receiver may accept it).',
        noRoles: 'No roles yet (five defaults are seeded when the store opens)',
        noHolds: 'No role holdings yet (create the first with roleflow_role_grant)',
        noViolations: 'No SOA rejections recorded',
        storageUnavailable: 'Storage unavailable (host storage.backend.json)',
        direct: 'direct', delegated: (from) => `delegated by ${from}`,
        hint: 'Read-only view (decisions/D20.md). Writes go through roleflow_role_grant / revoke / delegate / roleflow_soa_check.',
      },
    };

    const Badge = (text) => h('span', { className: 'rf-role-badge' }, text);
    const Note = (text) => h('span', { className: 'rf-role-note' }, text);
    const scopeText = (s) => (!s || s.kind === 'global' ? 'global' : `${s.kind}:${s.id}`);
    // 角色授权 chips：grants 是 PLAN `:168` 的结构化形状（mayTransition/mayCommit/mayClaim），
    // 摊成短条。前缀用符号不用词，中英两套面板共用一份渲染；旧的摊平数组形状照收（历史数据）。
    const grantChips = (g) => {
      if (Array.isArray(g)) return g.map(String);
      const out = [];
      for (const m of (g && g.mayTransition) || []) out.push(`⇄ ${m}`);
      for (const c of (g && g.mayCommit) || []) out.push(`✓ ${c}`);
      for (const c of (g && g.mayClaim) || []) out.push(`◦ ${c}`);
      return out;
    };

    function RoleIcon() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 },
        h('rect', { x: 2.2, y: 2.2, width: 11.6, height: 11.6, rx: 2.4 }),
        h('path', { d: 'M5.4 8.2l1.9 1.9 3.4-3.9' }));
    }

    function Panel(ctx) {
      const t = ctx.locale.bind(NS);
      const [state, setState] = React.useState({ loading: true, data: null, error: null });

      const refresh = React.useCallback(async () => {
        setState((s) => ({ ...s, loading: true, error: null }));
        try {
          // 必须 POST：宿主插件路由的可用形态是 methods:['POST'] + requestBody:'buffered'
          // （见 index.js 注册与 roleflow-identity/client.js:65-71 的同款坑）。
          const res = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: '{}',
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || body.ok === false) {
            setState({ loading: false, data: body, error: body.error || `HTTP ${res.status}` });
            return;
          }
          setState({ loading: false, data: body, error: null });
        } catch (error) {
          setState({ loading: false, data: null, error: String(error && error.message || error) });
        }
      }, []);

      React.useEffect(() => { refresh(); }, [refresh]);

      if (state.loading) return h('p', { className: 'rf-role-note' }, t('loading'));
      if (state.error && !state.data) {
        return h('div', { className: 'rf-role-error' },
          h('p', null, `${t('error')}：${state.error}`),
          h('p', { className: 'rf-role-note' }, t('storageUnavailable')),
          h('button', { onClick: refresh }, t('retry')));
      }
      const data = state.data || {};
      const roles = data.roles || [];
      const holds = data.holds || [];
      const violations = (data.violations || []).slice(-10).reverse();
      const pending = (data.pending || []).slice(-20).reverse();
      const taskById = new Map((data.tasks || []).map((x) => [x.id, x]));
      // pending 行的字段以 host.mjs 为准：advance / claim 是 proposal（kind:'advance'，claim 多 claim/claimBy），
      // transfer 是 decision（kind:'decision' + type:'transfer'，带 question / fromFill / toFill / toPosition）。
      // 行里只有 taskId 没有标题，标题从同一 payload 的 tasks 里就地 join（tasks 只回 20 条，取不到就退回 ID）。
      const decisionKind = (d) => (d.type === 'transfer' ? 'transfer' : (d.claim ? 'claim' : 'advance'));
      const KIND_LABEL = { advance: 'typeAdvance', claim: 'typeClaim', transfer: 'typeTransfer' };
      const taskLabel = (d) => {
        const title = (taskById.get(d.taskId) || {}).title;
        return title ? `${title} (${d.taskId})` : (d.taskId || '—');
      };
      const changeText = (d) => {
        if (decisionKind(d) !== 'transfer') return `${d.from || '—'} → ${d.to || '—'}`;
        const to = d.toFill ? `${d.toFill}${d.toPosition ? ` @ ${d.toPosition}` : ''}` : '—';
        return `${d.fromFill || '—'} → ${to}`;
      };
      const byText = (d) => {
        if (d.byFill) return `${d.byFill}${d.byPosition ? ` (${d.byPosition})` : ''}`;
        return d.fromFill || d.claimBy || '—';
      };
      const basisText = (d) => d.question || d.reason || '—';

      // 三张表分别先建成变量，别在 h(...) 里套三元 —— 括号数一多就是这类语法坑。
      const rolesTable = roles.length
        ? h('table', { className: 'rf-role-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colRole')), h('th', null, t('colGrants')),
            h('th', null, t('colMutual')), h('th', null, t('colQuota')), h('th', null, t('colHolders')))),
          h('tbody', null, roles.map((r) => h('tr', { key: r.id },
            h('td', null, r.label ? `${r.label} (${r.id})` : r.id),
            h('td', null, grantChips(r.grants).length ? grantChips(r.grants).map((g) => Badge(g)) : Note('—')),
            h('td', null, (r.mutuallyExclusiveWith || []).length
              ? r.mutuallyExclusiveWith.map((x) => Badge(x)) : Note('—')),
            h('td', null, r.quota && Number.isFinite(r.quota.maxConcurrent) ? String(r.quota.maxConcurrent) : '—'),
            h('td', null, (r.activeHolders || []).length ? r.activeHolders.map((x) => Badge(x)) : Note('—'))))))
        : h('p', { className: 'rf-role-note' }, t('noRoles'));

      const holdsTable = holds.length
        ? h('table', { className: 'rf-role-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colHuman')), h('th', null, t('colRole')), h('th', null, t('colScope')),
            h('th', null, t('colVia')), h('th', null, t('colSince')), h('th', null, t('colExpires')))),
          h('tbody', null, holds.map((x) => h('tr', { key: x.id },
            h('td', null, x.humanId),
            h('td', null, Badge(x.roleId)),
            h('td', null, scopeText(x.scope)),
            h('td', null, x.delegatedBy ? Badge(t('delegated')(x.delegatedBy)) : Note(t('direct'))),
            h('td', null, x.since || '—'),
            h('td', null, x.expiresAt || '—')))))
        : h('p', { className: 'rf-role-note' }, t('noHolds'));

      const violationsTable = violations.length
        ? h('table', { className: 'rf-role-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colAt')), h('th', null, t('colHuman')), h('th', null, t('colTarget')),
            h('th', null, t('colRule')), h('th', null, t('colDetail')))),
          h('tbody', null, violations.map((v) => h('tr', { key: v.id },
            h('td', null, v.createdAt || '—'),
            h('td', null, `${v.humanId} (${v.roleId})`),
            h('td', null, scopeText(v.target)),
            h('td', null, Badge(v.rule)),
            h('td', null, v.detail || '—')))))
        : h('p', { className: 'rf-role-note' }, t('noViolations'));

      // 待批队列：只读展示 pending 决策，批不批由人拿提案 ID 去跑工具 —— 面板不放按钮。
      const pendingTable = pending.length
        ? h('table', { className: 'rf-role-table' },
          h('thead', null, h('tr', null,
            h('th', null, t('colAt')), h('th', null, t('colType')), h('th', null, t('colTask')),
            h('th', null, t('colChange')), h('th', null, t('colBy')),
            h('th', null, t('colDecision')), h('th', null, t('colBasis')))),
          h('tbody', null, pending.map((d) => h('tr', { key: d.id },
            h('td', null, d.createdAt || '—'),
            h('td', null, Badge(t(KIND_LABEL[decisionKind(d)] || 'typeAdvance'))),
            h('td', null, taskLabel(d)),
            h('td', null, changeText(d)),
            h('td', null, byText(d)),
            h('td', null, d.id || '—'),
            h('td', null, basisText(d))))))
        : h('p', { className: 'rf-role-note' }, t('noPending'));

      return h('div', { className: 'rf-role' },
        // 放最前：这个面板要治的就是「两段式在 UI 上是黑盒」——先看见等人批的东西。
        h('h4', null, t('pendingTitle')),
        h('p', { className: 'rf-role-note' }, `${t('pendingCount')(pending.length)} · ${t('pendingHint')}`),
        pendingTable,
        h('h4', null, t('colRole')),
        rolesTable,
        h('h4', null, t('colScope')),
        holdsTable,
        h('h4', null, t('colRule')),
        violationsTable,
        h('p', { className: 'rf-role-foot' },
          t('hint'), ' ', h('button', { onClick: refresh }, t('reload'))));
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), `${NS}: dictionaries`);
      const t = ctx.locale.bind(NS);
      // order 32：接在 roleflow-identity 的「身份与角色」(order 31) 之后，两个面板相邻好对照。
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist', id: NS, order: 32, label: () => t('title'), locale: NS,
      }, RoleIcon));
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: NS }, () => Panel(ctx)));
    }

    return { name: 'roleflow', inject: ['slots', 'locale'], apply };
  },
});
