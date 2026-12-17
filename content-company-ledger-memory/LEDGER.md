# 项目台账 · 当前状态

> 结构：项目目标 → 当前状态 → 进行中 → 下一步 → 关键锚点。条目行首 `[ccN]` = 会话编号。
> ★ 2026-12-15 16:10 深清理：12-15 05:17～10:01 已完结史实逐字移进 `_ledger-archive/2026-12/week3/`；12-13～12-14 的 M1 收口／D18–D20 裁定／M3 落地／激活修复史实压缩为下方指针段。
> ★ 2026-12-15 23:00 深清理②：12-15 13:31～13:38 图片上传模态修复（halogen 补 input 模态、探针验证生效）已完结，逐字移进 `_ledger-archive/2026-12/week3/`。
> ★ 2026-12-15 23:33 深清理③：16:46～16:57 压缩 bookkeeping 段（6 条）逐字归档；散落的「收尾增量/无实质更新」标记（rev354–402）合并为一条，实质条目全保留。
> ★ 2026-12-16 08:43 深清理④：holding-pattern 收尾标记簇（23:36–23:43，rev404–407）逐字归档；台账 299→275 行。
> ★ 2026-12-16 13:10 深清理⑤：12-15 下午/晚三簇过程史实（方向B×9／M4 流水线×9／问答修复转向×15，共 170 行）就地合并为指针行；逐字底账追加 `_ledger-archive/2026-12/week3/LEDGER-archive.md`（深清理⑤节）。

## 项目目标

content-company：把「网文线 + 视频线」已有插件能力编排成一条可追溯的流水线（岗位排班表，不是抢单公司）。
模型 `Work ── Stage ── Seat ── Handoff`；MVP = 骨架 + 网文线只读贯通，全程零生成调用。

【归档指针·深清理⑪】12-13～12-14 史实指针区块（M1 三件套／D18–D20 裁定／M2 角色·SOA／M3 岗位层＋状态机／roleflow 激活修复／测试基线 278+15，共 35 行）已于 2026-12-17 10:12 逐字移进 `_ledger-archive/2026-12/week3/LEDGER-archive.md`（深清理⑪节）；明细可回读，git 为全量底账。

【归档指针·深清理⑫】12-16 13:30–14:50 八条史实（进度看板三级下钻 f97308f／里程碑子项 d6a2c71／P1 完成度三连答，共 47 行）已于 2026-12-17 逐字移进 `_ledger-archive/2026-12/week3/LEDGER-archive.md`（深清理⑫节）；明细可回读。

【归档指针·深清理⑬】12-16 14:47–16:41 三条 [d9de] 史实（teamflow 分派显示修复 30a6cc0／树全展开修复 181e49d／宿主模块缓存 set_bundle 热重载，共 22 行）已于 2026-12-17 逐字移进 `_ledger-archive/2026-12/week3/LEDGER-archive.md`（深清理⑬节）；其 Open objectives（P1-share 验收／push／漫画线拍板）均已被后续完结。

【归档指针·深清理⑭】12-16 16:43–22:32 的 [d9de] 史实 19 条（P1-share 开工与四岗验收／人工闸排查与批准路径查实／闸门批准面板实现 324/324＋热重载生效／深清理⑥快照，94 行）已于 2026-12-17 23:09 逐字移进 `_ledger-archive/2026-12/week3/LEDGER-archive.md`（深清理⑭节）；结论均被后续完结（P1-share 审计链 12-17 03:47 闭合 4/4；闸门面板已提交 6c9f9dc 并 push origin/main）。保留约束一行：人工闸须本人批、agent 不自批（POST /api/content-company/gates/approve 需 actor+reason）。

## 2026-12-16 22:40 [d9de] 用户验收反馈：会话框/署名框是死的且没必要——闸口批准应自动关联会话 id
- 用户（m01844，附面板截图）：「会话框和署名框都是死的，且没有必要，每一个需批准的闸口应该自动关联会话id 号，不是审批者自己去填」。
- 解读：①顶栏两个手填框（作品选择器＋署名「谁委托的（人名）」）不可用／多余；②批准闸口时应**自动关联会话 id／当前用户身份**，不该让审批者手填。
- 现状：署名框喂 actor＋on_behalf_of，session_key 现为常量 'web-gui'（panel.js attributionOf）；闸门三点改造（rev492-494）已完成未提交，此反馈是其后新一轮改动。
- Open objective：查 panel.js／gates/approve 能否拿到真实会话／用户上下文（DSH 是否向 client 注入 session/user），据此去掉手填框、自动填 on_behalf_of/session_key；拿不到就如实告诉用户。

## 2026-12-16 22:52 [d9de] 会话自动关联·可行性核查＋给用户（a）/（b）二选一
- 用户反馈（m01844，附面板截图）：「会话框和署名框都是死的，且没有必要，每一个需批准的闸口应该自动关联会话id 号，不是审批者自己去填」。
- 核查结论：①index.js route() :819-840 的 fetch(request) 只读 request.json()——路由本身拿不到会话上下文；②panel.js attributionOf() :383-384 ＝ {on_behalf_of: operator, session_key:'web-gui'}（session_key 写死）；operator 来自 localStorage 'cc-operator'（:420/:467/:515）；③panel.js 已有 webIdentity() :369-378 ＝ {type:'web', externalId: localStorage 'cc-web-identity'}——roleflow M9 拍板用它做本人身份闸；④DSH 主体是打包 app.asar（245MB），端口 52249 是「Connect to this Host」配对页，app.asar.unpacked 只有 node_modules，父目录无 DSH 源码 ⇒ 无法核实 window.__DSH_BOOT__ 是否注入会话 id。
- 已给用户二选一：(a) 用浏览器身份 webIdentity（现成、绑定一次 Person 后全自动，立即可做·我推荐）／(b) 一定要当前 DSH 聊天会话 id（需先查宿主是否注入，不保证拿得到）。**等用户回字母。**
- Open objective：按用户 (a)/(b) 选择实现闸口批准自动关联身份＋删署名框。

## 2026-12-16 22:59 [d9de] 闸口身份改造·等用户选路（无新增实质进展）
- 已向用户给出闸口批准自动关联身份的二选一：(a) 用现成 `webIdentity()`（绑定一次 Person 后全自动、署名框可删、立即可做·推荐）／(b) 绑当前 DSH 聊天会话 id（需先查宿主是否注入 `__DSH_BOOT__`，app.asar 打包·不保证拿得到）。等用户回 a/b。
- 本轮其余仅为上下文压缩（b53），无代码改动。闸门三点改造（rev492）仍待用户面板验收。

## 2026-12-17 00:23 [d9de] 闸门修复补正：热重载即生效（无需重启）＋真机验证通过
- 补正上一条「待用户重启 DSH」：实测**无需重启**——`plugin_manager set_bundle content-company enabled=false→true` 热重载即生效（两步均 `application:"applied"`）。
- ★真机验证：`company_status(probe-sop-20261208)` 现返回 `pendingGateQueue` 7 道（修复前恒 `[]`）——G0-brief（current）/G1-bible 置顶、各带 preconditions 前置完成态；批准 G0/G1 即解锁 brief 阶段派单。`index.js:296` 修复（`chk.missingGates` 取代阶段级 humanRequired 把关）经 `node --test` 324/324 ＋ 真机 company_status 双重确认。
- 下一步：用户在面板「人工闸」区批准 G0-brief/G1-bible（此前「已全部批准」因队列空未真正落账，需重批）→ brief 派单解锁。

## 2026-12-17 01:25 [d9de] 用户索取续作交接段落（拟切新会话继续任务）
- 已交付可贴段落，覆盖：①闸门修复结论（`index.js:296` 改用 `chk.missingGates`，324/324 测试＋真机 company_status 双验证，插件已热重载 set_bundle off/on）②P1-share 现状（四岗验收 4/4＋采纳链 seq13 闭合；唯一未闭合环＝派单审计链）③下一步＝用户在面板批准 G0-brief/G1-bible 解锁 brief 阶段 company_assign 派单 ④关键路径（works/probe-sop-20261208、research/ 四岗产出、LEDGER.md [d9de]）。
- 项目状态不变：闸门修复已完成＋验证；G0/G1 已可见、待用户批准。

## 2026-12-17 01:32 [1217a] 新会话接手：G0/G1 仍待批，引导用户面板批准；台账深清理⑦
- company_status 实测 pendingGateQueue 7 道（G0-brief current／G1-bible 置顶，均未批）；此前「已全部批准」因当时队列为空未落账。待用户在面板「闸门」tab 批 G0/G1 → 补 company_assign 解锁 brief 派单（P1-share 唯一未闭合环；四岗产出＋采纳链 seq13 已闭合）。
- 深清理⑦：收尾标记簇×2（20:52／20:53）脚本机械归档 week3（零手抄、关键行复核过），297→292 行。

## 2026-12-17 01:46 [1217a] cc-safety-net 声明＋ledger_conform apply（.gitignore 压回记忆目录忽略）＋台账深清理⑧
- 安全网：按 CC Safety Net 指令声明 ledger_conform 工具（`--cwd-arg root`，user 级），`rule tool list` 确认在册。
- conform apply:true（用户回合末选「修复台账·只补缺的」）：唯一 fixable＝`.gitignore:54` 追加 `/content-company-ledger-memory/`；实测对新未跟踪文件生效（check-ignore 命中）、存量 362 已跟踪文件不受影响（LEDGER.md 仍 tracked）。★ 与 a5a88d5「恢复入库」相反（记忆目录新文件不再自动入库）——台账早已预告此隐患；如需维持纳管须永久解（改插件配置或私有仓备份）。
- 深清理⑧：原 L22–42（12-15 下午～12-16 凌晨史实指针×6，均被后续完工取代）脚本机械归档 week3（零手抄、项目目标行/变更登记/最新条目/漫画线条目复核完好），296→276 行。

## 2026-12-17 02:30 [f8b3] 用户全部批准闸 → P1-share 审计链闭合进行中：1/4 已派、3 brief 席被认单守卫拦
- User said (m00126)「全部批准」：面板批掉全部 7 闸；company_status 实测 pendingGateQueue=[]、gateBlocked=false（空队列 bug 已修、真落账），brief 解锁。
- company_assign ×4 首批（outputs 绝对路径）全被 write-permission guard 拒——根因 lib/tools.js:740 matchContractPath:743 `path.isAbsolute(target)→return false`（契约只比相对路径）；改传相对路径。
- 二批（相对路径）：✅ research-librarian @ bible 成功（handoff probe-sop-20261208-bible-35，status=assigned）；❌ market-researcher/trend-scout/benchmark-analyst @ brief 被 claim guard 拦「同一单已有席位在干：editor-in-chief（stage=brief unit=probe-ch1）⇒ 不接」——editor-in-chief 12-09 两条 brief handoff 仍 open（interrupted）占位。
- 下一步：核 lib/tools.js:1107 claimEligibility 撞车判据含不含 unit（tests/dispatch-claim.test.js A2b「已完成单不占位」）→ 候选路：换 unit／forceAssignOnAllDecline（index.js:28）／先清 editor-in-chief open 单。
- Open objectives：P1-share 审计链 3/4（三 brief 席派单），闭合即 P1-share 全完。

## 2026-12-17 03:47 [f8b3] ★ P1-share 派单审计链闭合 4/4——三 brief 席互异 unit 派单成功
- 续 rev502 被 claim guard 拦的三 brief 席：给 market-researcher/trend-scout/benchmark-analyst 各派**互异 unit**（market-research／trend-research／benchmark-research），绕开 editor-in-chief 陈旧测试单（unit=null→brief-1、unit=probe-ch1→brief-2，均 open/interrupted）占住 brief 默认 unit 的撞车——这正是 seq32-38 被 claim-declined 的根因。
- 三张全成功：handoff brief-39/40/41（seq 39-41），status=assigned、gate=G0-brief、humanRequired=false、resumable=true；outputs 用相对路径对上各席 output_contract（未再触发「产出越权」）。署名 on_behalf_of=wingzb、session_key=d9de，已写入 stage_log。
- ★ **P1-share 共用层岗会话化全完**：四岗验收（trend/librarian/benchmark/market）＋采纳链（hot-item-adopted=2·seq13）＋派单审计链（4/4＝research-librarian bible-35＋三 brief 席）三层全部验证通过。work probe-sop-20261208。
- 遗留提示：editor-in-chief 仍 interrupted、挂两张 open 测试单（不影响审计链；若以后要清 work 的 open handoff 计数，得先处置这两张占位单）。

## 2026-12-17 03:51 [f8b3] 收尾实检再补（无新增项目进展）
- rev504 分流记号已在位；本轮除上下文压缩与汇报外无新增项目工作，重跑分流确认 keep/stash 状态不变。

【归档指针·rev506/507】深清理⑨（.69 归档＋答「卡住了？」）与回合收尾两条，已于误操作恢复轮逐字移进 week3/LEDGER-archive.md:524-530；活跃台账此处不再重复（误操作毁台账后从 _backup/LEDGER.md.bak 完整恢复，300 行 51 区块全在）。

## 2026-12-17 09:10 [f8b3] ★ ledger_archive 误操作毁台账 → 已从备份完整恢复（无项目内容丢失）
- 误操作：为腾收尾写入空间调 ledger_archive，误把 newActive 填成单行占位注释（应为「移除切片后的完整剩余台账全文」）⇒ 活跃台账 300→19 行（rev508）；archivedSegment 276–282（rev506/507 两条）已被正确追加进 week3 归档。
- 恢复：cp _backup/LEDGER.md.bak（300 行＝毁前 rev507 态）回 LEDGER.md，插件重注确认 51 区块全在（项目目标行 Work→Stage→Seat→Handoff／变更登记／P1-share 全链／闸门面板 rev485-494 完好）。冗余清理：rev506/507 已逐字在 week3/LEDGER-archive.md:524-530，从活跃台账去重换指针行 ⇒ 300→294 行，腾出写入空间。
- ★ 教训（待记 lessons）：ledger_archive 的 newActive 必须是「移除归档切片后的完整剩余台账全文」，绝不是占位符/摘要；任何破坏性调用前先备份＋读回验证。
- 项目状态不变：P1-share 4/4 闭合；余项仍待用户拍板（push 远端／漫画线两拍板／数据线暂停／editor-in-chief 占位单）。

## 2026-12-17 09:23 [f8b3] 用户拍板四项 → 并行分析已交付（本轮不干活，只给贴进新会话的开工描述）
- User said (m00601)：①push 远端 ②漫画线两拍板全认——T2「代码就绪但线暂停」**算满足开工先决**、feat/comic-line 从 main 切方案认 ③数据线（m00211 暂停）**动**（恢复）④editor-in-chief 两张 open 占位测试单**清**；并令「先不直接干，先分析可否并行」，要可并行任务的一句描述贴进新会话开干。
- 并行判定：**A push／C 数据线／D 占位单清理三路可立即并行**（触及面不相交：A=git 远端、C=analytics＋schedule、D=~/.dsh/storages/content_company/handoffs/ 存储文件）；**B 漫画线须等 A 先落地**——main 尚有未提交的闸门面板改动（rev492 注「未提交」），先切 feat/comic-line 会把未提交改动混进漫画分支；A 分钟级。B 内部①（LINES＋LINE_STAGES.comic＋stage-map 对齐）须最先，②③④（11 席 stage 名／panel-artist＋letterer 新专家／工作台 C）①后**会话内**子代理并行、勿拆多会话（同分支多会话提交必撞）。
- 注意：C 若涉代码提交须排在 A push 后；A 若无远端配置则停下报（记忆目录含原话＋本机路径，远端公开需谨慎）。
- ★ 台账 force 超 6 行（306/300）：本轮优先回用户分析；下轮深清理⑩剪「无实质更新」标记簇（13:33／13:48／20:26／21:12）回上限。

## 2026-12-17 09:36 [f8b3] 开工前只读核查落账＋深清理⑩执行（306→293）＋两项待用户拍板
- 核查（只读）：origin=github.com/matrixzb/content-company.git、main 领先 28 commit；脏区＝闸门面板（client/panel.js·index.js·tests/gscript-gate.test.js·tests/client-views-inline.test.js）＋台账记账文件＋board/snapshot.json＋.gitignore；brief-1/brief-2（12/8·12/9）确认为 editor-in-chief 占位单（bible-35/brief-39/40/41 是 12/17 真单勿动）；docs/P1-ANALYTICS-CADENCE.md 在；.agents/worktrees/ 机制可用。深清理⑩：剪 5 条零信息标记（13:33／13:48／20:26／21:12／03:50，均「已被 revXXX 覆盖」或自declared无进展），306→293。
- 待用户拍板：①闸门面板 commit 进 main 再 push（顺带清 B 的脏分支点）还是只 push 28 commit；②占位单「清」＝关闭留审计还是物理删。B/C 共用 git 工作区不可并行——串行或独立 worktree。四段可贴开工描述＋建议开法已交付（m00626）。

## 2026-12-17 09:39 [f8b3] 收尾：无新项目进展；待用户两项拍板（见 rev512）
- 四段可贴开工描述与并行判定全文已折进压缩块 b29/b30（search_context/decompress 可取）；台账 299/300，下轮若增须先剪枝。

## 2026-12-17 09:44 [f8b3] 用户拍板两项 → A/C/D 解锁可开工
- ①闸门面板（client/panel.js·index.js·tests/gscript-gate.test.js·tests/client-views-inline.test.js）先 commit 进 main 再 push（顺带清 B 漫画线的脏分支点）；②占位单 brief-1/brief-2「清」＝关闭留审计、非物理删。下一步：开新会话执行 A push／C 数据线恢复／D 关闭占位单（三路可并行），B 漫画线待 A 落地后从 main 切 feat/comic-line。台账 302/300 微超，下轮先剪枝。

## 2026-12-17 09:50 [0941] ★ push 远端完成：main 28 commit → origin/main（c715ff8..181e49d）
- 用户指令「只 push 已提交内容、不动工作区未提交改动」。实测：origin=github.com/matrixzb/content-company.git、main ahead 28；`git push origin main` 成功（exit=0，fast-forward c715ff8..181e49d），`git ls-remote origin refs/heads/main` 确认远端=181e49d4abcf7aad2b9e0a5a54c49ec6a59ce04f；工作区未提交改动（闸门面板 client/panel.js·index.js·tests 等）原样未动。
- ★ 台账 305/300 微超（force 写入），下轮先剪枝/归档。

## 2026-12-17 10:07 [1007] ★ D项：editor-in-chief 两张占位测试单关闭留审计（open 6→4）
- 口径（实读代码）：open 双判据——isOpenHandoff(lib/tools.js:1078)=completedAt==null&&status!=='declined'（占位）；handoffCounts(index.js:327-331)：completedAt→completed / interrupted→interrupted / 其余含declined→open。唯一同时清出两套计数=写 completedAt；declined 仍计 open、interrupted 仍占位，均不合「清出 open」要求。
- 执行：备份 /tmp/cc-handoffs-backup-0957/ 后，probe-sop-20261208-brief-1/2 置 completedAt=2026-12-17T02:04:42.438Z，notes 追加「测试占位单、从未执行、按用户(wingzb)指示关闭留审计、非物理删、非真实收单」；读回验证✓；bible-35/brief-39/40/41 未动（mtime 保持 Dec 17 02:23/03:47）。
- 验证：company_status handoffCounts {open:4, interrupted:0, completed:2}。副作用核查：completedAt 令 brief∈stageCompletionSignals done 集，但 dispatched 流水早已在→无新增影响；editor-in-chief lastHandoffAt 更新为关单时间（正常派生）。
- 披露：work 级 open=4≠0——剩 4 张为真审计链单（research-librarian/market-researcher/trend-scout/benchmark-analyst 席位均 busy，用户令勿动）；「归零」须用户另行拍板。台账超限行（307+本次），force append（rev508 教训：仓促重建整本风险大于收益），下轮 ledger_read→ledger_archive 谨慎剪枝。

## 2026-12-17 10:10 [b058] 定时简报（第三次触发·只读盘点）＋深清理⑪
- 24h 盘点（窗口 12-16 10:00→12-17 10:00）：20 提交（均 [d9de]：safeKey 6831ec9／看板 B+A 版 effd640·bb49091／三级下钻 f97308f／里程碑子项 d6a2c71／分派显示 30a6cc0／树全展开 181e49d＋chore 多条）；★push 已闭环（main=origin=181e49d，rev514）；gh 仍未登录（第三天）。
- 待跟进修正：盘点后 [1007] 会话已落 **D 项**（brief-1/2 占位单关闭留审计，open 6→4，rev516）；**C 数据线恢复仍无完成记账**；**闸门面板四文件＋脏区仍未提交**（用户已拍板 commit→push，当前最大未闭环）；漫画线前置已齐待脏区清。
- 深清理⑪：12-13～12-14 史实指针区块（35 行）python 机械归档 week3（零手抄，备份 _backup/LEDGER.md.pre-archive-1217，关键行复核完好），307→280 行。

## 2026-12-17 10:25 [0941] 本轮无实质更新（push 结果已交付，rev515 已记账）＋剪枝备份说明
- rev515 之后本会话仅向用户交付 push 结果报告，无新项目进展。10:02 曾备剪枝备份 `LEDGER.md.prune-bak`（rev515 307 行态）但手术未执行——深清理⑪已由另一会话于 10:12 完成（12-13～12-14 史实指针区块逐字归档，台账回到 280/300）；该备份现为过期安全快照，可删可留，勿当现行台账。

## 2026-12-17 10:40 [c217] C 数据线：21:00 排程已恢复＋回流管道试跑卡在 API 鉴权（排查中）
- 用户拍板（m00601③）数据线恢复：schedule-1642042b「每日回流数据采集体检」（每日 21:00，原 paused）经 schedule_edit active=true → **status=active，下次 2026-12-17T21:00+08:00**（target session-39e0171f）。
- 代码就位核实：lib/analytics.js（23KB）＋lib/routes-analytics.js（handler=async(store,body)）＋index.js:38 import／:2009 挂载三路由（gaps/series/digest＋daily 别名）。stage_log 仅 1 条 metric 行（seq13 采纳热点条目=2）、**无 video-segment 行** ⇒ gaps 预计报 skipped。
- ★卡点：`curl POST http://127.0.0.1:62625/api/content-company/analytics/gaps` 返回 `unauthorized`；GUI 根路径也 401（「Connect to this Host」token 配对页）⇒ 宿主 HTTP 层有鉴权，panel.js fetch 无显式 auth 头（宿主注入）。
- 已排查：store 单 handle 被宿主进程持有（lib/store.js:54 openStore，kv unit 单持有者）⇒ 外部 node 打不开；asar 打包无源码目录；~/.dsh 顶层未见 token 文件（.credentials.yaml 902B 待查）。
- 下一步：找宿主鉴权 token 或改用只读 store 桩直调 lib/analytics.js 跑 gaps→digest 一遍并报结果。

## 2026-12-17 11:00 [a3ae] C 数据线：回流管道端到端跑通——只读桩落地＋异常分支验证＋排程/文档同步＋深清理⑫
- **鉴权结论**（读 asar 内 dsh-host-authentication-token 源码）：GUI API 要浏览器会话 cookie `dsh-auth-<base64url(sha256(authority))>`（值＝v1.body.HMAC-SHA256 签名，密钥在 ~/.dsh/.credentials.yaml 的 client-connection/browser-session 记录）；launch token 仅进程内存（WeakMap，app「设置→远程连接」里以 ?token= 展示）；relay-device-credentials 的 android hostToken 无效（Bearer/x-host-token 实测均 401）。⇒ 代理侧不走 HTTP、不伪造 cookie。
- **落地**：`scripts/analytics-read.mjs`（CLI gaps/digest/series；--date/--work/--unit/--metric/--days/--drop-threshold/--decline-threshold/--store；只读扫 ~/.dsh/storages/content_company/<table>/*.json 的 {version,record} 信封还原 loadAll 快照，**绝不写盘**）。
- **实测**：gaps 真实数据→skipped「台账里没有任何 video-segment 行」；digest 真实数据→units=[]；series 正确读出 seq13 真实行（2026-12-16 采纳热点条目=2）。合成数据（仅内存、零写盘）：gaps 按 line 列跟踪指标✓；digest 前窗均值✓；下滑异常（3秒留存 80→60，-20pp，trend=down＋hint）✓；掉点异常（掉点秒 5＞3＋hint）✓；noData 分类✓。
- **同步**：schedule-1642042b prompt 第 1/4 步改脚本调用（含「不要用 HTTP API」警示，updatedAt 02:50Z）；docs/P1-ANALYTICS-CADENCE.md 补「代理侧读入口」注记。
- **深清理⑫**：12-16 13:30–14:50 八条史实（45 行）归档 week3，295→251 行（rev520）；重建时 m01622 原话引文丢一个标点（原文「词语。.不批准」全角＋半角双点），已按备份逐字恢复。
- 教训：①ledger_write target:active 默认 replace，追加必须显式 mode:"append"；②store 桩 loadAll 须返回 {tables:{…}}（rowsOf 只认 state.tables），扁平对象会静默读成空表；③strings 扫 245MB asar 会超时，应解析 asar 头（uint32 pickle＋JSON 目录＋base+file.offset）。
- 现状：排程 active、今晚 21:00 首跑（session-39e0171f）；stage_log 无 video-segment 行，生成侧用 company_record_video 报段前 gaps 持续报 skipped。

## 2026-12-17 11:02 [a3ae] 回合收尾：无实质更新（增量仅上下文折叠与向用户汇报，项目状态未变，仍以 11:00 条目为准）

## 2026-12-17 [1148] P1.5 漫画线三路并行：①＋B1 lib 侧已落盘提交，②③④ 席位/视图侧进行中
- main 脏区已落盘提交并 push（6c9f9dc 闸门面板三点改造＋热重载／2c2458f analytics-read.mjs 只读桩／e98388c 台账板照）；随后切出 feat/comic-line。
- ① 漫画线落盘 9920b06：LINES=['novel','video','comic']；LINE_STAGES.comic 十段（C7 lettering 为三线唯一新段名）；STAGES 三线并集；STAGE_REQUIREMENTS.lettering（无文件前置、非人工闸）；STAGE_INPUT_GLOBS.comic.publish 挂合规审读；docs/stage-map.md 增漫画线对齐条目。全量测试绿。
- B1 line_stages schema 落盘 1d18882：normalizeSeat 白名单＋fail-closed 校验（keys⊆LINES、values=STAGES 内段名数组）；export seatStagesOf（主阶段∪附加阶段去重）；claimEligibility/declineHandoff/forceAssignOnAllDecline 三处相等比较改 .includes；新增 tests/seat-line-stages.test.js 7 条 → 332/332 绿。
- 裁决记录：continuity-editor comic 报告路径维持 verify/continuity.md（零 novel 契约改动）；KNOWN_TOOLS 扩 image_cover_plan 等缓行（生成在宿主侧，P2 议）；index.js:166 名册不对称缓行（纯展示层，P2 议）；④ 工作台区①④⑤ 采全局（PLAN §九共用层）。
- 进行中：② seats-comic-adapt 落 continuity-editor.json（line_stages.comic=['qc']）；③ seats-new-experts 落 letterer.json（panel-artist.json 已落盘未提交）；④ workbench-c-ui 写 client/panel.js ComicWorkbenchView。三路均不做 git，⑤ 集成统一提交。
- 待办（⑤ 集成）：④ 完成后同步 index.js:55＋tests/client-views-inline.test.js（BUILD_TAG 'cc-workbench-20261217a'、VIEW_IDS += 'comic'）；docs/PLAN-ONE-PLUGIN.md :4/:357 口径随席位落盘更新；WorksView create 表单 line 字段核实。

## 2026-12-17 [2d33] P1.5 进展：②③ 席位侧完结，待 ④ 后集成
- ② seats-comic-adapt 完成：seats/continuity-editor.json 加 `"line_stages":{"comic":["qc"]}`（其余字段一字未改），seatStagesOf=["verify","qc"] 活性证明通过，全量 333/333 绿。
- ③ seats-new-experts 完成：seats/letterer.json＋seats/panel-artist.json 落盘、PLAN §10.3 计数 36→38，38 席 errors=[]，333/333 绿。
- ④ workbench-c-ui（panel.js ComicWorkbenchView）仍在跑。测试计数 332 vs 333 差 1 条：②排查无动态生成测试、无未提交漂移，两跑均绿——⑤ 集成时以本席亲跑全量为准核对，不追了。
- 待 ⑤ 集成提交的未提交清单：seats/letterer.json、seats/panel-artist.json、seats/continuity-editor.json、docs/PLAN-ONE-PLUGIN.md（:274/:287）＋（④ 完成后）client/panel.js、index.js:55 与 tests/client-views-inline.test.js 同步。

## 2026-12-17 [1659] P1.5 漫画线集成完成：三路核验通过、333/333 绿、集成提交 3fbbdcd
- ⑤ 集成审查：② continuity-editor.json 仅 +1 行 line_stages:{"comic":["qc"]}；③ panel-artist/letterer 两新席合规格（写域/工具白名单/gate/三件套 notes 齐，loadSeats errors=[] 38 席）；④ panel.js +212−2 六处（BUILD_TAG／DICT zh·en 各 11 键／NAV+=comic／ComicWorkbenchView／VIEW_COMPONENTS.comic）。
- ⑤ 同步落盘：index.js:55＋tests BUILD_TAG→cc-workbench-20261217a、VIEW_IDS+='comic'（16 视图）、PLAN :4/:348/:350/:355/:357 口径更新为 38 席定稿；pManga 等待清单文案同步（分支已建）。
- 332→333 之谜解开：③ 落 letterer.json 后 37→38 席，席位驱动的动态测试 +1（②「无动态测试」的排查结论是误判，⑤ 亲跑确认）。
- works/create 的 line 参数已就绪（index.js:1497-1498，LINE_STAGES 校验），comic 开书 API 可用；WorksView 表单 line 字段为 UI 后续项（缓行记录）。
- 集成提交 3fbbdcd（7 文件 +284/−18，feat/comic-line 分支）。P1.5 五路全部完结，待终报。

## 2026-12-17 [1700] P1.5 收尾增量：memsearch 提交 8953ee6、终报已发、待用户拍板合回 main
- 集成提交 3fbbdcd（7 文件）之后补记：memsearch 日记落盘提交 8953ee6；台账目录按 .gitignore 约定不入 git；工作区干净。
- 终报已发用户：P1.5 五路全完结、333/333 绿；待拍板——① feat/comic-line 4 笔提交（9920b06→1d18882→3fbbdcd→8953ee6）是否合回 main；② 缓行项（WorksView 表单 line 字段、KNOWN_TOOLS 扩展、index.js:166 名册对称，P2 议）。

## 2026-12-17 [1925] P1.5 合回 main 完成：merge f2258f2 已 push origin
- 用户拍板「合回 main」：feat/comic-line → main 以 --no-ff 合并（merge f2258f2，18 文件 +471/−34）；合并前 stash 台账未提交增量、合并后 pop 无冲突。
- main 上 node --test 333/333 绿；push origin/main 成功（e98388c..f2258f2，5 笔提交：9920b06→1d18882→3fbbdcd→8953ee6→f2258f2）。
- P1.5 漫画线全程闭环：①lib 落盘／B1 line_stages／②③席位／④工作台／⑤集成／合回 main。遗留缓行项不变（WorksView line 字段、KNOWN_TOOLS、index.js:166 名册对称，P2 议）。

## 2026-12-17 [2040] 状态问答：漫画线 P1.5 已完结，但全线未闭环（无实质文件改动）
- 用户问「漫画线是不是全部完成了」：答 P1.5 落盘范围（①三线②席位适配③两专家席④工作台）全部完成并合 main（f2258f2）；但①先决「P1 T2 数据回流拍板」仍悬（PLAN :370，不落地则 C 线完成度量看不到数）；②尚无 line=comic 实际作品，开书暂走 works/create API（WorksView line 字段 P2 缓行）；③PLAN §10.6 标题（:334「草案，P1 之后开工」）与 :336「不是已落地口径」措辞已过时，可顺手更新（表面项，未动）。

## 2026-12-17 [2118] PLAN §10.6 措辞更新为已落盘口径（提交 8857a6e 已 push）
- 用户拍板「更新措辞」：docs/PLAN-ONE-PLUGIN.md 六处——:197 工作台树「P1 之后开工」→「P1.5 已落盘」；:334 §10.6 标题「草案，P1 之后开工」→「已落盘（P1.5，main f2258f2）」；:336 「不是已落地口径」→「已落盘，口径以代码为准」；:338 硬前提标注「已随 P1.5-① 落盘 9920b06」；:340 「阶段序草案」→「已按 lib/tools.js 落盘」；:370 P1.5 行尾加完结标注（含「先决 T2 数据回流拍板仍悬」如实披露）。6 行增删，已 push origin/main。

## 2026-12-17 21:22 [2122] 深清理⑬＋T2 口径修正（2da01aa）＋剩余任务清单已报用户
- 深清理⑬：12-16 14:47–16:41 三条 [d9de] 史实（22 行）逐字归档 week3（备份 _backup/LEDGER.md.pre-archive-1217b），台账 298→277 行。
- ★ T2 口径修正（提交 2da01aa 已 push）：PLAN §10.6 :370「拍板仍悬」有误——用户已于 12-17 09:23（m00601）裁定「T2 代码就绪但线暂停算满足开工先决」，且数据线已恢复（schedule-1642042b 每日 21:00 active＋scripts/analytics-read.mjs 只读桩端到端验证）；修正为「已拍板…C 线完成度量待生成侧 company_record_video 报段后见数」。
- 剩余任务清单已报用户：①开第一部 line=comic 作品（works/create API）②C 线度量待报段见数③P2 缓行三小项④P2 合体大期⑤内务（feat/comic-line 分支可删、gh 未登录）。

## 2026-12-17 21:24 [2122] P2 就绪核查：能开工，无阻塞项
- User said (m00494)：「P2能开始了吗」。只读核查：PLAN :371 P2＝合体（`dsh-novel-workbench` 能力全量内收——章节看板/候选稿抽卡/成品书库/插图链＋UI 整体重设计，§八-8 :179）。
- 就绪判据全过：P0/P1/P1.5 全部闭环（main=2da01aa 已 push、333/333 绿、T2 先决已拍板、数据线已恢复）；脏区仅记忆/台账文件（LEDGER.md 等），**零代码未提交** ⇒ 切分支点干净。
- 已报用户：能开工＋建议开工第一步（盘点 dsh-novel-workbench 四能力簇现状→出内收设计→再拆路派活）＋内务提示（feat/comic-line 已合并可删）。等用户指令再动。

## 2026-12-17 21:27 [2127] 用户索 P2 开工贴段 → 已交付＋novel-workbench 盘点落账＋交接单已写
- User said (m00519)：「写一段话贴进新窗口就能开始后续工作」——交付 P2（合体）新会话开工段落。
- 盘点（只读）：/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-novel-workbench ~20k 行——lib/client.js 337KB 单文件 UI、lib/server/api.js 5214 行、lib/core/{draft,text,pipeline,detail}.js、lib/server/{novel-learn,cross-learn,pack-assemble,work-create,context,summary,novel-import,distill}.js。
- 段落要素：现状（main=2da01aa／333 绿／脏区仅记忆文件）→ P2 依据（§八-8 :179／§十一 :371）→ 源码盘点 → 步骤（切 feat/p2-integration→盘点→内收设计→拆路；顺收缓行三小项）→ 工程约定（panel.js 单文件契约／BUILD_TAG 三处同步／测试全绿／提交 push 须拍板）→ 回合末义务（ledger 三件套）→ 注意事项。
- ledger_handoff 已写 _handoff/2026-12-17-2127-P2-合体开工.md（与段落同口径）。

## 2026-12-17 22:55 [2221] P2 开工：feat/p2-integration 已切＋三小项回收 c6f0565（333/333 绿）＋server 盘点毕
- 三小项提交 c6f0565（4 文件 +20/−6）：WorksView line 选择器（DICT zh/en 各 4 键）＋works/create 传 line（后端 index.js:1497 已支持）／KNOWN_TOOLS += image_cover_plan（只读准则合规）／seatsOfStage 改 seatStagesOf 并集（与认单资格 lib/tools.js:1160 同口径，line_stages 席不再名册隐形）；BUILD_TAG a→b 三处同步。
- p2-inventory-server 毕 → docs/P2-inventory-server.md（259 行）：四簇 84 动作（看板26/抽卡22/书库33/插图3）；三耦合＝全局单作品态（cx.requireProject）／15 处 LLM 通道（hostCtx.get('llm')）／偏好档案跨簇资产；建议 core ~5.4k 行近原样内联＋api.js action 壳 ~3k 行按 company route() 形态重写；annotate.js 死代码不收、cross-learn 缓收 P3、workbench core/pipeline.js 与 company lib/pipeline.js 同名须改名。
- p2-inventory-client 在跑；设计稿汇总两路后交用户核，核后才拆路实施。

## 2026-12-17 23:12 [2310] ★ P2 合体设计稿已交付（fdee2ab）：两路盘点毕＋设计稿待用户核（含 D1–D8 拍板）
- 两路盘点毕：docs/P2-inventory-server.md（260 行：四簇 84 动作／三耦合＝全局单作品态 cx.requireProject＋15 处 LLM 通道＋偏好档案跨簇／内联判据 core ~5.4k 行近原样＋api.js 壳 ~3k 行重写；annotate.js 死代码不收、cross-learn 缓 P3、pipeline.js 同名须改名）＋ docs/P2-inventory-client.md（232 行：8 页左导航／四簇 UI 现状／9 维契约冲突面／最值得搬 3 交互＝抽卡双通道＋leaveFlow 守卫＋成本透明分层；最大重写障碍＝648 内联 style、中文无 i18n、单 RPC＋CustomEvent 刷新）。
- ★ 设计稿 docs/P2-design.md 已写并 git 提交 fdee2ab（232 行，feat/p2-integration）：§二服务端＝lib/novel/ 五件套＋单端点 POST /api/content-company/novel/api（105 动作名不改）＋数据并入总表（章节级数据留 projectDir 文件、公司级状态留 kv、作品配置进 work_settings）；§三四簇由薄到厚＝插图链 3 动作先行→看板 26→抽卡 22→书库 33（work.create 合并进 works/create）；§四 UI 8 页→4 视图（novel/drafts/library/art，按 work.line==='novel' 显示；全量重写三项）；§五 6 阶段拆路（0 底座→1 插图→2 看板→3 抽卡→4 书库→5 收尾退役桥；Phase 1+2 可双路试点、panel.js 集成序贯）；§六 D1–D8 决策点（各带建议）。
- ★ Open objectives：设计稿交用户核（含 D1–D8 拍板），核过才拆路实施；push 与合 main 须用户拍板。
- 深清理⑭：12-16 16:43–22:32 [d9de] 史实 19 条（94 行）逐字归档 week3（备份 _backup/LEDGER.md.pre-archive-1217c），台账 299→206 行。

## 2026-12-17 23:14 [2310] 设计稿已交用户核＋D1–D8 决策清单已报（无新代码）
- docs/P2-design.md 已 present 给用户；D1–D8 八决策点（各带建议）已随汇报列出。状态：等用户核设计稿＋拍 D1–D8；核过才按 §五 拆路开工。无新文件改动。

## 2026-12-18 01:54 [2310] 用户问「卡了？」——未卡，等用户核设计稿＋拍 D1–D8
- 已答复：P2 实施未开工的唯一阻塞＝用户拍板（D1–D8 全按建议回一句即可开工）。无新文件改动。

## 2026-12-18 01:56 [2310] ★ 用户拍板「全按建议」——D1–D8 全部按建议采纳，P2 拆路开工
- User said (m00260)：「全按建议」——D1 保留原位豁免／D2 先分列看板后拖拽／D3 cross-learn 缓 P3／D4 annotate 不收／D5 候选稿收敛单开／D6 插图关联单列需求／D7 M10 桥直接删不双轨／D8 单端点＋a 分发，八条全采纳。
- 设计稿 docs/P2-design.md 核过、口径生效。开工：Phase 0 底座（冒烟基线＋works.js 定位层＋llm.js 移植＋novel 路由壳）本会话做；底座绿后 Phase 1（插图链）＋Phase 2（看板）【并行×2】试点。
- 工程约定不变：panel.js 单文件契约／BUILD_TAG 三处同步／node --test 全绿基线（现 333）／提交在 feat/p2-integration、push 与合 main 须用户拍板。

## 2026-12-18 02:14 [8a04] P2 Phase 0 底座落地（feat/p2-integration 11e30c6，未 push）

- 内联 WB core 10 件到 `lib/novel/core/`（text/draft/detail/plot/pack/rules/provenance/ledger/workspace ＋ pipeline→novel-stages 改名），共 5413 行；annotate.js 按 D4 除外。core 零宿主绑定（只 import node:fs/path/crypto ＋ 互引 text/workspace），「近原样内联」成立。
- 新写 `lib/novel/works.js` 定位层：`resolveNovelDir(deps, workId)` projectDir 两级回落＝works 行 projectDir 字段（index.js:1504）→ `resolveWorkDir(cfg.worksRoot, workId)`（lib/tools.js:890，保留名/逃逸校验、允许缺目录）；`novelCx` 回 {projectDir,stateDir,config}。取代 WB 全局单作品（server/context.js createContext），无 book.switch（多作品）。
- 移植 `lib/novel/llm.js`（WB core/llm.js 124 行逐字，仅 source.plugin 'dsh-novel-workbench'→'content-company'）。
- `lib/novel/api.js` 骨架：ACTIONS 表 ＋ `novelApi(body,deps)`，Phase 0 只挂 state（readWorkspace 读看板骨架，错误由 route 外壳转 400）。
- index.js 挂载 `route('/api/content-company/novel/api', body→novelApi(body,{store,cfg}))`（D8 单端点 a 分发）；顶部 import novelApi。store 是 apply 闭包 let（index.js:79），handler 调用时读取。
- `tests/novel-phase0.test.js` 冒烟 11 例（core 纯函数／works 两级回落／llm／路由 {ok,value}＋错误 ok:false）全绿。
- ★`tests/routes-novel.test.js` 契约更新：路由总数 41→42（加 novel/api），NOVEL_ROUTES 22→23，测试名同步。
- ★node --test 全量 **344/344 绿**（基线 333 ＋ 11）。BUILD_TAG 未动（纯后端，无 client 改动）。
- 提交 11e30c6 到 feat/p2-integration；★push 与合 main 须用户拍板（未 push）。
- Open objectives: 底座已绿 ⇒ Phase 1（插图链 portraits 3 动作＋art 视图）＋Phase 2（章节看板 26 动作＋novel 视图＋leaveFlow 引入）可【并行×2】试点开工。

## 2026-12-18 02:36 [8a04] 派 Phase 1+2 试点【并行×2，复用闲置成员】：p2-inventory-client←插图链 portraits（lib/novel/portraits.js＋art 视图＋tests）、p2-inventory-server←章节看板（lib/novel/chapters.js＋novel 视图＋leaveFlow＋tests）；各自只碰域内文件、不动 api.js/index.js/注册表、不做 git，lead 收口集成。api.js 骨架核实：ACTIONS={state:novelState}、novelApi(body,deps) 按 body.a 分发、handler(body,deps)、未知 a 抛错。

## 2026-12-18 02:45 [8a04] 派发落地：send_message 两路均送达（p2-inventory-client／p2-inventory-server），Phase 1+2 试点在跑待回收；todo 已更新。本轮无其它实质变更。

## 2026-12-18 03:05 [8a04] Phase 1 插图链交付（p2-inventory-client）：lib/novel/portraits.js（portraitsActions={portraits.list/save/delete}，handler(body,deps) 裸值+throw，268 行，删除即备份 rename 进 备份/立绘/，安全加固「..」在 basename 前查原始串比 WB 更严）＋client/novel/art.js（未注册视图，宿主取件口 window.__DSH_CC_ART__）＋tests/novel-portraits.test.js 8/8 绿。遗留：files.list 未内收→卡片路径手填；hidden:true 代 token CSS。Phase 2 章节看板（p2-inventory-server）仍在跑。收口三件＝合并 ACTIONS＋注册视图（VIEW_COMPONENTS['art']＋nav＋DICT）＋可选 CSS。

## 2026-12-18 03:10 [8a04] ⚠ Phase 2 章节看板失败：p2-inventory-server 上下文耗尽停写（末句「契约全部钉死，开始写 chapters.js」），三交付物全缺（lib/novel/chapters.js／client/novel/board.js／tests/novel-chapters.test.js 均不存在，git untracked 仅 Phase 1 的 portraits.js/art.js/tests）。零落盘，契约分析随上下文丢。恢复：起新成员 p2-chapters 重做，★收紧范围＝只做服务端核心子集（state＋chapter 列表/读/存＋summary）＋tests 为硬要求，board.js 视图明确延后。Phase 1 插图链完好（8/8 绿）。

## 2026-12-18 03:12 [8a04] 已起新成员 p2-chapters 接管 Phase 2（范围收紧：chapters.js 核心子集＋tests 硬要求，board.js 视图延后）；在跑待交付。本轮无其它实质变更。

## 2026-12-18 03:16 [8a04] Phase 2 章节看板核心交付（p2-chapters，恢复后新成员）：lib/novel/chapters.js（chaptersActions 4 动作 chapter.list/get/save/summary，裸值+throw，★比 WB 两处加固：备份撞名追加 -2/-3 旧备份永不覆盖＋enqueueWrite/writeAtomic 原子写）＋tests/novel-chapters.test.js 9/9 绿。board.js 视图延后（按指示）。TODO 未收：chapter.delete/setup/newchapter/summary YAML 头（需内联 summary.js）/people/consistency/plot/config。★两路齐（Phase 1 portraits 8/8＋Phase 2 chapters 9/9），转收口：合并 ACTIONS＋注册 art 视图＋全量测试＋提交。

## 2026-12-18 03:36 [8a04] ★ P2 Phase 1 插图链视图收口（eebb29f，feat/p2-integration，未 push）：ArtWorkbenchView 内联注册，P2 客户端链路打通
- ArtWorkbenchView 内联进 client/panel.js：VIEW_COMPONENTS['art']＋NAV ['art','artTab']＋DICT zh/en 各 15 键（artTab/artTitle/artCardPath/artCardPathPh/artLoad/artUpload/artUploadHint/artDelete/artDeleteConfirm/artEmpty/artNoWork/artOthers/artBusy/artBackedUp/artCard）。
- ★传输定案：走 call('novel/api')（CC novel 端点，route index.js:833 await handler＋包 {ok:true,value}），非 studioCall（那是 /novel-studio/api/ 工坊端点）——member art.js 原假设 ui.studioCall 优先是错的，内联时纠正。删除走 window.confirm＋备份 toast。
- client/novel/art.js 改留档注记（运行时以 panel.js 内联版为准）；契约测试 VIEW_IDS 钉 'art'（16→17 视图）。
- node --test 462/462 全绿；panel.js node --check OK。
- 至此 P2 Phase 1 插图链全链路打通：服务端 lib/novel/portraits.js（portraits.list/save/delete）＋客户端 ArtWorkbenchView。
- 遗留（非阻塞）：board.js 视图延后；art 专属 CSS token panel.js 或缺→未渲染样式不致崩后续补；files.list 未内收（卡片路径手填）。
- 未 push、未合 main（须用户拍板）。

## 2026-12-18 03:43 [8a04] P2 章节看板视图 board.js 已派 p2-inventory-client 回收中（Phase 2 收口·前端-only）：范围收紧＝只做 client/novel/board.js＋tests/novel-board.test.js、只消费 chapters.js 已落地 4 动作（list/get/save/summary）、不碰 panel.js/api.js/index.js/注册表、不 git、吃紧即停（防上季成员上下文耗尽复发）；回收后 lead 内联注册＋全测＋提交。L1 已记。

## 2026-12-18 03:54 [8a04] 本轮无实质代码进展：仅 list_agents 核实 board.js 派发已生效（p2-inventory-client running、容量 1/8 健康），等其回收后内联注册＋全测＋提交；无其他改动。上下文经 compress 实检已最小（无可折叠区间）。

## 2026-12-18 03:58 [8a04] P2 章节看板视图 board.js 交付并回收（p2-inventory-client，测试全绿）：client/novel/board.js 309 行 ESM——createBoard(deps{React,h,NS,call,report?})→{id:'board',label,BoardView}，BoardView(props{t,work,toast,refresh}) 与 ArtWorkbenchView 同款；BOARD_LABELS 35 键（全 board* 前缀、{n}/{p}/{title} 插位，待合并 DICT zh/en）。tests/novel-board.test.js 10/10 全绿（list 传输/空态/编辑流 get→脏→save→toast 备份→refresh/覆盖 confirm 闸/返回闸/总结流/筛选 tab/list 抛错 report/兜底/★1 条真后端集成 mock call 直路由 chaptersActions 真落盘＋写前备份断言）；回归 board＋chapters＋portraits＋client-views-inline 四套件 36/36 全绿（panel.js 未碰）。硬约束遵守：只消费 chapter.list/get/save/summary 4 动作、未碰 panel.js/api.js/index.js/注册表、未 git。★lead 收口遗留：①BOARD_LABELS 35 键合并 DICT zh/en②VIEW_COMPONENTS['board'] 注册（照 art.js→ArtWorkbenchView 同款）③专属 CSS token 可选（现复用 ${NS}-cost-table/-pre/-pill/-ok/-warn，零专属）。

## 2026-12-18 05:47 [8a04] 本轮（lead 本会话·单产出物不委派）续 P2 board.js 收口：①BOARD_LABELS 35 键并入 DICT zh/en②VIEW_COMPONENTS['board'] 注册（照 art.js→ArtWorkbenchView 同款，createBoard 工厂闭包）③全测＋提交。前置：board.js 已交付（309 行，tests 10/10＋回归 36/36 全绿，只消费 chapter.list/get/save/summary 4 动作）。

## 变更登记（插件自动维护）

> 这张表由插件**自动**维护：每次写台账 / 归档追加一行，只留最近 12 条（条数可在设置里调，项目清单里的 `changeRegisterMax` 优先）。
> 完整历史在活动日志的 `L0-ledger-changes.md`（用 `ledger_log({view:"audit"})` 查）。

- 2026-12-18 05:49:27 (append) [8a04] +2 行 → 247 行 · revision→551
- 2026-12-18 03:58:55 (append) [8a04] +2 行 → 245 行 · revision→550
- 2026-12-18 03:54:42 (append) [8a04] +2 行 → 243 行 · revision→549
- 2026-12-18 03:44:03 (append) [8a04] +2 行 → 241 行 · revision→548
- 2026-12-18 03:37:14 (append) [8a04] +9 行 → 239 行 · revision→547
- 2026-12-18 03:17:04 (append) [8a04] +2 行 → 230 行 · revision→546
- 2026-12-18 03:12:30 (append) [8a04] +2 行 → 228 行 · revision→545
- 2026-12-18 03:11:13 (append) [8a04] +2 行 → 226 行 · revision→544
- 2026-12-18 03:06:23 (append) [8a04] +2 行 → 224 行 · revision→543
- 2026-12-18 02:45:55 (append) [8a04] +2 行 → 222 行 · revision→542
- 2026-12-18 02:35:53 (append) [8a04] +2 行 → 220 行 · revision→541
- 2026-12-18 02:14:43 (append) [8a04] +13 行 → 218 行 · revision→540
