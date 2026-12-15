# TECHNICAL.md — M4 决策队列：会话内投递、打回续问与身份核验

> 上游：同目录 `PRD.md`（13 条 AC：AC-1~12 P0、AC-13 P1）。本文是技术设计与实现蓝图，供 dev 阶段按文件边界并行施工。
> 代码基线（实测）：`roleflow`（17 工具 / 7 表 / kv 单元 `roleflow_role`）+ `roleflow-identity`（单表 `persons` / 单元 `roleflow_person`），两包并存（D20），跨包只允许只读引用、不共表（D19）。

## 0. 一句话方案

给每条 decision 行加「该问谁」（`askedFill`）与「打回轮次账」（`reworks`/`reworkRound`）；在 `roleflow_commit` 认领路径前加一道 whoami 会话身份核验（不一致 → 新错误码 `not_asked` + 审计行）；pending 提案产生后向被问人做「会话推送 + 收件箱」双轨通知（IM 只留口子不实现）；打回带反馈落到同一条决策记录，并向 `subagent_ref` 原会话续问。

## 1. 数据模型与存储

### 1.1 decisions 行扩展（不迁移、不 bump version）

新增字段全部可缺省（AC-1）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `askedFill` | string\|null | 该问哪个 PositionFill。claim/advance ⇒ `byFill`；transfer ⇒ `toFill`（移交认领问接收方）。写入点：`host.mjs` `persistProposal`(:141-150) 与 `transferTask`(:216)。 |
| `subagent_ref` | string\|null | 打回续问的目标会话（SessionId）。claim/advance/transfer 可选参数携带；语义对齐 PLAN :78（`keepSession:true` 的子代理会话，样例 dsh-plugin-workflow-canvas/lib/host.mjs:479-513）。 |
| `reworks` | array | 打回账本：`[{round, feedback, at, byFill, deliveredTo, result, reason}]`，只增不改。 |
| `reworkRound` | number | 当前轮次（缺省 0）；每次带反馈打回 +1。 |
| `closedAt` | string\|null | 「关闭」出口时间戳（PRD openQuestion b 默认：续问 + 关闭两个出口）。 |

老记录（无 `askedFill`）读取一律走纯函数回退，**不做数据迁移、不 bump kv version**（AC-1）：

```js
// roleflow/lib/taskflow.mjs 导出
export function askedOf(decision) {
  if (decision?.askedFill) return decision.askedFill;
  return decision?.type === 'transfer' ? (decision.toFill ?? null) : (decision?.byFill ?? null);
}
```

回退保证任何历史 pending 都能归组进队列——这是防「僵尸队列」的第一道闸（anti-goal 3：不允许队列里出现无法归组的条目）。

**状态词表扩展**：`pending → applied | rejected | stale | closed`（`closed` 为新终态）。出流判据 = `status !== 'pending'`——AC-3 的 applied/rejected/stale 之外，closed 同样立即出流。

### 1.2 新表 `inbox`（roleflow_role 单元，第 8 张表）

`store.mjs:87` 的 `tables` 清单同步加 `'inbox'`（★漏加 = 读空表；`roleflow/tests/host.test.mjs` 头注记过「表名漏收就是读空表」这个坑，假 store 也按表名 Map 收）。行结构（AC-7 指定字段 + 两个补充）：

```js
{ id, decisionId, askedFill, humanId, channel, result: 'delivered'|'failed'|'skipped', reason, createdAt }
```

- `channel`：投递通道描述（`session:<sessionKey>` / `inbox`；预留 `im:<chatKey>`）。
- `reason`：`result !== 'delivered'` 时必填（失败/跳过原因——AC-8「如实记录」、AC-11「明示原因」）。
- 只增不改；按人查询走 `listInbox(store, {humanId?, askedFill?, undeliveredOnly?})`。

### 1.3 存储边界（D19）

- **不共表**：`roleflow_role`（positions/fills/tasks/decisions/inbox…）与 `roleflow_person`（persons）保持两个 kv 单元。
- roleflow 侧对 identity 的访问是**只读**：经新 `lib/identity.mjs` 动态 import `roleflow-identity/lib/host.mjs`，复用其 `openStore`（模块级 sharedHandle+refCount ⇒ 同进程单 handle，不会双开）与 `whoami`/`listPersons`。这正是 D19 允许的「跨包只读引用：要身份就调 roleflow_whoami 的存储/描述符做读」。
- 不 patch dsh-core、不改 teamflow 一行（D20）；roleflow 不在自己单元里写 persons。

## 2. API 设计（工具层）

### 2.1 身份核验闸（AC-4/5/6）

作用点：`host.mjs` `commitDecision`(:250-308)——它按 `decision.type` 分派（:254 transfer → `acceptTransfer`），一处加闸、认领与移交两处生效。

流程（核验插在既有 `stale_proposal(:270) → authorize(:275) → soaGate(:282) → commit` 链**之前**）：

1. **移除 :256 `resolveActor({fill: fill || decision.byFill, ...})` 的隐式默认**（★本期唯一既有行为改动，AC-5）。`resolveActor` 只认调用方显式给的 `fill/human/position`（多 fill 仍回 `actor_ambiguous`，:37-56 语义不变）。
2. **会话身份解析**：入参 `{sessionKey}` 或 `{type, externalId}` → `identity.resolvePerson(...)` → person。解析不到（缺参 / whoami `needsBinding` / identity 不可用）→ 一律拒绝：错误码 `identity_unavailable`（模块/依赖不可用、缺身份参数）或 `not_bound`（whoami 明确未绑定）——AC-5「统一拒绝」。
3. **askedFill 比对**：`getFill(decision.askedFill).humanId === person.id`？不一致 → 新错误码 **`not_asked`**，与 `not_proposer`(:261，fill 级「不是你提的案」) 可区分；同时 `putViolation` 落审计行（`rule:'not_asked'`，detail 带实际 person/fill 与 `decision.askedFill`——AC-4「落审计（含实际身份与 askedFill）」）。`roleflow_soa_violations` 读口自动可见。
4. 通过后走既有链，语义与 M2/M3 完全一致（AC-6）：`stale_proposal` → `authorize` → `soaGate` → `commitAdvance/commitClaim/applyTransfer`（移交认领导向仍受 `only_target_accepts` 约束，taskflow.mjs:270）。

★ **设计不依赖 exec 携带会话上下文**（`ToolExecution` 内容未证实）：`sessionKey/type/externalId` 由调用方显式传参。`roleflow_commit` 参数表加这三个可选参数（与 `fill/human/position` 并存：后者供 authorize/SOA 用，前者供身份闸用）。

**可测性**：host 函数签名加第三参 `deps = {resolveIdentity}`，默认 fail-closed（缺 deps ⇒ `identity_unavailable` 拒绝）。`index.js` 用真实 ctx 注入；测试注入 stub——`roleflow/tests/host.test.mjs` 的 `(store, args)` 直调风格不变。

### 2.2 队列查询（AC-2/3）

扩展 `roleflow_task_board`（不新加工具，保持「面板 / 巡检 / stage_log 对账同一口径」）：

- 入参加 `askedFill`（可选，按人过滤）。
- 输出加 `queue` 键。已核对 `descriptors.mjs:478-490`：board 输出 schema `required:['ok','tasks','pending']` 且**无** `additionalProperties:false`，加键安全：

```json
"queue": [{ "decisionId", "type", "taskId", "question", "askedFill", "askedHuman", "waitingSec", "reworkRound", "awaiting" }]
```

- `askedHuman`：askedFill 行的 `humanId`（查询期从 fills 表解析，供收件箱/面板按人聚合）。
- `waitingSec` = now − `createdAt`（`listDecisions` 已按 createdAt 排序，store.mjs:538-543）。
- `awaiting`：`'asked'`（待认领）| `'proposer'`（打回后待再提交）。
- 空队列回 `[]`（AC-2）。极端记录 `askedOf()` 为 null（理论上不该有）→ 归入 `askedFill:null` 孤儿组并在输出注明——防静默丢失。

### 2.3 新增 4 个工具（descriptors.mjs TOOL_DEFINITIONS 17 → 21）

| 工具 | 作用 | 关键参数 | 闸 |
|---|---|---|---|
| `roleflow_decision_reject` | 带反馈打回：`reworks` 追加 `{round,feedback,at,byFill}`，`reworkRound+1`，状态保持 pending、`awaiting='proposer'`；随后向 `decision.subagent_ref` **原会话** send_message 续问（同一会话续问，不新建子代理——PLAN :78 keepSession 模式，PLAN :210「打回可带反馈续问」） | `decisionId`, `feedback`(必填), 身份参数 | asked 人本人（同一 whoami 闸） |
| `roleflow_decision_revise` | 打回后原提案人再提交：**原地更新同一条 pending 决策**的 `to`/`reason`（同记录、轮次可追溯，AC-10「再提交更新同一记录」） | `decisionId`, `to?`, `reason?`, 身份参数 | 提案人本人（byFill 的 humanId 比对） |
| `roleflow_decision_close` | 关闭出口：`status='closed'`（终态、出流），`reason` 入账 | `decisionId`, `reason?`, 身份参数 | asked 人本人 |
| `roleflow_decision_inbox` | 收件箱按人查询（区分未投递/全部，AC-9） | `human?`, `askedFill?`, `undeliveredOnly?` | 只读 |

**投递降级（AC-10/11）**：`subagent_ref` 缺失 → 不推会话，落 inbox（`result:'skipped'`, `reason:'subagent_ref 缺失'`）；ref 对应会话已不存在（`ctx.sessions.get` 为 undefined 或 sendMessage 抛错）→ inbox（`result:'failed'`, `reason:'会话已失效/投递错误'`）。两种情况都给提案人记一条 inbox——打回不断线（anti-goal 4）。

### 2.4 两级投递（AC-7/8/9，新文件 `lib/notify.mjs`）

`queueDelivery(deps, store, decision)` 在「pending 提案产生后」由 `index.js` handler 层调用（claimTask/advanceTask/transferTask 返回 ok 后）：

1. 解析 `askedFill → humanId → identity.channelsForPerson(...)`（只读 persons 的已绑定渠道）得到 sessionKey 列表；未绑定 → 不投递（AC-7「未验证绑定不投递」），inbox 记 `skipped`。
2. **会话推送（best-effort）**：`transport.pushSummary(sessionKey, 摘要)`——摘要含 type/taskId/question/如何处理（指向 `roleflow_decision_inbox` 与 `roleflow_decision_reject/close` 的处理指引）。transport 由 index.js 从 ctx 组装：`ctx.sessions.get(...)` + `ctx.subagents.sendMessage(sender, targetId, content, options)`（宿主服务契约已用 cordis_inspect 证实；sender 取 `ctx.agents.currentInitiator()`）。★该通道对「非子代理树会话」的可达性属开发期验证项 V1；不可达则 transport 如实回 failed，全部价值由收件箱承载（AC-8：投递失败不阻塞决策生成）。
3. **无论推送成败，落 inbox 行**（decisionId/askedFill/channel/result/reason/createdAt）——「有 pending 必有收件箱记录」（anti-goal 5：防投递静默）。
4. **IM 口子**：transport 表预留 `'im'` 分支与 `ctx.im.send(chat, content, options?)` 挂接点（宿主 API 已证实存在），本期不实现、不注册（AC-7「IM 留口子不实现」；PLAN :295「M4 先做会话内+收件箱、IM 等桥」）。

整个 `queueDelivery` try/catch 全包：notify 任何异常不得让 claim/advance/transfer 的主回执失败（AC-8）。

## 3. 前端组件拆分（AC-13，P1）

唯一前端面：`roleflow-identity/client.js` 身份面板（只读查询台，D18）。

- 「待答决策数」列（client.js:47-50 `decisionsNotBuilt` 占位，PLAN :274）转真实数据：面板数据加载处**并发第二个请求** `POST /api/roleflow/overview`（roleflow 既有路由，ROUTES.overview，POST+buffered），取 `queue` 按 `askedHuman` 聚合到 Person 行。
- **降级**：请求失败 / roleflow 未启用 → 保留占位文案并标注原因（PRD AC-13 允许「保留占位并说明」）。
- 不新增组件、不引入状态管理库：沿用面板现有 fetch-then-render 模式；无跨行共享状态，无需 store。跨包只读走既有 HTTP 路由，不共表、不 import 对方 host（满足 D19 口径）。

## 4. 状态管理

- **后端（唯一状态源）**：决策单记录状态机 `pending → applied/rejected/stale/closed`；打回不改变状态、只累加 `reworks`/`reworkRound` 并把 `awaiting` 拨到 `'proposer'`；再提交原地更新 `to/reason`（同记录）。两段式语义不变：prepare → persist(pending) → commit（核验+授权+落库）。
- **inbox 只增不改**，查询侧过滤（undeliveredOnly）。
- **前端**：无状态库；每次打开面板重新拉取（只读、幂等）。
- **并发**：commitDecision 既有 stale 检查（:270）继续兜底并发覆盖；身份闸在 stale 检查之前，拒绝路径不写任务（第一段已落 pending 的行为不变）。

## 5. 关键实现点与边界

1. **host.mjs:256 隐式默认移除是本期唯一既有行为改动**——依赖「调用方未传身份也能 commit」的旧用法将开始被拒；既有测试夹具需机械补身份参数（断言语义不变，AC-6 三套回归须全绿）。
2. **fail-closed**：identity 模块加载失败 / 单元不可用 / deps 未注入 ⇒ 一律 `identity_unavailable` 拒绝，绝不降级放行（anti-goal 1：批准绑定不能形同虚设）。
3. **ESM 单 handle**：roleflow 与 roleflow-identity 各自 `openStore` 有模块级 sharedHandle+refCount（store.mjs:68-95 / identity host.mjs 同模式）；跨包动态 import 复用同一模块实例 ⇒ 同进程同 handle、引用计数不重复。开发期验证项 V2 确认宿主加载下确为同一实例。
4. **审计**：`not_asked` / 身份拒绝路径都落 violations 表（rule：`not_asked` / `not_bound` / `identity_unavailable`），detail 带实际身份与 askedFill（AC-4）。
5. **僵尸队列三重防护**：`askedOf` 回退保证老记录可归组；`closed` 出口清理死案；queue 输出对 `askedFill:null` 孤儿组显式可见。
6. **打回不断线**：feedback 与 reworks 入账 + `subagent_ref` 原会话续问 + 失效降级 inbox 明示原因（AC-10/11）。
7. **开发期验证清单**（实现时先做，失败即按既定降级走，不阻塞主链）：
   - V1 `ctx.subagents.sendMessage` 对非子代理树会话的可达性（失败 ⇒ transport 报 failed，收件箱承载全部通知）；
   - V2 跨包动态 import 后 roleflow-identity `openStore` 是否单实例单 handle；
   - V3 identity host 是否导出 `listPersons`（无则直读 persons 表，仍只读）；
   - V4 board 输出加 `queue` 键在根 `tests/`（278 条）回归无副作用（schema 已核，跑一遍确认）。
8. **不做**：不迁移历史数据、不 bump version、不动 teamflow、不实现 IM 投递、不在 roleflow 内写 roleflow_person、不对 roleflow/tests 跑 vitest。

## 6. 测试策略

- **命令**：`node --test roleflow/tests/`（现 54）、`node --test roleflow-identity/tests/`（15）、`node --test tests/`（278）；★ 不对 roleflow/tests 跑 vitest（AC-12）。
- **既有夹具更新（机械）**：`host.test.mjs` / `tools-surface.test.mjs` 中所有 commitDecision / roleflow_commit 调用补 stub `resolveIdentity` + sessionKey；断言语义不变。假 store 的 `ALL_TABLES` 清单加 `inbox`。
- **新文件 `roleflow/tests/decision-queue.test.mjs`，≥7 场景（AC-12 逐条映射）**：
  1. `askedFill` 默认写入（claim/advance⇒byFill、transfer⇒toFill）与老记录读取回退（`askedOf`）。
  2. 会话身份一致 → commit 成功走既有链（applied 落库、出流）。
  3. 身份不一致 → `not_asked` + 审计行（实际身份与 askedFill 都在 detail）。
  4. 解析不到身份（缺参 / 未绑定 / identity 不可用）→ 一律拒绝，不写任务。
  5. 投递失败（transport 抛错 / 会话不存在）→ 决策照常生成，inbox 如实记录失败原因。
  6. 打回带反馈 → 反馈+轮次入账、续问打到 `subagent_ref` 原会话（stub 记录目标 id）；ref 缺失/失效 → 降级 inbox 且原因明示。
  7. 队列出流：applied/rejected/stale/closed 均离开 queue；空队列回 `[]`；按 askedFill 过滤生效。
- `tools-surface.test.mjs`：TOOL_NAMES 计数 17→21 核对（「descriptor 改名 / handler 静默缺失」已有专项用例，扩展覆盖 4 个新工具即可）。
- 身份面板（AC-13）无单测基建，以手动验证 + 根 tests/ 回归兜底。

## 7. 任务拆分（可并行；files=修改权，reads=只读依赖，reads 是唯一定序信号）

**前置公共约束（每个任务都带）**：不 push（main 领先 origin 12 提交，收口提交归 wingzb）；safeKey 已随 fd4e6f5 入库、不回退；main 上直接开发；产物只写任务夹与本清单 files 内文件；不写回 memory.md。

| # | 任务 | files（写） | reads（只读） | 依赖（由 reads 定序） |
|---|---|---|---|---|
| T1 | store.mjs：inbox 表（tables 清单 :87 同步 + putInbox/listInbox/getInbox） | `roleflow/lib/store.mjs` | `roleflow/lib/descriptors.mjs`（表名常量风格） | — |
| T2 | taskflow.mjs：`askedOf` 读取回退（prepare* 无需改动，确认即可） | `roleflow/lib/taskflow.mjs` | `roleflow/lib/store.mjs`（行形状） | — |
| T3 | identity.mjs：resolvePerson / channelsForPerson / loadIdentityHost（动态 import + fail-closed） | `roleflow/lib/identity.mjs` | `roleflow-identity/lib/host.mjs`、`roleflow/lib/store.mjs` | — |
| T4 | notify.mjs：queueDelivery（inbox 必落 + 推送 best-effort + IM 口子注释） | `roleflow/lib/notify.mjs` | `roleflow/lib/store.mjs`（inbox）、`roleflow/lib/identity.mjs`（通道解析） | T1, T3 |
| T5 | host.mjs：移除 :256 默认、askedFill 落账、身份闸（not_asked+审计）、reject/revise/close 宿主函数、board queue | `roleflow/lib/host.mjs` | store / taskflow / identity | T1, T2, T3 |
| T6 | descriptors.mjs：commit 身份参数 + subagent_ref + board askedFill/queue + 4 新工具（17→21） | `roleflow/lib/descriptors.mjs` | — | — |
| T7 | index.js：deps 注入、pending 后 queueDelivery、4 新 handler、分派扩展 | `roleflow/index.js` | 全部 lib | T4, T5, T6 |
| T8 | 身份面板「待答决策数」转真实（overview 聚合 + 降级占位） | `roleflow-identity/client.js` | `roleflow/index.js`（ROUTES）、`roleflow/lib/host.mjs`（queue 形状） | T5 |
| T9 | 新测试 decision-queue.test.mjs（≥7 场景） | `roleflow/tests/decision-queue.test.mjs` | store / taskflow / identity / notify / host | T1–T7 |
| T10 | 既有夹具机械更新（commit 身份参数；TOOL_NAMES 计数） | `roleflow/tests/host.test.mjs`、`roleflow/tests/tools-surface.test.mjs` | `roleflow/lib/descriptors.mjs`、`roleflow/index.js` | T5, T6, T7 |
| T11 | .gitignore 动作项（按 PRD 默认：恢复记忆目录入库；.vscode/.idea 可补）——★动文件前需 wingzb 确认 | `.gitignore` | `docs/teamflow/20261215-r1-m4-decision-queue/PRD.md` 工程约束节 | —（确认前只备好补丁） |
| T12 | 交付自检：三套 node --test 全绿 + 蓝图文件齐套核对（不写 QA-REPORT/ACCEPTANCE、不重跑 QA 矩阵） | —（只读 + 跑测试） | `roleflow/tests/`、`roleflow-identity/tests/`、`tests/` | T1–T11 |

**并行度**：T1 / T2 / T3 / T6 无 reads 依赖，可立即四路并行；T11 随时可做。T12 为交付自检任务（跑三套测试 + 核对 blueprint/TECHNICAL 齐套），不产出 QA 报告。
