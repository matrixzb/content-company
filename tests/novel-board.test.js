/**
 * P2 Phase 2 · board.js（章节看板视图）契约测试。
 *
 * 策略：board.js 是前端-only 视图工厂，依赖注入 {React,h,NS,call,report?}。
 * 用迷你 React（槽位式 useState/useCallback/useEffect/useRef，尊重 deps 比较）
 * ＋ h 元素树 ＋ call mock，验证 board.js 对 chaptersActions 四动作的消费契约：
 *   - 传输形状：一律 call('novel/api', {a:<动作>, ...body})；
 *   - 挂载即拉 chapter.list，行/汇总 Chip/状态 Chip 按 chapters[]/totals 渲染；
 *   - 编辑流：chapter.get → textarea 脏判定 → chapter.save（覆盖已有正文先 confirm）
 *     → toast 报备份路径 → refresh() ＋ 重拉清单；
 *   - 总结流：chapter.summary 读（exists:false 也给 textarea）→ 存（带 text，覆盖先 confirm）
 *     → 回读 → toast；
 *   - 危险操作确认闸：window.confirm 返回 false 时不发保存动作；
 *   - 筛选 tab、无 work 空态、list 抛错显 err＋report、t 缺键回落 BOARD_LABELS。
 * 另附 1 条真后端集成：mock call 直接路由到 lib/novel/chapters.js chaptersActions（真落盘，
 * 夹具口径同 tests/novel-chapters.test.js：makeFakeCtx＋seedWork＋deps={store:kvStore,cfg:{worksRoot}}）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createBoard, BOARD_LABELS } from '../client/novel/board.js';
import { chaptersActions } from '../lib/novel/chapters.js';
import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';
import { stateDirOf } from '../lib/novel/core/workspace.js';

const NS = 'content-company';

// ── 迷你 h：元素树 {type, props, children} ────────────────────────────────
function h(type, props, ...children) {
  return {
    type,
    props: props || {},
    children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true),
  };
}
function* walk(node) {
  if (node === null || node === undefined || typeof node !== 'object') return;
  yield node;
  for (const c of node.children || []) yield* walk(c);
}
function textOf(node) {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string') return node;
  if (typeof node !== 'object') return String(node);
  return (node.children || []).map(textOf).join('');
}
function findAll(node, pred) {
  const out = [];
  for (const n of walk(node)) if (pred(n)) out.push(n);
  return out;
}
const buttons = (tree, label) => findAll(tree, (n) => n.type === 'button' && textOf(n) === label);
const findTextarea = (tree) => findAll(tree, (n) => n.type === 'textarea')[0] || null;

// ── 迷你 React：槽位式 hook；渲染循环支持脏标记多 pass ────────────────────
function makeHarness(React, BoardView, props) {
  let slots = [];
  let cursor = 0;
  let dirty = false;
  let effects = [];
  Object.assign(React, {
    useState(init) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init;
      const idx = i;
      return [
        slots[i],
        (v) => {
          const next = typeof v === 'function' ? v(slots[idx]) : v;
          if (!Object.is(next, slots[idx])) { slots[idx] = next; dirty = true; }
        },
      ];
    },
    useCallback(fn, deps) {
      const i = cursor++;
      const prev = slots[i];
      const same = prev && deps && prev.d.length === deps.length && deps.every((d, k) => Object.is(d, prev.d[k]));
      if (!same) slots[i] = { d: deps || [], fn };
      return slots[i].fn;
    },
    useEffect(fn, deps) {
      const i = cursor++;
      const prev = slots[i];
      const changed = !prev || !prev.d || !deps || prev.d.length !== deps.length || deps.some((d, k) => !Object.is(d, prev.d[k]));
      slots[i] = { d: deps || [] };
      if (changed) effects.push(fn);
    },
    useRef(init) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = { current: init };
      return slots[i];
    },
  });
  return {
    render() {
      for (let pass = 0; pass < 50; pass++) {
        cursor = 0;
        effects = [];
        dirty = false;
        const tree = BoardView(props);
        for (const fn of effects) fn();
        if (!dirty) return tree;
      }
      throw new Error('harness: render pass cap exceeded');
    },
  };
}
// 多轮 event loop 排空：mock 动作是微任务级，真后端（T8）是 fs I/O，需要给 libuv 线程池留时间。
const settle = async (times = 3) => {
  for (let i = 0; i < times; i++) await new Promise((r) => setTimeout(r, 10));
};

// ── canned 回执（形状对齐 lib/novel/chapters.js 四动作） ───────────────────
const row1 = {
  chapter: 1, title: '第一章', file: '第1章 初露锋芒.txt', path: '/book/第1章 初露锋芒.txt',
  chars: 1200, bytes: 2400, segments: 3, altFiles: [],
  summary: { path: '', files: [], exists: false },
  comment: { path: '', exists: false, score: null, count: 0 },
  run: { dir: '', exists: false, rounds: [], drafts: 0 },
  marks: { good: 0, bad: 0, pools: 0 },
  annotations: { open: 0, resolved: 0, total: 0 },
  pack: { path: '', exists: false, bytes: 0, mtime: 0 },
  tension: null, override: '', status: 'written',
};
const row2 = {
  ...row1, chapter: 2, title: '第二章', file: '第2章 再起波澜.txt', path: '/book/第2章 再起波澜.txt',
  chars: 0, bytes: 0, segments: 0,
  summary: { path: '/book/剧情/第2章 剧情总结.md', files: ['第2章 剧情总结.md'], exists: true },
  status: 'draft',
};
const listResp = {
  work: 'w1', projectDir: '/book', name: '书一',
  chapters: [row1, row2],
  totals: { chapters: 2, written: 1, chars: 1200, good: 0, bad: 0, openAnnotations: 0, packs: 0, scored: 0, avgScore: null },
};
const getResp = { chapter: 1, title: '第一章', file: row1.file, path: row1.path, text: '正文第一句。\n\n第二段。', chars: 1200, segments: 3 };

function setup(overrides = {}) {
  const calls = [];
  const toasts = [];
  const reports = [];
  const refreshes = [];
  const handlers = {
    'chapter.list': () => listResp,
    'chapter.get': () => getResp,
    'chapter.save': (body) => ({ chapter: body.chapter, chars: String(body.text).trim().length, backup: '/state/备份/第1章 x.txt' }),
    'chapter.summary': (body) => (body.text === undefined
      ? { chapter: 1, exists: true, text: '旧总结', path: '/book/剧情/第1章 剧情总结.md', chars: 3, mtime: 1 }
      : { chapter: 1, path: '/book/剧情/第1章 剧情总结.md', chars: String(body.text).length, backup: '' }),
    ...(overrides.actions || {}),
  };
  const call = async (op, body) => {
    calls.push({ op, body });
    const a = body && body.a;
    if (!(a in handlers)) throw new Error(`未内收的动作：${a}`);
    return handlers[a](body || {});
  };
  const React = {}; // 同一可变引用先给 createBoard，再由 makeHarness 填 hook 实现
  const { BoardView } = createBoard({ React, h, NS, call, report: (k, m) => reports.push({ k, m }) });
  const props = { t: () => '', work: 'w1', toast: (msg, kind) => toasts.push({ msg, kind }), refresh: () => refreshes.push(1), tick: 0, ...(overrides.props || {}) };
  const harness = makeHarness(React, BoardView, props);
  return { calls, toasts, reports, refreshes, props, harness };
}

test.after(() => { delete globalThis.window; });

/** 挂载→等清单落地→重渲，返回首屏树。 */
async function mount(s) {
  s.harness.render();
  await settle();
  return s.harness.render();
}

// ── T1 挂载即拉清单，按契约形状消费 chapters[]/totals ─────────────────────
test('board 挂载：chapter.list 传输形状＋行/汇总 Chip/状态 Chip 渲染', async () => {
  const s = setup();
  const tree = await mount(s);
  assert.deepEqual(s.calls[0], { op: 'novel/api', body: { a: 'chapter.list', work: 'w1' } });
  const text = textOf(tree);
  assert.ok(text.includes('章节看板'), '标题');
  assert.ok(text.includes('2 章') && text.includes('已写 1') && text.includes('1200 字'), '汇总 Chip');
  assert.ok(text.includes('缺总结 1'), '汇总里的缺总结数');
  assert.ok(text.includes('第一章') && text.includes('第二章'), '两行都在');
  assert.ok(text.includes('有正文') && text.includes('缺正文'), 'row1 有正文 / row2 缺正文 Chip');
  assert.ok(text.includes('有总结') && text.includes('缺总结'), 'row2 有总结 / row1 缺总结 Chip');
  assert.ok(text.includes('编辑') && text.includes('看总结'), '行操作');
});

// ── T2 无 work → 空态，不发任何请求 ──────────────────────────────────────
test('board 无 work：空态 boardNoWork，零请求', () => {
  const s = setup({ props: { work: '' } });
  const tree = s.harness.render();
  assert.ok(textOf(tree).includes('先在工作台顶栏选一个作品'));
  assert.equal(s.calls.length, 0);
});

// ── T3 编辑流：get → 脏 → save（confirm 闸＋toast 备份＋refresh） ─────────
test('board 编辑流：chapter.get/save 契约＋toast 备份路径＋保存后重拉清单', async () => {
  const s = setup();
  let tree = await mount(s);
  const editBtns = buttons(tree, '编辑');
  assert.equal(editBtns.length, 2);
  editBtns[0].props.onClick();
  await settle();
  tree = s.harness.render();
  assert.deepEqual(s.calls.filter((c) => c.body.a === 'chapter.get')[0],
    { op: 'novel/api', body: { a: 'chapter.get', work: 'w1', chapter: 1 } });
  const ta = findTextarea(tree);
  assert.ok(ta, '编辑形态应有 textarea');
  assert.equal(ta.props.value, getResp.text);
  assert.ok(textOf(tree).includes('已保存'), '初始脏 chip 为已保存');
  ta.props.onChange({ target: { value: '改过的正文' } });
  tree = s.harness.render();
  assert.ok(textOf(tree).includes('● 未保存'), '脏 chip');
  const saveBtn = buttons(tree, '保存')[0];
  assert.equal(saveBtn.props.disabled, false, '脏态可保存');
  saveBtn.props.onClick();
  await settle();
  tree = s.harness.render();
  assert.deepEqual(s.calls.filter((c) => c.body.a === 'chapter.save')[0],
    { op: 'novel/api', body: { a: 'chapter.save', work: 'w1', chapter: 1, text: '改过的正文' } });
  assert.ok(s.toasts.some((x) => x.kind === 'ok' && x.msg.includes('已备份到 /state/备份/第1章 x.txt')), 'toast 报备份路径');
  assert.ok(s.refreshes.length >= 1, '保存成功后 refresh()');
  assert.ok(s.calls.filter((c) => c.body.a === 'chapter.list').length >= 2, '保存后重拉清单');
  assert.ok(textOf(tree).includes('已保存'), '保存后回到干净态');
});

test('board 保存闸：覆盖已有正文先 confirm，false 拦截不发 chapter.save', async () => {
  const s = setup();
  let tree = await mount(s);
  buttons(tree, '编辑')[0].props.onClick();
  await settle();
  tree = s.harness.render();
  findTextarea(tree).props.onChange({ target: { value: 'x' } });
  tree = s.harness.render();
  globalThis.window = { confirm: () => false };
  buttons(tree, '保存')[0].props.onClick();
  await settle();
  assert.equal(s.calls.filter((c) => c.body.a === 'chapter.save').length, 0, 'confirm false 拦截保存');
  assert.ok(textOf(s.harness.render()).includes('● 未保存'), '仍停在脏态');
  delete globalThis.window;
});

test('board 返回闸：干净态直接回列表，脏态需 confirm（false 留下）', async () => {
  const s = setup();
  let tree = await mount(s);
  buttons(tree, '编辑')[0].props.onClick();
  await settle();
  tree = s.harness.render();
  buttons(tree, '返回')[0].props.onClick();
  tree = s.harness.render();
  assert.ok(textOf(tree).includes('章节看板'), '干净态返回成功');
  buttons(tree, '编辑')[0].props.onClick();
  await settle();
  tree = s.harness.render();
  findTextarea(tree).props.onChange({ target: { value: 'y' } });
  tree = s.harness.render();
  globalThis.window = { confirm: () => false };
  buttons(tree, '返回')[0].props.onClick();
  tree = s.harness.render();
  assert.ok(findTextarea(tree), 'confirm false 留在编辑形态');
  delete globalThis.window;
});

// ── T4 总结流：读 → 输入 → 存（覆盖先 confirm）→ 回读 → 收起 ─────────────
test('board 总结流：chapter.summary 读/存契约＋覆盖 confirm 闸＋回读', async () => {
  const s = setup();
  let tree = await mount(s);
  buttons(tree, '看总结')[0].props.onClick();
  await settle();
  tree = s.harness.render();
  assert.deepEqual(s.calls.filter((c) => c.body.a === 'chapter.summary' && c.body.text === undefined)[0],
    { op: 'novel/api', body: { a: 'chapter.summary', work: 'w1', chapter: 1 } });
  // 总结正文在 textarea 的 value prop 里（textOf 只收子节点，收不到 props）
  assert.equal(findTextarea(tree).props.value, '旧总结', '面板显示总结正文');
  findTextarea(tree).props.onChange({ target: { value: '新总结内容' } });
  tree = s.harness.render();
  globalThis.window = { confirm: () => false };
  buttons(tree, '存总结')[0].props.onClick();
  await settle();
  assert.equal(s.calls.filter((c) => c.body.a === 'chapter.summary' && c.body.text !== undefined).length, 0, 'confirm false 拦截存总结');
  globalThis.window = { confirm: () => true };
  buttons(tree, '存总结')[0].props.onClick();
  await settle();
  tree = s.harness.render();
  assert.deepEqual(s.calls.filter((c) => c.body.a === 'chapter.summary' && c.body.text !== undefined)[0],
    { op: 'novel/api', body: { a: 'chapter.summary', work: 'w1', chapter: 1, text: '新总结内容' } });
  assert.ok(s.toasts.some((x) => x.msg.includes('总结已存')), 'toast');
  assert.ok(s.calls.filter((c) => c.body.a === 'chapter.summary' && c.body.text === undefined).length >= 2, '存完回读刷新');
  delete globalThis.window;
  buttons(tree, '收起总结')[0].props.onClick();
  tree = s.harness.render();
  assert.equal(findTextarea(tree), null, '收起后总结面板消失');
});

// ── T5 筛选 tab ───────────────────────────────────────────────────────────
test('board 筛选：缺总结/缺正文 tab 过滤行', async () => {
  const s = setup();
  let tree = await mount(s);
  buttons(tree, '缺总结')[0].props.onClick();
  tree = s.harness.render();
  let text = textOf(tree);
  assert.ok(text.includes('第一章'), 'row1 缺总结在');
  assert.ok(!text.includes('第二章'), 'row2 有总结被滤掉');
  buttons(tree, '缺正文')[0].props.onClick();
  tree = s.harness.render();
  text = textOf(tree);
  assert.ok(text.includes('第二章'), 'row2 缺正文在');
  assert.ok(!text.includes('第一章'), 'row1 有正文被滤掉');
});

// ── T6 list 抛错 → err 展示＋report 自诊断 ────────────────────────────────
test('board list 抛错：err 上屏＋report 埋点', async () => {
  const s = setup({ actions: { 'chapter.list': () => { throw new Error('boom'); } } });
  s.harness.render();
  await settle();
  const tree = s.harness.render();
  assert.ok(textOf(tree).includes('boom'), 'err 文案上屏');
  assert.ok(s.reports.some((r) => r.k === 'board:list:fail'), 'report 埋点');
});

// ── T7 BOARD_LABELS 兜底：t 缺键时回落本地文案 ───────────────────────────
test('board 文案兜底：t 返回空 → BOARD_LABELS 生效', async () => {
  const s = setup({ props: { t: () => '' } });
  const tree = await mount(s);
  const text = textOf(tree);
  assert.ok(text.includes(BOARD_LABELS.chapterBoardTitle));
  assert.ok(text.includes(BOARD_LABELS.boardChipTotal.replace('{n}', '2')));
});

// ── T8 真后端集成：mock call 路由到 chaptersActions，真落盘 ───────────────
test('board × chaptersActions 真集成：list/get/save/summary 全链路落盘', async (t) => {
  const worksRoot = mkTmp('cc-board-wr-');
  const bookDir = mkTmp('cc-board-book-');
  fs.mkdirSync(bookDir, { recursive: true });
  const CH1 = '第一章的正文，两段之间空一行。\n\n第二段内容，字数足够统计。';
  fs.writeFileSync(path.join(bookDir, '第1章 初露锋芒.txt'), CH1, 'utf8');
  const fx = makeFakeCtx({ worksRoot });
  t.after(() => fx.dispose());
  await fx.ready();
  fx.seedWork({ id: 'board-book', projectDir: bookDir });
  const deps = { store: fx.kvStore, cfg: { worksRoot } };
  const calls = [];
  const toasts = [];
  const call = async (op, body) => {
    calls.push({ op, body });
    assert.equal(op, 'novel/api', '只走 novel/api 路由');
    return chaptersActions[body.a](body, deps); // handler(body, deps) 回裸值；body 多带的 a 键无害
  };
  const React = {};
  const { BoardView } = createBoard({ React, h, NS, call }); // h = 本文件顶部的迷你 createElement
  const harness = makeHarness(React, BoardView, { t: () => '', work: 'board-book', toast: (m, k) => toasts.push({ m, k }), refresh: () => {}, tick: 0 });
  let tree = harness.render();
  await settle();
  tree = harness.render();
  const text = textOf(tree);
  assert.ok(text.includes('第一章的正文'), '真标题（正文首行）上屏');
  // 编辑→改→存：真落盘＋真备份
  buttons(tree, '编辑')[0].props.onClick();
  await settle();
  tree = harness.render();
  const ta = findTextarea(tree);
  assert.equal(ta.props.value, CH1, 'chapter.get 真正文');
  ta.props.onChange({ target: { value: CH1 + '\n\n第三段。' } });
  tree = harness.render();
  buttons(tree, '保存')[0].props.onClick();
  await settle();
  tree = harness.render();
  assert.equal(fs.readFileSync(path.join(bookDir, '第1章 初露锋芒.txt'), 'utf8'), CH1 + '\n\n第三段。', 'save 真写盘');
  const bakDir = path.join(stateDirOf(bookDir), '备份');
  const baks = fs.readdirSync(bakDir).filter((f) => /^第1章 .*\.txt$/.test(f));
  assert.equal(baks.length, 1, '★写前备份恰好一份');
  assert.equal(fs.readFileSync(path.join(bakDir, baks[0]), 'utf8'), CH1, '备份里是改之前的旧稿');
  // 保存后停在编辑形态（干净态）→ 返回列表再点「看总结」
  buttons(tree, '返回')[0].props.onClick();
  tree = harness.render();
  buttons(tree, '看总结')[0].props.onClick();
  await settle();
  tree = harness.render();
  assert.ok(textOf(tree).includes('这章还没有总结'), '真后端 exists:false 空态');
  findTextarea(tree).props.onChange({ target: { value: '本章讲了主角初露锋芒。' } });
  tree = harness.render();
  buttons(tree, '存总结')[0].props.onClick();
  await settle();
  tree = harness.render();
  assert.equal(fs.readFileSync(path.join(bookDir, '剧情', '第1章 剧情总结.md'), 'utf8'), '本章讲了主角初露锋芒。', 'summary 真写盘');
  assert.equal(findTextarea(tree).props.value, '本章讲了主角初露锋芒。', '回读上屏（textarea value）');
  assert.ok(toasts.some((x) => x.m.includes('总结已存')), 'toast');
});