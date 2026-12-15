<!-- meta: summary="把 content-company 升级为单插件『小说创作可视化工作台』：按小说流程（题材→大纲→章节→修订→发布）组织流水线，整合讨论/题材确定/专家招募/流程设定/任务分工/岗位工作/内部讨论/拍板台/长篇记忆开关/故事总控开关十大功能块，并升级并入小说工坊写作力学、roleflow 岗位层与 M4 决策队列、借鉴 dev-workbench 专家库认单制派工；交付形态 plugin-full，必须可被宿主安装/加载。" -->

基线依赖：docs/teamflow/20261215-r1-m4-decision-queue（其已定行为——decision 的 askedFill、whoami 会话身份闸、两级投递收件箱、打回续问同一 subagent_ref 会话——必须不回退）

---

## 1. 背景与目标

**现状**：本工作区即 `content-company` 插件（v0.1.0，ESM，已以 `link:/Users/wingzb/deepseek-harness/content-company` 装入 desktop profile 并列于 `dsh.profile.bundles`）。它目前是「Work—Stage—Seat—Handoff」的排期调度壳，阶段语义是软件流水线（brief→…→delivered），client 面板走 `window.__ModuleLoader__.load` 形态（借 dsh-company），尚无小说创作语义。周边已装能力：`dsh-novel-workbench@3.4.2`（写作力学：写作包/章节看板/候选稿抽卡与合稿/成品书库/情节体检）、`dsh-novel-conductor`（故事总控）、`dsh-novel-fade`（长篇有损记忆）、`roleflow` + `roleflow-identity`（M4 决策队列已交付，r1 任务夹）、`dsh-company@0.7.0` 与 `dev-workbench`（专家库招募与认单制派工经验，`dev-workbench/lib/expert-library.js` 231 行）。

**目标**：以后所有小说的创作都在「内容创作公司」这一个可视化工作台完成。工作台按小说编写流程组织流水线：**题材 → 大纲 → 章节 → 修订 → 发布**，不是软件开发流水线。十大功能块全部整合进同一工作台：①小说创作讨论 ②题材讨论确定 ③专家招募选取 ④流程设定 ⑤任务分工 ⑥各岗位、各流程具体工作 ⑦创作团队内部讨论 ⑧拍板台 ⑨长篇记忆开关 ⑩故事总控开关；同时把小说工坊写作力学、roleflow 岗位层与 M4 决策队列的功能升级到内容创作公司中，并借鉴 dev-workbench 的专家库招募与认单制派工经验。

**交付形态契约**：`plugin-full`，必须可被宿主安装/加载（AC-13～AC-23 逐条落成可测判据，见 §6）。

## 2. 用户故事

作为小说作者（wingzb），我要：

- **US-1** 打开宿主后能在 GUI 里看到一个「小说创作工作台」入口，点进去是小说流水线视图，而不是软件研发看板 → AC-1、AC-15。
- **US-2** 开新书时先做题材讨论，团队给出候选题材，我拍板确定一个，之后所有创作环节以它为准 → AC-2。
- **US-3** 为作品招募写作专家（编辑/策划/审校等），组成创作团队，专家与岗位席位挂钩 → AC-4。
- **US-4** 按小说流程设定阶段与门禁（哪些阶段要人工拍板），流程可持久化并驱动派工 → AC-5。
- **US-5** 把「写第 N 章」「修订大纲」等任务发布到看板，成员按认单制认领，派工有台账可查 → AC-6。
- **US-6** 每个岗位（席位）有自己的工作说明与产出定义，能看各自任务队列与产出 → AC-7。
- **US-7** 创作团队能在工作台内部讨论，讨论结论能落成决策或任务；我能在拍板台集中批准/打回待拍板决策，打回带反馈续问原会话 → AC-3、AC-8、AC-9。
- **US-8** 写章节时直接用工作台内的写作力学：开写作包、章节看板、候选稿抽卡与合稿、查情节体检；成品书库可读 → AC-12。
- **US-9** 用两个开关控制长篇记忆（dsh-novel-fade 语义）与故事总控（dsh-novel-conductor 语义）是否介入创作 → AC-10、AC-11。

## 3. 范围与非目标

**范围**：content-company 单插件内的 host 半身（工具/存储/调度）与 client 半身（工作台 UI）升级；novel-workbench 写作力学的整合（接线方式见「假设与待澄清」Q2）；roleflow 岗位层与 M4 决策队列在工作台内的入口与呈现；专家库招募与认单制派工； Novel 流水线阶段机（题材→大纲→章节→修订→发布）；安装/回滚步骤文档。

**非目标**：不改造 dsh-novel-workbench / dsh-novel-conductor / dsh-novel-fade 三个插件自身的内部实现；不做多用户协作与账号体系（单人 + 子代理团队）；不做移动端 UI；不实现题材自动抓取/联网选题（题材讨论的候选由团队代理产出）；不改动 r1 已交付的 roleflow 决策队列存储语义（只在其上加工作台入口）；不做视频/短剧线（保留既有能力，不升级）。

## 4. anti-goals / 反面目标

即使测试全绿，出现以下任一情况即算产品失败：

1. **绿而不现**：单元测试全绿，但装进宿主后工作台入口在 GUI 里根本不出现（slot `name` 与注册名对不上被静默跳过——probe-v2 表格对齐器实锤过这种死法）。
2. **流水线换皮**：阶段看板里显示的仍是「待办/开发中/测试/验收」这类软件语义，小说流程只存在于文档里，用户从界面上看不出自己在写小说的哪个环节。
3. **整合但绕行**：工作台开了「开写作包」，实际仍要跳到 dsh-novel-workbench 的独立浮层去操作，两套入口数据不互通，用户感觉在用两个产品。
4. **拍板失义**：拍板台上的决策看不出「被问人是谁、去处在哪」，或打回后另起了一个新会话而不是续问原会话——M4 已交付的语义被升级过程悄悄退化。
5. **开关是摆设**：长篇记忆/故事总控开关拨到「开」后，写章流程的行为没有任何可观察变化（不沉淀事件卡、总控不介入），用户只能相信它生效。
6. **安装弄坏宿主**：升级后宿主启动即炸，而仓库里没有一份可照做的回滚步骤，用户只能靠人肉手术救回。

## 5. 交互流程概要

工作台入口（侧栏/覆盖层，形态见 Q5）→ **作品列表**（选书或开新书）→ 新书走 **题材讨论**（候选题材 → 拍板确定）→ 进入 **流水线总览**：题材→大纲→章节→修订→发布五段，每段显示当前阶段、负责席位、待拍板数 → **流程设定**页配置阶段/门禁 → **专家招募**页组建团队（认单制派工）→ 章节写作环：写作包 → 抽卡候选稿 → 合稿 → 情节体检 → 章节看板落账 → 团队讨论与拍板台贯穿全程 → 发布段收口。长篇记忆与故事总控两个全局开关常驻工作台顶栏。

## 6. 验收标准（AC）

### 功能面（AC-1～AC-12）

| # | AC | 优先级 |
|---|----|--------|
| AC-1 | **小说流水线总览**：工作台对任一作品渲染五段流水线（题材/大纲/章节/修订/发布），阶段名与状态均为小说语义（判据：界面文案 grep 不出现「开发中/测试中/验收」等软件阶段词作为小说阶段名；每段可点开看到该段任务与产出）。 | P0 |
| AC-2 | **题材讨论与确定**：开新书流程提供题材讨论面板，产出 ≥3 个候选题材；确定动作落成一条决策记录（含最终题材），作品设定中写入已确定题材；未确定题材前流水线停在题材段且后续段只读。 | P0 |
| AC-3 | **小说创作讨论**：工作台内可对任一作品发起结构化讨论（议题/参与席位/结论三字段落盘），讨论结论可一键转为决策或任务卡。 | P1 |
| AC-4 | **专家招募选取**：专家库列出候选专家（借鉴 dev-workbench `lib/expert-library.js` 的专家模型），支持招募入队并绑定到席位/岗位 fill；招募记录持久化，作品页可见团队成员名单。 | P0 |
| AC-5 | **流程设定**：可配置小说流水线的阶段清单与各阶段人工闸（哪些阶段需拍板），配置持久化（每作品一份），并真实驱动派工与门禁——关掉某闸后该阶段派工不再要求拍板。 | P0 |
| AC-6 | **任务分工与认单制派工**：任务发布到看板后，成员可认单认领（借鉴 dsh-company 0.7.0 / dev-workbench 经验）；认领、派单、完成均有台账行（work/unit 两维可查），无人认领时可按人指派。 | P0 |
| AC-7 | **岗位工作台**：每个席位（seats/*.json 扩展小说岗位字段）有工作说明与产出定义；工作台按岗位展示其任务队列、产出物与当前状态。 | P0 |
| AC-8 | **团队内部讨论**：岗位间讨论记录在工作台内可查（按作品/按议题），支持续聊；讨论与决策/任务的关联可在界面互跳。 | P1 |
| AC-9 | **拍板台**：聚合全部 pending 决策（复用 r1 M4 队列，含 askedFill/等待时长），被问人可在拍板台批准/打回；打回必须带反馈且续问同一 subagent_ref 原会话（不新建子代理）；批准/打回后决策立即出流。判据：r1 三套 node --test 仍全绿，且拍板台 UI 能完成一次端到端打回-续问-再提交。 | P0 |
| AC-10 | **长篇记忆开关**：顶栏可见开关，开启后写章流程沉淀事件卡、写前取简报（对接 dsh-novel-fade 能力）；关闭时行为与现状一致。判据：开→写一章→事件卡文件新增；关→写一章→不新增。 | P1 |
| AC-11 | **故事总控开关**：顶栏可见开关，控制 dsh-novel-conductor 语义的总控是否介入章节写作；开关状态持久化到作品配置。判据同上：开关两态各跑一章，行为差异可观察（总控介入时有总控指令落盘）。 | P1 |
| AC-12 | **写作力学整合**：工作台内可直接使用写作包（开新章产出材料包）、章节看板（章状态/字数/落账）、候选稿抽卡与合稿、成品书库（入库/检索）、情节体检（对章出报告）五项能力，数据与 dsh-novel-workbench 的作品目录互通（判据：经工作台抽卡产生的候选稿在 novel-workbench 侧可见，反之亦然——按 Q2 裁定方式验证）。 | P0 |

### 交付形态契约面（AC-13～AC-23，plugin-full 硬契约）

| # | AC |
|---|----|
| AC-13 | **宿主半入口声明**：`cordis.patch.yml` 存在且 `insert` 的 `id`/`name` 用包根名 `content-company`（子路径会被静默跳过）；`package.json` 含 `dsh.bundle.patch: "./cordis.patch.yml"`。判据：静态读两文件字段存在且 name 逐字为 `content-company`。 |
| AC-14 | **client 半声明与产物**：`package.json` 的 `dsh.client` 字段集合与同仓样本逐字段一致（样本：`dev-workbench` 与本项目现状均为 `{platform:"web", immediately:true, inject:[]}`）；client 构建产物非空且含包 id 字符串 `content-company`。 |
| AC-15 | **UI 挂载点两段式写法**：client 代码中每次挂载均为 `ctx.slots.inject('<slot>', () => ctx.slots.register({ name: '<同一 slot 字符串>', id: '<本插件标识>', order: N }, Component))`——`inject` 参数与 `register.name` 逐字相同，插件标识放 `id`（权威样本：`dsh-novel-workbench/lib/client.js:6857-6863`）。**端到端判据：装进宿主后工作台入口在 GUI 真的出现**（以本机探测到的宿主界面为准），不得以单测绿代替。注意：现有 `client/panel.js` 是 `__ModuleLoader__.load` 形态，本次升级必须改为/新增 slot 形态挂载。 |
| AC-16 | **files 白名单**：`package.json` 的 `files` 数组包含入口声明（`cordis.patch.yml`）与全部构建产物路径（现状 files 已含 `index.js`、`lib/`、`client/`、`cordis.patch.yml`——升级新增的产物文件必须同步进 files）。判据：静态比对 files 与实际分发文件集合。 |
| AC-17 | **依赖协议**：`package.json` 全文不得命中 `workspace:`；所有依赖为可被 profile 解析的形态（semver/registry/已安装链接由 profile 侧管理）。 |
| AC-18 | **宿主运行期依赖按宿主模块表声明**：宿主提供的 `@deepseek-ai/*` 包（如 `@deepseek-ai/schemastery`、`@deepseek-ai/dsh-llm`，参照 `dsh-novel-workbench` 的 peerDependencies 写法）列入 `peerDependencies` + `peerDependenciesMeta`（可选标 optional）；不得把它们写成普通 dependencies。 |
| AC-19 | **构建产物与源码同步**：提交/安装前重新构建；宿主产物与 client 产物均含当前源码特征字符串（或 mtime 晚于全部 src）。判据：构建后 grep 特征串命中。 |
| AC-20 | **装载安全**：两个产物模块顶层均不得抛错。本项目为 ESM（`"type":"module"`），检查命令用动态 import：`node -e "import('file:///Users/wingzb/deepseek-harness/content-company/index.js').then(()=>process.exit(0),e=>{console.error(e);process.exit(1)})"`，client 产物同理，退出码 0。 |
| AC-21 | **profile 真实装入且被宿主加载（端到端）**：本机实测——content-company 已以 `link:/Users/wingzb/deepseek-harness/content-company` 在 profile dependencies 中、`content-company` 已在 `dsh.profile.bundles` 列表、`dsh` 不在 PATH ⇒ **无需重新 pnpm add**；安装步骤 = 重建产物 → 重启宿主（desktop app）→ 启动日志出现该插件 + GUI 工作台入口可见。探测失败或入口不可见时问用户，不许编路径。 |
| AC-22 | **安装带回滚**：安装（重启验证）前写明卸载步骤并实测可执行——反向操作：`cd /Users/wingzb/.dsh/profiles/desktop && pnpm remove content-company`，并从 `dsh.profile.bundles` 摘除 `"content-company"` 条目；因是 link 依赖，移除不伤工作区源码，工作区侧回退到升级前基线提交（当前分支 `feat/novel-writing-workbench`，升级前基线 `5b5dca4`）即可完整还原。装后验证失败（宿主起不来/入口异常）→ 立即执行上述卸载恢复并报告。 |
| AC-23 | **安装步骤给主 agent 照做**：TECHNICAL/安装文档必须含「给主 agent 的三步」：①本机命令（重建 + 装载安全检查）②重启宿主 ③GUI 可见性检查；并附 AC-22 回滚。流水线子代理权限钉死在工作区写不了 profile——不得因「子代理跑不了」把本条降为人工补测而无人真跑（r1 AC-13 教训）。主 agent 执行需一次性升级授权时由用户批准。 |

## 7. 假设与待澄清

- **Q1（fact）**：十个功能块与现有 38 个 `seats/*.json` 的关系——**假定**复用并扩展既有席位表（增小说岗位字段，如「策划/编辑/审校/写手」），不另建岗位表。**若用户要求独立小说岗位表**：seats 加载层需加表切换，工作量 +1 阶段。→ 进 openQuestions 不需要（可由仓库结构自决：扩展）。
- **Q2（fact）**：写作力学整合方式——bridge（content-company 调 dsh-novel-workbench 的 `/novel-studio/api/` RPC）还是深度移植（把其 lib/core 搬入本项目单插件维护）。**假定** bridge 起步（dsh-novel-workbench 3.4.2 已装且稳定，移植需长期双份维护），AC-12 的数据互通判据按 bridge 验证。**若用户要深度移植**：范围扩为代码迁移 + 原插件弃用评估，里程碑 +1。→ 进 openQuestions（taste，见下）。
- **Q3（fact）**：整合后 dsh-novel-workbench / dsh-novel-conductor / dsh-novel-fade 三个独立插件是保留并存还是从 bundles 摘除。**假定**保留并存（避免破坏既有使用习惯），只在工作台内提供统一入口。**若用户要摘除**：需先验证三能力在工作台内 100% 可用再摘，风险高。
- **Q4（fact）**：novel 作品数据归属——章节/候选稿/成品书数据继续存 dsh-novel-workbench 的作品目录（假定是），工作台只做索引与呈现，不复制存储。**若用户要求单一存储**：需迁移方案（超出本期，列为非目标）。
- **Q5（taste）**：工作台视觉风格——沿用现有公司看板风格，还是换「小说工坊」质感（纸质暖色/衬线/章节纸感）。推荐后者（与 dsh-novel-workbench 视觉一脉相承，创作氛围优先）。选前者则工作量更小。
- **Q6（taste）**：工作台挂载形态——侧栏入口 + `shell.overlay` 全屏浮层（dsh-novel-workbench 现有模式，推荐），还是 tab 内嵌。影响 client 结构与 AC-15 的 slot 选型。
- **Q7（taste）**：题材候选的产出来源——纯团队代理讨论产出（假定，非目标里已排除联网抓取），还是允许用户手动录入题材。推荐两者都留（手动录入成本极低）。

**假设与待澄清（汇总）**：以上 Q1～Q7 中，Q1/Q3/Q4 为可由仓库现状自决的事实假定（已写明假定与反事实影响）；Q2/Q5/Q6/Q7 进 `openQuestions`（Q2 偏 fact 混合 taste，按 taste 问；其余为 taste），每条带推荐默认。

## 8. 优先级

- **P0**：AC-1、AC-2、AC-4、AC-5、AC-6、AC-7、AC-9、AC-12、AC-13～AC-23（契约面全部 P0——装不进宿主则一切为零）。
- **P1**：AC-3、AC-8、AC-10、AC-11。
- **P2**（本期不做，留口子）：跨作品对比分析、发布段的一键多平台分发、题材热度数据。

## 9. 依赖与风险

**依赖**：`dsh-novel-workbench@3.4.2`（RPC `/novel-studio/api/` 为接线面）、`dsh-novel-conductor@^0.2.2`、`dsh-novel-fade@^0.8.3`、`roleflow`+`roleflow-identity`（r1 已交付，M4 语义为基线）、`dsh-company@0.7.0` 与 `dev-workbench/lib/expert-library.js`（仅经验借鉴，无代码依赖）、宿主 `@deepseek-ai/schemastery`（peer）。

**风险**：① slot 注册静默失败（probe-v2 实锤）→ AC-15 以 GUI 可见为唯一端到端判据，且保留现有 `client-diag.log` 自诊断通道；② ESM 产物不能按契约原文 `require` 检查 → AC-20 已改用动态 import，QA 不得按旧写法误判失败；③ 双入口数据漂移（工作台与 novel-workbench 各存一份状态）→ AC-12 互通判据 + 单一存储假定（Q4）；④ 升级破坏 r1 决策队列 → AC-9 绑定三套 node --test 全绿；⑤ 范围过大（十块功能 + 契约面）→ 按里程碑切分，契约面（AC-13～23）最先落地保底「装得进、看得见」。

## 10. 里程碑建议

1. **M1 契约保底**（AC-13～AC-23）：slot 化挂载改造 + 装载安全 + 安装/回滚文档 + 端到端装验证——先保证「装得进、看得见」。
2. **M2 流水线骨架**（AC-1、AC-5）：小说五段阶段机与流程设定。
3. **M3 决策与拍板**（AC-9 + roleflow 入口）：拍板台复用 M4 队列。
4. **M4 写作力学整合**（AC-12，含 AC-10/AC-11 开关）：写作包/看板/抽卡合稿/书库/体检接线。
5. **M5 团队面**（AC-2、AC-3、AC-4、AC-6、AC-7、AC-8）：题材讨论、专家招募、认单派工、岗位工作台、内部讨论。

## 11. 工程约束

- **分支**：在已建分支 `feat/novel-writing-workbench` 上开发（host 状态核对已给出）；所有功能提交与「ledger 记忆文件/任务夹」类提交分开提交，不混提。当前未提交改动：ledger 记忆若干文件 + 本任务夹（`?? docs/teamflow/20261216-r2-novel-writing-workbench/`）——开发开工前先将本任务夹与 ledger 改动单独提交，保持功能提交面干净。
- **不 push**：是否推送远端由用户单独决定（.gitignore 注释既有约定）；本期不 push。
- **测试**：roleflow 侧回归一律 `node --test`（三套：roleflow 72、roleflow-identity 15、tests 278，r1 基线），**勿对 roleflow/tests 跑 vitest**；新增功能测试同样 `node --test`。
- **.gitignore 审计（6b）**：已实测——现有 `.gitignore` 覆盖 `node_modules/`、`dist/`、`*.log`（含 `client-diag.log`）、`logs/teamflow/`、`tmp/`、`.cache/`、凭据（`*.pem`/`*.key`/`secrets/`/`.env*`），并含 ledger 记忆目录的显式例外（用户 2026-12-13 批准）。本项目技术栈为 Node ESM 插件 + pnpm，无 Python/Rust 产物需要补充；**开发阶段动作**：若升级引入新构建输出目录（如 `client/views/` 外的新产物），提交前核对 `.gitignore` 不误挡产物、构建中间物（若有）正确挡下；收尾提交用 pathspec 排除 `logs/teamflow/`。
- **文档边界**：合同文档只写 `docs/teamflow/20261216-r2-novel-writing-workbench/`；任务夹建后不可变、不归档、不升版；重试/续跑写回同一夹。不向 AGENTS.md 追加迭代记录。
