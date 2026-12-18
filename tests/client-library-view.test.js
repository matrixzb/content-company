// 成品书库视图（P2 · library）接线测试。
// 面板 JS 是 IIFE 内联件，用 new Function 注入 {window, document, fetch} 取出注册表，
// 配一个极简 React（组件实例路径槽位 + 脏标记重渲染）挂载 LibraryView，
// novel/api 路由到真实后端（makeFakeCtx → h.post），其余通道（diag）吞掉。
// 覆盖：无作品提示 / 小文件直传全流程 / >2MB 分片动作序 / rules 增删还原彻底删恢复缺省 /
// files 读改存追加新建绑定移动删除 / 传输形状与源码契约。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeFakeCtx, mkTmp } from './helpers/fake-ctx.js';

/** 夹具：一本设定齐全的书（与 novel-library.test.js 同构，那边未导出故本地复制）。 */
function seedBook(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '大纲.md'), '# 大纲\n全书章节骨架。');
  fs.mkdirSync(path.join(dir, '设定'), { recursive: true });
  fs.writeFileSync(path.join(dir, '设定', '立项.md'), '# 立项');
  fs.writeFileSync(path.join(dir, '设定', '世界观.md'), '# 世界观');
  fs.writeFileSync(path.join(dir, '设定', '人物设定.md'), '# 人物总表');
  fs.writeFileSync(path.join(dir, '设定', '_口径.md'), '# 口径');
  fs.writeFileSync(path.join(dir, '设定', '道具与增益台账.md'), '# 台账');
  fs.writeFileSync(path.join(dir, '设定', '00-原始设定案.md'), '# 原始设定案');
  fs.mkdirSync(path.join(dir, '人物'), { recursive: true });
  fs.writeFileSync(path.join(dir, '人物', '阿岩.json'), JSON.stringify({ name: '阿岩' }));
  fs.mkdirSync(path.join(dir, '剧情'), { recursive: true });
  fs.writeFileSync(path.join(dir, '剧情', '第1章 剧情总结.md'), '# 第1章总结');
  fs.writeFileSync(path.join(dir, '第1章 初露锋芒.txt'), '第一章正文。');
  fs.writeFileSync(path.join(dir, '第2章 再起波澜.txt'), '第二章正文。');
  fs.writeFileSync(path.join(dir, '说明.md'), '# 项目说明');
  return dir;
}

const SRC = fs.readFileSync(new URL('../client/panel.js', import.meta.url), 'utf8');
const NOVEL_API = '/api/content-company/novel/api';

// ---------------------------------------------------------------------------
// 极简 React
// ---------------------------------------------------------------------------

function makeMiniReact() {
  const instances = new Map();
  let current = null;
  let pendingEffects = [];
  let dirty = false;

  const React = {
    createElement(type, props, ...children) {
      const flat = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true);
      return { type, props: props || {}, children: flat };
    },
    useState(init) {
      const inst = current;
      const i = inst.cursor++;
      if (!(i in inst.slots)) inst.slots[i] = typeof init === 'function' ? init() : init;
      return [inst.slots[i], (v) => {
        const next = typeof v === 'function' ? v(inst.slots[i]) : v;
        if (!Object.is(next, inst.slots[i])) { inst.slots[i] = next; dirty = true; }
      }];
    },
    useCallback(fn, deps) {
      const inst = current;
      const i = inst.cursor++;
      const prev = inst.slots[i];
      const same = prev && deps && prev.d.length === deps.length && deps.every((d, k) => Object.is(d, prev.d[k]));
      if (!same) inst.slots[i] = { d: deps || [], fn };
      return inst.slots[i].fn;
    },
    useEffect(fn, deps) {
      const inst = current;
      const i = inst.cursor++;
      const prev = inst.slots[i];
      const changed = !prev || !prev.d || !deps || prev.d.length !== deps.length || deps.some((d, k) => !Object.is(d, prev.d[k]));
      inst.slots[i] = { d: deps || [] };
      if (changed) pendingEffects.push(fn);
    },
    useRef(init) {
      const inst = current;
      const i = inst.cursor++;
      if (!(i in inst.slots)) inst.slots[i] = { current: init };
      return inst.slots[i];
    },
  };

  function renderNode(node, rootPath) {
    if (node === null || node === undefined || typeof node !== 'object') return node;
    if (typeof node.type === 'function') {
      const p = `${rootPath}@${node.type.name || 'anon'}`;
      let inst = instances.get(p);
      if (!inst) { inst = { slots: [] }; instances.set(p, inst); }
      const prev = current;
      current = inst;
      inst.cursor = 0;
      let sub;
      try { sub = node.type(node.props); } finally { current = prev; }
      return renderNode(sub, p);
    }
    return { type: node.type, props: node.props, children: node.children.map((c, i) => renderNode(c, `${rootPath}.${i}`)) };
  }

  function render(Component, props) {
    for (let pass = 0; pass < 60; pass += 1) {
      pendingEffects = [];
      dirty = false;
      const tree = renderNode({ type: Component, props, children: [] }, '@root');
      for (const fn of pendingEffects) fn();
      if (!dirty) return tree;
    }
    throw new Error('harness: render pass cap exceeded');
  }

  function reset() { instances.clear(); pendingEffects = []; dirty = false; current = null; }

  return { React, render, reset };
}

const mini = makeMiniReact();

// ---------------------------------------------------------------------------
// 树工具
// ---------------------------------------------------------------------------

function* walk(node) {
  if (node === null || node === undefined || typeof node !== 'object') return;
  yield node;
  for (const c of node.children || []) yield* walk(c);
}

function textOf(node) {
  if (node === null || node === undefined) return '';
  if (typeof node !== 'object') return String(node);
  return (node.children || []).map(textOf).join('');
}

function findAll(node, pred) {
  const out = [];
  for (const n of walk(node)) if (pred(n)) out.push(n);
  return out;
}

function withParents(root) {
  const map = new Map();
  for (const n of walk(root)) for (const c of n.children || []) if (typeof c === 'object' && c !== null) map.set(c, n);
  return map;
}

/** 文件行：children 里有 span(text===rel) 的 div。others:true 要求同时有 select（未归类行带归类下拉）。 */
function pickRow(tree, rel, opts = {}) {
  return findAll(tree, (n) => {
    if (n.type !== 'div') return false;
    const kids = n.children || [];
    if (!kids.some((c) => c.type === 'span' && textOf(c) === rel)) return false;
    const hasSelect = kids.some((c) => c.type === 'select');
    if (opts.others !== undefined && hasSelect !== opts.others) return false;
    return true;
  })[0];
}

/** 设定卡：从 b(text===key) 上溯到 className 含 content-company-card 且不含 head 的 div。 */
function cardNode(tree, key) {
  const parents = withParents(tree);
  const b = findAll(tree, (n) => n.type === 'b' && textOf(n) === key)[0];
  if (!b) return null;
  let p = parents.get(b);
  while (p) {
    const cn = p.props && typeof p.props.className === 'string' ? p.props.className : '';
    if (cn.includes('content-company-card') && !cn.includes('head')) return p;
    p = parents.get(p);
  }
  return null;
}

function cardText(tree, key) {
  const c = cardNode(tree, key);
  return c ? textOf(c) : null;
}

// ---------------------------------------------------------------------------
// 加载面板 + 伪 ctx
// ---------------------------------------------------------------------------

function loadPanel(fetchImpl) {
  let registration = null;
  const fakeWindow = { __ModuleLoader__: { load(reg) { registration = reg; } } };
  const fakeDocument = { baseURI: 'http://localhost/', head: null, createElement: () => ({ style: {}, setProperty() {} }), getElementById: () => null };
  const fn = new Function('window', 'document', 'fetch', SRC);
  fn(fakeWindow, fakeDocument, fetchImpl);
  assert.ok(registration, 'factory 必须调用 mod.load 注册视图');
  return { registration, win: fakeWindow };
}

function setupHarness(ctx) {
  const reqLog = [];
  const fetchImpl = async (url, opts) => {
    reqLog.push({ url, method: (opts && opts.method) || 'GET', body: opts && opts.body ? JSON.parse(opts.body) : undefined });
    if (url === NOVEL_API) {
      const body = JSON.parse(opts.body);
      const res = await ctx.post(NOVEL_API, body);
      return { ok: res.status < 400, status: res.status, json: async () => res.body };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, value: {} }) };
  };
  const { registration, win } = loadPanel(fetchImpl);
  const dict = { zh: {}, en: {} };
  const mod = registration.factory((dep) => {
    if (dep === 'react') return mini.React;
    throw new Error(`unexpected dep: ${dep}`);
  });
  const applied = mod.apply({
    effect(fn) { fn(); },
    locale: { register(ns, d) { dict.zh = d.zh; dict.en = d.en; }, bind() { return (k) => k; } },
    slots: { inject(name, cb) { if (typeof cb === 'function') cb(); }, register() { return () => {}; } },
  });
  return { reqLog, win, dict, mod, applied, t: (k) => dict.zh[k] ?? k };
}

/** 复刻 libTr 插值：只换每个占位符的首个出现。 */
function trKey(dict, key, vars = {}) {
  let s = dict.zh[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

// ---------------------------------------------------------------------------
// 挂载与交互
// ---------------------------------------------------------------------------

const settle = async (n) => { for (let i = 0; i < n; i += 1) await new Promise((r) => setTimeout(r, 10)); };

function makeSession(h, props) {
  const toasts = [];
  const rootProps = { t: h.t, work: 'libv-learn', toast: (m, k) => toasts.push({ m, k }), tick: 0, ...props };
  return { toasts, rootProps, render: () => mini.render(h.LibraryView, rootProps) };
}

async function mount(h, props, rounds = 8) {
  mini.reset();
  const s = makeSession(h, props);
  let tree = s.render();
  for (let i = 0; i < rounds; i += 1) { await settle(2); tree = s.render(); }
  return { ...s, tree };
}

async function flush(s, rounds = 8) {
  let tree = null;
  for (let i = 0; i < rounds; i += 1) { await settle(2); tree = s.render(); }
  return tree;
}

function click(s, tree, label) {
  const btn = findAll(tree, (n) => n.type === 'button' && textOf(n) === label)[0];
  assert.ok(btn, `找不到按钮：${label}`);
  assert.ok(!btn.props.disabled, `按钮处于禁用态：${label}`);
  assert.ok(typeof btn.props.onClick === 'function', `按钮没有 onClick：${label}`);
  btn.props.onClick({});
}

const fileInput = (tree) => findAll(tree, (n) => n.type === 'input' && n.props.type === 'file')[0];

function fakeFile(name, buf) {
  return { name, size: buf.length, _buf: buf, slice: (s, e) => fakeFile(name, buf.slice(s, e)) };
}

globalThis.FileReader = class {
  readAsDataURL(blob) {
    queueMicrotask(() => {
      this.result = `data:text/plain;base64,${Buffer.from(blob._buf).toString('base64')}`;
      if (this.onload) this.onload();
    });
  }
};

// ---------------------------------------------------------------------------
// 测试
// ---------------------------------------------------------------------------

test('library 视图：挂载、路由与全流程', async (t) => {
  const worksRoot = mkTmp('cc-libview-wr-');
  const learnRoot = mkTmp('cc-libview-learn-');
  const h = makeFakeCtx({ worksRoot, config: { novel: { learnRoot } } });
  await h.ready();
  t.after(() => h.dispose());

  const bookFiles = seedBook(path.join(worksRoot, 'libv-files'));
  fs.writeFileSync(path.join(bookFiles, '随记.md'), '# 随手记\n\n未归类的草稿。\n');
  const bookChunk = path.join(worksRoot, 'libv-chunk');
  fs.mkdirSync(bookChunk, { recursive: true });
  const bookRules = path.join(worksRoot, 'libv-rules');
  fs.mkdirSync(bookRules, { recursive: true });
  fs.mkdirSync(path.join(worksRoot, 'libv-learn'), { recursive: true });
  h.seedWork({ id: 'libv-learn', projectDir: path.join(worksRoot, 'libv-learn') });
  h.seedWork({ id: 'libv-chunk', projectDir: bookChunk });
  h.seedWork({ id: 'libv-rules', projectDir: bookRules });
  h.seedWork({ id: 'libv-files', projectDir: bookFiles });

  const setup = setupHarness(h);
  const { reqLog, win, dict } = setup;
  setup.LibraryView = win.__DSH_CC_VIEWS__.library;

  // ---- 契约：注册 ----
  assert.equal(typeof win.__DSH_CC_VIEWS__.library, 'function', 'library 视图必须注册进 __DSH_CC_VIEWS__');

  // ---- T1 无作品 ----
  {
    const s = await mount(setup, { work: '' }, 2);
    assert.ok(textOf(s.tree).includes(setup.t('libNoWork')), '无作品时应提示先选作品');
    assert.equal(reqLog.filter((r) => r.url === NOVEL_API).length, 0, '无作品时不得发起 novel/api 调用');
  }

  // ---- T2 learn：小文件直传全流程 ----
  {
    const s = await mount(setup, { work: 'libv-learn' });
    assert.ok(textOf(s.tree).includes(setup.t('libTasksEmpty')), '初始应为空书库提示');

    const input = fileInput(s.tree);
    assert.ok(input, '应有上传文件 input');
    const buf = Buffer.from('第一章 入库测试。\n\n阿岩握紧了手里的镐。', 'utf8');
    input.props.onChange({ target: { files: [fakeFile('小书.txt', buf)], value: 'x' } });
    let tree = await flush(s, 12);
    const imported = trKey(dict, 'libImported', { name: '小书.txt', n: 1 });
    assert.ok(s.toasts.some((x) => x.m === imported), `应提示已入库（实际：${JSON.stringify(s.toasts.map((x) => x.m))}）`);
    const row = findAll(tree, (n) => n.type === 'tr' && textOf(n).includes('小书.txt'))[0];
    assert.ok(row, '上传后应出现任务行');

    click(s, tree, setup.t('libDetail'));
    tree = await flush(s, 10);
    assert.ok(textOf(tree).includes(setup.t('libPipelineNote')), '详情卡应说明管线未内收');
    assert.ok(textOf(tree).includes(setup.t('libNoScan')) && textOf(tree).includes(setup.t('libNoDigest')) && textOf(tree).includes(setup.t('libNoReport')), '详情应显示未扫描/未精读/未汇总');
    assert.ok(textOf(tree).includes(trKey(dict, 'libChunksTitle', { n: 1 })), '详情应列出 1 块');

    const textInputs = findAll(tree, (n) => n.type === 'input' && n.props.type === 'text');
    assert.equal(textInputs.length, 3, '元信息应有 类型/作者/标签 三个输入框');
    textInputs[1].props.onChange({ target: { value: '测试作者' } });
    tree = await flush(s, 3);
    click(s, tree, setup.t('libMetaSave'));
    tree = await flush(s, 10);
    assert.ok(s.toasts.some((x) => x.m === setup.t('libMetaSaved')), '应提示元信息已保存');
    const row2 = findAll(tree, (n) => n.type === 'tr' && textOf(n).includes('小书.txt'))[0];
    assert.ok(textOf(row2).includes('测试作者'), '行内应显示保存后的作者');

    click(s, tree, setup.t('libDelete'));
    tree = await flush(s, 4);
    assert.ok(textOf(tree).includes(trKey(dict, 'libDeleteConfirm', { name: '小书.txt' })), '删除应有确认闸');
    click(s, tree, setup.t('libConfirmOk'));
    tree = await flush(s, 10);
    assert.ok(s.toasts.some((x) => x.m === trKey(dict, 'libDeleted', { name: '小书.txt' })), '应提示已删');
    assert.ok(textOf(tree).includes(setup.t('libTasksEmpty')), '删除后书库应回到空态');
  }

  // ---- T3 learn：>2MB 自动分片 ----
  {
    const mark = reqLog.length;
    const s = await mount(setup, { work: 'libv-chunk' });
    const para = '这是一段没有空行的长文，用来把文件撑到 2MB 以上触发分片上传。';
    const reps = Math.ceil((2.2 * 1024 * 1024) / Buffer.byteLength(para, 'utf8'));
    const buf = Buffer.from(para.repeat(reps), 'utf8');
    assert.ok(buf.length > 2 * 1024 * 1024, '夹具必须超过 2MB');
    const input = fileInput(s.tree);
    input.props.onChange({ target: { files: [fakeFile('大书.txt', buf)], value: 'x' } });
    const tree = await flush(s, 40);
    const acts = reqLog.slice(mark).filter((r) => r.url === NOVEL_API).map((r) => r.body.a);
    assert.deepEqual(acts, ['learn.list', 'learn.uploadBegin', 'learn.uploadChunk', 'learn.uploadChunk', 'learn.uploadFinish', 'learn.list'], '分片上传动作序必须是 begin→chunk×2→finish→list');
    assert.ok(s.toasts.some((x) => x.m === trKey(dict, 'libImported', { name: '大书.txt', n: 1 })), '无空行长文应入成 1 块');
    assert.ok(findAll(tree, (n) => n.type === 'tr' && textOf(n).includes('大书.txt')).length > 0, '分片入库后应出现任务行');
  }

  // ---- T4 rules：缺省→加→存→删→还原→彻底删→恢复缺省 ----
  {
    const s = await mount(setup, { work: 'libv-rules' });
    click(s, s.tree, setup.t('libTabRules'));
    let tree = await flush(s, 8);
    assert.ok(textOf(tree).includes(trKey(dict, 'libRulesActive', { n: 11 })), '缺省应有 11 条生效');
    assert.ok(textOf(tree).includes(setup.t('libRulesFromDefaults')), '初始徽章应为缺省模板');
    assert.ok(textOf(tree).includes(setup.t('libRulesTrashEmpty')), '初始回收站应为空');

    const addInput = findAll(tree, (n) => n.type === 'input' && n.props.placeholder === setup.t('libRuleTextPh'))[0];
    assert.ok(addInput, '应有新指令输入框');
    addInput.props.onChange({ target: { value: '写动作不写心理' } });
    tree = await flush(s, 3);
    click(s, tree, setup.t('libRuleAdd'));
    tree = await flush(s, 3);
    assert.ok(textOf(tree).includes(setup.t('libEditorDirty')), '加条后应有未保存提示');

    click(s, tree, setup.t('libRulesSave'));
    tree = await flush(s, 10);
    assert.ok(s.toasts.some((x) => x.m === setup.t('libRulesSaved')), '应提示指令已保存');
    assert.ok(textOf(tree).includes(setup.t('libRulesCustom')), '保存后徽章应为已自定义');
    const rulesFile = path.join(bookRules, '.dsh-novel-studio', '指令.json');
    assert.ok(fs.existsSync(rulesFile), 'rules.save 必须落盘 指令.json');
    const saved = JSON.parse(fs.readFileSync(rulesFile, 'utf8'));
    assert.equal(saved.items.length, 12, '落盘应是 11 缺省 + 1 自定义');
    assert.ok(saved.items.some((it) => it.text === '写动作不写心理'), '落盘应含新指令');

    click(s, tree, setup.t('libFileDelete'));
    tree = await flush(s, 3);
    assert.ok(textOf(tree).includes(setup.t('libRuleDeleteConfirm')), '删指令应有确认闸');
    click(s, tree, setup.t('libConfirmOk'));
    tree = await flush(s, 10);
    assert.ok(textOf(tree).includes(setup.t('libRuleRestore')), '删除后应进回收站并可还原');

    click(s, tree, setup.t('libRuleRestore'));
    tree = await flush(s, 10);
    assert.ok(textOf(tree).includes(setup.t('libRulesTrashEmpty')), '还原后回收站应空');

    click(s, tree, setup.t('libFileDelete'));
    tree = await flush(s, 3);
    click(s, tree, setup.t('libConfirmOk'));
    tree = await flush(s, 10);
    click(s, tree, setup.t('libRulePurge'));
    tree = await flush(s, 3);
    assert.ok(textOf(tree).includes(setup.t('libRulePurgeConfirm')), '彻底删应有确认闸');
    click(s, tree, setup.t('libConfirmOk'));
    tree = await flush(s, 10);
    assert.ok(textOf(tree).includes(setup.t('libRulesTrashEmpty')), '彻底删后回收站应空');

    click(s, tree, setup.t('libRulesReset'));
    tree = await flush(s, 3);
    assert.ok(textOf(tree).includes(setup.t('libRulesResetConfirm')), '恢复缺省应有确认闸');
    click(s, tree, setup.t('libConfirmOk'));
    tree = await flush(s, 10);
    assert.ok(textOf(tree).includes(setup.t('libRulesFromDefaults')), '恢复缺省后徽章应回到缺省模板');
    assert.ok(textOf(tree).includes(trKey(dict, 'libRulesActive', { n: 11 })), '恢复缺省后应只剩 11 条');
  }

  // ---- T5 files：清单→读改存追加→新建→绑定→移动→删除 ----
  {
    const s = await mount(setup, { work: 'libv-files' });
    click(s, s.tree, setup.t('libTabFiles'));
    let tree = await flush(s, 8);
    assert.ok(textOf(tree).includes(setup.t('libCheckExists')), '清单应显示已定稿项');

    const outlineRow = pickRow(tree, '大纲.md', { others: false });
    assert.ok(outlineRow, '大纲.md 应在清单里');
    const openBtn = (outlineRow.children || []).find((c) => c.type === 'button' && textOf(c) === setup.t('libFileOpen'));
    assert.ok(openBtn, '清单行应有读/改按钮');
    openBtn.props.onClick({});
    tree = await flush(s, 10);
    const ta = findAll(tree, (n) => n.type === 'textarea' && n.props.rows === 12)[0];
    assert.ok(ta, '应打开编辑器');
    assert.equal(ta.props.value, '# 大纲\n全书章节骨架。');
    assert.ok(textOf(tree).includes(setup.t('libEditorClean')), '未改动时应显示干净态');

    ta.props.onChange({ target: { value: '# 大纲 v2' } });
    tree = await flush(s, 3);
    assert.ok(textOf(tree).includes(setup.t('libEditorDirty')), '改动后应显示脏态');
    click(s, tree, setup.t('libEditorSave'));
    tree = await flush(s, 10);
    assert.ok(s.toasts.some((x) => x.m === setup.t('libEditorSaved')), '应提示已保存');
    assert.equal(fs.readFileSync(path.join(bookFiles, '大纲.md'), 'utf8'), '# 大纲 v2', '保存必须落盘');

    const appendInput = findAll(tree, (n) => n.type === 'input' && n.props.placeholder === setup.t('libEditorAppendPh'))[0];
    assert.ok(appendInput, '应有追加输入框');
    appendInput.props.onChange({ target: { value: '追加一行' } });
    tree = await flush(s, 3);
    click(s, tree, setup.t('libEditorAppend'));
    tree = await flush(s, 12);
    const ta2 = findAll(tree, (n) => n.type === 'textarea' && n.props.rows === 12)[0];
    assert.ok(ta2.props.value.includes('# 大纲 v2') && ta2.props.value.includes('追加一行'), '追加后编辑器应重载新内容');

    click(s, tree, setup.t('libEditorClose'));
    tree = await flush(s, 3);
    assert.ok(!findAll(tree, (n) => n.type === 'textarea' && n.props.rows === 12)[0], '关闭后编辑器应消失');

    const pathInput = findAll(tree, (n) => n.type === 'input' && n.props.placeholder === setup.t('libCreatePathPh'))[0];
    assert.ok(pathInput, '应有新建路径输入框');
    pathInput.props.onChange({ target: { value: '随记2.md' } });
    const contentTa = findAll(tree, (n) => n.type === 'textarea' && n.props.rows === 4)[0];
    assert.ok(contentTa, '应有新建内容框');
    contentTa.props.onChange({ target: { value: '# 新文件' } });
    tree = await flush(s, 3);
    click(s, tree, setup.t('libCreate'));
    tree = await flush(s, 12);
    assert.ok(s.toasts.some((x) => x.m === trKey(dict, 'libCreated', { p: '随记2.md' })), '应提示已新建');
    assert.ok(fs.existsSync(path.join(bookFiles, '随记2.md')), '新建必须落盘');
    assert.ok(pickRow(tree, '随记2.md', { others: true }), '新建文件应出现在未归类');

    const bindRow = pickRow(tree, '随记.md', { others: true });
    assert.ok(bindRow, '随记.md 应在未归类');
    const bindSel = (bindRow.children || []).find((c) => c.type === 'select');
    bindSel.props.onChange({ target: { value: '项目说明' } });
    tree = await flush(s, 3);
    const bindRow2 = pickRow(tree, '随记.md', { others: true });
    const bindBtn = (bindRow2.children || []).find((c) => c.type === 'button' && textOf(c) === setup.t('libBind'));
    assert.ok(bindBtn && !bindBtn.props.disabled, '选中目标后归类按钮应可用');
    bindBtn.props.onClick({});
    tree = await flush(s, 12);
    assert.ok(s.toasts.some((x) => x.m === setup.t('libBound')), '应提示已绑定');
    assert.ok(!pickRow(tree, '随记.md', { others: true }), '绑定后应离开未归类');
    assert.ok(cardText(tree, '项目说明').includes('随记.md'), '项目说明卡应指认 随记.md');

    const projCard = cardNode(tree, '项目说明');
    assert.ok(projCard, '项目说明卡应存在');
    const moveSel = findAll(projCard, (n) => n.type === 'select')[0];
    assert.ok(moveSel, '单指认卡应有移动下拉');
    moveSel.props.onChange({ target: { value: '大纲' } });
    tree = await flush(s, 3);
    const projCard2 = cardNode(tree, '项目说明');
    const moveBtn = findAll(projCard2, (n) => n.type === 'button' && textOf(n) === setup.t('libMove'))[0];
    assert.ok(moveBtn && !moveBtn.props.disabled, '选中目标后移动按钮应可用');
    moveBtn.props.onClick({});
    tree = await flush(s, 12);
    assert.ok(s.toasts.some((x) => x.m === setup.t('libMoved')), '应提示已移动');
    assert.ok(cardText(tree, '大纲').includes('随记.md'), '移动后大纲卡应指认 随记.md');
    assert.ok(pickRow(tree, '大纲.md', { others: true }), '大纲.md 失去指认后应掉入未归类');
    assert.ok(cardText(tree, '项目说明').includes('说明.md'), '项目说明应回落到默认文件');

    const outlineCard = cardNode(tree, '大纲');
    const outlineFileRow = pickRow(outlineCard, '随记.md', { others: false });
    const delBtn = (outlineFileRow.children || []).find((c) => c.type === 'button' && textOf(c) === setup.t('libFileDelete'));
    assert.ok(delBtn, '清单文件行应有删除按钮');
    delBtn.props.onClick({});
    tree = await flush(s, 3);
    assert.ok(textOf(tree).includes(trKey(dict, 'libFileDeleteConfirm', { p: '随记.md' })), '删除应有确认闸');
    click(s, tree, setup.t('libConfirmOk'));
    tree = await flush(s, 12);
    assert.ok(s.toasts.some((x) => x.m === trKey(dict, 'libFileDeleted', { p: '随记.md' })), '应提示已移入回收站');
    assert.ok(!fs.existsSync(path.join(bookFiles, '随记.md')), '删除应把文件移入回收站（原位置消失）');
    assert.ok(cardText(tree, '大纲').includes('大纲.md'), '归属清掉后大纲应回落默认文件');
  }

  // ---- T6 契约：传输形状 + 源码区段 ----
  {
    const novelCalls = reqLog.filter((r) => r.url === NOVEL_API);
    assert.ok(novelCalls.length > 0, '应至少发生过一次 novel/api 调用');
    for (const r of novelCalls) {
      assert.equal(r.method, 'POST', 'novel/api 必须走 POST');
      assert.equal(typeof r.body.a, 'string', 'novel/api 的 a 动作必须是字符串');
    }
    const seg = SRC.slice(SRC.indexOf('// P2 · 成品书库'), SRC.indexOf('const VIEW_COMPONENTS'));
    assert.ok(seg.length > 0, '应能定位 library 源码区段');
    const code = seg.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
    assert.ok(!code.includes('window.confirm('), '视图不得用 window.confirm');
    assert.ok(!code.includes('window.alert('), '视图不得用 window.alert');
    assert.ok(!code.includes('window.prompt('), '视图不得用 window.prompt');
    assert.ok(!code.includes('style:'), '视图不得写内联样式');
    const keys = new Set();
    for (const m of code.matchAll(/'(lib[A-Za-z0-9_]+)'/g)) keys.add(m[1]);
    assert.ok(keys.size > 20, '应收集到足量 lib 键');
    for (const k of keys) {
      assert.ok(dict.zh[k] !== undefined, `zh 缺词条：${k}`);
      assert.ok(dict.en[k] !== undefined, `en 缺词条：${k}`);
    }
  }
});