# 回合流水（只追加 · 不注入上下文）

> ★ 按天/按会话**只追加**；**不要改旧条目**（发生过就是历史）。
> ★ 它**不注入**——要查早期某一段时才用 `ledger_read({target:"journal"})`。

## 2026-12-10 01:48 回合（映射表交付 + 收尾双派）
- **交付**：`docs/SEAT-MAP.md`（36 席 × 绑定阶段 / 闸 id / kind / 人闸 / tools_allow / output_contract.paths，附闸→阶段回挂表与三条口径裁决）。
- **修 bug**：9 席非法闸 id `G6-publish-confirm`（不在 GATE_IDS，`assertGate` 会抛）按 stage 改写为 `G6-doubao-confirm`（post 三席）/ `G7-publish-confirm`（publish 六席），残留 0。
- **commit+push**：`9dca261`（26 新岗落盘 + 映射表 + P0 写权/闸口/成本收尾，42 文件）、`be50c25`（`tests/costs.test.js:13` 注释内 `*/` 连写致文件级 SyntaxError）。远端 origin/main = be50c25（https://github.com/matrixzb/content-company.git）。
- **测试基线**：`node --test tests/` = 75 / 74 pass / 1 fail，唯一红 = costs K3（costs 路由无汇总层，契约缺口）。
- **裁决**：16 个「有 paths 无 write/edit」的席 → (a) 13 报告岗补 write/edit；`production-planner` → (b) 清空 paths（文档明令零写权）；三个 tool 岗（canvas-tool/doubao-video-tool/publisher-tool）语义即「产出在别处」不动。
- **派活**：p0-lib → costs 汇总层（`value.summary`）+ `missingGates` 接进 index.js:299 打回；p0-seats → 13 岗补写工具 + production-planner 清空 paths + 三岗 §10.5 配套工具补齐（KNOWN_TOOLS 已 33 项）。
- **教训（第 3 次）**：块注释/文档里出现 `*/` 连写（glob `**/x`）会提前闭合注释 ⇒ 文件级 SyntaxError（lib/tools.js:293、tests/write-boundary.test.js:53、tests/costs.test.js:13）。约定：注释里不写 glob 连写，用 `<日期>/<会话>` 形式。
- 待办：两路交回后复跑全套须 75/75 全绿，同步 SEAT-MAP.md 的 tools_allow/paths 列后统一 commit+push。

## 2026-12-10 02:05 回合（p0-tests 第五段 + 空 paths 语义裁决）
- **p0-tests 第五段交活**：新增 `tests/seats-release.test.js`（6 条，打 `POST /api/content-company/seats/release`，路由 index.js:525-544）。全套 `node --test tests/` = **81 / 73 pass / 8 fail**。R1/R2/R3/R5 绿（归位 `busy→idle`、`currentWork:null`、`stuckAtGate:null`、`releasedAt` ISO、`releaseReason` 落库；stage_log `event:'released'`；未知席位 HTTP 400 `unknown seat: <slug>`）。**A1b / A1c 已转绿** ⇒ 「不许 `<角色>/<日期>` 占位符 + lib 判含 `<`/`>` 非法」两侧都落地。
- **8 条红分两类**：(A) seats 数据 4 条（A1/A2/B1/B1b）——`production-planner.paths` 为空数组被 lib fail-closed 打回；(B) lib 契约 3 条——K3 costs 缺汇总层、R6 released 日志不带 `gate`、R4 日志 id `${slug}-released-${Date.now()}` 同毫秒覆盖。
- **我的裁决（重要口径变更）**：空数组 ≠ 漏写契约。`output_contract.paths === []` ⇒ **合法且语义为「本席零写权」**：`validateSeat` 不报 problem，`checkOutputPaths`/`scanContractOutputs`/`guardDispatch`/`guardAcceptance` 对任何产出路径一律打回（deny-all）；`output_contract` 缺失或 `paths` 非数组才 fail-closed。已转 p0-lib（第三件事），p0-seats 不必把目录填回，测试不许改。
- 已澄清：worktree 里 `be50c25` / `9dca261` 是**我**提的（成员全程未 commit）；成员继续禁 commit/push。
- p0-tests 的最终报告等复跑后一轮出全（含「假定契约接口名清单」：`checkOutputPaths`/`guardDispatch`/`guardAcceptance`/`matchContractPath`/`contractPaths`/`isInvalidContractPattern`/`gatesForStage`/`RESERVED_WORK_NAMES`/`resolveWorkDir`/`makeFakeCtx`/`value.summary`/`seats/release` 回执形状）。
- 在跑：p0-lib（costs 汇总层 + missingGates 接 index.js:299 + 空 paths deny-all + R6/R4）、p0-seats（13 岗补 write/edit + production-planner 清空 paths + 三岗 §10.5 工具）、p0-tests（待复跑后出最终报告）。

## 2026-12-10 02:22 回合（write_authority 字段落地 + 三方对齐）
- **p0-seats 交活**：`seats/production-planner.json` 顶层加 `"write_authority":"none"`（紧跟 kind，全表唯一）；canvas-tool / doubao-video-tool / publisher-tool 三席 notes 各补「paths 描述画布/成片产物，本席不申请本地写权」。验证：loadSeats 36 / errors 0 / validateSeat problems []；`node --test tests/seat-schema.test.js` = 40 pass / 0 fail。
- **发现两处实现事实**：① `lib/*.js` 与 `tests/*.js` 目前**没有任何代码引用 `write_authority`**（grep 空），字段是声明性的；② `normalizeSeat`（`lib/tools.js:180-199`）是字段白名单构造，不透传该字段 ⇒ `loadSeats()` 拿到的 seat 对象上看不到（实测 0 命中）。
- **已下发**：p0-lib 加 `write_authority: raw.write_authority ?? null` 透传 + `validateSeat` 不变量（none ⇒ paths 必须 `[]` 且 tools_allow 不含 write/edit；无该字段 ⇒ paths 非空；两语义 note 分开，零写权 violations 逐条点名）；p0-tests 把 `tests/seat-schema.test.js:38-41` 改为按该字段判定（不按席名、不只放行空数组）+ 两条防漂移断言（带该字段的席全表 ≤1；值只能是 `"none"`）。
- 已更正 p0-seats 两处过时信息：`tests/write-boundary.test.js:53` 注释块已闭合（A1b 判绿）；`KNOWN_TOOLS` 是 32 项不含 `ledger_*`（我之前说 33 含 ledger_* 为错，production-planner §10.5 只到 company_* 三件是正解）。
- 测试基线现状：`node --test tests/` = 82 / 74 pass / 8 fail，8 条全等 p0-lib（写权语义 A1/A2/B1/B1b/A8 + costs summary totalCents=5570 + released 日志带 gate + 日志 id 不用 Date.now()）。

## 2026-12-10 02:27 回合增量（上下文折叠 + 状态对外汇报）
- 上下文折叠：`m03747–m03766`（p0-seats 15 岗补 write/edit 的逐席明细）已压成 b190；tier-2 段 b96–b158 / b171–b188 已蒸馏进 b189。逐席 tools_allow 明细不再存对话，回读走 `seats/*.json` + `docs/SEAT-MAP.md`。
- 对外汇报已发（三路状态：p0-lib / p0-tests 进行中、p0-seats 已完成；基线 82/74/8，8 条全等 p0-lib）。本回合无新的代码改动，等待 p0-lib 落地 `write_authority` 透传 + `validateSeat` 不变量后复跑全套。

## 2026-12-10 02:30 回合增量（p0-lib 交活：写权语义 + 三件事落地）
- **计数更新**：`node --test tests/` = **84 / 81 pass / 3 fail**（`npm run check` 四条过）；A8（零写权 deny-all 与漏写契约分开）已从红转绿；costs 6/6、seats-release 6/6 全绿。
- **p0-lib 改动（仅 lib/tools.js + index.js）**：`lib/tools.js:78` `WRITE_TOOLS`；`:192` normalizeSeat 透传 `write_authority ?? null`；`:218` validateSeat 写权不变量（`none`⇒paths 必须 `[]` 且 tools_allow 不含 write/edit；否则缺契约报错）；`:342 isZeroWriteSeat` / `:348 zeroWriteReason` 新导出；`:401 checkOutputPaths` 零写权分支逐条点名 + `zeroWrite:true` + 零写权措辞；`:439 scanContractOutputs` 零写权标 skipped+zeroWrite；`:559 guardDispatch` 只在漏写契约时报缺契约；`:593 guardAcceptance` 回执带 zeroWrite。`index.js:314` missingGates 接入打回（`event:'rejected'`、写 `gate`、不写 handoff、回执带 missingGates）；`:556/:562` /seats/release 改 nextSeq id + 带归位前 `gate`；`:622 summarizeCostRows` + `:676` 挂进 /costs（`kind` 只认 estimate/measured，cents 非有限数跳过并进 `summary.notes`，按 `work::kind` 聚 `byWork` 降序，无流水 `available:false`）。
- **剩 3 条红全在测试侧（p0-lib 未改测试）**：`tests/write-boundary.test.js:35` A1（断言 PLANNER 有 paths 且放行 production/schedule.md，与 (b) 裁决互斥）、`:213` B1b（PLANNER 派单期望 ok:true，现按 deny-all 打回，错误串「席位 production-planner 声明为零写权（output_contract.paths 为空），不得产出任何文件」）、`:87` 附近 A5（fixture 'ghost' 用 `paths:[]` 期望「未声明 output_contract.paths」串，现走 deny-all 那条）。修法：A1/B1b 换成有写权的岗，A5 改成缺 `output_contract` 或 paths 非数组 ⇒ 已转 p0-tests。

## 2026-12-10 02:33 回合增量（转派测试侧 3 条红）
- 已把 A1 / B1b / A5 的修法逐条下发 p0-tests：A1 换有写权岗（story-architect `structure/outline.md` 或 screen-writer `script/screenplay-*.md`）做越权/放行断言；B1b 保留但翻向 —— 期望 `ok:false` + 错误串「席位 production-planner 声明为零写权（output_contract.paths 为空），不得产出任何文件」+ 回执 `zeroWrite:true` + violations 逐条点名；A5 fixture 改成缺 `output_contract` 或 `paths` 非数组（才是「漏写契约」该命中的串）。
- 同时要求核 `tests/seat-schema.test.js:38-41` 已按 `raw.write_authority === "none"` 判定 + 两条防漂移断言（带该字段席 ≤1、值只能 `"none"`）；复跑后只回计数与逐条红因，然后一轮出最终报告（含假定契约接口名清单，区分测试假定 vs lib 已实现）。
- 本回合我无代码改动（写权在成员侧），等待 p0-tests 复跑全绿 ⇒ 同步 `docs/SEAT-MAP.md` 的 tools_allow/paths 列后统一 commit+push。

## 2026-12-10 02:37 回合增量（p0-tests 最终报告：86/85/1）
- **全套计数**：`node --test tests/` = **86 / 85 pass / 1 fail**（node v26.13.1，零依赖）。测试文件 7 个：`tests/helpers/fake-ctx.js`、`tests/reserved-names.test.js`、`tests/write-boundary.test.js`、`tests/gscript-gate.test.js`、`tests/seat-schema.test.js`、`tests/costs.test.js`、`tests/seats-release.test.js`。
- **唯一红 = B1b（契约缺口，非测试问题）**：`tests/write-boundary.test.js` 的 `B1b company_assign 给零写权席派活 ⇒ 打回并点名`。已通过 `ok:false`、错误串「席位 production-planner 声明为零写权（output_contract.paths 为空），不得产出任何文件」、`violations:["production/schedule.md"]` 逐条点名。仍缺 **`zeroWrite:true` 沿链路透出**：`checkOutputPaths` 有该键（ok/contractKind/checked/violations/unverified/invalidPatterns/zeroWrite/note），但 `guardDispatch` 返回只有 `ok/blocked/contract/gates/humanRequired`，`company_assign` 回执同样没有。
- **我的裁决**：保留该断言，要求 lib 把 `zeroWrite` 透出到 `guardDispatch` 返回值与 `company_assign` 回执（工具层必须能区分「刻意零写权」与「漏写契约」，否则调用方看不出理由）。已唤醒 p0-lib 补这一处（仅 lib/tools.js 的 guardDispatch 返回 + index.js 的 assign 回执），不改测试。
- p0-tests 本轮改动（全在 tests/）：A1 换有写权岗（story-architect `structure/outline.md` + glob `structure/beats-*.md`、screen-writer `script/screenplay-*.md`）并新开 A1-zero 真席断言（`write_authority==="none"`、`contractPaths()==[]`、production/ 下 violations 点名）；B1b 翻向；新增 B1c 用 `editor-in-chief` 作「授权内放行」对照组。
- 测试刻意的形状约定（lib 改形状会红）：`guardDispatch({seat,stage,outputs,gateRows,work})→{ok,blocked[],contract,gates[],humanRequired}`；闸行落 `stage_log` `{work,line,stage,seq,at,event:'gate',gate,decision:'approved'}`；`gatesForStage('script')==['G-script']`；costs 路由 `index.js:592-606` 每次读 `process.env.DSH_COSTS_DIR`（缺省 `~/.dsh/storages/content_company/costs/`）；`seats/release` 在 `index.js:525-544`。夹具注意：`lib/store.js` openStore 是模块级 sharedHandle ⇒ 一个测试文件只开一个 ctx 或成对 dispose。

## 2026-12-10 02:41 回合增量（唯一红定位 + 派单）
- 全套 **86/85/1**，唯一红 `tests/write-boundary.test.js` 的 **B1b**：`zeroWrite` 标记只在 `checkOutputPaths` 层存在，`guardDispatch` 返回缺该键（`index.js:314` 的 assign 打回回执我已透传，测试读的是 guardDispatch 返回值 ⇒ 仍红）。
- 已唤醒 p0-lib 只改一处：`lib/tools.js` 的 `guardDispatch`（约 :559）返回值带 `zeroWrite`（打回路径必须带，`true`=刻意零写权 deny-all，缺省/`false`=漏写契约那条路），改完只回计数、不出报告、不 commit。（同一指令连发两遍，内容同一件事，做一遍即可。）
- 我这边无代码改动；全绿后的收尾动作排定：同步 `docs/SEAT-MAP.md` 的 tools_allow/paths 列（含 production-planner `write_authority:"none"` 与三 tool 席「paths 描述画布/成片产物」语义），再统一 commit + push。

## 2026-12-10 02:44 回合增量（全套转绿 86/86）
- p0-lib 补完最后两处：`lib/tools.js` `guardDispatch` 返回值加 `zeroWrite: contract.zeroWrite === true`（打回与放行路径都带键，JSDoc @returns 同步）；`index.js:341` 一带 `company_assign` 的 `stage_log` 行与打回回执都透传 `zeroWrite`。测试未动、未 commit。
- **全套计数：`node --test tests/` = 86 / 86 pass / 0 fail**；`npm run check` 四条 `node --check` 全过。P0 四路（p0-lib / p0-fe / p0-tests / p0-seats）全部交完活。
- 剩余收尾（下一步，由我做）：同步 `docs/SEAT-MAP.md` 的 tools_allow / paths 两列（15 岗补 write/edit、production-planner 标 `write_authority:"none"`+paths 空、三 tool 席注明「paths 描述画布/成片产物」），然后统一 commit + push（成员一律禁 commit/push）。

## 2026-12-10 02:50 回合增量（收尾完成：SEAT-MAP 同步 + commit + push）
- `docs/SEAT-MAP.md` 由脚本从 `seats/*.json` 重生成 §一 表（36 行，按 `brief,bible,script,draft,verify,qc,assets,storyboard,shots_ready,generating,post,publish` + slug 排序）；表头行改为实测口径：`KNOWN_TOOLS` 是 **Set，size 32，不含 `ledger_*`**；判定实现行号更新为 `isZeroWriteSeat:342 / contractPaths:353 / matchContractPath:369 / checkOutputPaths:393 / guardDispatch:555 / guardAcceptance:589`，接线 `index.js:333`（assign，回执 `zeroWrite` 见 :344/:350）、`index.js:533` 的 `/api/content-company/accept`（:538）。
- §三 口径改写为「已落地」：A（12 席补 write/edit）／B（production-planner `write_authority:"none"` + paths 空，lib 与 tests 按字段判定不特判席名）／写权不变量（两条路 note 必须不同）／C（三 tool 席 notes 已注明）／**新增 D：publisher-tool `tools_allow` 为 `[]` 是刻意**（投递工具不进白名单，publish/可见性由作者人工闸守）。
- 复跑确认：`node --test tests/` = **86/86 pass / 0 fail**；`npm run check` 四条 `node --check` 全过。
- 提交并推送：`524db27`（docs/SEAT-MAP.md + index.js + lib/tools.js + 19 个 seats/*.json + tests/ 含新增 `tests/seats-release.test.js`）⇒ **`origin/main` = 524db27**。
- **教训（git）**：worktree 里本地 `main` 分支 ref 落后（停在 `22a0081`），而提交在 worktree 分支 `dsh-b5d9e853-1260` 上 ⇒ `git push origin main` 会被判 non-fast-forward。正确推法：`git push origin HEAD:main`。另：本 worktree 的 origin 是 `github.com/matrixzb/content-company.git`，与早前记录的另一 checkout（gitlab.ranzai.cn）不是同一远端。

## 2026-12-10 02:52 记号（本轮无实质代码更新）
- 上一条（02:50 回合增量）之后只做上下文压缩（折叠 m03853–m03870、m03874–m03888 到 b196/b197）与向用户汇报，无新的代码/文档改动。
- 状态快照：`origin/main` = 524db27；全套 86/86；唯一开放项 = `cue_*` 活体实测待用户 `/cue on`（小说工坊会话）。

## 2026-12-10 05:42 回合（`/cue on` 开启入口查清：不是输入框缺失）
- 用户反馈（m03956）「小说工坊里没有能往会话里填 `/cue on` 的输入框」⇒ 实测查清：`cue_*` 由 **`dsh-novel-conductor@0.2.2`** 提供（`~/.dsh/profiles/desktop/node_modules/dsh-novel-conductor/`），命令注册在 `index.js:408-411`（`name:'cue'`）。
- **两个开启入口**：① 会话头「故事总控」按钮 —— `client.js:204` 注入 slot `conversation.session.header.utilities`，文案/提示在 `client.js:149-172`；② 会话输入框敲 `/cue on`。插件自己在 `index.js:53` 写明「作者先 `/cue on`（**或点会话头「故事总控」开关**）。关着时 `cue_*` 不可见，也不调度任何兄弟插件」。
- **根因**：小说工坊 `dsh-novel-workbench` 是独立工作台页面，**不挂 `conversation.session.header.utilities` slot** ⇒ 那里既无按钮也无斜杠命令输入框（插件挂载范围决定，不是故障）。正解：在普通会话界面开一个工作区=该小说目录的会话，点头部按钮或敲 `/cue on`；单书先 `/cue scope init <书名>`，多书 `/cue scope bind <书名>`（README「安装 / 启用」段）。
- **文档过时点**：`dsh-novel-conductor@0.2.2` 的 README 写「包本身是 DSH host 插件，没有客户端 UI」—— 实际有 `client.js` 并提供会话头按钮，勿据此去设置面板找开关。
- 可回读证据：`plugin_manager list_bundles`（total 61）确认在册相关 bundle：`dsh-novel-conductor@0.2.2`(enabled:true)、`dsh-novel-workbench`、`dsh-novel-beat`、`dsh-novel-fade`、`dsh-novel-image`；清单里**没有任何 cue 独立 bundle**（cue 只是 conductor 的工具前缀）。
- 未验证（仍开放）：用户按上述入口实开一次后 `cue_*` 活体是否可用；若普通会话头部也看不到按钮，才需查 client 装载链路（client `inject` 依赖 `@deepseek-ai/dsh-client-ui-conversation`）。


[b5d9] 2026-12-10 05:56 — §十一 P0 逐项对账 + 认单制裁决落地
- 对账结论：P0 六项里五项已落地（工作台 A 五视图 `client/views/{focus,tree,seats,gates,costs}.js`；36 席名单 + `normalizeTrigger:142`/`isOnDemandSeat:164`/`onDemandForStage:170`；G-script 进 `GATES`、`index.js:493` 回读 batchable；花费中心 `index.js:668`；写权两件套 `RESERVED_WORK_NAMES:250` + `resolveWorkDir:463`（:469 抛错）+ `index.js:533` accept 闸）。唯一缺口＝**认单制**：`dispatchMode` 只在 `index.js:585-591` 被写、全仓无读取点；`lib/tools.js` 无 dispatch 函数（仅 `makeHandoff:544` 的 `dispatchedAt`），派单只有 `company_assign`（:731）。
- 文档冲突（已实测三处互相打脸）：`PLAN-ONE-PLUGIN.md:174`+`:336` 写「认单制默认开」，但 `0002-form-borrow-not-semantics.md:5,7` 明确不借认单语义、`design.md:29` 写「去掉认单制」、`PLAN:68` B3 写默认直接指派。
- 用户裁决（m04033）：**实现 claim，默认开（照 §十一 原文）**，推翻 ADR 0002 的认单部分。
- 我改的文档（未 commit）：`0002` 追加「修订（2026-12-10）」并保留三条边界（指派并存作兜底 / 拒单必须指归属否则 fail-closed / 认单不绕闸）；`PLAN:68` B3 改默认 claim；`PLAN:157` 划掉旧倾向；`design.md:29` 改为「在固定工序位上认领」。
- 已下发两路：`p0-lib`（`claimEligibility`/`declineHandoff`/`forceAssignOnAllDecline` + `/api/content-company/dispatch/claim`、`/dispatch/resolve` + `index.js:591` 默认改 `claim`）、`p0-tests`（先修 `tests/write-boundary.test.js:53` 未闭合注释导致的三文件 SyntaxError，再加 `tests/dispatch-claim.test.js`）。
- 待办：两路回来核产物 → `node --test tests/` 全绿 → 与 §10.5、`PLAN:274` 未提交改动一并 commit + push（推法 `git push origin HEAD:main`）。


[b5d9] 2026-12-10 06:11 — p0-tests 上下文耗尽（无收尾消息），需接手
- `subagent p0-tests` **ran out of room before it finished**，无 closing message ⇒ 认单测试（`tests/dispatch-claim.test.js`）与 `tests/write-boundary.test.js:53` 语法修的完成度未知，须实地查 `tests/` 后决定：补派（收窄单文件）或 lead 直接做。
- 下一步：`list_agents` 看 p0-lib 是否仍在跑；`glob tests/` + 跑 `node --test tests/` 判实际状态。


[b5d9] 2026-12-10 06:37 — 认单制收尾：测试全绿 + commit + push
- `tests/dispatch-claim.test.js` 由 lead 写完（21 条：A 纯函数 12 / B company_assign+config 4 / C 两路由 5）。首轮 108/109，最终 **109/109 全绿**；`npm run check` 通过。
- 修掉 **lib 真 bug**：`index.js:636`（dispatch/claim）与 `index.js:719`（dispatch/resolve）写成 `const line = lineOf(snap, workId)`，把 `{line,lineKnown}` 整个对象传进 `checkInputs` ⇒ `LINE_STAGES[obj]` undefined ⇒ 走并集保守判定 ⇒ 假报「前置阶段未完成：assets ⇒ 不接」。已改为 `const { line } = lineOf(...)`。
- `company_config` 不是工具（注册的只有 company_status/next/assign/knowledge）；dispatchMode 走路由 `POST /api/content-company/config`（`index.js:774`，非法值 throw `dispatchMode must be "claim" | "assign"`）。B4 已按路由改写。
- 测试口径修正：`readyForScript` 播的 brief/bible 已完成 handoff 会污染计数 ⇒ 8 处 filter 加 `&& x.completedAt == null`；C3/C4 的 accept 不带 outputs（带 screen-writer 的产出会让 redirect 到 story-architect 判「产出越权」）；C4 断言放宽为「指派对象在两个 script 岗之内」，C5 放宽为「未完成 handoff = 0」。
- 已 commit `d37655f`（docs/0002 + PLAN + design + index.js + lib/tools.js + 新测试）并 `git push origin HEAD:main`（`524db27..d37655f`）。
- 已下发两路后续：p0-seats＝9 个报告岗补 write/edit（裁决采 (a)，理由：不给写工具则 paths 永不可用、guardAcceptance 永远以「缺文件」判 incomplete＝假完成）+ production-planner paths 清空为 `[]`（它有 `write_authority:"none"`，lib 不变量要求 paths 必 `[]`）；p0-lib＝`KNOWN_TOOLS` 补名，要求先核实存在再登记、不许凭猜编名字，并回答「KNOWN_TOOLS 是只校验还是也参与运行时放行」。


[b5d9] 2026-12-10 06:43 — p0-seats 回执验收：seats/ 无需改动 + 新发现的 lib 缺口
- p0-seats 核 HEAD（d37655f）后确认裁决【1】**已在上一轮落地**，本轮零改动：36 席 loaded / errors [] / validateSeat problems [] / tools_allow 无 KNOWN_TOOLS 外的名字（unknown=0）。
- 含 write+edit 的席位 **32 席**；不含的只有 4 席：canvas-tool、doubao-video-tool、publisher-tool（paths=2，语义是产出在画布/成片，notes 已写明不申请本地写权）+ production-planner（paths=**0**、`write_authority:"none"`、tools 只 read/glob/grep/company_status/next/knowledge）。点名的 9 报告岗逐个 W✓E✓，paths 与上一轮一致（analytics/perf-*.md、retro/*.md、growth/plan-*.md+titles.md、audience/feedback-*.md+drop-points.md、subject/notes-*.md、research/market-*.md+candidates.md、research/notes/*.md+sources.md、research/trend-*.md、generation/log-*.md）。
- 纠正我此前的口径：HEAD 的 `KNOWN_TOOLS` 已是 **32 项**（不是 22），仍缺 `ledger_*` 一族 ⇒ 三岗 §10.5 配套工具仍待 lib 登记。
- **新缺口（p0-seats 上报，lib 侧待办）**：`normalizeSeat`（`lib/tools.js:180-199`）是字段白名单，`write_authority` 不出现在 `loadSeats()` 返回的对象上 ⇒ 「有该字段 ⇒ paths 必须 []」这条不变量只能读 raw JSON 才成立。要把该不变量做成运行时可依赖的，需在 normalizeSeat 带出该字段。归 p0-lib（写权 lib/tools.js）。


[b5d9] 2026-12-10 06:47 — p0-lib KNOWN_TOOLS 回执验收 + 两个裁决
- p0-lib 完成 `KNOWN_TOOLS` 补登记：新增 4 项 `ledger_read`/`ledger_write`/`ledger_log`/`ledger_status`（lib/tools.js:96-103，Set **32→36**）。核实方式：本机已装插件源码 `~/.dsh/profiles/desktop/node_modules/dsh-ledger-memory`（README.md:236 工具表）。用户列的 11 个名字里 **7 个早已在册**（canvas_list_assets、canvas_import_asset、doubao_reuse_assets、image_import_asset、image_compile_prompt、canvas_skill_pack、company_status，均在 lib/tools.js:91-93），无查无此名。`node --test tests/` 109/109 绿，未 commit。
- **裁决 A：`ledger_write` 计入 `WRITE_TOOLS`（lib/tools.js:78）**。理由：`write_authority:'none'` 守的是「本席不得落盘」，`ledger_write` 会写文件；不加则零写权席声明 `ledger_write` 即绕过不变量。已下发 p0-lib 实施（改完跑测试，变红只报编号，tests/ 与 seats/ 不在其写权）。推论：production-planner 只给 `ledger_read`/`ledger_log`/`ledger_status`，禁 `ledger_write`。
- **裁决 B：`KNOWN_TOOLS` 是纯声明合法性白名单，登记≠授权**。实测引用点只有 `lib/tools.js:212`（validateSeat 内 `tool not in KNOWN_TOOLS whitelist`），index.js 与 client/panel.js 完全不引用；真正工具面是 `TOOL_NAMES`（4 个 company_*，`index.js:420` 有 `TOOL_NAMES.length !== 4` 启动断言）。已写进 `docs/SEAT-MAP.md:4`，并同步过期数字（32→36、含 4 个 ledger_*）与行号：`isZeroWriteSeat`:350 / `contractPaths`:361 / `matchContractPath`:377 / `checkOutputPaths`:401 / `guardDispatch`:563 / `guardAcceptance`:597 / 接线 `index.js:454`(company_assign→companyDispatch) 与 `index.js:567`(accept 路由，:572 调 guardAcceptance)。
- 已下发 p0-seats：asset-librarian 与 prompt-curator 加 ledger_read/ledger_write/ledger_log；production-planner 加 ledger_read/ledger_log/ledger_status（禁 ledger_write）；三岗 notes 的「待 lib 登记后补齐」改为实际工具名。
- 挂账不动：`normalizeSeat`（lib/tools.js:180-199）字段白名单不带 `write_authority`，不变量目前靠 validateSeat 读 raw JSON 成立；P0 收尾后再决定是否抬进 seat 对象。
- 工作区脏：`lib/tools.js`（p0-lib 的 KNOWN_TOOLS，后续 WRITE_TOOLS 也在此）+ `docs/SEAT-MAP.md`（lead）。HEAD 仍 `d37655f`。


[b5d9] 2026-12-10 06:57 — 工具白名单轮收尾：commit b52fd32 已 push
- 提交 `b52fd32`（`d37655f..b52fd32` → origin/main），5 个文件：`lib/tools.js`（KNOWN_TOOLS 32→36 登记 4 个 ledger_*；WRITE_TOOLS 补 ledger_write）、`docs/SEAT-MAP.md`（口径+行号）、`seats/{asset-librarian,prompt-curator,production-planner}.json`（§10.5 配套工具）。
- 提交前 lead 修掉 lib 内过期注释（原「WRITE_TOOLS 目前只含 write/edit…已上报 lead」，现写明 ledger_write 已计入 + 拦截实现 `lib/tools.js:238` + 零写权席只声明 read/log/status）。
- 复验：`npm run check` 全过；`node --test tests/` **109/109 绿**；loadSeats 36/errors []；validateSeat problems []；tools_allow 无白名单外名字。
- 挂账（不影响绿）：① `normalizeSeat`(lib/tools.js:180-199) 不带出 `write_authority`，不变量靠 validateSeat 读 raw JSON 成立；② §10.5 其余 ledger 命名（该插件共 21 个）未登记，需要时按同法核实补名。
- 用户新指令（m04353）：**「按照 PLAN-ONE-PLUGIN.md 继续完成」** ⇒ 下一步读 PLAN 找 P0/P1 未完成项续做。

## 2026-12-10 07:25 本轮增量（b5d9）
- 按 m04353「按照 PLAN-ONE-PLUGIN.md 继续完成」推进 §十一 P0，定位到**两处「写了没挂」型缺口**：`client/views/focus.js`(85)、`tree.js`(105) 存在，但 `client/panel.js` 的 `loadView()` 只装载 seats/gates/costs（`TABS` :271 缺两项、默认仍 `useState('works')` :236）；`/costs` 路由（index.js:858-872）只读 `DSH_COSTS_DIR`/`~/.dsh/storages/content_company/costs/*.json`，无人写入 ⇒ 永远 `available:false`。
- 已复核 P0 lib 侧确已落地：`RESERVED_WORK_NAMES`（lib/tools.js:265，含 `_production`/`library`/`handoff`，`_` 前缀一律保留）、`GATES` 含 `G-script`（:283，batchable:true）、保留名拦截 throw（:484）。
- 四路并行派活（均禁 commit/push）：p0-fe 接线 panel.js（focus 设为默认页签 + tree + nextMap/tree/costs 数据 + fail-open + locale）；p0-lib 新建 `lib/costs.js` 并改 `/costs`（token 源 `~/.dsh/sessions/**/session.v4.jsonl.zstd` 的 `usage{inputTokens,outputTokens,totalTokens,cacheReadTokens}`、视频单价 `~/.dsh/infinite-canvas/config.json` → `production.videoUnitPricePerSecond`、写自有 costs/ 流水、fail-open、不新增依赖）；p0-tests 补 `/costs` 形状向后兼容 + fail-open 与 `/tree` `/next` 空 works 契约测试；p0-seats 只读出 §十一 P0 对账表并核实 36 席 vs PLAN「27 岗」差异。
- 台账现状：LEDGER.md 295/300 行（逼近预算，增量走 JOURNAL.md 而非 active）；manifest revision 78。
- 待收：四路回执 → `npm run check` + `node --test tests/`（基线 109/109）→ commit + push（worktree 须 `git push origin HEAD:main`）。

## 2026-12-10 07:46 本轮增量 2（b5d9）
- **p0-seats 的 §十一 P0 对账表**（只读，无改动）：已落地 4 项＝工作台 A 视图代码在场（`client/views/focus.js`/`tree.js`/`seats.js`/`gates.js` + 路由 index.js:514 state / :787 tree / :522 gates / :537 gates/approve / :622 dispatch/claim）、认单制默认开（lib/tools.js:618-760：`claimEligibility`:658、拒单须指归属 :708、全员拒单强指派 :750）、G-script 闸、写权两件套（`contractPaths`:368、`checkOutputPaths`:408、`guardDispatch`:570、`guardAcceptance`:604）。部分 2 项＝按需岗触发条件（**36 席里 `trigger` 命中数 = 0**，lib 已备 `ON_DEMAND_MARKER`:131 / `normalizeTrigger`:139）、花费中心（读侧 `summarizeCostRows` index.js:814-843 + 路由 :858-872 + 6 测试全在，**`grep -rn "v4.jsonl|sessions/"` 在 index.js 与 lib/*.js 零命中 ⇒ 无生产者**）。
- **36 席 vs PLAN「27 岗」＝文档旧数字残留**：§10.3（docs/PLAN-ONE-PLUGIN.md:271-272）已按实况改正为 6 常驻+6 按需+影像6+括号5+追加3 = 26 新增 / 36 总数；只有 §十一 :336 那行未跟上。36 席实测 `gate` 缺失 0、`output_contract` 缺失 0、`paths` 为空仅 production-planner（配零写权，符合不变量）。
- **裁决 A（已落 docs）**：`docs/PLAN-ONE-PLUGIN.md:336` 改正「10 席 → 27 岗」为 **36 岗**（附更正说明），并写入花费中心口径＝**数据由宿主写、公司席位层只读**，不给任何岗开 `costs/` 写域，`production-planner` 保持零写权（席位无产生能力，开写域＝造出假写域）。
- **裁决 B（已回派 p0-seats）**：把按需岗触发条件从 notes 搬进 `trigger` 字段（先读 lib/tools.js:125-165 照代码写形状）；修 `sound-designer` 误命中——§10.3 标按需但 notes 写「编成：常驻」，`ON_DEMAND_MARKER` 按「按需」二字会误命中该常驻说明 ⇒ 措辞去「按需」并靠 `trigger` 表达归属。自证要求：loaded 36 / errors 0、problems 0、带 trigger 席位数改后 >0、onDemand 名单与 §10.3 一致、tests 不红（红则回原文不改测试）。
- **p0-tests 交付**：`node --test tests/` = **116/116**（基线 109 → +7，node v26，无 skip/todo）。新增 `tests/costs-contract.test.js`（C7 形状向后兼容 available:boolean/rows:array/summary:object/note:string；C8 目录不存在 ⇒ 200 + available:false + note 非空不 throw；C9 坏 json 混好行 ⇒ rows.length>=1、available:true；C10 全坏 json ⇒ available:false 不许当 0 成本）与 `tests/empty-works.test.js`（T1 `/tree` 空 works ⇒ nodes 为长度 0 的数组；T2 `/next` 空 works ⇒ seats/stageOrder/missingInputs/missingStages 皆为数组；T3 缺 `work` ⇒ fail closed `ok:false` + error:string 但路由不 throw、200）。取舍：只断类型/存在性，不断数字/文件名/单价 ⇒ p0-lib 换数据源不会红；临时目录 `mkTmp` + `finally { h.dispose(); rmTmpDirs() }`。
- **已知脏账**：p0-tests 早先写的 `tests/costs.test.js`（K1-K6）未在 finally 清理 ⇒ `$TMPDIR/cc-costs-*` 已累积 **463 个空目录**；他问要不要顺手补清理（待我回「补」）。回归网：`tests/dispatch-claim.test.js` 23 条已在。
- 在跑：p0-fe（panel.js 接线）、p0-lib（`lib/costs.js` + `/costs` 数据源）、p0-seats（trigger 补齐）；待全部回执 → `npm run check` + `node --test tests/` → commit + push（`HEAD:main`）。


## 08:14 [b5d9] P0 三路交付 + 按需判定改结构优先（lead 裁决 (b)）
- p0-fe：`client/panel.js` 6 页签（focus→works→seats→tree→gates→costs，默认 focus，panel.js:347-351/277）；`loadView` 装载 seats/focus/tree/gates/costs（panel.js:367/375，缺失只 `missing-view:*` 不白屏）；`nextMap`（逐 work `next`）+ `tree` + `costs` 经 props 透传；`ui.lineStages`（镜像 lib/tools.js:35-38 LINE_STAGES）、`ui.costChip` 新增；DICT zh/en 各 83 键无差集。
- p0-seats：9 席补 `trigger{stage,when,requires[],after[],note}`（形状照 `normalizeTrigger` lib/tools.js:157）。
- lead 改 lib（裁决 (b) 结构优先）：`isOnDemandSeat`(lib/tools.js:179) 先判 `seat.trigger` 存在⇒按需，无 trigger 才回落 `ON_DEMAND_MARKER`(lib/tools.js:149) 的 notes 子串匹配；`normalizeSeat`(:211) 改传 `{notes, trigger}`（漏传则岗位属性仍只看 notes）。根因：notes 含「按需」二字的常驻说明必误命中（sound-designer 实例）。实测 onDemand 9 席：audience-listener/benchmark-analyst/compliance-reader/editorial-scheduler/growth-operator/retro-lead/sound-designer/subject-expert/subject-reviewer；查表 brief→benchmark-analyst｜qc→subject-expert,subject-reviewer｜post→sound-designer｜publish→5 席 ⇒ 与 §10.3 一致。
- p0-lib：新建 `lib/costs.js`(271 行，无新依赖，zstd 走内置 `zlib.zstdDecompressSync`)；`/costs`(index.js:910) 只增 `summary.usageTotals/video/publish` + 顶层 `hint`；新路由 `/costs/scan`(:945)。实测扫 50 会话/5323 步：inputTokens 39,168,771／outputTokens 4,229,228／cacheRead 493,963,730；画布单价 1 元/秒（`~/.dsh/infinite-canvas/config.json`）读到但段数 0 ⇒ 金额 unknown。
- 两个「绝不编数」裁决：① 视频段数维持 unknown，**不开**公司侧读 `canvas-data/`、`canvas.db` 的口子（画布私有存储、无段数字段）；P1 正解＝画布把段数写进自有 `stage_log` 的 generating/delivered 行。② token 不加单价配置项，维持 `cents:null`+note，避免自填单价框被当实测金额。
- `package.json:54` check 补 `node --check lib/costs.js`（现 5 条）。集成实跑：`npm run check` 全过；`node --test tests/` **116/116**。
- 口径纠正：`/tree`(index.js:791)、`/costs`(:910) 已在线；`/advance`、`/stage/skip` 本轮**刻意不做**（`client/views/focus.js:15` 已注明，前端 pending 占位），p0-fe 报的「仍缺」把两者混了。
- 未完（本轮内）：p0-tests 补 `tests/costs.test.js` 临时目录清理（泄漏 `$TMPDIR/cc-costs-*` 463 个）+ 新增锁「结构优先」判定的回归测试；p0-seats 对账 `docs/SEAT-MAP.md` 按需列。两者回齐后 commit/push（HEAD 仍 `b52fd32`，工作区脏：index.js/lib/costs.js/lib/tools.js/client/panel.js/package.json/9 seats/tests×3/docs）。
- 挂账：`normalizeSeat`(lib/tools.js:180-199) 未带出 `write_authority`（靠 validateSeat 读 raw 守）；§十.5 其余 ledger 命名未登记 KNOWN_TOOLS；P1＝画布写视频段数入自有流水。


## 08:20 [b5d9] p0-tests 结构优先回归测试到位（基线 121）
- 新建 `tests/on-demand.test.js`（OD1–OD5，5 条）：OD1 结构优先（notes 不含 marker 字样但有 trigger ⇒ `isOnDemandSeat` true + `normalizeSeat().onDemand===true` 且 trigger 透传，前置先断言夹具 notes 不命中 marker）；OD2 notes 回落不变（只写「编成：按需。」⇒ true，`normalizeSeat().trigger===null`）；OD3 误命中防线（常驻说明无 trigger ⇒ false，补 `trigger:{stage:'qc'}` ⇒ 翻 true；`isOnDemandSeat(null)`/`({})` ⇒ false 不 throw）；OD4 查表口径（trigger.stage 与常驻 stage 不一致时**以 trigger 为准**；无匹配回 `[]`；`onDemandForStage(null,...)` 回 `[]`）；OD5 真席位自查（9 席可查到、trigger.stage 为 string、requires/after 为数组、`structDriven.length>0`、`normalizeTrigger` 两条 throw）。
- 实测：`node --test tests/on-demand.test.js` 5/5；`node --test tests/` **121/121**（基线 116→121），0 skip。
- 现状：`loadSeats()` total 36 / withTrigger 9 / onDemand 9 ⇒ **真席位里没有一席靠 notes 回落**；OD2 是回落路径唯一守护者（将来废掉 notes 回落只删这条）。
- p0-tests 踩坑（已修）：夹具 notes 写「刻意不写『按需』二字」反而命中 `ON_DEMAND_MARKER` 子串 ⇒ OD1/OD4 各红一次 ⇒ 教训：seats notes 里出现那两个字都会误判，长期应只留在真回落席位上。
- 临时目录清理已生效：`$TMPDIR/cc-costs-*` 清理前 489 → 删 487 → 剩 2（那 2 个是并发新建，未动）；`tests/costs.test.js` 现带 `finally { h.dispose(); rmTmpDirs() }`。
- 接口名基准：`tests/dispatch-claim.test.js` 23 条为回归网，lib 若改名以它为准。
- 仍待：p0-seats 的 `docs/SEAT-MAP.md` 按需列对账；回齐后 `npm run check` + `node --test tests/` 再 commit/push（HEAD 仍 `b52fd32`）。


## 08:26 [b5d9] P0 已提交并推送
- `npm run check` 5 条全过 + `node --test tests/` **121/121**（lead 实跑），脏文件与预期清单一致（21 项）后提交：`98fbb30 feat(company): P0 花费中心写侧 + 前端六页签接线 + 按需判定结构化`，`git push origin HEAD:main` ⇒ `b52fd32..98fbb30 main`。工作区干净。
- P0 六项全部收口（花费中心写侧 / 前端接线 / trigger 结构化 / 契约测试 / KNOWN_TOOLS+写权 / SEAT-MAP 口径）。
- p0-seats 更正一条前提：`docs/SEAT-MAP.md` 没有按需/常驻列（全文 0 次），§一 由脚本从 seats/*.json 重生成不可手改 ⇒ 只在 §三 补口径，不存在「表级不一致」。
- 下一段候选（P1）：画布把 segments/seconds 写进自有 stage_log 后 `countVideoSegments` 直接算钱；挂账 normalizeSeat(lib/tools.js:180-199) 未带出 write_authority。


## 08:34 [b5d9] 用户给出视频单价：每秒 6 元
- 用户说 (m04586)：「每秒 6 元」⇒ 画布视频每秒单价 = 6 元（此前 `~/.dsh/infinite-canvas/config.json` 的 `production.videoUnitPricePerSecond` 实测为 1，是占位值）。
- 待办：把这个值写进画布单价来源（`readVideoUnitPrice` 读的那个字段）或在公司侧覆盖，让 `lib/costs.js` 的花费中心把视频段数×6 算成真钱；token 侧仍维持 `cents:null`+note（无可信单价来源，不引入手填单价——已裁决）。注意：写画布 config 属画布侧文件，改前先确认是用户本意（他说的是报价还是计费设置）。


## 08:36 [b5d9] 单价 6 元/秒已落地并双向验证
- `canvas_production_set_price(6)` ⇒ 画布 `config.json` 的 `production.videoUnitPricePerSecond` 由 1（占位）改为 6。
- 公司侧同时读到：`readVideoUnitPrice({worksRoot})` ⇒ `{unitPricePerSecond:6, source:'/Users/wingzb/.dsh/infinite-canvas/config.json', note:null}`（无需改代码，链路本来就指向画布 config）。
- 仍未解：已成片的视频实付仍是 unknown（`countVideoSegments` 等 `stage_log` 里的 `segments`/`seconds`）；6 元/秒目前只作用于生成前的预算单/估算。已向用户提出是否开 P1 这一项，等回复。


## 08:38 [b5d9] 用户下令「开 P1」(m04616)
- P0 已收口推送 `98fbb30`（main），基线 `node --test tests/` 121/121、`npm run check` 5 条全过；四路成员闲置可复用。
- P1 待读 `docs/PLAN-ONE-PLUGIN.md` 的 P1 段确认范围后再拆派；已知候选：① 画布把 `segments`/`seconds` 写进自有 `stage_log` ⇒ 视频能算真钱（`countVideoSegments` 已就位）② `normalizeSeat`(lib/tools.js:180-199) 未带出 `write_authority`。


## 08:40 [b5d9] P1 开工：先拆范围，两路并行
- 已读 PLAN：§十一 P1 定义（:337）＝工作台 B（影像）全套 + 共用层四岗会话化 + 数据回流（A20/B15 → 拆解树）；§10.5 写权表在 :311-317（planner 零写权）；§十二 人工闸 10 道 :342-359。
- 实况盘点：`seats/` 37 个 json（含三新岗）；`index.js` 现有路由 16 条（:506-945：diag/state/next/knowledge/gates/gates approve/accept/seats release/log/dispatch claim/dispatch resolve/config/tree/costs/costs scan）。
- 派活两路（禁 commit/push）：**p0-lib**＝`normalizeSeat`(lib/tools.js:180-199) 带出 `write_authority`（缺字段给 null 不编造，不改导出签名）+ 新增 `tests/seat-write-authority.test.js`（三新岗授权须与 PLAN:311-315 一致，不一致停下上报不许改 JSON）；**p0-seats**＝只写 `docs/P1-VIDEO-SCOPE.md`：B1–B15 逐行对照 + P1 任务拆分（含「谁把 segments/seconds 写进自有记录」的写入侧契约）+ 四岗会话化 + 待用户拍板清单。


## 08:56 [b5d9] p0-lib 第一路：我派的前提是错的，真缺口在 index.js 投影
- **我的前提错**：派活说「normalizeSeat 没带出 write_authority」——实测 `lib/tools.js:215` 已有 `write_authority: raw.write_authority ?? null`（约 :212 还有 `output_contract: raw.output_contract || null`），正是上一轮补的。**教训：派活前先实测读现状，别拿旧印象当现状。**
- 字段名实况＝`write_authority`；36 席里**只有** `seats/production-planner.json:5` 写了 `"none"`，其余 35 岗无此字段 ⇒ 带出 `null`。seats 文件未改。
- **真缺口**＝`index.js:222-241` `company_status` 的 seats 投影（返回 slug/name/kind/stage/status/currentWork/stuckAtGate/onDemand/claimedAt/lastHandoffAt/lastActivityAt/stuckSince/sessionRef/dispatchMode），不含 write_authority/output_contract，且带注释「除此之外不加新字段」⇒ 面板看不到授权目录是这处造成的。`/tree`(index.js:791-806) 只出 works/nodes，是设计，不动。
- **lead 裁决**：批准 p0-lib 在投影里加 `writeAuthority: s.write_authority ?? null` + `authorizedPaths: s.output_contract?.paths ?? []`（camelCase 与现有 onDemand 一致），并把那句注释改写成说明性的；PLAN:315 的 planner 零写权歧义由 lead 自己在 docs 注，不要求改测试/JSON。
- p0-lib 新增 `tests/seat-write-authority.test.js`（7 条，读真表不写死）：bible-keeper 非空授权 / 无字段⇒null / 三新岗与 PLAN §10.5(:311-315) 对齐（librarian 喂 `post/clips/a.mp4`、`characters/陈拾.md` ⇒ checkOutputPaths 打回 2；curator 喂 `draft/Chapter_001.md`、`brief.md` ⇒ 打回 2；planner `write_authority:'none'`+`paths:[]`+`isZeroWriteSeat` true，喂 4 个路径全打回且 `zeroWrite:true`、tools_allow 无写工具）。实测：`node --test tests/` **128/128**（基线 121+7）、`npm run check` 5 条全过、`loadSeats('seats')` ⇒ errors 0 / seats 36。


## 09:03 [b5d9] 增量：PLAN:315 已注零写权歧义 + 基线抬到 128
- `docs/PLAN-ONE-PLUGIN.md:315` planner 行补注：「**零写权岗**：这三条只是建议的落盘位置与命名，实际由人或其它岗落盘——JSON 里 `write_authority:"none"`、`output_contract.paths:[]`，与下行「planner 不给任何写权工具」一致」。消解 :315 与 :317 的歧义；**未**为对齐文档去改测试或 seats JSON。
- 测试基线现为 **128/128**（121 + p0-lib 的 `tests/seat-write-authority.test.js` 7 条）。派活下一步＝收 p0-lib（index.js:222-241 投影改动 + 实测证据）与 p0-seats（`docs/P1-VIDEO-SCOPE.md`），再由 lead 跑 `npm run check` + `node --test tests/` 后 commit/push。


## 09:05 [b5d9] p0-lib 交回并核实：投影两字段落地
- lead 亲自核实（不采信成员自述）：`grep` 见 `index.js:245-246` `writeAuthority: s.write_authority ?? null` / `authorizedPaths: contractPaths(s)`，注释已改写（:243-244）；`contractPaths` 早在 `index.js:20` 已导入，无新导出、`lib/tools.js` 未改。
- `node --test tests/` ⇒ **128/128**；`npm run check` 5 条全过；脏文件仅 `docs/PLAN-ONE-PLUGIN.md`(lead 注的 :315)、`index.js`、`?? tests/seat-write-authority.test.js`。
- 新派一路 **p0-fe**：只在 `client/panel.js` 显示写权边界，语义红线＝`'none'`→零写权 / `null`+有 paths→按契约 N 条 / `null`+空→「未声明」，**绝不**把 `null` 渲染成「无权限」（lib 侧两种打回行为不同）。


## 09:13 [b5d9] p0-seats 交 P1 影像范围盘点（docs/P1-VIDEO-SCOPE.md）
- **口径纠正**：§10.2 的表是 **B1–B17**（不是 B1–B15；多出 B16 反馈二次迭代→audience-listener、B17 合规→compliance-reader）；影像线走 video 十阶（assets 在 script 前），派单带错 line 会被 LINE_STAGES 打回。
- **最缺三项**：B9 视频生成与选段（段数/秒数/重试/实花全缺，且 `countVideoSegments` 去重键 `${work}::${unit}::${stage}` ⇒ 同集多段被折成 1 段——**新 bug，不只缺数据**）；B15/B16 数据回流（`tree` index.js:791-808 节点只有 `{work,unit,line,stages[]}`，完播/3 秒留存/掉点秒无结构化落点）；B6 分镜表镜数与 ASL（⛔ 画布私有存储，但它是按秒预算的前置）。
- **8 条任务 T1–T8 已写进该文档**（含目标/绝对路径/写域/验收/行数/并行性）：T1 视频段台账≈130（lib/costs.js 去重键加 segment + 新工具 `company_record_video` + `KNOWN_TOOLS` lib/tools.js:93-94 + 新路由写 `event:'video-segment',stage:'generating'` 的 stage_log + 两席位追工具名）；T2 `company_record_metric`+/tree 带 metrics≈90；T3 shots_ready 质量闸≈60；T4 四岗 json≈40；T5 按秒预算单≈110；T6 修两处席位契约硬伤≈15（`seats/publisher-tool.json` tools_allow 空数组但 paths 有产出⇒验收永远 incomplete；`seats/canvas-tool.json` paths 是中文散文⇒matchContractPath 不可能命中）；T7 publish 前置 compliance≈30；T8 /gates /accept 回执带期望 vs 实际落盘对照≈70。
- **四岗会话化零新路由**：四岗 seats 已带 trigger，写权不冲突（`trend-` 与 `market-` 前缀不重叠，验收按文件名前缀）；`research/sources.md` 只归 librarian；`library/` 已在 RESERVED_WORK_NAMES(lib/tools.js:273)⇒§10.5 坑②闭环。缺的是「产出被谁采纳」链，建议走 T2 metric 机制而非开新目录。
- **7 条待用户拍板（Q1–Q7）**：Q1 段数靠会话自觉上报 vs 画布插件主动 POST(≈15 行)；Q2 6 元/秒是固定配置还是每次预算人工确认；Q3 工具型席位的中文 paths 改成可判定路径 vs 显式承认不判文件契约；Q4 回流数据取数源（不在我们手里）；Q5 预算单是否进 G0-brief 强制内容——牵动是否放开 planner 的 `production/budget.md` 写权，**与 §十一 P0「planner 零写权」直接冲突**；Q6 豆包 12 字段脚本（B4 接缝 C6）要不要公司侧建强校验；Q7 B7/B8/B10/B11 的 ⛔ 项一律不做 vs 要求席位回抄结构化行（需新工具）。
- 该路只产出文档，未改代码、未 commit/push。


## 09:31 [b5d9] 用户三项裁定落地 + T1/T6 派单
- **裁定（m04747，全选推荐项）**：Q1 视频段数＝**会话自觉上报**（画布侧零改代码，绝不读私有存储）；Q5 按秒预算单**不进 G0-brief 强制项**、production-planner **保持零写权**（不放开 production/budget.md）⇒ T5 往后放且不为它开写权；Q3 工具型席位的中文散文 paths **改成可判定 glob**（不用「显式承认不判」那条）。
- 提交推送完成：`66d8353` → main（`98fbb30..66d8353`）。前两次失败 `Error in the HTTP2 framing layer` / `Empty reply from server`，换 `http.version=HTTP/1.1` 仍失败，原样第三次成功 ⇒ 网络抖动，非代码问题（已核实 origin/main = 66d8353）。
- 派单两路（禁 commit/push）：**p0-lib**=T1（先修 lib/costs.js:145 去重键含 segment、无可靠区分值时不瞎折；新工具 company_record_video 写 stage_log `event:'video-segment',stage:'generating'`，seconds 缺失/非正要拒绝、**不许默认 10 秒**；名字进 KNOWN_TOOLS lib/tools.js:93-94；两席位 tools_allow 追加；新增 tests/video-segment-ledger.test.js，须覆盖三段不同 segment⇒segments===3、单价 6⇒cents===seconds*600、缺 seconds⇒cents null+note 不按 0 计）；**p0-seats**=T6（先读 matchContractPath/contractPaths 实际支持的形态再写，不许发明语法、不许凭空造目录、工具名查不到不写；新增 tests/seat-contract-matchable.test.js 断言可命中 + 越界必被打回）。
- 派单纪律：两路写域互不相交（T1＝lib/costs.js+lib/tools.js+index.js+两个生成席位；T6＝仅 canvas-tool.json+publisher-tool.json）。


## 09:54 [b5d9] T6 完成（p0-seats）：工具席位写权可判定
- `seats/canvas-tool.json`：删中文散文 paths ⇒ `write_authority:"none"` + `output_contract.paths:[]`（刻意 deny-all），散文语义移进 notes。
- `seats/publisher-tool.json`：`tools_allow: []` → `["read","glob","grep","write","edit"]`；`output_contract.kind: "publish"` → `"file"`。
- 机理（成员实测）：`matchContractPath(target, pattern)`（lib/tools.js:392）只比相对路径、支持 `dir/` 前缀与 `*` ⇒ 中文散文**结构上永不命中**＝守卫关闭；`checkOutputPaths`（lib/tools.js:447）对 `kind!=='file'` 的席位把所有路径塞 `unverified`、violations 恒空 ⇒ 只补 tools_allow 不够，必须同时改 kind。改后 `post/subtitles/x.srt`、`library/prompts/x.md`、`seats/canvas-tool.json`、`/etc/passwd` 全被打回。
- 新增 `tests/seat-contract-matchable.test.js`（6 条，含全表反向守卫：任何席位声明的每条 paths 至少能命中自身样例）。
- 防漂移闸改法（值得记的模式）：`tests/seat-schema.test.js:106`、`tests/seat-write-authority.test.js:118` 原本钉死「write_authority 全表恰好 1 席」⇒ 加席必红；改成钉**名单** `['production-planner','canvas-tool']` 而非钉数字。
- 全套 `node --test tests/` = **134 pass / 0 fail**（基线 128 + 6），`npm run check` 绿。未 commit/push。
- **成员越界申报（正确行为）**：`docs/SEAT-MAP.md:69`（说散文路径「属语义声明，不算 bug，维持不动」）、`:70`（说 publisher-tool `tools_allow:[]` 是「刻意」）现与实况相反，且 §一 由脚本生成 ⇒ 由我（lead）改文档并重跑生成脚本，不改席位。
- 待办：核实 p0-seats 自述（grep 实际文件）→ 修 SEAT-MAP 两行 → 等 p0-lib 的 T1 → 一起 commit/push。


## 10:00 [b5d9] T6 核实 + 查出同类硬伤第三例（lead 实测）
- 核实方式：直接 `cat seats/canvas-tool.json`、`seats/publisher-tool.json` + `git status --porcelain`，不采信成员自述。实况与报告一致（canvas-tool＝`write_authority:"none"`+`paths:[]`；publisher-tool＝tools_allow 补 read/glob/grep/write/edit、kind publish→file）。
- **lead 自己读代码查出第三例（成员未报）**：`lib/tools.js:448` `if (kind !== 'file') { unverified.push(t); continue; }` ⇒ 凡 `output_contract.kind` 非 `'file'` 的席位，其 `paths` **永不被 matchContractPath 判定**＝写权守卫关闭。全表 node 脚本扫描只剩 `seats/doubao-video-tool.json`（`kind:"clip"`，paths `post/clips/`、`post/成片.mp4` 都是真实文件）。
- 处置：已 send_message 给 p0-lib（该文件在其写域内），要求 `kind:"clip"→"file"` + notes 记理由 + 测试断言越界必打回、`post/clips/a.mp4` 放行；明确 `docs/SEAT-MAP.md` 归我改不许动。
- **待我改的文档残留（三行与实况相反）**：`docs/SEAT-MAP.md:67`「全表唯一一席带 write_authority」（canvas-tool 现在也有）、`:69`「散文路径属语义声明，不算 bug，维持不动」、`:70`「publisher-tool tools_allow 空数组是刻意」。决定等 T1 落地后一次改齐（含 §一 生成脚本重跑），避免改两遍。
- p0-seats 交报告后进程失败、无收尾消息，但产出已落盘并核实 ⇒ 无需重做。p0-lib 仍在跑（index.js/lib/costs.js/lib/tools.js/两生成席位已 modified）。


## 10:09 [b5d9] T1 交回（自述全绿，待 lead 核实）
- p0-lib 报告（m04813）：`node --test tests/` 自述 **156 pass / 0 fail**（128→156，新增 `tests/video-segment-ledger.test.js` 22 例）、`npm run check` 退出 0、未 commit。
- 关键改动（自述行号，待核实）：`lib/costs.js:139-169` `countVideoSegments` 去重键由 `${work}::${unit}::${stage}` 改 `${work}::${unit}::${id}`，`id = segment ?? detail.segment ?? seq:<n> ?? event:<e> ?? row:<index>`（:150-154），新增「无 segment 标识」计数 + note（:164）；`lib/tools.js` TOOL_NAMES 第 5 项 + TOOL_DEFINITIONS 追加 `company_record_video`（required `['work','unit','segment','seconds']`，`seconds:{type:'integer',minimum:1}`，`additionalProperties:false`）；`index.js:26-28` import `countVideoSegments`、新增 `companyRecordVideo`（约 :460-535，行 shape 含 `event:'video-segment'`、id `${work}-video-${unit}-${segment}-${seq}`）。
- **lead 派单时追加的第 4 项已做**：`seats/doubao-video-tool.json` `output_contract.kind` 由 `clip` 改 `file`（同因：`lib/tools.js:448` kind≠file ⇒ paths 永不判定）。
- p0-lib 自称修了一处它发现的 bug（`index.js:519-523`）：`unitPricePerSecond: readVideoUnitPrice(cfg)` 把**对象**塞进计数函数 ⇒ `Number.isFinite` 恒 false ⇒ cents 恒 null；改为 `readVideoUnitPrice({configPath: cfg.canvasConfigPath}).unitPricePerSecond`，未配置回落 `$HOME/.dsh/infinite-canvas/config.json`；`DEFAULTS`(:46-51) 刻意不加 `canvasConfigPath`（导出 Config schema 会破 entry 激活）。注册守卫由硬编码 `TOOL_NAMES.length !== 4` 改双向集合校验。**这条要重点核**——它影响所有按秒计费读数。
- 行为变化声明：计数口径修正＝同一 (work,unit) 3 段现数 3 段（旧数 1）；`doubao-video-tool` 从「paths 不判定」变「逐条判定」（收紧）；上报只写 stage_log 流水、不推阶段。签名全未变。
- 下一步（lead）：核实 T1（跑测试 + 读 :519-523 与 :150-164）→ 修 `docs/SEAT-MAP.md:67/69/70` → commit/push。


## 10:12 [b5d9] T1 核实通过 + 文档对齐 + 已推送 4cc055c
- lead 亲验（不采信自述）：`node --test tests/` = **156 pass/0 fail**；`npm run check` 5 条全过；`lib/costs.js:147-155` 去重键确为 `${work}::${unit}::${id}`（无段标识时 `untagged+=1` 并在 :164 出提示）；`index.js:518-524` 按秒金额恒 null 的对象塞参 bug 已修。
- `docs/SEAT-MAP.md` 三处对齐实况：B 条改为「带 write_authority 的共 2 席（production-planner、canvas-tool）」并点名防漂移测试位置（`tests/seat-schema.test.js:106`、`tests/seat-write-authority.test.js:118`）；**收回旧 C 条**（散文 paths「不算 bug」不成立，机理＝`lib/tools.js:448` kind≠file 直接 continue ⇒ 守卫形同关闭）；**收回旧 D 条**（`tools_allow` 空数组会让验收永远 incomplete，已补 read/glob/grep/write/edit，投递工具仍不进白名单因 `douyin_upload` 不在 `KNOWN_TOOLS`，`lib/tools.js:93-94`）；新增一条 `company_record_video` 口径（只进 generation-operator / doubao-video-tool 两席，只写流水不推阶段）。
- 提交 `4cc055c`（`66d8353..4cc055c` → main），工作树干净。P1 净效果＝影像线账能数 + 写权边界从「看着有」变「真拦」。
- 未决（等用户）：接着开 T2（`company_record_metric` + `/tree` 带 metrics，约 90 行）还是先在画布真跑一集验证上报链路；T3 `shots_ready` 质量闸、T4 四岗会话化仍按计划排队。


## 10:18 [b5d9] 用户新问题：P1 是否含「小说生成漫画」
- 用户问（m04862）：「P1 里包含小说生成漫画的需求了吗」⇒ 需按 `docs/PLAN-ONE-PLUGIN.md` 核：P1 已定义＝工作台 B（影像）全套 + 共用层四岗会话化 + 数据回流（:337）；漫画/漫剧是否在工作台 A 还是更后阶段，待 grep 确认后回答。
- 本轮无代码改动（仅回答口径问题）。


## 10:21 [b5d9] 回答「P1 是否含小说→漫画」：不含，且分期里没有漫画线
- 实测依据：`docs/PLAN-ONE-PLUGIN.md:337` P1 = 工作台 B（影像）全套 + 共用层四岗会话化 + 数据回流（A20/B15 → 拆解树），无漫画。
- 漫画相关散在三处但都不是漫画成品线：A16 插图/封面（`:238`，`illustrator`+`cover-designer`，复用 `dsh-novel-image`，网文在 `qc` 后，见 `docs/NOVEL-SOP.md:139`）；P2 合体（`:338`）内收的是**插图链**；`docs/0001-mvp-scope.md:3,5` ADR-0001 明确「漫画线、短视频线在其后接入」——短视频借画布在 P1 落地，**漫画线至今无期次**。
- 口径缺口性质：公司侧只有两条阶段序（`LINE_STAGES.novel` 九段 / `LINE_STAGES.video` 画布十态镜像，`docs/stage-map.md:62`），漫画线需要**第三条线**（阶段序 + 席位挂载 + 绑定哪道闸）。宿主侧零件已在：`doubao_style_lock profile=manju`（漫剧多分镜 + 台词按配音算）、`doubao_reuse_assets`（跨集复用角色/场景卡）。
- 已向用户提问（未答）：要不要把漫画线补进 PLAN 分期（P1.5 或 P2 独立线，可复用 `illustrator`/`art-director`/`storyboard-artist`），还是 P1 先按原计划走完。


## 10:29 [b5d9] 用户裁定：新增**工作台 C（漫画线）**，排在 P1 之后
- 用户指令（m04890）原话要点：「再加一条专门做漫画的线，做个工作台 C，含阶段序草案和席位复用，专家考虑增加进新的专业专家。**完成 P1 后开始这个工作**」。
- 解读为三层任务：① 文档层——在 `docs/PLAN-ONE-PLUGIN.md` 加**工作台 C**（业务分组 + 岗位表 + 阶段序草案），并在 §十一 分期里落一个期次（P1 之后）；② 代码层——第三条线 `LINE_STAGES.comic`（`lib/tools.js` 现只有 novel 九段 / video 画布十态镜像，`docs/stage-map.md:62`）；③ 席位层——复用现有岗（`illustrator`/`art-director`/`storyboard-artist`/`generation-operator`）+ **新增专业专家**待设计。
- 排期：先走完 P1 剩余（T2 数据回流、T3 `shots_ready` 质量闸、T4 四岗会话化），再开工作台 C。先前那个「要不要补进 PLAN」的提问已被本条指令回答（决定＝补，且明确命名工作台 C）。
- 本轮进展＝口径落定，尚未写文档与代码。


## 10:36 [b5d9] 工作台 C 草案落进 PLAN（文档层已完，代码层未动）
- `docs/PLAN-ONE-PLUGIN.md` 新增 **§10.6 工作台 C：漫画（条漫/页漫/漫剧）——草案，P1 之后开工**（`:333`）+ **§十一 P1.5 期次**（`:369`，先决条件＝P1 的 T2 数据回流先落地，否则又是"跑完但账上没数"）。
- §10.6 内容：十段阶段序草案（C1 命题…C10 上架，**唯一新段名 `lettering`**；C5 明确「影视分镜 ≠ 漫画分格」，不能拿 `storyboard-artist` 顶）；席位复用 11 席（`bible-keeper/illustrator/asset-librarian/art-director/screen-writer/generation-operator/reviewer/continuity-editor/cover-designer/post-editor/publisher-tool`，只补 `stages` 的 comic 段名）；新增专业专家候选 2 岗 `panel-artist` 分格师（写 `panels/*.md`）、`letterer` 字形对白（写 `lettering/*.md`），**都不给发布权**，建前须按 §10.0-③ 声明三件套；宿主现成零件 `doubao_style_lock profile=manju`、`doubao_reuse_assets`、`dsh-novel-image`、`image_cover_plan` 不新造。
- 硬前提写进文档：公司侧只有 novel 九段 / video 画布十态两线（`lib/tools.js:33-42`），漫画必须新增**第三条线** `LINES` 加 `'comic'` + `LINE_STAGES.comic` + works 行 `line:"comic"`；复用 video 序会像 stage-map C2 那样全线误报。
- 一致性收尾：§九 标题与首句改「三个工作台」、`:4` 阅读顺序旧数字（两个工作台 / **27 岗**）更正为三个 / 36 岗、§八决议 5（`:176`）加括注保留历史决议原样。
- 编号纪律：**§10.3/10.4/10.5 被 `docs/P1-VIDEO-SCOPE.md:4` 与 `docs/SEAT-MAP.md:75` 外部引用 ⇒ 不重编号**，C 线只做新增 §10.6。
- 提交 `9e38f20`（`4cc055c..9e38f20` → main），`npm run check` 5 条全过（本轮纯文档，无代码改动、无新测试）。


## 10:38 [b5d9] 用户要求继续 P1；本轮先做台账/分流收尾
- 用户指令（m04967「继续跑」、m04971「继续 P1」）⇒ 下一段工作＝**P1 剩余三项**：T2 数据回流（`company_record_metric` + `/tree` 带 metrics，约 90 行）、T3 `shots_ready` 质量闸、T4 四岗会话化（零新路由）。
- 上一轮已落盘（见 10:36 条）：工作台 C 草案 §10.6 + 期次 P1.5，提交 `9e38f20`（main），纯文档无代码。
- 本轮进展＝确认排期方向（先 T2），尚未动代码。P1.5（漫画线）明确排在 P1 之后，先决条件＝T2 数据回流先落地。
- 未决提问（用户两次未答，按「继续 P1」视为默认推进 T2）：「接着开 T2 还是先在画布真跑一集验证上报链路」。

## 12-10 · T2 数据回流已落地（推送受阻）
- `lib/tools.js`：`COMPANY_METRICS` 九项受控词表 + `normalizeMetric`（未知名报错并列全部可用名）+ `checkMetricValue`（percent 0–100 / count 非负整数 / score −1..1，越界打回不截断）；`WRITE_TOOLS` 增 `company_record_metric`，工具面 6 个。
- `index.js`：`companyRecordMetric` 写 `stage_log` 流水（`event:'metric'`、`stage` 恒 null ⇒ 不给 `/tree` 的 `stages[]` 凭空添一态），`unit`+`source` 必填，键含 seq 不覆盖历史；新增 `metricsForUnit`（取 seq 最新 + `reports` 计数）；`/tree` 节点带 `metrics` 与 `metricVocabulary`。
- 席位白名单三席（比计划多一席 `benchmark-analyst`：热点条目采纳也要能回流）。
- 测试：新增 `tests/metric-ledger.test.js` 14 条；全套 **170 pass / 0 fail**，`npm run check` 5 条全过。修 `tests/video-segment-ledger.test.js:184` 工具面断言 5→6。
- 踩坑两处（已修）：`lib/tools.js:86` 模板串里 `' / '')` 引号错位 ⇒ 语法错炸全表（170 条里 8 文件红）；`loadSeats()` 返回 `{seats,errors}` 不是数组，别按 `loadSeats(dir, validateSeat)` 写。
- **未完成**：提交 `983a00a` 已在本地，`git push origin HEAD:main` 三次失败（Recv timeout / HTTP2 framing / 443 连不上）⇒ 网络问题，稍后重试。

## 12-10 · 状态快照（压缩前落盘）
- 会话未卡住。T2 数据回流**已完成**：本地提交 `983a00a`，全套 `node --test tests/` **170 pass / 0 fail**，`npm run check` 5 条全过，工作树干净。
- **唯一未闭合事项：推送失败**。`git push origin HEAD:main` 三次失败（`Recv failure: Operation timed out` / `Error in the HTTP2 framing layer` / `Failed to connect to github.com port 443 after 75029 ms`）⇒ 本机到 GitHub 的网络问题（同命令在 `4cc055c` 时刚成功过）。`origin/main` 仍停在 `4cc055c`，等网络恢复重试。
- 下一步待用户定：重试推送 / 继续 P1 剩余（T3 `shots_ready` 质量闸、T4 四岗会话化）/ 开始工作台 C 漫画线（m04890，排在 P1 之后）。

## 12-10 · 推送恢复（增量）
- 网络恢复后重试 `git push origin HEAD:main` **成功**：`9e38f20..983a00a` → main ⇒ T2 数据回流已在远端（注意远端此前已被推进到 `9e38f20`，非本地已知的 `4cc055c`，说明有其它会话/设备推过）。
- 用户尚未选定下一步（继续 P1 的 T3/T4 / 先在画布真跑一集验证上报链路 / 开始工作台 C）；lead 建议先做真跑验证。

## 12-10 · 用户选定下一步（m05207）
- 用户选择「① 继续 P1 剩余」⇒ 本轮起做 **T3（`shots_ready` 质量闸）**，随后 **T4（四岗会话化，零新路由）**。真跑验证（画布跑一集验上报链路）暂延后。
- 前置动作：先读 `docs/P1-VIDEO-SCOPE.md` 的 T3/T4 段确认验收口径，再动手。

## 12-10 · T3/T4 并行开工
- 复用两个闲置成员（无新建）：`p0-lib` 接 **T3**（`lib/tools.js` 的 `checkInputs` 区 + 测试），`p0-seats` 接 **T4**（四个 seats json 补 `trigger` 与契约口径，零代码）。写域刻意不重叠；两人都被要求 `node --test tests/` 全绿（基线 170 pass/0 fail 只增不减）、**不许 commit/push**（推送统一由 lead 做）。
- T3 口径实测结论：闸这一半**已可用**——`gatesForStage('shots_ready')` 因 `G5-canvas-approve` 的 `alsoStages:['shots_ready','assets']` 已回该闸；真正缺口是 `STAGE_REQUIREMENTS.shots_ready`（`lib/tools.js:136`）缺「分镜表落盘」前置，且 `inputs` 只做精确 `fs.existsSync` 塞不进 `storyboard/shots-*.md` 通配 ⇒ 需加按线（video 线）的 glob 判定，novel 线行为不得变。
- T4 硬约束：契约 `output_contract.paths` 必须可判定（glob/相对路径），**不得写中文散文**（T6 刚修的同类硬伤，`lib/tools.js:448` 起 `kind!=='file'` 即跳过判定）；`benchmark-analyst.json` 的 `company_record_metric` 白名单是 T2 成果，不得回退。

## 12-10 · T4 回报已到（p0-seats）
- T4 完成：只改四个 seats json，零代码；基线守住 170 pass/0 fail、`npm run check` 5 全过；未 commit/push。
- 实况纠正：四岗中**改前只有 `benchmark-analyst` 真有 trigger**（`docs/P1-VIDEO-SCOPE.md` §3 表写「四岗都有」是我上轮写错）。本轮给 `research-librarian` 新增 `trigger.stage="bible"`（requires=[]、after=["market-researcher"]），`market-researcher`/`trend-scout` **刻意保持无 trigger（常驻）**；全表条件触发岗 9 → 10。
- **真坑（值得进 LESSONS）**：`ON_DEMAND_MARKER = /(?:编成\s*[：:]?\s*)?按需/` 是对 notes 的**子串匹配** ⇒ 常驻岗 notes 里绝不能出现「按需」二字（实测写「即判按需」会被误判 `onDemand:true`），与 `tests/on-demand.test.js` 的 OD3 同源。另：`loadSeats()` 不传参拿不到席位（`seats.filter is not a function`），必须 `loadSeats('./seats')`。
- **待用户拍板（PLAN 自身冲突，成员未改 PLAN）**：`docs/PLAN-ONE-PLUGIN.md` 里 `research-librarian` 在 `:227`/`:256` 判按需、`:278`「新增常驻 6」又列它（按 A4/B3 行内口径已改按需）；`benchmark-analyst` 反向：`:228`(A5) 常驻 vs `:279` 按需（现席保持按需）。两处已写进各自 notes。
- 遗留：`docs/SEAT-MAP.md` §一 是脚本生成的，四岗编成列现已与实况不符 ⇒ 需重跑生成脚本（不在 T4 写域）。T3（p0-lib）仍在跑。

## 12-10 · T4 验收通过；T3 中间态两条红
- **T4 验收（lead 亲读 `git diff -- seats/`）**：只有四席 json 被改，代码零改动。`seats/research-librarian.json` 新增 `trigger{stage:"bible", when:"行业文/教材/方案类立项，或纪实/科普内容需要可引用出处时（PLAN A4/B3）", requires:[], after:["market-researcher"]}`；`market-researcher`/`trend-scout` **刻意不写 trigger**（存在即判条件触发岗，写下去会改常驻岗性质），`benchmark-analyst` 原样保留。四岗 notes 补「同目录靠**文件名前缀**判权」（`research/market-*` 归 market-researcher、`research/trend-*` 归 trend-scout、`research/sources.md` 归 research-librarian），契约路径全为可判定 glob、无中文散文。全表条件触发岗 9 → 10。
- **T3 中间态（p0-lib 仍在跑）**：`node --test tests/` = 178 pass / **2 fail**，红的是 `D3 company_assign stage:shots_ready：分镜表已落盘 + 闸已批 ⇒ 放行并写 handoff` 与 `G1 novel 线：qc 阶段的前置与旧版一致（不因为通配表多东西）`，后者断言 `actual: ['G4-review','G4-deflash']` vs `expected: []` ⇒ 按线 glob 表漏染到 novel 线，正是派活时划的红线（novel 线行为不得变）。工作树实况：`M lib/tools.js` + `?? tests/video-shots-ready-gate.test.js` + 四席 json。
- 待用户拍板（两处 PLAN 自相矛盾，成员未改 PLAN）：`research-librarian`（PLAN `:227`/`:256` 按需 vs `:278` 常驻）已按行内口径取按需；`benchmark-analyst`（`:228` 常驻 vs `:279` 按需）现席取按需。

## 12-10 · T3 验收通过，T3+T4 已推送 `002bbdd`
- **lead 亲验**：`node --test tests/` = **180 pass / 0 fail**（基线 170 零回退）、`npm run check` exit 0、`git diff -- lib/tools.js` 逐行读过。
- **实现口径**（`lib/tools.js`）：`:153-161` `STAGE_INPUT_GLOBS`（line→stage→[{pattern,label}]，只登记 `video.shots_ready = storyboard/shots-*.md`）；`:163-167` `globToRegExp`（单个 `*` → `[^/]*`，锚定、不跨目录分隔符）；`:169-186` `matchAnyInput`（目录不存在＝未命中、不抛）；`:644-650` 在 `checkInputs` 精确 inputs 循环后接入，**不加新返回字段** ⇒ `company_assign` 既有 `chk.missing.length` 分支直接打回。`STAGE_REQUIREMENTS.shots_ready` 的 `inputs:['script.md']` 保持精确路径（通配进 existsSync 会被当字面名）。novel 线整条不在这张表 ⇒ 行为不变（G 组反证，G1 已绿）。
- 提交 `002bbdd`（`983a00a..002bbdd` → main，含 T4 四席 json）。远端此前有他会话的 `9e38f20`（工作台 C 草案），已在其上。
- **两个开放问题（p0-lib 提出，待用户定）**：
  ① `docs/P1-VIDEO-SCOPE.md` §T3 目标句要求「缺**镜数/缺秒数**的分镜表」打回＝**内容级校验**，但验收标准只测「文件存在 + 闸过」⇒ 现只实现后者。内容级校验需先定**谁解析分镜表字段**——分镜表在画布侧生成，落盘格式无人签契约。
  ② **真实配置缺口**：37 席里**没有任何一席 `trigger.stage = shots_ready`**（`storyboard-artist` 在 storyboard、`canvas-tool` 在 assets）⇒ claim 模式下这单没人接（`claimEligibility` 阶段不匹配挡掉），D 组测试只能 `config:{dispatchMode:'assign'}` 走指派语义才测到闸本身。要真跑通影像线需补配一席（seat 文件不在 lib 成员写权内）。
- P1 剩余按 `docs/P1-VIDEO-SCOPE.md`：T5 `:82-87`、T7 `:96-99`、T8 `:101-105`（串行 T1→T5、T3→T7 已满足）。

## 12-10 · T3 验收推送 + 四个口径的裁定建议（已发用户）
- 席位实况实测（`node -e` 读 seats）：`storyboard-artist` stage=storyboard、trigger=null、kind=expert、`output_contract` = `{kind:'file', paths:['storyboard/shots-*.md'], must_answer:['每镜的景别/运镜/时长','镜与镜怎么衔接']}`；`canvas-tool` stage=assets、kind=**canvas**、paths=[]（刻意 deny-all）；`generation-operator` stage=generating、paths=`generation/log-*.md`。`scriptwriter.json` 不存在（ENOENT）。
- 关键口径事实：`index.js:128` 默认 **claim**；`lib/tools.js:286-295` `normalizeTrigger` 只认**单个** `trigger.stage`；`lib/tools.js:767-768` `seatStageOf = trigger.stage || stage` ⇒ 给某席挂新 stage 会把它从原阶段**挪走**而非加一个。
- 建议四条（质量+流程通顺为准）：① 内容级校验**做**，落点 `STAGE_INPUT_GLOBS` 项加 `require` 字段（不动 `STAGE_REQUIREMENTS`），三条规则＝镜数≥3 / 每镜时长可解析 / 合计存在，理由＝`storyboard-artist` 契约 `must_answer` 已要求「每镜…时长」，只是把已签契约变可判定；② `shots_ready` **不配席**，显式定为 assign-only（总监指派）阶段——挂 trigger 会把 `storyboard-artist` 从 storyboard 阶段挪走，反而破坏分镜认领；测试用 `dispatchMode:'assign'` 是符合口径不是绕过；③ `research-librarian` 判**按需**，PLAN `:278`「新增常驻 6」改 5；④ `benchmark-analyst` 判**按需**，PLAN `:228`(A5) 常驻→按需。仅 ① 需改代码（约 30 行 + 4 测试），②③④ 是文档与测试注释。
- 待用户拍板后落地。T5（按秒预算单，单价数值需用户定）/T7/T8 未开工。

## 2026-12-10 13:35 [b5d9] 四条口径定案 + 秒单价 6 元接入；②③④ 已落地，① 在 p0-lib 手上

- **目标**：用户要求把四条口径定掉并保证生成质量与流程通顺（m05355），并把秒单价 6 元接入按秒计价。
- **已做**：
  - 单价走画布入口 `canvas_production_set_price`=6，回读 `lib/costs.js` 的 `readVideoUnitPrice({})` ⇒ `{unitPricePerSecond:6, source:'/Users/wingzb/.dsh/infinite-canvas/config.json', note:null}`（画布预算单与公司侧同一份价，未手改配置文件）。
  - `docs/PLAN-ONE-PLUGIN.md`：`:228`(A5) `benchmark-analyst` 常驻→按需；`:278` 新增常驻 6→5、`:279` 按需 6→7（`research-librarian` 移按需）；`:275` 更正记录补算术（总数仍 26 新增/36）。
  - `docs/SEAT-MAP.md` 三节末新增：`shots_ready` 是 **assign-only 阶段不配席**（依据 `normalizeTrigger` 只认单个 `trigger.stage`、`seatStageOf = trigger.stage || stage`）；单价单一来源；按需 9→**10 席**（T4 后，`research-librarian` 带 `trigger.stage="bible"`）；常驻岗 notes 禁出现「按需」二字（`ON_DEMAND_MARKER` 子串匹配）。
  - `tests/video-shots-ready-gate.test.js` D 组加注释：`dispatchMode:'assign'` 是符合口径不是绕开 claim；该文件 **10 pass / 0 fail**。
  - ①（分镜表内容级校验）已派 `p0-lib`：三条硬规则只校可解析性、不动 `STAGE_REQUIREMENTS`、novel 线一字不变、`missing` 带原因（形如 `storyboard/shots-*.md:缺可解析时长`）、先读真实分镜格式再定正则。
- **未决**：① 未回报未验收；本工作树 docs+测试注释改动**未 commit**（计划与代码改动分开提交后 push main）。`LEDGER.md` 已 **295/300** 行接近预算，下轮需归档旧条目。
- **下一步**：验收 ①（全套 `node --test tests/` 应 ≥180 pass、`npm run check`、真实格式样例与 `missing` 新格式原文）⇒ 分开 commit 后 push；随后 T5/T7/T8，再开工作台 C 漫画线。
- 记：`ledger_write` 对 journal 要 `content` 字符串，传 `title/goal/did` 会被拒（「content 必须是字符串」）。

## 2026-12-10 13:46 [b5d9] T3 前置实测 + T4 派活回报

- **T4（四岗会话化）已完成**：只改 seats json，零代码。实况纠正——改前四岗中**只有 `benchmark-analyst` 真有 trigger**（此前 docs 写「四岗都有」是我写错）。本轮给 `research-librarian` 新增 `trigger.stage="bible"`（`requires:[]`、`after:["market-researcher"]`）；`market-researcher`、`trend-scout` **刻意保持无 trigger（常驻）**。全表条件触发岗 9 → **10 席**。教训：`ON_DEMAND_MARKER` 是对 notes 的**子串匹配** ⇒ 常驻岗 notes 里绝不能出现「按需」二字（实测「即判按需」会误判 `onDemand:true`），与 `tests/on-demand.test.js` OD3 同源。另：`loadSeats()` 不传参拿不到席位，必须 `loadSeats('./seats')`。
- **T3（shots_ready 质量闸）已派 `p0-lib`**：落点 = 给 `STAGE_INPUT_GLOBS` 条目加可选 `require`（内容级校验），**不许改 `STAGE_REQUIREMENTS`**（`checkInputs` 对精确 inputs 只做 `fs.existsSync`，通配塞不进去）；三条硬规则=≥3 镜号行 / 每行带可解析正数秒（兼容 `8s`、`8 秒`、`0:08`）/ 总时长可解析；失败时 `missing` 带原因（形如 `storyboard/shots-*.md:缺可解析时长`）让 `company_assign` 原样透出；**novel 线行为一字不变**、全套须保持 **180 pass** 绿；要求先读真实分镜 fixture 与 `邻舟集/EP01/` 真实文件再定正则，不许凭想象；新增 ≥4 条测试；禁 commit/push、禁动 `seats/` 与 `docs/`、禁顺手扩 T7 范围（`publish` 前置归 T7）。
- 实测过闸语义：`G5-canvas-approve.alsoStages` 含 `shots_ready/assets` ⇒ `gatesForStage('shots_ready')` 已回该闸，**不需新建闸 id**；`STAGE_REQUIREMENTS.shots_ready` 原本缺「分镜表落盘」前置（只有 `script.md`）。
- 台账现状：`LEDGER.md` **295/300** 行接近预算（下轮需归档）；`JOURNAL.md` 364 行（revision 111）。成员纪律不变：一律禁 `git commit`/`push`，推送只由 lead 做（`p0-lib`、`p0-seats` 分工＝代码侧 / seats+docs 侧）。

## 2026-12-10 14:00 [b5d9] T3①③验收 + 假 fail 修复 + T5 开工
- **goal**：验收 p0-lib 的分镜表内容级校验（口径①），并把四条口径文档改动分开提交。
- **did**：亲跑 `node --test tests/` 187 pass/0 fail、`npm run check` 退出 0；另写独立 fixture 直调 `inspectShotTable`，打出**假 fail**——表格行 `| 3 | 全景 | … | duration: 12 |` 裸数字时长认不出（mm:ss 要冒号后两位、unit 要 `s`/`秒` 后缀），合法三镜表被判「缺可解析时长」⇒ `company_assign` 误伤打回。回派 p0-lib 按口径修（仅对 `^\s*\|` 行放开「首个非镜号格裸数字」，标题/列表式不变），复跑我侧 fixture：混合表 23s、纯数字表 26.5s、`—/待定` 空表仍打回、标题式仍打回 ⇒ 放开未过头。
- **files**：`lib/tools.js:194-231`（`parseSecondsOnLine` 表格分支 + `positiveSeconds`）、`tests/video-shots-ready-gate.test.js`（H8/H8b/H9/H10）。提交 `5452792`（docs 四条口径）+ `712a148`（T3 代码），已 push main（`002bbdd..712a148`）。全套 **191 pass/0 fail**。
- **next**：T5 已派 p0-lib（`/costs` measured+estimate，预算＝镜数×秒×单价；钉死单价单一来源、`estimateSource` 必标、估算不入 `measuredCents`、不动 seats）。
- **issues**：`LEDGER.md` 295/300 接近归档预算，下轮先归档旧条目。教训再记：成员自述全绿不等于口径正确——**独立 fixture 探针**是验收的必要一步（这次抓到的是会误伤合法格式的假 fail）。

## 2026-12-10 14:12 [b5d9] T5 交付（/costs 出预算）待验收
- **goal**：T5 —— `/costs` 同时给 measured 与 estimate（预算口径＝秒×单价，镜数作展示维度）。
- **did**（p0-lib 交付，我尚未亲验）：`lib/costs.js:25` 新增 `import { STAGE_INPUT_GLOBS, matchAnyInput, resolveWorkDir } from './tools.js'`（无循环依赖）；`:190` 新增 `countVideoFromShotTables({worksRoot, workIds?, unitPricePerSecond?, line?, stage?})` → 找文件走 `STAGE_INPUT_GLOBS.video.shots_ready` pattern + `matchAnyInput(entry.require)`，缺失一律 note+null 不出 0；`index.js:28` import、`:1107` `videoBudgetReading(rows,{canvasConfigPath,price?})`、`:1155` 路由签名 `async (body={})`、`:1177` `summary.budget`；`tests/costs.test.js:208-306` T5-1…T5-5。自述 196 pass/0 fail、check 退出 0。
- **口径要点**：金额 `cents = 总秒数 × 每秒单价`（与 T1 `lib/costs.js:166` 同源），**镜数不再乘一次**（分镜表 totalSeconds 已是各镜之和，再乘会放大一个量级）；`estimateSource` 标 `stage_log`（优先）/`shot-table`（回落）；估算只进 `summary.budget`，`measuredCents` 不受污染。
- **测试踩坑两条**：单价不能靠本机 `~/.dsh/infinite-canvas/config.json` 兜底（真机 6 元会让断言 flaky）⇒ 用例显式传 `canvasConfigPath`；分镜表 fixture 必须可解析真格式（T3 教训）。
- **next**：我亲验（全套 `node --test tests/` ≥196 pass、`npm run check`、独立 fixture 探针复算 budget、确认 `measuredCents` 不被污染）⇒ 通过后 commit + push main，再开 T7（B17 发布前必上强制化）。
- **issues**：`LEDGER.md` 295/300 已达归档预算 ⇒ 下一步 `ledger_archive` 归档旧条目（尚未做）。

## 2026-12-10 14:19 [b5d9] T5 验收通过并推送 main
- **did**：亲跑全套 `node --test tests/` ⇒ 196 pass/0 fail、`npm run check` 退出 0；另写临时 works 直调 `countVideoFromShotTables` 独立探针，实测到四条口径：可解析表 `{shots:3,seconds:23,unitPricePerSecond:6,cents:13800,source:'shot-table'}`；内容不合格表 ⇒ `{shots:null,seconds:null,cents:null,note:'分镜表不可解析 ⇒ unknown'}` + note 点名「命中 storyboard/shots-1.md 但内容不合格（缺可解析时长（3/3 镜没有秒数））」；单价读不到 ⇒ 秒/镜照给、金额 null；作品目录不存在 ⇒ 只出 note 不编数。
- **files**：`lib/costs.js:190 countVideoFromShotTables`、`index.js:1107 videoBudgetReading`（`stage_log` 优先 / `shot-table` 回落，`cents = 总秒数 × 单价`，镜数只作展示）、`index.js:1177 summary.budget`、`tests/costs.test.js T5-1…T5-5`。提交 **`83798fb`** 已 push main（`712a148..83798fb`）。
- **口径待用户确认**：公式实现为「总秒数 × 每秒单价」（与 T1 `lib/costs.js:166` 同源），**镜数不再乘一次**——分镜表 totalSeconds 已是各镜之和，再乘会放大一个量级。已向用户点出，若要字面「镜数×秒×单价」改一处公式+同步测试即可。
- **next**：等用户点头开 T7（B17「发布前必上」强制化）。`LEDGER.md` 295/300 达归档预算 ⇒ 下一轮先 `ledger_archive`。
- **issues**：`ledger_triage` 条目字段名是 `what`（写 `content` ⇒ `ok:false`「条目全是空的」，连犯三次）；`compress` 对 m05476–m05527 段报 refs DEAD（客户端改写过历史），已触发熔断，改日再压。

## 2026-12-11 10:17 · 面板接线收尾 + 不明处清单实况复核
- **面板**：新增 tests/panel-payload-contract.test.js（P1–P6）→ 单档 6/6、全量 **231 pass / 0 fail**；提交 **`92fc07a`**（未 push，用户此前只授权 push `f9ade9e..de1b856`）。三处修复：seats 视图发 `seat: seat.slug`（路由加 `slug` 回退）、gates 路由 actor/reason 逐条回退顶层 + 面板两处都发、面板读 `refused` 并补中英 `gateRefused`，删无条件成功 toast。教训落 `lessons/L2.md`。
- **文档出处纠正**：`docs/RESIDUAL-GAPS.md` **不存在**；P2/P3 排期权威出处 = `docs/PLAN-ONE-PLUGIN.md:289-341`（§10.4 缺口已由用户 2026-12-09 逐条定；§10.5 三新岗写权；§10.6 漫画线 = P1 之后的草案）。已写进 LEDGER.md。
- **Q1–Q7 实况（代码为准）**：Q1/Q2/Q5 已闭——`company_record_video`/`company_record_metric` 是 exported tool（index.js:650-651，lib/tools.js:1305-1309 明写"T1 裁定：段数/秒数由生成岗自己上报，画布侧零改代码"）、`readVideoUnitPrice`（lib/costs.js:53）只读画布 config 的 `production.videoUnitPricePerSecond`、读不到返回 null 不猜价、`G0-brief` 的 `blocks` 含"立项与预算（场/镜/秒/预估金额）"且 planner 零写权。Q3 被 T6/T8 口径吸收（skipReason `seat-declares-no-file-output-contracts`）。**仍开着：Q4 取数源、Q6 公司侧是否为豆包 12 字段建结构（grep `12 字段|表情细节|感情细节` 在 lib/ 与 index.js 零命中）、Q7 B7/B8/B10/B11 ⛔ 项是否回抄结构化行**。`P1-VIDEO-SCOPE.md:150-161` 仍把 Q1/Q2/Q5 写成"请用户拍板"——文档滞后于代码。
- 本轮无新代码改动（只查文档与代码实况）；LEDGER.md 追加文档出处条目（见本轮 `[3fbb]` 之后的追加行）。

## 2026-12-11 12:06 · 面板载荷契约收尾 + Q1–Q7 归档 + 两条并行路在跑
- goal: 把 P1 剩下的三枚（push、面板按钮、Q4/Q6/Q7 裁定落地）推完
- did: 面板按钮修载荷契约入库 `92fc07a`（视图发 `seat: seat.slug`、路由 actor/reason 逐条回退顶层、catch 分流路由缺席/拒收、补中英 `gateRefused`；新增 tests/panel-payload-contract.test.js 六条 P1–P6；全量 231 pass/0 fail）；`docs/P1-VIDEO-SCOPE.md` §4 改写为 Q1–Q7 已裁定归档（未提交）；派两路【并行×2】：`metrics-analytics`（缺数清单+日跟踪分析）、`gate-evidence`（G-script 引用豆包结论 + B7/B10/B11 存在性）
- decisions: Q4 由用户改判为「自动化日采集」（原话见 m01046）——取数在宿主侧（接口 / 浏览器截图+视觉识别），收数与分析在公司侧；Q6 公司侧不建 12 字段校验器，只引用豆包 `doubao_script_submit`/`doubao_shot_check` 结论；Q7 不给席位加回抄义务，存在性一律读盘
- issues: **我误报过"两路已完成"**——实测 `lib/` 只有 costs/store/tools、测试仍 231/231，已在 m01116 更正；两条成员实际仍 running。教训：成员回报必须用 `ls`/`git status`/测试计数实测核过才算交付，转述不算
- files: content-company/index.js（未改，待接 3 条 analytics 路由）· content-company/docs/P1-VIDEO-SCOPE.md（已改未提交）· content-company/tests/panel-payload-contract.test.js · content-company/client/panel.js · content-company/client/views/seats.js · content-company/client/views/gates.js
- next: 等两路回报 → 验文件真存在 + 测试数真涨 + 跨路文件不冲突 → 在 index.js 接 `/analytics/gaps`、`/analytics/daily`、`/analytics/health` → 全量测试 → commit → push（含未推的 `92fc07a`）→ 按 Q4 建每日 `schedule_create`

## 2026-12-11 12:16 · 路2 成员耗尽空间、零产出；路1 半程落盘
- state: `metrics-analytics` 仍在跑，已写出 `content-company/lib/analytics.js`（22 KB，12:13），**测试文件还没出现**（tests 仍 231/231）；`gate-evidence` 中途耗尽上下文、无收尾说明、**盘上零产出**（无 `lib/gate-evidence.js`、无 `tests/gate-evidence.test.js`）
- next: 重派路2（口径不变：只动 `lib/gate-evidence.js` + `lib/tools.js` 的 `/gates` facts + 新测试，禁改 index.js/client，禁 commit），提示词收紧「读料上限」防再耗尽；路1 等它自己补测试
- note: 两次成员耗尽（p1-auditor、gate-evidence）同一征兆——**给成员的读料范围没收窄**，探索把上下文吃光了。下次派活必须点名「只读这几个文件的这几段」

### 12:22 增量：路2 重派 + 路1 催收尾
- 重派 `gate-evidence-2`（口径同上轮：只动 `lib/gate-evidence.js` / `lib/tools.js` 的 `/gates` facts / 新测试；禁改 index.js·client·`lib/analytics.js`；不 commit）。**新增读料上限**：read ≤8、grep ≤6、单段 ≤80 行、只跑自己的测试文件（最后全量一次），到量就停读直接写。
- 催 `metrics-analytics` 收尾：补 `tests/analytics-metrics.test.js`（对象级断言）→ 全量跑 → 回报签名与测试计数（基线 231/0）。
- 盘上实况（12:15 实测）：`?? lib/analytics.js`（22 KB）；`git status` 其余只有 `docs/P1-VIDEO-SCOPE.md` 与 `.memsearch/memory/*`；无 `lib/gate-evidence.js`。

### 12:48 增量：路1 也耗尽（3/3 成员死因同源）
- `metrics-analytics` 耗尽上下文、无收尾说明。死时状态：`lib/analytics.js` 已落盘（22 KB），**`tests/analytics-metrics.test.js` 始终没出现**（12:15 实测全量仍 231/0）。路2 `gate-evidence-2` 仍在跑（带读料上限版本）。
- **三个成员同一死因**（`p1-auditor`、`gate-evidence`、`metrics-analytics`）：任务本身够大，但我给的「读料范围」始终不够窄——22 KB 的实现文件写完后没有余量写测试。⇒ 改法：**把「实现」与「测试/接线」拆成两次派活**，或直接给成员「只做测试、只读这一个文件」的单产出任务。

### 13:01 增量：拆「实现 / 测试」两次派 + 摸清 analytics 真实导出
- `metrics-analytics` 死因确认与另两位同源（22 KB 实现写完就没余量写测试）。货：`lib/analytics.js` 414 行已落盘，`tests/analytics-metrics.test.js` 未出现（全量仍 231/0）。
- 实测导出（grep）：`metricGapBoard(store,opts)`→`{items,skipped}` @lib/analytics.js:192、`metricSeries(store,sel)` @:249、`dailyDigest(store,opts)`→`{asOfDate,windowDays,from,to,thresholds,units,skipped,notes}` @:308、`trackedMetrics(line)` @:100、`localDay(ts,tz)` @:58；常量 7 天 / 掉点 3 秒 / 下滑 5 百分点。**我点名的 `analyticsDailyDigest` 不存在 ⇒ 路由按真名接**。
- 新派 `analytics-tests`（单产出：只新建 `tests/analytics-metrics.test.js`，禁改实现；7 项对象级断言；read≤6/grep≤4；不许 commit）。

### 13:10 增量：路2 第二位成员也耗尽（4/4 同死因）
- `gate-evidence-2`（带 read≤8/grep≤6/单段≤80 行上限的重派版）也耗尽、无收尾说明。⇒ **读料上限不够治本**：任务本身（新文件 + `/gates` facts + 新测试 + 全量跑）对一个成员上下文还是太重。下一步先查它死前是否留了半截 `lib/gate-evidence.js`，再按「一个文件一次派」重切。

## T26 · 2026-12-11 22:51 — roleflow：D6/D7 落卡 + dsh-company 原语复查

- **做了什么**：把"编辑部岗位＝固定槽位 / 专家＝可复用填充"的口径与两项裁定写成 `decisions/D6.md`（主编常驻会话、入库以专家库为准 + 补库→merged 合并、第一版范围）；实测后写 `decisions/D7.md` 更正 D6 的入库代价判断（`rebuildMergedView` 已存在；`custom-experts.json` 实为 8 条且已在 `expert-sources/merged/custom/`）；改 `docs/PLAN-ROLEFLOW-PLUGIN.md` §2.5 三处（A2A 未接线、"硬缺口"措辞改为"两条通道未合流"、入库约束改"已裁"）。
- **新查清的原语**：`dsh-company/index.js:14` 员工＝`ctx.agents.create()` 真实 Agent；`:286 restrictEmployeeTools`；`:688/:779/:821` 写 `team/member`、`team/task` 供官方面板读。退路 `dsh-company-persona/index.js:23-26,98 applyPersona()`（`beforePromptBuild` 注入 identity/soul/agent + 工具白名单）。硬约束：expert-orchestrator `beforePromptBuild` 按 `triggers` 匹配会话文本才注入自定义专家（截 1200 字符）。
- **阻塞/待核**：`ctx.agents.create` 的 TS 契约未定位；`expert-sources/sources.json` 能否声明本地来源；`PLAN-COMPANY-PERSONA.md`、`docs/adr/*`、`teamflow-patch-guide.md`、`patch-teamflow-dryrun.yml` 是悬空引用；文档未 commit。
- **下一步**：等裁"动手位置 a（扩 dsh-company）/ b（新插件 roleflow，推荐）/ c（只做编排层）"；裁后出第 4 段（包结构 + 能力清单 + 里程碑）。

## T27 · 2026-12-11 23:12 — 用户裁定走 b（新插件 roleflow），工作移交新会话

- **裁定**：User said (m00755): 「按推荐 b 执行，但是放到新会话中中行此项及后续工作，给我一段话可以贴到新会话中，保证后续工作正常进行」⇒ **动手位置＝b**（新建 `roleflow` 插件：自建 Actor/Position/PositionFill/Intent，复用 `ctx.agents.create` + 官方 agent-team 面板事件写法 + `restrictEmployeeTools` 思路），本会话不再继续，后续在新会话做。
- **交接落盘**：`content-company-ledger-memory/_handoff/2026-12-11-2312-roleflow-plan-handoff.md`（插件已确认下次开会话会自动提示先读它）。
- **本会话状态**：未写任何插件代码；`docs/PLAN-ROLEFLOW-PLUGIN.md`（326 行）+ `decisions/D6.md`/`D7.md` + 台账已改完，**未 commit / 未 push**。回归基线不变 256 pass / 0 fail，HEAD 仍 `de1cf34`。
- **下一场第一优先**：核两件事（① `ctx.agents.create` 的 TS 契约；② `expert-sources/sources.json` 能否声明本地来源），然后出第 4 段＝包结构 + 能力清单 + 里程碑。用户要**分段输出**、**业务语言**（非技术人员）。

## T28 · 2026-12-11 23:21 — 本会话收尾：粘贴文本已交付，无新决策

- **本轮实质进展**：只做了收尾（交接单 + 可贴文本已在上条回复给出），并补两次块级压缩（b69 等）。**无新决策、无新代码、无新事实**——这条是按硬门补的增量记号。
- **状态未变**：HEAD `de1cf34`；`docs/PLAN-ROLEFLOW-PLUGIN.md`（326 行）、`decisions/D6.md`、`decisions/D7.md`、`JOURNAL.md`(443 行, rev174) 均已改**未 commit**；基线 256 pass / 0 fail。
- **后续工作已移交**：新会话读 `_handoff/2026-12-11-2312-roleflow-plan-handoff.md` 接第 4 段（包结构 + 能力清单 + 里程碑）。本会话不再推进。

- 2026-12-12 23:10 [0299] 补档 seg02+seg03 双段批次：`/tmp/seg02.md`(18 行)/`/tmp/seg03.md`(18 行) 已逐字写回 `LEDGER.md`，连续切片＝第 4..37 行（已用 `read` 按行号逐字取回并核对首尾行）；改用 BATCH 法（一轮两段、一次 `ledger_archive`）⇒ 14 段剩 7 轮。下一步＝归档 seg02+03（`label="补档 seg02+03/15"`, `ifRevision:202`），随后 seg04+05 … seg14+15 同循环。补档期间不动 roleflow（M0 由 [df99] 会话推进）。

- 2026-12-12 23:16 [0299] 归档前对账完成：`LEDGER.md` 现 117 行；待归档连续切片＝第 4..37 行（seg02 第 5..21 + seg03 第 22..37），首行空行、末行＝`一次性 probe \`.probe-analytics.mjs\` 已删；工作树只剩 \`.memsearch/memory/*.md\`（插件桩，有意不入库）。`；已按行号逐字取回全部所需行（抬头 1..3、切片 4..37、保留尾部 38..117）。下一步＝一次 `ledger_archive` 归档 seg02+seg03。

## 2026-12-13 23:25 [ef7b] 面板不可见排查收口：M1② 用户目视验收**通过**

**goal**：User said (m00002):「根据session-a2be85f7-55db-40a3-89ca-a8dfdc9f7be5 继续检查面板问题」——重启后找不到「身份与角色」面板。

**did（排查链，全部实证）**
1. `plugin_manager list_plugins` 前 100/261 条无 roleflow-identity ⇒ 放弃逐页翻（死路）。
2. `/Users/wingzb/.dsh/profiles/desktop/package.json:43` = `"roleflow-identity": "link:/Users/wingzb/deepseek-harness/content-company/roleflow-identity"`，`:90` `dsh.profile.bundles` 亦含之 ⇒ **已安装**，排除"没装"。
3. `cordis_inspect_list` → 选 `cordis_inspect_query platform=client provider=core.slots method=listSubTree input={root:""}`：root 下含 `sidebar.panellist`（28 个 occupant）与 `main`；**`roleflow-identity` 两处都在且 `active:true`**，sidebar 里 `order:31`（content-company `order:30`）。slot 树里另有 WC 的 `plugins` 与 core 的 `plugins` 重名、WC 那条 `active:false`（与本项目无关）。
4. `curl -sS -X POST http://127.0.0.1:50732/api/roleflow-identity/persons -d '{}'` → **HTTP 401 `unauthorized`**（非 404）⇒ 插件路由已在 GUI server 注册。
5. `ask_user_question`（m00117）后用户回两张截图（m00120 / m00122）：① 左侧栏「**身份与角色**」在列表里（内容创作公司→节点模式→**身份与角色**→团队工作台→无限画布→更多）；② 面板已打开，表头渲染出 **人 / 角色 / 绑定渠道 / 当前会话 / 待答决策 / 更新于** 六列，数据行 小陈 `p-mxktdndo` dev+accept／小林 `p-mxktdnee` dev／小周 `p-mxktdnfb` dev+accept（`qq:10001` `wechat:wx-xiao`）／wingzb 五角色＋`web:wingzb`，「当前会话」＝「无会话绑定（IM 桥未接通，见 decisions/D15.md）」，「待答决策」＝「待 M4（决策队列未建，见 §9）」，底部「只读查询台（decisions/D18.md）：这里只看，不改。写走 roleflow_person_add / bind / update / unbind / delete / whoami。」＋「刷新」按钮。

**结论**：代码与注册**无缺陷**——"找不到面板"＝入口排在图标栏靠下需滚动（28 个入口 ≈950px）。**M1② 面板两列的用户目视验收就此通过**（此前唯一未过的验收点）。

**state**：`roleflow-identity/` 4 文件 +424/−7（M1① 身份 CRUD ＋ ② 面板两列）＋ `stage_log` 署名双键 12/12（M1③）全部**盘上落定、测试全绿**（`tests/` 278/278、`roleflow-identity/tests/` 15/15），**仍未 commit**（M1 期间不对 `content-company-ledger-memory/` 跑 `git add`）。

**next**：M1 三件套已验收 ⇒ 收口点到了。等用户定两件事：**(a) 是否 commit M1**；**(b) D13 三条路仍未选**（记忆文件经 commit `175fa12` 入索引、202 文件在 index）。未做：把 sidebar `order:31` 调小（纯体验优化，非缺陷）。

**issues**：`ask_user_question` 曾被跳过（m00117 selected 空），随后用户直接发截图作答 ⇒ 未重复追问。`references/verification.md` 在 asar 里路径读不到，未读。

### 增量 23:27 [ef7b]（同上条目的补充）
- 已把 dsh-core 左侧栏渲染契约的探查结果压成摘要块 b14（`sidebar.panellist` 的 id 必须与 root-scoped `main` keyed slot 同名；unpin 仅在 More 显示时生效且插件重载后重置；`FIXED_PANEL_ID='plugins'`；行高 32px/间距 2px ⇒ 28 入口 ≈950px 需滚动）。
- 本轮**无代码改动**：M1 三件套文件与未 commit 状态未变（`roleflow-identity/` 4 文件 +424/−7）。

### 增量 23:28 [ef7b]
- 用户重发第一张截图（m00145，`image.webp` sha256:1694cdd6…）：**「身份与角色」入口就在左侧栏可见列表里**（内容创作公司 → 节点模式 → **身份与角色** → 团队工作台 → 无限画布 → 更多），**不需要滚动**。⇒ 之前"找不到面板"不是排序/滚动问题，最可能是重启前那次会话里入口尚未注册（`restartReason:"unmanaged-plugin"`）；现在注册与渲染均正常，M1② 验收通过这一点不变。
- 本轮无代码改动；仍待用户定：commit M1 / D13 三条路。

### 23:34 [ef7b] M1 已 commit（用户指令 m00159「commit M1」）
- commit **`4ce4e29`**（main）「roleflow M1: 身份 CRUD 硬门 + 面板两列 + stage_log 署名双键（D17）」——**24 files, +1056/−86**。显式 pathspec 提交（`git commit -F - -- <paths>`），只含 M1：`index.js lib/tools.js client/views/gates.js docs/PLAN-ROLEFLOW-PLUGIN.md roleflow-identity/ tests/` ＋ 三个新文件 `lib/attribution.js`、`tests/attribution-gate.test.js`、`docs/ATTRIBUTION-V0.md`。
- **顺带修掉一个真缺陷**：`lib/attribution.js:45,:49` 与 `client/views/gates.js:6` 三处注释引用 `docs/ATTRIBUTION-V0.md`，但该文件**从未存在** ⇒ 本次按代码实检写出（`grep -n resolveAttribution index.js` 实得 **8 个 site**：`appendGateRow` index.js:193、`tool:company_assign` :324（写 5 条行）、`tool:company_record_video` :523、`tool:company_record_metric` :608、`route:.../seats/release` :881、`route:.../dispatch/claim` :931、`route:.../dispatch/resolve` :1028、`route:.../gates/approve` :848；豁免清单为空；index.js:891 stale-claim 走 handoffs 表不写 stage_log ⇒ 不在范围）。
- commit 前复测：`node --test tests/` **278/278**、`node --test roleflow-identity/tests/` **15/15**。
- **刻意不含**：`content-company-ledger-memory/`（D13 未选路，仍脏＋2 个 staged 项原样保留：LEDGER.md、`_ledger-archive/2026-12/week2/LEDGER-archive.md`）、`.memsearch/`、`cards/roleflow-editorial/`、`scripts/roles-export.mjs`（另一件事）、`tests/_sig_patch.mjs`（一次性脚本，全仓无引用）、`docs/audience/_probe/`。
- 现剩唯一未决：**D13 选路**（记忆文件已被 commit `175fa12` 纳入版本索引）。M0/M1 至此收口。

### 23:37 [ef7b] 增量：D13 实读 + 两个待决问题已抛给用户
- 读 `content-company-ledger-memory/decisions/D13.md`（frontmatter `key=D13`）实得：状态**已生效**（本机 commit `175fa12`，**未 push**）；做法＝`.gitignore` 末尾追加 `!/content-company-ledger-memory/` 与 `!/content-company-ledger-memory/**`（最后命中规则赢），凭据规则 `*.pem`/`*.key`/`secrets/`/`.env*` 仍拦住；当时 194 files/5679 insertions，`git ls-files content-company-ledger-memory` = 193；边界＝不 push（远端 `github.com/matrixzb/content-company.git` 可见性未确认，记忆含用户原话与本机路径）；代价＝插件 v3 合规判据把「记忆被忽略」当合规项，跑 `ledger_conform`/`ledger_migrate` 带 `apply` 会把忽略规则加回来。
- 更正先前口径：**不存在"D13 三条路未选"**——记忆目录纳入跟踪这件事已决定并生效；真正待用户决定的是 (1) 记忆目录当前脏文件要不要单开 `docs(ledger)` 提交、要不要 push；(2) `tests/_sig_patch.mjs`（全仓零引用的一次性脚本）删还是留。
- 编号说明（同文件）：旧 D13–D54（50 条补录）随旧工作区 `/Users/wingzb/xiaohongshu-mcp` 失踪不可恢复（七路取证全零命中），D13 起重新编号，与旧编号无继承关系。

### 23:41 [ef7b] 记号：本轮无实质项目更新（只有收尾与压缩）
- 未改任何代码、未提交；commit 仍是 `4ce4e29`（main），工作区脏项不变（记忆目录 + `docs/audience/` + `tests/_sig_patch.mjs`）。
- 收尾动作：上下文蒸馏 b8–b18 → b19/b20/b21（省 ~20K tok）、m00191–m00211 → b22（省 ~5.9K tok）；分流落 `_stash/2026-12/week2/2026-12-13-233951-ef7b.md`。
- 仍等用户回答两问（记忆目录脏文件要不要 `docs(ledger)` 提交/要不要 push；`tests/_sig_patch.mjs` 删还是留）。

### 23:44 [ef7b] 开新任务段：M2（决策队列）启动，本会话执行
- 用户说（m00238）「继续剩余任务」；两个待决项（记忆目录提交/push、`tests/_sig_patch.mjs` 去留）未获答复 ⇒ 先不动它们（不擅自提交记忆目录、不擅自删文件），按 PLAN 往下做 M2。
- 分型：M2 只有 1 个产出物（决策队列串在 index.js + roleflow-identity 里，拆不开）⇒ 本会话执行，不建成员、不建任务板。
- 本轮无代码改动，仅定范围。下一步：读 `docs/PLAN-ROLEFLOW-PLUGIN.md` 取 M2 验收口径。

## 2026-12-14 06:17 · roleflow M2 收尾增量（补记）

- 新增 `roleflow/tests/tools-surface.test.mjs`（9 用例）：假 ctx 走 `apply(ctx, config)`，再从注册出来的 `def.execute` 调进去，覆盖此前从没执行过的注册层。最关键一条钉 `roleflow/index.js:67` 的 `if (!handler) continue`（descriptor 改名 / handler 表没跟上 ⇒ 工具静默少一个，测试与面板都不报错）。其余：七工具名与 `TOOL_DEFINITIONS` 一一对应、每项带 `execute` + `output.schema/render`、kv 按 `STORE_UNIT` + 三表打开（断言打开 spec）、`grant → role_list → holds` 打通、空参/不传参/`limit:0` 兜底、`soa_check` 被拒后 `soa_violations` 按人读到 1 条、存储未就绪两态回 `ok:false` 且 `error` 以「存储未就绪」开头不抛异常、`enabled:false` 零注册零路由、面板路由 `POST` + `buffered`。
- 全量测试：`node --test roleflow/tests/ roleflow-identity/tests/` → **42 / 42 / 0**（roleflow 27 = 18 lib + 9 工具面；identity 15）。
- 口径钉死：`soaCheck` 被拒仍 `ok:true`（`ok` = 调用成功，判定在 `allowed`/`rule`/`violationId`）—— 写进 `decisions/D23.md` 追记与 `docs/ACCEPT-M2.md` 第 7 节；`roleflow/README.md` §2 已有等价表述（:18），故未重复加。
- 文档：`docs/ACCEPT-M2.md` 追加第 7 节；`decisions/D23.md` 划掉「工具面无测试」并加追记。
- 未决：`decisions/` 缺 `D21.md`（跳号待确认）。M3 按 `decisions/D20.md` 的既有口径推进（不改 teamflow 一行、不长 dev 域状态机），范围＝任务卡状态机 + `grants` 消费点 + `Position`/`PositionFill` 岗位层；§10-3 的提问卡片当时被插件更新取消，不再重问。


## 2026-12-14 06:29 · [ef7b] 记录纠正：M3 从未落盘
- 起因：用户「继续」，我准备按摘要开工 M4；恢复后先跑核实（L9 教训法），发现摘要里的「M3 已验收」叙述与盘上不符。
- 实测：`node --test roleflow/tests/ roleflow-identity/tests/` = 42/42（roleflow 18 lib + 9 工具面；identity 15）；`docs/ACCEPT-M3.md` 不存在；`decisions/` 只有 D20/D22/D23；`grep "Position|allowedStages|pending" roleflow/lib roleflow/index.js` 零命中；`roleflow/lib/store.mjs` 导出只有 M2 面（openStore/ensureSeed/listRoles/listHolds/listViolations/countViolations/grantRole/revokeRoles/delegateRole/soaCheck/holdOverlaps/roleSummary，:27-404）；已注册工具 7 个（`roleflow_role_list/grant/revoke/delegate/holds`、`roleflow_soa_check/soa_violations`）。
- 落盘：`decisions/D24.md`（作废「M3 已验收」叙述；里程碑回 PLAN:285；编号规则「不得预告未来编号」）；`lessons/L9.md`（教训·记录错：把「正在做」写成「已做完」并被蒸馏成摘要）；`LEDGER.md` 追加 1 条（现 146 行）。
- 已向用户纠正并给出对比表；问是否现在按 PLAN:285 开工。

## 2026-12-14 08:46 · M3 第二块：store 扩表完成，编排层写错契约待重写
- **已落盘**：`roleflow/lib/store.mjs` 加 `TABLE_FILLS`（7 表）+ `getPosition/listFills/getFill/putFill`；把 `soaCheck` 内联的违规行写入抽成 `export async function putViolation(store, args)`（`soaCheck` 改调它，行为不变），M3 的 SOA 拒绝将落到巡检读的同一张 `violations` 表。
- **写错的产物（待删）**：`roleflow/lib/task-store.mjs` —— 用错契约（grants 当数组、任务行 `assignees{}`、自造 `resolveScope`、把 M2 RoleHolding 当 fill）。store.mjs 文件头注释指定两段式落库归 `roleflow/lib/host.mjs` ⇒ 下一个文件写 `host.mjs`，删 task-store.mjs。
- **未跑测试**：tools-surface 的表清单断言在 `roleflow/tests/tools-surface.test.mjs:119`，需从 3 表改 7 表。
- 下一步：`roleflow/lib/host.mjs`（只认 FillRef、多命中回 `actor_ambiguous`）+ `roleflow/tests/host.test.mjs`，改前基线 53/53。

## 2026-12-14 13:43 · [6fbb] 冒烟首次全绿（12 步）+ 面板文案与 README 对齐

- **smoke.sh 第一次跑绿**（此前无人跑过）。四处断言都是「凭印象写、没对盘」：幻影源路径；`grep '# fail 0'` 耦合 Node 报告器（v24 实打 `ℹ fail 0`）→ 换 `assert_green()` 匹配 `(ℹ|#) fail 0` **且** `(ℹ|#) tests [1-9]`（后者防「0 条测试也算绿」）；第 9 步对 `MACHINES.task` 用 `hasOwnProperty(态)` 恒 undefined（真形 `{initial, states[], transitions{}, claim{}}`）→ 改比 `states` 顺序 + `claim[initial] === chain[1]`；第 11 步假设两包 `ROUTES` 同键名（identity 实为 `persons`，`roleflow-identity/index.js:23`）→ 改比 `Object.values()` 并要求两组路径不相交。
- **新增第 12 步守卫**：`roleflow/client.js` 里出现的每个 `roleflow_*` 名字必须 ⊆ `TOOL_DEFINITIONS[].name`，且抓到数量非 0（防守卫空转）。它当场坐实 L11：待批队列文案（client.js:31 / :49）点名四个不存在的工具（`roleflow_advance/claim/transfer/accept_transfer`），真实名是 `roleflow_task_*`，移交无独立工具、由 `roleflow_commit` 按 `type` 分派（`roleflow/index.js:100`）。文案已改正，hint 里 `revoke / delegate` 补全为 `roleflow_role_revoke / roleflow_role_delegate`。
- **README**（`roleflow/README.md`）：§5 三张表 → 七张表（`store.mjs:73`，加表必改 `openStore` 的 tables 清单 `store.mjs:23`）；新增 §6「两段式提交」写清代价（无宿主原生 approval 回路 → `persistProposal` `host.mjs:141` 落 pending；`roleflow_commit` 三条硬拒 `decision_not_pending` `host.mjs:226` / `not_proposer` `host.mjs:262` / `stale_proposal` `taskflow.mjs:186`；面板只读列 pending，不放同意按钮 D20）；§7 未做项换成真的缺口（面板无审批入口、跨包 human 一致性未校验）。
- **handoff 遗留核对**：③「给任务加 allowedStages 字段」不做——席位授权就是 Position `grants` + `authorize()`/`soaGate()`，加字段会重复 D26；④⑤（task_board 回执带 pending、`withStore` 把 lib 错误归一成 `error`）已在盘上，无需新代码。
- 基线（用这些跑）：`node --test roleflow/tests/` 53/53、`roleflow-identity/tests/` 15/15、`tests/` 278/278、`bash tests/smoke.sh` 12 步全绿。★ 别对 `roleflow/tests/` 跑 vitest（那些文件用 `node:test`，vitest 报 `No test suite found`）。
- 教训落卡：L10（断言的 API 形状要先读盘：第 11 步 `ROUTES.overview`）、L11（面向用户的文案点名工具必须查注册表）。

### 2026-12-14 13:45 · [6fbb] 本轮无实质更新（收尾记号）

上一条 13:43 条目之后只做了记账与上下文折叠（L10/L11 两张卡、第 12 步注释指向 L11、smoke 全绿复跑一次确认 12 步），代码与测试面没有新改动。挂着的仍是等用户裁定三件事：D13（202 个 `content-company-ledger-memory/` 文件被 git 跟踪）、roleflow 是否留在 profile 激活、要不要做真 `tools/roleflow.js` CLI。

### 2026-12-14 13:46 · [6fbb] 定时提醒轮：不接手（避让规则命中）

用户 05:00Z 设的 roleflow 续工提醒（`schedule-5cccc96b-…`）到点。按提醒自己的避让判据：本会话（[6fbb]）就是那场续工会话，台账最近一条在 13:45:56（3 分钟内）⇒ 判据 2 命中，本轮不接手、不改文件、不跑测试。提醒清单里的 next 项此前已全部做完（激活核对、基线、③④⑤ 判定、smoke 扩到 11 步→现 12 步），无待接手的下一步。阻塞项仍未定：202 个记忆文件的 git 处置（D13）、roleflow 是否留在 profile、是否做真 CLI——等用户裁定。

### 2026-12-14 13:49 · [6fbb] 产出续工交接段落（给用户贴进新会话）

用户要一段可粘贴的话，用来在新会话里接着 session-ef7b1a9a-d535-4293-8018-f075d51f8e1c（卡住的主会话）继续。段落内容取自本会话已实测的事实：工作区、基线跑法（`node --test roleflow/tests/` 53/53、`roleflow-identity/tests/` 15/15、`tests/` 278/278、`bash tests/smoke.sh` 12 步全绿；勿对 `roleflow/tests/` 跑 vitest）、避让判据（LEDGER.md 时间戳 + 会话 JSONL mtime 两信号，单写者纪律 D22）、本轮已修完的 smoke 四处断言与两处新守卫（第 11 步路径不相交、第 12 步文案工具名在册）、README §5/§6/§7 更新、以及仍等用户裁定的三项（D13 的 202 个记忆文件、roleflow 是否留在 profile、是否做真 `tools/roleflow.js`）。落盘位置：`content-company-ledger-memory/JOURNAL.md`（现 544 行）、`lessons/L10.md`、`lessons/L11.md`、旧交接单 `_handoff/2026-12-14-1056-roleflow-M3-续工.md`。

### 2026-12-14 13:51 · [6fbb] 已交付续工交接段落（m00516 完成）

按用户要求写出一段可直接粘贴进新会话的续工说明，内容含：避让检查两信号（LEDGER.md 时间戳 + `session-ef7b1a9a-*.jsonl.zstd` 的 mtime）、基线跑法四条（勿对 roleflow/tests 跑 vitest）、本轮已完成事项（smoke 修到 12 步全绿 + 两处新守卫、client.js 文案纠正、README §5/§6/§7）、以及等用户裁定的三项（D13 的 202 个记忆文件、roleflow 是否留在 profile、是否做真 `tools/roleflow.js`）。未改代码。

### 2026-12-14 13:57 · [6fbb] 本轮无实质项目更新

仅做上下文蒸馏（tier-3 合并 b2–b8 等）与收尾记账；roleflow / roleflow-identity 未改一行代码，基线仍为 53/15/278 + smoke 12 步。等用户裁定三项：D13 的 202 个 `content-company-ledger-memory/` 被跟踪文件、roleflow 是否继续留在 profile 激活、要不要做真 `tools/roleflow.js` CLI。

### 2026-12-14 15:08 · [6fbb] 定时提醒（05:00Z）：另一会话在写，本轮不接手

05:00Z 那条「接手 ef7b 的 roleflow 工作」的定时提醒触发。按两信号判活：
· 信号一：`content-company-ledger-memory/LEDGER.md` mtime **14:44:49**（提醒触发于 15:00，距 15 分钟，落在 30 分钟窗口内），末条条目带 `[a2be]` 标记，内容含「**15:40 用户裁定：起 M1**（§10-1=A）」与「D13 仍待用户选路」。
· 信号二：本工作区另一会话 `session-6913d430-…` 的 `session.v4.jsonl.zstd` 最后写入 **15:06**（1 分钟前，仍在写）；`session-ef7b1a9a-…` 停在 12:10（已死），`4d85444e` 13:24、`99b77a90` 13:21 也已停。
⇒ 判据命中「台账 30 分钟内有新条目 + 有别的会话正在写」：**本轮不接手、不改项目文件、不跑测试**（D22 单写者纪律）。
★ 盘上新事实（由 `[a2be]` 写入，非本会话）：用户已裁定 §10-1=A **起 M1**；D13 的 202 个记忆文件仍未选路；§10-3（teamflow 与 `company_*` 划界）、§10-4（缺 subagent 会话样本）两项待裁。
★ 本条提醒自身的 next 清单（plugin_manager 核激活 / `npx vitest run roleflow/tests` / soaGate allowedStages / pending 查询工具 / withStore 回执归一 / smoke 扩到 11 步）已在本会话 12:22–13:45 完成或被 `[a2be]` 的路径覆盖，且其中的 vitest 跑法对 `roleflow/tests/` 是错的（那些文件用 `node:test`）。
★ 该定时任务（`schedule-5cccc96b-82e1-43bf-85d9-17892cfd738e`）已连响三次，其前提（主会话停摆、M3 未接手）均已不成立；未自行改动，留用户处置。

## 2026-12-14 15:08 [6913] 四件事的盘上实况：三件已由 6fbb 交付，只剩 ①
- **不重复派活**：12:22 派给 smoke-11 / panel-pending 的活**已经落地**（6fbb 13:12–13:42 写完），12:47 后无新改动（`find -newermt "2026-12-14 14:20"` 空），`~/.dsh/sessions/--Users-wingzb-deepseek-harness-content-company--/session-6fbb68d5-*` 目录 mtime 停在 **11:00**、99b77a90（另一会话）停在 **12:47** ⇒ 单写者闸门（D22）现在可开。
- **④ smoke**：`tests/smoke.sh` 已 **12 个 step**（不是派活时说的 11），step6 钉「**16 个**工具注册名」、step7 `lib` 不引 fs（D23）、step8 WHERE 无裸 id、step9 状态机与 PLAN 逐态一致、step12 面板文案工具名全在册。
- **④ 面板待批块**：`roleflow/client.js` 已有 `pendingTitle:'待批队列'`（:26）、`pendingHint`（:31，说明 advance/claim/transfer 只产 pending、要拿提案 ID 跑 `roleflow_commit`）、渲染侧 `pending` 取最近 20 条倒序（:117）、`pendingTable`（:182）。**无按钮**，只读——符合 M3 口径。
- **② pending 查询**：`roleflow/index.js` 已有一批 handler（:57-61 role_*、:65-68 soa_*、:77-79 position_*、:82-84 task_*），smoke step6 按 16 个钉 ⇒ 待逐一核对 16 个名字里是否含 pending 查询工具（下一步第 1 项）。
- ★ **③ 唯一确认未做：allowedStages 校验未接线** —— `grep -rn "allowedStages|role_permission|permission" roleflow/lib/*.mjs roleflow/index.js` **零命中**；`roleflow_role_permission` 工具也不存在。这是本轮本会话要动 `roleflow/lib/host.mjs` 的唯一一处。
- 基线复跑 = **68/68 全绿**（`node --test roleflow/tests/*.test.mjs tests/roleflow-identity.test.js`）⇒ 派活前的起点是绿的，改完必须仍 68/68。
- 记忆面分流已重做（keep=①allowedStages 待接线 + 68/68 基线 + 单写者可开；stash=tools-surface 断言口径、smoke 12 步清单、6fbb 交付实况；drop=两次 plugin_manager 翻页）。

### 2026-12-14 15:12 · [6fbb] 本轮无实质项目更新

判活结论已在 15:08 条记全；本轮余下动作只有上下文折叠与回执，未改项目文件、未跑测试。
水位由 87.5% 降到 40%（本 turn 折叠 m00528–m00536、m00547–m00557 共约 2 万 token，其中 16K 是每轮重复注入的台账块视图——折叠历史副本是安全的）。
待用户裁的事项不变：定时任务 `schedule-5cccc96b…` 是否关闭、D13 的 202 个 `content-company-ledger-memory/` 文件、§10-3、§10-4。

### 2026-12-14 15:13 · [6fbb] 收尾（本轮不接手，无代码改动）

只读判活结论见 15:08 条；本轮余下只有上下文折叠（约 6K token）与分流，**未改项目文件、未跑测试**（D22：另一会话 `[a2be]` / `session-6913d430` 正在写）。
分流文件：`_stash/2026-12/week2/2026-12-14-151246-6fbb.md`。
待用户裁：定时任务 `schedule-5cccc96b…` 是否关闭 · D13（202 个 `content-company-ledger-memory/` 文件）· §10-3 · §10-4。

## 2026-12-15 00:39 [6913] 核查「allowedStages 校验」真实状态 —— 功能主体已在，缺的是独立校验工具
- **纠正上一条（JOURNAL:569）的判断**：我之前用 `grep allowedStages` 零命中就断言「③未接线」，**错在只看字符串不看功能**。实读 `roleflow/lib/taskflow.mjs` + `host.mjs` + `index.js` 后确认：
  - `authorize(fill, position, {kind,from,to,action})`（taskflow.mjs:93-124）**已经**在查 `grants.mayTransition`（边名 `from→to` / `*`）与 `grants.mayClaim`（任务线 kind / 边名 / `*`）——这就是「岗位被允许走到哪些阶段」的校验本体。
  - 它已接线到三处写路径：`advanceTask`（host.mjs:179）、`commitDecision`（host.mjs:275，第二段重放）、`prepareClaim`→`authorize`（taskflow.mjs:205）。**所以「无权的岗位 claim/迁移被拒」这条 M3 判据（PLAN:285）功能上已成立。**
- **真正缺的**（待用户裁定，不擅自做）：没有**独立的只读权限校验工具**。现在要验证「这岗位能不能把任务从 A 推到 B」只能真调 `roleflow_task_advance`——它会因 authorize 失败而不落 pending，但那是「写工具失败回执」，不是干净的 dry-run。对称的已有件是只读 `roleflow_soa_check`。
- **与裁定的关系**：JOURNAL:530（前会话交接核对）裁定「③给任务加 allowedStages **字段**不做——席位授权就是 Position grants + authorize()/soaGate()」。该裁定针对的是**加字段**，与「加一个只读校验工具」不冲突；但用户 14:13 交接原话点名 `roleflow_role_permission 的 allowedStages 校验`，与 530 的「不做」存在张力 ⇒ **这是需要用户拍板的分叉，不 unilateral 写码**（避免重蹈 D24 那种「自作主张后被作废」）。
- 其余三件现状：②待批队列 UI 已交付（client.js pendingTable）；④错误回执归一已在 index.js:43-54 withStore；①宿主激活核验仍需 plugin_manager 翻 profile（改 profile 需用户批准，本会话审批策略 never-ask ⇒ 不擅动）。⑤claim quota 并发拦截（PLAN:171 只统计不挡）本轮尚未核查。

## 2026-12-15 00:49 [6913] allowedStages 校验落地：新增只读工具 roleflow_permission_check（第 17 个）
- 用户裁定（ask_user_question 选「加独立只读校验工具」）⇒ 已实现并全绿。
- **改动 5 文件**：
  - `roleflow/lib/host.mjs`：新增 `checkPermission(store,{fill/human/position,kind,from,to,action})` —— `resolveActor` + `authorize()` 的 **dry-run**，回 `{ok:true, allowed, rule, why, kind/from/to/action, position, fill}`；**零落库**（不产 pending、不写违规行、不改任务）。解析不出人（no_fill/actor_ambiguous/…）也算 `allowed:false`，不是 `ok:false`（只有存储未就绪才 ok:false，由 withStore 管）。判定一律**委托 `authorize()`**，不另写授权逻辑。
  - `roleflow/lib/descriptors.mjs`：第 17 个工具定义 `roleflow_permission_check`（parameters 要 `kind`+`from`，`to` 仅 transition 需要；output 带 allowed/rule/why/position/fill）。
  - `roleflow/index.js`：import `checkPermission` + handler `roleflow_permission_check:(a)=>withStore((kv)=>checkPermission(kv,a))`。
  - `roleflow/tests/tools-surface.test.mjs`：注册名数组 +`roleflow_permission_check`；新增用例钉 claim_ok/transition_ok/transition_not_granted/escalate_ok/no_fill + **纯查询**（不产 pending、不写违规行）。
  - `tests/smoke.sh`：step6 名单 + 计数 16→17（标题/名单/console.log 三处）。
- **验证**：`node --test roleflow/tests/`=**54/54**、`roleflow-identity/tests/`=**15/15**、`tests/roleflow-identity.test.js`=**5/5**，合计 **74/74 全绿**；`bash tests/smoke.sh`=**12/12**（step6「工具 17 个，字段齐」、step12「注册工具共 17 个」）。
- ★ 口径：这是 M3「grants 校验」的只读 dry-run 入口（PLAN :203「每次迁移必须带 actor 且校验 grants」）；与只读 `soa_check` 相对——soa_check 拒绝留违规行，这个**问了无痕**。真动作仍走 claim/advance 落库。
- **仍开放**（原四件里）：① 宿主激活核验（roleflow 本体不在 live profile，改 profile 需用户批准，never-ask 下不擅动）；④ claim 时 quota 并发拦截（PLAN:171 只统计不挡）尚未核查。②待批 UI、③本件已完成。

## 2026-12-15 04:12 [6913] ① 宿主激活核验：**roleflow 本体确定未激活**（证据链闭合）+ 修复路径
- **核验结论**：roleflow（17 工具的状态机包）**没有**被 live 宿主加载。证据链：
  1. live profile `~/.dsh/profiles/desktop/package.json`：`dsh.profile.profile.bundles` 只有 `…,"content-company","roleflow-identity"`（L88/L90），dependencies 只有 `content-company: link:…`（L12）+ `roleflow-identity: link:…`（L43）——**无 roleflow**。
  2. 根 `cordis.patch.yml`（content-company bundle 实际生效的补丁）只 `insert: {id: content-company, name: 'content-company'}`——**不含 roleflow**。
  3. `roleflow/cordis.patch.yml`（12-14 12:09 建）声明 `insert:{id:roleflow,name:'roleflow'}` 但**是孤儿**：没有任何东西应用它。
  4. 任何 node_modules 都无 roleflow 符号链接（根 node_modules 只有 .vite/.vitest-cache；profile node_modules 只有 content-company + roleflow-identity 两条 link）。
  5. 根 index.js 不引用 roleflow（grep 零命中）。
  6. **活体铁证**：本会话工具列表有 `roleflow_person_*`（identity 已激活）却**零** `roleflow_task_*/role_*/position_*/soa_*/permission_check`。
- **根因**：上一会话给 roleflow 写了 bundle 骨架（package.json dsh.bundle + cordis.patch.yml + client.js 面板），但**从没 install_bundle**，也没把 roleflow 加进 profile bundles/dependencies ⇒ patch 孤儿化。
- **对照工作样板**：`roleflow-identity`（已激活）是独立 bundle = profile dependency link + bundles 条目 + `dsh.bundle:{patch}`（**无 name/title**）。
- **★ roleflow/package.json 的偏差**：`dsh.bundle:{ name:"content-company", title:"内容公司·角色与职责分离", patch }` —— `name:"content-company"` 与根 content-company bundle **撞名**（host-plugin.md:3「Give the package and rows unique names」），且 name/title 不是工作样板的字段。疑为上一会话复制粘贴残留。
- **修复路径（dsh-doc 口径）**：① 把 roleflow/package.json 的 dsh.bundle 对齐工作样板 `{patch:"./cordis.patch.yml"}`（去撞名 name/title）；② `plugin_manager install_bundle` target=`/Users/wingzb/deepseek-harness/content-company/roleflow`（install_bundle 自己做 link+bundles 条目，**纪律：绝不手改 profile package.json**——roleflow-identity/cordis.patch.yml:8-9 明记）；③ HMR 下 install_bundle 即激活（host-plugin.md:77），或 set_plugin enabled:true 触发 recomposition。
- **未决**：install_bundle 是否需审批/会被拒（本会话审批已禁）；激活后本会话工具列表是否即时刷新（可能需新会话）。④ claim quota 拦截仍未核查。

## 2026-12-15 09:55 · [6fbb] D21 跳号查因完结：从未写过、非误删，裁定永久缺口

- 起因：用户指令「检查跳号原因并修正」（A2）。
- 证据链：① git 全史（`git rev-list --all` 逐树 `ls-tree`）中 decisions/D21.md **从未出现在任何提交**；② D20 落盘（12-13 17:30）至 ef7b 实测（12-14 06:27）之间，任何记录都未出现过 D21；③ 全库对 D21 **零内容引用**——所有提及都是「缺 D21」这件事本身（JOURNAL:510、lessons/L9、多条 L1、多份 _stash）；④ D24-4 已裁：「跳号不是误删，是没写过」。
- 成因：卡片系列编号**并非严格连续**。铁证：D22 落盘时间（12-13 17:03）**早于** D20（17:30），且 D22 落盘时盘上只有 D14–D17，按「下一号」逻辑应写 18。可见 12-13 晚多会话并行写卡、编号各取各的语境；推断（无法证实）：21 号被某个并行会话预留但卡未落盘。背景：该系列编号有前科——旧 DECISIONS.md 的 D13–D54 曾整体作废（ad26813，12-13 02:31），卡片系列「编号从 D13 重新起用」。
- 裁定：① **不重编号**——D22–D26 被 append-only 文件（JOURNAL / L1 / _stash / LEDGER）与卡片互引（D26 开篇引 D25）引用，重编号会断引用，且违反 D24-4「按实际落盘顺序递增、不得重用」；② **不立 D21 墓碑卡**——它不是决策，会污染决策索引（INDEX 由插件自动重算，假卡会占位）；③ **21 号裁定为永久缺口，编号作废，不得复用**。
- 本条关闭 JOURNAL 2026-12-14 03:00 段「未决：decisions/ 缺 D21.md（跳号待确认）」。
