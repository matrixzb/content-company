# roleflow 方案规划（多人协作 · 一人多角色）

状态：**方案规划（未开工）**。日期：2026-12-11。作者：lead（DSH 会话）。
定位：做一个**与 teamflow 同形、但把「人」当一等实体**的协作插件。本文只定方向、边界、分期与验收，不写实现细节。

---

## 0. 一页结论

| 项 | 结论 | 依据 |
|---|---|---|
| 要解决的真问题 | DSH 全机器**没有「人」这个实体**。所有协作插件的"谁"都是会话 id / 员工 id / 平台 senderId，三者互不相通 | 见 §2 事实表 |
| 与 teamflow 的分野 | teamflow 的协作单位是 **workspace**；roleflow 的协作单位是 **person** | `lib/host.mjs:312 workspaceHash` |
| 与 company 的分野 | company 的"员工"＝**一个长期会话 + 人设**，不是人；它的价值在认单制，不在身份 | `dsh-company/index.js:5-6`「每个员工是一个长期存活的智能体会话」 |
| 包结构 | 拆**两包**：`roleflow-identity`（身份底座，可被 content-company / canvas 复用）+ `roleflow`（协作状态机 + 看板） | §3 |
| 最大的坑 | 内置 `approval` 原语**没有 approver 字段** ⇒ 「指定某人批准」做不到，必须自建决策队列 + 两段式提交 | `dsh-team-rooms/lib/tools.ts:33-35` 实测字段 `{agent, toolName, callId, reason, signal}` |
| 存储 | 用 `ctx.storage`（domain JSON），**不用** teamflow 的裸 `fs` 写法（那边无并发锁） | `dsh-plugin-teamflow/lib/host.mjs:312/:317` |
| 第一里程碑 | M0 只做身份层 + 只读面板，能回答"这条消息是谁发的、他持有哪些角色"再往下走 | §9 |
| **2026-12-11 口径收缩 ①** | **人类只有老板一人**。常态入口＝跟**主编**对话（交代任务、讨论整体风格与进度）；次要路径＝就个别小说细节**点名某位专家单聊** ⇒ 多真人身份归并**降级**，不再是首要需求 | 用户 m00464 |
| **2026-12-11 口径收缩 ②** | **岗位与专家分两层**：编辑部 7 席＝**流程岗位**（槽位，固定）；岗位上的执行者是**专家**，从 900+ 专家库按能力选；库里无匹配 ⇒ **编辑新专家上任并入库**，库随项目长大 | 用户 m00505 |
| **可复用的现成底座** | 编排底座 `dsh-expert-orchestrator` **v2.14.3 已安装**（summon / 任务板 DAG / 消息总线 / 评审闸 / 经验池 / 画像 / 写锁）。执行层与评审闸**不重造**，roleflow 只补岗位层 + 常驻对话 + 入库闭环 | §2.5 |
| **新发现的硬缺口** | 自建专家**两条通道不通**：preset `customExperts` → `merged/custom/` 可 summon；库侧 `add.mjs` 写的 `library-data/curated/custom/` **进不了 roster** ⇒ 「造新专家上任」断在最后一公里，必须定单一权威入库路径 | §2.5 |

---

## 1. 需求（用户原话要点）

User said (m00311): 要一个**和 teamflow 类似的新插件**，关键差异＝支持**多人协作** + **一个人同时担任多个角色**；先要**方案规划**。同一条消息还要求详细读 `subagent-session-91b7755c-b0cf-4593-b51d-03612a6b61c4.json`。

> 该文件本机不存在（全盘搜过）。**A/B 证据链缺一半**：那份会话是"一个 agent 在 teamflow 里被反复追问、无确认节点、无署名"的样本，缺它只能从代码侧推断行为，无法核对用户实际遭遇。已在 §10 记为未决项。

需求拆成三件事，缺一不可：
1. **身份**：谁是发消息的人；他在这间房里是谁（角色）；他的会话/设备/渠道账号如何归并到同一个"人"。
2. **多角色**：一个人可同时挂多个角色；角色＝权限与职责，不是会话；切换角色不改会话。
3. **多人**：通知按人投递、批准按人采集、动作按人署名，并且**职责分离**（自己开发自己验收要被拒）。

**2026-12-11 两条新原话（把上面三条的优先级重排了）**：

User said (m00464): 「这个专家团只有我一个人当老板，我正常是跟主编交代任务，讨论整体风格进度等等。个别小说细节我有想法时会和某个专家单独聊。」
User said (m00505): 「7 个专家应该是固定岗位的，至于这个岗位是谁，可以从专家库 900+ 里选择。如果没有合适的，可以编辑新的专家上任，这样随着项目推进，专家库也会越来越强大。」

重排后的优先级：
1. **主编＝常驻可对话对象**（第一入口）。今天 summon 出来的是"一次性专家"，跑完即散，老板没有能长期讨论风格与进度的人。
2. **点名单聊**：老板就某个细节直接找某位专家（今天没有这个入口——专家只能被 PM 召集，不能被老板点名）。
3. **岗位层**：岗位是槽位（能力要求 + 上岗记录），执行者是从专家库选出来的人；换人不动流程。
4. **入库闭环**：库里没有合适的岗 ⇒ 造一个新专家并把 prompt 入库，下次同名能力可复用。
5. 多真人身份归并：**降级为后续里程碑**（M2 保留设计，不进第一版）。

---

## 2. 事实基线（全部 `path:line` 实测；未核实项显式标注）

根：`/Users/wingzb/.dsh/profiles/desktop/node_modules/`（下列相对此根）。

### 2.1 三类主键并存，互不相通

| 插件 | "谁"是什么 | 关键位置 |
|---|---|---|
| `dsh-team-rooms` | `sessionId` | `lib/schema.ts:14`（member: roomId/sessionId/role/joinedAt）、`:45`（RoomMessage: senderSessionId）、`:50/:64` |
| `@xmanrui/dsh-im` | `(channel, 平台 senderId, conversationKey)` | `plugin-src/host/channels/feishu/production.mjs:142`、`telegram:144`、`qq:451`、`wecom:239`、`wecom-app:179`、`dingtalk:229`、`slack:484`、`discord:352` |
| `dsh-company` | `employeeId` + persona（**人设不是人**） | `index.js:77`（ROLE_TEMPLATES 条目）、`:499`（tables）、`:512`（putRecord('employees',…)） |
| `teamflow` | `sessionId`（写进 devAssign 当署名） | `lib/host.mjs:6979/:7045/:7080/:7091` |

**没有任何跨渠道归并逻辑**（实测 grep identity/person/human/actor，逐条看全是噪声：`channels/slack/channel-account-identity.mjs` 指渠道账号、`dsh-company` 只有 `human_required` 布尔、team-rooms 的 "identity" 指三种 id）。两个塌陷面：
- `channels/shared/binding-events.mjs:34 senderId: parsed?.senderId ?? null` ⇒ 渠道不吐 id 时统一塌成 `null`。
- `channels/slack/production.mjs:484 event.user ?? event.bot_id` ⇒ **bot 会混进发送者**。

### 2.2 可白拿的机制（不需要 patch 核心）

| 能力 | 位置 | 拿它做什么 |
|---|---|---|
| durable 消息总线（按 room + per-room seq + 幂等 dedup + 保留 500 条 / 7 天） | `dsh-team-rooms/lib/store.ts:5-6`（RETENTION_MAX_MESSAGES=500 / RETENTION_DAYS=7）、`:222-227`（dedup key `${toolName}:${callId}`）、`:276`（`~/.dsh/team-rooms/<roomId>.json`） | 事件流（"谁在什么时候干了什么"） |
| 在线唤醒 / 离线补投 | `lib/hub.ts:567`（live → `session.followup`）、`:597-601`（回退 `session.inject`）、`:801-823`（outbox，`followup` 失败不丢，下次再投） | 通知投递 |
| 离线等待表 | `lib/hub.ts:86`（`waitingOffline: Map<roomId, {nextCursor}>`）、`getRoomMaxSeq :233`；落盘 `~/.dsh/storages/schedule.json`（其 `schedule` 能力是**借** `dsh-plugin-schedule` 的，见 package.json 的 `"schedule": "dsh-plugin-schedule"`） | 成员上线后补投、定时提醒 |
| 审批原语 | `lib/tools.ts:33-35`（`ctx.get('approval').request({agent, toolName, callId, reason, signal})`，`transfer_task` 用；`lib/hub.ts:486-495` 的 `approvals` Map + wait/resolve 与 `room_transfer_task` **同一套代码**） | 只能批"我自己"，见 §6 |
| 常驻角色会话 | `dsh-company/index.js:14-16`（`ctx.agents.create()` 真会话 + `setup` 内 `systemPrompt.section()` 人设 + `agentCtx.tools.restrict({allow})` 白名单）、`:1192`（`agent.followup` 驱动干活） | 角色执行体 |
| 认单 / 拒单 / 兜底强派 | `index.js:259 parseBid`（中文首行词表 + `:247/:248` 英文正则）、`:1184 runBid`、`:1206 accepted = verdict !== 'decline'`、`:1130 bidPrompt`、`:1157 workPrompt`（把已接单名单塞进去，彼此可见）、`:1346/:1410` 总监强派、`:1445` CEO 指派跳过认单、`:1486/:1505/:1512` 把「模型报错」与「真拒单」分开、`:278-282` 完成判定 | 分派层的现成答案 |
| 可续问子代理 | `subagents.startActivation(..., {keepSession:true, delivery:"caller"})`；用法样例 `dsh-plugin-workflow-canvas/lib/host.mjs:479-513`（`:480 delivery:"caller"`、`:481` keepSession 注释「跑完把 subagent_ref 存进 node.sessions[key]；下次同一节点走 activation(callId, message) 续问，不新建会话」、`:496 subagent_ref`、`:498/:512 saveCanvasQuiet` 持久化）、`:970-978`（按 ref 续问）；`dsh-plugin-teamflow/lib/host.mjs:4725-4726` 是**反向证据**：`keepSession:false`，注释「子代理是一次性的，没有可追问的会话 ⇒ 打回只能重开子代理，无法带反馈续问」 | 一次性生成 vs 可追问，取舍在这里 |
| 会话状态投影（UI） | `dsh-team-rooms/lib/hub.ts:51-53`（`sessionProjections: WeakMap<AgentSession, Room[]>`、`:449 setSessionProjectionListener`、`:508-512` 挂载）；`dsh-plugin-teamflow/lib/host.mjs:419/:5058`（`effectiveSubagentRuntime` 按会话作用域） | 看板高亮 |

### 2.3 teamflow 的可抄与不可抄（**未全量核实**，标 ⚠）

- ⚠ 状态机是**角色键控**的：`running→devAssign`、`testable→qaAssign`、`pending-acceptance→acceptBy`、`accepted|rework→acceptBy`、`needs-human→acceptBy`（报告称 `lib/host.mjs:4451` 与 `:3951`，行号未逐字复核）。**但 `devAssign` 写入的是 sessionId，`acceptBy` 写的是自由字符串** ⇒ 无法校验"批准人 ≠ 开发人"，职责分离不可能。
- ⚠ `claimedBy` / `inProgressBy` 字段**写了没人读**（无权限校验）；`backlogUpdate`（RPC，`host.mjs:4375`）与 client 拖拽（`client.js:15040`）**无鉴权、无按人过滤**。
- ⚠ `teamflow_update` 的 `to` 只允许 `accepted/rework/running/testing/testable/pending-acceptance/needs-human`；`pending`=回退待办、`claimed` 仅 bug 可用。
- ⚠ 执行体只有一个入口：`runtime.subagents.startActivation(..., delivery:"caller")`（`host.mjs:6962`）。"主线程不要写代码"**只是注入文案**（`:1238` 与 `:1336` 同一句字面量），无机制强制。
- ⚠ 落盘 `~/.dsh/teamflow/ws-<name>-<hash>/`，纯 JSON 文件读写（`:312 workspaceHash`、`:317 file = path.join(teamflowDir(), …)`），**无任何并发锁/锁文件**。本机实测只有 `default/teams.json` 等团队配置，无 `backlog/` `runs/`（说明这些是跑过流水线才建）。

### 2.4 已定死的开发纪律（来自 dsh-doc `references/plugin-development.md`）

1. 插件改动＝**一个 bundle**：工作区写包 → `plugin_manager action:"install_bundle" target:<绝对目录>`（每次都要审批）。
2. 禁直接写 profile 的 `package.json`/`cordis.patch.yml`、禁在 `$DSH_HOME` 建包、禁在 profile 目录跑 pnpm。
3. `cordis.patch.yml` 要 **Host + Client 双写**，按最窄作用域选 patch；新能力必须 `manifest.capability: <plugin-name>.<name>`（**必须等于包名末段**）；依赖核心新能力时 `requires: {plugin: dsh-core, version: ">=x.y.z"}`。
4. 安装后先看 `application: applied`，再用无审批的 `cordis_inspect_query` 认新行（provider/method/schema 或 service/capability），**不拿 `plugin_manager list_plugins` 当生效证据**。
5. 装完用户改不了包文件（要改先卸载）⇒ 开发期始终重装当前工作区副本。
6. `dsh --profile "$DSH_PROFILE" --dump-config` 看合成后的配置。

---

### 2.5 已在盘上的现成底座（2026-12-11 复核，改变了方案的取舍）

| 事实 | 证据 |
|---|---|
| 编排底座 `dsh-expert-orchestrator` **v2.14.3 已安装**：`summon_expert` / `summon_experts`（≤8、并发 4）、**一层委派**（子代理被禁再 summon，防权限放大）、零依赖任务板 `taskboard.py`（DAG + 事件 hash 链 + `own` 工件归属 + watchdog）、专家间消息总线、独立 reviewer→PM 交付闸（≤2 轮返工）、经验池（≤3 条注入 + `expert-lessons/<slug>.md`）、专家画像 + 项目层覆盖、写锁/工具预算/闲置 re-claim（多为 prompt 级约束，非 enforced）；A2A 只有脚本 `tools/a2a_taskboard.py`，**未接线**——`agent.cordis.yml` 的 tools 只声明 `summon_expert / summon_experts / team_status / team_reset` | `preset.yml` version 2.14.3；官方 A/B（2026-10-19）：可判 15 场景 **86.7%→93.3%**，未达自设 +20pp、CI 下界 0 ⇒ 不宣称"大幅提升" |
| 专家库规模：**900 条 / 642 活 / 21 职业 / 90 角色**（`list_experts` 报 643 活） | `expert-library-source/library-data/roster.json` + `VERSION`（library_version 0.1.1，built 2026-12-03，roster_sha256_16 `1daca83e13d7bc30`） |
| 条目格式：`library-data/entries/<occupation>/<id>.md`，frontmatter schema `expert/v1`（`id/title_zh/title_en/occupation/role/tags/summary_zh/en/triggers/tools/model/method/enabled`）+ zh/en 双份正文（H2 锚点 `main-scope` 等） | `library-data/entries/tooling/agency__code-reviewer.md` |
| 自建入库工具已存在：`build/dsh-expert-library/tooling/add.mjs` 写 **`<cwd>/library-data/curated/custom/<id>.md`**，`MAX_CUSTOM=200`，退出码 0/1/2/3，红线「只写 workspace、不写 `~/.dsh`、不改用户配置、不 git」；职业枚举内置 16 个（可从 `config/taxonomy.yml` 读） | `add.mjs:26 OCCUPATIONS`、`:27 MAX_CUSTOM`、`:129-133` 红线注释 |
| **小说编辑部 8 席已经在可召唤名册里**：`网文总编 / 网文主笔 / 设定圣经管理员 / 网文运营 / AI 读者模拟组 / 连续性校对 / 网文审稿人 / 去味改写`（slug `custom-043401b3` 等），并已并入 `merged/custom/`（8 个 `custom-*.md`）⇒ **7 席不是要新造，是已经存在、只差没有常驻与点名入口**。**⚠ 但它们只在 preset 侧，库里没有**：`grep -rl "网文总编" <library>/library-data/` **零命中** ⇒ 库 642 条不含这 8 席，"从库里挑这八个岗"目前挑不到 | `expert-sources/custom-experts.json`、`expert-sources/merged/custom/`；grep 实测 2026-12-12 |
| **硬缺口（措辞已更正）**：两条自建通道**未合流**——preset 的 `customExperts` 会进 `merged/custom/`（可 summon）；库侧 `library-data/curated/custom/` 只有自测条目 `expert-selftest.md`，在 preset 的 `expert-sources/` 里 **grep 不到** ⇒ 走 `add.mjs` 造的专家 summon 看不见。**但合并器现成**：`rebuildMergedView(dst,{log})`（`dsh-expert-library/lib/index.js:619,635,700,1313`，hash-guarded），缺的是"把 authored 条目喂进它的输入"这一步，不是要新写合并器 | grep `expert-sources/` 无 `expert-selftest`；`merged/` 目录只有 6 个源目录 |

由此定的两条设计约束：
- **不重造执行层与评审闸**：roleflow 的岗位执行者直接用 summon（v2.14.3 已含任务板/总线/评审闸/经验池），roleflow 只加"岗位层 + 常驻对象 + 老板入口"。
- **入库只留一条权威路径（已裁，见 `decisions/D6.md`、`D7.md`）**：以库的 `library-data`（`add.mjs` + schema `expert/v1` + `MAX_CUSTOM=200`）为真相源，靠已有 `rebuildMergedView` 把它喂进 `expert-sources/merged/`；preset 的 `customExperts` 只当运行时源。第三条试验通道 `~/.dsh/experts/<slug>/`（8 个 novel-*）最终也要归并。造新专家**必须写 `triggers`**（`beforePromptBuild` 按关键词匹配会话文本才注入，截 1200 字符）。

---

## 3. 包结构与能力

```
roleflow-identity/        身份底座（域中立，可被 content-company / canvas 复用）
  manifest.capability: roleflow-identity.identity
  patches: domain(roleflow-person, roleflow-actor-event) + service(roleflow-resolver) + tool(whoami/registry)
  无 UI

roleflow/                 协作状态机 + 看板（域=研发/内容制作）
  manifest.capability: roleflow.roleflow
  requires: { plugin: roleflow-identity, version: ">=0.1.0" }
  patches: domain(roleflow-space, roleflow-role, roleflow-task, roleflow-decision) + service + tool + slot(conversation.view)
```

**为什么拆两包**：身份层是通用底座（席位的"谁在用 C4"、画布主创会话的归属都要用它），研发状态机是域内逻辑；拆开后① patch 面小（身份包完全不碰 UI），② 身份层可单独验收与回退，③ content-company 未来接席位执行体时只依赖身份包，不会被拖进研发语义。

**不做**：不改 `teamflow` 一行代码；不镜像官方 Agent Teams 事件（`dsh-company/index.js:27-28` 那种双写会制造第二真相源）；不自建调度器（要定时提醒就声明消费 `dsh-plugin-schedule`）。

---

## 4. 领域模型

### 4.1 `roleflow-person`（新 domain，这是整个插件的地基）

```
Person {
  humanId: 'h-<slug>'            // 稳定主键，人自己命名，不来自任何平台
  displayName, accent?, notes?
  channels: [{ platform, senderId, boundAt, verified }]   // 桥接 IM：feishu open_id / telegram id / dingtalk staffId …
  sessions: [{ sessionId, kind: 'lead'|'worker'|'personal', label?, addedAt }]
  employees: [{ employeeId }]                             // 若该人借 company 的常驻员工干活
  defaultRoles: [roleId]
  notify: { order: ['session','im','inbox'], quietHours? }
}
```
- 归并规则**显式、可审计**：绑定由人自己确认（"这个 telegram 账号是我"），插件不猜。理由：`senderId ?? null` 与 `event.user ?? bot_id` 两处塌陷面（§2.1）意味着自动合并必然出错。
- `bot:` 前缀单独一类 actor，永不进 Person（解决 slack bot_id 塌陷）。

### 4.2 actor：所有事件的双键署名

```
Actor = human:<humanId> | session:<sessionId> | seat:<slug> | employee:<id> | bot:<id> | agent:<name>
Event { at, spaceId, actor, onBehalfOf: humanId|null, action, target, why? }
```
`actor`＝行动载体（可能是会话/角色），`onBehalfOf`＝担责的人。**这是"一人多角色"能被审计的前提**：teammate 干了活，记录里既有会话也有人。

### 4.3 `roleflow-role`（角色＝权限与职责，不是会话）

```
Role {
  roleId, name, kind: 'dev'|'qa'|'accept'|'pm'|'producer'|custom
  grants: { mayTransition: [from→to], mayCommit: [decisionKind], mayClaim: [taskType] }
  quota: { maxConcurrent: n }        // 一人挂多角色时防止一人吞下全部
  soa: [roleId, roleId]              // 互斥角色对（默认 dev ↔ accept）
}
RoleHolding { humanId, roleId, since, expiresAt?, delegatedBy?: humanId }
```

**2026-12-11 口径下 Role 拆成两层（用户 m00505）**——上面这张表保留给"谁能改哪个状态"，另加岗位层：

```
Position {                      // 岗位＝流程里的槽位，固定，不随人消失
  positionId, name: '总编'|'设定圣经'|'主笔'|'连续性校对'|'审稿'|'AI读者'|'运营'|custom,
  requires: { capabilities: [..], occupations: [..], tags: [..] },  // 用来去专家库检索
  grants: <同上，权限挂在岗位上而不是专家身上>,
  seatPolicy: { singleton: true|false, maxConcurrent: n }
}
PositionFill {                  // 谁在这个岗位上——可以是专家库里的任意条目
  positionId, expertId,         // expertId ∈ roster（900 条 / 642 活）或 custom:<slug>
  scope: { workId, unit?: 卷|章区间 },   // ★ 同一岗位不同章节可由不同专家填（换人不换流程）
  filledBy: humanId,            // 谁任命的（默认老板/主编）
  since, until?, rationale, createdExpert?: bool   // true＝库里没有、本次新造并入库
}
```

要点：
- **权限挂岗位，能力挂专家**：状态机只认 `PositionFill` 的岗位身份，因此换人不影响可追溯性（谁在什么范围里干了什么、谁任命的）。
- **"一人多角色"在内容制作里的真实含义**（m00505）＝**一个专家填多个岗位**（同一个 `expertId` 同时是某卷的主笔与另一卷的审稿）＋**同一岗位不同章节换不同专家**。两者都只是一张 `PositionFill` 表的两条查询，不需要新机制。
- **缺人时造人**：`PositionFill.createdExpert=true` 时，必须把新专家的 prompt 落到**唯一权威入库路径**（§10-6 待裁）并立刻可 summon；否则"造了新专家"只是写了个文件。
- **一人多角色＝多条 RoleHolding**，同一个人可以在 A 任务当 dev、在 B 任务当 accept。切换成本为零（换帽子不换会话）。
- **职责分离（SOA）在状态机里硬校验**：`待验收→已验收` 只允许 `acceptBy`，且其 humanId 不得出现在该任务的 dev 侧 actor 里 → 拒绝并留一条 `soa-violation` 记录（M2 落地为 `roleflow` 自有 violations **表行**，不是事件流：可按人/按 rule 过滤、面板直读，见 `decisions/D23.md` 裁定 1）。teamflow 做不到（§2.3：一个 sessionId、一个自由字符串）。
- **委托**：角色可在时限内委托给另一人或某会话（`delegatedBy`），审计链完整保留。撤销委托人时**连带带走一跳**：同角色 + 同范围、`delegatedBy` 指向被撤者的活持有一并失效（回执 `cascaded[]` / `cascadeCount`，`decisions/D23.md` 裁定 2）——否则「委托人已撤、受托人还在行使」，审计链就断了。

### 4.4 `roleflow-space` + `roleflow-task`

- Space 是协作范围（≠ workspace 路径）。一个 space 有成员（Person）× 角色（RoleHolding）× 任务卡。
- 任务卡状态沿用"单卡轮转"形状（teamflow 已验证它好用），但**每次迁移都必须带 actor 且校验 grants**（⚠ M2 只把 `grants` 三段写进 `DEFAULT_ROLES`，**没有消费点**——M3 这一列不补校验，这三段就是死字段，见 `decisions/D23.md` 裁定 4）：

```
待办 → 开发中 → 待测试 → 测试中 → 待验收 → 已验收
                                    ↘ 打回（带 actor，回到开发中）
任意 → 需人工（进决策队列，按人投递）
```
- 与 teamflow 的关键差别：**打回可带反馈续问**（走 `keepSession:true` + `subagent_ref`，见 §7），而不是重开子代理（teamflow `host.mjs:4726` 注释自承只能重开）。

### 4.5 `roleflow-decision`（决策队列＝替代缺失的 approver）

```
Decision { id, kind: 'clarify'|'branch'|'scope'|'budget'|'sign-off', question, options?,
           requiredRespondents: [humanId], quorum: 'all'|'any'|n,
           votes: [{humanId, choice, at, note}], state: open|resolved|expired,
           binding: { taskId?, proposalId? } }
```
- 状态机遇到主观取舍 → 建 Decision，**不猜**；resolved 后由 `roleflow_resume` 把结论固化进任务记录。
- 这是 teamflow「PRD 后自动暂停等确认单」的产品形状，但把"确认单"从**会话内文本**升级为**按人采集、可统计、可过期**的领域对象。

---

## 5. 工具面（草案）

| 工具 | 作用 | 与 teamflow 对照 |
|---|---|---|
| `roleflow_whoami` | 当前会话属于哪个 Person、挂了哪些角色、在哪个 space | **无对照（新原语）** |
| `roleflow_person_add/list/bind` | 建档、把 `platform+senderId` 绑到人、加/撤 session | 无对照 |
| `roleflow_role_grant/revoke/delegate` | 一人多角色、委托 | 无对照 |
| `roleflow_space_create/join` | 协作范围与成员 | 对照 `teamflow_backlog` 的 productRoot |
| `roleflow_task_create/claim/complete/transfer` | 任务卡 + 权限校验（claim 校验 grants/quota；transfer 走决策队列而非通用 approval） | `teamflow_claim/update/assign` |
| `roleflow_decision_open/answer/close` | 按人采集拍板 | 对照 needs-clarification/needs-decision，但可寻址到人 |
| `roleflow_commit` | 两段式落库：带 `decisionId` + 由被要求的人的会话提交 → 才允许写敏感字段（状态迁移/金额/发布） | 无对照 |
| `roleflow_events` | 按人/角色/任务查事件流（复用 durable bus 的 seq + 游标） | 对照 `teamflow_backlog` 只读快照 |
| `roleflow_dispatch_bid` | 认单制（直接借 company 的 `parseBid/runBid` 语义） | 对照 `teamflow_dispatch`（默认认单、全员拒单强派） |

---

## 6. 审批：硬约束与解法（本方案最需要用户点头的一条）

**实测硬约束**：`ctx.get('approval').request(...)` 的字段只有 `{agent, toolName, callId, reason, signal}`，**没有 approver/target**（`dsh-team-rooms/lib/tools.ts:33-35`）。⇒ 无法把"请你批准"投给指定的某个人。

- **方案 A（默认，不 patch 核心）**：自建 `roleflow-decision` 队列 + **两段式提交**。工具先产 `proposal`（pending，写事件），真正的写操作只有 `roleflow_commit` 携带 `decisionId` 且调用会话属于被要求的 Person 时才落库。审计链在事件流里完整。
- **方案 B（M5 可选）**：向核心提 patch，给 approval 加 `approver`/`target`。走 §2.4 纪律：Host+Client 双 patch + `requires: {plugin:'dsh-core', version:'>=…'}`，并把包版本锁到实测版本（`/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/package.json`）。

我倾向 **A**：不依赖核心改动就能上线，且 A 的 proposal/commit 语义本来就要用于"按人批准"的可审计性；B 只是让体验更顺（原生弹卡到人），等 A 跑通再评估。

---

## 7. 执行体（与 content-company 的 A/B/C 是同一问题，统一回答）

三个真实入口（全部实测存在）：

| 入口 | 证据 | 特性 | 用在哪 |
|---|---|---|---|
| `ctx.agents.create()` + `setup` 人设 + `tools.restrict` | `dsh-company/index.js:14-16` | 常驻、独立 session、可被重启对账（`:556-561` 把 bidding/working 标 `interrupted`）、会话列表可见 | **角色会话**：长期身份、可 @、跨重启 |
| `subagents.startActivation(…, {keepSession:true, delivery:'caller'})` | `dsh-plugin-workflow-canvas/lib/host.mjs:479-513`、`:970-978`；teamflow 反例 `lib/host.mjs:4725-4726` | 不占主线程上下文、**可续问**（前提：自己把 `subagent_ref` 落盘） | **一次性但可能打回重做的活**：生成、拆解、审查 |
| 官方 Agent Teams（`team_task_*`/`list_agents`/`send_message`） | 本会话可用 | 共享目录与写作用域提示 | 需要同一工作区并行写、可中断可续的活 |

**推荐组合**：角色＝常驻 `ctx.agents.create()` 会话（人设=角色 + 工具白名单）；角色接到任务后，把可拆的一次性子活交给 `keepSession` 子代理，打回时带反馈续问。
理由：A 给"人/同事"的可见性与持久性（用户要的是"同事"），B 给续问与不污染上下文，C 给并行写盘协调。三者不是互斥选项，是分层的。
若将来要"多设备同时开工"，A 的会话需要迁到远程——那是另一个插件的边界，本文只预留 `sessions[].kind`。

---

## 8. UI

- 一个挂载点：`conversation.view` 右侧看板（照 teamflow 的挂载方式），三个视图：**人**（谁在做什么、配额、待答决策）、**卡**（任务轮转）、**流**（事件按 actor/人过滤）。
- 状态灯复用 `sessionProjections` + `setSessionProjectionListener`（`dsh-team-rooms/lib/hub.ts:51-53/:449/:508-512`）。
- 离线/等待的呈现照 team-rooms：`room_waiting` + `waitingOffline`（`hub.ts:627-648/:685/:86`）。
- M0 只做**只读**列表：一个 Person 一行，显示其角色、当前会话、绑定的渠道账号、待答决策数。可写之后再谈交互设计。
  - 已落地（`roleflow-identity/client.js`）：**当前会话**＝渠道绑定上的 `sessionKey` 去重去空，空则明写「无会话绑定（IM 桥未接通，`decisions/D15.md`）」——不猜；**待答决策数**在 M1 只能是占位「待 M4（决策队列未建）」，因为 Decision 属 M4（§9）且本包不跨包读 content-company（`decisions/D19.md`）。显示 0 会被读成"没有待答决策"，那是假话。

---

## 9. 分期与验收（每阶段独立可回退）

| 阶段 | 内容 | 验收（能演示什么） |
|---|---|---|
| **M0 身份层** | `roleflow-identity` 包：Person CRUD + 渠道绑定 + `roleflow_whoami` + 只读面板 | 在 IM 里发消息 → 面板上正确显示"这条消息属于 h-xiao，他有 dev/accept 两个角色"；同一人两个渠道归到一行 |
| **M1 事件署名** | actor 双键事件流（复用 durable bus 形状）+ 按人查事件 + 身份面板**只读查询台**（`decisions/D18.md`：写操作不进面板） | 任一动作后能查"谁干的、为谁干"，跨重启可查 |
| **M2 角色与 SOA** | Role / RoleHolding / 委托 / 配额 + **职责分离校验** | 同人既开发又验收 → 被拒并留 `soa-violation`；同人跨任务多角色 → 允许 |
| **M3 任务卡与状态机** | space/task/claim/complete/transfer（grants 校验）+ **岗位层 `Position`/`PositionFill` 落地**（§4.3 `:178-189` 的结构与「权限挂岗位、能力挂专家」口径在此验收）+ 审计日志 | 无权限的人 claim/迁移被拒；transfer 产生决策而非通用 approval |
| **M4 决策队列 + 按人通知** | Decision + 三级投递（会话 → IM → 收件箱）+ 两段式 `roleflow_commit` | 打回带反馈**续问**同一子代理（`subagent_ref`）；批准只在被要求的人的会话里可提交 |
| **M5 看板增强 / 可选 core patch** | 按人过滤、按角色泳道；评估 approval 加 approver | 三人以上同 space 协作，通知不串人 |

M0→M1 是硬门槛：身份层错了，上面全部塌，所以先让它单独可视、单独验收。

---

## 10. 未决（需用户裁定）

1. **首要形态**：~~单人多角色／真多人／两者都要~~ **已裁 2026-12-13＝单人多角色优先**（一人戴多帽）。推论：M1 先开工且不依赖 IM 桥；M2 的 SOA 重心是"拆同人自批链"而非按人投递；M4 先做会话内 + 收件箱，IM 那级等桥接通。真多人形态留到 IM 桥接通后复议（M0 的 IM 判据同时挂起，见 `decisions/D15.md`）。
2. **是否允许 patch dsh-core**（方案 B）：**已裁 2026-12-13＝不 patch**，走 M4 两段式（`roleflow_commit` + 本地 pending 文件）；代价＝不点回来就不生效（§11 已记）。宿主升级不会碎。
3. **与 teamflow 的关系**：~~并存／逐步替换／只当底座~~ **已裁 2026-12-13＝并存，各管各的域**（teamflow 管研发域、roleflow 管内容制作域；不改 teamflow 一行、不镜像官方事件、不长 dev 域状态机；存储与署名口径各归各）⇒ 详见 `decisions/D20.md`。
4. **`subagent-session-91b7755c-…json` 本机确认拿不到**：2026-12-13 复查过 `~/.dsh`（`sessions/`、`logs/`、`storages/`、`plugin-data/`）、`~/Library/Application Support/@deepseek-ai`、家目录 depth≤5 的 uuid 与 `subagent-session-*` 匹配，全空（搜索记录在 `decisions/D20.md` 末段）⇒ 那份"无确认节点、无署名"的样本**记为证据缺口，不再重搜**；涉及该取舍时只用已有样本 m00505 那轮作依据。
5. 与 `dsh-company` 的关系：~~席位（seat）要不要成为 `Actor` 的一种（`seat:<slug>`）~~ **已裁 2026-12-13＝要，但只作修饰键**：事件署名硬门＝`human:<id>` + `session:<id>` 双键齐（缺键拒写），席位记在 `via.seat` 不进签名键、不作责任主体 ⇒ `stage_log` 新增 `on_behalf_of` + `session_key` 两列，`actor` 原义不动。详见 `decisions/D17.md`。

6. 面板首要形态 **已裁 2026-12-13＝只读查询台**（whoami/列人/渠道绑定/待答决策数只读展示；改人、解绑、删除不进面板，写操作要进面板需另立决策）⇒ 见 decisions/D18.md，§9 的 M1 行已同步。注意这条与上面的 1 不是同一条：1 裁的是"单人多角色 vs 真多人"。
7. 包结构 **已裁 2026-12-13＝保持两包，面板路由各挂各的**（roleflow-identity / content-company 不合并，不把六个工具搬进 company 包）⇒ 见 decisions/D19.md。跨包只读引用、不共表。
8. §10 五条原有未决**只剩"缺样本"这一条客观缺口**（上面 4，已记为证据缺口）；1/2/3/5 与新增的 6/7 全部已裁。卡片对应：2→D16、5→D17、6→D18、7→D19、3→D20；**1 的裁定只落在本文件正文与 `decisions/D15.md`（M0 的 IM 判据挂起），没有独立卡**——补记时别误以为漏了编号。

---

## 11. 风险

| 风险 | 缓解 |
|---|---|
| 身份归并猜错（`senderId ?? null`、`bot_id` 塌陷） | 绑定必须人工确认；bot/agent 永远独立前缀；未验证绑定不投递敏感决策 |
| 三套团队视图并存（teamflow / company / roleflow）造成第二真相源 | 不镜像官方事件；跨插件只读引用，不双写；`~/.dsh/teamflow/teams.json` 与 `~/.dsh/team-rooms/*.json` 保持只读 |
| 并发写覆盖（teamflow 的 `fs` 裸写无锁是反面教材） | 一律走 `ctx.storage` domain；事件 append-only + `dedupKey`（借 `store.ts:222-227` 形状） |
| schema 演进毁数据 | 借 company 的教训：`version` 一改旧记录整批作废（`index.js:494` 注释）⇒ 加字段不 bump version，需要迁移就写显式迁移脚本 |
| 通知串人 | 三级投递按 `notify.order`；决策 quorum 记 `requiredRespondents`，非名单内回答只记不生效 |

---

## 12. 下一步（我可以直接开工的最小一步）

M0 的包骨架：在工作区建 `roleflow-identity/`（`package.json` + `cordis.patch.yml` + `lib/host.mjs` + `lib/descriptors.mjs` + 只读面板 `client.js`），Person 存 `ctx.storage('roleflow-person')`，三个工具（`person_add` / `person_bind` / `whoami`）。装完用 `cordis_inspect_query` 认新 capability 行。

要我开工需要一句许可（安装 bundle 需要你在审批里点确认）。

---

## 附：证据可信度

- 我亲自跑命令核实：§2.1 的 `schema.ts` / `binding-events.mjs` 行与行号、§2.2 的 `hub.ts:508-512` 投影、`store.ts:276` 落盘路径、`tools.ts:33-35` approval 字段、workflow-canvas 的 `:480/:481/:496` 子代理参数与 `subagent_ref` 持久化（见 §2.2）。
- 两成员复核但**我未逐行复跑**：§2.3 全部标 ⚠（teamflow 状态机与工具校验行号、`host.mjs:6962/:6979/:7091`）。开工前若要用某一条定死设计，我会自己 `read` 复跑。
- 明确 NOT FOUND（当作"没有"来设计，而不是"没找到"）：跨渠道身份归并、approver 字段、跨 workspace 共享、per-person 通知与批准队列、职责分离校验、`team_rooms` 落盘目录、seats 台账写入方、三个 orchestrator 内部实现。
