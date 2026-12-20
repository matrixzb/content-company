# 项目台账 · 当前状态

> 结构：项目目标 → 当前状态 → 下一步 → 关键锚点。条目行首 `[ccN]` = 会话编号。
> ★ 2026-12-20 15:50 深清理㉑：12-20 早段记号簇＋验证簇逐字归档；12-18 P2 簇浓缩为指针行（下轮补归档）；git 为全量底账。
> ★ 2026-12-20 15:48 深清理㉒：rev688–695「无实质更新」记号簇 7 行合并为单条欠账记；收尾闸空转不再逐回合补记。

## 项目目标

content-company：把「网文线 + 视频线」已有插件能力编排成一条可追溯的流水线（岗位排班表，不是抢单公司）。模型 `Work ── Stage ── Seat ── Handoff`。

## 当前状态（2026-12-20）

- Git：main=origin/main=0b62e42；未提交＝client/panel.js＋lib/experts.js（四分类＋中文下拉＋M4 入口修复）＋台账文件。测试基线 422/422。
- 聊天壳已闭环：ChatView 白名单过滤（以 < 或 [ 开头一律隐藏）＋cwd 作用域绑定＋流式去重；用户复测通过。提交 0b62e42。
- 工作台 IA：NAV 4 可折叠分组＋顶栏设置下拉；专家选条四行（小说：编剧/监制；影视：摄影师/美术指导/分镜师/剪辑师/声音设计/生成操作员；漫画：漫画家/插画师/Letters/封面设计；共用：热点哨兵/市场调研员/资料研究员/对标分析师）；M4 招募回左导航 create 组（panel.js:674）。
- M4 专家库：分类下拉（小说/影视/漫画/共用；ccLine 关键词分类，未命中落共用）＋occupation 下拉中文（lib/experts.js occZh 取 occupation_zh）。
- 约束：人工闸须本人批、agent 不自批（POST /api/content-company/gates/approve 需 actor+reason）；BUILD_TAG 同步 index.js:62＋tests/client-views-inline.test.js:25；panel.js 单文件内联；浏览器端 UI 本会话无法自测。

## 下一步／待拍板

- 用户重启 DSH 验收四行选条＋M4 分类/中文下拉＋创作讨论群聊。
- commit/push 待拍板（panel.js/lib/experts.js 改动未提交）。
- 小说创作协作等用户抛 idea；.200 抽卡下一步／openmontage a/b/c 仍悬。
- 下轮补归档 12-18 P2 史实簇（浓缩指针化）。

## 收尾闸空转欠账记

rev688–695 均为「无实质更新」记号（已逐字并入本轮归档）；收尾闸每回合唤醒但无项目侧动作，欠账记录在案，不再逐回合补记。

## 2026-12-20 18:08 用户报专家库三 bug（m03161＋m03192）：①专家总数与库内几百名对不上、部分分类打开后空（截图 m03145/m03147：分类下拉＋occupation 下拉「设计 (37)」「文档与写作 (24)」）；②专家可被重复招募但点招募后不显示该专家去了哪个项目（团队名单行「agency-zh__linkedin-内容创作专家 · — · — · recruited」）；③多纯英文名称卡（docs-drift-editor／documentation-engineer／code-documentation-* 等），要求＝所有专家一律中英双语名＋介绍可查看。开工：先勘察 roster 口径/双语覆盖/招募绑定链，再数据侧＋client 侧双路修。

## 2026-12-20 18:11 三 bug 勘察①：roster 实路径 /Users/wingzb/deepseek-harness/default-workspace/library-data/roster.json，★顶层是对象 {schema:'library/v1',entries[]} 非数组（jq 必须 .entries；直接 .[0] 报 Cannot index object with number）。lib/experts.js 口径：:5 注释指向 dev-workbench/lib/expert-library.js publicEntry 超集；:56 access 校验；:65 解析顺序＝dir 参数→~/.dsh/profiles 扫描→default-workspace；:92-113 rosterCache{dir,mtimeMs,roster} 按 mtime 失效＋损坏/缺失返回 null（AC-4 优雅降级）。计数/CJK 覆盖统计待按 .entries 口径重算。

## 2026-12-20 18:17 三 bug 修复落地：①分类口径服务端唯一化——lib/experts.js 增 CC_LINES＋export ccLine、searchExperts 加 line 参数（截断前过滤）、normalizeEntry/publicEntry 加 nameZh；recruits 路由回 lineCounts 全量计数；client 删 CC_LINES 二次过滤、下拉带计数。②去向/去重此前 20261220b 已做（placements＋同项目去重），本轮团队标题补 work。③卡片双语＝nameZh 粗体＋titleEn·occupationZh 静音行＋「介绍」按钮读 experts/intro（enriched md 前 1500 字）。BUILD_TAG→cc-workbench-20261220c-recruit-fix（index.js:63＋tests/client-views-inline.test.js:25 同步）；routes-novel 路由计数 43→44 同步；node --check×4 OK；全量测试跑中。

## 2026-12-20 18:17 三 bug 修复收尾：panel.js:27 内联 BUILD_TAG 同步 c 版（第三同步点＝index.js:63＋panel.js:27＋tests/client-views-inline.test.js:25）；全量 423/423 绿。待用户重启 DSH＋刷新验收双语卡/分类计数/介绍/去向；commit/push 待拍板。

## 2026-12-20 18:18 本轮无实质代码更新（rev700 之后仅汇报输出）；状态不变：三 bug 修复待用户重启 DSH 验收，commit/push 待拍板。

## 2026-12-20 19:21 用户问换另一台电脑如何续工（m03313）：已写交接单《换机器续工交接》；前提＝把未提交改动 commit＋push（待拍板）；新机器需 clone 仓库＋拷 library-data（仓库外 default-workspace/library-data）＋DSH 新会话先读交接单＋台账；OpenViking 会话记录跟账号（dsh-session-c144e8d4-b897-4e01-8fa6-3fbf22433ce8）。

## 2026-12-20 19:22 收尾闸履行：交接单《换机器续工交接》落盘 _handoff/＋rev702；远端＝github.com/matrixzb/content-company.git（origin/main=0b62e42），未提交 24 文件；已就 commit＋push 拍板征询用户（换机器续工前提）。

## 2026-12-20 19:24 用户拍板 commit＋push：a216da1 已上 origin/main（24 files，2487+/597-），工作树干净——换机器续工前提闭合。新机器清单：①git clone github.com/matrixzb/content-company.git ~/deepseek-harness/content-company；②拷 /Users/wingzb/deepseek-harness/default-workspace/library-data 到新机同路径（仓库外，否则 M4 空态）；③DSH 同账号登录→开项目→新会话（插件自动注台账＋提示读交接单）；④node --test tests/ 核 423/423；⑤浏览器验收三 bug（双语卡/分类计数/介绍/去向）。

## 2026-12-20 19:29 答用户「必须用 DSH 吗」：不必须。续工分两层——代码＋台账＋交接单＝git 里的普通文件（clone 后任意 agent/编辑器可读 LEDGER.md＋_handoff 接手，node --test 不需 DSH）；绑 DSH 的只有三样：①工作台 UI（panel.js 是 DSH client 插件，验收界面必须 DSH）②台账插件的自动记忆机制（注入/分流/压缩/交接单提示——没有它记忆维护靠手动）③OpenViking 会话记忆＋company_* 工具族。结论：纯续码不需 DSH；要保记忆机制＋看 UI 才需装。

## 2026-12-20 20:10 交接文档落盘：docs/项目交接与迁移指南.md（本机真实位置表／接手顺序＋硬约束／DSH 好处 vs 不用 DSH 怎么办／换机清单／Orca 迁移六步／遗留待办）；commit＋push 待本回合执行。rev706。

## 2026-12-20 20:12 交接文档修正＋入 git：指南 §1/§4/§5 补 .gitignore:54 事实（台账目录被 ignore，362 已跟踪文件随 git；新 _handoff 单须 git add -f，e834d91 已全量 force-add）；_handoff/ 全量入 git；工作树 0 未提交，origin/main=e834d91＋docs 修正 commit。rev707。

## 2026-12-20 20:12 rev707 台账已 commit＋push（6037399），工作树 0 未提交；交接文档交付完毕（present）。本轮无其他实质更新。

## 2026-12-20 20:13 本轮无实质更新（收尾闸补记：rev708 后仅完成台账自身 commit/push 6037399 与 present 交付，无新工作）。

## 2026-12-20 20:15 Orca 迁移落地：orca repo add --path …/content-company --kind git 成功（repoId dafeb61f-8dc1-41c0-b24f-2250812c5e67，remote 自动识别）；orca open --new-window --project content-company 已开新窗口。⚠ Orca 内旧占位项目「数字内容生产工厂」＝空 repo（c752d4a Initial commit），防混淆建议 hide/删；指南 §5 已补实测命令。

## 2026-12-20 20:16 本轮无实质更新（收尾闸补记：rev710 后仅完成 Orca 答复与收尾，无新代码/文档变更）。

## 2026-12-20 20:16 收尾闸重复唤醒补记：rev711 后无新工作（空转记号，不再循环补）。

## 插件安装验证会话（只读）：echo acp-verify-ok 通过；工具清单核查＝ledger_* 22 个工具可用，company_/roleflow_/canvas_ 三族未安装。未改任何项目文件，项目侧无实质更新。

## [verify2] 2026-12-20 插件安装验证会话（第二次，只读）：四族工具清点实测——company_ 6 个 / roleflow_ 27 个 / canvas_ 5 个 / ledger_ 22 个，全部已安装可调。与第一次验证记录不同：当时 company_/roleflow_/canvas_ 三族未安装，本轮均已就位。任务只读，未改任何项目文件；本条为台账记号（回合末实检补记）。

## 2026-12-20 21:45 [c9c1] Orca 迁移收口（用户拍板）：①台账主写侧＝Orca（acp 会话），DSH 桌面端让位（只读或少开，防撞 revision）。②acp profile 插件族落地（机器级、不入本仓）：~/.dsh/profiles/acp 装 content-company/roleflow/roleflow-identity（link 本仓）＋dsh-ledger-memory@1.7.0＋dsh-workflow-canvas@1.8.0（1.7.2 的 engines.dsh <0.3.0-0 与运行时 0.3.0-rc.4 不兼容，故升）＋@openviking/dsh-memory-plugin@0.5.44；ACP 宿主无 connection 服务，加 no-op shim dsh-acp-connection-shim（profile 目录内）放行三个面板向插件激活。③实测：company_* 6／roleflow_* 27／canvas_* 5／ledger_* 22 全可用（两次验证会话）；OpenViking 运行时已激活、首次真实读写待验；UI 半身（panel/画布）ACP 不可见，验收仍走 DSH Web GUI。④备份＝acp profile 内 package.json.bak-20261220-acp-plugins＋cordis.patch.yml.bak-20261220-acp-plugins。本轮无代码改动，测试基线 423/423（20:5x 实测）。

## 变更登记（插件自动维护）

> 这张表由插件**自动**维护：每次写台账 / 归档追加一行，只留最近 12 条（条数可在设置里调，项目清单里的 `changeRegisterMax` 优先）。
> 完整历史在活动日志的 `L0-ledger-changes.md`（用 `ledger_log({view:"audit"})` 查）。

- 2026-12-20 21:46:22 (append) [c9c1] +2 行 → 66 行 · revision→715
- 2026-12-20 21:21:48 (append) [e888] +2 行 → 64 行 · revision→714
- 2026-12-20 21:11:55 (append) [3f06] +2 行 → 62 行 · revision→713
- 2026-12-20 20:15:41 (append) [c144] +2 行 → 60 行 · revision→712
- 2026-12-20 20:15:31 (append) [c144] +2 行 → 58 行 · revision→711
- 2026-12-20 20:15:09 (append) [c144] +2 行 → 56 行 · revision→710
- 2026-12-20 20:12:30 (append) [c144] +2 行 → 54 行 · revision→709
- 2026-12-20 20:12:20 (append) [c144] +2 行 → 52 行 · revision→708
- 2026-12-20 20:12:00 (append) [c144] +2 行 → 50 行 · revision→707
- 2026-12-20 20:10:26 (append) [c144] +2 行 → 48 行 · revision→706
- 2026-12-20 19:28:51 (append) [c144] +2 行 → 46 行 · revision→705
- 2026-12-20 19:24:34 (append) [c144] +2 行 → 44 行 · revision→704
- 2026-12-20 19:23:45 (append) [c144] +2 行 → 42 行 · revision→703
