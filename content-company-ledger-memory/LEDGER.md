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

## 12-13～12-14 史实指针（已压缩，明细可回读）

- M1 三件套（① 身份 CRUD／② 面板两列只读／③ `stage_log` 署名双键 12/12）全部落盘；裁定 D18（面板只读查询台）／D19（保持两包、路由各挂各的）／D20（与 teamflow 并存、各管各的域）／D22（撞车去重＋单一写者纪律）。
- M2（角色/持有/SOA/违规行/7 工具 + `docs/ACCEPT-M2.md`）＋ M3（岗位层 Position/PositionFill + 任务状态机 + 两段式 roleflow_commit，`roleflow/lib/host.mjs`，16 工具，决策卡 D25/D26）落盘。
- roleflow 包激活修复：`package.json` dsh.bundle 撞名／`index.js` 补 inject／`descriptors.mjs:287` type 数组 → 单值；`set_bundle` toggle 热重载。
- 测试基线（12-14 晚）：`node --test tests/` 278/278；`roleflow-identity/tests/` 15/15；教训 L7/L8/L9（成员自报不当盘上事实／单产出物不派工／不按旧快照干活）。

【合并·12-15 下午方向B过程×9（14:23 授权方案／14:26 存储键被拒／14:51 safeKey 修复／15:02 热重载受阻／15:10 ★四角色授权完成／15:21／15:28 ★IM 桥微信绑定完成／16:34 深清理①；含 12-15 上午×4 合并指针）】均被后续条目取代（M4 完工 19:36／方向 B 收官）；逐字底账＝_ledger-archive/2026-12/week3/LEDGER-archive.md 深清理⑤簇1（原 L21-63），git 为全量底账。

## 2026-12-15 16:44 [6fbb] 交接单落盘，用户切新会话续做 M4
- ledger_handoff → `_handoff/2026-12-15-1644-roleflow-M4-决策队列开工.md`（did/state/next/files/blocked 五段）；新会话开在本项目时插件会自动提示先读这份。
- 用户要「写一段话，贴进新会话就会继续工作」（m01823），已给出可贴段落（m01835）。
- Open objective：建 M4 决策队列（方向 B ③），下一步与代码地图见交接单 next 段＋台账 16:40 条。

【合并·12-15 晚 M4 流水线过程×9（17:01 移交 teamflow／17:06 查岗／17:32 PRD 缺省批准／18:10 dev 崩溃 blueprint 修复／19:14 查岗／19:36 ★M4 完工 1ab362e／19:58 推送／20:04 记忆恢复入库 df32153★每轮 ledger_write 弄脏工作区）】关键事实：M4 四件落地＋两次推送＋记忆 316 文件入库；逐字底账＝archive 深清理⑤簇2（原 L69-116），git 为全量底账。

【合并·12-15 晚问答/修复/转向过程×15（20:33 两线盘点／21:03 p0p1 双口径／22:27 路线图／22:36＋22:45 ★focus missing-view 根因修复 fd29406／23:03 ★用户目视确认 P0 全绿／23:02 深清理②／23:27 ★probe-sop 是测试探针非真实创作／23:50 ★小说工作台转向＋teamflow tf-mxowad5u-df6jsf 启动）】关键事实：missing-view 修复＋P0 全绿；探针修正；小说工作台转向（后续已合 main 1d48d60）；逐字底账＝archive 深清理⑤簇3（原 L117-195），git 为全量底账。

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

## 2026-12-16 11:50 [d9de] 进度看板设计方案落盘（待用户拍板范围）
- 用户要(m00146)「给这个项目做一个动态的进度推进和任务看板，你想想看板上要反应哪些内容」。
- 方案全文 docs/BOARD-DESIGN.md：看板回答三问（走到哪了／每件事在谁手上卡在哪／现在该谁动），五区＝①总体进度（路线图四期 P0→P2＋当前焦点＋目标树摘要）②三线流水线（网文九段／视频画布十态／漫画未开工＋人工闸待办数）③任务看板（teamflow 状态机列＋devAssign/qaAssign/acceptBy＋token 消耗＋在当前列停留时长）④等待与阻塞（待拍板决策按人分组＋人工闸「期望产出 vs 实际落盘」对照＋外部等待清单——把「等用户」变成可见的账）⑤活动流＋健康度（stage_log/git/台账自动时间线＋测试基线＋git/台账健康）。
- 数据源全部现成落盘（teamflow_backlog／company_status／roleflow_task_board／ledger_goals／LEDGER／stage_log／git），零新后端；动态＝刷新即重新聚合、单一事实源不手抄。
- 待拍板三件：①MVP 范围（五区全做 vs 先①③④）②挂载形态（A DSH 面板第 7 页签、走 TeamFlow／B 独立 HTML 静态快照／C 先 B 后 A）③交互深度（只读 vs 可认卡/批准打回）。
- 同轮：台账合并 12-15 上午过程条目×4（298→275 行，见【合并·12-15 上午过程条目×4】指针行）。

【回合末记账】看板方案轮收尾：设计文档行数快照修正（282/300）＋L1＋提交 3a3c062（BOARD-DESIGN.md＋台账合并条＋设计条）；工作区干净，main 领先 origin 15、未推送。无其他实质进展；仍等用户拍板看板三件＋重启/push/漫画线。

## 2026-12-16 11:59 [d9de] ★ 进度看板 B 版完工：board/board.html 静态快照（五区齐）
- 用户拍板（m00210）：「五区全做，先 B 验证内容再做 A，看板上也能直接认卡、批准/打回决策」→ MVP=五区全做＋形态先 B 后 A＋交互目标=认卡/批准打回（在 A 版实现）。
- 产物：`board/build.mjs`（纯 node 构建脚本：live import content-company lib 的 loadSeats/LINE_STAGES/STAGE_REQUIREMENTS＋跑 node --test 319 例）→ `board/snapshot.json`＋`board/board.html`（单文件无外链，暗色）。刷新＝`node board/build.mjs`。
- 五区：①总体进度（目标树＋三线路线＋台账当前焦点）②三线流水线（网文九段/视频十态，人工闸🔒＋悬停看前置缺口＋席位级卡点🛑：网文总编/发布器 interrupted@G7）③任务看板（主任务六列＋子任务七列含已完成＋bug 状态机；卡片带停留时长/分派/token）④等待清单（roleflow pending 队列＋外部等待＋人工闸清单）⑤健康（测试 319/319／git ahead-behind／台账 rev 行数／open 派单）。
- 首跑修 3 坑：①loadSeats 目录错配——storages/seats 是运行态 {version,record} 包装，项目 seats/ 才是定义口径，两边按 slug 合并（与 company_status 同构）②goal 卡状态盘上有中文「已完成」→ normGoalStatus 词表归一③子任务以 done 收尾而 TASK_COLS 无此列 → SUB_COLS 补「已完成」。
- Open：A 版（面板页签＋可操作认卡/批准打回）待用户目验 B 版内容后开工；漫画线两拍板仍悬。

- 收尾增补（11:59）：看板 B 版四文件＋台账已提交 bb49091；board.html 已 present 给用户目验。工作区残留 dirty＝台账插件内部文件（.dsh-ledger.json/_backup/_ledger-log/.memsearch），有意不提交。

## 2026-12-16 13:15 [d9de] ★ A 版进度看板完工：第 14 页签「进度看板」＋深清理⑤（台账 307→130 行）
- 产物：①lib/progress-snapshot.mjs（collectSnapshot 纯数据：五区＝总体进度/三线流水线/任务看板/等待与阻塞/活动流健康；复用 company_status＋teamflow 落盘＋roleflow 决策＋goals＋git）②index.js 路由 GET /api/content-company/progress（NOVEL_ROUTES 41）③client/panel.js ProgressView 组件＋NAV 第 14 项＋VIEW_COMPONENTS＋BUILD_TAG=cc-workbench-20261216b④tests/client-views-inline.test.js 扩到 14 视图＋V8 路由接线断言⑤package.json check 扩到 7 文件。
- 验证：npm run check ✅；node --test tests/ **320/320**；board/build.mjs 回归 diff 仅 live 派生字段（时间戳/焦点/停留时长）——B 版单一事实源正常；提交 **effd640**（9 文件 +869/−302）。
- ★ 坑（已修）：progress-snapshot.mjs 块注释内 glob「ws-content-company*/backlog」的 `*/` 序列提前闭合注释→import 报 ReferenceError: backlog is not defined；node --check 查不出（注释内容被当代码），import 冒烟才抓到。教训：块注释写 glob 必查 `*/`。
- ★ 热重载成功：set_bundle content-company off→on 均 application:"applied"——新路由＋工作台全部宿主侧代码已载入运行进程（此前「待重启宿主」项就此解决）；curl 探针 401（认证先于路由，shell 无法验证路由存在性）⇒ 实载验证＝用户开面板看「进度看板」页签。
- ★ 深清理⑤（python 机械执行零手抄）：12-15 下午/晚三簇过程史实×33 条（方向B×9／M4 流水线×9／问答修复转向×15，共 170 行）逐字归档 _ledger-archive/2026-12/week3/LEDGER-archive.md＋就地合并为 3 指针行＋删 12:48/13:01/13:02 三条（由本条取代）⇒ 307→130 行；关键行「Work ── Stage ── Seat ── Handoff」grep 复核完好（LEDGER.md:13）。
- 待用户：①刷新 GUI 开「进度看板」页签目验 A 版②是否 push（effd640 后 main 领先 origin 具体数见 git status）③漫画线两拍板（T2 先决／分支方案）。

## 2026-12-16 13:12 [d9de] 收尾提交：深清理⑤入库 ad64eda；board/waiting.json（外部等待清单·唯一手维文件）转入版本控制
- ad64eda＝深清理⑤归档＋完工条入库；随后补录 board/waiting.json（B 版构建依赖的手维文件，此前一直未跟踪）＋memsearch 当日记忆，工作区归零。push 与否仍待用户定。

## 2026-12-16 13:13 [d9de] 本轮无实质更新
- rev455 收尾条自身入库（chore 提交）；无新工作进展。待用户三件不变：目验「进度看板」页签／push／漫画线两拍板。

## 2026-12-16 13:14 [d9de] 本轮无实质更新（记号二）
- 收尾义务闭环后的空转确认；无新进展。待用户三件不变：目验「进度看板」页签／push／漫画线两拍板。

## 2026-12-16 13:16 [d9de] 答用户「进度看板页签在哪」＋补录前两条记号入库
- 答案：页签在 content-company 面板左侧导航**最后一项「进度」**（NAV 第 14 项，标题文案「进度看板（五区聚合 · 数据全部从落盘读取）」，panel.js:58-59）；客户端代码浏览器侧——需刷新 GUI 页面加载新 panel.js（宿主已热重载过）。
- 13:13／13:14 两条「无实质更新」记号随本条一并提交。

## 2026-12-16 13:30 [d9de] 用户新需求：进度看板三级下钻（大项→子项→任务）
- User said (m00707)：看不到大项任务下的子项节点；要点击逐级看——某大项下有哪些子项、子项下又有哪些任务，共三级；要看到哪些子项完成/未完成/正在进行，逐级点下去看子项下一级的任务分解与执行状况。截图(m00705)＝区①路线图行四个阶段 chip（P0 基础治理·已完成／P1 影像线最小治理闭环·进行中／P1.5 漫画线·未开工／P2 规模化/内容化·未开工）。
- Open objective：ProgressView 加三级下钻树。先探数据源（路线图静态骨架在哪定义／teamflow 主任务-子任务结构／goals 卡），再设计与实现。

## 2026-12-16 13:32 [d9de] ★ 进度看板三级下钻完工（f97308f）——阶段→子项→任务，点击逐级展开
- 实现：progress-snapshot.mjs 增 PHASE_MEMBERS（手维护归属：req-1→P1；映射不到的需求自动进「额外科目」组，状态推导）＋ buildRoadmapTree()（状态实时读盘、done/total 聚合、主任务在前子任务带 type）；panel.js ProgressView 区①换可点击树（▸/▾ 切换、active 阶段默认展开、无 roadmapTree 退回旧 chip）；build.mjs B 版用 <details>/<summary> 原生展开＋竖排 accordion。
- 真实数据验证：P1 子项 1/1（req-1 accepted · 任务 14/14 全完成）；额外科目 1/1（req-2 小说工作台 accepted · 2/2）；P0/P1.5/P2 无 teamflow 记录（显示「无 teamflow 记录」）。
- 测试：tests/roadmap-tree.test.mjs 4 例新增；全量 324/324 绿（原 320＋4）。board.html/snapshot.json 已重生成入库。
- 踩坑：panel.js 树形三元闭合多写一个 `: null)` → V1-V7 家族 8 败（new Function 求值炸）；node --check 定位后修正。
- 待用户：刷新 GUI 目验三级下钻；归属映射要改（如 req-1 换阶段）改 PHASE_MEMBERS 即可。

## 2026-12-16 13:33 [d9de] 本轮无实质更新（rev460 之后仅台账提交 cd91a55＋向用户汇报完工，均已被 rev460 覆盖）

## 2026-12-16 13:40 [d9de] 用户反馈三级树：要看到 M1-M4 这类命名子项的完成/未完成（开工）
- 用户 said (m00818)：「这看不到已完成的和未完成的子项啊 比如m1-m4 那些子项」——截图(m00816)证实树 UI 已渲染（P1 展开见 req-1·已完成·任务14/14），但 P0/P1.5 显示「无 teamflow 记录／无子项记录」；用户要的是 M1-M4 这类**命名工作包**作为子项、带完成/未完成状态（含未开工阶段的计划子项）。
- 数据源核查(m00827)：collectGoals（lib/progress-snapshot.mjs:139）只解析 id/status/title/updatedAt，**KR 行未解析**；goals/g1.md:8-15 有 `- 关键结果: T1 ✅ 4cc055c …` 格式（✅＋commit 号）。
- 方案：①MILESTONES 手维护表（P0：M1 三件套/M2 角色·SOA/M3 岗位层＋状态机/M4 决策队列＋三插件激活修复＋IM 桥＋目视确认，均 done 带出处；P1.5：漫画线四计划项 pending）②collectGoals 扩解析 KR 行 → P1 子项加 T1-T8（live，✅＝done）③UI 子项行无 tasks 时显示 source 行。
- Open objective：实现里程碑/KR 子项（m00818）。

## 2026-12-16 13:47 [d9de] ★ 里程碑子项完工（d6a2c71）——M1-M4 等上板，KR 实时解析
- MILESTONES 手维护表：P0＝M1/M2/M3/M4＋激活修复＋IM 桥＋A3 目视（7 done 带出处）；P1＝P1-share pending；P1.5＝C1-C4 漫画线四项 pending（PLAN §10.6）；P2 空。source 必填。
- collectGoals 扩解析「关键结果」行（✅/[x]→done）；buildRoadmapTree(teamflow, goals) 子项＝里程碑＋KR（`p.id + ' '` 前缀严格匹配，P1 不误吸 P1.5）＋需求；非 T\d+ KR 首词命名（g1.md:16「回流三路由」不再显示 g1-KR9）。
- UI：无任务子项显出处行（panel.js -treeSource／build.mjs .tree-item-static）；空阶段文案改「计划在台账／目标树里，见出处」。
- 真实树：P0 7/7 · P1 11 子项（P1-share pending＋T1-T8 done＋回流三路由 done＋req-1 accepted 14/14）· P1.5 0/4 · extra 1/1（req-2 2/2）。324/324 绿。
- 坑重演（第二次）：panel.js 嵌套三元末端多写 `: null)` → SyntaxError @1038；修后绿。教训：h('div' 三元末端 `) : null)` 只一份，写前数括号；python 锚定替换（sub_once assert）比 apply_patch hunk 抗缩进差异。

## 变更登记（插件自动维护）

> 这张表由插件**自动**维护：每次写台账 / 归档追加一行，只留最近 12 条（条数可在设置里调，项目清单里的 `changeRegisterMax` 优先）。
> 完整历史在活动日志的 `L0-ledger-changes.md`（用 `ledger_log({view:"audit"})` 查）。

- 2026-12-16 13:46:55 (append) [d9de] +7 行 → 159 行 · revision→463
- 2026-12-16 13:38:23 (append) [d9de] +6 行 → 152 行 · revision→462
- 2026-12-16 13:32:29 (append) [d9de] +2 行 → 146 行 · revision→461
- 2026-12-16 13:32:05 (append) [d9de] +7 行 → 144 行 · revision→460
- 2026-12-16 13:27:07 (append) [d9de] +4 行 → 137 行 · revision→459
- 2026-12-16 13:14:41 (append) [d9de] +4 行 → 133 行 · revision→458
- 2026-12-16 13:11:41 (append) [d9de] +3 行 → 129 行 · revision→457
- 2026-12-16 13:11:17 (append) [d9de] +3 行 → 126 行 · revision→456
- 2026-12-16 13:11:00 (append) [d9de] +3 行 → 123 行 · revision→455
- 2026-12-16 13:10:28 (append) [d9de] +8 行 → 120 行 · revision→454
- 2026-12-16 13:01:02 (append) [d9de] +2 行 → 289 行 · revision→453
- 2026-12-16 13:00:40 (append) [d9de] +7 行 → 287 行 · revision→452
