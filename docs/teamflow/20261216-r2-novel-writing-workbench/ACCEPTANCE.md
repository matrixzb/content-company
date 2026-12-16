# ACCEPTANCE · r2 小说创作可视化工作台（content-company）— 产品验收

- 验收角色：产品经理（acceptance lead）· 时间：2026-12-16 · 分支：`feat/novel-writing-workbench`（git 基线 `5b5dca4`）
- 依据：本夹 PRD.md（23 条 AC）、TECHNICAL.md（D1–D6）、QA-REPORT.md（第 3 轮，判定「可验收（代码层）」）
- 验收方式：不单独采信 QA 报告——三套测试 + 两个自检脚本本轮**独立重跑**，架构特征串独立抽查，AC 逐条对照。

## 一、独立复验证据（本轮实跑，非转述）

| # | 检查 | 命令 | 结果 |
|---|------|------|------|
| 1 | 功能+契约套件 | `node --test tests/` | ✅ pass 319 / fail 0 |
| 2 | roleflow 路由套件 | `node --test roleflow/tests/` | ✅ pass 86 / fail 0（含 decision-routes） |
| 3 | 身份闸套件 | `node --test roleflow-identity/tests/` | ✅ pass 15 / fail 0 |
| 4 | ESM 装载安全（AC-20） | `node logs/teamflow/tf-mxowad5u-df6jsf/scripts/esm-load-check.mjs` | ✅ 2/2 PASS，exit 0 |
| 5 | 契约面静态判据（AC-13~19） | `node logs/teamflow/tf-mxowad5u-df6jsf/scripts/contract-check.mjs` | ✅ 12/12 CONTRACT-ALL-PASS，exit 0 |

与 QA 第 3 轮记录逐字一致（319/86/15、双检查器 ALL-PASS），无复跑漂移。

## 二、架构一致性检查（M3 质量闸）

- **蓝图落位**：lib/store.js（TABLES+7 新表）、lib/pipeline.js（五段词表/锁链/四态）、lib/experts.js（roster 解析+降级）、lib/workbench.js（work_settings+证据探针）、lib/tools.js（gateOverrides 向后兼容）、index.js 21 条路由、roleflow 5 条决策路由、client/panel.js 两段式 slot——全部实存且被测试覆盖（tests/ 目录 33 个测试文件含 6 个本期新增）。
- **BUILD_TAG 双端同串**：`index.js:52` 与 `client/panel.js:27` 均为 `cc-workbench-20261216`（独立 grep 确认）。
- **slot 逐字（AC-15 代码层硬判据）**：`client/panel.js:1481-1486` — `inject('sidebar.footer.action', … register({ name: 'sidebar.footer.action', id: 'content-company', order: 10 }))` 与 `inject('shell.overlay', … register({ name: 'shell.overlay', id: 'content-company-panel', order: 26 }))`，inject 参数与 register.name 逐字相同，插件标识在 `id`。
- **无双源漂移**：专家名册只借 dev-workbench 形状不跨工作区 import（QA 第 2 轮 §五核对，延续成立）；任务看板与席位派工边界写在 TECHNICAL §1.2，统一台账走 stage_log；拍板 UI 收敛于 M9（DESIGN D6），无两套拍板。
- **已知偏差（QA 第 2 轮记录，验收接受）**：loadIdentityHost 需 ctx 实参、ambiguous 归 identity_unavailable——语义等价，不构成回退。
- 结论：实现遵循蓝图，无「应抽未抽/重复实现/结构破坏」类返工项。

## 三、AC 逐条核对（23 条）

| AC | 名称 | 级别 | 验证方式与证据 | 状态 |
|----|------|------|----------------|------|
| AC-1 | 小说流水线总览 | P0 | pipeline-mapping.test.js（五段词表/四态/锁链）+ routes-novel pipeline 路由 | ✅ 代码层 |
| AC-2 | 题材讨论与确定 | P0 | topics/confirm 路由测试：决策落盘 stage_log + 解锁 + 后续段只读 | ✅ 代码层 |
| AC-3 | 小说创作讨论 | P1 | discussions create/reply/conclude 落盘测试 | ✅ 代码层 |
| AC-4 | 专家招募选取 | P0 | experts-roster.test.js（enriched 优先/limit 钳制/库缺失降级 null）+ recruits 路由 | ✅ 代码层 |
| AC-5 | 流程设定 | P0 | routes-novel：闸覆盖真实驱动 company_next/assign（关闸→不产 pending）；tools.js gateOverrides 缺省零回退（r1 基线全绿佐证） | ✅ 代码层 |
| AC-6 | 认单制派工 | P0 | board claim/assign/done 各落 stage_log 台账行（work/unit 两维）测试 | ✅ 代码层 |
| AC-7 | 岗位工作台 | P0 | seats-detail 路由 + seats schema novel 字段（validateSeat 行为不变） | ✅ 代码层 |
| AC-8 | 团队内部讨论 | P1 | discussions 可查/续聊测试 | ✅ 代码层 |
| AC-9 | 拍板台 | P0 | decision-routes.test.mjs（身份闸 not_asked/identity_unavailable 不回退、reject 续问/降级收件箱两分支）；三套 node --test 本轮重跑全绿 | ✅ 代码层（GUI 端到端归人工补测②） |
| AC-10 | 长篇记忆开关 | P1 | switches-evidence.test.js（空目录→尚未触发；有事件卡→读数）；两态真实写作行为需宿主环境 | ✅ 代码层（真实落盘归人工补测④） |
| AC-11 | 故事总控开关 | P1 | 同上（conductorEvidence runCount） | ✅ 代码层（同④） |
| AC-12 | 写作力学整合 | P0 | bridge 直连 RPC（写后 force:true），QA 第 2 轮 §四接线核对延续；数据互通按 Q2 bridge 口径 | ✅ 代码层（真实互通目检归人工补测） |
| AC-13 | 宿主半入口声明 | P0 | contract-check：patch 入口 name=包根名逐字 | ✅ |
| AC-14 | client 半声明与产物 | P0 | contract-check：dsh.client 字段集合与样本一致 + 产物含包 id | ✅ |
| AC-15 | 两段式 slot 挂载 | P0 | 代码层逐字确认（§二）；**端到端 GUI 可见**需宿主 | ✅ 代码层（端到端归人工补测①） |
| AC-16 | files 白名单 | P0 | contract-check：files vs 磁盘分发文件集合 | ✅ |
| AC-17 | 依赖协议 | P0 | contract-check：无 `workspace:` | ✅ |
| AC-18 | 宿主依赖 peer 声明 | P0 | contract-check：@deepseek-ai/* 在 peerDependencies(+Meta optional) | ✅ |
| AC-19 | 产物与源码同步 | P0 | BUILD_TAG 双端同串（本轮独立 grep） | ✅ |
| AC-20 | 装载安全 | P0 | esm-load-check 动态 import 2/2 exit 0（本轮重跑） | ✅ |
| AC-21 | profile 真实装入 | P0 | 子代理权限钉死工作区，无法起宿主；安装=重建+重启+GUI 验证，步骤已备 | ⏳ 人工补测② |
| AC-22 | 安装带回滚 | P0 | 回滚三步（pnpm remove + bundles 摘除 + git 基线 5b5dca4）已写入 PRD；演练需宿主 | ⏳ 人工补测③ |
| AC-23 | 安装步骤给主 agent | P0 | PRD 含三步（本机命令→重启宿主→GUI 可见检查）+ 回滚，未降为无人真测的补测 | ✅ 文档层（执行归主 agent） |

汇总：23 条中 21 条代码层/文档层通过；AC-21/22 属环境限制（需宿主 profile 环境，子代理不可达），按 PRD 既定政策列入人工补测清单，不沉默、不视为缺陷。

## 四、遗留项与移交（验收不阻断，主 agent / 用户跟进）

1. **人工补测 5 项**（QA 第 3 轮 §六原样延续）：①AC-15 装后 GUI 目检 ②AC-21 profile 真实装入（主 agent 核对 link+bundles 后重启宿主）③AC-22 回滚演练 ④AC-10/11 开关真实落盘（需真实写作会话）⑤AC-20 浏览器侧装载（宿主重启后看 client-diag/控制台）。**其中②③为 P0 契约面，交付闭环前必须真实执行**——r1 AC-7「列了补测无人真跑」教训不得重演。
2. **C1（P3 craft 观察）**：panel.js 交互元素无 hover/focus/transition 视觉反馈（cursor:pointer=9、disabled=27 已有）。不阻断验收；lead 可另起 craft 轮或作观察接受。
3. **.gitignore 裁定项**：dsh-ledger-memory 插件追加 `/content-company-ledger-memory/` 覆盖其上反选行，待 wingzb 裁定（延续观察，非代码缺陷）。
4. **收尾提交提醒**：tests/commit-hygiene.test.js 等 untracked 交付物收尾提交按 pathspec 纳入；logs/teamflow/ 照例排除（已被 ignore）。

## 五、验收意见

代码层达到 PRD 全部可静态/单测验证的判据，架构遵循蓝图无返工项，QA 结论经独立重跑复确认。验收通过（代码层），交付闭环以主 agent 完成三步安装端到端（补测①②③）为准；在此之前不得向用户宣称「装好可见」。

验收结论：✅ 通过
