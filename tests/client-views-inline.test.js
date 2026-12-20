/**
 * 客户端契约回归（2026-12-16 · r2 重写：两段式 slot + 13 视图内联注册表）
 *
 * 这组测试存在的原因：宿主 ModuleLoader 的 factory require 只解析注册过的模块 id；
 * 旧 panel.js 用相对路径动态装载 views/*.js 在宿主从未成功过（__DSH_CC_VIEWS__ 恒空、
 * 页签全部 missing-view）。r2 把 M0–M11 + costs 共 13 个视图内联进 panel.js 并自注册（12-16 增 'progress' 进度看板 → 14、增 'gates' 闸门批准 → 15、12-17 增 'comic' 漫画工作台 → 16），
 * 挂载改为两段式 slot（AC-15：inject 参数与 register.name 逐字同名）。本测试在模拟浏览器
 * 环境里跑 factory，钉住七件事：
 *   V1 factory 跑完不抛、21 个视图全部注册进 __DSH_CC_VIEWS__（宿主注入版优先）；
 *   V2 模块形状：name/inject/apply/BUILD_TAG，且 BUILD_TAG 与 index.js 导出同值（AC-19）；
 *   V3 源码不再保留任何相对路径动态装载（import( / views/${ 均不得出现）；
 *   V4 两段式 slot 逐字同名（运行时 apply 实调，源码级双保险）；
 *   V5 window 守卫在（AC-20：node 动态 import 不抛错）；
 *   V6 旧 sidebar.panellist/main 挂载已退役；
 *   V7 自诊断通道 report→POST /diag 保留；
 *   V8 进度看板接线：index.js 注册 /progress 路由＋lib/progress-snapshot.mjs 导出 collectSnapshot。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 2026-12-20：chat-shell 提交（0b62e42）新增 chat: ChatView ⇒ VIEW_IDS 20→21；BUILD_TAG 随 panel.js 同步。
const VIEW_IDS = ['M0', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'progress', 'costs', 'gates', 'comic', 'art', 'board', 'draft', 'library', 'chat'];
const BUILD_TAG = 'cc-workbench-20261220c-recruit-fix';
const PANEL_PATH = new URL('../client/panel.js', import.meta.url);
const INDEX_PATH = new URL('../index.js', import.meta.url);

function makeReactStub() {
  return {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
  };
}

// 模拟浏览器环境跑 panel.js。require 只应答 react，其它 specifier 按宿主语义 throw——
// 若 factory 仍试图动态装载 views/*.js，会在这里直接炸出来。
// preseed 用于「宿主注入版优先」断言：在 factory 执行前预置注册表。
function loadPanel({ preseed } = {}) {
  const panelSrc = readFileSync(PANEL_PATH, 'utf8');
  let registration = null;
  const win = { __ModuleLoader__: { load(reg) { registration = reg; } } };
  if (preseed) win.__DSH_CC_VIEWS__ = preseed;
  const doc = { baseURI: 'http://localhost/' };
  const noNet = async () => { throw new Error('network disabled in test'); };
  // new Function 是注入 window/document/fetch 三个全局的唯一办法（panel.js 顶层副作用必须真跑）
  new Function('window', 'document', 'fetch', panelSrc)(win, doc, noNet);
  assert.ok(registration, 'factory 应通过 window.__ModuleLoader__.load 注册');
  assert.equal(registration.id, 'content-company');
  const ReactStub = makeReactStub();
  const mod = registration.factory((spec) => {
    if (spec === 'react') return ReactStub;
    throw new Error(`unresolved specifier (host semantics): ${spec}`);
  });
  return { win, mod, ReactStub, panelSrc };
}

test('V1 factory 跑完不抛，21 个视图（M0–M11+progress+costs+gates+comic+art+board+draft+library+chat）全部注册进 __DSH_CC_VIEWS__', () => {
  const { win } = loadPanel();
  const reg = win.__DSH_CC_VIEWS__;
  assert.ok(reg, 'factory 执行后应自注册 __DSH_CC_VIEWS__');
  for (const id of VIEW_IDS) {
    assert.equal(typeof reg[id], 'function', `__DSH_CC_VIEWS__.${id} 应为函数`);
  }
  assert.equal(win.__DSH_CC_BUILD_TAG__, BUILD_TAG, '构建标记应随注册表一起落 window');
});

test('V1b 宿主注入版优先：预置的 M2 不被内联版覆盖', () => {
  const sentinel = function hostInjectedM2() { return 'host'; };
  const { win } = loadPanel({ preseed: { M2: sentinel } });
  assert.equal(win.__DSH_CC_VIEWS__.M2, sentinel, '宿主已注入的视图必须保留（内联只填空位）');
  for (const id of VIEW_IDS.filter((v) => v !== 'M2')) {
    assert.equal(typeof win.__DSH_CC_VIEWS__[id], 'function', `${id} 仍应被内联补上`);
  }
});

test('V2 模块形状：name/inject/apply/BUILD_TAG，BUILD_TAG 与 index.js 导出同值（AC-19）', () => {
  const { mod } = loadPanel();
  assert.equal(mod.name, 'content-company');
  assert.deepEqual(mod.inject, ['slots', 'locale', 'sessions'], '两段式 slot 需要 slots；文案需要 locale；聊天壳需要 ctx.sessions（宿主 dsh.client.inject 注入 session-controller）');
  assert.equal(typeof mod.apply, 'function');
  assert.equal(mod.BUILD_TAG, BUILD_TAG);
  const indexSrc = readFileSync(INDEX_PATH, 'utf8');
  const m = indexSrc.match(/export const BUILD_TAG\s*=\s*'([^']+)'/);
  assert.ok(m, 'index.js 应导出 BUILD_TAG');
  assert.equal(m[1], mod.BUILD_TAG, '★ 前后端 BUILD_TAG 必须同文件口径（AC-19 特征串同步）');
});

test('V3 源码不再保留任何相对路径动态装载（import( / views/${ 均不得出现）', () => {
  const { panelSrc } = loadPanel();
  assert.ok(!/\bimport\s*\(/.test(panelSrc), '不得出现动态 import()');
  assert.ok(!panelSrc.includes('views/${'), '旧的相对路径动态装载分支应已移除');
  // 唯一的 require 只能是宿主注入的 react
  const reqs = [...panelSrc.matchAll(/\brequire\(\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(reqs, ['react'], 'factory 里只允许 require(\'react\')');
});

test('V4 两段式 slot 逐字同名（运行时 apply 实调：inject 参数 === register.name）', () => {
  const { mod } = loadPanel();
  const injections = [];
  const registrations = [];
  const localeRegs = [];
  const ctx = {
    effect(fn) { fn(); },
    locale: {
      register(ns, dict) { localeRegs.push({ ns, dict }); },
      bind(ns) { return (k) => `${ns}:${k}`; },
    },
    slots: {
      inject(name, cb) {
        injections.push(name);
        cb();
      },
      register(spec, render) {
        registrations.push(spec);
        assert.equal(typeof render, 'function', 'register 第二参应是渲染回调');
        return { spec, render };
      },
    },
  };
  mod.apply(ctx);
  // locale 字典先行注册
  assert.equal(localeRegs.length, 1);
  assert.equal(localeRegs[0].ns, 'content-company');
  assert.ok(localeRegs[0].dict.zh && localeRegs[0].dict.en, '字典应有 zh/en 两套');
  // 两个挂载点，且每个 inject 的名字与对应 register.name 逐字相同（AC-15 硬判据）
  assert.deepEqual(injections.sort(), ['shell.overlay', 'sidebar.footer.action']);
  assert.equal(registrations.length, 2);
  for (const name of injections) {
    const hit = registrations.find((s) => s.name === name);
    assert.ok(hit, `inject('${name}') 应有逐字同名的 register.name`);
  }
  assert.ok(registrations.some((s) => s.id === 'content-company' && s.order === 10), '侧栏入口 order=10');
  assert.ok(registrations.some((s) => s.id === 'content-company-panel' && s.order === 26), '覆盖层 order=26');
  // 源码级双保险：两对 inject/register 同名写法必须在文件里逐字出现
  const panelSrc = readFileSync(PANEL_PATH, 'utf8');
  assert.ok(panelSrc.includes("ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({"), '侧栏注入写法应在');
  assert.ok(panelSrc.includes("ctx.slots.inject('shell.overlay', () => ctx.slots.register({"), '覆盖层注入写法应在');
});

test('V5 window 守卫在：node 环境动态 import 不抛错（AC-20）', async () => {
  const panelSrc = readFileSync(PANEL_PATH, 'utf8');
  assert.ok(
    panelSrc.includes("if (typeof window !== 'undefined' && window.__ModuleLoader__) {"),
    '顶层必须有 window 守卫（node 里 window 未定义，守卫短路后模块求值应为空操作）',
  );
  assert.equal(typeof globalThis.window, 'undefined', '本测试应在无 window 的 node 环境跑');
  await import(PANEL_PATH.href); // 不抛即通过
});

test('V6 旧 sidebar.panellist / main 挂载已退役', () => {
  const { panelSrc } = loadPanel();
  // 只查 inject( 调用形态，避开头注释里的「退役」叙述
  assert.ok(!/inject\(\s*['"]sidebar\.panellist/.test(panelSrc), '旧侧栏列表挂载应已移除');
  assert.ok(!/inject\(\s*['"]main['"]/.test(panelSrc), '旧 main 挂载应已移除');
  assert.ok(/inject\(\s*['"]sidebar\.footer\.action/.test(panelSrc), '新挂载点应在');
  assert.ok(/inject\(\s*['"]shell\.overlay/.test(panelSrc), '新挂载点应在');
});

test('V7 自诊断通道保留：report 在 factory 求值即打 boot，且 POST 到 /diag', () => {
  const { panelSrc } = loadPanel();
  assert.ok(panelSrc.includes("report('boot'"), 'factory 求值应打 boot 诊断');
  assert.ok(panelSrc.includes('${API}/diag'), '诊断应 POST 到 /api/content-company/diag');
  assert.ok(/const report = /.test(panelSrc), 'report 通道定义应在');
});

test('V8 进度看板接线：index.js 注册 /progress 路由，lib/progress-snapshot.mjs 存在且导出 collectSnapshot', () => {
  const indexSrc = readFileSync(INDEX_PATH, 'utf8');
  assert.ok(indexSrc.includes("route('/api/content-company/progress'"), '宿主应注册 /api/content-company/progress 路由');
  const libPath = new URL('../lib/progress-snapshot.mjs', import.meta.url);
  assert.ok(existsSync(fileURLToPath(libPath)), 'lib/progress-snapshot.mjs 应存在');
  const libSrc = readFileSync(libPath, 'utf8');
  assert.ok(/export (async )?function collectSnapshot|export \{[^}]*collectSnapshot/.test(libSrc), 'lib 应导出 collectSnapshot');
});
