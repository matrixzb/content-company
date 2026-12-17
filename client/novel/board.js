/**
 * P2 Phase 2 · 章节看板视图（client/novel/board.js）——前端-only，后端契约已落地。
 *
 * 后端：lib/novel/chapters.js chaptersActions 四动作（本视图只消费这四个，别的多一个都不碰）：
 *   chapter.list    {work}                  → {work, projectDir, name, chapters[], totals}
 *   chapter.get     {work, chapter}         → {chapter, title, file, path, text, chars, segments}（无正文抛错）
 *   chapter.save    {work, chapter, text}   → {chapter, chars, backup}（写前备份；空白拒绝）
 *   chapter.summary {work, chapter, text?}  → 不带 text＝读 {chapter, exists, text, path, chars?, mtime?}；
 *                                              带 text＝存 {chapter, path, chars, backup}（覆盖前备份旧稿）
 * 传输：novelCall = (action, body) => call('novel/api', { a: action, ...body })——
 *   call 是 panel.js 的 RPC helper（POST /api/content-company/novel/api，index.js route()）。
 *
 * 交互设计参照 docs/P2-inventory-client.md §2.1（WB client.js:279-816：表格＋编辑双形态、
 * 状态 Chip、脏守卫、总结查看层）与 panel.js ArtWorkbenchView 的写法（props 解构
 * {t, work, toast, refresh}、busy/err 态、危险操作 window.confirm＋toast、保存后 refresh）。
 * 只实现 4 动作范围内的事：删除/开新章/批量补总结/人物/一致性等后端没有的动作一概不做。
 *
 * ── 两种用法 ──────────────────────────────────────────────────────────────
 * 1. 内联进 panel.js（lead 收口，照 art.js→ArtWorkbenchView 同款流程）：
 *    把 createBoard 的函数体拷进 panel.js 工厂闭包（React/h/NS/call/report 走闭包），
 *    BoardView(props) 签名不变：解构 {t, work, toast, refresh}。VIEW_COMPONENTS 键建议 'board'。
 * 2. node 测试/独立装配：import { createBoard, BOARD_LABELS } from './client/novel/board.js';
 *    const { BoardView } = createBoard({ React, h, NS, call, report });
 *
 * ── 依赖注入 ──────────────────────────────────────────────────────────────
 * createBoard(deps) 收 { React, h, NS, call, report? }：
 *   React  只需 useState/useCallback/useEffect/useRef；h 为 createElement 风格；NS 为 token 前缀；
 *   call   (op, body) => Promise<value>（panel.js 口径：{ok,value} 已拆、ok:false 已 throw）；
 *   report (key, message) 可选，自诊断用，缺省 noop。
 *
 * ── 样式/i18n ─────────────────────────────────────────────────────────────
 * 一律 className token，零内联 style；表格复用 ${NS}-cost-table、编辑框复用 ${NS}-pre、
 * 状态 Chip 复用 ${NS}-pill/${NS}-ok/${NS}-warn——如需专属 token（textarea/表格行 hover）由 lead 加。
 * 文案先走 t(key)（DICT），缺键回落 BOARD_LABELS（导出给 lead 合并 zh/en 用，共 30+ 键，
 * 键名全部 board* 前缀）。
 *
 * ── 遗留（lead 收口清单） ────────────────────────────────────────────────
 * 1. chapter.delete/setup/newchapter/summary.generate 等后端未内收，本视图无对应入口（TODO 跟进后端）。
 * 2. 状态列直接展示后端 row.status 原样字符串＋「有/缺正文」「有/缺总结」两个可点筛选 Chip；
 *    WB 的「补全缺失总结」批量按钮不做（后端无 summary.fillHead/generate）。
 * 3. DICT 键合并进 panel.js 后，BOARD_LABELS 回落即成死代码（可留可删）。
 */

/** 本地文案兜底（lead 合并 DICT 前独立渲染也能看；{n}/{p}/{title} 为插值占位）。 */
export const BOARD_LABELS = {
  chapterBoardTitle: '章节看板',
  boardNoWork: '先在工作台顶栏选一个作品。',
  boardBusy: '处理中…',
  boardChipTotal: '{n} 章',
  boardChipWritten: '已写 {n}',
  boardChipChars: '{n} 字',
  boardChipSumMissing: '缺总结 {n}',
  boardFilterAll: '全部',
  boardFilterMissingText: '缺正文',
  boardFilterMissingSum: '缺总结',
  boardColChapter: '章',
  boardColTitle: '标题',
  boardColChars: '字数',
  boardColStatus: '状态',
  boardColOps: '操作',
  boardHasText: '有正文',
  boardNoText: '缺正文',
  boardHasSum: '有总结',
  boardNoSum: '缺总结',
  boardEdit: '编辑',
  boardShowSum: '看总结',
  boardHideSum: '收起总结',
  boardEmpty: '还没有章节。',
  boardEditTitle: '第{n}章 · {title}',
  boardSegs: '{n} 段',
  boardDirty: '● 未保存',
  boardClean: '已保存',
  boardBack: '返回',
  boardSave: '保存',
  boardSaved: '已保存',
  boardBackedUp: '已备份到 {p}',
  boardDirtyConfirm: '有未保存的改动，确定不保存就离开？',
  boardOverwriteConfirm: '将覆盖已有正文（服务端会先备份原稿），确定继续？',
  boardSumTitle: '第{n}章 剧情总结',
  boardSumMissing: '这章还没有总结。',
  boardSumSave: '存总结',
  boardSumClose: '收起',
  boardSumOverwriteConfirm: '将覆盖已有总结（旧稿会先备份），确定继续？',
  boardSumSaved: '总结已存',
};

/**
 * 章节看板视图工厂。deps={React,h,NS,call,report?}；返回 {id, label, BoardView}。
 * BoardView(props)：props={t, work, toast, refresh, tick?}——与 panel.js 内联视图同构。
 */
export function createBoard(deps) {
  const { React, h, NS, call } = deps;
  const rep = (key, message) => {
    if (typeof deps.report === 'function') deps.report(key, message);
  };

  function BoardView(props) {
    const { t, work, toast, refresh } = props;
    const [list, setList] = React.useState(null); // chapter.list 回执 {chapters, totals, name, ...}
    const [filter, setFilter] = React.useState('all'); // all | missingText | missingSum
    const [detail, setDetail] = React.useState(null); // chapter.get 回执 {chapter, title, text, ...}
    const [editText, setEditText] = React.useState('');
    const [savedText, setSavedText] = React.useState(''); // 上次读取/保存成功的正文（脏判定基准）
    const [sum, setSum] = React.useState(null); // chapter.summary 读回执 {chapter, exists, text, path, ...}
    const [sumText, setSumText] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState('');

    const tr = (key, vars) => {
      let s = typeof t === 'function' ? t(key) : null;
      if (typeof s !== 'string' || s === '') s = BOARD_LABELS[key] || key;
      if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', String(v));
      return s;
    };
    const novelCall = (action, body) => call('novel/api', { a: action, ...(body || {}) });
    const say = (msg, kind) => {
      if (typeof toast === 'function') toast(msg, kind);
    };
    // 危险操作确认：沿用 ArtWorkbenchView doDelete 的 window.confirm＋toast 模式；无 window 时放行。
    const confirmDanger = (msg) =>
      typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(msg) : true;
    const isDirty = () => detail !== null && editText !== savedText;

    // ── 数据流：四动作各就各位 ────────────────────────────────────────────
    const loadList = React.useCallback(async () => {
      if (!work) return;
      setBusy(true); setErr('');
      try {
        setList(await novelCall('chapter.list', { work }));
      } catch (e) {
        setList(null); setErr(e.message); rep('board:list:fail', e.message);
      } finally { setBusy(false); }
    }, [work]);

    // 切作品/手动 refresh（tick）→ 重拉清单；编辑态残留一并清掉，防止跨作品串稿。
    React.useEffect(() => {
      setDetail(null); setEditText(''); setSavedText(''); setSum(null); setSumText('');
    }, [work]);
    React.useEffect(() => { loadList(); }, [loadList, props.tick]);

    const openChapter = async (row) => {
      if (!work || busy) return;
      setBusy(true); setErr('');
      try {
        const d = await novelCall('chapter.get', { work, chapter: row.chapter });
        setDetail(d); setEditText(d.text); setSavedText(d.text);
      } catch (e) {
        setErr(e.message); rep('board:get:fail', e.message);
      } finally { setBusy(false); }
    };

    const backToList = () => {
      if (isDirty() && !confirmDanger(tr('boardDirtyConfirm'))) return;
      setDetail(null); setEditText(''); setSavedText('');
    };

    const saveChapter = async () => {
      if (!work || !detail || busy || !isDirty()) return;
      // 覆盖已有正文＝危险操作：先 confirm（服务端保存前也会备份，双保险）。
      if (savedText.trim() !== '' && !confirmDanger(tr('boardOverwriteConfirm'))) return;
      setBusy(true); setErr('');
      try {
        const res = await novelCall('chapter.save', { work, chapter: detail.chapter, text: editText });
        setSavedText(editText);
        say(`${tr('boardSaved')} · ${res.chars} ${tr('boardColChars')} · ${tr('boardBackedUp', { p: res.backup })}`, 'ok');
        await loadList();
        if (typeof refresh === 'function') refresh();
      } catch (e) {
        setErr(e.message); say(`chapter.save · ${e.message}`, 'error'); rep('board:save:fail', e.message);
      } finally { setBusy(false); }
    };

    const openSummary = async (row) => {
      if (!work || busy) return;
      if (sum && sum.chapter === row.chapter) { setSum(null); setSumText(''); return; } // 再点收起
      setBusy(true); setErr('');
      try {
        const s = await novelCall('chapter.summary', { work, chapter: row.chapter });
        setSum(s); setSumText(s.exists ? s.text : '');
      } catch (e) {
        setSum(null); setErr(e.message); rep('board:summary:fail', e.message);
      } finally { setBusy(false); }
    };

    const saveSummary = async () => {
      if (!work || !sum || busy) return;
      if (sum.exists && sumText !== sum.text && !confirmDanger(tr('boardSumOverwriteConfirm'))) return;
      setBusy(true); setErr('');
      try {
        const res = await novelCall('chapter.summary', { work, chapter: sum.chapter, text: sumText });
        say(`${tr('boardSumSaved')}${res.backup ? ' · ' + tr('boardBackedUp', { p: res.backup }) : ''}`, 'ok');
        setSum(await novelCall('chapter.summary', { work, chapter: sum.chapter })); // 回读刷新
        await loadList(); // 行上的「缺总结」Chip 跟着翻
        if (typeof refresh === 'function') refresh();
      } catch (e) {
        setErr(e.message); say(`chapter.summary · ${e.message}`, 'error'); rep('board:summary:fail', e.message);
      } finally { setBusy(false); }
    };

    // ── 渲染 ──────────────────────────────────────────────────────────────
    if (!work) {
      return h('div', { className: `${NS}-view` },
        h('h3', null, tr('chapterBoardTitle')),
        h('p', { className: `${NS}-empty` }, tr('boardNoWork')));
    }

    const rowsAll = (list && list.chapters) || [];
    const totals = (list && list.totals) || null;
    const sumMissing = rowsAll.filter((r) => !(r.summary && r.summary.exists)).length;
    const rows = rowsAll.filter((r) => {
      if (filter === 'missingText') return !(r.chars > 0);
      if (filter === 'missingSum') return !(r.summary && r.summary.exists);
      return true;
    });

    function r_hasText(r) { return r.chars > 0; }
    function r_hasSum(r) { return Boolean(r.summary && r.summary.exists); }

    const sumPanel = sum
      ? h('div', { className: `${NS}-card` },
        h('div', { className: `${NS}-card-head` },
          h('b', null, tr('boardSumTitle', { n: sum.chapter })),
          h('span', { className: `${NS}-muted` }, sum.path || ''),
          h('button', { className: `${NS}-link`, onClick: () => { setSum(null); setSumText(''); } }, tr('boardSumClose'))),
        h('div', null,
          sum.exists ? null : h('p', { className: `${NS}-empty` }, tr('boardSumMissing')),
          h('textarea', {
            className: `${NS}-pre`, rows: 6, value: sumText,
            'aria-label': tr('boardSumTitle', { n: sum.chapter }),
            onChange: (e) => setSumText(e.target.value),
          }),
          h('div', { className: `${NS}-actions` },
            h('button', {
              className: `${NS}-primary`,
              disabled: busy || (sum.exists && sumText === sum.text) || sumText.trim() === '',
              onClick: saveSummary,
            }, tr('boardSumSave')))))
      : null;

    // ── 编辑形态（WB:427-560 收敛版：脏 Chip＋返回守卫＋保存） ────────────
    if (detail) {
      return h('div', null,
        h('div', { className: `${NS}-view` },
          h('h3', null, tr('boardEditTitle', { n: detail.chapter, title: detail.title || '' })),
          h('div', { className: `${NS}-card-head` },
            isDirty()
              ? h('span', { className: `${NS}-pill ${NS}-warn` }, tr('boardDirty'))
              : h('span', { className: `${NS}-pill ${NS}-ok` }, tr('boardClean')),
            h('span', { className: `${NS}-muted` }, `${detail.chars} ${tr('boardColChars')} · ${tr('boardSegs', { n: detail.segments })}`),
            h('button', { className: `${NS}-link`, disabled: busy, onClick: backToList }, tr('boardBack')),
            h('button', { className: `${NS}-primary`, disabled: busy || !isDirty(), onClick: saveChapter }, tr('boardSave'))),
          h('textarea', {
            className: `${NS}-pre`, rows: 18, value: editText,
            'aria-label': tr('boardEditTitle', { n: detail.chapter, title: detail.title || '' }),
            onChange: (e) => setEditText(e.target.value),
          })),
        sumPanel);
    }

    // ── 列表形态（WB:564-815 收敛版：汇总 Chip＋状态筛选＋表格） ─────────
    return h('div', null,
      h('div', { className: `${NS}-view` },
        h('h3', null, tr('chapterBoardTitle')),
        totals
          ? h('div', { className: `${NS}-track` },
            h('span', { className: `${NS}-badge` }, tr('boardChipTotal', { n: totals.chapters })),
            h('span', { className: `${NS}-badge` }, tr('boardChipWritten', { n: totals.written })),
            h('span', { className: `${NS}-badge` }, tr('boardChipChars', { n: totals.chars })),
            h('span', { className: `${NS}-badge` }, tr('boardChipSumMissing', { n: sumMissing })))
          : null,
        h('div', { className: `${NS}-tabs` },
          ['all', 'missingText', 'missingSum'].map((f) => h('button', {
            key: f,
            className: `${NS}-tab${filter === f ? ' is-now' : ''}`,
            onClick: () => setFilter(f),
          }, f === 'all' ? tr('boardFilterAll') : f === 'missingText' ? tr('boardFilterMissingText') : tr('boardFilterMissingSum')))),
        err ? h('p', { className: `${NS}-error` }, `${tr('chapterBoardTitle')}: ${err}`) : null,
        busy ? h('p', { className: `${NS}-muted` }, tr('boardBusy')) : null,
        rows.length
          ? h('table', { className: `${NS}-cost-table` },
            h('thead', null, h('tr', null,
              h('th', null, tr('boardColChapter')),
              h('th', null, tr('boardColTitle')),
              h('th', null, tr('boardColChars')),
              h('th', null, tr('boardColStatus')),
              h('th', null, tr('boardColOps')))),
            h('tbody', null, rows.map(renderRow)))
          : h('p', { className: `${NS}-empty` }, list ? tr('boardEmpty') : tr('boardBusy'))),
      sumPanel);

    function renderRow(r) {
      return h('tr', { key: r.chapter },
        h('td', null, String(r.chapter)),
        h('td', null, r.title || r.file || '—'),
        h('td', null, String(r.chars || 0)),
        h('td', null, statusChipsFor(r)),
        h('td', null, h('div', { className: `${NS}-actions` },
          h('button', { className: `${NS}-link`, disabled: busy, onClick: () => openChapter(r) }, tr('boardEdit')),
          h('button', { className: `${NS}-link`, disabled: busy, onClick: () => openSummary(r) },
            sum && sum.chapter === r.chapter ? tr('boardHideSum') : tr('boardShowSum')))));
    }

    function statusChipsFor(r) {
      return h('div', { className: `${NS}-track` },
        r_hasText(r) ? h('span', { className: `${NS}-pill ${NS}-ok` }, tr('boardHasText'))
                     : h('span', { className: `${NS}-pill ${NS}-warn` }, tr('boardNoText')),
        r_hasSum(r) ? h('span', { className: `${NS}-pill ${NS}-ok` }, tr('boardHasSum'))
                    : h('span', { className: `${NS}-pill ${NS}-warn` }, tr('boardNoSum')));
    }
  }

  return { id: 'board', label: () => (BOARD_LABELS.chapterBoardTitle), BoardView };
}