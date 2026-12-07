# 0006 · 迁移接续单（贴进 content-company 工作区的新会话即可续做）

用途：本仓的后续工作从 default-workspace 会话迁到 content-company 工作区会话。把下面围栏内的整段贴进新会话第一条消息即可。

---

```
我在 /Users/wingzb/deepseek-harness/content-company 这个工作区继续「内容公司」插件的活。
这是一个跨媒体内容公司的 DSH bundle：一条网文线 + 一条视频线，共用 立项→设定集→剧本→正文/成片→校验→质检→参考图→后期→发布 的阶段流。
插件自己不做生产，只做四件事：排阶段、管门禁、派单、记账。

先按这个顺序读材料（别跳）：
1. docs/0004-first-session-brief.md   ← 本会话要做什么、验收 5 条
2. HANDOFF.md                          ← 上一阶段的接续单（含踩过的坑）
3. docs/design.md                      ← 总设计（九段阶段在 :36-38）
4. docs/0001-mvp-scope.md / 0002-form-borrow-not-semantics.md / 0003-knowledge-in-repo.md
5. docs/inventory-novel-line.md（网文线资产盘点）/ docs/inventory-video-line.md（视频线资产盘点）
6. docs/stage-map.md                   ← ★ 对齐口径的唯一权威：公司九段 ↔ 画布十态 ↔ 网文线状态 ↔ 豆包 Gate，含 C1–C10 十条映射冲突与 11 项人工闸清单
台账在另一个仓（default-workspace），条目行首标 [cc1]/[cc2]/[cc3]，需要时跨仓读：
/Users/wingzb/deepseek-harness/default-workspace/default-workspace-ledger-memory/LEDGER.md

第一件事：给本仓建自己的台账（还没有）。用 ledger_init 注册 active / decisions / archiveDir 三件必备，
只把上面 [cc*] 三条进展搬进新台账；然后查 git config user.name/email 是否为空（此前为空）。

当前实况（已完成，不要重做）：
- docs/ 11 份齐全，含 stage-map.md（83 行）。
- 插件骨架壳已在仓里，共 1034 行：plugin.json / index.js(334) / lib/store.js(78) / lib/tools.js(303) / client/panel.js(130) / seats/ 10 个席位 json（各 16 行）。
  四个 JS 已过 node --check。工具面恰好 4 个：company_status / company_next / company_dispatch / company_knowledge
  （lib/tools.js:249 定义，index.js:285 断言数量；FORBIDDEN_INTENTS 在 lib/tools.js:45-47 拦 confirmText、mode:"publish"、awaiting_author、批准令牌、generate_video）。
  kv 五表：lib/store.js:36 openStore → kv.open({name:'content_company',version:1,layout:'per-record',tables:['works','seats','handoffs','stage_log','knowledge_index']})。
- 全程零生成调用：没有触碰任何生成类工具。

接下来的三步（按序做）：
1. 把壳补成可安装形态：plugin.json 不是 DSH 清单格式——插件管理器读 package.json + dsh.bundle.patch，
   所以缺三样：package.json、cordis.patch.yml、locale/{en,zh}.json。待办原文写在 plugin.json 的 _note 字段里。
   改完用 plugin_manager list_plugins / install_bundle 验证能装上（安装需要 danger-full-access 或用户批准）。
2. 定阶段口径：stage-map.md 的 C2 —— 画布十态把 assets 排在 script 之前（@ninkch/dsh-infinite-canvas/production.js:27），
   design.md 九段把 assets 排在 qc 之后（docs/design.md:36-38），两者不能同时成立。
   建议：视频线按画布序镜像（否则 canvas_production_status 永远显示落后），网文插图时机另立一列。
   改 lib/tools.js 的 STAGES / STAGE_REQUIREMENTS（集中一处，便于改）。
3. 最小探针（只读，零生成）：a) 装上用 company_status/company_next 读回五表；b) 测跨会话 send_message 的收据
   能否被 conductor 见证——若不能，网文线必须走常驻 conductor session（stage-map.md 的 C7：收据只认同 session，
   派进 subagent 换 session 会永远 missing-receipt，run-machine.js:590-591）。

硬约束（违反即返工）：
- 人工闸绝不代按：豆包 G4.6「确定生成视频」+ auditHash、脚本可见闸 4 位码、声音方案确认、
  画布付费批准令牌（对话侧根本没有 approve 工具，确认入口只在画布 UI client.js:1568-1578）、
  beat awaiting_author 需作者作答、发布默认 mode=draft + visibility=private。
- 第 1 段全程零生成调用（不生成图/视频/音频，不调豆包，不上传平台）。
- 闸号牌要带前缀写 canvas:G2 / doubao:G2（画布 G1–G6 与豆包 G0–G6 同名不同义，stage-map.md C5）。
- stage_log 要存 state + resumable 两个字段（终态语义不同，C10）。
- 凭据不进对话：讯飞要在「设置 → 声音引擎」由我自己填；不要让我把密钥贴进对话。
- 跨仓写会被文件沙箱拦（成员会话的可写根是各自工作区）；需要跨仓产物就落在本仓或交给我复制。

做完按 docs/0004-first-session-brief.md 的验收 5 条汇报：任务 → 承接成员 → 状态（待办/进行中/已完成）。
```

---

贴完之后如果新会话问「台账在哪」：本仓还没有台账，第一件事就是 `ledger_init`。
