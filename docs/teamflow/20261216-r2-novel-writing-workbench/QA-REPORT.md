# QA-REPORT · r2 小说创作可视化工作台（content-company）— 第 3 轮（D6 修复复验）

- 轮次：第 3 轮 · 对 dev D6 修复轮的复验（复验轮，非全新测试轮）
- 时间：2026-12-16 · 分支：`feat/novel-writing-workbench`（基线 5b5dca4）
- 环境：macOS · Node ESM（`"type":"module"`）· 沙箱内执行，无浏览器（环境限制，非交付缺陷）
- 范围注记：工作区无 products/ 目录、glob 全仓未找到 AGENTS.md——工程约定以本任务 handoff 与 docs/teamflow/memory.md 为准。

## 一、结论摘要

第 2 轮唯一阻塞项 **D6（P2 提交面噪音）已闭合**（检测命令原样重跑 exit 0，缺陷类命中数独立重算 1→0 与修复自报一致，类门禁经红绿对抗验证非空转）；C1（P3 craft 观察）仍开放、不阻断。回归契约 7 项全绿。判定：**可验收（代码层）**；人工补测 5 项属环境限制，不阻断代码验收。

## 二、回归重跑（前轮遗留检查器全量重跑，通过数逐字）

| # | 检查器 | 命令 | 结果 |
|---|--------|------|------|
| 1 | tests/ 套件（含新门禁） | `node --test tests/` | ✅ 319/319 pass 0 fail，exit 0（第 2 轮 318，+1 = commit-hygiene 门禁） |
| 2 | roleflow/tests/ | `node --test roleflow/tests/` | ✅ 86/86 fail 0，exit 0（含 decision-routes 14） |
| 3 | roleflow-identity/tests/ | `node --test roleflow-identity/tests/` | ✅ 15/15 fail 0，exit 0 |
| 4 | 纯函数主路径+装载冒烟 | `node logs/teamflow/tf-mxowad5u-df6jsf/scripts/qa-workbench-smoke.mjs` | ✅ SMOKE-ALL-PASS，exit 0 |
| 5 | ESM 装载安全（AC-20） | `node logs/teamflow/tf-mxowad5u-df6jsf/scripts/esm-load-check.mjs` | ✅ 2/2（index.js + client/panel.js）ESM-LOAD-ALL-PASS，exit 0 |
| 6 | 契约面静态判据（AC-13~19） | `node logs/teamflow/tf-mxowad5u-df6jsf/scripts/contract-check.mjs` | ✅ 12/12 CONTRACT-ALL-PASS，exit 0 |
| 7 | 语法检查 | `npm run check` | ✅ exit 0 |
| 8 | 归档诊断探针（信息性，非回归判据） | `node logs/teamflow/tf-mxowad5u-df6jsf/scripts/_depth-probe.mjs` | ⚠️ exit 1 ENOENT——**预期内**：该探针第 3 行 `new URL('../client/panel.js', import.meta.url)` 以脚本自身目录解析 `../`，原居 tests/（上一级=仓库根）时正确；被移入 scripts/（下三层）后相对路径失效。它是 D6 修复轮的一次性取证探针（因审计需要随 run 归档），非回归检查器，交付面无任何文件引用它。不立缺陷。 |

**变更面对账**：`find . -newermt '2026-12-16 03:26'`（第 2 轮 QA 落盘之后，排除 logs/）仅命中 `tests/commit-hygiene.test.js`（新增门禁）与本报告——**第 2 轮之后零模块接口变更**。故第 2 轮 §四（RPC 接线/视图注册表/lib 导入导出全配）与 §五（架构蓝图落位/无双源漂移）结论延续成立，并由本表第 4–6 项机器复确认（BUILD_TAG 双端、slot 逐字、导出全配）。本轮未新增接口面探针，因无新接口面。

## 三、逐缺陷复验对照（历史缺陷，不入开放缺陷表）

| 编号 | round-2 级 | 修复声称 | 本轮复验证据 | 状态 |
|------|-----------|----------|--------------|------|
| D6 | P2 | 探针移出 tests/ 归 run 日志 scripts/，并新增类门禁防再犯 | ① 检测命令 `test ! -e tests/_depth-probe.mjs` 原样重跑 → exit 0（满足通过判据）；② 探针确实落位 logs/teamflow/tf-mxowad5u-df6jsf/scripts/_depth-probe.mjs（2245B，mtime 02:56 字节原样保留）；③ 缺陷类命中数独立重算：tests/ 白名单外非测试命名文件 = **0**（修复自报 1→0，两口径一致，无分歧）；④ 门禁非空转对抗验证：临时置入 `tests/qa-gate-redcheck.tmp` → 门禁红（exit 1，断言消息点名该文件）→ 清除后绿（pass 1/fail 0）→ 门禁正则与白名单逻辑真实生效，非空转绿 | ✅ 闭合 |
| C1 | P3 | 有意不修（本轮缺陷机读清单仅 D6；lead 裁定另起 craft 轮或作观察接受） | client/panel.js mtime 03:11（早于第 2 轮 QA 落盘 03:26），本轮未改动；grep 复扫 :hover/:focus/transition 仍各 0 处，与第 2 轮记录一致 | ⚠️ 仍开放（P3 不阻断，见 §六） |

## 四、新增面探测（前轮未覆盖）与卫生复核

1. **门禁非空转**（commit-hygiene.test.js 为本轮新文件，前轮未验）：红绿对抗如 §三 D6 行④——门禁能红（点名未登记文件）也能绿，判定逻辑有效。
2. **杂散文件扫描加宽**（D6 类=开发期临时文件混入交付面，前轮仅扫 tests/）：全量 `git status --porcelain` 逐条对账——15 个 untracked 全部为声明交付物（LICENSE、lib/experts|pipeline|workbench.js、tests/ 六个新测试文件+门禁、roleflow/tests/decision-routes.test.mjs、docs/teamflow/ 任务夹与 memory.md），无第二处杂散；modified 面（index.js、lib/store.js、lib/tools.js、client/panel.js、roleflow/index.js、两个测试文件、.gitignore、ledger/memory 文件）均可溯源至声明改动。
3. **提交面卫生（0c）**：check-ignore 逐条确认 node_modules/（.gitignore:1）、logs/teamflow/（:51）、client-diag.log（:3 `*.log`）、.dsh-ledger.json（:24）均被忽略 ✅；无 dist/构建产物、IDE 文件、密钥入库面。
4. **延续观察（非缺陷，归 lead 裁定）**：.gitignore:53-54 由 dsh-ledger-memory 插件追加 `/content-company-ledger-memory/`（当前 M 未提交），覆盖其上 `!` 反选行——新增 ledger 文件将不再入库（已跟踪文件仍显 M 不受影响）；第 2 轮 §四.5 已报，待 lead 裁定。
5. **收尾提交提醒（lead 动作项）**：tests/commit-hygiene.test.js 为 untracked，收尾提交按 pathspec 纳入 tests/ 时须包含；logs/teamflow/ 照例排除（已被 ignore）。

## 五、交付形态契约（0b · 11 条）

contract-check 12 断言本轮重跑全过（patch 入口名=包根名、dsh.client 字段集合、两 slot inject/register.name 逐字、files 白名单 vs 磁盘、无 workspace:、宿主包不落 dependencies、BUILD_TAG 双端同串）；esm-load-check 覆盖 AC-20（两产物动态 import 不抛错）；AC-21/22/23（真实装入/回滚演练/安装步骤）需宿主 profile 环境 → 人工补测清单 §六。

## 六、人工补测清单（环境限制，非交付缺陷）

第 2 轮 5 项延续，均仍适用（panel.js/index.js/roleflow 自第 2 轮后零改动）：

| # | 项 | 判据 | 方法/工具 |
|---|----|------|-----------|
| 1 | AC-15 端到端 GUI 可见 | 装后宿主侧栏出现浮层入口、点开 M0–M11 壳渲染 | 重启宿主 → 浏览器 GUI 人工目检（沙箱无法起浏览器，实测确认） |
| 2 | AC-21 profile 真实装入 | 启动日志出现插件加载、无报错 | 主 agent 核对 link+bundles 后重启宿主（子代理权限钉死工作区） |
| 3 | AC-22/23 安装回滚演练 | `pnpm remove content-company` + bundles 摘除 + git 基线 5b5dca4 可执行 | 主 agent 照 PRD 三步执行一次并验证宿主可起 |
| 4 | AC-10/11 开关真实落盘证据 | 拨 on → /memo on → worksRoot 出现事件卡/runs → switches 读数更新 | 需真实写作会话，GUI+宿主环境人工验证 |
| 5 | AC-20 浏览器侧装载 | client 产物在真实 module loader 下不抛错 | 宿主重启后看 client-diag / 控制台（report 通道保留） |

## 七、缺陷表（仅列本轮复验后仍开放项）

| 编号 | 严重级 | 功能模块 | 复现步骤 | 期望行为 | 实际行为 | 关联验收项 | 检测命令 | 通过判据 |
|------|--------|----------|----------|----------|----------|------------|----------|----------|
| C1 | P3 | craft（client/panel.js 视觉） | grep client/panel.js 的 :hover/:focus/transition | 交互元素有 hover/pressed/focus 视觉反馈 | 三者均 0 处（cursor:pointer=9、disabled=27 已有）；按钮/输入无悬停/聚焦态样式 | 0d craft 观察（不阻断） | - | - |

D6 已闭合，不再列入本表（复验对照见 §三）。

## 八、结论

**可验收（代码层）。** D6 闭合（检测命令 exit 0 + 命中数 1→0 两口径一致 + 门禁红绿对抗有效）；回归契约 7 项全绿（319/319、86/86、15/15、三检查器 ALL-PASS、npm run check）；提交面干净、接口与架构结论延续；唯一开放项 C1 为 P3 craft 观察（不阻断，lead 可另起 craft 轮或作观察接受）。进入验收后，人工补测 5 项需宿主/profile 环境执行，不阻断代码验收。
