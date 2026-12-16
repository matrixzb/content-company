# 小说创作可视化工作台 · TECHNICAL.md

> **基线依赖**：`docs/teamflow/20261215-r1-m4-decision-queue`（M4 决策队列语义不回退，AC-9 绑定三套 `node --test` 全绿）。
> **分支**：`feat/novel-writing-workbench` · **产物夹**：`docs/teamflow/20261216-r2-novel-writing-workbench/`
> **分工**：PRD.md 定「做什么」（23 条 AC），DESIGN.md 定「长什么样、怎么组织」（M0–M11 / token / 线框），本文定「怎么建」（数据模型 / API / 组件 / 状态 / 测试 / 任务拆分）。三者冲突时 PRD > DESIGN > 本文，且冲突必须记回本文 §5。
> **本文所有「实测」结论均于 2026-12-16 对仓库与已装 profile 取证，不凭记忆。**

---

## 0. 架构总览与硬决策

```
┌─ host 半身（Node ESM）───────────────────────────────────────────┐
│ index.js        工具面 6 个不变 + 既有路由 13 个不变 + 新增 21 个  │
│ lib/store.js    JSON per-record 存储：既有 5 表 + 新增 7 表        │
│ lib/pipeline.js 五段流水线词表与状态推导（新，纯函数）             │
│ lib/experts.js  专家名册解析（新，借鉴 dev-workbench 形状）        │
│ lib/workbench.js work_settings 缺省 schema + 开关证据探针（新）    │
│ lib/tools.js    席位 schema（增可选 novel 岗位字段）· 闸可配置覆盖  │
└──────────────────────────────────────────────────────────────┘
┌─ 仓内插件（语义不回退）──────────────────────────────────────────┐
│ roleflow/         工具面 21 个不变；ROUTES 新增 5 个决策路由       │
│ roleflow-identity/ whoami 身份闸（只读复用，不改）                │
└──────────────────────────────────────────────────────────────┘
┌─ client 半身（浏览器，client/panel.js 单文件）───────────────────┐
│ 两段式 slot 挂载：sidebar.footer.action(10) + shell.overlay(26)  │
│ M0–M11 组件全部内联；写作力学直连 bridge /novel-studio/api/       │
└──────────────────────────────────────────────────────────────┘
外部：dsh-novel-workbench@3.4.2（RPC，loopback-only）
     novel-fade / novel-conductor（仅工具有 HTTP 入口——GUI 走「意图声明+落盘证据」）
```

**硬决策（D1–D6，全文以此为准）**

| # | 决策 | 依据 |
|---|------|------|
| D1 | **client 单文件内联**：全部新 UI 写进 `client/panel.js`；`client/views/*.js` 仅作源档与契约测试锚点，不做运行时依赖 | 实测：相对路径动态装载在宿主从未成功（panel.js:236 注释实锤，五页签曾全 missing-view） |
| D2 | **host 新能力一律走 POST `/api/content-company/*`**（buffered，复用 index.js:731 `route()` helper） | 与既有 13 条路由同构；不引入新协议、不新增服务端口 |
| D3 | **roleflow 只加 HTTP 路由、不加工具**（工具面保持 21 个） | M4 语义不回退（AC-9）；GUI 与工具共用同一条校验链，绝不二次实现 |
| D4 | **存储加法**：`TABLES` +7 表，version 保持 1，不迁移不 bump | 与 r1「老记录走 askedOf 回退（不迁移不 bump）」同策略；新表起始为空 |
| D5 | **写作力学走 bridge**（client 直连 RPC），不移植不复制存储 | PRD Q2=bridge 起步；三插件并存（Q3）；作品数据仍存 novel-workbench 目录（Q4） |
| D6 | **拍板台写操作经 roleflow 新路由 + whoami 身份闸**，解析不到/不一致一律诚实报错 | M4 身份闸语义；绝不代批（PRD anti-goal「拍板失义」） |

---

## 1. 数据模型与存储

### 1.1 既有资产（复用，不动 schema）

| 表 / 插件 | 用途 | r2 用法 |
|---|---|---|
| `works` | 作品行（id/name） | M1 列表来源；增可选 `projectDir` 字段（缺省 `worksRoot/<id>`，可被 `works/create` 覆盖） |
| `seats` | 38 席位 | M7 读取；按需增可选 `novel` 字段（§1.4） |
| `handoffs` | 席位派工记录（`company_assign` 工具面） | 保持原样；看板不替代它，边界见 §1.2 `tasks` |
| `stage_log` | 台账（work/unit 两维记账） | AC-2/5/6 的全部新台账行走这里 |
| `knowledge_index` | 方法论索引 | 不动 |
| roleflow：`decisions`/`tasks`/`inbox`/`positions`/`fills` | M4 决策队列 | M9 读取 + 5 条新路由；schema 不动 |

### 1.2 新增 7 表（lib/store.js `TABLES`，per-record，加法无迁移）

```js
// tasks —— 任务看板任务卡（AC-6）
{id:'t-<seq>', work, unit, title,
 stage:'topic|outline|chapter|revise|publish',        // 五段 id（§lib/pipeline.js）
 seat,                                                  // 目标席位 slug，可空
 status:'todo|claimed|done',
 assignedTo, claimedBy, claimedAt, doneAt, createdAt}
// 与 handoffs 的边界（防双系统各自记）：tasks=看板任务卡实体（工作台 UI 读写）；
// handoffs=席位派工记录（company_* 工具面）。两者互不替代；统一台账查询一律走
// stage_log——认领/派单/完成各落一行（event:claim/assign/done，work+unit 两维）。

// pipeline —— 五段状态（AC-1）
{id:'<work>:<stage>', work, stage,
 status:'not_started|active|waiting_decision|finalized',
 locked:boolean,            // 题材未确定前 outline..publish 恒 locked:true
 updatedAt}

// topics —— 题材候选与确定（AC-2/3）
{id, work, title, intro, supports:[seat],
 source:'discussion|manual',           // 讨论产出 / 手动录入（Q7=D4 两条都留）
 status:'candidate|confirmed|rejected',
 confirmedAt, confirmedBy, ledgerRowId}

// discussions —— 讨论线程（AC-3/8）
{id, work, topic, seats:[], conclusion,
 conclusionTo:'decision|task|', status:'open|closed', createdAt}
// discussion_msgs —— 讨论消息（append-only，AC-8 续聊）
{id, discussionId, seat, text, at}

// recruits —— 专家招募记录（AC-4）
{id, work, expertId, expertName, title, seatId, fillId,
 status:'seated|left', recruitedAt}
// fillId 来自 roleflow position fills（client 经既有 /api/roleflow/overview 取，
// 不跨包 import roleflow host——沿用 r1 D19 口径）。

// work_settings —— 每作品一份（AC-5/10/11）
{id:work,
 flow:{stages:[{id,label,gate:boolean}]},  // 阶段清单+各阶段人工闸（gate=true⇒该阶段派工需拍板）
 topicConfirmed:boolean,                    // 题材已确定（解锁链唯一开关）
 projectDir,                                // 该作品在 novel-workbench 侧的项目目录
 switches:{fade:{on:boolean}, conductor:{on:boolean}}}  // 顶栏两开关（意图层）
```

### 1.3 store.js 改动点

- `TABLES` 数组 +7，并导出常量 `TABLE_TASKS / TABLE_PIPELINE / TABLE_TOPICS / TABLE_DISCUSSIONS / TABLE_DISCUSSION_MSGS / TABLE_RECRUITS / TABLE_WORK_SETTINGS`；`loadAll`/`rowsOf` 自然覆盖。
- `openStore(ctx)` 逻辑不变：backend.kv.open 在 open 时传 tables 清单，新表起始为空；老存储（只有 5 表）可正常打开，**不迁移不 bump**。
- 降级路径不变：open 失败 → `store:null` → 全部新路由返回 `{ok:false,error:{message}}` → UI 错误态+重试（既有行为，不新造）。

### 1.4 seats 小说岗位字段（AC-7）

seats/*.json 增**可选**字段：

```json
"novel": { "role": "planner|editor|proofreader|writer|librarian",
           "duties": "一句话职责", "outputs": "产出定义" }
```

实测 `validateSeat`（lib/tools.js:558）对未知字段**宽松**（只查 tools_allow 白名单 / write_authority:none 的 output_contract.paths / 契约路径 `<>` / notes 含 GATED_MARKERS 未声明），加字段不破坏既有校验与 278 条基线测试。不批量改 38 个文件：只对小说相关席位（bible-keeper、continuity-editor 等）按需补；M7 对无 `novel` 字段的席位显示「未设小说岗位」。

---

## 2. API 设计

统一约定：全部 POST · buffered（复用 index.js `route()` helper）· 成功 `{ok:true, value}` · 失败 `{ok:false, error:{message}}`。路由缺失时 client fail-open 显示「路由未上线」note 并经 `/diag` 回报 `missing-route:*`（DESIGN §2.4，沿用 r1）。

### 2.1 host 新增路由（21 条，/api/content-company/ 前缀）

| path | body | value 形状 | 模块/AC |
|---|---|---|---|
| `works` | `{}` | `{works:[{id,name,projectDir,stage,pendingCount,updatedAt}], settings}` | M1 |
| `works/create` | `{name, projectDir?}` | `{work, settings}`（写 works 行 + work_settings 缺省行） | M1 |
| `pipeline` | `{work}` | `{focus:{missing:[],pendingCount}, stages:[{id,label,status,locked,tasks:[],outputs:[]}]}` | M2/AC-1 |
| `topics` | `{work}` | `{topics:[…]}` | M3/AC-2 |
| `topics/add` | `{work,title,intro,supports[],source}` | `{topic}` | M3/AC-2 |
| `topics/confirm` | `{work,id}` | `{topic, ledgerRowId}`（见下方「确定语义」） | M3/AC-2 |
| `discussions` | `{work}` | `{discussions:[…含 msgCount]}` | M8/AC-3,8 |
| `discussions/create` | `{work,topic,seats[]}` | `{discussion}` | M8 |
| `discussions/reply` | `{id,seat,text}` | `{msg}`（续聊） | M8/AC-8 |
| `discussions/conclude` | `{id,conclusion,to:'decision'|'task'}` | `{discussion}`（conclusionTo 落盘） | M8/AC-3 |
| `recruits` | `{work}` | `{experts:{available,entries[],occupations[]}, team:[recruit行]}` | M4/AC-4 |
| `recruits/add` | `{work,expertId,seatId?,fillId?}` | `{recruit}` | M4/AC-4 |
| `board` | `{work}` | `{columns:{todo:[],claimed:[],done:[]}}` | M6/AC-6 |
| `board/claim` | `{id,human}` | `{task}` + stage_log `event:claim` 行 | M6/AC-6 |
| `board/assign` | `{id,human}` | `{task}` + stage_log `event:assign` 行 | M6/AC-6 |
| `board/done` | `{id,human}` | `{task}` + stage_log `event:done` 行 | M6/AC-6 |
| `seats-detail` | `{work, seat?}` | `{seats:[{slug,kind,novel?,queue:[],outputs:[]}]}`（queue=tasks 按席位 + handoffs 摘要） | M7/AC-7 |
| `flow` | `{work}` | `{settings}` | M5/AC-5 |
| `flow/save` | `{work, flow, gates}` | `{settings}`（每作品一份持久化） | M5/AC-5 |
| `switches` | `{work}` | `{switches:{fade:{on,evidence:{lastEventCardAt}}, conductor:{on,evidence:{runCount}}}}` | M11/AC-10,11 |
| `switches/save` | `{work, which:'fade'|'conductor', on}` | `{switches}`（只写意图层） | M11 |

**「确定题材」的决策记录语义（AC-2，防口径分裂）**：M4 决策队列专用于任务流的 pending 提案（claim/advance/transfer 产生）。题材确定是**已完成行为**，不造 pending 提案——`topics/confirm` = topics 行置 `confirmed`（含 confirmedAt/confirmedBy）+ **stage_log 落一行决策记录**（event:topic_confirmed，署名双键 resolveAttribution）+ work_settings.topicConfirmed=true 解锁后续段。`discussions/conclude to:'decision'` 同语义（conclusion + stage_log 决策行）。朱印「已确定」只在此刻出现（组件级校验）。

**闸驱动派工（AC-5）**：既有 `company_next` / `company_assign` 的闸检查改为读 `work_settings.gates`——`lib/tools.js` 的 `gatesForStage(stage, gateOverrides?)` 增**向后兼容**覆盖参数：不传 = r1 默认 GATES（278 条基线测试零回退）；传了且 gate=false ⇒ 该阶段派工不再要求拍板。

### 2.2 roleflow 新增路由（5 条，/api/roleflow/ 前缀）

复用 `lib/host.mjs` 同一实现与校验链（D3），只做 GUI transport；工具面保持 21 个不变。

| path | body | 语义 |
|---|---|---|
| `commit` | `{decisionId, sessionKey? \| type+externalId?}` | 复用 commitDecision 链：whoami 解析身份 → 比对 decision.askedFill.humanId；不一致→`not_asked`+审计行；解析不到→`identity_unavailable`（诚实报错，**绝不代批**） |
| `reject` | `{decisionId, feedback, identity…}` | rejectDecision（reworks 追加+round+1）→ rejectFollowup 向 subagent_ref **原会话**续问；续问失败降级收件箱，返回 `followup:{ok:true,session}` 或 `{ok:false,degraded:'inbox',reason}` |
| `revise` | `{decisionId, to?, reason?, identity…}` | 原地更新同一 pending 记录（AC-10 再提交不新建） |
| `close` | `{decisionId, reason?, identity…}` | 关闭提案（终态+出流不阻塞） |
| `inbox` | `{human?, askedFill?, undeliveredOnly?}` | 只读收件箱（面板「未投递」角标） |

**client 身份参数（让 AC-9 端到端可行的唯一诚实路径）**：优先带 `sessionKey`（DSH 会话标识）；web GUI 拿不到时退 `type:'web'` + `externalId`=localStorage 持久 uuid。用户首次使用拍板台前须在身份面板 `roleflow_person_bind(type:'web', externalId)` 绑定一次；未绑定 → `identity_unavailable` + UI 引导绑定。这是 M4 身份闸的设计内行为，不是缺陷。

### 2.3 novel-workbench RPC 映射（M10，client 直连 `POST /novel-studio/api/`，body `{a:<action>,…}`）

| 工作台功能 | RPC action |
|---|---|
| 章节看板 | `state`（读带 `force:true` 破 30s 缓存）/ `chapter.get` / `chapter.save` / `chapter.delete` / `newchapter.status` / `newchapter.brief` / `newchapter.draft` |
| 写作包 | `pack.preview` / `summary.get` / `summary.save` / `newchapter.setupDraft` / `newchapter.directions` / `newchapter.nextMoves` |
| 抽卡合稿 | `draft.read` / `draft.mark` / `draft.pick` / `draft.pickAll` / `draft.merge` / `draft.delete` |
| 成品书库 | `files.list` / `files.scan` / `files.dirs` / `file.read` / `file.save` / `file.classify` / `book.switch` / `work.create` / `work.init` |
| 情节体检 | `consistency.check` / `plot.analysis` / `people.index` / `people.suggestAliases` |
| 设定 | `setup.get` / `setup.save`（`config.save` 不用——不动全局配置） |

错误态：503「小说工坊已停用」→ M10 错误卡「工坊停用」；fetch 失败/未安装 → 「工坊不可用」错误卡——**其余 10 个模块不受影响**（probe 结果缓存 30s）。`book.switch` 的 projectDir 必须探测 `kind==='project'`（目录含 `正文/` 或 `剧情/` 或 `大纲.md`），否则报错并引导 `work.init`。

### 2.4 署名与台账

所有新台账行（topics/confirm、board/claim|assign|done、discussions/conclude）经 `resolveAttribution`（on_behalf_of / session_key 双键）写 stage_log；来源缺失如实记录，不编造。

---

## 3. 前端组件与页面拆分

### 3.1 panel.js 文件结构（单文件，自上而下）

1. `BUILD_TAG = 'cc-workbench-20261216'`（AC-19 特征串，index.js 同值）。
2. **window 守卫**：`if (typeof window !== 'undefined' && window.__ModuleLoader__) window.__ModuleLoader__.load({id:'content-company', factory})` —— node 侧动态 import 不抛（AC-20，client 产物同样过检）。
3. factory 内：DICT zh/en 扩展（新键，注册 NS 不变）+ `call()/callGet()`（既有）+ **新增 `studioCall(action, body)`**（POST `/novel-studio/api/`）+ `report()` 自诊断通道保留。
4. `apply(ctx)`：`ctx.locale.register(NS,{zh,en})` + 两段式 slot（§3.3）。
5. 组件：Entry / Shell / M1–M11 views——全部 `React.createElement` + 函数组件 useState（沿用 panel.js:317 既有模式）。
6. INLINE_VIEWS 注册表 + `window.__DSH_CC_VIEWS__`（契约测试锚点）。
7. token CSS 注入：DESIGN §0.2/§5 逐字抄（暖纸 `#f7f2e9` / 墨字 `#2a2620` / 主按钮 `#0a6cc2` / 朱印 `#b03a2e` 仅「已确定/已定稿」）。

### 3.2 M0–M11 组件表（↔ DESIGN §2.3 ↔ AC）

| 模块 | 组件 | 数据来源 | AC |
|---|---|---|---|
| M0 入口+浮层壳 | `Entry`、`Shell`（顶栏/左导航/内容区，everOpen 常驻） | — | 13~23 |
| M1 作品列表 | `WorksView`（选书/开新书） | `works`、`works/create` | US-1 |
| M2 流水线总览 | `OverviewView`（焦点条+五段轨+阶段详情，并 focus/tree 旧视图） | `pipeline` | 1 |
| M3 题材讨论与确定 | `TopicsView`（候选卡≥3 + 确定确认框 + 朱印仪式） | `topics*` | 2（兼 3 入口） |
| M4 专家招募 | `RecruitView`（库检索 + 招募绑定席位/fill + 团队名单） | `recruits*`、`/api/roleflow/overview`（fills） | 4 |
| M5 流水线设定 | `FlowView`（阶段清单 + 各阶段闸开关） | `flow*` | 5 |
| M6 任务看板 | `BoardView`（三列 + 认领 + 按人指派） | `board*` | 6 |
| M7 岗位工作台 | `SeatsWorkbenchView`（席位说明/队列/产出，seats.js 升级） | `seats-detail` | 7 |
| M8 讨论 | `DiscussView`（列表/续聊/结论转决策或任务，可互跳） | `discussions*` | 3、8 |
| M9 拍板台 | `DecisionView`（pending 聚合 + 批准/打回/再提交/关闭 + 降级提示） | `/api/roleflow/overview` + §2.2 五路由 | 9 |
| M10 章节写作环 | `StudioView`（写作包/看板/抽卡合稿/书库/体检 五子页签） | `/novel-studio/api/*` | 12 |
| M11 顶栏全局开关 | `SwitchBar`（fade/conductor + 证据行「最近事件卡时间/落盘数」，无证据显「尚未触发」） | `switches*` | 10、11 |

### 3.3 挂载契约与旧视图处置

- **两段式 slot（逐字同名，AC-15 硬判据）**：
  - `ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({ name:'sidebar.footer.action', id:'content-company', order:10, label:()=>'小说工作台' }, () => h(Entry)))`
  - `ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name:'shell.overlay', id:'content-company-panel', order:26 }, () => h(Shell)))`
  - novel-workbench 占 9/25，我们 +1 紧随；**GUI 可见是唯一端到端判据**（AC-15/AC-21），diag 通道回报 `mount:ok` / `missing-route:*`。
- **旧挂载退役**：移除 `sidebar.panellist`（panel.js:919）与 `main`（:924）；验证侧栏不出现重复入口。
- **旧五视图处置**（DESIGN D6）：focus/tree → 并入 M2；gates → 升级为 M9（M4 队列 UI，**不保留两套拍板 UI**）；seats → 升级为 M7；costs → 原样保留（入口移入浮层导航）。`client/views/*.js` 留作源档。

---

## 4. 状态管理

### 4.1 client

- Shell 单实例持有：`currentWork`、`currentView`（M0–M11 导航）、`caches{}`（works/pipeline/topics/…按视图）、`studioAvailable`（probe 缓存 30s）、`everOpen`。
- 各视图组件 `React.useState` + `useEffect(fetch)`（沿用既有模式）；写操作成功 → 失效对应 cache + 拉取刷新（不整页重载）。
- **everOpen**：首次打开渲染；此后浮层关闭只 `display:none` 不卸载（DOM/状态保留）；**轮询随关闭暂停、打开恢复**（避免空转）。
- **轮询**：M9 拍板台与 M6 看板 30s `setInterval` 拉取；服务端为准，发现数据变化 → note + 自动刷新（不静默覆盖用户正在看的内容）。
- 桥探测：浮层打开时拉一次 `state`；503/异常 → `studioAvailable=false`，仅 M10 显错误卡。

### 4.2 host

- store 是唯一写入口（`put`/`remove`，per-record）；台账行一律 `resolveAttribution` 双键。
- 闸覆盖：`company_next`/`company_assign` 闸检查经 `gatesForStage(stage, overrides)` 读 work_settings.gates；配置缺失 = r1 默认行为（零回退）。

### 4.3 bridge

- novel-workbench `state` 有 30s 服务端缓存 ⇒ 任何写操作（save/pick/merge/switch/create）后的读一律带 `force:true`。
- 双入口数据漂移防线（PRD §8 风险）：工作台**只索引呈现、不复制存储**（Q4）；AC-12 判据=工作台生成的候选稿在 novel-workbench 侧同目录可见（双向可见），QA 按此实测。

---

## 5. 关键实现要点与边界情况（16 条）

1. **node import 守卫（AC-20）**：panel.js 顶层 `window.__ModuleLoader__` 调用必须包 `typeof window` 守卫，否则动态 import 检查在 node 下抛错；index.js 纯 ESM 已可导入。
2. **slot 逐字同名（AC-15）**：inject 参数与 register.name 逐字相同（`'sidebar.footer.action'` / `'shell.overlay'`）；契约测试做源码级断言；GUI 可见为端到端判据，静默失败经 diag 暴露。
3. **题材锁链（AC-2）**：`topicConfirmed=false` 时 outline..publish 四段 `locked:true` 只读（点击给提示）；`topics/confirm` 是唯一解锁点；确认走确认框；朱印仅「已确定/已定稿」出现。
4. **决策记录口径**：题材/结论的「决策记录」= stage_log 行 + 类型行，**不造 M4 pending 提案**（队列专属任务流提案）——理由见 §2.1，防 QA 口径分裂。
5. **新表兼容**：TABLES+7 加法、version 不 bump；老存储正常打开；openStore 失败 → store:null → 路由统一 `{ok:false}` → UI 错误+重试（不新造降级路径）。
6. **拍板身份闸（AC-9/M4）**：commit/reject/revise/close 必须带身份参数 → whoami → 比对 askedFill.humanId；不一致→`not_asked`+审计；解析不到→`identity_unavailable` + UI 引导绑定（§2.2）；**绝不代批**。
7. **打回续问降级（AC-9/M4 AC-10/11）**：rejectFollowup 失败 → 收件箱必落 + UI note「续问已降级收件箱（原因）」；打回本身不被阻塞。
8. **专家库缺失（AC-4）**：`findLibraryDir` 无命中 → recruits 路由返回 `{available:false, hint}`；M4 空态提示，不抛错（借鉴 dev-workbench 优雅降级）。
9. **bridge 错误隔离（AC-12）**：503/未安装/非 loopback（GUI 本机不会触发，仍守 403 语义）→ 仅 M10 错误卡；probe 缓存 30s；写后 `force:true`。
10. **book.switch 校验**：projectDir 探测非 `kind==='project'` → 报错引导 `work.init`；作品 projectDir 缺省 `worksRoot/<id>`。
11. **闸配置驱动派工（AC-5）**：`gatesForStage` 覆盖参数缺省 = 原行为；关闸后该阶段派工不再要求拍板——用 handler-level 测试证明「关闸→company_next 不产 pending」。
12. **开关反死（AC-10/11）**：switches.save 只写意图（work_settings.switches）；证据行=落盘事实（fade：扫 `worksRoot/.dsh-novel-fade/*/<book>/` 事件卡 mtime；conductor：扫 `.dsh-novel-conductor/runs/*/` 计数）；无证据显「尚未触发」。**诚实边界**：novel-fade/conductor 无 HTTP 入口、按会话生效，GUI 不能远程开启——生效路径 = 开关 on → 派工 brief 注入「/memo on（fade）/ 总控指令」要求 → 写作会话生效 → 落盘 → 证据更新。
13. **AC-19 无构建步骤**：本项目无 bundler，「构建产物」即源文件；`BUILD_TAG` 常量同时进 index.js 与 client/panel.js，契约校验 grep 特征串 + mtime 核对。
14. **AC-16 files 白名单**：新 lib/*.js 被既有 `"lib/"` 覆盖；client 单文件内联无新 client 产物 ⇒ files 无需变更，QA 静态核对清单 vs 磁盘。
15. **AC-17/18 依赖纪律**：禁 `workspace:` 协议；若引入 `@deepseek-ai/*` 宿主包必须走 `peerDependencies`（+Meta optional）。当前 package.json 无 dependencies 字段——保持，不无故新增。
16. **AC-13 契约名**：cordis.patch.yml `insert id: content-company / name: 'content-company'` 逐字不动（实测现状已满足）；GUI 显示名「小说工作台」只是 client label，不碰契约名。

---

## 6. 测试策略

### 6.1 三层结构

- **第一层 · 回归底线（AC-9 判据）**：`node --test roleflow/tests/` + `node --test roleflow-identity/tests/` + `node --test tests/` 三套全绿（r1 基线 72/15/278 + 本任务新增）。roleflow 侧一律 node --test，**勿跑 vitest**（PRD §11）。
- **第二层 · 新增单测/handler-level 测试**（§6.2）。
- **第三层 · 契约面静态校验 + 端到端**（§6.3、§8）。

### 6.2 新增测试清单（全部 node --test）

| 文件 | 关键场景 |
|---|---|
| `tests/pipeline-mapping.test.js` | 五段 label 集合={题材,大纲,章节,修订,发布}（小说语义 grep 判据）；productionStagesOf 映射完整；isLocked 锁链；stageStatusOf 四态推导 |
| `tests/store-tables.test.js` | TABLES 含 7 新表；新表 put/rowsOf 往返；老 5 表行为不变；openStore 失败降级 |
| `tests/experts-roster.test.js` | roster.json 缺失/损坏 → 优雅降级不抛；searchExperts enriched 优先 + limit 钳制 |
| `tests/routes-novel.test.js` | handler-level mock（参照既有 smoke-t7 模式）：21 条新路由的 body 校验/错误形状；topics/confirm 锁链+台账行；board claim/assign/done 台账行（work/unit 两维）；闸覆盖驱动派工 |
| `tests/switches-evidence.test.js` | 空目录 → 「尚未触发」；有事件卡/runs → lastEventCardAt/runCount |
| `tests/client-views-inline.test.js`（**原地改写**） | 钉新契约：factory 跑完不抛 / M0–M11 注册进 `__DSH_CC_VIEWS__` / panel.js 不再动态装载 views / slot 两段式逐字同名（源码断言 inject 参数===register.name）/ window 守卫存在 / 旧挂载（sidebar.panellist、main）不再出现 / report 保留 |
| `roleflow/tests/decision-routes.test.js` | 5 条新路由：身份解析不到→identity_unavailable；不一致→not_asked+审计行；reject 续问成功/降级收件箱两分支；路由与工具同链（不产生第二套校验） |

### 6.3 契约面静态校验（logs/teamflow/tf-mxowad5u-df6jsf/scripts/，**已有同类文件就地扩展、绝不重建**）

- `esm-load-check.mjs`：动态 import index.js 与 client/panel.js（带 window 守卫），退出码 0（AC-20）。
- `contract-check.mjs`：AC-13（cordis.patch.yml id/name 逐字）/ AC-14（dsh.client 字段集合={platform:web,immediately:true,inject:[]} + client 产物含包 id 串）/ AC-15（slot 逐字）/ AC-16（files 白名单 vs 磁盘）/ AC-17（无 workspace:）/ AC-18（宿主包走 peerDependencies）/ AC-19（BUILD_TAG 特征串）。

### 6.4 端到端（主 agent 执行，不降为无人真跑的人工补测——AC-23）

见 §8 三步 + 回滚。GUI 可见性（侧栏入口→浮层→顶栏/导航）是 AC-15/AC-21 的唯一端到端判据；失败问用户，不编路径。

---

## 7. 任务拆分

### 7.1 Git 提交纪律（PRD §11 工程约束，继承到每个任务）

- 分支 `feat/novel-writing-workbench`（当前所在，沿用）。
- **提交分离**：ledger/任务夹文档（docs/teamflow/…）与功能代码（index.js、lib/、client/、roleflow/、tests/）**分开提交，不混提**；开工前先把任务夹+ledger 单独提交。
- **不 push**。
- 收尾提交 pathspec **排除 logs/teamflow/**（宿主转场目录）。
- 文档边界：只写 `docs/teamflow/20261216-r2-novel-writing-workbench/`；不向 AGENTS.md 追加；不向宿主 docs/<role>/ 写。

### 7.2 任务表（波次 1 三任务文件不相交可并行）

| # | 任务 | files（修改所有权） | reads（只读，兼排序信号） | 波次 | AC |
|---|------|--------------------|--------------------------|------|----|
| T1 | client 挂载契约与浮层壳 | `client/panel.js`、`tests/client-views-inline.test.js` | DESIGN.md、PRD.md | 1 | 13~16、19、20 |
| T2 | 数据层：存储表+流水线词表+专家库+work_settings | `lib/store.js`、`lib/pipeline.js`、`lib/experts.js`、`lib/workbench.js`、`lib/tools.js`、`tests/pipeline-mapping.test.js`、`tests/store-tables.test.js`、`tests/experts-roster.test.js` | —（独立，无前置） | 1 | 1、2、4、5、6 数据底座 |
| T3 | roleflow 决策路由（拍板台写路径） | `roleflow/index.js`、`roleflow/tests/decision-routes.test.js` | `roleflow/lib/host.mjs`、`roleflow/lib/store.mjs`、`roleflow-identity/lib/identity.mjs` | 1 | 9 |
| T4 | host 工作台路由 | `index.js`、`tests/routes-novel.test.js`、`tests/switches-evidence.test.js` | `lib/store.js`、`lib/pipeline.js`、`lib/experts.js`、`lib/workbench.js`、`lib/tools.js`（T2 产物）、PRD.md、DESIGN.md | 2（T2 后） | 1~11 host 面 |
| T5 | client M0–M11 模块组件 | `client/panel.js` | `client/panel.js`（T1 壳）、`index.js`（T4 路由）、`lib/pipeline.js`、`tests/client-views-inline.test.js`、DESIGN.md | 3（T1、T4 后） | 1~12 UI |
| T6 | 交付自检（当场修、只记结论） | 按需修：`index.js`、`client/panel.js`、`lib/*`、`tests/*`、`roleflow/index.js`、`roleflow/tests/decision-routes.test.js` | 上述全部 + PRD.md、DESIGN.md | 4 | 全部 |

**T6 范围界定（纪律）**：跑三套 `node --test` 全绿；建 `logs/teamflow/tf-mxowad5u-df6jsf/scripts/esm-load-check.mjs` 与 `contract-check.mjs`（scripts/ 已有同类文件则**就地扩展**）；发现缺陷当场修复、只记录结论；**不写 QA-REPORT.md / ACCEPTANCE.md**（证据链归 QA 与验收阶段）；不跑跨浏览器全矩阵。

### 7.3 里程碑对齐（PRD §10）

| 里程碑 | 覆盖 | 任务 |
|---|---|---|
| M1 契约保底 | AC-13~23 | T1 + T6（contract-check）+ §8 三步（主 agent） |
| M2 流水线骨架 | AC-1、5 | T2 + T4（pipeline/flow 路由）+ T5（M2/M5） |
| M3 决策拍板 | AC-9 | T3 + T5（M9） |
| M4 写作力学 | AC-12、10、11 | T4（switches）+ T5（M10/M11；M10 为 client 直连 RPC，不依赖 host 路由） |
| M5 团队面 | AC-2、3、4、6、7、8 | T4（topics/discussions/recruits/board/seats-detail）+ T5（M1/M3/M4/M6/M7/M8） |

---

## 8. 安装与回滚（AC-21/22/23）

**前提实测**：content-company 已以 `link:` 装入 desktop profile 且列于 `dsh.profile.bundles` ⇒ 安装=重建产物+重启宿主+GUI 验证，无需 `pnpm add`。

**安装三步（主 agent 照做）**：

1. **本机重建 + 装载安全**：`npm run check`（node --check 五文件）+ `node logs/teamflow/tf-mxowad5u-df6jsf/scripts/esm-load-check.mjs`（动态 import，退出码 0）。
2. **重启宿主**：完全退出并重启 DeepSeek Harness desktop（link+bundles 已就绪，无需重装）。
3. **GUI 可见性**：侧栏底部「小说工作台」入口可见 → 点击 → 全屏浮层打开 → 顶栏/左导航/内容区呈现。任一步失败 → 问用户，不编路径（AC-21）。

**回滚（AC-22，工作台升级弄坏宿主时立即执行）**：

```bash
cd /Users/wingzb/.dsh/profiles/desktop
pnpm remove content-company
# 并从 package.json 的 dsh.profile.bundles 摘除 content-company 条目
# git 基线回到 5b5dca4（升级前最后干净提交），不带脏状态前进
```

---

## 9. 与 PRD/DESIGN 的冲突记录

（无。本文写作时未发现与 PRD 23 条 AC、DESIGN M0–M11/token/线框的口径冲突；后续 dev 阶段发现冲突记这里。）
