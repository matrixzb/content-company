# P2 源码盘点报告 · dsh-novel-workbench 服务端侧

> 盘点员：p2-inventory-server · 2026-12-17
> 对象：`/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-novel-workbench`（v3.4.2，package.json:3）
> 对照面：`/Users/wingzb/deepseek-harness/content-company`（main=2da01aa）
> 方式：只读盘点，未改任何代码、未做 git 操作。所有论断带 文件:行号。

---

## 〇、总量与结构

服务端源码共 23 个 js 文件（约 12.9k 行，不含 client.js 337KB）：

| 层 | 文件（行数） | 合计 |
|---|---|---|
| 入口 | lib/index.js（163） | 163 |
| 服务端 | lib/server/api.js（5214）、context.js（233）、novel-learn.js（322）、pack-assemble.js（317）、novel-import.js（258）、summary.js（201）、distill.js（186）、cross-learn.js（154）、work-create.js（120） | 7005 |
| core | pipeline.js（1023）、plot.js（1418）、ledger.js（715）、pack.js（521）、workspace.js（515）、annotate.js（374）、draft.js（377）、provenance.js（349）、rules.js（210）、text.js（215）、llm.js（124）、detail.js（70） | 6311 |

**架构关键点：只有一个 HTTP 端点。** `POST /novel-studio/api/`（lib/index.js:14, 88-123），请求体 `{ a: '模块.动作', ...参数 }` 分发到 `createApi()` 返回对象的方法（index.js:113-116）。仅接受回环地址（index.js:97-101），请求体上限 8MB（index.js:135）。共 **105 个动作**，全部列在 api.js:5109-5213 的返回对象里。

⇒ 对 P2 的含义：内收时不需要搬「路由表」，只需要搬**动作函数**；content-company 侧已有同构机制（index.js:824-847 `route()` + `ctx.connection.fetch.register`，31 条 `/api/content-company/*` 路由），把动作挂进去即可，形态几乎一致。

---

## 一、API 面清单（105 动作，按四簇归类）

路由形态统一为 `POST /novel-studio/api/` + `a=<动作名>`，下表「动作」即 `body.a` 值；行号均指 lib/server/api.js 内函数定义处（动作→方法映射表在 api.js:5109-5213）。

### 1.1 章节看板（26 动作）

| 动作 | 行号 | 用途 |
|---|---|---|
| state | 197 | 全页聚合：章节清单＋字数＋偏好档案＋类型（看板主数据源） |
| chapter.get / chapter.save / chapter.delete | 275 / 293 / 312 | 单章正文读取 / 保存（带备份）/ 删除（进回收站） |
| setup.get / setup.save / setup.reset | 1070 / 1079 / 1094 | 本章任务（章节设定/第N章.md）读写与重置模板 |
| newchapter.status | 1360 | 开新章前置状态（上一章是否存在等） |
| newchapter.directions | 1380 | LLM 生成 N 个写法方向（候选稿抽卡的起点） |
| newchapter.brief | 1431 | 开新章简报（前情+细纲取材汇总） |
| newchapter.setupDraft | 1629 | LLM 起草本章任务 |
| newchapter.nextMoves | 1796 | LLM 给「下一步建议」 |
| newchapter.draft | 1924 | LLM 写单篇候选稿（见写作包） |
| summary.missing / summary.get / summary.save | 2062 / 2077 / 2089 | 剧情总结缺失清单 / 读 / 写（剧情/第N章 剧情总结.md，路径常量 1977） |
| summary.fillHead / summary.headsMissing / summary.generate | 2137 / 2213 / 2232 | 总结 YAML 头部（chapter/characters/location/planted/paid）补全 / 缺头清单 / LLM 生成整篇总结 |
| people.index | 1984 | 人物索引（从人物/ 与总结别称聚合） |
| people.suggestAliases / people.setAliases | 2699 / 3104 | 别称投票建议 / 写回 |
| people.cardDraft / people.fieldGuess / people.cardSave | 2817 / 2972 / 3078 | LLM 起人物卡 / 猜单字段 / 保存人物卡 json |
| consistency.check | 2274 | 连续性体检（人物口径/伏笔跨章一致性，LLM） |
| plot.analysis | 2410 | 情节体检（张力曲线/伏笔欠账，core/plot.js 纯函数＋LLM） |
| config.save | 5095 | 插件配置保存（字号/缩放/候选目录等，schema 在 index.js:17-33） |

### 1.2 候选稿抽卡（22 动作）

| 动作 | 行号 | 用途 |
|---|---|---|
| drafts.list | 340 | 候选稿目录树（含标注 marks / 取用 picks 汇总，marksPathOf:81、picksPathOf:102） |
| draft.read | 372 | 读单篇候选稿并按空行分段 |
| draft.mark | 401 | 标段落好/坏＋一句取用原因（写 marks.json） |
| draft.pick / draft.pickAll | 440 / 482 | 勾选段落进合稿清单 / 全选（写 picks.json） |
| draft.merge | 514 | 确定性合稿：只拼选中段落，跨稿缺口明写〔此处需过渡〕（core/draft.js:285 mergeSelection） |
| drafts.delete | 560 | 删候选稿（进回收站） |
| trash.list / trash.read / trash.restore / trash.purge / trash.purgeAll | 619 / 671 / 682 / 724 / 771 | 回收站（候选稿＋设定文件两域） |
| trash.restoreFile / trash.purgeFile | 736 / 756 | 设定文件回收站恢复 / 清 |
| distill.pending / distill.run / distill.apply | 2549 / 2567 / 2626 | 待提炼标注统计 → LLM 压成写作规律（不落盘）→ 勾选采纳写入偏好档案 |
| profile.get / profile.save / profile.append / profile.clear | 806 / 814 / 849 / 880 | 作者偏好档案.md 读写（绑类型时落用户级类型库，context.js:151-155） |
| types.list / create / bind / saveAs / delete | 910 / 925 / 938 / 960 / 972 | 用户级类型库（~/.dsh/novel-studio-types/，context.js:34-42） |
| types.trashList / trashRestore / trashPurge / trashPurgeAll | 989 / 1008 / 1021 / 1029 | 类型库回收站 |
| pack.preview | 1331 | 预览本章写作包（⑪ 节，见 §三） |

### 1.3 成品书库（33 动作）

| 动作 | 行号 | 用途 |
|---|---|---|
| work.create / work.init | 3272 / 3281 | 按路径建作品目录 / 初始化骨架（server/work-create.js：正文/剧情/人物/设定 四子目录＋大纲模板） |
| dir.list / dir.discover / dir.browse / dir.candidateOf | 3283 / 3344 / 4941 / 4212 | 目录浏览（系统选目录对话框 spawn）/ 探测作品根 / 浏览 / 推导候选稿落点 |
| files.list / files.checklist / files.dirs | 3439 / 3451 / 3860 | 设定文件清单 / 缺失核对单（CHECK_SPEC:3140）/ 目录树 |
| file.read / file.save / file.create / file.delete / file.append | 3600 / 3804 / 3845 / 3890 / 3926 | 设定文件读写增删改（保存带备份） |
| file.classify / files.scan / files.bind / files.move | 3971 / 4055 / 4153 / 4178 | LLM 文件归类 / 扫未归属文件 / 绑到清单项（文件归属.json:2645）/ 移动 |
| book.switch | 4246 | 切换当前作品（probeDir 校验→saveConfig projectDir＋推导下一章候选目录） |
| learn.import / learn.uploadBegin / learn.uploadChunk / learn.uploadFinish | 4328 / 4355 / 4368 / 4383 | 成品书入库（≤40MB）/ 大文件分片上传三段 |
| learn.scan / learn.digest / learn.summarize | 4404 / 4475 / 4503 | 两阶段提炼：粗扫挑块 → 精读 → 出报告（novel-learn.js 提示词） |
| learn.runAll | 4553 | 一键编排（≤12 本，断点续跑：以 scan-progress.json 为准，4578-4586） |
| learn.setMeta / learn.get / learn.list / learn.delete | 4695 / 4858 / 4821 / 4887 | 任务元信息 / 读报告 / 列表 / 删任务 |
| learn.crossAnalyze / learn.crossList / learn.crossGet | 4720 / 4789 / 4812 | 跨书分析（5 维度，cross-learn.js:DIMS:14-20） |
| rules.get / save / reset / delete / restore / purge / purgeAll | 5036 / 5083 / 5089 / 5053 / 5061 / 5069 / 5077 | 指令.json 硬约束（core/rules.js，必读/禁写两侧） |
| path.reveal | 5007 | 在系统文件管理器定位文件（spawn open/explorer/xdg-open） |

### 1.4 插图链（3 动作）

| 动作 | 行号 | 用途 |
|---|---|---|
| portraits.list | 3698 | 列角色卡「立绘」字段点到的图（dataUrl 内联返回） |
| portraits.add | 3719 | 给角色卡挂图（图存卡片同目录 立绘/ 子目录，卡片带备份改写，portraitWriteCard:3658） |
| portraits.remove | 3770 | 摘图（字段与文件分别清） |

关联约定：角色卡 = 作品目录内 .json（cardTargetOf:3630 校验路径穿越）；卡片「立绘」字段以；分隔文件名（portraitFieldParts:3692）；图在 `角色卡同目录/立绘/`（portraitDirOf:3643）。

### 1.5 其他 / 跨簇共用

- `files.*`/`file.*`/`dir.*` 既是成品书库入口，也是章节看板「设定文件核对单」的底座（files.checklist 被看板消费）。
- `book.switch`/`dir.candidateOf` 为抽卡落点服务，但入口在书库侧。
- 无 annotation/批注类动作：**core/annotate.js（374 行）在 v3.4.2 未接线**——api.js 无引用、client.js 无引用（grep 验证为 0），workspace.js:367 的 `annotationsFor` 注入点无人调用。属死代码/预留。

---

## 二、数据模型

### 2.1 workbench：全文件系统、无 DB、单作品视角

**作品根**由配置探测：`cfg().projectDir` 显式给定，否则从 `candidateDir` 向上 `W.detectProject` 打分（context.js:98-121，workspace.js:102）。**全局只有一个当前作品**（cx.requireProject，context.js:128-132；book.switch 切换，api.js:4246）。

每作品状态目录 `.dsh-novel-studio/`（context.js:23；旧名 `.dsh-novel-craft` 自动沿用，context.js:83-90）：

| 路径 | 内容 | 证据 |
|---|---|---|
| 候选稿/第N章/第N章-A-名称.txt | 候选稿 | api.js:337-338、core/draft.js:46-48 |
| 候选稿/第N章/…/marks.json、picks.json | 段落好坏标注、取用清单 | api.js:81、102 |
| 作者偏好档案.md | 口味规律（唯一口味输入） | context.js:27、pipeline.js:16-18 |
| 书配置.json | 绑定的类型等 | context.js:28、138-148 |
| 回收站/{候选稿,设定文件} | 两域回收站 | context.js:29-31、api.js:632 |
| 章节设定/第N章.md | 本章任务 | api.js:1047 |
| 章节（正文）/*.txt | 正文（第N章命名识别） | pipeline.js:35、workspace.js chapterFilesOf |
| 剧情/第N章 剧情总结.md | 总结（YAML 头 6 行给机器） | api.js:1977、summary.js:3-16 |
| 人物/*.json | 人物卡（含「立绘」字段） | api.js:3630、3692 |
| 立绘/（卡片同目录） | 插图 | api.js:3643 |
| 写作包/ | 包落盘 | workspace.js:33、pack.js:60 |
| 批注/第N章.json | 批注（**未接线**） | workspace.js:32,56 |
| distill.json、文件归属.json、备份/、微调/原稿备份 | 提炼状态、文件归属、各类备份 | api.js:2514-2515、2645-2646、3658-3665、workspace.js:68 |

**用户级**（跨作品）：`~/.dsh/novel-learn/<taskId>/`（成品书库：全书.txt、meta.json、chunks.json、块/N.txt、scan.json、scan-progress.json、digest.json、报告.md，api.js:4283-4289、4294-4322、4566-4586）；`~/.dsh/novel-studio-types/<类型>/作者偏好档案.md`（类型库，context.js:34-42）。

**关联方式**：作品→章节靠文件名「第N章」扫描（workspace.js:370-440 readWorkspace 组装 chapter 行：title/chars/segments/summary/comment/run/marks/pack/tension/status）；章节→候选稿靠目录名；候选稿→标注靠 marks.json/picks.json 的段落序号；人物→插图靠卡片字段。

### 2.2 content-company 对照

存储是宿主 kv（unit `content_company`，version 1，12 表，lib/store.js:8-15）；works/stage_log/handoffs 唯一事实源（docs/PLAN-ONE-PLUGIN.md §八-6）。works 行形状 `{id, name, line, projectDir, createdAt, stage, updatedAt}`（index.js:1500-1505、575-577）；中文作品名走 safeKey base64url（store.js:111-114）。**works 行已有 `projectDir` 字段**（index.js:1502）——这是与 workbench「作品根」现成的对接点。

### 2.3 逐项对照

| 维度 | workbench | content-company | 判定 |
|---|---|---|---|
| 作品 | 目录探测出的单一 projectDir | works 表多作品行，含 projectDir | **缺口最大处**：workbench 全局单作品，内收必须改成「按 works 行定位 projectDir」，cx.requireProject 语义重写 |
| 章节 | 文件系统扫描（第N章命名） | 无章节表；stage_log 按 (work, unit) 记账 | 可保留文件扫描为事实源，看板聚合层新增（或落 tasks 表） |
| 候选稿/标注/取用 | 文件＋两个 json | 无对应表 | 需新增（建议落文件保持「人可读」口径，store.js:4） |
| 偏好档案/类型库 | 作品级 md＋用户级目录 | 无 | 可沿用文件形态；类型库用户级目录可原样保留 |
| 成品书库 | ~/.dsh/novel-learn 用户级 | 无 | 可原样保留（与 works 无关，天然跨作品） |
| 插图 | 人物卡 json＋立绘/ | tools.js:46 已有 `ILLUSTRATION = { line:'novel', stage:'assets', afterStage:'qc' }` 阶段常量 | 阶段挂钩已预留，数据层薄，直接内收 |
| 命名冲突 | 「作品」=目录；projectDir | 「作品」=works.id（作品名）；projectDir 是作品的一个属性 | 内收时统一：works 行为身份，projectDir 为落盘根；避免再引入「当前作品」全局态 |
| 台账 | ledger.js 解析 设定/道具与增益台账.md | stage_log/handoffs 表 | 语义不同（作品内道具台账 vs 公司阶段流水），**不合并**，命名上注意区分 |

---

## 三、core 模块职责（draft/text/pipeline/detail 为主）

| 模块 | 职责 | 依赖 | 判定 |
|---|---|---|---|
| **text.js**（215） | 共享文本/安全 IO 工具：splitSegments/charCount/clip/readTextSafe/readJsonSafe/writeAtomic/enqueueWrite/chapterNumberOf/cnNumber | 仅 node:fs/path | **纯逻辑，整体可搬** |
| **draft.js**（377） | 候选稿全流程纯逻辑：方向提示词（:52）、宽容解析（:117）、单篇提示词＋否决清单尾部提醒（:154,199）、正文轻整理（:244）、确定性合稿 mergeSelection（:285）、合并记录文档（:311）、定稿规范化 normalizeChapterText（:347） | 仅 text.js 的 clip（:17） | **纯逻辑，整体可搬** |
| **detail.js**（70） | 细纲取材：从 细纲/ 按「第N章」标题切小节（readDetailFor，:23），写作包⑧节与开新章简报共用 | node:fs/path | **纯逻辑，整体可搬** |
| **pipeline.js**（1023） | 七阶段流水线（STAGE_IDS :30）＋产物文件门禁（stageStatus :858，error 拦/warn 不拦，:11-13）＋阶段提示词（stagePrompt :993）。头注明示「刻意不 import 任何兄弟模块，自包含可单测」（:22-24） | 仅 node:fs/path | **纯逻辑，整体可搬**（注意与 content-company lib/pipeline.js:117 是不同物，后者是公司流水线锁链） |
| workspace.js（515） | 作品根探测（detectProject :102）、章节扫描聚合（readWorkspace :370）、人物读取（readPeople :248）、路径约定 | 仅 node 内置 | 可搬，但 detectProject 的「打分探测」在 company 侧应让位于 works.projectDir |
| pack.js（521） | 写作包组装 buildPack（:187）：①本章任务②偏好③上一章结尾④前情⑤人物⑥台账⑦情节约点⑧细纲⑨设定口径⑩伏笔⑪写作要求（:291-301），总量硬顶 15000 字（:42） | text.js、workspace.js | 可搬（输入由调用方喂） |
| plot.js（1418） | 情节体检纯函数：parseOutline/parseSummaries/estimateTension/foreshadowDebts/detectPlotIssues/chapterBrief（:290-1257） | 仅 node:fs | 可搬 |
| ledger.js（715） | 作品内道具台账解析（parseLedger :127、ledgerCheck :570） | 仅 node:fs | 可搬 |
| rules.js（210） | 指令.json 硬约束（DEFAULT_RULES :34、rulesBlock :190） | 仅 node:fs | 可搬 |
| provenance.js（349） | 规则溯源（规则↔证据摘录的映射，attachProvenance :92） | text.js、workspace.js | 可搬（随 rules 一起收） |
| **annotate.js**（374） | 批注式微调（标注→修订清单→校验），**v3.4.2 未接线**（§1.5） | text.js、workspace.js | 死代码，**不建议收**（除非 P2 顺带启用批注 UI） |
| **llm.js**（124） | 模型调用：loadLlmModule 动态 import @deepseek-ai/dsh-llm（:33）、resolveRoute(ctx)（:44）、callModel（:67） | 宿主服务 | **绑宿主，须重写**为 company 的模型通道 |

依赖方向总结：core 内部只有 `X → text.js`（及 pack/provenance/annotate → workspace.js）单向依赖，无环（text.js:5-8 头注明示此约定）；**core 层零宿主绑定**，唯一例外是 llm.js。宿主绑定全部集中在 api.js 的 action 层与 index.js 的 webServer 挂载。

---

## 四、四簇逐簇分析

### 4.1 章节看板
- **入口**：state（:197）聚合 → chapter.*（:275-336）正文读写 → setup.*（:1070-1116）本章任务 → summary.*（:2062-2273）剧情总结 → people.*（:1984、2699-3139）人物卡 → consistency.check（:2274）/plot.analysis（:2410）体检。
- **数据流**：config→cx 探测作品根→W.readWorkspace 扫 正文/剧情/评论→chapter 行（含 summary/run/marks/pack/tension，workspace.js:390-440）→看板。
- **写操作**：chapter.save 写正文（带备份，:293）；summary.save/generate 写 剧情/*.md 含 YAML 头（summary.js:3-16）；people.cardSave 写人物 json；全部经 ensureProject＋路径校验。
- **耦合点**：① 与抽卡簇共用写作包（packFor :1174 → PIPE/pack）；② summary 是写作包④节前情与 consistency.check 的输入（pack.js:242、api.js:2274+）；③ people 别称识别被 summary 头部解析复用（api.js:2664-2698）。

### 4.2 候选稿抽卡
- **入口**：newchapter.directions（:1380）→ newchapter.draft 逐篇（:1924）→ drafts.mark/pick（:401/:440）→ draft.merge（:514）→ chapter.save 落正文 → distill.*（:2549-2644）把好坏标注压成规律进偏好档案。
- **数据流**：写作包（pack.js buildPack ①-⑪，15000 字硬顶）是唯一口味＋前情输入（draft.js:13-15 头注）；方向生成与单篇生成各一次 LLM 调用；合稿是**确定性**的——只拼选中段落、缺口明写标记、绝不让模型补写（draft.js:285-308）。
- **写操作**：候选稿 txt、marks.json/picks.json、回收站、偏好档案（distill.apply → mergeRulesIntoProfile，api.js:2626-2640）、类型库。
- **耦合点**：① 偏好档案被看板簇的 generation 提示词与写作包②节消费（跨簇核心资产）；② types 用户级目录跨作品共享；③ LLM 调用点 15 处全走 modelRoute（:1348-1358）→ hostCtx.get('llm')，是抽卡簇唯一宿主绑定点。

### 4.3 成品书库
- **入口**：learn.import/upload*（:4328-4403）入库 → learn.scan/digest/summarize（:4404-4552）→ learn.runAll 断点续跑编排（:4553）→ learn.crossAnalyze（:4720）跨书 → 产物经 distill/rules 反哺写作偏好。
- **数据流**：上传 buffer → readNovelFile 解 docx/epub/txt（novel-import.js 零依赖自解 zip，:1-5）→ chunkNovel 默认 8000 字/块（:4299）→ 每块落 块/N.txt → 两阶段提炼（粗扫挑块＋精读，novel-learn.js:1-6：「20 万字塞给模型只记头尾」）→ 报告.md → 跨书 5 维对比（cross-learn.js:14-20，「走报告不重读原文」，:7-9）。
- **写操作**：全部落用户级 `~/.dsh/novel-learn/<taskId>/`（api.js:4283-4289），**与作品目录无关**；文件归属.json 落作品状态目录（:2645）。
- **耦合点**：① 与其余三簇解耦最好（用户级存储）；② files.*/dir.* 文件管理底座同时服务看板簇的设定文件核对单（CHECK_SPEC :3140）；③ 学习产出最终流向偏好档案/规则（mergeRulesIntoProfile）。

### 4.4 插图链
- **入口**：portraits.list/add/remove（:3698/:3719/:3770）。
- **数据流**：角色卡 json（作品目录内，cardTargetOf :3630 挡路径穿越）→「立绘」字段（；分隔文件名，:3692）→ 卡片同目录 立绘/ 子目录取图（:3643）→ base64 dataUrl 内联返回（:3684）。
- **写操作**：挂图写图片文件＋卡片 json 改写（先备份到 状态目录/备份/，再串行写，:3658-3665）。
- **耦合点**：**最薄的一簇**——只依赖作品根与人物卡，与其余三簇零数据耦合。content-company 侧已预留阶段挂钩 `ILLUSTRATION`（lib/tools.js:46，novel 线 assets 段 qc 后）。P2 内收成本最低，建议首做。

---

## 五、内联重写 vs 复用判据（行号证据）

### 5.1 纯逻辑、可近乎原样内联（约 5.4k 行）
| 内容 | 行数 | 证据 |
|---|---|---|
| core/text.js 全部 | 215 | 仅 node:fs/path 依赖（text.js:12-14） |
| core/draft.js 全部 | 377 | 仅 import clip（draft.js:17） |
| core/detail.js 全部 | 70 | 仅 fs/path（detail.js:12-14） |
| core/pipeline.js 全部 | 1023 | 头注自证自包含（pipeline.js:22-24） |
| core/plot.js 纯函数群 | ~900 | parseOutline 等只收 input 对象（plot.js:290-1257） |
| core/pack.js 组装逻辑 | 521 | 输入由调用方喂（pack.js:187） |
| server/novel-import.js | 258 | 零依赖自解 zip（novel-import.js:1-5） |
| server/novel-learn.js、cross-learn.js、distill.js、summary.js 的提示词＋解析部分 | ~600 | cross-learn.js:11 自证「不做 I/O，只拼输入解析输出」 |
| server/pack-assemble.js | 317 | 纯组装策略（PACK_POLICY :14-30） |

### 5.2 绑死 workbench 宿主设施、必须重写
| 内容 | 位置 | 绑什么 |
|---|---|---|
| createApi 的 action 外壳 | api.js:191 起全部 | ensureProject→cx 单作品模型（context.js:128-132）；enqueueWrite 串行写（api.js:60-75） |
| modelRoute / 15 处 callModel | api.js:1348-1358（hostCtx.get('llm') :1350）；调用点 :1396,1754,1890,1947,2247,2581,2918,3060,3977,4108,4427,4486,4518,4751 | 宿主 `@deepseek-ai/dsh-llm` 服务（llm.js:33 动态 import） |
| context.js 配置层 | context.js:68-132 | 宿主 settings/configEditor 服务（index.js:61-79 双版本兼容逻辑） |
| dir.browse / path.reveal | api.js:4910-5035 | spawn 系统选目录对话框/explorer（桌面环境绑定，web 面板场景应改为 company 的 works.projectDir 选择） |
| 单端点注册＋loopback 校验 | index.js:88-123 | webServer.register（company 已有同构 route() 机制，index.js:824-847） |
| 全局单作品状态 | context.js:70 projectCache、book.switch :4246 | company 多作品模型，必须改为按 works 行解析 projectDir |

**初步判据**：core 层（除 annotate/llm）＋四个提示词/解析模块 ≈ 5.4k 行可整体内联；api.js 的 action 层（约 3k 行）是「薄胶水」，建议**按 company 的 handler 形态重写**而不是逐函数搬——因为每个 action 都要把「单作品 cx」换成「works 行→projectDir」，重写比改造省事且更干净。

---

## 六、学习类模块：P2 该不该一并内收

| 模块 | 能力 | 建议 | 理由 |
|---|---|---|---|
| distill.js（186） | 好坏标注→写作规律 | **必须收** | 是抽卡簇闭环的最后一环（偏好档案源头，distill.js:3） |
| summary.js（201） | 剧情总结提示词＋YAML 头解析 | **必须收** | 章节看板核心资产，且是写作包④节与连续性体检的输入 |
| pack-assemble.js（317） | 写作包组装策略 | **必须收** | 抽卡生成的唯一输入源（api.js:1174 packFor） |
| novel-import.js（258） | 成品书解析 | **收**（随书库） | 零依赖、纯函数，成本极低 |
| novel-learn.js（322） | 单本书两阶段提炼 | **收，但编排缓行** | 单本 pipeline 价值明确；每本 40-80 次模型调用（cross-learn.js:7-8），建议 P2 只收存储＋展示＋单步触发，runAll 全自动编排延后 |
| cross-learn.js（154） | 跨书 5 维分析 | **建议缓收（P3）** | 依赖多本书各自出报告后才有效；且产出消费路径（反哺偏好）与 distill 重叠，先把 distill 闭环跑通再上跨书 |
| context.js（233） | 项目识别/路径约定/配置 | **重写** | 路径约定（STATE_DIR/PROFILE_FILE 等常量）照抄，宿主绑定部分按 §5.2 重写 |
| work-create.js（120） | 新作品骨架 | **合并进 works/create** | company 已有 /api/content-company/works/create（index.js:1490），把四子目录骨架（work-create.js SUBS）作为 projectDir 初始化选项 |
| core/annotate.js（374） | 批注式微调 | **不收**（死代码） | v3.4.2 无 API 无 client 引用（§1.5）；除非 P2 决定启用批注 UI |

---

## 七、风险与坑（盘点中发现，实施前必读）

1. **单作品全局态是最大架构差异**：workbench 一切动作默认「当前作品」（cx.requireProject），company 是多作品表。内收后所有动作签名要带 work 参数。
2. **用户级目录两处**：novel-learn（~/.dsh/novel-learn）与 types（~/.dsh/novel-studio-types）跨作品共享，与 company「不往 ~/.dsh/ 写自定义记忆文件」口径（store.js:4）有张力——建议作品级数据全部落 works.projectDir 下，用户级库保留但需在决策记录里明示豁免。
3. **LLM 通道**：15 处 callModel 要换成 company 的模型设施；resolveRoute 的 provider/model 配置（index.js:27-28 distillProvider/distillModel）需要对应物。
4. **写作包 15000 字硬顶**（pack.js:42）与分节配额是作者实测调出来的参数（pack-assemble.js:1-12），内收时**不要顺手改**。
5. **合稿确定性原则**（draft.js:15、285-288）：缺口明写标记、绝不模型补写——这是产品立场，重写时保留。
6. **旧目录兼容**：.dsh-novel-craft → .dsh-novel-studio 改名兼容（context.js:83-90）；若有存量用户作品，内收版要保留同款探测。
7. **回收站两域**（候选稿＋设定文件，context.js:29-31）与备份目录（api.js:3658）是「删除不真删」的安全网，内收时别丢。
8. **pipeline.js 同名陷阱**：workbench core/pipeline.js（小说七阶段）与 company lib/pipeline.js（公司流水线锁链）同名不同物，内收时建议改名（如 novel-stages.js）避免 import 混淆。

---

*报告完。盘点过程未修改任何源码、未执行 git 操作。*