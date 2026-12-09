# 内容创作公司 · 设计案 v1（2026-12-07）

> 依据：`0001-mvp-scope.md`（范围）、`0002-form-borrow-not-semantics.md`（借形不借语义）、
> `inventory-novel-line.md`、`inventory-video-line.md`（六包接缝）、`HANDOFF.md`（dsh-company 解剖）。

## 0 一句话主张

不做「员工抢单的公司」，做**「一条内容流水线上的岗位排班表」**：
公司插件是**编排层 + 状态层**，不生产内容——生产全部发生在既有插件里
（画布 / workbench / beat / fade / image / doubao / ffmpeg / 发布）。
公司插件的价值 = **把现在靠人搬运的那 4 条接缝接起来**（见两份盘点的「人工搬运发生在哪」）。

## 1 三层复用边界（回答「哪些插件接管、哪些集成」）

| 档 | 含义 | 具体 |
|---|---|---|
| **A 直调** | 公司插件直接调它的工具，不碰它内部 | dsh-ffmpeg（纯函数）、dsh-novel-image（`dir`/`workId` 显式入参）、voice-engine（输出本地路径）、douyin_upload（零人工闸，默认停在 draft） |
| **B 集成** | 调它的工具，但**尊重它自己的阶段机与闸**，越闸不硬闯 | infinite-canvas（G1/G2 + 批准令牌）、doubao-video（G0–G6 + confirmText）、workbench（HTTP RPC `POST /novel-studio/api/`）、beat（OPEN 决策未清空不得写正文） |
| **C 保留人工闸** | 公司只**代人准备**，永不代人按 | 生成触发（`doubao_generate_confirm`、`canvas_auto_generate` 批准令牌）、beat 的 `awaiting_author`、发布 `mode:"publish"`、讯飞凭据配置 |

**这条边界是本案最重要的一条**：盘点已证明这些闸是**设计上的刻意为之**（花钱、耗额度、要作者凭据），
公司插件绕过它们等于把用户的钱和风险置于无人负责的状态。

## 2 公司模型（与 dsh-company 的差异）

dsh-company：一次任务 → 员工**各自认单** → 单人执行 → 回消息。
本案：一份作品 → **固定岗位按阶段流转**，作品状态是主角，不是任务。

因此把认单改成**在固定工序位上认领**（默认开，见 `docs/PLAN-ONE-PLUGIN.md` §八-3 与 ADR 0002 的 2026-12-10 修订）：席位只能接自己 stage 的单，拒单必须指归属，全员拒单由强指派兜底——作品状态仍是主角，不是任务。

```
作品(Work) ── 阶段(Stage) ── 工位(Seat) ── 交接(Handoff)
```

- **Work**：一个网文 IP / 一部短剧。有 `id, 标题, 设定集引用, 当前阶段, 资产路径, 风险账本`。
- **Stage**：复用既有插件的阶段机，不另造一套。MVP 阶段表：
  `brief → bible → script → draft(章) → verify → qc → assets → post → publish`
  与画布 `production.js:27` 的十态做**映射表**（`docs/stage-map.md`，待写），公司侧只做状态镜像与门禁。
  > 已修订（2026-12-07，见 `docs/stage-map.md` C2）：上面这条是**网文线**的序；视频线按画布十态镜像（`assets` 在 `script` 之前）。代码里是 `LINE_STAGES.novel` / `LINE_STAGES.video` 两套序，不存在全公司统一序。
- **Seat**：8 席（已落地，见 `HANDOFF.md`）+ 视频线后扩。席位 = **专家库 slug + 它被允许调的工具白名单 + 它的产出契约**。
- **Handoff**：一次交接口 = 一个结构化文件（`handoff/<work>/<stage>.json`），字段固定：
  `from, to, work, stage, inputs(绝对路径), outputs(期望绝对路径), gate(该过哪道闸), humanRequired(bool), notes`。
  **这一层就是现在靠人复制路径的地方**——所以它是本案的核心产物。

## 3 席位 × 工具白名单（MVP）

| 席位 | slug | 允许调 | 产出契约 |
|---|---|---|---|
| 网文主笔 | 网文主笔 | workbench `newchapter.draft` / beat 写入类 / fade `memo_ingest` | 章节正文 + 变更说明 |
| 网文总编 | 网文总编 | workbench `distill.*` / `pack.preview` / image `critique_draft` | 编辑意见 + 是否过闸 |
| 设定圣经管理员 | 设定圣经管理员 | workbench `files.*` / fade `memo_*` / image `get_canon/update_anchor` | 设定集 diff |
| 连续性校对 | 连续性校对 | fade `memo_recall/check` / beat `verify` | 矛盾清单（带原文引用） |
| 去味改写 | 去味改写 | 仅文本 + ffmpeg 无关 | 改写稿 + 改动对照 |
| AI 读者模拟组 | AI 读者模拟组 | 只读（`readOnly:true`） | 阅读反馈报告 |
| 网文审稿人 | 网文审稿人 | 只读 + `beat_gate` 读 | 审稿结论 |
| 网文运营 | 网文运营 | douyin_upload(draft) / 文案 | 发布草案（标题/文案/话题） |

**执行器选型**：席位执行一律走 `summon_expert(expert, task, readOnly, model)`（接缝缺口最小，见
`inventory-novel-line.md` 末节），不自建 `ctx.agents.create`。需要长期会话与记忆注入的席位（主笔、校对）
才降级到 `ctx.agents.create`。

## 4 会话与见证问题（本案最大的技术风险，必须先定）

盘点结论：fade / beat / conductor 都是 **sessionId 寻址**，conductor 只见证**同 session 内**的工具收据
（`dsh-novel-conductor/lib/run-machine.js:591-634`）。派进 subagent 的员工是**新 session**，
它们的产物不会被 witness，fade 的记忆也不会落进作品的记忆桶。

三条路，本案取 ①：

1. **工位落进 conductor 会话（MVP 采用）**：主笔/校对这类「写正文」的活不在公司 session 里做，
   公司只产出 brief 与 handoff 文件，由**一个常驻的 conductor session** 执行并过关。
   公司侧读 `~/.dsh/infinite-canvas/…` 与 `~/.dsh-novel-beat/`、`.dsh-novel-fade/` 的落盘状态做**状态镜像**（只读）。
2. 给 fade/beat 加 remote/HTTP 入口（要改别人的插件，本案不做）。
3. 每个员工自己开 session 直调（会丢见证与记忆 ⇒ 不用）。

### 4.1 C7 定案（2026-12-07 实测，路径 ① 已由「推测」升为「机制上唯一」）

原设想里还留着一线侥幸：**跨会话派单，用 `send_message` 的返回值当工具收据**让 conductor 见证。
实测这条路**机制上不成立**，比「按 agent 过滤」更硬：

- `dsh-novel-conductor/index.js:22` → `const TOOL_PREFIXES = ['beat_','memo_','voice_','fic_']`；
  `onToolResult(exec, result)`（`index.js:368-377`）第一行就是按前缀过滤，不匹配直接 `return`
  ⇒ **`send_message` 的返回值压根进不了收据队列**，谈不上被谁 drain。
- 捕获之后走 `enqueueRaw(exec, result)`（`lib/receipt-bus.js:19`）；队列挂在
  `globalThis[Symbol.for('dsh-novel-conductor.receipt-queue')]`，`drainRaw(agentId)` 只取
  `item.exec.agent.id === agentId` 的项并 splice 出队（`lib/receipt-bus.js:1-52`）
  ⇒ 即使前缀对上，别的 session 也取不走自己 session 的收据。
- 探针（导入真实 `lib/receipt-bus.js`）逐字输出：
  `capture gate: beat_verify -> true | send_message -> false` ／
  `drainRaw(session-A) got 1 receipt(s); still pending for B: 1`。

**结论**：网文线的见证只能落在**常驻 conductor session**——由它驱动会话跑
`beat_ / memo_ / voice_ / fic_`，收据天然归它；公司 session 只做排期、派单与只读状态镜像。
「公司派单 + `send_message` 回执」这条兜底路已从设计里删除，不再尝试。

## 5 插件形态（借 dsh-company 的形）

- `cordis.patch.yml` 单 insert `connection.command`；manifest `dsh.plugin.json`（title 「内容创作公司」，**故意不叫 CEO**）。
- 存储：`kv.open({name:'content_company',version:1,layout:'per-record',tables:[works,seats,handoffs,stage_log,knowledge_index]})`
  + 落盘镜像 `<work>/.dsh-content-company/`（与既有插件的 dot 目录同级共存，见「文件契约」）。
- 工具面（MVP 只 4 个，刻意少）：
  `company_next`（现在该谁做什么）、`company_assign`（产出 handoff 并唤醒席位）、
  `company_status`（作品/阶段/闸的总状态）、`company_knowledge`（检索仓库内知识）。
- UI：`ctx.slots.inject('sidebar.panellist')` + 主面板（作品看板 / 阶段进度 / 交接队列 / 人工闸待办）。
- **不含** 3D 办公室、不含群聊、不含量化模块（dsh-company 的这三块是噪声）。

## 6 仓库内知识怎么被用起来（不是摆设）

`knowledge/` 下每份文档带 YAML frontmatter：`kind, applies_to(阶段|席位), tags`。
`company_knowledge` 用 `mcp__openviking__find` + 本地 frontmatter 过滤，**把命中的段落注入席位的 task 前缀**。
这样「网文创作方法论」直接影响主笔产出，「短视频运营」直接影响运营席发布草案。
席位人设文件（`seats/*.md`）与知识同源演进：改人设必须能引用知识条目 id。

## 7 MVP 切段（每段可独立验收）

1. **骨架**：插件加载 + 看板渲染 + `works/seats/handoffs` 三表 + 4 工具（空跑）。
2. **网文线只读贯通**：`company_status` 读 workbench/beat/fade 落盘，展示真实阶段与闸状态（不改任何文件）。
3. **单席位贯通**：主笔席经 `summon_expert` 产出 handoff → 章节落盘 → 状态镜像更新。
4. **闸回环**：人工闸（beat `awaiting_author`）在面板里成「待办」，人答完继续。
5. **知识注入**：`company_knowledge` 检索 + 注入席位。
6. 视频线扩（画布/豆包）—— MVP 之后。

## 8 未决问题（需要用户定）

1. **git 身份**：本机 repo-local `user.name/email` 为空，需要邮箱（建议 noreply）。
2. **GitHub 仓库**：需要你建好的空仓库 URL（HTTPS）+ PAT。
3. **作品目录**：作品本体放哪（建议 `~/deepseek-harness/works/<作品名>`，与代码仓库分开）。
4. 公司插件是否进 `dsh-plugins` monorepo（`~/RustroverProjects/dsh-plugins`）还是独立仓库。
