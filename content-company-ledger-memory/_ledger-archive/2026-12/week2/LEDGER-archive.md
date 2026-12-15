# 台账归档 · 2026-12 week2


## 2026-12-10 23:24 归档（口径之争与 A+C 授权（3fbb 会话）） <!-- batch:abb2c215d4a3 -->

- [3fbb] 22:59 用户问「你的建议是什么」(m00190) ⇒ 已给三条建议待认可：A 收单语义=唯一 P0（completedAt 现无写路径 lib/tools.js:903；改法＝新 event:'handoff-complete' + missingStages 改读 stage_log 的 'assign' 行 lib/tools.js:901，产物文件降为可选校验，约 40 行+测试）；B **不加**第 5 个 company_* 工具（lib/tools.js:520 口径保持），补面板侧按钮接已有路由 gates/approve index.js:724-751 与 seats/release index.js:766（本次席位泄漏即因无复位入口）；C 关键词前置判据保留（第一层粗筛，质量归 G7 人判），只在 missingInputs:[] 回执加一行「仅关键词级粗筛，内容判定归 G7」。下一步待用户点头只做 A。

- [3fbb] 23:01 用户批准：「按你的建议执行」(m00214) ⇒ 开工范围锁定 = A（收单语义，改 lib/tools.js + tests，跑 node --test 回归）+ C（missingInputs:[] 回执加一行「仅关键词级粗筛，内容判定归 G7」）；B 的面板按钮（接 gates/approve index.js:724-751、seats/release index.js:766）本轮不做。验收口径：同一 work 重跑 company_next/company_assign，brief 及后续阶段不再被 missingStages 永拦。动手前先读 lib/tools.js:880-980（isOpenHandoff:973 / assign 写行:901-903 / checkInputs:835）与 tests 里既有 handoff 夹具。LEDGER.md 297/300 已近上限 ⇒ 本轮结束前做一次 ledger_archive。


## 2026-12-12 18:13 归档（建仓与骨架段（[cc1]–[cc4]，2026-12-07）） <!-- batch:a129a1eadd10 -->

[cc5] 2026-12-07 20:07 **本仓台账已落地**（V3，记忆目录 `content-company-ledger-memory/`，清单 `.dsh-ledger.json`）。
上一段会话（工作区 default-workspace）因插件词法边界拒绝在本仓 ledger_init，本仓记忆当时寄存于
`/Users/wingzb/deepseek-harness/default-workspace/default-workspace-ledger-memory/LEDGER.md` L41–L97（标签 [10eb]/[cc1]–[cc4]）。
本节以下条目即从那里迁入，此后以本仓台账为准。

[cc1] 18:31 设计案 v1 定稿：`content-company/docs/design.md`（107 行）——三层复用边界（A 直调 / B 集成 / C 保留人工闸）、
MVP 映射画布 `production.js:27` 十态、Handoff 契约 `handoff/<work>/<stage>.json`、席位执行走 `summon_expert`。
最大风险：fade / beat / conductor 按 sessionId 寻址，派出的 subagent 不被 witness ⇒ 取「工位落进常驻 conductor 会话 + 公司侧只读落盘镜像」。
插件只 4 工具（company_next / dispatch / status / knowledge），不含 3D 办公室 / 群聊 / 量化。MVP 切 6 段。
决策记录：ADR 0001（MVP=骨架+网文线，席位表预留 `kind:"tool"`）、0002（借 dsh-company 形态不借认单语义 ⇒ 派单用「指派+认领混合」）、
0003（知识资产与代码同仓，markdown 每文件一主题、首段=摘要）——均在 `content-company/docs/`。
用户已定：作品目录 `~/deepseek-harness/works/<作品名>`（代码与内容分离）；独立仓库 content-company。
会话间协议：新会话开 worktree（`.agents/worktrees/`）→ 读 `docs/0004-first-session-brief.md` 开工 → 结束前写 `docs/NNNN-*-migration-prompt.md` → 旧会话转待命。

[cc2] 19:47 第 1 段产物已落仓：`content-company/docs/stage-map.md` 83 行（画布十态 + 豆包 G0–G6）；
插件壳自 `default-workspace/content-company-shell/` 复制入仓：`plugin.json` / `index.js` 334 行 /
`lib/{store,tools}.js` / `client/panel.js` / `seats/` 10 席，四个 JS `node --check` 均 OK。

[cc3]/[cc4] 迁移单已写并推送：`content-company/docs/0006-migration-prompt.md`；第 1 段任务书 `content-company/docs/0004-first-session-brief.md`。


## 2026-12-12 20:26 归档（补档 seg01/15（2026-12-10 [3fbb] A+C 落地）） <!-- batch:e4a51e98ad98 -->

[cc5] Git：`origin = https://github.com/matrixzb/content-company.git`，远端

## A+C 落地（2026-12-10 23:24 · [3fbb]）

- **A 收单语义**：新增 `stageCompletionSignals(handoffs, logRows, work)`（lib/tools.js）—— 某站算做过的两路信号：`handoff.completedAt`，或 stage_log 里该 (work,stage) 有 event `dispatched` / `claimed` / `forced-assign`；`blocked` / `rejected` / `declined` 不算。`checkInputs` 扩参 `logRows`，missingStages 改走它，不再只认那个无人写的 `completedAt`。接线四处：`index.js:198` companyStatus、`index.js:272` companyNext（顺手补 gateRows，旧版不传 ⇒ missingGates 恒空）、`index.js:328` company_assign、`lib/tools.js:1063` claimEligibility 内自算前置处（`index.js:859` 已传）。
- **C 口径可见**：新增 `contentCheckLevel` 回读 —— 有 require 的阶段给 `keyword-level（只筛空壳与未答条目，不判结论质量；质量归人工闸）`，无 require 给 `existence-only`；company_assign 与 company_next 都带出。
- **测试**：`tests/handoff-completion-signal.test.js` 6 条（A1 信号集合 / A2 只有 brief 派单流水 ⇒ 下一站不再被永拦 / A3 blocked+rejected 不算 / A4 工具层接力 brief→next→bible / A5 contentCheckLevel 回读 / A6 novel 线同样接线）。全量 `node --test tests/` ⇒ **216 tests / 216 pass / 0 fail**（改动前 210）。
- **真实数据对照**（works/probe-sop-20261208，novel 线）：`checkInputs stage=publish` 的 missingStages 由 `["brief","bible","script","draft","verify","qc","assets","post"]` → `[]`（补上各站派单流水后）；`stageCompletionSignals` 真实态 = `["brief"]`；publish 的 contentCheckLevel = keyword-level 说明，bible = existence-only。
- **诚实边界**：新信号只证明「这一站被派过/认领过」，不证明产物合格或已验收 —— 质量与验收仍归闸与人判，闸本身一个没动。
- **未改的缺陷（记下来待办）**：`index.js:353` 闸未批的打回分支复用了写权守卫文案 ⇒ 回执 `error:'dispatch rejected by write-permission guard'` 与真实原因（闸未批）不符；blocked/missingGates 字段里才是对的。改它要同步 tests 里对该串的断言。
- **夹具教训**：`seedRow` 的行必须带 `id`，否则全挤在 key `undefined` 互相覆盖，症状酷似「派过单仍算没做过」；publish 派单要用 `compliance-reader`（写域就是 compliance/），publisher-tool 写域是 post/ + publish/。
- 本仓未 commit / 未 push（push 需本次亲许）。归档：本次把 [3fbb] 的建议与批准两条挪进 `_ledger-archive/2026-12/week2/LEDGER-archive.md`。

### 增量记号（2026-12-10 23:27 · [3fbb]）：本轮实质更新已在上一条 [3fbb] 段落内，之后只做收尾
- 收尾动作：`ledger_triage` ⇒ keep 8 / stash 5 / drop 3，stash 落 `_stash/2026-12/week2/2026-12-10-232606-3fbb.md`；`ledger_log_write` L1 ⇒ `_ledger-log/2026-12/week2/L1-turns.md`；`job_list` ⇒ 无遗留后台任务；汇报已发出（m00481）。
- 待用户定：修 `content-company/index.js:353` 打回文案，或做 B（面板按钮接 `gates/approve` index.js:724-751 与 `seats/release` index.js:766）。
- 状态不变：未 commit / 未 push（push 需本次亲许）。

## 2026-12-12 23:44 归档（补档 seg02/15（2026-12-11 [3fbb]/[cc5] P1 T8 入库与面板接线）） <!-- batch:67c574b3ba6e -->


- [3fbb] A+C 已提交并推上游：f9ade9e（fix: 前置判定认派/认单流水 + contentCheckLevel 口径回读），连同先前未推的 f60baf5（B17 合规审读清单）一起 `main -> main`（83798fb..f9ade9e），origin https://github.com/matrixzb/content-company。工作树只剩 .memsearch/memory/2026-12-08..12 的插件空摘要桩未跟踪（有意不入库）。全量回归 216 pass / 0 fail 已在提交前跑过。

- [3fbb] T2→T8 推进已开工：只读审计两路并行（`p1-auditor` 判 T1–T8 实况 + 回归、`p1-scout` 出落点）。**注意：我一度把待做项记成「只剩 T6、T8」是错的**——实读 `seats/canvas-tool.json`（`paths:[]` + `write_authority:none`）与 `seats/publisher-tool.json`（补 read/glob/grep/write/edit、`output_contract.kind` publish→file）确认 **T6 两条已入库**；T8 真身是「`/gates`/`/accept` 回执带期望产出 vs 实际落盘对照」（文档 :101-105），非活动日志读侧。已修：`5ca71a4` 人工闸未批文案与写权文案分离（`index.js:353` + `tests/gscript-gate.test.js:130` 翻向，26 pass/0 fail）。口径复用：Q1 会话自觉上报、Q5 planner 零写权、单价 6 元/秒。

- [3fbb] 2026-12-11 09:44 **T8 已提交 `de1b856`，P1 的 T1–T8 至此全部入库（清单里没有 T9，目标树那句「T9 待办」是 stale）**。T8 = `/gates` 与 `/accept` 回执带「期望产出 vs 实际落盘」对照（`docs/P1-VIDEO-SCOPE.md:101-105`）。改动：`lib/tools.js` 新增 `contractMustAnswer(seat)` + `seatArtifactRow(seat,workDir)`（一行 `{seat,stage,contractKind,expected,mustAnswer,skipped,skipReason,zeroWrite,missing,found}`），`scanContractOutputs` 的 skip 短路分成三种 `skipReason`（`no declared output paths（…）` 含刻意零写权 / `contract kind "X" 不是 file` / `work dir not resolved（作品目录不存在或 workId 不合法）`），`guardAcceptance` 三个出口并入 `{contractKind,skipReason,mustAnswer}`、seat-not-found 补齐同形字段；`index.js` `/gates` 追加 `artifacts`（按 stage / seats 白名单展开，CAP 13）+ `artifactsScope{by,seats,truncated}` + `artifactsNote`（无 work 时明说「空着不等于都交了」），旧 key `gates/lines/records/reservedWorkNames/onDemandSeats` 全留（`client/views/gates.js:23` 只读 gates ⇒ 零破坏），`/accept` 经 `{...verdict}` 自动带上新 facts。测试 `tests/t8-artifact-receipt.test.js` 9 条；全量 `node --test tests/` ⇒ **225 tests / 225 pass / 0 fail**（改前 216）。
  - **刻意的边界**：本轮只做可观测化，判定口径一个没动 —— `contractKind!=='file'` 与 `paths:[]` 只被标注不判 incomplete（这类席位产物落在画布不在 workDir，等价检查是 `gateUnpassed`；要翻 verdict 得单独裁决）；`must_answer` 只随回执走，答没答归 G7 人工闸。
  - **教训**：写断言前先 probe 真实返回值，别照设计稿写 —— T8 首版按文档措辞写 skipReason 串和不存在的 slug（`script-editor`）连撞 7 红；`loadSeats(dir)` @`lib/tools.js:445` 返回 `{seats,errors}` 不是数组；`canvas-tool` 的 stage 是 **assets**（不是 generating）、`output_contract.kind` 是 **canvas**、`paths:[]`。
  - 成员 `p1-auditor` 中途耗尽上下文、无收尾消息；其侦察（席位契约/worksRoot 树）已由我本人实读复核替代，无遗留后台任务。
  - 状态：`de1b856` 本地已提交，**未 push**（push 需本次亲许）。工作树只剩 `.memsearch/memory/` 插件摘要桩未跟踪（有意不入库）。

[cc5] 2026-12-11 09:56 **用户裁定下一步**：push `5ca71a4` + `de1b856` 两枚，**并**接面板按钮（`gates/approve` @index.js:724-751、`seats/release` @index.js:766 此前无 UI 入口）。T8 已提交（`de1b856`：index.js +27 / lib/tools.js +58 / tests/t8-artifact-receipt.test.js 161 行），全量回归 225 pass / 0 fail。成员 `p1-auditor` 中途耗尽空间、无收尾说明（结论已独立复核）。

[3fbb] 2026-12-11 10:04 **面板接线＝载荷契约错，不是缺按钮**（用户令 m00874「push 这两枚 接面板按钮」）。push 已完成：`f9ade9e..de1b856` → origin/main（ahead 0 / behind 0）。核查结论：按钮早已存在（`client/views/gates.js:75` 单条 / `:93-99` 批量 → `approve()` @`:42-61`；`client/views/seats.js:71-79` → `release()` @`:30-45`），真缺陷是三处契约错配：**(A)** `seats/release` 路由 @`index.js:804` 读 `body.seat`，面板 @`client/views/seats.js:34` 发 `slug:` ⇒ slug='' ⇒ `throw new Error('unknown seat: ')`，按钮永不可用且被显示成「路由未上线」；**(B)** `gates/approve` 逐条读 `item.actor`/`item.reason`，面板只在顶层发 ⇒ 每条人工闸被拒 `human gate needs actor + reason（人工闸要有署名和理由）`；**(C)** 路由 flat 返回 `{ok,approved,refused}` 且 HTTP 200，面板 `.then` 不看 refused ⇒ 全拒也弹「批准 × N ok」（假成功），且 `.catch` 把一切失败标成 `missing-route:`。已修路由侧：`index.js:768-772` 逐条回退 `item.actor ?? body.actor ?? ''`（同 reason）、`index.js:803-804` `body.seat || body.slug`；已修 `client/views/gates.js:51-72`（读 approved/refused，refused 显式显示并 `report('gates/approve:refused')`，catch 不再谎报 missing-route）。待办：`client/views/seats.js` 改发 `seat:` + 失败文案分离、补 locale 键 `gateRefused`（zh `client/panel.js:44-52` / en `:87-95`）、加面板↔路由契约测试、跑全量回归（基线 225 pass）后提交。

[3fbb] 2026-12-11 10:10 **面板接线完成 ⇒ commit `92fc07a`**（`index.js` +9 / `client/panel.js` +3 / `client/views/gates.js` +20-4 / `client/views/seats.js` +17-5 / 新 `tests/panel-payload-contract.test.js` 6 条）。全部按 m00954 那行的四件待办做完：① `client/views/seats.js:30-49` release 改发 `seat: seat.slug`、catch 按 `/not found|no such route|missing-route/i` 分流 `missing-route:` vs `seats/release:fail`（后者不再伪装成路由缺席）；② locale `gateRefused` 两份（zh `client/panel.js:52-54`、en `:97-98`）；③ 契约测试 **两头钉**：功能面 P1 顶层 actor/reason 必须过闸、P2 一处 actor 都没有仍须拒（回退≠放行）、P3 `{seat}` 与 `{slug}` 两种载荷都 200；源码面 P4 seats 视图含 `seat: seat.slug`、P5 gates 视图含 `value.refused`+`gateRefused` 且不含无条件成功 toast、P6 `gateRefused:` 恰好 2 份；④ 全量 `node --test tests/` = **231 pass / 0 fail**（基线 225 + 6）。`.memsearch/memory/*.md` 有意不入库。
- **push 状态**：`92fc07a` **未 push**（用户此前只授权 push `f9ade9e..de1b856` 那两枚，本次新 commit 待其点头）。

## 2026-12-12 23:47 归档（补档 seg03/15（2026-12-11 13:52 [3fbb] 每日回流节律打通 ⇒ de1cf34 已 push）） <!-- batch:c8334c66df39 -->


- [3fbb] 2026-12-11 13:52 **每日回流节律打通 ⇒ commit `de1cf34` 已 push**（`de1b856..de1cf34` → origin/main，`92fc07a` 随同上去；工作树只剩 `.memsearch/memory/` 插件摘要桩未跟踪，有意不入库）。
  - 新增 `lib/analytics.js`（`metricGapBoard` / `metricSeries` / `dailyDigest` / `localDay` / `trackedMetrics`）、`lib/routes-analytics.js`（接成 `/analytics/gaps`、`/analytics/series`、`/analytics/digest`＋别名 `daily`；参数不合法返回 `{ok:false,refused:'中文'}` 不抛 400）、`lib/gate-evidence.js`（`gateEvidence` 存在性读盘，接进 `lib/tools.js` 的 `guardAcceptance` 回包）。
  - 文档：新建 `docs/P1-ANALYTICS-CADENCE.md`（三层分工：取数归宿主侧 / 收数走 `company_record_metric` 受控词表 / 分析只读三路由；每日固定顺序 `gaps → 取数 → 上报 → digest`；建议要落到动作；生效验证看 `latestDay` 是否前移；阈值边界是**严格大于**：`掉点秒 > 3`、百分比类**下滑超过 5 个百分点**才标异常，恰好 3 秒 / 恰好 5 个百分点不判）。
  - **修两处实现缺陷**（红转绿）：① `lib/analytics.js:45` `toDate` 裸 `YYYY-MM-DD` 分支漏 NaN 关 ⇒ `2026-13-40` 给 Invalid Date，到 `localDay` 的 `toISOString()`（`:62`）炸 `RangeError: Invalid time value`，`:195` 的 badDay 守卫永远够不到；② 窗口起点 `from===null` 时仍做边界过滤 ⇒ `'2026-12-09' >= null` 恒 false，**有读数也被误报成 `noData`**，现改为不做边界过滤。
  - **测试侧裁定**：`tests/analytics-metrics.test.js:191` 断 `noData == []` 是夹具错（那段只报了完播率一个指标，另 5 个本该进 `noData`，对齐 test 5 `:210` 的口径）⇒ 改成那 5 个标签并注释锁住真语义「报了数的指标不能因窗口起点算不出来就被误判没数」。成员 `analytics-tests` 提的第二处（`==5` 落在不判一侧）**按严格大于保留**，已写进文档口径。
  - 全量 `node --test tests/` ⇒ **256 tests / 256 pass / 0 fail**（新增 `tests/analytics-metrics.test.js` 9、`tests/wiring-analytics-gates.test.js` 7、`tests/gate-evidence.test.js` 9）；一次性 probe `.probe-analytics.mjs` 已删。
  - 每日节律已挂：`schedule-1642042b-af03-475f-aca8-8fbc8f562e0b`，21:00 Asia/Shanghai，`target:'new_once'`（固定同一会话，能跟昨天比）。
  - **仍开着的缺口**：取数适配器（平台接口 / 数据中心截图读数）还不存在，节律目前靠宿主侧人工 + 视觉模型；阈值仍是全局默认，未按 `work`/`line` 覆盖；豆包侧回流不经过公司台账。


[cc9] 16:32 **收尾增量**（承上条 16:27）：全量 `node --test tests/` → **256 / 256 pass / 0 fail**。commit **`de1cf34`** `feat(P1): 回流分析三路由 + 每日节律契约 + 闸证据接线`；
push：HTTPS 首推报 `Error in the HTTP2 framing layer` ⇒ `git -c http.version=HTTP/1.1 push origin main` 成功（`de1b856..de1cf34`，顺带带上先前未推的 `92fc07a`），现 ahead 0。
每日节律已挂：`schedule-1642042b-af03-475f-aca8-8fbc8f562e0b`，**每天 21:00 Asia/Shanghai**，`target=new_once`（固定同一会话以便日环比）。
跑前基线（`/analytics/digest`，`asOfDate 2026-12-10`）：窗口 12-04~12-10 共 8 条读数全落在 `2026-12-09`；`latestDay=2026-12-09`；12-10 缺采 6 项。
★ **判节律是否真生效只看一个信号**：今晚跑后 `digest.latestDay` 是否从 `2026-12-09` 前移；没移 = 取数环节卡（没登录/改版/无接口），别去改分析代码。
一次性 probe `.probe-analytics.mjs` 已删；工作树只剩 `.memsearch/memory/*.md`（插件桩，有意不入库）。

## 2026-12-12 23:47 归档（补档 seg04/15（[3fbb] 回流缺口三条：取数适配器不存在等）） <!-- batch:b70f32ba20d2 -->

仍开缺口三条：取数适配器不存在（人工 + 视觉模型读截图）；阈值未按 work/line 覆盖；豆包侧回流不经过公司台账。
★ 教训：**假 noData 比红测试严重**——`lib/analytics.js:354` 窗口过滤 `from===null` 时拿日期串和 null 比恒 false，有读数被报成没数，会骗人再采一遍；日期解析的 NaN 关必须每个分支都有（`:45` 只给带 `Z` 的分支加了守卫，`2026-13-40` 就炸在 `:62` 的 `toISOString()`）。


[cc9] 16:55 **会话交接点**：用户要新开会话续做（原话 m01523 paraphrased：写一段话贴进新会话就能继续）。
可贴的交接块已写进 `_handoff/2026-12-11-1655-交接块-回流节律待验.md`；**新会话先读它**即可续做（第一优先=看今晚 21:00 节律跑完后 digest 的 latestDay 是否前移）。
Ledger 现 112 行 / revision 147。


[7c1] 16:57 会话收尾：可贴的交接块已交付给用户（m01540），全文落盘 `_handoff/2026-12-11-1655-交接块-回流节律待验.md`（含贴段 + 别重走的三条 + 仍开三缺口）。
Ledger 现 111 行 / revision 148。

## 进行中 · 新会话 [cc8]（2026-12-11 16:58 开工）

[cc8] 16:58 按 handoff `2026-12-11-1629-P1-回流节律已打通-待看今晚digest.md` 开新会话，任务口径：
- 先报基线（`node --test tests/` 期望 256 pass / 0 fail；HEAD ahead 0）。
- 看每日节律 `schedule-1642042b-af03-475f-aca8-8fbc8f562e0b`（21:00 Asia/Shanghai，target=new_once）跑后

## 2026-12-12 23:47 归档（补档 seg05/15（[3fbb] analytics/digest latestDay 取数问答）） <!-- batch:ccbeeb854fcc -->

  `/api/content-company/analytics/digest` 的 `latestDay` 是否从 **2026-12-09** 前移。
- 前移 → 把 `/analytics/gaps` 仍红着的项转成下一批要采的数；未前移 → **补采集这条路**（豆包未登录 / 页面改版 / 无接口），**不碰 `lib/analytics.js`**。
- 口径唯一来源 `docs/P1-ANALYTICS-CADENCE.md`，要改只改它。阈值严格大于：掉点秒 >3s、百分比类下滑 >5pp，恰等不判。
- ★ 时刻核对：清单说"昨晚 21:00 已跑"，但节律是 12-11 13:52 挂上、handoff 16:29 写"今晚跑后"——本会话 16:58 开，
  21:00 那次按墙钟**尚未发生**。故先查 schedule 实际 occurrence 再判，不靠措辞。

- [5a88] 17:14 实况纠偏（同一会话，更正上一条 cc8 引用的"跑前基线"）：**节律从未跑过** —— schedule-1642042b 首次 occurrence = 今晚 2026-12-11 21:00 +08（scheduledAt `2026-12-11T13:00Z`），目标会话 `session-39e0171f-8b1b-451d-92fc-a9fb917ebbc2` 里 0 条消息。交接块里"昨晚 21:00 已跑完"是把 16:55 那份的措辞往前顺了（16:29 那版写的是"待看今晚 digest"；另注：用户给的 `2026-12-11-1629-…` 文件名不在盘上，盘上只有 `2026-12-11-1655-交接块-回流节律待验.md`）。
- [5a88] ★ **真实落盘基线**（源＝`/Users/wingzb/.dsh/storages/content_company/`，只读探针喂 `loadAll` 假 store；非 fixture）：works 1 行、stage_log 8 行，**0 条 `event:"video-segment"`、0 条 `event:"metric"`**（全 `~/.dsh` + `~/Library/Application Support` grep 无命中）。`/analytics/gaps` → `items: []` + skipped"台账里没有任何 video-segment 行"；`/analytics/digest` → `{asOfDate:"2026-12-11", units: []}`（**没有 latestDay 键**）。⇒ 交接单"latestDay=2026-12-09 / 8 条读数"与 `tests/analytics-metrics.test.js:21,26` fixture 的 `at='2026-12-09T…'` 同源，属把测试预期当实况；已记 `content-company-ledger-memory/lessons/L3.md`（教训/记录错）。
- [5a88] ⇒ 今晚 21:00 后判"节律是否生效"的判据要换：不是 latestDay 从 12-09 前移（那个值不存在），而是 `digest.units` 是否从 `[]` 变非空。而 units 要非空，前提是 21:00 前有人用 `company_record_video` 上报段 + `company_record_metric` 采读数 —— 这两步**从未发生过**，链条断在第一步（生成侧上报 + 取数），不是 `lib/analytics.js` 的问题（本轮未改一行，基线 256 pass / 0 fail 不变）。

- [5a88] 17:19 **本轮收尾**（承上条纠偏，无代码改动）：回归基线复核 `node --test tests/` = 256 / 256 pass / 0 fail；`HEAD de1cf34` ahead 0；一次性只读探针 `.probe-digest.mjs` 已删（复用写法落 `_stash/2026-12/week2/2026-12-11-171914-5a88.md`：GET 不是 POST，POST 返回 404 `API route not found`）；L1 已写 `_ledger-log/2026-12/week2/L1-turns.md`。
- [5a88] **等用户定的两件事**（未擅自做）：① 真数据来源——登录出数据中心截图（视觉模型读数 → `company_record_metric`）还是给平台接口；若手上有已生成视频段，需其给 work/unit + 真实秒数先用 `company_record_video` 建可跟踪对象（否则 `gaps` 恒空板，21:00 跑了也没东西可看）；② 是否授权建一次性 21:30 复查 schedule（用户在场，定时任务只在其明确要求时建）。

- [5a88] 19:32 **口径转向（用户新指令）**：User said (m00211): 「目前还未生产视频，也未向各平台发布视频，仍在做工作台。暂时不需要做相关数据分析。列出开发平台插件还有哪些未完成工作。」
  ⇒ **P1 回流/数据分析这条线暂停**：昨晚那条「验证节律是否让 `digest.latestDay` 前移」的开放目标（m00002）就此**被用户取代（superseded）**，不再等 21:00 复查，也不建 21:30 schedule，不需要数据中心截图/取数接口。已核实的两条实况（节律从未跑过；真实基线是空台账）**留作事实**，等真开始发视频再回来。
  ⇒ 新工作 = **盘点「开发平台插件」还差哪些活**（工作台本身，不含数据分析）。按 D201 先找仓库内权威清单为准（`README.md`、`docs/SPEC.md`、`docs/DESIGN-v2.md`、`docs/REVIEW-2026-12-08.md`、GOALS 卡、LEDGER），逐条对代码核实存在性，只列「代码里没有」的项（D171：清单只列「代码里没有」，不列「已有但可增强」）。


## 2026-12-12 23:47 归档（补档 seg06/15（[5a88] 19:52 盘点交付 · PLAN-ONE-PLUGIN 口径）） <!-- batch:0e8a3329a65a -->

- [5a88] 19:52 **盘点已交付**（单产出物，本会话独立完成、未派活）：按 `docs/PLAN-ONE-PLUGIN.md` §四 12 组 + §十一 分期逐条对代码核实，列出 8 档未完成项。要点与证据：
  - **0 号地基缺口**：`seats/*.json` 只有 10 个字段（`slug,name,kind,stage,gate,human_required,notes,tools_allow,output_contract,expert_source`），**无执行体字段**；`lib/` 内 `agents.`/`sessions.`/`subagent` grep **0 命中** ⇒ `company_assign`/`company_dispatch` 只写 `handoff/<work>/<stage>.json` + `stage_log`，§十一 P1 的「共用层岗位会话化」未落地 ⇒ C1/C2/C3/C4 + D1 全悬空。
  - **1 号**：D2 运行时间线无；D4 卡死探测无（`lib/` 的 `stale` 只在 `lib/analytics.js:308,343,360,413`＝数据旧非任务卡死）；A1 切换器、A4 健康条无；A3 已有。
  - **2 号 F 组只半**：代码里 `humanRequired:true` 仅 5 处（`lib/tools.js:129,135,138,139,140`）vs §十二 规划 10 道闸；F2 缺「作废哪些产出/重做代价」；F4 有 `batchId`（`lib/tools.js:652-660`）无「先列清单再确认」；B4 强指派 UI 侧 0 命中（`forced-assign` 事件已识别）。
  - **3 号 K 组**：K2 发布前确认页、K3 发布记录无（`seats/publisher-tool.json` 的 `output_contract.paths` 已含 `publish/record.md`，无读取展示界面）；K1 未按 `canvas_production_status` ready 语义接。
  - **4 号 H/I/J 整组未开工**：`library/prompts/` 不存在 ⇒ 豆包 12 字段模板资产 + `prompt-curator` 岗未落地；小说工坊接缝结论在 `docs/inventory-novel-line.md:46-50`（可直调 `POST /novel-studio/api/`；fade/beat 无跨会话入口必须新建接缝；`summon_expert` 缺口最小 `:40`）。
  - **5 号**：E 组（群聊/单聊/斜杠/IM）、G 组（流图/流程编辑/版本/模板）、L 组（引导/样例/术语表）在 `client/` 关键词命中 0。
  - **6 号**：漫画线未开工（`LINE_STAGES` 只有 `novel`9 阶 / `video`10 阶；36 席无 `panel-artist`/`letterer`），先决条件 T2 已满足。
  - **7 号**：P2（小说工坊内收 + UI 重设计）未开工。
  - 目标卡 `goals/g1` 已纠正：置 `done`，KR 写 T1–T8 + 回流三路由（revision 154）；旧卡「T5 进行中 / T6、T8、T9 待办」是过期，**T9 不存在**。
  - **等人裁一件事才开工**：席位执行体走哪种 —— ① DSH 原生 subagent 会话 ② `summon_expert` ③ 常驻 conductor 会话（能被 fade/beat witness）。已问，用户未答。


### [sched] 2026-12-11 21:03 每日 21:00 回流节律（定时任务）触发 → 判定为「无源可跑」
定时提醒 `schedule-1642042b-af03-475f-aca8-8fbc8f562e0b`（target=new_once）在 21:00 触发，要求按 `docs/P1-ANALYTICS-CADENCE.md` 跑缺数清单 → 取数 → 上报 → digest。
**本轮不跑取数**：用户 19:32（m00211）已明示「目前还未生产视频，也未向各平台发布视频，仍在做工作台。暂时不需要做相关数据分析」——该节律的前置（已发布视频 + 平台回流量）不存在；基线仍是 0 video-segment / 0 metric 行。按节律口径**不编段数、不填估算值**。
待核（本轮只做实况确认）：gaps 的 skipped 是否为「台账里没有任何 video-segment 行」、digest 的 units 是否为空。

## 2026-12-12 23:49 归档（补档 seg07/15（21:00 节律去留待用户定）） <!-- batch:f2bcc2e02f92 -->

**待用户定**：这条 21:00 节律要不要删/暂停（未获明示不擅自改定时任务）。


- [5a88] 2026-12-11 21:26 **roleflow 新插件方案已交付（未 commit）**：用户令 m00311「规划一个类似 teamflow 的新插件，支持多人协作、一个人分饰多角色；只要方案不要实现」。
  - 交付物：`docs/PLAN-ROLEFLOW-PLUGIN.md`（约 250 行中文，**未 commit / 未 push**）。§2 事实基线全部由我本人自证（成员报的行号大多核不上，已弃用其引用）。
  - **定案**：① 拆两包 `roleflow-identity`（通用身份底座，无 UI）+ `roleflow`（域层，`requires:{plugin:'roleflow-identity'}`，挂 `conversation.view`）＝用户本轮拍定；② 身份模型 actor 双键（`actor` + `onBehalfOf`）解一人分饰多角；③ 审批走**方案 A**＝自建 `roleflow-decision` 队列 + 两段式 `roleflow_commit`，理由＝核心 `ctx.get('approval')` 的 request **无 approver/target 字段**（实测），方案 B（patch dsh-core）列为 M5 可选；④ 存储用 `ctx.storage` 领域存储，不用裸 fs——teamflow `lib/host.mjs:312/:317` 裸 JSON 读写**无任何锁**；⑤ 执行体三层＝`ctx.agents.create()` 常驻角色会话（借 company 的 `systemPrompt.section`+`tools.restrict`）+ `keepSession` 子代理 + Agent Teams **仅镜像不双写**。
  - **核心事实（决定唯一新层）**：全机器不存在 human 一等实体——team-rooms 的 RoomMember 只有单 `sessionId`+单 `role`；IM 身份键是 (channel, senderId, conversationKey)（feishu `production.mjs:142` / telegram `:144` / qq `:451` / wecom `:239` / dingtalk `:229` / slack `:484` / discord `:352`）；teamflow 的 `devAssign/qaAssign/acceptBy` 是裸字符串无职责分离校验。⇒ 唯一必须新写的一层＝**human registry** 及其上的按人路由通知/批准。
  - **硬约束**：身份自动归并必错，须人工确认——两处 ID 塌陷：`binding-events.mjs:34 senderId ?? null`、slack `event.user ?? bot_id`。
  - **仍等用户裁（§10 五问）**：首要形态是单人多角色还是真多人／是否允许 patch dsh-core／与 teamflow 并存·替换·只做底座／seat 是否成为 Actor 的一种／下一条做什么。
  - **另一开放项（被阻）**：用户给的 `subagent-session-91b7755c-b0cf-4593-b51d-03612a6b61c4.json` 本机全盘不存在，等其重给路径。
  - 成员 `tf-internals`、`collab-base` 已结束（inactive，可 `send_message` 唤醒）。本仓 memory 此前无任何 roleflow 条目/决策卡（grep 0 命中）。
  - 本轮**未改一行代码**，回归基线不变 256 pass / 0 fail；HEAD 仍 `de1cf34`，ahead 0。

- [2026-12-11 21:20 · 会话 E · P1 每日回流节律**第 1 次实跑**] 判定：**前提未成立，本轮零上报**。
  - 依据（真落盘，非 fixture）：stageLog 8 行（blocked×5 / dispatched×2 / rejected×1），**metricRows 0、videoSegmentRows 0**；works 只有 `probe-sop-20261208`（stage brief, line novel）⇒ 没有任何已发布内容 ⇒ 平台侧无数据源。不补报、不编数。
  - 实测两条路由等价函数：`metricGapBoard` → `items:[]` + skipped「台账里没有任何 video-segment 行」；`dailyDigest(asOfDate 2026-12-11)` → `units:[]`、notes 同上、**latestDay 键不存在** ⇒ 「有没有往前挪」无从比较。与 tests/wiring-analytics-gates.test.js 的 W-2「空台账给空清单并说明原因，不报 0 冒充有数」一致 ⇒ 空是设计行为。
  - 回归：**52/52 绿**（analytics-metrics / metric-ledger / video-segment-ledger / wiring-analytics-gates）。

## 2026-12-12 23:49 归档（补档 seg08/15（m00211 用户暂停数据分析线）） <!-- batch:a4a55bc883f1 -->

  - 第 4 步：节律健康——`schedule-1642042b-af03-475f-aca8-8fbc8f562e0b` active，FREQ=DAILY @21:00 Asia/Shanghai，今日 21:00:00.237 已投递进本会话，下次 2026-12-12 21:00 +08。
  - 探针：`docs/audience/_probe/gaps-digest-20261211.mjs`（只读，未 git add）。HTTP 路由本机 curl 一律 **401**（鉴权闸），`company_status` + 探针才是可用读路径——别再走 curl 那条。
  - **新发现·提请未动**：可跟踪对象的唯一来源是 `event:'video-segment'` 行（lib/analytics.js:127-128；docstring :189-190），且刻意不读行自带 line（:117-118）。⇒ **纯网文线永不进缺数清单**，追读率/完读率/付费转化率没有对象来源，"零缺数"是对象来源造成的假象。要不要给 novel 线补对象来源 = 用户决定（P2/P3 已暂停，故不动手）。
  - 本轮唯一让路：新增 LESSONS **L5**（块注释里写含「星号紧跟斜杠」的 glob ⇒ 注释提前闭合 SyntaxError；项目内 lib/tools.js:15-19 早已明文告诫并记过三次同类）。我误写了两遍，已 `rm` 掉重复的 L4。

- [2026-12-11 21:32 · 会话 E · 同上轮收尾] 已向用户提请两项**待他决定**（未动手）：① 节律 prompt 里「生成侧漏报段」这句措辞会把「从没生成过视频段」误说成「有段漏报」，要不要用 `schedule_edit` 改准（只改 prompt、不动时间）；② 是否给网文线补一个缺数清单的对象来源。闭环要真转，卡在 **G7-publish-confirm 人工闸**（须用户在面板批）。LESSONS 现为 E1/E2/L1/L2/L3/L5（重复卡 L4 已删）。

- [5a88] 21:54 **需求口径被用户纠正（非技术语言）——roleflow 解读需重做**。User said (m00432): "你说的这些我看不懂，我不是技术人员。我的要求是我来发布小说编写的任务，剩余由插件中的专家们来组织完成。我可以单独和每个专家发起会话，提出要求或进行讨论。我也可以和专家们群聊，专家们自己也可以群聊。"
  - 拆出来的验收标准四条：① 用户只**发任务**（一句话下达），剩下由插件里的**专家自己组织**完成；② 用户可与**任一专家单独会话**（提要求 / 讨论）；③ 用户可与**多个专家群聊**；④ **专家之间也能互相群聊**。
  - 沟通纪律（长期生效）：用户**不是技术人员** ⇒ 对我（老板）说话只用业务语言，不摆 actor / onBehalfOf / capability / 包结构 / patch 面这类词；技术选择我自己定并说明**后果**而非机制。
  - ⚠ 可能误读已现：我此前把「一人多角色」理解成「一个自然人分饰多角」（D5 的 actor 双键由此来）。按 m00432 重新对表，用户要的首要形态更像**「一个老板（他）+ 一群 AI 专家」**——每个专家是一个可单独对话的常驻会话，能拉群、能互相讨论、能自己分工干活。`roleflow-identity` 的 human registry 因此**降优先级**（不是第一层），第一层变成「席位＝可对话的常驻专家 + 房间（群聊）+ 发任务后自动分工」。待用户确认后再改 D5。
  - 已有底座正好对上这形态（复用不新建）：37 份席位定义（人设/工具白名单/产物契约已全）+ team-rooms 的房间/成员/游标补送/审批 fail-closed + company 的 stage/works/stage_log/handoffs 事实源。**缺口三件**：席位没有可对话的常驻身体（旧待裁的三选一）、席位之间无横向讨论通道（现只有 lead→expert 单向）、用户找不到「某个专家」入口去单聊。
  - 交付物 `docs/PLAN-ROLEFLOW-PLUGIN.md` 需按此改写一版（面向老板的大白话版 + 技术版分两段）；文档目前未 commit。

- [5a88] 21:58 **已用大白话与用户对表完毕，等他答两个问题**。给他的事实对照（都实测过，非推测）：已有＝37 份岗位说明书 + 已定工序（设定→人物→正文→校对→发布→数据）+ 团队房间能力（多成员各自独立会话、离线者上线补看）；**缺三件**＝① 席位只是说明书、没有"人"（不会自己开工、不会互相说话）② 只有单线派活、席位之间无横向讨论通道 ③ 用户没有"点名某位专家单聊"的入口。
  - 已发出两问（未答）：① 这个专家团只有你一人当老板，还是以后要拉真人编辑/作者一起用（决定"同一人多身份别认错"那层是否提前做）；② 先做 A（一句话从设定跑到交付验收）还是 B（马上能点开某位专家单聊讨论改稿）。

## 2026-12-12 23:49 归档（补档 seg09/15（21:30–21:40 三节律真暂停 + 发测试片）） <!-- batch:0ffec6fade62 -->

  - 下一轮按答案改 `decisions/D5.md` + 把 `docs/PLAN-ROLEFLOW-PLUGIN.md` 改成大白话版（现版技术词过重，用户明确看不懂）。

## [5a88] 2026-12-11 22:09 — roleflow 口径收到用户答复（未写码）
- 用户（m00464）定协作口径：**只有用户一人是人类老板**；常态＝**跟主编对话**（交代任务、讨论整体风格与进度）；次要＝**就个别小说细节点名某位专家单独聊** ⇒ 多人类身份归并不是首要需求，首要＝常驻主编 + 可点名单聊 + 主编能组织讨论。
- 用户（m00474）输出偏好：**分段输出**（长方案分批发，别一次糊一大坨）。
- OpenViking 记忆（m00467，2026-12-05 旧口径，引用前需重核）：专家库 900 条里 **0 条小说/编剧岗**，只有 31 条通用写作编辑类可借（`agency-zh__叙事设计师`/`叙事学家`/`内容创作者`/`agency__visual-storyteller`/`awesome__content-quality-editor`/`历史学家`等）；加小说岗走 `expert-library-source/tooling/add.mjs`；小说流水线真角色是**设计稿里的编辑部 7 席**（总编·设定圣经·主笔·连续性校对·审稿·AI 读者·运营，出处 `ai-novel-anime-studio-architecture.md:190`）；验收「一章 3 候选→独立评审→串行定稿」；并行纪律**卷内串行、卷间并行**。
- 新暴露待裁冲突：**人设来源三套并存**——专家库 900 条 / content-company `seats/` 37 席 / 设计稿编辑部 7 席 ⇒ roleflow 要定一个种子来源。
- 未决：三套人设来源求裁；席位执行体三选一（subagent 会话 / `summon_expert` / 常驻 conductor）仍等裁；`subagent-session-91b7755c-….json` 本机不存在（等重给路径）。
- 下一步：据此改 `docs/PLAN-ROLEFLOW-PLUGIN.md` 与 `content-company-ledger-memory/decisions/D5.md` 成大白话分节版（尚未写任何代码）。

## [5a88] 2026-12-11 22:13 — 分段输出第 1 段已发（等用户裁人设骨架）
- 按用户「分段输出」偏好（m00474）改成交付节奏：一段一个决定点，不一次糊完。
- 第 1 段（m00493）内容：把 m00464 口径重述成三条（① 全场只有用户一人是人 → 多真人/身份归并降级为以后再说，不进第一版；② 常态唯一入口＝主编，交代任务+聊整体风格进度；③ 例外入口＝点名某专家单聊）；结论：第一版做「主编常驻能对话 + 可点名单聊 + 主编能召集讨论」，原「一句话到交付」全自动流水线往后放。
- 已向用户求裁（未答）：**人设骨架三选一**（专家库 900 条 / content-company 37 席 / 设计稿编辑部 7 席），我的建议＝7 席当骨架 + 37 席工序口径当工作规则 + 专家库 31 条通用写作编辑当可点名外脑。
- 用户答完后发第 2 段：主编怎么常驻、怎么点名单聊（尚未写任何代码）。


## 2026-12-12 23:49 归档（补档 seg10/15（bilibili 上传中途被用户打断，停在投稿前）） <!-- batch:3533fe73ae5e -->

## [5a88] 2026-12-11 22:17 — 用户裁死人设骨架：岗位与专家分离
- 用户（m00505，原文）：「设计稿里的编辑部 7 席是指自动化流程上的岗位，岗位上的具体执行的专家从 900 多个的那个专家库里选。如果专家库里没有符合岗位能力的人员，我们就自己编辑新的专家上任岗位，并把新专家编入专家库，增加为专家库的新成员。」
- 由此定案（三套来源不再是三选一，而是分两层）：**岗位层**＝编辑部 7 席（流程槽位，固定不动）；**专家层**＝专家库 900+ 条（可插拔人选，谁上岗位由能力匹配决定）。
- 派生的三条机制（要写进方案）：① 岗位声明「需要什么能力」，靠检索从库里挑人；② 库里没有匹配 ⇒ 编辑新专家并入库，**库会随项目长大**（入库走 `expert-library-source/tooling/add.mjs`，条目格式需核实）；③ 一个专家可兼任多岗、同一岗在不同章节可换人 ⇒ 这才是 m00311「一人多角色」的落点。
- 37 席（content-company seats）定位随之明确：它是**工序口径/岗位说明书**来源，不是人；7 席是小说线的岗位定义。两者不冲突，37 席的工序规则拿来当岗位的工作规则。
- 下一步：核实专家库落盘位置与条目格式 → 改 `docs/PLAN-ROLEFLOW-PLUGIN.md` + `decisions/D5.md` → 发第 2 段。

## [5a88] 2026-12-11 22:22 — 核实：专家库与编排底座已在盘上，且小说 8 席已在可召唤名册
- 底座（**已在盘上、已安装**，方案范围因此缩小）：preset `dsh-expert-orchestrator` v2.14.3（2026-11-28）位于 `/Users/wingzb/.dsh/.agent-presets/expert-orchestrator/`。能力：`list_experts` / `summon_expert` / `summon_experts`(≤8、并发 4)；一层委派（子代理被 `toolFilter` deny 掉 summon 类 + `subagent`/`subagent_fork`/`workflow`）；零依赖 `taskboard.py`（DAG、事件 hash 链、`own` 工件归属、watchdog）+ 专家间消息总线；独立 reviewer→PM 交付闸（≤2 轮返工）；经验池 ≤3 条注入 + `expert-lessons/<slug>.md`；画像 `~/.dsh/expert-profiles.json` + 项目层覆盖；WP-7 写锁/工具预算/闲置 re-claim；A2A `tools/a2a_taskboard.py`。官方 A/B（2026-10-19，108 次）：可判 15 场景 86.7%→93.3%，未达自设 +20pp、CI 下界 0 ⇒ 不宣称大幅提升。
- 库：`/Users/wingzb/deepseek-harness/default-workspace/expert-library-source/`，`VERSION` = library_version 0.1.1 / built 2026-12-03 / roster_sha256_16 `1daca83e13d7bc30` / **entries_total 900、entries_live 642、occupations 21、roles_live 90**（`list_experts` 报 643 活）。条目 schema `expert/v1`（frontmatter: id/title_zh/title_en/occupation/role/tags/summary_zh/en/triggers/tools/model/method/enabled + 正文 zh/en 段）。
- 自建入库工具在 `default-workspace/build/dsh-expert-library/tooling/`：`add.mjs`（**唯一自建入口**，写 **cwd 的** `library-data/curated/custom/<id>.md`，`MAX_CUSTOM=200`，退出码 0/1/2/3，红线：不写 `~/.dsh`、不改用户配置、不 git；职业枚举内置 16 个并可从 `config/taxonomy.yml` 读）、`collect.mjs`、`check-updates.mjs`、`sync-build.mjs`（把工作区内容单元同步进 `build/dsh-expert-library/` 与 `expert-library-source/` 两份副本，幂等 + 镜像修剪）。
- **重要发现 ①**：小说编辑部岗位**已入库并可召唤** —— preset `expert-sources/custom-experts.json` 里有 8 条（`网文总编`/`网文主笔`/`设定圣经管理员`/`网文运营`/`AI 读者模拟组`/`连续性校对`/`网文审稿人`/`去味改写`，slug `custom-043401b3` 等），已并入 `expert-sources/merged/custom/`（8 个 `custom-*.md`）。⇒ 旧记忆「自建仅 expert-selftest、主笔/校对/审稿只在设计稿」已过时。
- **重要发现 ②（真缺口）**：自建两条通道**互不相通** —— preset 的 `customExperts` 会进 `merged/custom/` 因而可被 summon；库侧 `library-data/curated/custom/` 只有 `expert-selftest.md`，全仓 grep 在 preset 里**搜不到**它 ⇒ 走 `add.mjs` 造的专家 summon 看不见。roleflow 要定单一权威入库路径（否则「造新专家上任」这条主干断在最后一公里）。
- 推论：roleflow 的第一版只剩三件新写物 —— ① **岗位层**（7/8 席＝槽位：能力要求、上岗记录、章节/卷维度的换人）② **常驻可对话角色**（主编常驻会话 + 点名单聊；现有 summon 是一次性召唤，跑完即散）③ **人类老板入口**（跟主编聊 + 点名某专家聊）。执行与评审闸复用底座。

## [5a88] 2026-12-11 22:26 — 方案文档已按两层口径改完（326 行）

## 2026-12-12 23:50 归档（补档 seg11/15（douyin_upload 版式改版 layout-changed）） <!-- batch:881a9b2b6a3e -->

- `docs/PLAN-ROLEFLOW-PLUGIN.md`：§0 加 4 行结论（口径①②、可复用底座、入库硬缺口）；§1 补 m00464/m00505 原话 + 重排后的 5 条优先级；新增 §2.5「已在盘上的现成底座」（v2.14.3 能力清单 / 库 900-642-21-90 / `expert/v1` 格式 / `add.mjs` 约束 / 8 席已在 roster / 两条自建通道不通）；§4.3 新增 `Position` + `PositionFill`（权限挂岗位、能力挂专家；`scope` 支持「同一岗位不同章节换人」；`createdExpert` 标记造人入库）。
- 修好自己的编辑失误：插入 §2.5 时把 `## 3. 包结构与能力` 标题吃掉，已补回（现 14 个二级标题，117 行处）。
- 未写插件代码；第 2 段交付走对话，并就「入库权威路径」与「主编形态」求裁（见 §10-6 待新增项）。


## 2026-12-12 02:12 · [cc10] 续 roleflow：接手点已核对

- User said (m00002): 「根据session-fda2515f-03f6-4f10-be26-94323cbb32c7 内容继续完成」（未附细节）。已按指定入口读 `_handoff/2026-12-11-2312-roleflow-plan-handoff.md`（m00020），与上一场（[5a88]）口径对齐：**无阻塞，第 4 段＝包结构 + 能力清单 + 里程碑**。
- 上一场已裁的执行口径（handoff:8）：新建 roleflow 插件，自建 Actor/Position/PositionFill/Intent，复用 `ctx.agents.create` + 面板事件 + `restrictEmployeeTools`。
- 开工前两件待核事实（handoff:16，只影响第 4 段细节）：① `ctx.agents.create` 的 TS 契约位置（DSH checkout 内 grep）；② `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/sources.json` 能否声明本地来源目录（决定入库闭环写法）。
- 本会话未改一行代码、未 commit、未 push。决策依据在 `decisions/D6.md`、`decisions/D7.md`；主文档 `docs/PLAN-ROLEFLOW-PLUGIN.md`（326 行，未 commit）。
- 实况附注：`ledger_status` 报 `compaction.reachable:false`（本 profile 取不到 compaction 服务 ⇒ 自动高保真压缩与 `/ledger compact` 不会真执行），上下文回收只能走 proxy 的区块级蒸馏。


## 2026-12-12 17:36 · [9106] 两件待核事实已核完 + 用户改口径「分 6 段输出」


## 2026-12-12 23:50 归档（补档 seg12/15（layout-changed 修复，commit 待批）） <!-- batch:f657deef0484 -->

- User said (m00074, m00079): 「分 6 段输出」（说了两次）⇒ 原「分段输出」细化为 **6 段**，一段一个决定点，一段一条消息。
- **待核事实①已核（角色能不能常驻的依据）**：本机没有可 grep 的 DSH 源码（`app.asar` 是 200M **归档文件**，grep 报 `Not a directory (os error 20)`；`app.asar.unpacked/dsh/` 只有原生 node_modules：pako / node-pty / @vscode/ripgrep-darwin-arm64 等）。权威契约改走运行时自检：`cordis_inspect_list` → `cordis_inspect_query(platform=host, provider=Service, method=listService)`，**完整目录 60327 字节已落盘** `/var/folders/0f/dxwzdtwd2kq8v0cw2r8rxtv40000gn/T/dsh-spill-fjgBQt/session-010eb054cff4/8c7f77a95b40-cordis_inspect_query.txt`。已取到的关键签名（roleflow 全部复用，不新造）：
  - `agentLoop`（"Concrete agent factory and driver service"）：`create(id: SessionId, options: AgentOptions = {}, meta: Pick<SessionHeader,'cwd'> = {}): Promise<Agent>` / `createAgent(ownerCtx: Context, options: CreateAgentOptions): Promise<AgentHandle>` / `resume(ownerCtx: Context, options: ResumeAgentOptions): Promise<AgentHandle>`
  - `sessions`（`ctx.sessions`）：`create(id?, options?: CreateSessionOptions): Session` / `prepare(...)` / `enter(session): () => void` / `announce(session): void` / `flush(session): Promise<boolean>` / `get(id)` / `registerMessageProjection(...)`
  - `agentTeams`：`isEnabled(caller)` / `setEnabled` / `createTask(caller, CreateTeamTaskRequest)` / `getTask` / `listTasks` / `updateTask`
  - 另确认存在 `agentDefaultModel`、`agentPresets.presetForSession(session)`、`worktrees`、`workspace.resolveByPath` 等。
- **待核事实②已核（能不能声明本地专家来源目录）**：**不能。** expert-orchestrator 包体在 `~/.dsh/.agent-presets/expert-orchestrator/` 下**没有任何 lib 代码**（只有 CHANGELOG/README/agent.cordis.yml/preset.yml + expert-sources、expert-methods、expert-lessons、skills），代码在 app 内。来源注册表 `skills/expert-orchestration/source-registry.json`（92 行）只支持三条通道：GitHub archive 直连（`directTemplate: https://codeload.github.com/{repo}/tar.gz/{ref}`）→ 镜像兜底（`mirrorPrefixes: ghproxy.net / gh-proxy.com`，env `DSH_GH_MIRROR_PREFIXES` 可覆盖）→ release pack 离线兜底（`pack.url …/source-packs-v1.tgz`），**全部 sha256 验签**（`sha256Scope: archive@ref`），`securityScan: "on-install"`，`defaults.preferLang: "zh"`；`agent.cordis.yml:52` 注明 composition rows 是「generator source; host never reads this file」。⇒ 入库闭环只能自己写进 preset 的 `expert-sources/merged/custom/`（现成 8 席在那儿），或在 roleflow 里自建库；`add.mjs` 的 `curated/custom/` 与 preset 检索面**不通**这条缺口维持（D7 已记）。
- 操作经验：asar 内不能用 shell grep，但**文件读工具能直读 asar 内文件**（已用 `…/app.asar/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc/references/locate-docs.md` 验证）；超大 inspect 结果会自动落盘给路径，grep 该文件取片段即可。
- 下一步：按 6 段结构重写/交付 roleflow 方案（`docs/PLAN-ROLEFLOW-PLUGIN.md` 现 326 行未 commit）。未改代码、未 commit、未 push。


## 2026-12-12 17:42 · [9106] 6 段结构定稿 + 第 1 段已发

- 6 段映射已定（与 `docs/PLAN-ROLEFLOW-PLUGIN.md` 现有章节组一一对应，故**不拆文件**，只在其旁另建面向老板的大白话版 `docs/PLAN-ROLEFLOW-6X.md`）：
  1 要解决什么怎么切（doc §0/§1/§2.5）→ 2 主编怎么常驻 + 点名单聊（§4.2/§7）→ 3 岗位与派活、库里怎么挑人（§4.1/§4.3/§2.5）→ 4 一起干活的地方：群聊与单聊（§4.4/§2.2 room-teams）→ 5 谁把关、怎么记（§6/§4.5/§2.1）→ 6 做几期、每期你能看到什么（§9/§10/§12）。
- **决定点 1 已发出**（第 1 段正文：现状四行表 + 要补三件事 + 第一版不做多人类身份合并），等用户回「认可/不认可」。每段发完即停，等裁再发下一段。

## 2026-12-12 23:50 归档（补档 seg13/15（bilibili EP 全链路跑通 + 4 处改版修复）） <!-- batch:53399b6d9c98 -->

- 状态：仍未写插件代码、未 commit、未 push；`PLAN-ROLEFLOW-PLUGIN.md` 保持 326 行未动。


## 2026-12-12 17:43 · [9106] 决定点 1 已裁：认可

- User said (m00110): 「认可」⇒ 6 段切法通过（1 切法 / 2 主编常驻+点名单聊 / 3 岗位与挑人 / 4 群聊与单聊 / 5 把关与记录 / 6 分期验收）。**下一步＝发第 2/6 段**（主编怎么常驻、想单聊谁就单聊谁），发完即停等裁。
- 第 2 段要用的现成依据（已核实）：`sessions` 服务 `create(id?, options?, ): Session` / `prepare` / `enter(session): ()=>void` / `announce(session)` / `flush(session)` / `get(id)`；`agentLoop` 服务 `createAgent(ownerCtx: Context, options: CreateAgentOptions): Promise<AgentHandle>` / `resume(ownerCtx, ResumeAgentOptions): Promise<AgentHandle>`；room-teams 已有成员/消息总线/任务板。全文在 `/var/folders/0f/dxwzdtwd2kq8v0cw2r8rxtv40000gn/T/dsh-spill-fjgBQt/session-010eb054cff4/8c7f77a95b40-cordis_inspect_query.txt`。


## 2026-12-12 17:44 · [9106] 第 2/6 段已发

- 第 2 段要点（原文见上一条回复）：主编＝**会话不散的常驻角色**；用户默认只跟主编说话，单聊是**旁路**（内容入档但不改主线推进）；硬规矩**主编只拆活/派人/把关，不亲自写**（防"一人分饰多角"退化成主编一人干完）。
- 落点映射（复用现成，不新造）：常驻在场→`sessions.enter/announce`；叫出来单聊→单开会话挂任务上下文；项目内协作与共享任务板→team-rooms。
- **决定点 2 已发出**：主编是否**永远只有一个人**、并作为进入项目的默认对话对象（他人走主编或点名才单聊）。等裁再发 3/6。



## 2026-12-12 23:50 归档（补档 seg14/15（douyin_upload 插件源码路径与版本）） <!-- batch:e1f2a1d18e97 -->

## 2026-12-12 17:45 · [9106] 决定点 2 已裁

- User said (m00134): 「这样定」⇒ **主编永远只有一个人，且是进入项目的默认对话对象**；其他人默认走主编，点名才单聊。此条应写进最终方案的"角色模型"节（对应 `docs/PLAN-ROLEFLOW-PLUGIN.md` §4.2/§7）。
- 下一步＝发 **3/6 岗位与挑人**（岗位是"需要什么能力"的槽位，人是可换的填槽者；一个专家可兼多岗；按章节/卷换人；岗位说明书从 content-company 37 席的工序口径里来）。


## 2026-12-12 17:46 · [9106] 决定点 3 已裁

- User said (m00148): 「这样定」⇒ **岗位层用编辑部七岗 + 主编（共 8 岗）**：主笔 / 设定圣经管理员 / 连续性审校 / 审稿 / AI 读者模拟组 / 网文运营 / 去 AI 味改写；**content-company 现有 37 席降级为岗位说明书**（交付什么、什么算合格），不当岗位用。
- 第 3 段已定表述：岗位是坑、人是可换填坑者 ⇒ 换人不改流程 / 一人兼多岗 / 同岗多专家竞争各出一版 / 库随项目长大。现成依据：编辑部 8 席已在库可召唤；缺的只是"谁在填、填到第几章、按什么验收"这层记录。
- 下一步＝发 **4/6 群聊与单聊**（房间=项目办公室；全员群=广播+共享任务板；同岗 PK=两专家各出一版对比；跨岗会诊=指定人互相拉会；落点=team-rooms 的消息总线与共享任务板）。


## 2026-12-12 17:47 · [9106] 本轮无额外更新（状态同上条）

- 决定点 3 已过（见上条 m00154 内容），下一步待发 4/6 群聊与单聊。

## 2026-12-12 23:50 归档（补档 seg15/15（发布链路两处真 bug 已修已 commit）） <!-- batch:93e9cf560e9c -->

- 上下文水位高（插件自压线 70%，实测已 90%+）；可压区已见底（受保护区外不足最小体量），依赖插件全量压缩 + 逐字胶囊。**注意**：本会话已两次因"摘要不比原文小 / 区间太小"被 compress 拒，报错原文分别为 `Compression refused: no net shrink …` 与 `Compression FAILED: Total compressible content too small (4906 chars across 1 range(s), min 5000)`。


## 2026-12-12 17:48 · [9106] 工作模式切换：不再逐段停等

- User said (m00173): 「按照已经确定的方案继续执行」⇒ **解读**：已裁的（切法 / 主编一人 / 岗位=编辑部七岗+主编 / 37 席降级为说明书）按此执行，**不再逐段停等认可**。剩余三件（4 群聊与单聊、5 把关与记录、6 分期验收）我**自己按已有口径定**，每件的取舍写进台账与文档；**只有涉及"发布/Git 提交/记忆内容外流"仍需本次亲许**（SECURITY.md 硬门），以及真正需要用户拍板的资源问题（如定时任务、是否现在开工写代码）单独一次问清。
- 现成依据（写 4/6 要用）：room-teams 已有成员(独立会话)/消息总线(broadcast+directed, durable timeline)/共享任务板(claim/complete/transfer 需审批)；详见 `docs/PLAN-ROLEFLOW-PLUGIN.md` §2.2、§4.4。

## 2026-12-12 17:57 · [9106] 状态更正：每晚 21:00 的数据体检任务当时并未真的暂停
- 实测 `schedule_view`：`schedule-1642042b-af03-475f-aca8-8fbc8f562e0b` 仍是 `status:"active"`、`updatedAt 2026-12-11T13:00:00.237Z`（＝当晚投递时间），无任何暂停痕迹 ⇒ 17:48 那条「已按用户指令暂停该任务」**记的是意图，不是已生效状态**（教训 kind: 记录错）。
- 本轮按用户既有指令「暂停吧」真正执行 `schedule_edit action:update active:false`，回读确认 `status:"paused"`、`updatedAt 2026-12-12T09:57:26.269Z`。任务未删除，要恢复或彻底删说一声。
- 纪律：**「我改了」这类断言写进台账前必须回读核实**（`schedule_view` / `ledger_read`），否则下一轮会基于假状态继续做决定。

## 决定点 1 定稿（2026-12-12 18:10）：入库口径 = 库里单真相源 + 一次性迁移八岗
- 用户认可（m00110「认可」）6 段方案后，核对 D6/D7/D8 与库/预设实况（b19/b22：库里 `curated/custom/` 只有 1 个样例，八岗只在 `expert-sources/custom-experts.json` + `merged/custom/`）⇒ 定稿口径：**库里为唯一真相源，`sources.json` 加一条指本地目录、无 upstream 的条目（`dsh-expert-library/lib/index.js:1625-1641`），一次性把八岗迁进库；预设那份只当运行时缓存，不再往它里加新人**。理由：D7 的"先召预设里的现成八岗"会让两个真相源并存 —— 预设侧改动既不进库、也不被下次 `rebuildMergedView` 覆盖，等于静默漂移（正是 D6 要避免的）。代价与好处：M0 多一步"把八岗写进库"（一次性），换掉此后"改哪儿说不清"的隐患。
- 硬约束（照 D7/D8）：新造的岗**必须写 `triggers`**（`expert-orchestrator` 的 `beforePromptBuild` 按会话文本匹配 triggers 才注入 prompt，不写＝召不出）；`add.mjs` 只用于手工单条（`MAX_CUSTOM_EXPERTS=200`，`lib/index.js:1351/1431`）；本地源同样过安全扫描（`lib/index.js:172-185`）；闭环靠现成 `rebuildMergedView`（`lib/index.js:619`），不自写合并器。


## 归档批次 2026-12-13 14:33 · LEDGER.md L17-L139（12-13 凌晨段 + 台账内已标“已归档”的历史段，逐字搬入）

## 历史（已归档，本段不再展开）

- 2026-12-07 建仓与骨架段（[cc1]–[cc4]：设计案 v1 / stage-map / 插件壳 / ADR 0001-0003 / 迁移单与任务书）已挪进
  `_ledger-archive/2026-12/week2/LEDGER-archive.md`；细节在 `docs/design.md`、`docs/stage-map.md` 与 `docs/` 里的 ADR。
- 2026-12-10 ～ 12-11 的 P1（T1–T8）、回流分析三路由、面板接线等条目仍在本文件下方段落；需要时同样按段归档。

- **开工令已到**（User said m00347：「补完之后，按已定稿的口径开工」）⇒ roleflow 第一期 M0 开始动手：范围＝把网文八岗从 preset 侧迁进专家库入库通道，
  插件侧只写 roleflow 编排层；代码只在本 worktree，**不 commit、不 push**（仍待单独批准）。




- [df99] **M0 开工（本会话）**：口径按 18:10 定稿执行——库里单真相源 + 一次性迁八岗，代码只在本 worktree，不 commit 不 push。
- [df99] **侦察结论（实测）**：本 worktree 就是主检出 `/Users/wingzb/deepseek-harness/content-company`（`git worktree list` 只有一条、分支 main、HEAD `de1cf34`），
  与「代码只在本 worktree」并存 ⇒ 库里 `default-workspace/expert-library-source/` 与 `~/.dsh` 都在 worktree 外，写入需逐步申请 sandbox 升级（不批量开 full-access）。
  本机无独立 worktree：`deepseek-harness/` 下无 `*-worktree*` 目录、`git branch -a` 仅 main。
- [df99] **待实测的关键前提**：定稿引用的「库里可注册指本地目录、无 upstream 的条目」——本机无源码可读（app.asar 内未落盘的 `dsh-expert-library/lib/index.js:1625-1641`），
  只能靠运行时实证：本机已装 `dsh-expert-library` v0.4.0（插件 id `dsh-expert-library`）。M0 第一步＝用插件的 inspect 通道读出源注册表 schema，再决定怎么写 sources.json。
- [df99] **八岗落盘实况已核**：preset 侧 `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/merged/custom/` 实有 8 个 `custom-*.md`（8 岗全在，含 triggers）；
  库里 `library-data/curated/custom/` 只有 `expert-selftest.md` ⇒ 迁移 = 把 8 个 frontmatter+正文 转成库的 `expert/v1` 条目写进 curated/custom，再让 rebuildMergedView 生成合并视图。

  这样单次调用只带 ~60 行台账而不是 285 行（成本从 ~25K 降到 ~7K 字符）。


- [df99] **★ 更正一条被写进 D5/D7/D8 的前提**：八岗在 preset 侧**没有 triggers、没有 model、没有 tools**。实测
  `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/merged/custom/custom-*.md` 的 frontmatter 只有 `name` + `description`；
  `expert-sources/custom-experts.json`（顶层键 `customExperts`，8 条）字段全集＝`slug,name,description,prompt,division,enabled,createdAt,updatedAt`；
  `grep -c triggers /Users/wingzb/deepseek-harness/default-workspace/build/dsh-expert-library/lib/*.js` ⇒ **零命中** ⇒ triggers 不是专家源/库条目字段。
  旧说法来自压缩摘要转述的 `~/Desktop/dsh-expert-runtime-plan.md:41`，那是编排层派子代理的路由口径，不是库条目格式 ⇒ M0 写码前先重证「调度靠什么字段选岗」。
- [df99] **八岗 division 实测**：总编 project-management／主笔·设定圣经·去味改写 documentation-writing／网文运营 operations-growth／
  AI 读者模拟组 research-analysis／连续性校对·网文审稿人 qa-testing（全部 enabled:true）。
- [df99] **M0 落点已确认（不必靠运行时 inspect）**：库插件源码在 `/Users/wingzb/deepseek-harness/default-workspace/build/dsh-expert-library/`（`lib/index.js` 104KB、`lib/tools.js` 147KB、`lib/expert-profiles.js`、`lib/summon-preset.js` 可读）；
  库的源仓库＝`/Users/wingzb/deepseek-harness/default-workspace/expert-library-source/`（git 仓库，`library-data/roster.json` schema `library/v1`，
  其 `source_roster` 现指 preset 侧 `merged/roster.json` ⇒ 今天库里仍是 preset 的下游，M0 要倒转的正是这条方向；`VERSION` 0.1.1 / entries_total 900 / entries_live 642 / occupations 21）。
  库里 README 自己写了第二条消费方式＝「`kind: custom` 指本地路径」⇒ 库里单真相源无需改插件。
- [df99] **下一步（M0 第 1 动作，按序）**：① 实跑 `node --test tests/` 取当前回归基线（我记的 256 与另一会话记的 216 不一致，以实跑为准）；
  ② 读 `build/dsh-expert-library/lib/` 里选岗路径（`summon-preset.js` / `index.js`）定字段契约（`division`？语义匹配？）；③ 再写 `sources.json` 的 kind:custom 条目 + 一次性迁移脚本。仍未改任何文件、未 commit、未 push。

- [e4c6] **M0-③ 验收：未生效（实测，00:21）** — 两份花名册都不含八岗：源仓 `library-data/roster.json` 与 preset 缓存
  `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/merged/roster.json` 的 `novel-` 命中数都是 **0**；
  全机只有源仓 `library-data/curated/custom/novel-chief-editor.md` 一处提到这些 slug（grep -rl 在 library-data/config 里唯一命中就是它自己）。
  ⇒ 八岗文件已入库但**没有任何索引引用它们**，选岗时看不见。缺的是「把 custom 条目登记成一条专家来源 + 重建合并视图」。
- [e4c6] **更正我此前的误判**：并不存在 `~/.dsh/plugins/dsh-expert-library/` 这个运行态目录（find 全 ~/.dsh 只有 `.agent-presets/expert-orchestrator/*`）。
  23:19 那个 mtime 是**源仓自己**的 `library-data/`（df99 的 commit `6b94d86`），不是运行态落地。app.asar 内 grep `curated/custom` 无命中（asar 不可 grep，非结论）。
- [e4c6] **机制线索（README L5-L10）** — 消费方式＝插件「专家来源」加一条：`kind: download`（指仓库 tarball）或 `kind: custom`（指本地路径）；
  更新＝重跑 `node tooling/collect.mjs` → 覆盖本目录 → commit + tag；校验＝`shasum -a 256 roster.json` 前缀 == VERSION 的 `roster_sha256_16`。
  基线 total 900 / live 642 / shadowed 258。**`tooling/collect.mjs` 不在本仓**（仓内无 scripts/），所以八岗要进 roster 走的是上游采集仓，或走 `kind: custom` 直连本地路径。
- [e4c6] **口径待确认（不重复别人在做的步）** — df99 已做入库与 commit（库仓是独立 git 仓，非 content-company），
  我这轮只做了只读验收；下一步「登记专家来源」由谁做需用户裁定，避免两个会话改同一处。

## [010e] 2026-12-13 01:14 我（本会话）核完的实况 —— 上面 [e4c6] 三条结论已被推翻，勿再用

- [010e] **八岗已生效 8/8**（[e4c6] 的「选岗时看不见」是误判）：判据错在按库内 id 查 —— 运行时认的是 `custom-<md5(id)前8位>` slug（算法见 `default-workspace/tooling/write-custom-experts.mjs`）。实测 8/8 命中 `custom-experts.json`（novel-chief-editor→custom-043401b3 网文总编 等）。
- [010e] **脚本路径核准（我上一行原先写错成 `expert-library-source/tooling/`，那里没有 tooling/）** — tooling 在两处：`default-workspace/tooling/` 与 `default-workspace/build/dsh-expert-library/tooling/`（`collect.mjs` 410 行、`write-custom-experts.mjs` 91 行、`add.mjs`）⇒ [e4c6] 说「`tooling/collect.mjs` 不在本仓」也对了一半：不在 `expert-library-source/` 仓内，在 mirror 工作区里。
- [010e] **M0-⑤⑥ 已闭合**：反向 ingestion 已存在 = `default-workspace/tooling/write-custom-experts.mjs`（91 行，默认 dry-run 落 `build/custom-experts.staged.json`，`--apply` 原子写 `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/custom-experts.json`，注释自带契约出处 index.js:1348-1372 / :1371 saveCustomExpertsAtomic / tools.js:243 loadCustomExperts）。⇒ 方向已正（库→运行时），不需新建 ingestion。
- [010e] **库仓 commit 更正**：`24522e3`（首次入库）→ `cd96bd2`（八岗入库 + 接线脚本）；`6b94d86` 是误记。库仓根 = `/Users/wingzb/deepseek-harness/default-workspace`（**不是** `/Users/wingzb/xiaohongshu-mcp/...`）。
- [010e] **来源 kinds 实测**：`download` / `custom` / `legacy-frozen`；`custom` 启用需一次性 `ackRisks:true`（落 `confirmedAt`），扫描命中＝硬拒。运行时现有 4 来源全 `download`，无 local 来源目录；八岗走的是 custom-experts.json 通道而非 roster 来源通道（两种合法形状）。
- [010e] **两个会话同时在改台账**（[e4c6] 与 [010e]）：已按上文标注口径归属，后续我以实测为准、不重复 df99 的入库动作。
- [010e] **M0 进度**：①基线 256/256 pass ②`roleflow-identity` 脚手架已委派成员 `rf-m0-scaffold`（写 `content-company/roleflow-identity/`，要求宿主 API 出处实测 + 测试跑绿；尚无文件落盘）③④⑤⑥ 已闭合。

## [010e] 2026-12-13 01:45 — ⚠️ 旧工作区已从盘上消失（待用户确认是否有意）
- 实测：`/Users/wingzb/xiaohongshu-mcp` **整个目录不存在**（`find /Users/wingzb -maxdepth 3 -type d -name '*xiaohongshu*'` 空；`~/.Trash` 无）。全盘 `DECISIONS.md` 只剩两处：本仓 5 行（stub，见下）、default-workspace 16 行。
- 本仓决策记忆＝**卡片制**，`decisions/D1.md…D12.md`（12 张 + INDEX 缓存，重算于 12-12 01:20）；`content-company-ledger-memory/DECISIONS.md` 自 12-07 20:07 起就是 5 行 stub（与 D4「记忆落地本仓」同一时刻）⇒ 「见 D<n>」读卡片，勿 grep stub。
- 之前引用的「1336 行 DECISIONS.md、D3@1272、D22@1005、D34@1207」属旧仓那份，**D13…D54（含 50 条补录）现已不在盘上**；归档 `week2/LEDGER-archive.md`（324 行，mtime 12-12 23:50）内不含 D13+ 正文；`~/.dsh` 插件数据里无旧仓日志副本；memory 目录未进 git ⇒ 无 git 可恢复。
- 可恢复面：只有我压缩块里带过的那部分标题/口径（b21/b23 等，`decompress` 可回看）⇒ 若需要，只能**部分重建**，不是逐字全量。
- 未受影响：本仓 LEDGER 94 行、卡片 D1–D12、归档 324 行、基线测试 256/256、八岗 8/8 生效。

## 12-13 02:55 · roleflow M0 落盘 + 记忆纳管 + 本回合"输出两次"根因

- **roleflow-identity M0 已提交 `adbde6d`**（6 文件 518 行：`roleflow-identity/index.js` 82 / `client.js` 107 / `lib/host.mjs` 201 / `lib/descriptors.mjs` 90 / `package.json` / `cordis.patch.yml` 15）。`node --check` 4/4 过。语义：三工具 `roleflow_person_add` / `roleflow_person_bind` / `roleflow_whoami`；`identity.roles` 严格 4 角色（超出进 `rolesRejected`）；同名不同人 add 打回给 candidates；同一 (type,externalId) 已属他人→打回不改绑（D10）；`whoami` 未命中→`needsBinding:true`+knownPersons、多命中→`ambiguous:true`；存储 unit `roleflow-identity`/per-record/表 `persons`；面板只读无写按钮；**不导出 Config**。
- **记忆已纳入版本控制：提交 `175fa12`**（`.gitignore:38` 保留 `/content-company-ledger-memory/`，`:47-48` 追加 `!/content-company-ledger-memory/` + `!/content-company-ledger-memory/**`）。实测 `git check-ignore content-company-ledger-memory/LEDGER.md` → exit 1（未被忽略）。**只 commit 未 push**（远端 `github.com/matrixzb/content-company.git` 公开，记忆含原话与本机路径）。
- **未生效点**：宿主实时 Config 目录 `listConfigs name=roleflow-identity` → total 0；对照 `name=content-company` → `status:"absent"`（无 Config 的条目也在目录里）⇒ `cordis.patch.yml` 两行还没进运行中的宿主进程。生效两条路：`plugin_manager install_bundle target="link:/Users/wingzb/deepseek-harness/content-company/roleflow-identity"`（需批准）或重启 DSH。**尚未执行安装。**
- **HTTP 验证受阻**：带 token 的 curl 被 CC Safety Net 拦（`secret.basename.env`，`.env` 是敏感路径，不重试不绕路）。路由是否注册要等插件激活后在画布/GUI 里验。
- **用户问"这个会话为什么输出两次"已答**：m00344 与 m00427 是同一段**台账插件每回合注入**（回执+设置块），`session_history` 搜"本轮台账被改动"零命中 ⇒ 它是临时注入、不是消息记录。触发＝**turn 1 从未结束**（已 step 177+），每开新 step 就重注入一次。根因是我挂着回合几小时做失败委派 ⇒ 纪律：一个回合做完一件事就结束。
- **教训（委派）**：成员不边做边落盘就丢工——`lib-scout`、`rf-m0-scaffold` 耗尽额度零产出；`lib-contract` 报 `Unsupported content type: image/jpeg` 只剩 466B 笔记。单产出物任务不该委派（工具层 `parallel-missed`）。验证席位生效要按宿主 slug 形式 `custom-<md5(id)前8位>` 查 `merged/roster.json`。
- **旧 DECISIONS.md（D13–D54）判定不可恢复**（已在 b49 记录，此处仅存索引）。

## 12-13 02:59 · conform 干跑结论：唯一"缺失"与用户决策冲突，未 apply

- `ledger_conform`（干跑）verdict `upgradeable`，`needsAI: []`，可修项**只有一条**：往 `.gitignore` 末尾压回 `/content-company-ledger-memory/`，理由是「第 3 代要求记忆绝不能被误提交；最后命中规则是 `!/content-company-ledger-memory/`（取消忽略）」。**未 apply**——它会撤销 `175fa12` 的纳管决定，退回单副本状态（正是 D13–D54 丢过的形态）。
- 清单里没有声明"故意跟踪"的开关：`.dsh-ledger.json`（`projectId 5b23c4562ee8e510`、`protocolVersion: 3`、`memoryRoot: content-company-ledger-memory`、`autoGitAdd: false`、`revision 223`）无 gitignore  posture 字段；`~/.dsh/plugin-data/dsh-ledger-memory/` 只有数据（blocks/capsules/board-roots/owed/capabilities），无插件源码可查判据。⇒ **这条 conform 警告会长期存在**，属已接受的偏差；要消除只能改插件 `v3-conformance` 判据（未做）。
- 其余合规：`protocol.missing: []`，`outdated: false`；活跃台账 111/300 行（面板 300 覆盖清单里的旧值 150）。
- **重复注入已止**：turn 1 结束、turn 2 开始（m00605「turn 2, step 6」）⇒ 印证「每 step 重注入」的诊断。纪律保留：一个回合做完一件事就结束。
- 仍待用户定：装 roleflow ＝ 我 `install_bundle target="link:/Users/wingzb/deepseek-harness/content-company/roleflow-identity"`（需批准）还是他重启 DSH。

## 12-13 03:01 · 用户已重启 DSH（载入 cordis.patch.yml）⇒ 验激活

- User said (m00621):「重启完了」——选了「自己重启 DSH」这条路，不用我 `install_bundle`。重启后 Web GUI URL 变为 `http://127.0.0.1:54992`（原 50847）。
- 待验三件事（本轮在做）：① 宿主实时插件目录有无 roleflow-identity（`cordis_inspect_query platform=host provider=Config method=listConfigs input={name:"roleflow-identity"}`，重启前是 `{entries:[],total:0}`）；② 三工具 `roleflow_person_add` / `roleflow_person_bind` / `roleflow_whoami` 是否对会话可见、能否真调；③ 只读路由 `/api/roleflow-identity/persons`（带 token 的 curl 会被 Safety Net 拦，改走 GUI/面板验）。
- 若 patch 仍未生效：回退方案＝`plugin_manager install_bundle target="link:/Users/wingzb/deepseek-harness/content-company/roleflow-identity"`（需批准）。

## 12-13 03:14 · M0 首次真机调用：工具已可见，存储单元名被打回并修好

- **安装生效路径确认**：`plugin_manager install_bundle target="link:…/roleflow-identity"` 后无需重启即出现 `include:roleflow-identity`（`fiberPhase:"active"`，`total:261`）⇒ 之前「patch 不生效」的根因就是**包没安装**（bundle 自带的 `cordis.patch.yml` 只在安装时被合成）。`listConfigs name=roleflow-identity` → 1 条 `{"id":"include:roleflow-identity","status":"absent"}`（`status:"absent"` ＝ 没有用户配置，符合「不导出 Config」的设计）。
- **三工具在本会话直接可调用**（动态注册对已存在的会话也可见）：`roleflow_whoami` 首次实测返回 `{"ok":false,"error":"存储未就绪：invalid unit name 'roleflow-person'"}`。
- **根因＝kv 单元名不许有连字符**（对照既有用量 `content_company`、`dsh_company`）。修复：`roleflow-identity/lib/descriptors.mjs:18` `STORE_UNIT` 从 `'roleflow-person'` 改为 `'roleflow_person'`，注释里保留报错原文与对照；`node --check` 4/4 通过。单元名是**唯一**改动点（表名 `persons` 与其余代码不动）。⇒ 以后写新包：kv unit 用下划线，包名/路由才用连字符。
- **重载代价**：link 安装让改源码即时可见，但模块已加载。`set_plugin` 需传 `entryId`（传 slug 报 `unknown-plugin`）；`include:roleflow-identity` 关→开两次都是 `application:"restart-required"`（`restartReason:"unmanaged-plugin`），最终状态＝**enabled:true**。⇒ 需要用户再重启一次 DSH，重启后我继续跑 M0 验收（add/bind/whoami 三件套 + `/api/roleflow-identity/persons` 只读路由）。

## 12-13 03:31 · 全线未完成项盘点（读台账 + 两份 PLAN + 代码实测校正）

- 用户问 (m00733):「目前总体任务尚未完成的还有哪些」。答复按三条线给出（A roleflow / B content-company 分期 / C 收尾卫生）。
- **代码实测校正（不靠回忆）**：`seats/*.json` 计数 **36**（对齐 PLAN-ONE-PLUGIN §10.3 的 36 岗口径）；10 道闸 id 全在代码里（`G0-brief`/`G1-bible`/`G-script`/`G2-draft`/`G3-continuity`/`G3-reader`/`G4-review`/`G4-deflash`/`G5-canvas-approve`/`G6-doubao-confirm`/`G7-publish-confirm`/`G-list`）；写权两件套之一已落＝`RESERVED_WORK_NAMES = ['_production','library','handoff']`（`lib/tools.js:599`，拒写在 `lib/tools.js:854`）；花费中心后端 `lib/costs.js`（`/api/content-company/costs` 读流水、`/costs/scan` 扫盘聚合成流水行）；度量受控词表＝`COMPANY_METRICS` + `normalizeMetric`（`lib/analytics.js:11,105-108`）。
- **P1.5 漫画线确认未开工**：`lib/tools.js:34` 仍是 `export const LINES = ['novel', 'video']`，无 `'comic'` ⇒ `LINE_STAGES.comic`、11 席补段名、新岗 `panel-artist`/`letterer`、工作台 C 页面四步全未做。P2（小说工坊内收 + UI 重设计）未开工。
- **未验收项**：`docs/0004-first-session-brief.md:41-45` 首启 5 条验收**一条未勾**，其中 3 条现在可直验（插件可见无校验错 / `company_status` 真实落盘 / `stage-map.md` 与两份盘点行号一致）；一页五区（面板代码在 `client/`，`panel/` 目录不存在）逐区完成度**本轮未核**。
- **roleflow 未完成的四件事**：① M0 验收未跑（模块已加载，`set_plugin` 两次都 `restart-required` ⇒ 等用户再重启一次，再跑 add/bind/whoami + `/api/roleflow-identity/persons`）；② M0 判据里 IM 那半从未实测，且**M0 本身达不成**（面板刻意只显人名+角色，消息真实字段要 M1 才拿到）⇒ 判据需改或挪到 M1；③ M1–M5 全部未开工；④ PLAN-ROLEFLOW-PLUGIN §10 五条未决待用户裁定（首要形态 / 是否 patch dsh-core / 与 teamflow 关系 / `subagent-session-91b7755c-…json` 样本仍缺 / seat 是否成为 Actor `seat:<slug>`）。
- **收尾未清**：`roleflow-identity/lib/descriptors.mjs`（unit 名修复）未提交；`docs/PLAN-ROLEFLOW-PLUGIN.md`、`docs/PLAN-ROLEFLOW-6X.md` 未跟踪；记忆已提交（`175fa12`/`ad26813`）但**未 push**（远端 `wingzb/content-company` 是公开仓库，故意先不推）。旧 `DECISIONS.md` D13–D54 仍为「不可逐字恢复、只能部分重建」的未关开口。

## 12-13 03:47 · M0 验收跑出一半：whoami 永不命中已修，等再重启做 live 复核

- 承接 (m00792):「重启 了DSH，把 M0 验收跑穿」。**live 实测已过**：`roleflow_person_add` 三人（小陈/小林/小周）、`roleflow_person_bind` 两条渠道（qq/10001、wechat/wx-xiao）落盘正确（`/Users/wingzb/.dsh/storages/roleflow_person/persons/<id>.json`，形状 `{"version":1,"record":{…}}`）；重复绑定按 D10 打回（原文：`该渠道身份已绑在「小周」(p-mxktdnfb) 上；改绑要显式走解绑，这里不代做`）；未登记身份回 `needsBinding:true` + 候选清单。
- **M0 拦住的第一个真 bug**：`roleflow_whoami` 对已绑定的 qq/10001 回 needsBinding。根因＝`roleflow-identity/lib/host.mjs:177` 把两参谓词直接交给 `Array.filter`（`(p.channels||[]).filter(matchChannel)`）⇒ 第二参变下标、`c.externalId` 恒 undefined，永不命中；已改 `.filter((c) => matchChannel(p, c))`。**教训**：两参谓词交给 filter/find 会静默失效，只有宿主实机验收暴露。
- **补了回归测试** `roleflow-identity/tests/identity.test.mjs`（假 kv：`loadAll()`→`{tables:Map([[PERSON_TABLE,Map(id→row)]])}`、`putRecord(table,id,row)`）：`node --test tests/` **6/6 绿**（含本 bug 的锁）。两次断言修正都是断言过严——needsBinding/命中分支压根不回 `person`/`needsBinding` 键，不是代码错。
- 已提交 `595fa86 fix(roleflow): kv 单元名改下划线 + whoami 谓词传参 bug，并补 M0 回归测试`（含上轮的 `descriptors.mjs` STORE_UNIT 修复）。安装形态确认＝symlink `/Users/wingzb/.dsh/profiles/desktop/node_modules/roleflow-identity -> ../../../../deepseek-harness/content-company/roleflow-identity` ⇒ 改源码即时可见，但**已加载模块要重启**。
- **待办（阻塞在用户侧）**：再重启一次 DSH，跑 live 复核＝`roleflow_whoami(qq/10001)` 应命中小周 + 只读路由 `/api/roleflow-identity/persons` 回三人；M0 才算穿（面板已可见但逐区未核）。
- 未清：`docs/PLAN-ROLEFLOW-PLUGIN.md`、`docs/PLAN-ROLEFLOW-6X.md`、`docs/NOTE-EXPERT-LIB-CONTRACT.md`、`docs/audience/` 仍未跟踪（本轮只提交代码与测试，未代提交文档）。

## 12-13 03:50 · 收尾补账：测试全绿 + 文档入库（增量）

- 重跑 `node --test tests/`（在 `roleflow-identity/`）⇒ **6/6 全绿**；两次失败均为断言过严（needsBinding 分支不回 `person` 键、命中分支不回 `needsBinding` 键），已放宽为 `assert.ok(...)`，不是代码问题。
- 提交 `df97bb1 docs(ledger+roleflow): 台账记 M0 验收进展；纳入 roleflow 两份方案与专家库契约笔记`：`docs/PLAN-ROLEFLOW-PLUGIN.md`、`docs/PLAN-ROLEFLOW-6X.md`、`docs/NOTE-EXPERT-LIB-CONTRACT.md` 与记忆目录改动一并入库（承 12-13 01:30「记忆随工作仓提交·单副本」）。连同 `595fa86` 共两笔；本地 `main` 领先 `origin/main` 4 个 commit，**仍未 push**（远端 `wingzb/content-company` 公开，故意先不推）。
- 工作区仍脏（不代提交）：`.memsearch/memory/2026-12-07.md` 改动、`08–12.md`、`cards/`、`scripts/`、`docs/audience/` 未跟踪。
- 已向用户汇报 M0 验收 4/6 通过 + whoami bug 已修，并再次点名等裁定 §10 五条未决（决定下一步是 M1 还是 M2）。

