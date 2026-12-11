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
        // 页签 + 本次三项交付（闸面板 / 席位状态列 / 花费占位）
        tabWorks: '作品', tabSeats: '席位', tabGates: '人工闸', tabCosts: '花费',
        reload: '刷新',
        claimedAt: '认领于', lastHandoffAt: '最近派单', stuckSince: '卡闸于',
        session: '会话', openSession: '打开', noSession: '无会话引用',
        seatWork: '当前作品', seatKind: '类型', seatStatus: '状态',
        gatesTitle: '待人工闸', noGates: '没有待处理的人工闸',
        approve: '批准', approveSelected: '批量批准（{n}）',
        gateWork: '作品', gateStage: '阶段', gateReason: '原因', gateAt: '登记于',
        gateRoute: '路由', gateBusy: '提交中…',
        gateHint: '单条与批量同走 POST gates/approve；路由未上线时只提示，不落盘、不假成功。',
        costsTitle: '花费', costsUnavailable: '暂无花费流水',
        costsUnavailableDetail: '花费流水未实现（costs 路由返回 available:false）',
        costsTokens: 'tokens', costsUsd: 'USD', costsAt: '时间', costsScope: '范围',
        costsUnavailableNote: '说明',
        pendingRoute: '路由未上线', missingRouteLabel: '缺失路由',
        // 路由回 200 但逐条拒收时用它（gates/approve 的 refused 清单）
        gateRefused: '闸未通过',
        viewUnavailable: '该视图不可用',
        // views/seats.js 用到的键（zh 侧原先缺，t() 会退回键名）
        viewSeats: '席位', noSeats: '没有席位', source: '数据源',
        since: '起始', currentWork: '当前作品', stuckAtGate: '卡在闸',
        sessionMissing: '无会话引用', release: '释放', reclaim: '重新认领',
        releaseReason: '由看板释放', reclaimReason: '由看板重新认领',
        noReclaimBasis: '在席但没有 claimedAt：无法计算在席时长（后端字段缺失）',
        reclaimGap: '标记「在席但无认领依据」的席位；这里不发明新的状态语义。',
        // 工作台 A：今日焦点 + 拆解树（PLAN §十一 P0）
        tabFocus: '今日焦点', tabTree: '拆解树',
        viewFocus: '今日焦点', viewTree: '拆解树',
        nextStep: '下一步', seatCanTake: '可接席位',
        advance: '推进本轮', skipReason: '跳过（写原因）',
        canvasLink: '打开画布', canvasLinkMissing: '未绑定画布项目',
        costsTotal: '合计 tokens', noCosts: '暂无流水',
        units: '分场/单元', noHandoffs: '没有派单', noSeat: '本阶段无席位',
        pathPending: '产物路径待接入（/tree）',
        treeFallback: '/tree 不可用，已按 state.works 兜底', treeLive: '/tree 已接通',
        waTitle: '写权边界', waCol: '写权', waPaths: '授权路径',
        waNone: '零写权', waByContract: '按契约：{n} 条授权路径', waUndeclared: '未声明', waPending: '未提供（字段缺失）',
        waHint: '「零写权」＝任何落盘都被打回；「按契约」＝只打回越出这些路径的落盘；「未声明」＝岗未声明写权，按 output_contract.paths 判定。未声明 ≠ 无权限。',
      },
      en: {
        title: 'Content Company',
        works: 'Works', seats: 'Seats', handoffs: 'Dispatches', knowledge: 'Knowledge',
        stage: 'Stage', humanGates: 'Human gates', missing: 'Missing inputs',
        noWorks: 'No works registered (works table empty)', loading: 'Loading…',
        error: 'Load failed', retry: 'Retry', busy: 'busy', idle: 'idle', interrupted: 'interrupted',
        tabWorks: 'Works', tabSeats: 'Seats', tabGates: 'Gates', tabCosts: 'Costs',
        reload: 'Reload',
        claimedAt: 'Claimed', lastHandoffAt: 'Last dispatch', stuckSince: 'Stuck since',
        session: 'Session', openSession: 'Open', noSession: 'No session ref',
        seatWork: 'Work', seatKind: 'Kind', seatStatus: 'Status',
        gatesTitle: 'Pending human gates', noGates: 'No pending human gates',
        approve: 'Approve', approveSelected: 'Approve selected ({n})',
        gateWork: 'Work', gateStage: 'Stage', gateReason: 'Reason', gateAt: 'Logged',
        gateRoute: 'Route', gateBusy: 'Submitting…',
        gateHint: 'Single and batch both go through POST gates/approve; a missing route is only reported, never persisted locally, never faked as success.',
        costsTitle: 'Costs', costsUnavailable: 'No cost records yet',
        costsUnavailableDetail: 'Cost ledger not implemented (costs route returns available:false)',
        costsTokens: 'tokens', costsUsd: 'USD', costsAt: 'Time', costsScope: 'Scope',
        costsUnavailableNote: 'Note',
        pendingRoute: 'Route not live', missingRouteLabel: 'Missing route',
        gateRefused: 'Gate refused',
        viewUnavailable: 'This view is unavailable',
        // views/seats.js 用到的键（原先缺注册，t() 会退回键名）
        viewSeats: 'Seats', noSeats: 'No seats', source: 'Source',
        since: 'since', currentWork: 'Work', stuckAtGate: 'Stuck at gate',
        sessionMissing: 'No session ref', release: 'Release', reclaim: 'Reclaim',
        releaseReason: 'released by board', reclaimReason: 'reclaimed by board',
        noReclaimBasis: 'busy without claimedAt: on-seat duration cannot be computed (backend field missing)',
        reclaimGap: 'Seats stuck busy without a reclaim basis are flagged; no new status semantics invented here.',
        // Workbench A: today focus + breakdown tree (PLAN §十一 P0)
        tabFocus: 'Focus', tabTree: 'Tree',
        viewFocus: 'Today focus', viewTree: 'Breakdown tree',
        nextStep: 'Next step', seatCanTake: 'Seats can take',
        advance: 'Advance round', skipReason: 'Skip (with reason)',
        canvasLink: 'Open canvas', canvasLinkMissing: 'No canvas project bound',
        costsTotal: 'tokens total', noCosts: 'No ledger yet',
        units: 'scenes/units', noHandoffs: 'No dispatches', noSeat: 'No seat for this stage',
        pathPending: 'Output paths pending (/tree)',
        treeFallback: '/tree unavailable, fell back to state.works', treeLive: '/tree is live',
        waTitle: 'Write authority', waCol: 'Write scope', waPaths: 'Authorized paths',
        waNone: 'No write rights', waByContract: 'By contract: {n} authorized path(s)', waUndeclared: 'Not declared', waPending: 'Not provided (field missing)',
        waHint: '"No write rights" = any write-back is rejected; "By contract" = only writes outside these paths are rejected; "Not declared" = the seat declares no write authority, judged by output_contract.paths. Not declared ≠ no permission.',
      },
    };

    const STAGES = ['brief', 'bible', 'script', 'draft', 'verify', 'qc', 'assets', 'post', 'publish'];

    // 两线的阶段序：镜像 lib/tools.js:35-38 的 LINE_STAGES（client 不能 import lib/）。
    // 改名或漏线都会让拆解树兜底渲染排错序，所以这里保持与后端字面一致。
    const LINE_STAGES = {
      novel: ['brief', 'bible', 'script', 'draft', 'verify', 'qc', 'assets', 'post', 'publish'],
      video: ['brief', 'bible', 'assets', 'script', 'storyboard', 'shots_ready', 'generating', 'qc', 'post', 'publish'],
    };
    // views/tree.js 的 fromState() 会调 ui.lineStages(line, stage)：
    // 未知 line 时退回两线并集（与后端 lib/tools.js:44 的保守做法一致），不猜序。
    const UNION_STAGES = Array.from(new Set([...LINE_STAGES.video, ...LINE_STAGES.novel]));
    function lineStages(line) {
      const seq = LINE_STAGES[line];
      return seq ? seq.slice() : UNION_STAGES.slice();
    }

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

    // 后端的三个闸位字段可能回 null：null 一律渲染成「—」，不能渲染成空或 0。
    // 只判 nullish —— 0 是合法值（例如计数 0），不该被吞成「—」。
    const DASH = '—';
    function dash(v) {
      if (v === null || v === undefined || v === '') return DASH;
      return String(v);
    }
    function age(iso) {
      if (!iso) return null;
      const ms = Date.now() - Date.parse(iso);
      if (!Number.isFinite(ms) || ms < 0) return null;
      const m = Math.round(ms / 60000);
      if (m < 60) return `${m}m`;
      const hr = Math.round(m / 60);
      if (hr < 48) return `${hr}h`;
      return `${Math.round(hr / 24)}d`;
    }
    // GET 优先（契约里 gates 是 GET）；宿主 route() 助手只注册 POST
    // （index.js:359 `methods:['POST']`），所以 GET 拿不到 2xx 时回退 POST，
    // 两条都失败才报 missing-route:<路由名>。
    async function callGet(op) {
      let getMessage = '';
      try {
        const res = await fetch(`${API}/${op}`, { method: 'GET', headers: { accept: 'application/json' } });
        if (res.ok) {
          const payload = await res.json().catch(() => ({}));
          if (payload && payload.ok === true) return payload.value;
          getMessage = (payload && payload.error && payload.error.message) || 'ok:false';
        } else {
          getMessage = `GET ${res.status}`;
        }
      } catch (e) { getMessage = e.message; }
      try {
        const res = await fetch(`${API}/${op}`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}),
        });
        const payload = await res.json().catch(() => ({}));
        if (payload && payload.ok === true) return payload.value;
        throw new Error(`missing-route:${op} (GET ${getMessage}; POST ${(payload && payload.error && payload.error.message) || 'request failed'})`);
      } catch (e) {
        if (String(e.message).startsWith('missing-route:')) throw e;
        throw new Error(`missing-route:${op} (GET ${getMessage}; POST ${e.message})`);
      }
    }

    function chip(label, value) {
      return h('span', { className: `${NS}-chip`, key: label },
        h('b', null, value), h('span', null, label));
    }

    // toast：视图（views/*.js）与 Panel 共用的轻量提示通道。
    // 面板是唯一持有状态的地方，视图只调用 toast()，订阅在 Panel 里注册。
    const noteListeners = new Set();
    function toast(message, kind) {
      noteListeners.forEach((fn) => { try { fn(message, kind || 'info'); } catch { /* 提示通道不制造新故障 */ } });
    }

    // 闸 id 用 lib/tools.js 的字面值，不改名（契约名不许改）。
    const GATE_LABELS = {
      'G0-brief': '创意闸', 'G1-bible': '设定集闸', 'G-script': '剧本闸',
      'G2-draft': '初稿闸', 'G3-continuity': '连续性闸', 'G3-reader': '读者闸',
      'G4-review': '审稿闸', 'G4-deflash': '去闪光闸', 'G5-canvas-approve': '画布批准闸',
      'G6-doubao-confirm': '生成确认闸', 'G7-publish-confirm': '发布确认闸', 'G-list': '清单闸',
    };

    // 视图装载：宿主只装载单个 client 产物（package.json exports "./client" →
    // client/panel.js），没有任何插件把 client 拆成多文件目录。
    // 所以首选 require 相对路径把 views 拉进同一个产物；
    // __DSH_CC_VIEWS__ 全局是兜底——将来若 views 被宿主单独注入（inject 或独立产物），
    // 视图会先注册到全局，这里就优先用全局的那份，避免同名实现重复。
    function loadView(name) {
      const reg = (typeof window !== 'undefined' && window.__DSH_CC_VIEWS__) || null;
      if (reg && typeof reg[name] === 'function') return reg[name];
      try {
        const mod = require(`./views/${name}.js`);
        const create = typeof mod === 'function' ? mod : (mod && (mod.default || mod.create));
        if (typeof create === 'function') return create;
      } catch { /* 相对 require 不被打包器支持时走下一步 */ }
      if (reg && typeof reg[name] === 'function') return reg[name];
      return null;
    }

    // create(ui) 内部会调 useState，所以必须在组件体内执行——
    // 直接在外层调用会让 Panel 的 hook 数量随页签切换而变化（React 报错）。
    // ViewHost 把 hook 状态装在自己身上，切页签 = 重挂载，互不污染。
    function ViewHost(props) {
      const view = props.create(props.ui);
      return h('div', { className: `${NS}-view ${NS}-view-${view.id || props.name}` }, view.render(props));
    }

    // 席位状态列表格：claimedAt / lastHandoffAt / stuckSince / sessionRef
    // 四列都由 dash() 兜底，后端回 null 时显示「—」（不显示空、也不显示 0）。
    // views/seats.js 装载不到时的兜底渲染；两处的列定义一致。
    function SeatsTable(props) {
      const { state, t } = props;
      const seats = state.seats || [];
      if (seats.length === 0) return h('p', { className: `${NS}-empty` }, t('noSeats'));
      return h('table', { className: `${NS}-seat-table` },
        h('thead', null, h('tr', null,
          h('th', null, t('seats')), h('th', null, t('seatStatus')), h('th', null, t('seatWork')),
          h('th', null, t('waCol')),
          h('th', null, t('claimedAt')), h('th', null, t('lastHandoffAt')),
          h('th', null, t('stuckSince')), h('th', null, t('session'))))),
        h('tbody', null, seats.map((s) => h('tr', { key: s.slug },
          h('td', null, `${s.name} · ${s.kind}`),
          h('td', null, `${t(s.status || 'idle')}${s.stage ? ` · ${s.stage}` : ''}`),
          h('td', null, dash(s.currentWork)),
          h('td', {
            className: `${NS}-wa-${writeScope(s).kind}`,
            title: writeScope(s).paths.join('\n'),
          }, writeScope(s).kind === 'contract'
            ? `${t('waByContract').replace('{n}', writeScope(s).paths.length)}`
            : writeScope(s).kind === 'none' ? t('waNone')
              : writeScope(s).kind === 'undeclared' ? t('waUndeclared') : t('waPending')),
          h('td', { title: dash(s.claimedAt) }, s.claimedAt ? `${age(s.claimedAt) || DASH}` : DASH),
          h('td', { title: dash(s.lastHandoffAt) }, s.lastHandoffAt ? `${age(s.lastHandoffAt) || DASH}` : DASH),
          h('td', { title: dash(s.stuckSince) }, s.stuckSince ? `${age(s.stuckSince) || DASH}${s.stuckAtGate ? ` · ${s.stuckAtGate}` : ''}` : DASH),
          h('td', null, s.sessionRef
            ? h('a', { href: `#/session/${s.sessionRef}` }, t('openSession'))
            : t('noSession')))));
    }

    // 席位写权边界（index.js:239-248 投影出的两个字段）：
    // writeAuthority 只有 'none'（零写权岗）与 null（该岗未声明，按 output_contract.paths 判定）两种值。
    // 语义红线：null ≠ 无权限 —— lib 侧对「零写权」和「未声明但有契约路径」的打回行为不同，
    // 所以这里绝不把 null 渲染成「无权限」；字段整体缺失（老数据）走 pending 占位，不编语义。
    function writeScope(seat) {
      const hasAuth = Object.prototype.hasOwnProperty.call(seat, 'writeAuthority');
      const hasPaths = Object.prototype.hasOwnProperty.call(seat, 'authorizedPaths');
      if (!hasAuth && !hasPaths) return { kind: 'pending', paths: [] };
      const paths = Array.isArray(seat.authorizedPaths) ? seat.authorizedPaths : [];
      if (seat.writeAuthority === 'none') return { kind: 'none', paths };
      if (seat.writeAuthority == null) {
        return paths.length ? { kind: 'contract', paths } : { kind: 'undeclared', paths };
      }
      return { kind: 'pending', paths }; // 未知取值：如实标未识别，不猜
    }

    function WriteScopeBlock(props) {
      const { state, t } = props;
      const seats = state.seats || [];
      if (seats.length === 0) return null;
      const label = (sc) => (sc.kind === 'none' ? t('waNone')
        : sc.kind === 'contract' ? `${t('waByContract').replace('{n}', sc.paths.length)}`
          : sc.kind === 'undeclared' ? t('waUndeclared') : t('waPending'));
      return h('div', { className: `${NS}-wa-block` },
        h('h3', null, t('waTitle')),
        h('p', { className: `${NS}-muted` }, t('waHint')),
        h('table', { className: `${NS}-wa-table` },
          h('thead', null, h('tr', null,
            h('th', null, t('seats')), h('th', null, t('waCol')), h('th', null, t('waPaths')))),
          h('tbody', null, seats.map((s) => {
            const sc = writeScope(s);
            return h('tr', { key: `wa-${s.slug}` },
              h('td', null, `${s.name} · ${s.kind}`),
              h('td', { className: `${NS}-wa-${sc.kind}` }, label(sc)),
              h('td', null, sc.paths.length
                ? h('span', { className: `${NS}-wa-paths` }, sc.paths.map((p) => h('code', { key: p }, p)))
                : DASH));
          }))));
    }

    function Panel(ctx) {
      const t = ctx.locale.bind(NS);
      const [state, setState] = React.useState(null);
      const [error, setError] = React.useState(null);
      const [tick, setTick] = React.useState(0);
      const [tab, setTab] = React.useState('focus');
      const [notes, setNotes] = React.useState([]);
      // 工作台 A 的两块数据：nextMap（今日焦点逐作品的下一步）、tree/costs（各自路由）
      const [nextMap, setNextMap] = React.useState({});
      const [tree, setTree] = React.useState(null);
      const [costs, setCosts] = React.useState(null);
      const [costsErr, setCostsErr] = React.useState(null);

      React.useEffect(() => {
        let alive = true;
        setState(null); setError(null);
        setNextMap({}); setTree(null); setCosts(null); setCostsErr(null);
        // state 是主数据：失败才整页报错（保持原行为）
        call('state', {}).then((value) => {
          if (!alive) return;
          setState(value);
          // next 按作品逐个取，组装成 {[work]: next}；单个失败只让那一项为 null，
          // 不牵连整页（focus.js 的 NextLine 见 null 会显示「读取中…」）
          (value.works || []).reduce((chain, w) => chain.then((acc) => (
            call('next', { work: w.work })
              .then((n) => { acc[w.work] = n; return acc; })
              .catch((e) => { report('missing-route:next', `work=${w.work}: ${e.message}`); acc[w.work] = null; return acc; })
          )), Promise.resolve({}))
            .then((map) => { if (alive) setNextMap(map); });
        }).catch((e) => { if (alive) setError(e.message); });
        // 路由未上线：只 /diag 回报 + 视图自己兜底，绝不本地造数据
        callGet('tree').then((v) => { if (alive) setTree(v); })
          .catch((e) => { if (alive) { setTree(null); report('missing-route:tree', e.message); } });
        callGet('costs').then((v) => { if (alive) setCosts(v); })
          .catch((e) => { if (alive) { setCosts(null); setCostsErr(e.message); report('missing-route:costs', e.message); } });
        return () => { alive = false; };
      }, [tick]);

      // 视图只通过 ui.toast 说话，状态集中在这里（最多留 4 条）
      React.useEffect(() => {
        const fn = (message, kind) => setNotes((prev) => [...prev.slice(-3), { key: `${Date.now()}-${prev.length}`, message, kind }]);
        noteListeners.add(fn);
        return () => { noteListeners.delete(fn); };
      }, []);

      // views/focus.js 调 ui.costChip(state)：costs 路由缺失或 available:false 时只标状态，
      // 绝不编造数字；有流水时按 items 合计 tokens（字段名与 views/costs.js 一致）。
      const costChip = (st) => {
        const c = costs || (st && st.costs) || null;
        if (!c || c.available !== true) {
          return chip(t('costsTitle'), costsErr ? t('pendingRoute') : t('noCosts'));
        }
        const items = c.items || c.entries || [];
        const total = items.reduce((n, i) => n + (Number(i.tokens) || 0), 0);
        return chip(t('costsTitle'), total ? `${total} ${t('costsTokens')}` : t('noCosts'));
      };

      const refresh = () => setTick((n) => n + 1);
      // 喂给 views/*.js 的共享工厂：视图里不许各自复制一份这些助手
      const ui = {
        React, h, NS, t, call, callGet, report, chip, dash, age, toast, refresh,
        StageBar, SeatsTable, GATE_LABELS, DASH, lineStages, costChip, writeScope,
      };

      if (error) {
        return h('section', { className: NS },
          h('h2', null, t('title')),
          h('p', { className: `${NS}-error` }, `${t('error')}: ${error}`),
          h('button', { onClick: refresh }, t('retry')));
      }
      if (!state) return h('section', { className: NS }, h('h2', null, t('title')), h('p', null, t('loading')));

      const gateCount = (state.works || []).reduce((n, w) => n + ((w.pendingHumanGates || []).length ? 1 : 0), 0);

      const TABS = [
        ['focus', t('tabFocus')], ['works', t('tabWorks')], ['seats', t('tabSeats')],
        ['tree', t('tabTree')],
        ['gates', `${t('tabGates')}${gateCount ? ` (${gateCount})` : ''}`], ['costs', t('tabCosts')],
      ];
      // nextMap / tree / costs 由 Panel 统一取（fail-open），视图只读 props，不自己发请求
      const props = { state, ui, refresh, nextMap, tree, costs };
      let body;
      if (tab === 'works') {
        body = (state.works || []).length === 0
          ? h('p', { className: `${NS}-empty` }, t('noWorks'))
          : h('ul', { className: `${NS}-works` }, (state.works || []).map((w) => h('li', { key: w.work },
            h('div', { className: `${NS}-work-head` }, h('b', null, w.work), h('span', null, `${t('stage')}: ${w.stage}`)),
            StageBar({ stage: w.stage }),
            (w.missingInputs || []).length
              ? h('p', { className: `${NS}-missing` }, `${t('missing')}: ${w.missingInputs.map((m) => `${m.stage}→${m.files.join(',')}`).join(' | ')}`)
              : null,
            (w.pendingHumanGates || []).length
              ? h('p', { className: `${NS}-gates` }, `${t('humanGates')}: ${w.pendingHumanGates.join(', ')}`)
              : null)));
      } else if (tab === 'seats') {
        // 写权边界区块由 Panel 自己渲染：views/seats.js 装载成功时也能看到，
        // 不必改 views/seats.js（视图只负责它自己的那张表）。
        const create = loadView('seats');
        body = h('div', { className: `${NS}-seat-wrap` },
          create
            ? h(ViewHost, { key: `seats-${tick}`, name: 'seats', create, ui, ...props })
            : SeatsTable({ state, t }),
          WriteScopeBlock({ state, t }));
      } else {
        // focus | tree | gates | costs 全部走同一装载路径：注册表优先 → require 兜底；
        // 装载不到只提示 missing-view:<name>，视图内部的路由缺失自己 fail-open（不白屏、不假成功）
        const name = tab; // focus | tree | gates | costs
        const create = loadView(name);
        body = create
          ? h(ViewHost, { key: `${name}-${tick}`, name, create, ui, ...props })
          : h('p', { className: `${NS}-empty` }, `${t('viewUnavailable')}: missing-view:${name}`);
      }

      return h('section', { className: NS },
        h('h2', null, t('title')),
        h('div', { className: `${NS}-chips` },
          chip(t('works'), state.counts && state.counts.works),
          chip(t('seats'), state.counts && state.counts.seats),
          chip(t('handoffs'), state.counts && state.counts.handoffs),
          chip(t('knowledge'), state.counts && state.counts.knowledge),
          chip(t('humanGates'), gateCount)),
        h('div', { className: `${NS}-tabs` }, TABS.map(([id, label]) => h('button', {
          key: id, className: `${NS}-tab${tab === id ? ' is-now' : ''}`,
          onClick: () => setTab(id),
        }, label))),
        h('div', { className: `${NS}-tab-body` }, body),
        notes.length
          ? h('ul', { className: `${NS}-notes` }, notes.map((n) => h('li', { key: n.key, className: `${NS}-note is-${n.kind}` }, n.message)))
          : null,
        h('p', { className: `${NS}-foot` },
          `worksRoot: ${(state.config && state.config.worksRoot) || '—'} `,
          h('button', { className: `${NS}-reload`, onClick: refresh }, t('reload'))));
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
