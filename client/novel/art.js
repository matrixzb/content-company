/**
 * P2 Phase 1 · 插图链客户端视图（client/novel/art.js）
 *
 * 来源：dsh-novel-workbench lib/client.js 立绘区（:5085-5179 逻辑 / :5806-5914 UI）内收，
 * 服务端动作已由 lib/novel/portraits.js 提供（portraits.list/save/delete）。
 *
 * ⚠️ 状态（12-18 收口）：本视图已内联进 client/panel.js（ArtWorkbenchView，注册进
 *   VIEW_COMPONENTS['art']＋NAV），运行时以 panel.js 内联版为准，本文件留档参考。
 *   ★ 内联版传输走 call('novel/api')（CC novel 端点 /api/content-company/novel/api），
 *     非 studioCall（那是 /novel-studio/api/ 工坊端点）——portraits.* 合进的是 CC novel 端点。
 *   原约定（lead m00168）：本文件只交付 create(ui)，不自行注册视图。宿主可用 window.__DSH_CC_ART__ 拿到 create。
 *   - ui 契约沿用 client/views/*.js：create(ui) 收 {React, h, NS, t, toast, report}，
 *     返回 {id, label, render}；render(props) 的 props 与 panel.js 内联视图同构
 *     （{work, operator, refresh, toast, tick, active}）。
 *   - 传输：优先用 ui.studioCall(action, body)（panel.js:344，{a, ...body} POST、
 *     拆 {ok,value}）；没有时回退到 POST /api/content-company/novel/api——
 *     CC 侧 novel 端点在 index.js:1519，portraits 三动作合并进 ACTIONS 后走这里。
 *   - 样式：一律 className token（panel.js token CSS），零内联 style；缩略图尺寸用
 *     <img width> 原生属性兜底。art 专属 token（缩略图框/上传行）若要进 panel.js
 *     CSS，键名见文末 ART_TOKENS 备注，由 lead 加。
 *   - 文案：先走 ui.t(key)（DICT i18n 合并由 lead 做），DICT 缺键时回落
 *     ART_LABELS 本地默认，不阻塞渲染。
 *
 * 遗留（lead 收口清单）：
 *   1. 卡片选择：CC 没有文件清单动作（files.list 未内收），本视图先让用户手填角色卡
 *      路径（如 人物/角色A.json）。若要卡片下拉，需 lead 决定内收 files.list 或
 *      给 portraits.list 加「列目录」模式。
 *   2. DICT 键：artTitle/artCardPath/artRefresh/artUpload/artDelete/artEmpty/...
 *      （见 ART_LABELS 的键）合并进 panel.js DICT。
 *   3. 注册：把 create 挂进 VIEW_COMPONENTS（键建议 'art'）+ 顶栏 nav 条目。
 */
(function (root) {
  'use strict';

  /** 本地文案兜底（DICT 合并前也能看）。 */
  const ART_LABELS = {
    artTitle: '插图链 · 角色立绘',
    artCardPath: '角色卡路径（.json，作品目录内）',
    artCardPathPh: '人物/角色A.json',
    artLoad: '加载',
    artUpload: '上传立绘…',
    artUploadHint: '选图片文件 → 落进卡片「立绘」字段（png/jpg/webp/gif/avif，≤12MB）',
    artDelete: '删',
    artDeleteConfirm: '确定删这张？（删除即备份到 备份/立绘/，不是真删）',
    artEmpty: '还没有立绘：填卡片路径加载，或直接上传。',
    artNoWork: '先在工作台顶栏选一个作品。',
    artOthers: '目录里还有 {n} 张图没挂到这张卡。',
    artBusy: '处理中…',
    artBackedUp: '已备份到 {p}',
    artCard: '角色卡',
  };

  const ART_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'];
  const MAX_BYTES = 12 * 1024 * 1024;

  function create(ui) {
    const { React, h, NS } = ui;

    const tr = (key, vars) => {
      let s = ui.t ? ui.t(key) : null;
      if (typeof s !== 'string' || !s) s = ART_LABELS[key] || key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', String(v));
      return s;
    };

    // 传输：ui.studioCall 优先；否则直连 CC 的 novel 端点（与 panel.js studioCall 同口径）。
    const fallbackCall = async (action, body) => {
      const url = new URL('api/content-company/novel/api', document.baseURI).pathname;
      const res = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ a: action, ...(body || {}) }),
      });
      const payload = await res.json().catch(() => null);
      if (payload && payload.ok === false) {
        throw new Error(String((payload.error && payload.error.message) || payload.message || 'novel rejected'));
      }
      if (!res.ok && !payload) throw new Error('novel HTTP ' + res.status);
      return payload && payload.value !== undefined ? payload.value : payload;
    };
    const call = typeof ui.studioCall === 'function' ? ui.studioCall : fallbackCall;

    const toast = (msg, kind) => {
      if (typeof ui.toast === 'function') ui.toast(msg, kind);
      else if (typeof ui.report === 'function') ui.report('art:toast', msg);
    };

    function ArtView(props) {
      const work = props && props.work;
      const [cardPath, setCardPath] = React.useState('');
      const [data, setData] = React.useState(null); // {rel,card,name,dir,field,items,othersCount}
      const [err, setErr] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const fileRef = React.useRef(null);

      const load = React.useCallback(async (path) => {
        if (!work) return;
        const p = String(path || '').trim();
        if (!p) { setErr(''); setData(null); return; }
        setBusy(true); setErr('');
        try {
          setData(await call('portraits.list', { work, path: p }));
        } catch (e) {
          setData(null); setErr(e.message);
          if (typeof ui.report === 'function') ui.report('art:list:fail', e.message);
        } finally { setBusy(false); }
      }, [work, call]);

      // 卡片路径变了就加载（去抖 300ms，输入即所见）。
      React.useEffect(() => {
        const t = setTimeout(() => { load(cardPath); }, 300);
        return () => clearTimeout(t);
      }, [cardPath, load, props.tick]);

      const doUpload = (ev) => {
        const file = ev.target.files && ev.target.files[0];
        ev.target.value = ''; // 同一文件可再选
        if (!file || !work) return;
        const low = file.name.toLowerCase();
        if (!ART_EXTS.some((x) => low.endsWith(x))) { toast(tr('artUploadHint'), 'error'); return; }
        if (file.size > MAX_BYTES) { toast(tr('artUploadHint'), 'error'); return; }
        const reader = new FileReader();
        reader.onload = async () => {
          setBusy(true); setErr('');
          try {
            const res = await call('portraits.save', { work, path: cardPath, name: file.name, data: String(reader.result) });
            toast(`${tr('artCard')}: ${res.file}`, 'ok');
            await load(cardPath);
            if (typeof props.refresh === 'function') props.refresh();
          } catch (e) {
            setErr(e.message); toast(`portraits.save · ${e.message}`, 'error');
            if (typeof ui.report === 'function') ui.report('art:save:fail', e.message);
          } finally { setBusy(false); }
        };
        reader.readAsDataURL(file);
      };

      const doDelete = async (file) => {
        if (!work) return;
        if (typeof window !== 'undefined' && window.confirm && !window.confirm(tr('artDeleteConfirm'))) return;
        setBusy(true); setErr('');
        try {
          const res = await call('portraits.delete', { work, path: cardPath, file });
          toast(tr('artBackedUp', { p: res.backup }), 'ok');
          await load(cardPath);
          if (typeof props.refresh === 'function') props.refresh();
        } catch (e) {
          setErr(e.message); toast(`portraits.delete · ${e.message}`, 'error');
          if (typeof ui.report === 'function') ui.report('art:delete:fail', e.message);
        } finally { setBusy(false); }
      };

      if (!work) return h('div', { className: `${NS}-view` }, h('h3', null, tr('artTitle')), h('p', { className: `${NS}-empty` }, tr('artNoWork')));

      const items = (data && data.items) || [];
      return h('div', { className: `${NS}-view` },
        h('h3', null, tr('artTitle')),

        h('div', { className: `${NS}-form` },
          h('input', {
            className: `${NS}-input`, type: 'text', value: cardPath,
            placeholder: tr('artCardPathPh'), 'aria-label': tr('artCardPath'),
            onChange: (e) => setCardPath(e.target.value),
          }),
          h('button', { className: `${NS}-primary`, disabled: busy || !cardPath.trim(), onClick: () => load(cardPath) }, tr('artLoad')),
          h('button', { className: `${NS}-primary`, disabled: busy || !cardPath.trim(), onClick: () => fileRef.current && fileRef.current.click() }, tr('artUpload')),
          // hidden 属性 = 原生 display:none，不用内联 style（点击仍可触发）。
          h('input', { ref: fileRef, type: 'file', accept: ART_EXTS.join(','), hidden: true, onChange: doUpload })),
        h('p', { className: `${NS}-muted` }, tr('artUploadHint')),

        err ? h('p', { className: `${NS}-error` }, `${tr('artTitle')}: ${err}`) : null,
        busy ? h('p', { className: `${NS}-muted` }, tr('artBusy')) : null,

        data && items.length
          ? h('div', { className: `${NS}-card-grid` }, items.map((it) => h('div', { key: it.file, className: `${NS}-card` },
            h('img', { src: it.dataUrl, alt: it.file, width: 160, loading: 'lazy' }),
            h('div', { className: `${NS}-card-head` },
              h('b', null, it.file),
              h('span', { className: `${NS}-badge` }, `${Math.max(1, Math.round(it.bytes / 1024))} KB`)),
            h('div', { className: `${NS}-actions` },
              h('button', { className: `${NS}-link`, disabled: busy, onClick: () => doDelete(it.file) }, tr('artDelete'))))))
          : h('p', { className: `${NS}-empty` }, tr('artEmpty')),

        data && data.othersCount
          ? h('p', { className: `${NS}-muted` }, tr('artOthers', { n: data.othersCount }))
          : null,

        data ? h('p', { className: `${NS}-foot` },
          `${tr('artCard')}: ${data.rel || cardPath} · ${tr('artCard')}: ${data.field || '—'}`) : null);
    }

    return { id: 'art', label: () => tr('artTitle'), render: (props) => h(ArtView, props) };
  }

  // 宿主取件口（注册由 lead 收口做，本文件不写 __DSH_CC_VIEWS__）。
  root.__DSH_CC_ART__ = { create, ART_LABELS, ART_EXTS };
  try {
    if (typeof module === 'object' && module && module.exports) module.exports = create;
  } catch { /* 浏览器脚本环境没有 module */ }
}(typeof window !== 'undefined' ? window : globalThis));
