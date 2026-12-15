# 项目台账 · 当前状态

> 结构：项目目标 → 当前状态 → 进行中 → 下一步 → 关键锚点。条目行首 `[ccN]` = 会话编号。
> ★ 2026-12-15 16:10 深清理：12-15 05:17～10:01 已完结史实逐字移进 `_ledger-archive/2026-12/week3/`；12-13～12-14 的 M1 收口／D18–D20 裁定／M3 落地／激活修复史实压缩为下方指针段。
> ★ 2026-12-15 23:00 深清理②：12-15 13:31～13:38 图片上传模态修复（halogen 补 input 模态、探针验证生效）已完结，逐字移进 `_ledger-archive/2026-12/week3/`。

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

## 2026-12-15 16:46 [6fbb] 本轮无实质更新（上下文收尾）
- 本轮只做上下文压缩（m01776–m01792／m01803–m01831 → b63/b64，省 ~69K）＋收尾义务；实质进展（交接单落盘、用户切新会话续做 M4）已记 rev 347，无新增。

## 2026-12-15 16:50 [6fbb] 本轮无实质更新（应压缩提示整理上下文）
- 把 m01793–m01866 的 bookkeeping 段（台账注入/回执/回合末闸门调用）折进压缩块以备交接；项目进展无新增——交接单 rev 347、会话收尾 rev 348 已记，M4 由新会话续做。

## 2026-12-15 16:52 [6fbb] 上下文压缩完成（b65/b66），会话就绪待交接
- m01793–m01848 bookkeeping 段已折进 b65/b66（省 ~13.7K）；第三段 m01850–m01866 refs 尚未生成（stale），跳过。
- 项目进展无新增；会话上下文已精简，用户可随时在新会话续做 M4（交接单 `_handoff/2026-12-15-1644-roleflow-M4-决策队列开工.md`）。

## 2026-12-15 16:55 [6fbb] 压缩核查：m01867 提示已陈旧，无需压缩
- acp_status 核实：m01793–m01848 上一轮已折进 b65/b66；当前唯一可压段 m01844–m01849（5.9K < 50K 门槛、含保护窗口），系统判定 idle。
- 上下文已精简（可见 ~80K / 23 压缩块 / 726.7K 原文 → 6.2K 摘要），交接就绪；M4 由新会话读 `_handoff/2026-12-15-1644-roleflow-M4-决策队列开工.md` 续做。

## 2026-12-15 16:56 [6fbb] 压缩提示重复（陈旧），再核无需压缩
- m01879 与 m01867 是同一条陈旧提示（点名 m01793–m01866 上一轮已折进 b65/b66）。acp_status 再核：唯一可压段仅 m01844–m01849（5.9K＜50K 门槛），判定 idle。
- 结论：这是陈旧提示循环，非真实可压体量；不执行压缩。**若此提示再来，无需再核**——会话已就绪待交接。

## 2026-12-15 16:57 [6fbb] 陈旧压缩提示已循环 3 次（m01867/m01879/m01887），正式了结
- 三条提示点名同一段已压历史（m01793–m01848 → b65/b66）；acp_status 判定唯一可压段 m01844–m01849（5.9K＜50K 门槛）、verdict idle。
- 结论：提示的 range 列表已陈旧（疑为 host-native 压缩后 bili 视图未完全 rebase 的 artifact），**再压也清不掉它**。用户开新会话即根本解决。本会话上下文已精简、交接就绪。

## 2026-12-15 17:01 [72a9] M4 移交 teamflow 流水线（方向 B ③ 开工）
- 新会话按交接单接手；判定为开发需求 ⇒ 按 TeamFlow 最高优先级规则调 teamflow_start，本会话不自行实现。
- 首次调用回 needs-decision（main 分支 13 处未提交改动，含 safeKey 修复）；用户拍板「提交改动后新建分支开发」⇒ branchPolicy=new ＋ preAction=commit。
- 流水线已启动：runId=tf-mxoh1fv0-bb64hw（running）；requirement 忠实转写 M4 四件范围＋关键语义增量（askedFill＋会话绑定核验）＋代码地图＋测试基线。
- 下一步：等流水线完成汇报后转述用户；若流水线回 needs-clarification / PRD 确认单，再问用户。

## 2026-12-15 17:02 [72a9] 本轮无实质更新（派单收尾）
- 流水线启动与用户拍板已记 rev 354；其后仅 todo 收尾＋向用户转述启动结果，无项目进展新增。M4 实现由 teamflow 流水线（runId=tf-mxoh1fv0-bb64hw）承接，本会话等完成汇报。

## 2026-12-15 17:06 [72a9] M4 流水线查岗：PRD 阶段运行中；分支实况＝已提交进 main（fd4e6f5）但未建新分支
- 用户问「开始 m4」；teamflow_status 核查：runId=tf-mxoh1fv0-bb64hw running，阶段 1/5 PRD（产品经理·梳理 PRD）进行中，自动分诊 feature→medium（prd→tech→dev→qa→acceptance），引擎 halogen。
- ★ 分支实况与用户选项有偏差：引擎日志「工作区仍有未提交改动（13 处），跳过建分支，沿用 main」；随后 preAction=commit 已把 13 处改动提交为 fd4e6f5、工作区干净——「提交」达成，「新建分支」未发生（开发在 main 上进行）。已向用户点明。
- 任务夹：docs/teamflow/20261215-r1-m4-decision-queue/（本需求全部产物收口于此）。

## 2026-12-15 17:32 [72a9] M4 PRD 批准：用户拍板「全部按缺省直接开工」⇒ 流水线从断点续跑
- teamflow_resume(tf-mxoh1fv0-bb64hw) 已从断点「tech」续跑（不带 supplement＝缺省固化：Person 级批准粒度 / 独立收件箱记录 / 打回双出口（续问＋关闭）/ 记忆目录按 12-13 批准恢复入库＋.memsearch 保留 tracked）。
- PRD 全文：docs/teamflow/20261215-r1-m4-decision-queue/PRD.md（13 条验收 AC-1~12＋修正项；askedFill 字段＋whoami 会话绑定核验＋not_asked 可区分 not_proposer）。
- PRD 期间事实修正两处：safeKey 已随 fd4e6f5 入库；交接单实际在 content-company-ledger-memory/_handoff/（PRD 误查根目录 _handoff/ 未见，不影响 PRD 内容）。
- 下一步：等 tech→dev→qa→acceptance 各阶段完成汇报；汇报到达转述用户；若再出确认单再问。

## 2026-12-15 17:33 [72a9] 本轮无实质更新（续跑确认收尾）
- PRD 批准与续跑已记 rev 357；其后仅分流/todo/向用户确认续跑，无新增。等流水线 tech→dev→qa→acceptance 完成汇报。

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

## 2026-12-15 20:05 [72a9] 收尾增量
- rev363 台账＋L1 日志＋分流单已随轮收编：提交 1883819 推送成功（df32153..1883819），main 与 origin 齐平，工作区干净。本条增量本身留待下轮随工作收编（记忆目录已跟踪，属预期）。

## 2026-12-15 20:10 [72a9] 本轮无实质更新（进度汇报）
- 用户问「显示总体任务进度」：读台账（rev 364）＋目标树（g1 已完成）后向用户输出总览——M1/M2/M3/P1 影像线治理闭环/方向 B 三步（角色授权→IM 桥→M4 决策队列）全部收官，成果全量在 github.com/matrixzb/content-company（HEAD 48c9d74）。无代码或盘上改动。

## 2026-12-15 20:11 [72a9] 收尾增量
- rev365 台账＋分流单已随轮收编：提交 19b80a8 推送成功（48c9d74..19b80a8），main 与 origin 齐平，工作区干净。本条增量留待下轮随工作收编（既有约定）。

## 2026-12-15 20:33 [72a9] 两线进度盘点（用户问「网文线＋视频线整体进度和未完成任务」）
- 实测 company_status＋works 落盘＋handoffs/stage_log 后汇报：底座（M1–M4＋P1 T1–T8）全部建成入远端；网文线 probe-sop-20261208 卡 brief 闸（editor-in-chief interrupted，2 个 open handoff 无 assignee，draft 缺 script.md，4 人工闸待过）；视频线 publisher-tool 卡 G7-publish-confirm（smoke-t7-20261210）；数据分析线暂停中。
- 结论：未完成任务全是人工闸待办与暂停/暂缓项，无卡死技术债。等用户定：继续推进探针作品／清理／恢复数据线。

## 2026-12-15 20:34 [72a9] 收尾增量
- rev367 台账＋分流单已随轮收编：提交 8b9772a 推送成功（7ad03a8..8b9772a），main 与 origin 齐平，工作区干净。本条增量随本轮末次提交入库（既有约定）。

## 2026-12-15 21:03 [72a9] 答用户「p0 p1全部做完了吗」——两口径盘点
- M4 需求口径：P0（AC-1~12）✅ 全完成验收过；P1（AC-13 面板计数转正）✅ 代码层达成，余 2 项人工补测（面板浏览器实渲染、会话推送真实投递——ACCEPTANCE.md 记「环境限制，非缺陷」）。
- 路线图口径（PLAN-ONE-PLUGIN §十一）：P0 大部分完成——36 岗✅／认单制✅／G-script 剧本闸✅（lib/tools.js:617）／写权边界两件套✅（RESERVED_WORK_NAMES lib/tools.js:599、resolveWorkDir 拒绝 :854）／/costs✅；例外＝工作台 A「今日焦点」视图缺失（missing-view:focus bug，用户 14:10 裁定暂缓）⇒ P0 非 100%。P1：影像线最小治理闭环 T1–T8 ✅（g1 done）；数据跟踪回流暂停（三路由代码就绪 de1cf34，用户 m00211 暂停数据线）；共用层岗会话化无单独验收记录（席位在位 onDemand）。P1.5 漫画线／P2 合体未开工。
- 结论：不能说全部做完——M4 口径 P1 余人工补测；路线图口径 P0 余 focus 视图 bug（暂缓）、P1 回流被暂停。

## 2026-12-15 21:04 [72a9] 收尾增量
- rev369 台账＋L1＋分流单已随轮收编：提交 b264573 推送成功（1d96f84..b264573），main 与 origin 齐平，工作区干净。本条增量随本轮末次提交入库（既有约定）。

## 2026-12-15 22:27 [72a9] 路线图总分期答复
- 用户问「路线图总分期」：据 docs/PLAN-ONE-PLUGIN.md §十一（v1 修订版，取代 §六 v0 壳层分期）给出四期全景＋现状：P0 看得见＋岗位补齐（余 focus 视图 bug 暂缓）／P1 影像线 T1-T8 完成＋数据回流暂停＋共用层岗会话化无验收记录／P1.5 漫画线未开工（先决＝T2 数据回流）／P2 合体未开工。

## 2026-12-15 22:28 [72a9] 收尾增量
- rev371 答复（路线图总分期四期表＋现状）已交付；台账＋分流随提交 f5265ed 入库推送，main 与 origin 齐平。本条随本轮末次提交收编（既有约定）。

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

## 2026-12-15 22:46 [72a9] 收尾增量
- rev374 完成条＋教训 L13（apply_patch hunk 连续性）＋L1 回合摘要已随提交 018a9f2 入库推送（fd29406..018a9f2），main 与 origin 齐平，工作区干净。等用户刷新面板目视确认五页签。

## 2026-12-15 22:47 [72a9] 收尾增量
- 本轮无实质更新（仅上下文压缩与分流，无代码/台账新进展）。

## 2026-12-15 22:50 [72a9] 答用户「五个页签在什么地方」
- 实查 client/panel.js：页签条渲染在面板顶部（NS-tabs，:902），TABS 数组 :856-858 共 6 签，顺序＝今日焦点(默认 tab='focus' :786)／作品(内建 :863)／席位／拆解树／人工闸(带待办数)／花费；focus/tree/gates/seats/costs 五签走 loadView 注册表（本次修复对象）。

## 2026-12-15 22:51 [72a9] 收尾增量
- 本轮无实质更新（rev378 答复已随 ea2a89f 推送；其后仅收尾义务，无代码/台账新进展）。

## 2026-12-15 22:52 [72a9] 用户报 Web GUI「页面加载失败」——诊断：服务活着、会话失效（401）
- 实测 `curl http://127.0.0.1:52061/` → **HTTP 401 Unauthorized**（服务器在听、要认证，非端口挂掉）；`~/.dsh/logs` 无可用 token URL。
- 判读：DSH 重启后旧浏览器会话失效 ⇒ 内嵌浏览器报「页面加载失败」；用户需从应用入口重开 Web GUI（拿新 token）或重启 DSH。进入后面板顶部页签条即五视图。

## 2026-12-15 22:56 [72a9] 用户已到 Web GUI 登录页（「连接到此 Host」）；盘上无 token 可读
- 截图＝「输入登录令牌或链接／配对此设备」页。指引：在用户正用来对话的 DSH 桌面应用「设置 → 远程连接」复制连接链接（形如 http://127.0.0.1:52061/?token=…）粘进首栏→继续；或「申请配对」后在桌面应用批准。
- 实测 `~/Library/Application Support/DeepSeek Harness/` 仅 Computer Use 目录、无 token 文件 ⇒ 令牌不落盘，须由应用侧给出。

## 2026-12-15 22:57 [72a9] 收尾增量
- 本轮无实质更新（rev381 指路已随 f240fda 推送；其后仅收尾义务）。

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

## 2026-12-15 23:11 [72a9] 收尾增量
- 台账整合（286→267 行，去除重复收尾标记）已随提交 64d644f 入库推送，main 齐平、工作区干净；本条 ledger_write 同时使插件修订号与手动 edit 后的盘上状态重新同步。本轮无其它实质进展，等用户定方向。

## 2026-12-15 23:13 [72a9] 收尾增量
- rev396 标记已随 2ef9d20 入库推送（main 齐平、工作区干净）；本轮无新实质进展，持「等用户定方向」状态，后续收尾以最小标记履行。

## 2026-12-15 23:15 [72a9] 本轮无实质更新（holding pattern）
- 等用户定方向（推进探针作品 probe-sop-20261208／清理／恢复数据线）；本轮仅例行压缩 bookkeeping 段（b17，省 ~70K）与台账/分流维护，无代码或盘上项目改动。

## 2026-12-15 23:17 [72a9] 本轮无实质更新（holding pattern）
- 等用户定方向（推进探针作品／清理／恢复数据线）；收尾标记改为随下轮实际工作批量提交，不再逐条 commit。

## 2026-12-15 23:18 [72a9] 本轮无实质更新（holding pattern）
- 等用户定方向（推进探针作品／清理／恢复数据线）；收尾标记批量提交，暂不逐条 commit。

## 2026-12-15 23:27 [72a9] 用户问小说线状态——实查：probe-sop 是测试探针，无真实创作内容
- 用户连问「小说线人物全完成了吗」／「小说线任务全完成了吗」。
- **实查（company_status＋落盘）**：小说线唯一作品 probe-sop-20261208 是 **e2e 流水线测试探针**，非真实小说——brief.md 自述「e2e 手感实测占位，非创作内容」，bible.md（人物/设定所在）仅 20 字节占位，全部文件 19–518B 占位（draft/ch-1.md 19B、post/成片.mp4.placeholder）。
- **结论**：无真实人物、无真实剧情。已建成的是**流水线底座**（36 席位／9 阶段 brief→bible→script→draft→verify→qc→assets→post→publish／人工闸／M1–M4），但真实创作未开工。探针卡 brief、网文总编 interrupted、4 人工闸待办（script/assets/post/publish）均为测试残留。
- ★ 修正台账早期口径：「推进探针作品」≠ 产出真实小说——probe-sop 是探针，推进它只是继续测流水线；用户若要真实小说需另立新 work。

## 变更登记（插件自动维护）

> 这张表由插件**自动**维护：每次写台账 / 归档追加一行，只留最近 12 条（条数可在设置里调，项目清单里的 `changeRegisterMax` 优先）。
> 完整历史在活动日志的 `L0-ledger-changes.md`（用 `ledger_log({view:"audit"})` 查）。

- 2026-12-15 23:28:41 (append) [72a9] +6 行 → 270 行 · revision→401
- 2026-12-15 23:20:53 (append) [72a9] +3 行 → 264 行 · revision→400
- 2026-12-15 23:17:52 (append) [72a9] +3 行 → 261 行 · revision→399
- 2026-12-15 23:16:07 (append) [72a9] +3 行 → 258 行 · revision→398
- 2026-12-15 23:13:27 (append) [72a9] +3 行 → 255 行 · revision→397
- 2026-12-15 23:12:46 (append) [72a9] +3 行 → 252 行 · revision→396
- 2026-12-15 23:08:01 (append) [72a9] +4 行 → 268 行 · revision→395
- 2026-12-15 23:07:24 (append) [72a9] +3 行 → 264 行 · revision→394
- 2026-12-15 23:07:05 (append) [72a9] +4 行 → 261 行 · revision→393
- 2026-12-15 23:04:31 (append) [72a9] +3 行 → 260 行 · revision→392
- 2026-12-15 23:04:07 (append) [72a9] +3 行 → 257 行 · revision→391
- 2026-12-15 23:03:49 (append) [72a9] +3 行 → 254 行 · revision→390
