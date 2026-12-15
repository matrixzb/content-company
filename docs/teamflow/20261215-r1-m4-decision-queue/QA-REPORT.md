# M4 决策队列 · QA 报告（第 1 轮）

- 日期：2026-12-15 ｜ 执行：QA（agent-17）｜ 分支：main（改动未提交，待验收收口）
- 交付物：roleflow M4 决策队列（AC-1~13）。改动 9 文件 + 新增 3 代码/测试文件（identity.mjs、notify.mjs、decision-queue.test.mjs）+ 任务夹文档。
- 环境：macOS ／ node:test（`node --test`）；沙箱内浏览器不可启动（环境限制，非交付缺陷，见人工补测清单）。
- 说明：注入文本所指 `products/<product>/AGENTS.md` 在本工作区不存在（无 products/ 目录、根目录无 AGENTS.md），工程约定以任务夹 PRD/TECHNICAL 与仓库实测为准。

## 一、验证结果总览（全部通过）

| # | 检查 | 命令 | 退出码 | 结果 |
|---|------|------|--------|------|
| 1 | roleflow 套件 | `node --test roleflow/tests/` | 0 | 72/72 过、0 败 |
| 2 | roleflow-identity 套件 | `node --test roleflow-identity/tests/` | 0 | 15/15 过、0 败 |
| 3 | 根 tests 套件 | `node --test tests/` | 0 | 278/278 过、0 败 |
| 4 | run 目录 8 个自检脚本重跑 | `node logs/teamflow/tf-mxoh1fv0-bb64hw/scripts/{check-askedof,check-descriptors-m4,inbox-store-check,host-m4-check,identity-adapter-check(含 --noctx),notify-smoke,panel-queue-check,smoke-t7-handler-level}.mjs` | 全 0 | 全过（askedOf 12 项／descriptors 21 工具／inbox 往返／host 10 组含 not_asked+fail-closed／identity 四态／notify 11 项／面板三态／handler 冒烟） |
| 5 | 独立导入冒烟 | `node -e "import(…)"` 五模块 | 0 | IMPORT_SMOKE_OK（index.js/identity/notify/store/taskflow 均可加载） |
| 6 | 提交面卫生 | `git status --porcelain` + `git check-ignore -v` | 0 | 仅预期文件；logs/teamflow/（.gitignore:54）与 node_modules/（:1）已忽略，无构建产物/缓存/密钥入库面 |

三套计数与 dev 交付自检（365 过 0 败）一致；AC-12「三套全绿」达成。

## 二、AC 逐项核对

| AC | 验证方式 | 结果 |
|----|----------|------|
| AC-1 askedFill 落账＋读取回退 | `askedOf`（taskflow.mjs:161）唯一回退实现；check-askedof 12/12；decision-queue.test.mjs 用例 :90/:101 | ✅ |
| AC-2 按人队列 | `board(store,{askedFill})`（host.mjs:507）；测试 :469（归组/字段/过滤/空队列 []） | ✅ |
| AC-3 处理完即出流 | 测试 :469「applied 出流」；:442「close 立即出队列」 | ✅ |
| AC-4 身份核验 not_asked＋审计 | identityGate（host.mjs:357）三路拒绝均 `auditIdentityReject`（:402-408 含实际身份与 askedFill）；决策保持 pending；测试 :159；host-m4-check 10 组 | ✅ |
| AC-5 fail-closed＋移除隐式默认 | host.mjs:291 注释在案「移除 fill‖decision.byFill」；未注入 deps⇒identity_unavailable；测试 :185；not_asked 与 not_proposer（:298）错误码可区分 | ✅ |
| AC-6 既有链不回退、回归全绿 | 身份闸在 stale→authorize→soaGate 之前、通过后语义不变（host.mjs:275 注释）；host.test.mjs 仅机械补 stubIdentityAs+sessionKey、断言语义不变（diff 已抽查）；三套 365 全绿 | ✅ |
| AC-7 两级投递 | notify.mjs queueDelivery：inbox 必落＋transport.pushSummary best-effort；transport 经 ctx.sessions.get/agents.currentInitiator/subagents.sendMessage 组装（index.js:83-105，蓝图口径）；IM 口子注释预留（notify.mjs:174）；测试 :246 | ✅ |
| AC-8 投递失败不阻塞 | queueDelivery 异常全包＋writeRow 二次兜底；index.js:124 catch 不冒泡；notify-smoke 11/11（transport 抛错⇒failed+原因如实） | ✅ |
| AC-9 收件箱按人可查 | `listInbox(store,{humanId,askedFill,undeliveredOnly})`（store.mjs:572）；inbox-store-check 全过；handler roleflow_decision_inbox（index.js:251） | ✅ |
| AC-10 打回续问 | rejectDecision（host.mjs:419）轮次入账、awaiting→proposer、返回 subagentRef；rejectFollowup 向原会话 send_message、不新建子代理（index.js:127-160）；测试 :374/:411 | ✅ |
| AC-11 ref 缺失降级 | index.js:150 降级收件箱＋明示原因；notify skipped 三口（测试 :306/:340） | ✅ |
| AC-12 测试覆盖 | decision-queue.test.mjs 17 用例（≥7 场景要求）；未对 roleflow/tests 跑 vitest | ✅ |
| AC-13 面板待答数（P1） | client.js 并发 POST /api/roleflow/overview 按 askedHuman 聚合；失败/未启用保留占位并说明（decisionsNotBuilt/decisionsQueueFailed）；panel-queue-check ALL PASS（含降级与空队列）；浏览器实渲染→人工补测 | ✅（代码层） |

工具面：descriptors.mjs 21 工具（grep 计数 21；check-descriptors-m4 全过：无重名、commit 三身份参数、三工具 subagent_ref、board askedFill+queue、四新工具参数对齐设计）；index.js 21 handler 齐、tools-surface 夹具同步（八张表、17→21）。

## 三、架构核对（M3 质量门）

- 蓝图 12 模块落点逐一核验，接口契约全部达成；跨模块调用静态核对（0a）：notify→{askedOf,getFill,putInbox,channelsForPerson}、index→{queueDelivery,loadIdentityHost,resolvePerson,rejectDecision,reviseDecision,closeDecision,listInbox}、host→askedOf——被调成员全部真实导出、参数形状吻合，无「dead on arrival」类失配。
- 重复实现排查：读取回退逻辑唯一收敛于 `askedOf`；身份闸唯一收敛于 `identityGate`（reject/revise/close/commit/accept 五处共用）；无平行漂移实现。
- 已记录偏差（均可接受，非缺陷）：① `loadIdentityHost(ctx)` 需 ctx 实参（蓝图 `loadIdentityHost()` 为略写；openStore 依赖 ctx.get('storage')，fail-closed 语义不变，且失败也缓存）；② identity 多命中（ambiguous）归 `identity_unavailable` 而非 `not_bound`（契约 rule 仅两值，绑定存在时标 not_bound 会误导审计，取 fail-safe 方向，文件头已注明裁定理由）。
- .gitignore 未动：符合「★动文件前需 wingzb 确认」硬前置，属待裁定动作项（见人工补测清单 3），非缺陷。

## 四、缺陷表

未发现缺陷。

## 五、人工补测清单（环境限制，非交付缺陷）

| # | 事项 | 验收判据 | 方法／工具 |
|---|------|----------|------------|
| 1 | AC-13 面板浏览器实渲染（沙箱不可启动浏览器） | roleflow＋roleflow-identity 同时启用时，身份面板「待答决策数」按 Person 显示真实计数（0 照实显示）；roleflow 未启用/路由不可达时保留占位文案并说明原因 | 宿主启用两插件后打开面板页，人工目测；可用 dsh-doc 技能核对插件装配方式 |
| 2 | 会话推送真实投递（transport 依赖宿主 ctx.sessions/agents/subagents 服务） | 宿主内产生 pending 决策后：被问人会话收到摘要推送；无论成败 inbox 有对应行；推送失败时 inbox 原因如实 | 宿主运行中实测（生成一条 claim 提案后查收件箱与会话） |
| 3 | .gitignore 动作项待 wingzb 裁定（PRD openQuestion 4／T11 已提交两项裁定请求：①记忆目录恢复入库 vs 维持忽略 ②是否补 .vscode/ .idea/） | 裁定后单次 edit 落地＋`git check-ignore` 复验；恢复入库需 commit 阶段 `git add content-company-ledger-memory/` | wingzb 人工裁定（合同内待确认项） |

## 六、结论

**代码层达到可验收状态**：13 条 AC 全部有已执行检查佐证（三套 365 测试全绿＋8 个自检脚本重跑全过＋接口一致性/架构核对/提交面卫生通过），未发现缺陷。人工补测清单 3 项需宿主环境或 wingzb 裁定，不构成代码缺陷。建议验收通过后统一收口提交（含 .gitignore 裁定结果，若 wingzb 选恢复入库）。