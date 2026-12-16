# 项目台账 · 当前状态

> 结构：项目目标 → 当前状态 → 进行中 → 下一步 → 关键锚点。条目行首 `[ccN]` = 会话编号。
> ★ 2026-12-15 16:10 深清理：12-15 05:17～10:01 已完结史实逐字移进 `_ledger-archive/2026-12/week3/`；12-13～12-14 的 M1 收口／D18–D20 裁定／M3 落地／激活修复史实压缩为下方指针段。
> ★ 2026-12-15 23:00 深清理②：12-15 13:31～13:38 图片上传模态修复（halogen 补 input 模态、探针验证生效）已完结，逐字移进 `_ledger-archive/2026-12/week3/`。
> ★ 2026-12-15 23:33 深清理③：16:46～16:57 压缩 bookkeeping 段（6 条）逐字归档；散落的「收尾增量/无实质更新」标记（rev354–402）合并为一条，实质条目全保留。
> ★ 2026-12-16 08:43 深清理④：holding-pattern 收尾标记簇（23:36–23:43，rev404–407）逐字归档；台账 299→275 行。

## 项目目标

content-company：把「网文线 + 视频线」已有插件能力编排成一条可追溯的流水线（岗位排班表，不是抢单公司）。
模型 `Work ── Stage ── Seat ── Handoff`；MVP = 骨架 + 网文线只读贯通，全程零生成调用。

## 12-13～12-14 史实指针（已压缩，明细可回读）

- M1 三件套（① 身份 CRUD／② 面板两列只读／③ `stage_log` 署名双键 12/12）全部落盘；裁定 D18（面板只读查询台）／D19（保持两包、路由各挂各的）／D20（与 teamflow 并存、各管各的域）／D22（撞车去重＋单一写者纪律）。
- M2（角色/持有/SOA/违规行/7 工具 + `docs/ACCEPT-M2.md`）＋ M3（岗位层 Position/PositionFill + 任务状态机 + 两段式 roleflow_commit，`roleflow/lib/host.mjs`，16 工具，决策卡 D25/D26）落盘。
- roleflow 包激活修复：`package.json` dsh.bundle 撞名／`index.js` 补 inject／`descriptors.mjs:287` type 数组 → 单值；`set_bundle` toggle 热重载。
- 测试基线（12-14 晚）：`node --test tests/` 278/278；`roleflow-identity/tests/` 15/15；教训 L7/L8/L9（成员自报不当盘上事实／单产出物不派工／不按旧快照干活）。

## 2026-12-15 13:44 [6fbb] A3 面板目视确认通过；发现「今日焦点」视图缺失
- 用户 3 张截图（m01496/m01498/m01500）核完，面板渲染正常。身份与角色：4 人已登记（小陈/小林/小周/wingzb），全部「无会话绑定(IM 桥未接,见 D15)」「待 M4(见 §9)」。
- 角色与权限：待批 0；5 角色(accept/dev/qa-gate/qa/review)已定义，但「还没有角色授权」、当前持有全「—」、无 SOA 被拒。
- 公司：1作品/36席位/2派单/0方法论/1人工闸待办；worksRoot=/Users/wingzb/deepseek-harness/works；⚠️「今日焦点」报「该视图不可用: missing-view:focus」（疑似 bug）。
- 遗留：focus 视图待修、角色授权空、IM 桥未接、M4 未建；下一步等用户定方向。

## 2026-12-15 14:10 [6fbb] 用户选定方向 B：角色授权 → 接 IM 桥 → 建 M4
- User said (m01517):「先做角色授权 / 接 IM 桥 / 建 M4」——按此顺序做角色授权（roleflow_role_grant）、接 IM 桥（decisions/D15.md）、建 M4 决策队列（§9）；missing-view:focus bug 暂缓。
- 现状：角色授权为空（5 角色 accept/dev/qa/review/qa-gate 已定义、0 持有）；4 人已登记（小陈 p-mxktdndo/小林 p-mxkdnee/小周 p-mxktdnfb/wingzb）但无会话绑定；IM 桥未接（D15）；M4 未建（§9）。
- 下一步：读 roleflow 现状（role_list/position_list/role_holds）+ D15 + §9，搞清授权对象与角色映射，先执行角色授权。

## 2026-12-15 14:23 [6fbb] 角色授权开工：现状核实 + 授权方案
- 现状（roleflow_role_list/position_list/role_holds 实测）：5 角色已定义但 **activeHolds=0、positions=[]、fills=[]** ⇒ 岗位层也空。
- ★ 授权对象裁定：只有 wingzb 是真实会话用户（有 web:wingzb 绑定）；小陈/小林/小周是样例数据（qq:10001-10004，无会话绑定）。故先给 wingzb 授权。
- ★ SOA 冲突处理：wingzb 身份登记五角色（dev/qa/review/accept/qa-gate），但 role_list 实得 accept 与 dev **互斥**（mutuallyExclusiveWith + soa 对）⇒ 不能同时授。方案：授 wingzb 四条不冲突的（dev/qa/review/qa-gate），**accept 暂扣**（留给人工/用户裁，或待同人自批夹具需求明确后再说）。
- 下一步：roleflow_role_grant 授 wingzb 四条 → roleflow_role_holds 验证 → 报用户。

## 2026-12-15 14:26 [6fbb] 角色授权被存储键校验拦下（真宿主 bug，测试全绿也测不到）
- 4 次 `roleflow_role_grant`（wingzb × dev/qa/review/qa-gate，scope=global）全部失败：`Error: unit 'roleflow_role': per-record key 'wingzb.dev.*' is not path-safe (must match /^[a-zA-Z0-9_-]+$/)` —— 真 JSON 存储后端拒绝含 `.`/`*` 的键。
- ★ 根因推断：真宿主键构造（约 `store.mjs:170 grantRole`）产出 `human.role.scopeTag` 形态（global→`*`）；54/54 测试绿因测试走内存 store，无此键校验 ⇒ **角色授权路径从未在真宿主上跑通过**。
- 修复方向：键改 path-safe（`[a-zA-Z0-9_-]`），并排查同族写入点（revoke/delegate/task/position/decision）是否同病；改完跑 `node --test roleflow/tests/` + 重试授权。

## 2026-12-15 14:51 [6fbb] safeKey 修复落盘：store.mjs 全部 putRecord 键 base64url 化 + 3 测试夹具加真宿主键校验
- `roleflow/lib/store.mjs`：新增 `safeKey(id)`＝base64url（字母表恰 [A-Za-z0-9_-]、单射、确定性）；10 处 putRecord 全包裹（:97 种子/:232 grant/:252+:263 revoke 含级联/:327 delegate/:400 violation/:478 position/:497 fill/:514 task/:532 decision）。
- 读路径全部 rowsOf 全表扫描按行内 `id` 匹配、从不按存储键反查 ⇒ 换键法零影响 get/list/去重；row.id 保持人读（`wingzb.dev.*` 形态不变，API/面板不受扰）。
- 3 个测试夹具（roleflow.test.mjs / host.test.mjs / tools-surface.test.mjs）putRecord 各加 `/^[A-Za-z0-9_-]+$/` 校验——现有 54 例全部变成回归网，漏包 safeKey 当场红。
- 下一步：`node --test roleflow/tests/` 验证 → `set_bundle` toggle 热重载 → 重试 wingzb 四条授权（dev/qa/review/qa-gate，scope=global）→ role_holds 验证。

## 2026-12-15 15:02 [6fbb] 热重载遇阻：set_bundle toggle 回 restart-required（与 05:17 那次不同）
- 54/54 测试绿后，`plugin_manager set_bundle target=roleflow enabled=false` 回 `changed:true` 但 `application:"restart-required"` / `restartReason:"unmanaged-plugin"` ⇒ 05:17 那次 toggle 即热重载生效的经验可能已失效（期间 DSH 多次重启，GUI 端口 52286→57022→57257）。
- 已回 enabled=true 恢复盘上状态。下一步：重试 roleflow_role_grant 探针——若仍报 path-safe ⇒ 运行中进程仍是旧代码，需用户重启 DSH 才能加载 safeKey 修复；若成功 ⇒ 直接授完四条并 role_holds 验证。

## 2026-12-15 15:10 [6fbb] ★ 角色授权完成：wingzb 持 dev/qa/review/qa-gate 四角色（global）——方向 B 第 1 步落地
- safeKey 修复实际已生效：set_bundle toggle 虽回 `restart-required/unmanaged-plugin`，但 grant 探针直接成功（运行中进程已载新代码，可能工具调用时重导入）——**无需重启 DSH**，15:02 条的担忧撤销。
- 四条授权全部 ok:true：`wingzb.dev.*` / `wingzb.qa.*` / `wingzb.review.*` / `wingzb.qa-gate.*`（scope=global、无到期、grantedBy 空=自授）。
- accept 暂扣：与 dev 互斥（SOA）。若用户要 accept，须先 role_revoke dev 或换人持有。
- 配额按角色独立计：dev/qa/review max=3 held=1；qa-gate max=1 held=1。
- 方向 B 进度：①角色授权 ✅ → ②接 IM 桥（decisions/D15）⏭ 下一步 → ③建 M4 决策队列（§9）。

## 2026-12-15 15:21 [6fbb] 方向 B 第 3 步开工：接 IM 桥（用户「继续」m01705）
- 第 1 步角色授权已结案（wingzb 持 dev/qa/review/qa-gate，台账 15:10 条）；教训卡 L12 落盘（lessons/L12.md，rev 342）。
- 本步：读 decisions/D15.md 搞清 IM 桥接线方式与验收判据；随后第 4 步建 M4 决策队列（§9）。

## 2026-12-15 15:28 [6fbb] ★ 接 IM 桥（方向 B ②）完成：wingzb 绑真实微信身份＋whoami 真渠道回测过
- 本机 IM 底座查实（比 D15 当时记的多）：dsh-weixin 微信 bot（ownerUserId o9cq80-P2py2KHiOr-3NcaCJ0lVA@im.wechat、2026-11-29 接通、p2p 会话 session-07d5e8db 已归档）＋ dsh-im sqlite（三表全空）＋ dingtalk-stream（仅 SDK 无配置）。
- roleflow_person_bind：wingzb ← wechat:o9cq80-…（created:true；sessionKey 留空待真实消息流回填）。wingzb 现两渠道：web:wingzb ＋ wechat:o9cq80-…。
- D15 判据②回测过：roleflow_whoami({type:wechat, externalId:o9cq80-…}) → matched:true 命中 wingzb。
- M0 样本（小陈/小林/小周）保留作回归样本（archive 裁定：真实 Person 另建、不删样本）。

## 2026-12-15 16:05 [6fbb] M4 开工：范围已核清（PLAN:286 ＋ §10-1:295 ＋ §11:315）
- M4＝决策队列＋按人通知：Decision＋三级投递（会话→IM→收件箱）＋两段式 roleflow_commit；验收＝打回带反馈续问同一子代理（subagent_ref）＋批准只在被要求人的会话里可提交。
- §10-1 裁定：M4 先做会话内＋收件箱（IM 级等桥接通——桥现已接通，但非 M4 前提）；§10-2：不 patch core、走两段式（D16）。
- 已有底座（M3/D26）：Decision(pending)＋roleflow_commit 两段式（stale_proposal 校验）＋待批队列 UI（roleflow/client.js）＋task_board 返 pending ⇒ M4 增量＝三级投递机制＋subagent_ref 打回续问＋批准限被问人会话。
- §11 风险线：通知不串人——三级投递按 notify.order；决策 quorum 记 requiredRespondents，非名单内回答只记不生效。

## 2026-12-15 16:34 [6fbb] 台账深清理落盘（归档重试成功）
- 首次归档（16:10）未生效（工具回执被弃、台账仍 295 行）；本次重试成功：12-15 05:17～10:01 的 89 行完结史实逐字进 `_ledger-archive/2026-12/week3/LEDGER-archive.md`（archivedSegment L119-207），活跃台账 295→103 行（rev 344），12-13～12-14 史实压缩为指针段。

## 2026-12-15 16:40 [6fbb] M4 摸底：decision 代码地图已摸清（grep 实测）＋语义增量定位
- store.mjs：TABLE_DECISIONS :29、putDecision :545（safeKey 已包）。
- host.mjs：claim/advance 第一段 :165/:200（回 pending decisionId）；ask :216-217（putDecision question、decidedBy:null）；acceptTransfer :221-239（仅 toFill 认/stale_transfer/applied）；commitDecision :250-307（decision_not_pending :253、transfer→use_accept_transfer :254、★not_proposer :261 actor.fill.id!==decision.byFill、stale_proposal :270-272、authorize :279、soaGate :282-290、applied :305）。
- taskflow.mjs：commitAdvance :178、decision 产出 :250（kind:'decision'）、applyTransfer :267（only_target_accepts :270）。descriptors.mjs：claim :354（第一段只写 pending）、commit :433（只有被要求 fill 能认＋stale_proposal）。
- ★ M4 语义增量（关键）：现有 not_proposer＝「**提出者本人**确认自己的两段式提案」；M4「批准只在**被要求人**的会话里可提交」是另一套语义 ⇒ decision 需新增 askedFill/被问人字段＋会话绑定（whoami/person_bind）核验，不是复用 not_proposer 就完事。
- M4 四件：①按人决策队列（谁该动作）②三级投递 会话→IM→收件箱（§10-1 裁＝先会话内＋收件箱；IM 级桥已通）③subagent_ref 打回带反馈续问同一子代理 ④批准限被问人会话。
- 下一步：读 host.mjs :200-250 ask 全段＋descriptors 工具清单＋会话绑定链（whoami/person_bind 落点）→ 设计 decision 队列 schema＋三级投递钩子 → 实现。

## 2026-12-15 16:44 [6fbb] 交接单落盘，用户切新会话续做 M4
- ledger_handoff → `_handoff/2026-12-15-1644-roleflow-M4-决策队列开工.md`（did/state/next/files/blocked 五段）；新会话开在本项目时插件会自动提示先读这份。
- 用户要「写一段话，贴进新会话就会继续工作」（m01823），已给出可贴段落（m01835）。
- Open objective：建 M4 决策队列（方向 B ③），下一步与代码地图见交接单 next 段＋台账 16:40 条。

## 2026-12-15 17:01 [72a9] M4 移交 teamflow 流水线（方向 B ③ 开工）
- 新会话按交接单接手；判定为开发需求 ⇒ 按 TeamFlow 最高优先级规则调 teamflow_start，本会话不自行实现。
- 首次调用回 needs-decision（main 分支 13 处未提交改动，含 safeKey 修复）；用户拍板「提交改动后新建分支开发」⇒ branchPolicy=new ＋ preAction=commit。
- 流水线已启动：runId=tf-mxoh1fv0-bb64hw（running）；requirement 忠实转写 M4 四件范围＋关键语义增量（askedFill＋会话绑定核验）＋代码地图＋测试基线。
- 下一步：等流水线完成汇报后转述用户；若流水线回 needs-clarification / PRD 确认单，再问用户。

## 2026-12-15 17:06 [72a9] M4 流水线查岗：PRD 阶段运行中；分支实况＝已提交进 main（fd4e6f5）但未建新分支
- 用户问「开始 m4」；teamflow_status 核查：runId=tf-mxoh1fv0-bb64hw running，阶段 1/5 PRD（产品经理·梳理 PRD）进行中，自动分诊 feature→medium（prd→tech→dev→qa→acceptance），引擎 halogen。
- ★ 分支实况与用户选项有偏差：引擎日志「工作区仍有未提交改动（13 处），跳过建分支，沿用 main」；随后 preAction=commit 已把 13 处改动提交为 fd4e6f5、工作区干净——「提交」达成，「新建分支」未发生（开发在 main 上进行）。已向用户点明。
- 任务夹：docs/teamflow/20261215-r1-m4-decision-queue/（本需求全部产物收口于此）。

## 2026-12-15 17:32 [72a9] M4 PRD 批准：用户拍板「全部按缺省直接开工」⇒ 流水线从断点续跑
- teamflow_resume(tf-mxoh1fv0-bb64hw) 已从断点「tech」续跑（不带 supplement＝缺省固化：Person 级批准粒度 / 独立收件箱记录 / 打回双出口（续问＋关闭）/ 记忆目录按 12-13 批准恢复入库＋.memsearch 保留 tracked）。
- PRD 全文：docs/teamflow/20261215-r1-m4-decision-queue/PRD.md（13 条验收 AC-1~12＋修正项；askedFill 字段＋whoami 会话绑定核验＋not_asked 可区分 not_proposer）。
- PRD 期间事实修正两处：safeKey 已随 fd4e6f5 入库；交接单实际在 content-company-ledger-memory/_handoff/（PRD 误查根目录 _handoff/ 未见，不影响 PRD 内容）。
- 下一步：等 tech→dev→qa→acceptance 各阶段完成汇报；汇报到达转述用户；若再出确认单再问。

## 2026-12-15 18:10 [72a9] teamflow dev 阶段崩溃已修复，流水线续跑
- **症状**：run tf-mxoh1fv0-bb64hw 在 tech→dev 交接处连续两次崩「m.api.join is not a function」（确定性，非偶发）。
- **根因**（实锤）：tech 阶段写出的 logs/teamflow/tf-mxoh1fv0-bb64hw/blueprint.json 里 `modules` 是**数组**且每项 `api` 是**字符串**；引擎 toBlueprint（host.mjs:2940）按「对象映射 + api 字符串数组」设计，守卫 `m.api && m.api.length` 对非空字符串放行 → `.join()` 崩。崩在 unlinkSync 之前 ⇒ 坏文件留在盘上 ⇒ resume 再读再崩。
- **修复①（数据，解本次）**：blueprint.json 原地修复——modules 数组→以 file 为键的对象映射；api 字符串按 `;` 切成数组（「—」→空数组）。渲染模拟通过（3221 字符，12 模块，12 任务标题齐）。state.json 确认无蓝图缓存，dev 续跑会重读该文件。
- **修复②（源码，防复发）**：node_modules/dsh-plugin-teamflow/lib/host.mjs 两处 `m.api && m.api.length` → `Array.isArray(m.api) && m.api.length`（备份 host.mjs.bak-20261215；node --check 通过）。⚠️ 当前进程已加载旧模块，补丁要 DSH 重启才生效；插件升级会覆盖 node_modules 改动——上游 bug 值得反馈。
- **状态**：18:10 teamflow_resume「从断点 dev 续跑」成功发出；dev 阶段（T1–T12，三套 node --test 基线 54+15+278）进行中，等完成汇报转述用户。

## 2026-12-15 19:14 [72a9] 用户问「卡了吗」——核查：流水线正常跑
- teamflow_status：status=running、agentsStarted=13、humanIntervention=false；dev 任务已见 done（dt-6 descriptors、dt-11 .gitignore）。
- 工作区实证 M4 产物在落地：roleflow/{index.js,lib/host.mjs,lib/store.mjs,lib/taskflow.mjs,lib/descriptors.mjs} + roleflow-identity/client.js 已改；新文件 lib/identity.mjs、lib/notify.mjs、tests/decision-queue.test.mjs 已建（对应蓝图 T1–T9）。
- git 最新提交仍是 fd4e6f5（启动前收编），dev 改动在工作区未提交——属正常，QA/验收后才收口。
- 结论：18:10 续跑后约 1 小时，dev 并行波推进中，无需干预。

## 2026-12-15 19:36 [72a9] ★ M4 决策队列完工（流水线 17/17 阶段通过）
- run tf-mxoh1fv0-bb64hw ✅ 完成：PRD→技术方案→dev（T1–T12）→QA→验收全过；17 子代理、340 次调用、缓存命中 93%。
- 提交 1ab362e（main，16 文件 +2018/−59）：新增 roleflow/lib/identity.mjs(148行)、notify.mjs(177行)、tests/decision-queue.test.mjs(536行)；改 host.mjs(+251)、index.js(+158)、descriptors.mjs(+114，工具面 17→21)、roleflow-identity/client.js(+64 面板待答数)、store.mjs(+34 inbox 表)、taskflow.mjs(+14 askedOf)；夹具更新 host.test(+42)、tools-surface(+101)。
- 产物齐套：PRD.md / TECHNICAL.md / QA-REPORT.md / ACCEPTANCE.md（docs/teamflow/20261215-r1-m4-decision-queue/）。工作区干净；main 领先 origin 13 提交未推送。
- 4 缺省假设按批准生效：Person 级批准粒度 / 独立收件箱记录 / 打回双出口（续问＋关闭）/ 记忆目录恢复入库。用户如要改口径可从 PRD 重跑。
- teamflow_merge 不适用（全程在 main，无 feature branch）。方向 B 第三步＝收官，M4 四件（按人队列/两级投递/打回续问/被问人批准）落地。

## 2026-12-15 19:58 [72a9] 推送完成
- 用户指示「推送」：git push origin main 成功，de1cf34..1ab362e（含 fd4e6f5 启动收编＋1ab362e M4 完工等 13 提交）已上 github.com/matrixzb/content-company。
- main 与 origin/main 齐平，无待推提交。方向 B/M4 全线收官（代码＋文档＋远端）。

## 2026-12-15 20:04 [72a9] 全量成果推送完成（df32153）
- 用户指示「整个目前成果推到 github 仓库」：按已批缺省④执行——.gitignore 删除 dsh-ledger-memory 追加的覆盖行（原 51 行），恢复 2026-12-13 批准：content-company-ledger-memory/ 纳入版本控制。
- 提交 df32153（316 文件 +9208/−3）：记忆全目录（LEDGER/DECISIONS 26 卡/LESSONS 15 卡/GOALS/JOURNAL/SECURITY/_handoff 6 单/_ledger-archive/_ledger-log/_stash 233/_backup）＋ .gitignore ＋ .memsearch 当日记忆；已核无凭据文件（*.pem/*.key/secrets/.env 仍被拦）。
- 推送成功 1ab362e..df32153 → github.com/matrixzb/content-company，main 与 origin 齐平，工作区干净。
- ★ 新事实：记忆目录已被 git 跟踪——今后每轮 ledger_write 都会弄脏工作区，需随轮提交或定期收编（避免堆积）。
- ⚠️ 遗留提醒：若跑 ledger_conform/ledger_migrate 带 apply，插件 v3 合规判据会把忽略规则加回来（.gitignore 43-45 行注释已注明），届时需重新放开。

## 2026-12-15 17:02–23:31 [72a9] 例行收尾标记（合并，明细在 git log）
- 其间多条「本轮无实质更新/收尾增量」标记（rev354–402：17:02/17:33/20:05/20:10/20:11/20:34/21:04/22:28/22:46/22:47/22:51/22:57/23:11/23:13/23:15/23:17/23:18/23:31），各随提交入库推送（1883819/19b80a8/8b9772a/b264573/f5265ed/018a9f2/ea2a89f/f240fda/29e85a0/b6e4047/2fded6e/041f2c6/9eadaae/2fe960d/64d644f/2ef9d20/ec9949e 等），均为例行收尾、无实质项目进展；期间持「等用户定方向」状态，直至 23:27 用户问小说线状态。

## 2026-12-15 20:33 [72a9] 两线进度盘点（用户问「网文线＋视频线整体进度和未完成任务」）
- 实测 company_status＋works 落盘＋handoffs/stage_log 后汇报：底座（M1–M4＋P1 T1–T8）全部建成入远端；网文线 probe-sop-20261208 卡 brief 闸（editor-in-chief interrupted，2 个 open handoff 无 assignee，draft 缺 script.md，4 人工闸待过）；视频线 publisher-tool 卡 G7-publish-confirm（smoke-t7-20261210）；数据分析线暂停中。
- 结论：未完成任务全是人工闸待办与暂停/暂缓项，无卡死技术债。等用户定：继续推进探针作品／清理／恢复数据线。

## 2026-12-15 21:03 [72a9] 答用户「p0 p1全部做完了吗」——两口径盘点
- M4 需求口径：P0（AC-1~12）✅ 全完成验收过；P1（AC-13 面板计数转正）✅ 代码层达成，余 2 项人工补测（面板浏览器实渲染、会话推送真实投递——ACCEPTANCE.md 记「环境限制，非缺陷」）。
- 路线图口径（PLAN-ONE-PLUGIN §十一）：P0 大部分完成——36 岗✅／认单制✅／G-script 剧本闸✅（lib/tools.js:617）／写权边界两件套✅（RESERVED_WORK_NAMES lib/tools.js:599、resolveWorkDir 拒绝 :854）／/costs✅；例外＝工作台 A「今日焦点」视图缺失（missing-view:focus bug，用户 14:10 裁定暂缓）⇒ P0 非 100%。P1：影像线最小治理闭环 T1–T8 ✅（g1 done）；数据跟踪回流暂停（三路由代码就绪 de1cf34，用户 m00211 暂停数据线）；共用层岗会话化无单独验收记录（席位在位 onDemand）。P1.5 漫画线／P2 合体未开工。
- 结论：不能说全部做完——M4 口径 P1 余人工补测；路线图口径 P0 余 focus 视图 bug（暂缓）、P1 回流被暂停。

## 2026-12-15 22:27 [72a9] 路线图总分期答复
- 用户问「路线图总分期」：据 docs/PLAN-ONE-PLUGIN.md §十一（v1 修订版，取代 §六 v0 壳层分期）给出四期全景＋现状：P0 看得见＋岗位补齐（余 focus 视图 bug 暂缓）／P1 影像线 T1-T8 完成＋数据回流暂停＋共用层岗会话化无验收记录／P1.5 漫画线未开工（先决＝T2 数据回流）／P2 合体未开工。

## 2026-12-15 22:36 [72a9] focus 视图补全·根因已定位（开工中）
- 用户指令「工作台 A『今日焦点』视图补全」⇒ 开工修 missing-view:focus（此前 14:10 暂缓项）。
- **根因（实查宿主 asar 模块系统文档）**：宿主 `__ModuleLoader__` 的 factory `require` 只认「注册模块 id／graph 行／本包已注册 chunk（`client.<name>.js`）」，其它 specifier 一律 throw；`panel.js:241` 的动态 `require(\`./views/${name}.js\`)` 必然 throw → 被 catch 吞掉 → `__DSH_CC_VIEWS__` 永远空 → loadView 返回 null → **五个视图（focus/tree/gates/costs）全部 missing-view**（seats 有 SeatsTable 兜底所以看着正常）。views/*.js 从未被任何机制装载。
- **修法**：把五个视图工厂内联进 client/panel.js（宿主单产物约束，装饰模板同款形态），loadView 顺序＝全局注册表→内联表→require→null；views/*.js 留档加「已内联」注记。

## 2026-12-15 22:45 [72a9] ★ focus 视图补全完成：五页签 missing-view 根因修复（全测试绿，已推送 fd29406）
- **修复落盘（7 文件）**：`client/panel.js` 内联五视图工厂 createFocusView/createTreeView/createGatesView/createSeatsView/createCostsView（逐字转写自 views/*.js），factory 求值时自注册 `window.__DSH_CC_VIEWS__`（只补空缺，宿主注入版优先）；新 loadView＝全局注册表→内联表→null，**移除必 throw 的相对 require 分支**；DICT zh/en 各补 noOutputs 键（tree.js 引用）。`client/views/*.js` 五文件加「已内联」注记留档（panel-payload-contract P4/P5 仍读它们，契约不破）。
- **新增回归**：`tests/client-views-inline.test.js` V1-V4（new Function 模拟浏览器跑 factory、require 只应答 react 其余按宿主语义 throw）——钉住注册完整性／{id,render} 调用约定／focus 空状态渲染（原故障现场）／旧装载分支移除。
- **验证**：npm run check ✅；`node --test` 新旧共 **10 pass / 0 fail**（V1-V4＋P1-P6）。
- 提交 fd29406 已推 origin/main（47614ff..fd29406，15 文件 +617/−17）。
- ★ apply_patch 教训（L13 已记）：hunk 上下文必须与文件逐行连续——首次被拒因跳过被删块与尾随上下文之间的空行；DICT 单行改键值必须写「-旧/+新」替换而非「上下文＋新增」（会重复键）。改前先 grep 核实锚点原文。
- 余：用户侧刷新面板目视确认五页签（环境限制，AC-13 同类人工补测）；确认后路线图 P0 例外项清零。

## 2026-12-15 22:50 [72a9] 答用户「五个页签在什么地方」
- 实查 client/panel.js：页签条渲染在面板顶部（NS-tabs，:902），TABS 数组 :856-858 共 6 签，顺序＝今日焦点(默认 tab='focus' :786)／作品(内建 :863)／席位／拆解树／人工闸(带待办数)／花费；focus/tree/gates/seats/costs 五签走 loadView 注册表（本次修复对象）。

## 2026-12-15 22:52 [72a9] 用户报 Web GUI「页面加载失败」——诊断：服务活着、会话失效（401）
- 实测 `curl http://127.0.0.1:52061/` → **HTTP 401 Unauthorized**（服务器在听、要认证，非端口挂掉）；`~/.dsh/logs` 无可用 token URL。
- 判读：DSH 重启后旧浏览器会话失效 ⇒ 内嵌浏览器报「页面加载失败」；用户需从应用入口重开 Web GUI（拿新 token）或重启 DSH。进入后面板顶部页签条即五视图。

## 2026-12-15 22:56 [72a9] 用户已到 Web GUI 登录页（「连接到此 Host」）；盘上无 token 可读
- 截图＝「输入登录令牌或链接／配对此设备」页。指引：在用户正用来对话的 DSH 桌面应用「设置 → 远程连接」复制连接链接（形如 http://127.0.0.1:52061/?token=…）粘进首栏→继续；或「申请配对」后在桌面应用批准。
- 实测 `~/Library/Application Support/DeepSeek Harness/` 仅 Computer Use 目录、无 token 文件 ⇒ 令牌不落盘，须由应用侧给出。

## 2026-12-15 22:58 [72a9] 答用户「content-company 面板是指内容创作公司吗」
- 是：content-company＝内容生产流水线编排项目（模型 Work──Stage──Seat──Handoff，岗位排班表，不是抢单公司/真实公司）；面板＝它的工作台控制台，六页签（今日焦点/作品/席位/拆解树/人工闸/花费）看流水线现状：哪部作品、哪个阶段、哪个岗位、哪道人工闸待过、花了多少。

## 2026-12-15 22:59–23:08 [72a9] 收尾增量（合并为一条）
- 其间多条「无实质更新」标记（rev383/384/387/389/393/394，各随提交 29e85a0/b6e4047/2fded6e/041f2c6/9eadaae/2fe960d 推送，无实质进展）；探针复核：52061 根路径与 /api/content-company/views 仍 401（待用户从桌面应用取 token 登录）。
- 下一方向等用户定：继续推进探针作品 probe-sop-20261208（卡 brief 闸，人工闸 script/assets/post/publish 待过）／清理／恢复被暂停的数据线。

## 2026-12-15 23:02 [72a9] 台账深清理②＋修复归档时引入的乱码行
- 深清理②：12-15 13:31～13:38 图片上传模态修复已完结史实（halogen 补 input 模态、探针验证生效）逐字移进 `_ledger-archive/2026-12/week3/LEDGER-archive.md`；活跃台账 282→257 行（rev 386），上限 300，留 43 行余量。
- ★ 归档副作用：newActive 手抄时把「模型 `Work ── Stage ── Seat ── Handoff`」一行抄成乱码（Seat 后混入 U+FFFD）；已用 python 定向替换修回（LEDGER.md:10）。教训：archive 的 newActive 是逐字重抄，长文易引入字符损坏——改完应 grep 复核关键行。
- 章节编辑器对 section:2 替换两次回 409（疑乱码字节干扰 section 匹配），故走文件级 python 修复。

## 2026-12-15 23:03 [72a9] ★ 用户目视确认：五页签修复生效，focus 视图正常渲染——路线图 P0 例外项清零
- 用户截图（DSH 桌面应用侧栏「内容创作公司」面板）：六页签（今日焦点/作品/席位/拆解树/人工闸(1)/花费）全部渲染；**今日焦点视图不再报 missing-view:focus**，正常显示 probe-sop-20261208 流水线现状（当前阶段 brief、阶段链 brief→bible→script→draft→verify→qc→assets→post→publish、下一步 bible·可接席位 圣经管理员/提示词策展/资料研究员、缺失前置 draft→script.md、人工闸待办 script/assets/post/publish、数据源 POST /state+/next、worksRoot=/Users/wingzb/deepseek-harness/works）。
- ★ 结论：fd29406 的 missing-view:focus 根因修复经用户目视确认生效——Open objective「用户进入面板确认五页签」达成，路线图 P0 例外项清零（P0 至此全绿）。

## 2026-12-15 23:09 [72a9] 台账容量整理
- 合并多条重复「收尾增量」标记（rev383–394），台账释放约 15 行；此前容量预警随之解除。今后收尾义务用最小标记履行，不再逐提交记流水。

## 2026-12-15 23:27 [72a9] 用户问小说线状态——实查：probe-sop 是测试探针，无真实创作内容
- 用户连问「小说线人物全完成了吗」／「小说线任务全完成了吗」。
- **实查（company_status＋落盘）**：小说线唯一作品 probe-sop-20261208 是 **e2e 流水线测试探针**，非真实小说——brief.md 自述「e2e 手感实测占位，非创作内容」，bible.md（人物/设定所在）仅 20 字节占位，全部文件 19–518B 占位（draft/ch-1.md 19B、post/成片.mp4.placeholder）。
- **结论**：无真实人物、无真实剧情。已建成的是**流水线底座**（36 席位／9 阶段 brief→bible→script→draft→verify→qc→assets→post→publish／人工闸／M1–M4），但真实创作未开工。探针卡 brief、网文总编 interrupted、4 人工闸待办（script/assets/post/publish）均为测试残留。
- ★ 修正台账早期口径：「推进探针作品」≠ 产出真实小说——probe-sop 是探针，推进它只是继续测流水线；用户若要真实小说需另立新 work。

## 2026-12-15 23:50 [72a9] ★ 用户给出新方向：建「小说创作可视化工作台」（项目转向）
- 用户原话（m01260）：参照「软件开发工作台 专家库 AI 开发团队 · v0.1.0」，把小说创作事项全部收进一个可视化工作台——小说创作讨论、题材讨论确定、专家招募选取、流程设定、任务分工、各岗位各流程具体工作、创作团队内部讨论、拍板台、长篇记忆开关、故事总控开关等；以后所有小说创作都在这个工作台完成。
- 初判：后端多数已有——content-company 网文线 9 阶段流水线/36 席位、roleflow 岗位层＋M4 决策队列（拍板台后端）、novel-fade（长篇记忆开关）、cue（故事总控）；缺的是统一工作台前端＋各开关接线＋创作讨论/题材确定两流程。
- 下一步：摸底专家库契约＋面板架构 → 给用户分阶段范围提案 → 确认 → 开工（大需求，预计走 teamflow）。

【小说工作台·摸底完成（m01260 方向的底座盘点）】参照物已定位：**dev-workbench**（已装于「 Software Development Workspace」）＝基于 makooslee/dsh-company v0.7.0 克隆改造，核心＝专家库招募（dsh-expert-library 900 人）＋认单制派工（devbench_dispatch）＋并行执行＋团队时间线＋3D 办公室＋工作流编排，面板 9 页签（办公室/量化/名册/专家库/群组/架构/工作流/任务）。**dsh-novel-workbench v3.4.2** 也已装，但它是「写作力学」工作台（写作包/章节看板/候选稿抽卡/成品书库/情节体检），**不是团队编排**——与用户要的不是一回事，可作下游衔接。八席网文专家（总编/主笔/设定圣经/运营/读者模拟/连续性校对/审稿人/去味改写）已在专家库 custom-experts。novel-fade＝长篇记忆开关、cue/conductor＝故事总控，均可接线。方案方向：克隆 dev-workbench 造「小说创作工作台」，分阶段（MVP＝专家招募＋认单派工＋时间线；P2＝工作流/拍板台/双开关；P3＝创作讨论/题材确定/与 novel-workbench 衔接）。待用户确认范围后开工。

【小说工作台·开工（teamflow 已启动）】用户拍板：不另起炉灶，**升级 content-company 成小说创作总工作台**——吸收①创作讨论②题材确定③专家招募④流程设定⑤任务分工⑥各岗位工作⑦团队内部讨论⑧拍板台⑨长篇记忆开关⑩故事总控开关＋小说工坊写作力学＋roleflow 身份/角色/权限，借鉴 dev-workbench 专家库招募与认单派工；工作流做成小说编写流水线（题材→大纲→章节→修订→发布）。分支决策：先提交台账（commit 5b5dca4）再建特性分支。**teamflow 已启动 runId=tf-mxowad5u-df6jsf**（needDesign=true，branchPolicy=new），后台跑 PRD→设计→技术→开发→QA→验收。本会话按流水线规矩**停手不自行实现**，等官方完成汇报，用 teamflow_status 查进度。

【小说工作台·PRD 完成待批】teamflow runId=tf-mxowad5u-df6jsf PRD 阶段完成（全文 docs/teamflow/20261216-r2-novel-writing-workbench/PRD.md），run 停在 PRD 之后等**用户**批准确认单：验收条件 12/23（AC-1 流水线总览/AC-2 题材确定/AC-4 专家招募/AC-5 流程设定/AC-6 认单派工/AC-7 岗位工作台/AC-9 拍板台/AC-12 写作力学整合＝P0，AC-3/8/10/11＝P1），待拍板 4 主观项（①写作力学整合 bridge vs 深度移植，缺省 bridge ②视觉风格 小说工坊质感 vs 公司看板，缺省小说工坊质感 ③挂载形态 侧栏+shell.overlay 浮层 vs tab 内嵌，缺省浮层 ④题材来源 手动+讨论两者都留，缺省两者都留），每条带推荐缺省。**批准＝立即开始写代码**（设计→技术→开发→QA→验收），不是继续讨论；此步只能由人决定，不可替用户批准。本会话已按转述规范（清单＋一张汇总选择卡）转述，等用户拍板后调 teamflow_resume。

【小说工作台·PRD 已批准开工】用户拍板(m01354)「全部按缺省开工」：批准 PRD 4 主观项（①写作力学整合＝bridge 起步 ②视觉＝小说工坊质感 ③挂载＝侧栏＋shell.overlay 浮层 ④题材来源＝手动＋讨论两者都留）＋3 事实假设（复用扩展既有 38 席位表／novel-workbench·conductor·fade 三独立插件保留并存／小说数据仍存 novel-workbench 作品目录，工作台只索引不复制存储）。已调 teamflow_resume(runId=tf-mxowad5u-df6jsf)，流水线从断点「design」续跑（设计→技术→开发→QA→验收，后台运行）。批准＝开始写代码，真实改动将落工作区。本会话等官方汇报、不自行实现；后续若有需拍板项或安装待办（profile 目录 pnpm add）再处理。

【小说工作台·转新会话交接】用户要求写一段可贴进新会话的交接话术以继续后续工作（本会话水位高，拟转新会话推进）。已提供。流水线状态不变：teamflow runId=tf-mxowad5u-df6jsf，PRD 已批准（全缺省），从「design」断点续跑后台中（设计→技术→开发→QA→验收）。新会话接手要点：teamflow_status 查进度／teamflow_resume 续跑／等官方汇报不自行实现不 busy-poll／处理拍板项与安装待办（/Users/wingzb/.dsh/profiles/desktop 执行 pnpm add＋重启宿主＋记回滚）／验收通过才合 main／动手前先读 content-company-ledger-memory/LEDGER.md。台账 rev417。

## 2026-12-16 00:57 [1216a] 新会话接手小说工作台流水线：核查正常——design ✅ / tech 🔄，无需续跑
- 上一会话（水位高）转新会话接手；本会话开局按交接指令查岗。
- teamflow_status(tf-mxowad5u-df6jsf) 实测：status=running、humanIntervention=false；阶段进度 PRD ✅ → design ✅（耗时约 7.4 分钟）→ tech 🔄（高级全栈工程师·技术方案，查岗时刚启动约 1.6 分钟）。分支 feat/novel-writing-workbench 已从 main 派生；任务夹 docs/teamflow/20261216-r2-novel-writing-workbench/。
- 结论：未中断 ⇒ 不调 teamflow_resume；按流水线规矩本会话停手——不自行实现、不 busy-poll，等官方完成汇报。
- 下一步：等 tech→dev→qa→acceptance 各阶段汇报到达后转述用户；中途有拍板项转述用户决定；有安装待办（/Users/wingzb/.dsh/profiles/desktop 执行 pnpm add＋重启宿主＋记回滚 pnpm remove）就处理；验收通过后才合 main。

## 2026-12-16 01:01 [11ab] 台账合规修复（用户选「只补缺的」）：.gitignore 追加记忆目录忽略行
- 用户回合末选择「修复台账（只补缺的）」⇒ ledger_conform(apply:true) 执行唯一 fixable 项：.gitignore 末尾追加 /content-company-ledger-memory/（覆盖 47-48 行 ! 反选）；其余合规项无需补（manifest 齐、无空目录）。
- ★ 与 12-13 批准缺省④「记忆目录纳入版本控制」相反——但已跟踪文件不受影响（check-ignore 实测 LEDGER.md 仍 not ignored、改动照常显 dirty）；仅今后新增未跟踪文件会被忽略。如需恢复纳管须删该行（43-45 行注释已预告此情形）。
- 流水线不受影响：tf-mxowad5u-df6jsf 仍 running（tech 阶段）。

【漫画线盘点·答用户】用户问(m01381)漫画线任务还剩哪些、可否并行。实查 docs/PLAN-ONE-PLUGIN.md §10.6＋§十一:370：P1.5 漫画线（工作台 C）**全部未开工**，4 任务——①代码层开第三条线：`LINES` 加 `'comic'`＋`LINE_STAGES.comic`（十段草案，含新段名 `lettering`）＋works 行 `line:"comic"`＋`docs/stage-map.md` 补对齐条目（硬前提 :338——公司侧现仅 novel 九段／video 画布十态两条序，复用 video 序判漫画会全线误报，必须新增第三条线）；②现有 11 席 `stages` 补 comic 段名（bible-keeper/illustrator/asset-librarian/art-director/screen-writer/generation-operator/reviewer/continuity-editor/cover-designer/post-editor/publisher-tool，复用为主不新建工具席，stage 须在 STAGES 并集内 lib/tools.js:42）；③新增 2 专家 `panel-artist` 分格师（C5 分格脚本，漫画线唯一不可替代岗——分格定阅读节奏，与 storyboard-artist 的 shots 数组语义不同）＋`letterer` 字形对白，建前按 §10.0-③ 声明写目录/工具/闸门三件套（§10.3 的 36 岗口径改 38）；④工作台 C 页面复用一页五区骨架。**先决**：T2 数据回流先落地——但回流三路由代码已就绪(de1cf34)而用户已暂停数据分析线(m00211)，开工前需确认「代码就绪」是否算数。**并行**：①是地基须最先做（定义 comic 线＋段枚举，②③④都引用它），①完成后②③④触及文件大体不相交（既有席位 JSON／新专家文件／前端）可并行；小说工作台流水线 tf-mxowad5u-df6jsf 在同仓 feat/novel-writing-workbench 分支运行中，漫画线另开分支需协调防冲突。

【漫画线·已答复，待用户拍板】漫画线（m01381）已答（任务清单见 rev420）。抛两个待拍板点等用户决定：①先决「T2 数据回流代码就绪(de1cf34)但数据线被暂停(m00211)」是否算满足开工条件、还是先恢复数据线 ②漫画线另开分支与小说流水线 feat/novel-writing-workbench 协调防冲突。等用户拍板是否开工漫画线。另压缩 m01337–m01384（PRD 批准＋交接话术＋漫画线段）为 b27/b28。

本轮无实质更新（漫画线已答、待用户拍板，状态见 rev421；无新增项目进展）。

【新问题·192.168.1.69 GPU 机】用户说(m01423)：漫画线要跑在 192.168.1.69 那台带 2080 显卡的机器上，问「我现在怎样让那台机器上的 DSH 接受后续的工作」。待查：①这条交代在记忆/项目记录里的上下文（当前上下文与已注入 openviking 记忆均未提 192.168.1.69，需搜记忆＋grep 项目核实）②DSH 的远程/多机接受工作能力（可能需 dsh-doc）。漫画线本身仍待拍板（rev421）。Open objectives: 回答 192.168.1.69 DSH 接受工作问题(m01423)。

【.69 查无记录＋A/B 两路已给，等用户拍板】用户问(m01423)怎样让 192.168.1.69（2080 显卡机）上的 DSH 接受后续工作。四处查证（OpenViking 全账号记忆／项目 grep／会话压缩历史／L4 归档用户原话）均无 .69 交代，唯一命中即该问本身——已如实告知。已给两路：**A** .69 装 DSH＋clone 仓库（台账随 git）＋配同一 OpenViking(.200:30000 共享记忆)＋读台账接续（代价：非实时协同）；**B**（推荐，合现有局域网模式）.69 跑 ComfyUI 等生成后端、本机画布插件经自定义供应商指 http://192.168.1.69:端口，编排留本机。另指出 P1.5 代码活不需 .69 可先开工。已抛两问待答：①.69 现状（装没装 DSH／何系统）②选 A 还是 B。漫画线仍待 rev421 两拍板。

【.69 定路 A】用户答复(m01469)：.69＝Ubuntu、已装 DSH 桌面版，选**路 A**（在 .69 上跑 DSH 直接干活）。路 A 三要件：①把 content-company 仓库弄到 .69（git clone，台账 LEDGER.md 随 git 走）②.69 的 DSH 配同一 OpenViking（.200:30000、用户 wingzb）→ 长期记忆中心化共享 ③.69 上打开项目开会话、读 LEDGER.md＋交接文档接续。**关键告诫：两台 DSH 非实时协同**——须串行交接（一台干完→commit/push→另一台 pull），别同时改台账（git 冲突）。.69 的 DSH 是全新大脑，靠台账＋记忆重建上下文，不继承本对话。漫画线仍待两拍板（T2 数据回流先决是否算满足／另开分支协调）。

【路 A 步骤已给＋查出先决阻塞】查仓库：origin=github.com/matrixzb/content-company.git，分支 feat/novel-writing-workbench，最新提交 5b5dca4（rev407-413）。★**阻塞**：工作区一大堆未提交——台账已 rev426、teamflow 工作台代码 lib/experts.js|pipeline.js|workbench.js、PRD docs/teamflow/… 全未提交；.69 现在 clone 会拿到旧快照。且这些代码是 teamflow 正在本机写（design/tech 进行中），现在提交＝半成品快照，撞漫画线「另开分支协调」问题。已给路 A 四步（先决 commit+push → .69 clone+checkout → .69 配 OpenViking .200:30000 共享记忆 → 开项目读台账）＋提交三选项（A 现在提交／B 等 teamflow 跑完／C 不急、本机主力 .69 备用、交接时再同步），**建议 C**。等用户定提交方式。

【.69 定 C·话题收尾】用户选 **C**（m01501）：不急同步，本机主力（teamflow 在跑）、.69 备用，等真要交接时再走 commit→push→pull。路 A 四步＋先决已记（rev427），.69 **暂无需任何动作**。下一笔悬着的是漫画线两拍板（①T2 数据回流先决是否算满足 ②另开分支与 feat/novel-writing-workbench 协调）。

【漫画线②用户选「分支协调」】用户(m01512)对漫画线问题②（要不要另开分支）答「分支协调」——理解为**倾向漫画线走独立分支**、与 teamflow 正在跑的 feat/novel-writing-workbench 隔开防冲突。待办：①具体切点（从 main 切／从 novel 分支切）与时机（现在并行／等 teamflow 跑完合并后再切）需给方案＋用户确认；②问题①「T2 数据回流先决是否算满足」用户**尚未回答**（开工先决）。正查分支结构出方案。漫画线仍不可开工，缺①答案＋②方案确认。

【漫画线②分支协调方案已给】查仓库：feat/novel-writing-workbench **领先 main 0 提交**，小说工作台代码（lib/experts.js|pipeline.js|workbench.js＋改动的 store.js|tools.js）**全未提交**。已给用户协调方案：分支名 `feat/comic-line` **从 main 切**；前提＝先提交小说线（否则两线共碰 store.js|tools.js 必冲突）；顺位配合用户「不急」选择＝答 T2→提交合并小说线→从 main 切 comic-line→开工；**分支现在不先建**。仍缺①「T2 数据回流先决算不算满足」。等用户答 T2 或对方案表态。

【收尾·无实质新增】分支协调方案已录 rev431；现等用户答①「T2 数据回流先决是否满足」——漫画线未开工、feat/comic-line 未建。台账近上限（293/300），下轮若再增须先归档最旧条目。

【小说工作台流水线完成·待合回】teamflow tf-mxowad5u-df6jsf 十阶段全完成、验收通过；feat/novel-writing-workbench 领先 main 1 提交（已存档可整体撤销）。假设（agent 替用户判断、可从 PRD 重跑）：Q1 扩展38席位／Q2 bridge 起步整合／Q3 三 novel 插件保留并存／Q4 数据留 novel-workbench／Q5 小说工坊质感／Q6 挂载形态。待办：①装插件进 profile（pnpm add，路径待查）②合回待用户（①host②command③keep）。Token：miss 3.32M/hit 66.56M/out 935k、479 调用、95% 缓存。

【小说工作台·已合回 main·待重启生效】用户选「你帮我合」→ main=1d48d60（Merge feat/novel-writing-workbench：aada828 工作台＋f10a877 台账），工作区干净。**安装实查**：content-company 早已 `link:` 挂进 profile desktop（node_modules 软链→开发目录），流水线说的 pnpm add **不必**——新代码已就位，只差**重启宿主**加载（重启会结束本会话，用户定时机）。**.gitignore 冲突**：aada828 让 ledger 插件把 /content-company-ledger-memory/ 重新写回忽略（第54行，与 df32153「记忆目录恢复入库·用户指示」冲突）；存量台账文件仍被追踪＋已提交（接续模型未坏），但该目录新文件（_stash 等）不再自动入库——修否待用户定。

【小说工作台·.gitignore 恢复入库（a5a88d5）＋台账深清理④（rev435）】① 用户拍板「修，恢复入库」→ 移除 ledger 插件写回 .gitignore 的 /content-company-ledger-memory/ 覆盖行（原54行），用户反选（47-48行 !）重新生效、记忆目录恢复可追踪；提交 a5a88d5（补录 _stash 12 份＋日志）。★隐患：跑 ledger_conform/migrate 带 apply 会把忽略再写回（.gitignore 43-45 行已预告），届时需永久解（改插件配置或私有仓备份）。★提交仅本机、push 由用户定（远端若公开、记忆含原话与本机路径）。② 深清理④：holding-pattern 收尾标记簇（23:36–23:43）逐字归档、299→276 行；修复归档 newActive 手抄时再次抄乱的「模型 Work→Stage→Seat→Handoff」项目目标行（python 定向替换、LEDGER.md:12）——与 12-15 23:02 同坑，archive 手抄须 grep 复核含制表符关键行。

【合并·收尾标记簇×4（记账／回合收尾／增量补记／回合末，rev437-438 时段）】该时段无实质进展；当时状态：小说工作台就绪待用户重启宿主、漫画线两待拍板仍悬。原文见 git 历史（2974c69 及之前）；按深清理惯例就地合并（未另归档，git 为全量底账）。

【答用户「小说工作台怎么开始小说创作」】据 PRD（docs/teamflow/20261216-r2-novel-writing-workbench/PRD.md）§5 交互流程＋§6 AC 给出九步创作流程：①开新书（工作台→作品列表；probe-sop-20261208 是测试探针非真实作品）②题材讨论确定（团队产≥3候选、用户拍板台定、写入作品设定，流水线自题材段启动、未定前后续段只读）③流程设定（五段流水线阶段＋人工闸、每作品一份持久化、驱动派工门禁）④专家招募（专家库→绑席位/岗位、认单制）⑤任务分工（发布→认单认领→台账、无人认领可按人指派）⑥章节写作环（写作包→候选稿抽卡→合稿→情节体检→章节看板落账，bridge 与 dsh-novel-workbench 作品目录互通）⑦团队讨论与拍板台（结构化讨论→决策/任务；拍板台批准/打回、打回带反馈续问原 subagent_ref 会话）⑧顶栏双开关（长篇记忆 novel-fade／故事总控 conductor）⑨发布段收口。前提已注明：工作台代码已合 main=1d48d60、验收过，但需**重启宿主**加载（已 link、pnpm add 不必）。

## 2026-12-16 10:02 [0d6c] 定时「每日简报」第二次触发（只读盘点）

- 过去 24h 实质变化（据 git log＋台账）：①方向 B 三步完成（角色授权含 safeKey 修复／IM 桥微信绑定回测／M4 决策队列 1ab362e）②两次推送（df32153 记忆目录恢复入库 316 文件）③五页签 missing-view 根因修复 fd29406＋用户目视确认（23:03，P0 全绿）④小说工作台转向→teamflow tf-mxowad5u-df6jsf 完工→合回 main 1d48d60（08:28）→.gitignore 冲突修复 a5a88d5。
- ★ 关键状态：main 领先 origin/main **8 提交未推送**（含工作台 feature aada828）；工作台代码已合 main＋验收过，**待用户重启宿主加载**；工作区脏文件均为主会话台账记账（随轮收编）。
- gh 已安装但**未登录** ⇒ PR/CI 检查跳过（昨日误记「未安装」，今日更正）。
- 待用户跟进：重启宿主、是否 push、漫画线两拍板（T2 先决／分支协调）。本条为简报会话经插件回执留痕，未改项目代码。

【小说工作台·修中文作品名建书 bug（safeKey）】用户开新书、中文标题「一帮现代人才的穿越修仙」点创建被拒：`works/create · unit 'content_company': per-record key '一帮现代人才的穿越修仙' is not path-safe (must match /^[a-zA-Z0-9_-]+$/)`（截图 m01741）。根因＝index.js:1467 `put(store, WORKS_TABLE, name, row)` 拿中文作品名当物理存储键、lib/store.js:108 `store.putRecord(table, id, payload)` 直通，真宿主 JSON 后端拒非 [A-Za-z0-9_-] 键——roleflow L12 同坑；测试全绿只因假 store 不校验键（routes-novel.test.js:97 即用中文「新书一部」）。修法镜像 roleflow safeKey：lib/store.js 新增 `safeKey(id)`＝已安全键原样放行（不动存量 ASCII 记录如 probe-sop-20261208 的键、免更新重哈希生重复行）、不安全者 base64url（单射无碰撞）；put/remove 存储键改 safeKey(id)、record.id 保留人可读逻辑名（读路径全表扫描按行内 id、从不按键反查⇒换键零影响）；tests/helpers/fake-ctx.js putRecord 加真宿主键校验＋改 `{...record}` 保留 record.id。验证 `node --test tests/` **319/319 全绿**。⚠ 修在宿主侧 lib/store.js、运行中进程是旧代码——需**重启宿主**加载；重启后中文标题建书应成功。

## 2026-12-16 11:34 [d9de] 新会话接手（交接自 session-72a960d8）：状态核实＋safeKey 修复已提交＋台账容量整理

- 核实：main 领先 origin/main 8 提交、落后 0；工作区脏＝safeKey 修复 2 文件＋台账记账；台账 rev443、297/300 行。本会话编号 [d9de]（session-d9deb71a）。
- 测试复核 `node --test tests/` **319/319 全绿**、diff 与台账描述一致 ⇒ safeKey 修复单独提交 **6831ec9**（lib/store.js safeKey＝安全键原样放行／不安全者 base64url＋tests/helpers/fake-ctx.js 键校验）；⚠ 修在宿主侧，与工作台代码同待**重启宿主**加载。台账记账随本条一并提交（提交后 main 领先 origin 10、未推送，push 由用户定）。
- 台账容量：就地合并／删除三处收尾标记（2×【本轮无实质更新】rev424/rev427 时段＋【记账／回合收尾／增量补记／回合末】×4 簇 rev437-438），297→287 行；原文全在 git 历史（2974c69 及之前），未另归档。
- 待用户：①重启宿主时机（工作台＋safeKey 修复均待加载）②是否 push ③漫画线①T2 数据回流先决是否算满足②feat/comic-line 从 main 切、提交后再建分支的方案确认。

【台账合规·用户裁定不执行 conform（回合末选择）】ledger_conform 干跑唯一可补项＝往 .gitignore 追加 /content-company-ledger-memory/ 忽略行（v3 判据「记忆绝不能被误提交」），与用户 12-13 df32153／12-16 a5a88d5「恢复入库」决定冲突；已抛卡片问用户，裁定**不执行、维持入库**。后果已知：已跟踪 341 文件不受影响，今后记忆目录**新**文件被 git 忽略、每轮记账提交需 git add -f 兜底；conform 将持续报此项不合规＝已知偏差；永久解（改插件配置或私有仓备份）备而未用。

【回合末记账】conform 裁定条（rev445）已随 c5f8e5d 提交（含 memsearch 当日记忆＋分流单补录），工作区干净；main 领先 origin 11、未推送。无其他新工作。

## 变更登记（插件自动维护）

> 这张表由插件**自动**维护：每次写台账 / 归档追加一行，只留最近 12 条（条数可在设置里调，项目清单里的 `changeRegisterMax` 优先）。
> 完整历史在活动日志的 `L0-ledger-changes.md`（用 `ledger_log({view:"audit"})` 查）。

- 2026-12-16 11:40:19 (append) [d9de] +2 行 → 280 行 · revision→446
- 2026-12-16 11:39:47 (append) [d9de] +2 行 → 278 行 · revision→445
- 2026-12-16 11:34:47 (append) [d9de] +7 行 → 276 行 · revision→444
- 2026-12-16 10:30:33 (append) [72a9] +2 行 → 279 行 · revision→443
- 2026-12-16 10:02:18 (append) [0d6c] +7 行 → 277 行 · revision→442
- 2026-12-16 09:09:31 (append) [72a9] +2 行 → 270 行 · revision→441
- 2026-12-16 08:54:32 (append) [72a9] +2 行 → 268 行 · revision→440
- 2026-12-16 08:52:40 (append) [72a9] +2 行 → 266 行 · revision→439
- 2026-12-16 08:50:27 (append) [72a9] +2 行 → 264 行 · revision→438
- 2026-12-16 08:49:33 (append) [72a9] +2 行 → 262 行 · revision→437
- 2026-12-16 08:47:16 (append) [72a9] +2 行 → 260 行 · revision→436
- 2026-12-16 08:45:12 (archive) [72a9] -5 行 → 276 行 · revision→435
