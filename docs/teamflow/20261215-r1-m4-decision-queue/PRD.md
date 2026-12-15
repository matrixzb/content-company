<!-- meta: summary="建 M4 决策队列：decision 新增被问人字段（askedFill）与会话绑定核验、按人待办队列、会话＋收件箱两级投递、subagent_ref 打回续问——补齐 roleflow 两段式确认『谁该批、去哪通知、打回后怎么续』的闭环" -->

基线依赖：无——docs/teamflow/ 下无更早任务夹（本夹为第一个）；行为基线为 roleflow M0–M3 既有实现（docs/PLAN-ROLEFLOW-PLUGIN.md §9、docs/ACCEPT-M2.md、roleflow/tests(54) / roleflow-identity/tests(15) / tests(278) 三套回归），其已确立行为不得回退。

（取代：无——本需求为纯增量，不改变既有 AC 语义；与 not_proposer 的关系是「新增并行」，见 AC-4/AC-6。）

# M4 决策队列 · PRD

## 1. 背景与目标

roleflow 是内容制作域的协作底座（与 teamflow 研发域并存、各管各的域，D20）。进度：M0 身份层、M1 事件署名、M2 角色与 SOA、M3 任务卡与状态机已落地（提交 4ce4e29 / 0e67e47）；M4（docs/PLAN-ROLEFLOW-PLUGIN.md:286）是方向 B 的最后一步。

现状与痛点（均已实测核对）：

- 两段式确认已有，但「问谁」是隐式的：claim/advance 提案只能由提出者本人确认（roleflow/lib/host.mjs:261 `not_proposer`），移交决策由接收方认（host.mjs:221 acceptTransfer，taskflow.mjs:267 applyTransfer）。★ 需求原文明确：not_proposer＝「提出者本人确认自己的两段式提案」≠ M4 的「被问人批准」——decision 必须**新增** askedFill／被问人字段＋会话绑定核验，不是复用 not_proposer 就完事。
- 隐式放行土壤：host.mjs:256 `resolveActor(store, { fill: fill || decision.byFill, ... })`——不传 fill 时默认成提出者，且没有会话级身份核验。
- 没有聚合视图：roleflow-identity 面板「待答决策数」只能占位「待 M4（决策队列未建）」（PLAN:274、client.js:47-50）。
- 没有通知：§10-2 已裁走两段式 roleflow_commit＋本地 pending 文件，代价＝「不点回来就不生效」——待办决策等人主动来看；§10-1 已裁 M4 先做会话内＋收件箱两级投递，IM 级等桥接通。
- 打回没有闭环：打回后子代理不知道打回原因，只能人工另起新子代理（subagent_ref 续问未建）。

目标（产品语义一句话）：**每条待办决策都能回答「谁该动作、去哪通知、打回后怎么续」，且批准只在被问人的会话里生效。**

四件交付（对应需求四件）：

1. 按人决策队列（谁该动作）；
2. 三级投递 会话→IM→收件箱，本期按 §10-1 裁定口径实现**会话＋收件箱**两级（IM 级留口子不实现）；
3. subagent_ref 打回带反馈续问同一子代理；
4. 批准只在被要求人的会话里可提交（askedFill ＋ whoami 会话绑定核验）。

## 2. 用户故事与验收标准

### US1 批准人：「我一眼看到谁该为什么动作」

- **AC-1（P0 · askedFill 字段）**：decision 记录新增 `askedFill`（被问人 PositionFill id）。既有三类第一段来源的默认映射：claim/advance 两段式提案 ⇒ askedFill＝byFill（保持「提出者确认自己的提案」行为不变）；transfer ⇒ askedFill＝toFill。无该字段的老记录读取时按同规则回退（遵 §11「加字段不 bump version」，不写迁移脚本、不动旧记录）。
- **AC-2（P0 · 按人队列查询）**：提供 pending 决策查询（扩展 `roleflow_task_board` 或新工具，基于 host.mjs:311-315 board() 既有 {tasks, pending} 形状）：按 askedFill 分组返回，每条含 decisionId / type / taskId / question / 状态 / 等待时长；可按指定 askedFill 过滤；队列为空返回空列表不报错。
- **AC-3（P0 · 队列出流）**：决策变为 applied / rejected / stale 后立即从 pending 队列消失（status=pending 查询不含）。

### US2 被问人：「我的批准只有从我这里来才生效」

- **AC-4（P0 · 会话绑定核验）**：`roleflow_commit` 与移交认领导作前过会话绑定核验：经 roleflow-identity `whoami`（sessionKey 精确或 type+externalId 两路命中，roleflow-identity/lib/host.mjs:300-329）解析调用者身份 → 映射到 PositionFill → 与 decision.askedFill 比对；不一致 ⇒ 拒绝，新增错误码 `not_asked`（与 `not_proposer` 可区分），并落审计（含实际身份与 askedFill）。
- **AC-5（P0 · 不隐式放行）**：调用者解析不到 Person/fill（未绑定会话、身份参数缺失）一律拒绝；移除批准路径上 `fill || decision.byFill` 的默认语义（host.mjs:256）——「没传人」不再等于「提出者自己」。
- **AC-6（P0 · 不回退）**：被问人通过核验后走既有流程：stale 核对（host.mjs:270）→ authorize（:275）→ soaGate（:282）→ commitClaim/commitAdvance，行为与 M2/M3 一致；三套回归测试保持全绿。

### US3 被问人／发起人：「该我动的时候它来找我」

- **AC-7（P0 · 两级投递）**：新 pending 决策产生时按 §10-1 裁定口径投递（会话＋收件箱）：askedFill 的渠道绑定带 sessionKey 时，用 send_message 向该会话推送决策摘要（type / task / question / 如何处理）；无论会话投递成败，落一条收件箱记录（decisionId / askedFill / channel / result / timestamp）。未验证绑定不投递（§11 风险表口径）。
- **AC-8（P0 · 投递兜底）**：会话投递失败（无绑定／会话不可达）不阻塞决策生成；收件箱记录如实反映投递结果与失败原因，不假报成功。
- **AC-9（P0 · 收件箱查询）**：收件箱按人可查（新工具或 board 扩展）：返回该人的决策通知，可区分未投递／全部。

### US4 发起人／审核者：「打回不是结束，是新一轮的开始」

- **AC-10（P0 · 打回续问）**：decision/task 可携带 `subagent_ref`（指向既有子代理）；打回带反馈时，反馈文本与轮次记入决策记录；续问＝向 subagent_ref 指向的原会话 send_message（同一会话续跑，**不新建子代理**）；子代理再提交更新同一条决策／任务记录，续问轮次可追溯。
- **AC-11（P0 · 打回降级）**：subagent_ref 缺失或目标会话已不存在时，打回降级为收件箱通知（不新建子代理、不静默吞掉），并明示降级原因。

### US5 工程底线

- **AC-12（P0 · 回归＋新测试）**：`node --test roleflow/tests/`（54）· `node --test roleflow-identity/tests/`（15）· `node --test tests/`（278）全绿；新增测试至少覆盖：askedFill 默认值与读取兼容 / 会话身份一致 / 不一致（not_asked）/ 解析不到 / 会话投递失败兜底 / 打回续问同一会话 / 队列出流。**勿对 roleflow/tests 跑 vitest**。
- **AC-13（P1 · 面板计数转正）**：roleflow-identity 面板「待答决策数」从占位「待 M4」（PLAN:274、client.js:47-50）改为真实数据——跨包只读引用、不共表（D19 口径）；若跨包读取路径技术上不可行，保留占位并在产物中说明（对应 openQuestions）。

## 3. 范围与非目标

**范围内**：需求四件（①按人队列 ②会话＋收件箱两级投递 ③subagent_ref 打回续问 ④批准限被问人会话）；decision schema 增字段（askedFill、打回反馈、subagent_ref 相关）；新增测试；.gitignore 核对项（见工程约束 6）。

**非目标**：

- IM 级投递（微信等）：§10-1 裁定「等桥接通」，本期只留接口／配置位，不实现。
- 多人会签 / quorum（requiredRespondents，§11 风险表口径）：本期一条决策一个 askedFill。
- 超时提醒／升级／自动重试。
- M5 看板增强（按人过滤泳道、approval approver 的 core patch 评估）与任何 dsh-core patch（§10-2 裁定不 patch）。
- 身份面板交互化（遵 D18 只读查询台口径）。
- teamflow 研发域一行不改（D20）。

## 4. anti-goals / 反面目标

就算测试全绿，这些结果也会让产品失败（均可被使用者直接观察）：

1. **批准绑定形同虚设**：非被问人的会话调 `roleflow_commit` 仍返回 ok，或核验失败被吞掉、报成「提交成功」。观察：换未绑定／他人会话调 commit，照样生效。
2. **原有流程卡死**：提出者确认自己的两段式提案被新核验拦下（正常 claim/advance 流程报 not_asked），或既有 54 条 roleflow 测试任何一条变红。
3. **僵尸队列**：决策处理完 pending 里不消失；或队列出现 askedFill 为空的条目、无法按人归组。
4. **打回断线**：打回后续问消息里看不到打回原因，或续问对象不是 subagent_ref 的原会话（成员列表多出一个新成员），子代理等于从头再来。
5. **投递静默**：存在 pending 决策，但被问人收件箱无记录、会话无通知，人只能靠主动翻查才发现——§10-2「不点回来就不生效」的代价放大成「连该回来都不知道」。

## 5. 交互流程摘要

第一段（既有）claim/advance/transfer 产生 Decision（新增：携带 askedFill、可选 subagent_ref）→ **两级投递**：会话推送（sessionKey 可解析则 send_message；失败不阻塞）＋收件箱记录 → 被问人在自己会话里处理 → 第二段 roleflow_commit / acceptTransfer 触发 **whoami 会话绑定核验** → 通过：走既有 authorize/soaGate/stale → applied，队列出流；打回（带反馈）：反馈入账 ＋ 向 subagent_ref 原会话 send_message **续问** → 子代理再提交更新同一条记录 → 直至 applied 或人工关闭（是否留「关闭」出口见 openQuestions）。

## 6. 优先级

- **P0（本期硬指标）**：AC-1～AC-12——需求四件全要，无降级空间。
- **P1（可行则做，不可行说明）**：AC-13 面板计数转正。
- **本期不做**：IM 级投递、quorum、超时提醒（见非目标）。

## 7. 依赖与风险

**依赖**：

- roleflow-identity 会话绑定链：bindChannel 写 sessionKey（roleflow-identity/lib/host.mjs:155-160）、whoami 三段解析（:300-329）；wingzb 持 dev/qa/review/qa-gate 四角色并已绑真实微信身份，可用于 AC-4/5 的真实环境验证（externalId 不在本文复述，见需求原文与绑定记录）。
- §11「未验证绑定不投递敏感决策」：会话投递只对绑定上已有的 sessionKey 进行。

**风险**：

- 语义混淆：not_proposer（host.mjs:261）≠ 被问人核验——需求原文明确新增 askedFill 字段；两错误码可区分、都落审计。
- 行为变更点：host.mjs:256 `fill || decision.byFill` 默认语义移除（AC-5）是本期唯一既有行为改动，必须被回归覆盖。
- 会话投递依赖活会话；桥未接通时只有收件箱——投递结果必须如实记录（AC-8）。
- main 领先 origin/main 12 提交未推送（实测；需求写 11，fd4e6f5 新增一条），本改动将继续叠加；push 时机归用户，不自行推送。
- schema 演进纪律（§11）：加字段不 bump version，需要迁移写显式脚本——askedFill 兼容走读取回退（AC-1），不动旧记录。

## 8. 里程碑建议

- **M4.1 核心语义**：askedFill schema ＋ 会话绑定核验 ＋ 不隐式放行（AC-1/4/5/6）＋回归。
- **M4.2 队列**：按人队列查询＋出流（AC-2/3）；（P1）面板计数（AC-13）。
- **M4.3 投递**：会话＋收件箱两级投递与收件箱查询（AC-7/8/9）。
- **M4.4 打回＋收口**：subagent_ref 打回续问与降级（AC-10/11）＋全量回归与新测试（AC-12）。

## 9. 工程约束（需求原文照录＋实测核对）

1. **基线（需求原文照录）**：`node --test roleflow/tests/`（54）· `node --test roleflow-identity/tests/`（15）· `node --test tests/`（278）；**勿对 roleflow/tests 跑 vitest**。
2. **推送状态**（需求原文「main 领先 origin 11 提交未推送」；实测 12——fd4e6f5 新增一条）：本次无推送指令，**不自行 push**。
3. **safeKey 修复**（需求原文「roleflow/lib/store.mjs 全部 putRecord 键 base64url 化，教训 L12，尚未 git commit，只在工作区」）：**实测已随 fd4e6f5 入库，工作区干净**（仅 .memsearch/memory/2026-12-15.md 记忆文件改动，与本需求无关）——无需补提交；dev 阶段改 store.mjs 不得回退该修复（全部 putRecord 键走 safeKey，store.mjs:47-48）。
4. **分支**（状态索引：分支 main、工作区干净）：直接在 main 上开发，无建分支指令。
5. **开发路径**（需求原文「读 host.mjs:200-250 ask 全段＋descriptors.mjs 工具清单＋会话绑定链（whoami/person_bind 落点）→ 设计 decision 队列 schema＋三级投递钩子 → 实现 → node --test 回归」）：本 PRD 已代核——host.mjs 无独立 ask 函数，「ask」即产决策的第一段（:204-218 transferTask，:216 putDecision；claim/advance 走 prepareClaim/prepareAdvance）；descriptors.mjs 共 17 个工具（:432 roleflow_commit、:455 task_board、:480 permission_check 等）；会话绑定链落点＝roleflow-identity/lib/host.mjs:155-160（bindChannel sessionKey）＋:300-329（whoami）。dev 阶段可直接据此进 schema 设计，不必重读。
6. **.gitignore 审计（本项目栈：Node ≥20 ESM、无 lockfile、node --test）**：现有覆盖已足（node_modules/、dist/、*.log、.env*、*.pem/*.key、secrets/、tmp/、.cache/、logs/teamflow/）；`.agents/worktrees/` 由其内自带 .gitignore（`*`）自忽略（实测 `!!`），无需处理。dev 阶段动作项：① 处理 .gitignore 记忆目录矛盾——47-48 行放开 content-company-ledger-memory/ 入库（2026-12-13 用户批准）被 51 行 dsh-ledger-memory 追加忽略覆盖，当前该目录不入库；默认按已有批准恢复入库，由 wingzb 确认。② .memsearch/memory/ 已 tracked 且逐日变动（当前脏工作区来源）；默认保留 tracked（与 D13 精神一致），若要干净工作区则 git rm --cached ＋ ignore，由 wingzb 裁定。③ 可顺手补 .vscode/ 与 .idea/ 两行（低风险）。
7. **文档边界**：产物只写本任务夹；不写宿主 docs/<role>/；日志不散落项目根目录；本工作区无 AGENTS.md、无 managed zone、无需改动。docs/teamflow/memory.md 不存在，且本需求未引入新团队约定／技术栈决策（Node ESM、node --test、ctx.storage、两包结构均沿已有裁定 D19/D20），**不写回 memory**。
8. **身份验证**：wingzb 的四角色与真实微信绑定用于 AC-4/5 真实环境验证；验证以绑定记录为准，身份 externalId 不写入 git 跟踪文档。

## 10. 假设与待澄清

- **(a · fact) 批准粒度**：「被问人的会话」按 Person 级（该 Person 任一只绑定渠道的会话都算「他的」）还是按具体渠道绑定级？需求 wording 未定，repo 也定不死（whoami 两条命中路径都支持）。默认 **Person 级**——与 whoami 跨渠道命中语义及 M0「同一人多渠道归一行」设计（PLAN:274）一致。若改绑定级，AC-4 核验与 not_asked 语义随之收紧（多渠道用户换渠道会被拒）。
- **(a · fact) 收件箱存储形态**：PLAN 只说「收件箱」未定存储。默认 **独立收件箱记录**（ctx.storage 新 domain、按人查询、跨重启持久）——投递结果与决策生命周期解耦，多渠道多次投递互不覆盖。若改挂在 decision 记录字段上，AC-7/9 实现形态改变（查询限于单渠道）。
- **(b · taste) 打回是否留「关闭」出口**：纯续问意味着被拒子代理可被无限循环打回。默认 **两个出口**——「续问」（默认路径，需求口径）＋「关闭」（人工终止、落审计、不再续问）。若只要单出口，AC-10/11 需补终态说明。
- **(a · fact) .gitignore 记忆目录矛盾**：47-48 行（2026-12-13 用户批准 content-company-ledger-memory/ 入库）被 51 行 dsh-ledger-memory 追加忽略覆盖——当前该目录不入库。默认 **按已有批准恢复入库**（删／调 51 行）；若维持现状（忽略），记忆只在本机，需另设备份渠道。由 wingzb 裁定。
- 备注①：需求引用的交接单 `_handoff/2026-12-15-1644-roleflow-M4-决策队列开工.md` 实测不存在（_handoff/ 下仅有 2026-12-11-1655-交接块-回流节律待验.md）；本 PRD 以仓库实测为准，需求所列状态项已逐条核对并修正两处（safeKey 已入库；main 领先 12 提交）。
- 备注②：docs/teamflow/memory.md 不存在且本需求无新约定，不新建（见工程约束 7）。