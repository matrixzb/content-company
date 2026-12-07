# 0004 · 新会话开工简报（插件实现第一段）

> 这份文件是给**新会话的 AI** 读的开场材料。用户开场只需说：
> 「读 `docs/0004-first-session-brief.md`，按它开工。」

## 0. 你的处境

- 工作目录：`/Users/wingzb/deepseek-harness/content-company`（独立 git 仓库，remote = `https://github.com/matrixzb/content-company.git`，PAT 已存 macOS 钥匙串，可直接 `git push`）。
- 上一段工作（架构设计 + 插件接缝盘点）已完结并推送到 `main`。本仓库是**唯一权威来源**，不要靠记忆重述。
- 现在要做的：把这个骨架变成能跑的 DSH 插件（MVP 第一段）。

## 1. 先读，按顺序（不要跳）

1. `HANDOFF.md` — 交接总纲 + dsh-company 行号解剖
2. `docs/design.md` — 设计案 v1（三层复用边界 A/B/C、席位形态、kv 表结构）
3. `docs/0001-mvp-scope.md` — MVP 六段切分，本次做第 1 段
4. `docs/0002-form-borrow-not-semantics.md` — 为什么是「流水线岗位排班表」而不是「抢单公司」
5. `docs/0003-knowledge-in-repo.md` — `knowledge/` 的 frontmatter 检索约定
6. `docs/inventory-novel-line.md` + `docs/inventory-video-line.md` — 可复用插件的行号级接缝

读完再动手。所有接缝行号以这两份盘点为准，**不要凭印象写 API**。

## 2. 第 1 段任务：公司骨架 + 网文线只读贯通

范围（只做这些）：

1. `docs/stage-map.md`：把公司阶段映射到既有状态机
   - 画布 `production.js:27` 的十态（brief/bible/assets/script/storyboard/shots_ready/generating/qc/post/delivered）
   - 豆包线的 G0–G6 闸门
   - 明确哪些阶段是**自动推进**、哪些必须**人工闸**
2. 插件壳：`plugin.json` + `index.js`，单 Cordis insert
   - `kv.open({ name: 'content_company', version: 1, layout: 'per-record', tables: ['works','seats','handoffs','stage_log','knowledge_index'] })`
   - 只暴露 **4 个工具**：`company_next` / `company_dispatch` / `company_status` / `company_knowledge`
   - UI：`ctx.slots.inject('sidebar.panellist')` 挂一个面板（看板，不是 3D 办公室）
3. `seats/*.json` 席位表：直接引用 expert-orchestrator 已落地的 8 席 slug（总编/主笔/设定圣经/运营/读者模拟/连续性校对/审稿人/去味改写）
4. `Handoff` 落盘：`handoff/<work>/<stage>.json`，字段 `from,to,work,stage,inputs,outputs,gate,humanRequired,notes`
5. 网文线**只读**贯通：能读出某部作品当前在哪一态、下一席是谁、缺什么 —— **不触发任何生成**

## 3. 验收标准（做完必须逐条自证）

- [ ] `plugin_manager list_plugins` 能看到本插件且无校验错误
- [ ] `company_status` 返回真实落盘状态（含 `works`/`seats` 计数与当前阶段）
- [ ] `company_next` 对一部已存在的网文作品给出「下一席 + 缺的前置」
- [ ] 全程**零生成调用**：不碰豆包、不碰画布生成、不花钱
- [ ] `docs/stage-map.md` 存在且与两份盘点的行号一致

## 4. 硬约束（违反即返工）

- **生成触发闸保留人工**：豆包 `confirmText` / 画布批准令牌 / beat `awaiting_author` / 抖音 `mode:"publish"` —— 绝不代按、绝不自动填确认语。
- 不做 3D 办公室、不做群聊模拟、不搬 dsh-company 的量化模块。
- 席位执行走 expert-orchestrator 的 `summon_expert(expert, task, readOnly, model)`，**不要**手搓 `ctx.agents.create`。
- 作品正文在 `/Users/wingzb/deepseek-harness/works/<作品名>`，代码仓与内容仓分离，插件里用显式 `dir`/`workId` 参数。
- 手写 `custom-experts.json` 后必须 `rebuildMergedView(dst, { force: true })` 才能召唤席位。

## 5. 开工先验的最大假设

fade / beat / conductor 是 **sessionId 寻址**，conductor 只见证同会话的回执（`lib/run-machine.js:591-634`）。
⇒ 设计决定：**工位落进常驻 conductor 会话**，公司侧只读落盘做状态镜像。
第一件事就用一个最小探针验证这条（读回 kv + 一次跨会话 `send_message` 回执能否被见证），验不过就改方案，别往下堆代码。

## 6. 台账

新项目记得先 `ledger_init`（活跃台账 + decisions + archiveDir 三件必备），把本仓库当项目根。
旧会话台账在 `/Users/wingzb/deepseek-harness/default-workspace/default-workspace-ledger-memory/`，需要历史时读它或 `_stash/2026-12/week1/`。
