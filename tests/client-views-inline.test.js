/**
 * 客户端视图内联回归（2026-12-15 · focus 视图补全）
 *
 * 这组测试存在的原因：宿主 ModuleLoader 的 factory require 只解析注册过的模块 id／graph 行／
 * 本包 chunk；旧 panel.js 用相对路径动态装载 views/*.js，在宿主里必然 throw 并被 catch 吞掉，
 * __DSH_CC_VIEWS__ 恒空，五个页签全部 missing-view:<name>（seats 靠 SeatsTable 兜底才显得正常）。
 * 现在五个视图内联进 panel.js 并自注册进 __DSH_CC_VIEWS__。本测试在模拟浏览器环境里跑 factory，
 * 钉住四件事：
 *   V1 factory 跑完不抛、五个视图全部注册进全局注册表；
 *   V2 每个 create(ui) 返回 {id, render}（ViewHost 的调用约定）；
 *   V3 focus 视图在空状态下能渲染出元素树（原故障现场）；
 *   V4 panel.js 不再保留 views 相对路径动态装载，且五个内联工厂都在。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const VIEW_IDS = ['focus', 'tree', 'gates', 'seats', 'costs'];

function makeUi(ReactStub) {
  return {
    React: ReactStub,
    h: ReactStub.createElement,
    NS: 'content-company',
    t: (k) => k,
    call: async () => ({}),
    callGet: async () => ({}),
    report: () => {},
    chip: () => null,
    dash: (v) => (v === null || v === undefined || v === '' ? '—' : String(v)),
    age: () => null,
    toast: () => {},
    refresh: () => {},
    StageBar: () => null,
    SeatsTable: () => null,
    GATE_LABELS: {},
    DASH: '—',
    lineStages: () => [],
    costChip: () => null,
    writeScope: () => ({ kind: 'pending', paths: [] }),
  };
}

// 模拟浏览器环境跑 panel.js。require 只应答 react，其它 specifier 按宿主语义 throw——
// 若 factory 仍试图动态装载 views/*.js，会在这里直接炸出来。
function loadPanel() {
  const panelSrc = readFileSync(new URL('../client/panel.js', import.meta.url), 'utf8');
  let registration = null;
  const win = { __ModuleLoader__: { load(reg) { registration = reg; } } };
  const doc = { baseURI: 'http://localhost/' };
  const noNet = async () => { throw new Error('network disabled in test'); };
  const ReactStub = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
  };
  // new Function 是注入 window/document/fetch 三个全局的唯一办法（panel.js 顶层副作用必须真跑）
  new Function('window', 'document', 'fetch', panelSrc)(win, doc, noNet);
  assert.ok(registration, 'factory 应通过 window.__ModuleLoader__.load 注册');
  assert.equal(registration.id, 'content-company');
  const mod = registration.factory((spec) => {
    if (spec === 'react') return ReactStub;
    throw new Error(`unresolved specifier (host semantics): ${spec}`);
  });
  return { win, mod, ReactStub };
}

test('V1 factory 跑完不抛，五个视图全部注册进 __DSH_CC_VIEWS__', () => {
  const { win } = loadPanel();
  const reg = win.__DSH_CC_VIEWS__;
  assert.ok(reg, 'factory 执行后应自注册 __DSH_CC_VIEWS__');
  for (const id of VIEW_IDS) {
    assert.equal(typeof reg[id], 'function', `__DSH_CC_VIEWS__.${id} 应为函数`);
  }
});

test('V2 每个 create(ui) 返回 {id, render}（ViewHost 调用约定）', () => {
  const { win, ReactStub } = loadPanel();
  const ui = makeUi(ReactStub);
  for (const id of VIEW_IDS) {
    const view = win.__DSH_CC_VIEWS__[id](ui);
    assert.equal(view.id, id, `${id} 视图 id 不符`);
    assert.equal(typeof view.render, 'function', `${id} 视图缺 render`);
  }
});

test('V3 focus 视图在空状态下渲染出元素树（原 missing-view:focus 现场）', () => {
  const { win, ReactStub } = loadPanel();
  const ui = makeUi(ReactStub);
  const view = win.__DSH_CC_VIEWS__.focus(ui);
  const el = view.render({ state: { works: [], counts: {}, seats: [] }, nextMap: {} });
  assert.ok(el, 'focus render 应返回元素树');
  assert.equal(el.type, 'div', 'focus render 根节点应为 div');
});

test('V4 panel.js 不再动态装载 views/*.js，且五个内联工厂都在', () => {
  const src = readFileSync(new URL('../client/panel.js', import.meta.url), 'utf8');
  assert.ok(!src.includes('views/${name}.js'), '旧的相对路径动态装载分支应已移除');
  for (const name of ['createFocusView', 'createTreeView', 'createGatesView', 'createSeatsView', 'createCostsView']) {
    assert.ok(src.includes(name), `panel.js 应内联 ${name}`);
  }
});
