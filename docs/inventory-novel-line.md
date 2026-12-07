# 网文/漫画线接缝盘点（`company-anatomy` 2026-12-07，只读）

路径均在 `~/.dsh/profiles/desktop/node_modules/`。

## dsh-novel-workbench 3.4.2
- **无宿主工具**，只有一个 HTTP RPC：`POST /novel-studio/api/`（`lib/index.js:16`，注册于 `:86-88`），按 `body.a='模块.动作'` 分发（`lib/server/api.js:191 createApi`）。约 80 动作：`learn.scan/digest/summarize/import`、`distill.run/apply/json`、`newchapter.brief/directions/draft/status`、`chapter.get/save/delete`、`pack.preview`、`files.*`、`profile.*`、`summary.*`、`work.create/init`。
- 落盘：`<作品根>/.dsh-novel-studio/` = `workspace.json`、`批注/第N章.json`、`写作包/第N章 写作包.md`、`微调/`（`lib/core/workspace.js:30-33,56-68`；旧目录 `.dsh-novel-craft` `:38`）。正文产物：`设定/立项.md`、`大纲.md`、`人物/主要人物列表.json`、`修订清单.md`（`lib/core/pipeline.js:37-47`）。
- 阶段机：`STAGE_IDS=['idea','setting','cast','outline','chapter','revise','finish']`（`pipeline.js:30`）；`:85` 门禁「这些阶段没有偏好档案就别开工」。
- 接缝：唯一有 HTTP 入口的包，但作品根/候选目录写在**插件 config**（`index.js:18-22`）而非调用参数 ⇒ 派活得先改配置或走 `dir.browse/setup.save`；无 session/任务概念、无进度回调；仅 loopback。

## dsh-novel-fade 0.8.3
- 工具：`memo_digest/brief/recall/forget/pin/state/ingest/source/check/consolidate`（`index.js:1023-1198`）。
- 落盘：`<workspace>/.dsh-novel-fade/<book>/`（`index.js:57`，按**工作区+书**存）。
- 记忆态 `active/stale/warm/cold/hot/dormant`；两级闸门 `memo_check`→`memo_consolidate`；开关 `/memo on|off` 是**按会话**的。
- 接缝：入参全是 `sessionId` 寻址（`lib/remote-contract.js`：面板按 workspace、模式方法按 session）⇒ 公司 subagent 是新 session，必须在新 session 内重新开启；**无 HTTP 入口**。

## dsh-novel-beat 0.12.3
- 工具：`beat_plan/next/segment/revert/fork/list/decide/gate/compile/verify/adjust/append/finish`（`index.js:2620-2876`）。
- 落盘：`<root>/.dsh-novel-beat/`（`lib/store.js:21`）；「当前在写的书」= 最近改过 `book.json` 的那本（`:457`）；root 探测优先级 `:72`。
- 两套机器（`lib/schema.js`）：决策 `proposed→asked→answered→committed`（+`superseded/cancelled`），**OPEN 未清空不得写正文**（`:33-47`）；任务 `created→planning→awaiting_author→writing→segment_committed→verifying→completed`（`:93-101`）；段落 `open/committed/reverted/stale`；义务 `open/paid/waived`。闸门=状态差分 `{entity,key,from,to,reason,confidence,evidence(1-8)}`（`:294-305`）。
- 接缝：`awaiting_author` 需**作者作答凭据**（`REQUEST_ORIGIN: author / model-relayed / legacy`），机器不能代答 ⇒ 派活会卡；session/book 寻址；无 HTTP 入口。

## dsh-novel-conductor 0.2.2（**已有的运行时编排层，关键**）
- 工具：`cue_run/step/status/scope/locks/tools/call`（`index.js:241-360`）。
- 落盘：`<workspace>/.dsh-novel-conductor/runs/<runId>/`（`index.js:4`；`lib/consts.js:5`）。
- `RUN_STATES=preflighting→awaiting_author→writing→segmenting→verifying→digesting→closing→completed`；`failed` 可 `cue_run(resume)`；终态 `completed/blocked/aborted`（`consts.js:43-58`）；能力矩阵 `CAPABILITIES=['beat','fanfic','fade','voice']`（`:60`）。
- 机制：不自己调别人工具，而钩 `ctx.on('tools/result')`（`index.js:369,396`）把**同 session 内**的工具调用收成 receipt，按 `beat_verify/voice_check/fic_check` 成功收据判定过关（`lib/run-machine.js:591-634`）⇒ 公司派出的 subagent 若不在 conductor 的 session 里，其产物**不会被 witness**；无 HTTP 入口。

## dsh-novel-image 0.4.6
- 36 工具：`image_import_text/get_canon/update_anchor/compile_prompt/import_asset/set_asset_reference/analyze_style/cover_plan/submit_job/job_status/retry_job/critique_draft/compare_critiques/add_variant/save_provider`…（`index.js:61-860`）。
- 落盘：`<dir>/.dsh-novel-image/`；**`dir` 与 `workId` 是每个工具的显式入参**（最机器友好）。
- 锚点 `draft→confirmed→locked`(+`rejected`)，锁定改写需 `unlock/force`；job 可 cancel/retry。
- 接缝：无 HTTP 入口（Typert remote 只服务侧栏）；provider 密钥只能 UI 填。

## dsh-expert-library 0.1.0 / dsh-expert-orchestrator 2.14.3
- library 无工具，是 **preset bundle**（`dsh.plugin.json`：`preset.targetDir ~/.dsh/.agent-presets/expert-library`，bundles `skills/expert-gestures`、`skills/expert-orchestration`、`library-data`、`config`、`tooling`）。
- orchestrator 工具：`list_experts`、`summon_expert`、`summon_experts`(≤8，并发 4)、`expert-orchestrator:roster`（`lib/tools.js:2038,2126,2164,2266`）。
- 文件：`expert-methods/<slug>.md`、`expert-lessons/<slug>.md`（`:57-58`）；模型档案三层 `<cwd>/.dsh/expert-profiles.json` > `~/.dsh/expert-profiles.json`（`:1466-1467`），执行期现场重读（`:1808`）。
- 无阶段机，只有 per-cwd 写锁（`readOnly` 不占锁）。
- **接缝缺口最小**：`summon_expert(expert, task≤8000, readOnly, model)` 就是「带人格的 subagent 执行器」，可直接替代自建 `ctx.agents.create`；但 task 必须自包含，且不认识 beat/fade 的 session 语义。

## 六包之间的实际耦合
- **文件契约只有 beat↔fade 一条**：fade 把 `.dsh-novel-beat` 当工作区标记（`dsh-novel-fade/lib/store.js:92`）+ `BEAT_ROOT` 读取器（`lib/beat.js:8`）。其余各占一个 dot 目录（`-studio`/`-fade`/`-beat`/`-conductor`/`-image`），**无共享文件契约**；workbench 完全独立（只认 `.dsh-novel-studio` 与 `factory/runs`，`workspace.js:203-205`）。
- **唯一运行时耦合**＝conductor 的 receipt 观察 + 能力矩阵，现成唯一的「跨插件过关」机制。

## 接管层结论（写设计案时采纳）
1. **会话内（主路）**：「写正文」类活派进一个 conductor session，由 `cue_run/cue_step` + receipt 负责过关；公司侧只出 brief 与员工人格，不自己判合格。
2. **会话外（可立即直调）**：workbench 走 `POST /novel-studio/api/`（先设 `projectDir/candidateDir`）；image 走 `image_*`（显式 `dir`/`workId`）。
3. **必须新建接缝**：fade/beat 无跨会话入口 ⇒ 要么加 remote/HTTP，要么把 dispatch 落进它们所在同一 session；beat 的 `awaiting_author` 需要**人工回环**（公司插件只能把问题转回作者，不能自答）。
4. **席位执行器选型**：优先 `summon_expert`（缺口最小），`ctx.agents.create` 留作需要长期会话/记忆注入时的路径。
