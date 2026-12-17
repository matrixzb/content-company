# 阶段映射表（stage-map）

内容公司插件的阶段状态 = 各插件阶段机的**镜像 + 门禁**，不是新造的机器。本表是唯一对齐口径：公司侧只回答三件事——「读到哪一步了 / 缺什么前置 / 这一步能不能自动走」。

- 公司侧九段来自 `docs/design.md:36-38`（MVP 阶段表）。
- 所有外部枚举均为 grep/read 实测，绝对路径 + 行号。下文 `PKG` = `/Users/wingzb/.dsh/profiles/desktop/node_modules`。
- 术语：**自动推进** = 插件自己按事件抬阶段；**软闸** = 缺前置会被拒，但可带用户原话 override 留痕；**人工闸** = 绝不代按（见第二节）。

---

## 一 主表：公司九段 ↔ 画布十态 ↔ 网文线状态 ↔ 豆包 Gate

| 公司侧阶段 | 画布对应态 | 网文线对应态（conductor RUN_STATES / beat TASK_STATE / workbench STAGE_IDS） | 豆包 Gate | 自动 / 人工 | 谁推进（工具或事件） | 门禁缺失时怎么报（缺什么前置） |
|---|---|---|---|---|---|---|
| **brief 立项** | `brief`（`PKG/@ninkch/dsh-infinite-canvas/production.js:27`） | beat `created`（`PKG/dsh-novel-beat/lib/schema.js:76`）；workbench `idea`（`PKG/dsh-novel-workbench/lib/core/pipeline.js:30`）；conductor 无 run | 创意闸 `doubao_idea_submit`：本人原话 ≥600 字，整理后与原文差异 >10% 判代写（`PKG/dsh-doubao-video/lib/index.mjs:1996,2000,2005,2018`） | **人工闸**（创意只能由人给；豆包有 drift 校验） | 画布 `canvas_auto_start`（`index.js:6652`）；公司侧写 `works` 表，不改插件状态 | 画布自动创作开关未开 → `autoDisabled()` 分支（`index.js:5489` `autoEnabled()`）；豆包原话不足 600 字 / drift 过高直接拒 |
| **bible 设定集** | `bible`（`production.js:27`；bible 字段有内容即抬态 `production.js:100-106`） | workbench `setting`/`cast`（`pipeline.js:30`）；image 锚点 draft→confirmed→locked（无阶段枚举） | **G0 风格锁**：写脚本前锁 artStyle/palette/material/lens/forbidden（`lib/index.mjs:3007`），硬前置 `E_NO_STYLE_LOCK`（`lib/index.mjs:795`） | 自动推进（按文档内容推断）+ **软闸 G1** | 画布 `canvas_update_bible` → `inferStage`/`noteStage`；公司只镜像 `project.json.bible` | `gateBible` 返回 `{ok:false,code:'G1',missing:[…]}`（`production.js:343-349`）；建分镜/视频节点时校验（`index.js:3040`），越闸须 `recordOverride('G1', 用户原话)`（`index.js:3044`；函数定义 `production.js:174-184`） |
| **script 剧本** | `script`（`production.js:27`；有 script 节点即抬 `production.js:102`） | beat 决策链 `proposed→asked→answered→committed`（+superseded/cancelled，`schema.js:33-40`），**OPEN 未清空不得写正文**（`schema.js:43-47`）；conductor `preflighting→awaiting_author`（`PKG/dsh-novel-conductor/lib/consts.js:44-45`）；workbench `outline` | **G1 脚本**（段时长 / 每段 ≥3 分镜 / 12 字段 / 无占位 / 表情细节≠感情细节 / 有台词不铺旁白 / 相邻段不逐字重复，`lib/index.mjs:3008`）+ 脚本可见闸 `doubao_script_review` 4 位确认码（`lib/index.mjs:1702,1718-1724`） | **人工闸**（beat `awaiting_author` 需作者作答；豆包脚本需人回「看过 XXXX」） | 画布 `canvas_auto_start` 的编剧链 → `canvas_run_node`(script)；网文侧 `beat_plan`/`beat_decide`；公司出 brief + handoff | 豆包 `!project.scriptReviewedAt` ⇒ `doubao_shot_check` 拒绝（`lib/index.mjs:1070`；`DOUBAO_SKIP_SCRIPT_REVIEW=1` 可跳，公司侧不得设）；beat 本章 open 决策计数 >0（`PKG/dsh-novel-beat/index.js:227,255`）；workbench `outline/chapter/revise` 无偏好档案不开工（`pipeline.js:85-86 PROFILE_STAGES`） |
| **draft(章)** 正文 / 成片素材产出 | `storyboard` → `shots_ready`（`production.js:27`）+ `generating`（付费段执行中） | beat `writing→segment_committed`（`schema.js:79-81`）；conductor `writing→segmenting`（`consts.js:46-47`）；workbench `chapter` | **G2 角色卡 / G3 场景卡 / G4 生成前 / G4.5 审计 / G4.6 确认**（`lib/index.mjs:3009-3013`） | **人工闸**（豆包 G4.6 `confirmText`；画布付费批准令牌）＋画布 G2 为软闸 | 画布 `canvas_update_node(shots)` → `gateStoryboard`（`index.js:2698-2705`）；全部表过 G2 才抬 `shots_ready`（`production.js:106`）；网文侧 `beat_segment` 提交段落 | 画布 G2 fails（缺景别词 / 无大特写 / 连续三镜同运动，`production.js:356-391`，`code:'G2'`）；豆包无 `auditHash` ⇒ `generate_confirm` 拒（`lib/index.mjs:1367`），hash 不匹配拒（`:1378`）；画布无有效批准 ⇒ `canvas_auto_generate` 拒（`index.js:4725`）；阶段越序缺 `shots_ready`（`production.js:395-402`；`index.js:3060` 报「阶段越序」） |
| **verify 校验** | **无对应态**（画布把校验压进 G2/G3/G4，见 C1） | beat `verifying`（`schema.js:82`）；conductor `verifying`（`consts.js:48`）靠同 session 工具收据判定：`beat_verify` 缺收据 → `{code:'missing-receipt'}`（`PKG/dsh-novel-conductor/lib/run-machine.js:590-591`）；`voice_check` 失败 `tool-failed`/`verify-failed`（`:605-621`）；`fic_check`（`:627-628`） | **G5 片段登记**：时长合规、尾帧取在段末、确认→登记落在 `genMinMinutes–genMaxMinutes` 窗口内，超时作废（`lib/index.mjs:3014`） | **自动推进**（靠收据 / 状态差分），但收据缺失即卡 | conductor `cue_step` 按收据抬态（能力矩阵 `CAPABILITIES=['beat','fanfic','fade','voice']`，`consts.js:60`）；画布无此步 | 网文：`missing-receipt` = 该能力没跑过（派进 subagent 换 session 就收不到，见 C7）；豆包：登记超窗 → 判不正常作废重来 |
| **qc 质检** | `qc`（`production.js:27`） | workbench `revise`（`pipeline.js:30`）；fade `memo_check`→`memo_consolidate` 两级；conductor `digesting→closing`（`consts.js:49-50`） | **G6 重试上限**：同一闸门最多 `maxAttempts` 次，第 N+1 次必须本人确认 → 转人工（`lib/index.mjs:3015`） | **人工闸**（超限后必须本人确认；注意 G6 不是质检，见 C9） | 画布 `canvas_production_status` 汇报缺口（`index.js:6545`）；`canvas_production_advance` 仅在用户明确要求跳步/返工时用，必带 `reason`（`index.js:6583-6598`） | 豆包 `attempts{}` 计数超限；画布 `production_status` 的 blockers/缺失清单；公司侧不得自行 advance 绕过（回退会下调基线 `production.js:156-170`） |
| **assets 参考图** | `assets`（`production.js:27`，**在 bible 之后、script 之前**，与 C2 冲突） | image 锚点 draft→confirmed→locked（锁定值改写需 `unlock`/`force`）；beat 场景/实体登记 | **G2 角色卡**（名字须在脚本里、`kind=reference`、有文件/外貌/服装；设定卡不得当参考图，`lib/index.mjs:3009`）+ **G3 场景卡**（名字不带景别、画面里没人，`lib/index.mjs:3010`） | **人工闸**（外部图需本人 `confirmText` 含「确定用外部图」+ source 溯源，`lib/index.mjs:945-948`）+ 体量体检拒占位图 | 豆包 `doubao_role_register`（`lib/index.mjs:927`）/`doubao_scene_register`（`:1001`）；画布按 image 节点有 assetId 抬 `assets`（`production.js:100`） | 豆包 G2/G3 打回；画布 `gateOneVideoPerStoryboard` `code:'G3'`（`production.js:417-428`）、`gateShotNodeName` `code:'G4'`（逐镜命名节点 = 走错路，`production.js:405-416`） |
| **post 后期** | `post`（`production.js:27`） | 无（网文线不管后期） | 声音方案必须人工：`doubao_audio_confirm` 需 `confirmText` 含「确定使用豆包原声」/「确定使用后期配音」（`lib/index.mjs:2412-2429`）；未定则 `doubao_dub`/字幕拒绝（`:2329,:2474`） | **人工闸**（声音方案不能由 AI 自选） | `dsh-ffmpeg`（无闸门纯函数）+ 豆包 `doubao_concat/subtitle/dub/audio_balance`；公司只搬路径 | 缺声音方案 → 明确报「还没确定这一集用哪种声音」；缺片段登记（`clips{}`）⇒ 拼接缺段 |
| **publish 发布** | `delivered`（`production.js:27`） | 无 | 无（豆包线不管发布） | **人工闸**（默认 `mode=draft`、`visibility=private`；真发必须显式 `mode:"publish"`） | `douyin_upload`（`PKG/dsh-douyin-publish/lib/index.js:79`；默认值声明 `:31`，参数 `:102-103`） | 版式自检失败报 `layout-changed` 并点名缺哪个控件；平台未核对（小红书/X）直接拒绝 |

### 画布十态权威定义（备查）

- `PRODUCTION_STAGES = ['brief','bible','assets','script','storyboard','shots_ready','generating','qc','post','delivered']` — `/Users/wingzb/.dsh/profiles/desktop/node_modules/@ninkch/dsh-infinite-canvas/production.js:27`
- `PRODUCTION_STAGE_ZH`（立项 / 设定集 / 参考图 / 剧本 / 分镜 / 分镜定稿 / 生成中 / 质检 / 后期 / 已交付） — 同文件 `:28-31`
- `STAGE_INDEX`（顺序即优先级，index 越大越靠后） — 同文件 `:32`
- 推进方式：**默认自动推断** `inferStage`/`stageOf`（`:100-129`：bible 字段 / script 节点 / image assetId / 全部分镜表过 G2 → 抬态，见 `:100-106`）；**人工显式** `advance` 必须带 `reason`，缺则拒「缺少 reason：显式推进/回退必须说明原因（审计要求）」（`:156-170`）；审计 `history` 记 `by:'auto'|'user'`（`:145`、`:168`）；**override 留痕** `recordOverride(pid,cid,gate,quote)`（`:174-184`），gate 码写死在调用点（`index.js:2703,2705,2980,3015,3044,3056,3062`）。
- 画布闸门码：G1 设定集先行（`production.js:343-349`）、G2 分镜机械校验（`:356-391`）、G3 一表一视频（`:417-428`）、G4 禁逐镜节点命名（`:405-416`）、G5 删除类操作审计（`index.js:2980,3015`）、G6 阶段越序（`production.js:395-402`）。

---

## 二 人工闸清单（绝不代按）

公司侧只做「替人把前置准备好 + 把要说什么写清楚」，**不代人按**。逐项定位：

1. **豆包 G4.6 生成确认** — `doubao_generate_confirm`：`confirmText` 必须含「确定生成视频」，且 `auditHash` 必须等于 `pending.auditHash`。闸门入口 `/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-doubao-video/lib/index.mjs:1333-1340`；原话校验与拒绝文案 `:1346-1355`（`:1351` 点出缺的词）；无 auditHash 拒 `:1367`；hash 不符拒 `:1377-1381`；留痕写 `confirmText` `:1416`。批量例外：`doubao_batch_authorize` 需「确定连续生成」（`:1681-1693`），授权绑定脚本版本。
2. **豆包 CDP 页面侧生成** — 真正出片发生在豆包网页，额度与风控都在页面上：`doubao_browser_stage`（写草稿不发送）→ `doubao_browser_send`（`lib/index.mjs:2879`，需 `confirmText` + 匹配的 `auditHash`）。CDP 地址 `http://127.0.0.1:9333`（`dsh-doubao-video/lib/browser.mjs:24`，连接 `:112`）。验证码 / 风控只能人本人在浏览器里点。
3. **豆包脚本可见闸** — `doubao_script_review`（`lib/index.mjs:1702`）：需人回 4 位确认码「看过 XXXX」；源码注释记录了收紧原因——「agent 自己在 confirmText 里写'可以'就能过闸」（`:1716`），确认码逻辑 `:1722-1724`。公司侧不得设 `DOUBAO_SKIP_SCRIPT_REVIEW=1` 绕过（该闸的拒绝分支在 `:1070`）。
4. **豆包声音方案** — `doubao_audio_confirm` 必须人工原话「确定使用豆包原声」/「确定使用后期配音」（`lib/index.mjs:2412-2429`）；未确认时 `doubao_dub` 等拒绝（`:2329`、`:2474`）。
5. **豆包外部素材归属 / 换模型** — 外部参考图需「确定用外部图」+ source 溯源（`lib/index.mjs:945-948`）；换模型需 `confirmText` 同时含模型名与「确定使用」（`lib/index.mjs:1300-1312`）。
6. **画布付费批准令牌** — `approve(pid,cid,quoteId,confirm,price)`：quoteId 必须等于当前预算指纹（镜头/时长变了即失效，报「预算单已过期…请重新 autoQuote 并让用户复核」），`confirm` 必须带用户确认原话（缺则报「缺少 confirm：批准付费生成必须携带用户确认原话（审计要求）」）——`/Users/wingzb/.dsh/profiles/desktop/node_modules/@ninkch/dsh-infinite-canvas/production.js:310-325`（指纹 `:337`，校验 `approvalOf` `:329-334`）。`canvas_auto_generate` 无有效批准即拒（`index.js:4725`）。**对话侧没有 approve 工具**：`autoApprove` 只作为 method 存在于 `index.js:5488`，确认入口在画布 UI（`client.js:1568-1578`，「批准付费」按钮、「请输入确认原话（批准付费必须留痕）」`:1577`）。**结论：批准必须由人在画布页面上按，公司侧连代按的选项都没有。**
7. **画布显式改阶段** — `canvas_production_advance` 必带 `reason`（`index.js:6583-6598`；`production.js:156-170` 是它的底层 `advance`，缺 reason 直接拒，回退同时下调基线）。只在用户明确要求跳步或返工时用，日常推进是自动的。
8. **beat `awaiting_author`** — 需作者作答：`TASK_STATE.AWAITING_AUTHOR`（`/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-novel-beat/lib/schema.js:79`）；OPEN 决策未清空不得写正文（`schema.js:43-47`）；本章 open 计数在 `PKG/dsh-novel-beat/index.js:227,255`，含 `ANSWERED + pendingChoice`（改设定待确认，`:221-223`）与 `ANSWERED + pendingCustom`（作者自定义走向未补结构化 changes，`:224-226`）。作答凭据来源 `REQUEST_ORIGIN = author / model-relayed / legacy`（`schema.js:86-91`）——转述不等同作者本人。
9. **抖音 / B 站发布** — `douyin_upload` 默认 `mode=draft`、`visibility=private`，真发必须显式 `mode:"publish"`：`/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-douyin-publish/lib/index.js:31`（默认值刻意声明）、`:102-103`（参数）、`:79`（工具注册）；平台曲库由人挑（`pickMusic`，`:83`）。
10. **讯飞凭据** — `dsh-voice-engine` 本机凭据未配置；只能用户自己在「设置 → 声音引擎」填，不得让用户贴到对话里，也不得代填。
11. **workbench 偏好档案** — `outline/chapter/revise` 三阶段没有偏好档案就不开工（`/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-novel-workbench/lib/core/pipeline.js:85-86`，`PROFILE_STAGES`）；档案属用户资料，不由公司生成。

---

## 三 映射不上的地方（如实列出，不硬凑）

**C1 画布没有 verify 态，网文线的 verify 与画布闸门不同层。**
画布一致性全部压进闸门（G1 设定集先行 / G2 分镜机械校验 / G3 一表一视频 / G4 禁逐镜节点），十态里没有 `verify`；公司 `verify` 段在视频线只能镜像豆包 G5 片段登记 + 画布 `production_status` 的 warnings，无法映射到画布某个态。网文 `verifying` 是 beat 任务态 + conductor 收据判定（`schema.js:82`；`run-machine.js:590-634`），与画布 G2 那种「当场机械校验」不是同一件事。

**C2 段序冲突：画布 `assets` 在 `script` 之前，公司把它排在 `qc` 之后。**
画布十态是 `brief,bible,assets,script,storyboard,…`（`production.js:27`）——参考图先于剧本，因为一致性靠参考图资产（`gateShotNodeName` 的注释正是这个逻辑，`production.js:405-416`）。公司 design.md 九段把 `assets` 排在 `verify/qc` 之后（`docs/design.md:36-38`），是网文插图口径。两套顺序不可能同时成立：视频线必须按画布顺序镜像（否则 `canvas_production_status` 永远显示落后），网文插图时机另立一列，不要塞进同一张十态镜像。

> **已定（2026-12-07，落进代码）**：不存在「全公司统一阶段序」——一条线一条序。
> `lib/tools.js` 里 `LINE_STAGES.video` = 画布十态镜像（`assets` 在 `script` 之前，画布 `delivered` 对应本插件 `publish`）；`LINE_STAGES.novel` 保留 design.md 九段序，插图时机单列在 `ILLUSTRATION = { line:'novel', stage:'assets', afterStage:'qc' }`。`STAGES` 只是两线的并集，仅用于枚举校验；前置判定一律走 `stagesOf(line)` + `checkInputs(…, line)`。作品属于哪条线记在 works 行的 `line` 字段（首次 `company_assign` 带 `line:"novel"|"video"` 落库），未声明的作品按 `novel` 判定并如实返回 `lineKnown:false`，不静默猜。

> **漫画线增补（2026-12-17，落进代码，P1.5-①）**：comic 是第三条线，`LINES = ['novel','video','comic']`；`LINE_STAGES.comic` 十段＝C1 brief / C2 bible / C3 assets / C4 script / C5 storyboard（分格脚本，≠影视分镜）/ C6 generating / C7 lettering（三线唯一新段名）/ C8 qc / C9 post / C10 publish（docs/PLAN-ONE-PLUGIN.md §10.6）。沿用上面 C2 的裁定：一条线一条序，comic 不复用视频线序——用画布十态判漫画会全线误报（comic 序无 `shots_ready`，video 序无 `lettering`）。`STAGES` 改为三线并集，仍仅作枚举校验；`STAGE_REQUIREMENTS.lettering` 已登记（无文件前置、非人工闸）；comic.publish 循例挂合规审读（`STAGE_INPUT_GLOBS.comic.publish`）。越线/越序的报错文案已改为 `Object.keys(LINE_STAGES)` 动态枚举（index.js:445,453），此后加线不再需要手改文案。

**C3 公司 `draft(章)` 与画布 `storyboard/shots_ready` 不是同一层东西。**
网文 `draft` = 章节正文（beat `writing→segment_committed`，段落级提交，可 revert/fork/stale）；画布 `storyboard` = 分镜表（shots 数组），`shots_ready` = 分镜定稿，`generating` = 视频生成中。段落（prose segment）与分镜（shot）粒度不同、回退语义不同（beat 有 `revert`/`fork`，画布只有节点级 `update_node` 重生成），只能近似对齐，不能等同。

**C4 画布没有「章」维度，网文线没有「集/画布」维度。**
画布阶段状态按 `projectId + canvasKey` 存（`production.js` keyOf 一带 `:56-60`），每画布一套十态（一个项目多画布 = 多集各有一套）；网文线按 书 → 章 组织（beat `chapter`、workbench 第N章文件）。公司 `works`/`stage_log` 必须同时带 (work, chapter/episode) 两维，否则单一 stage_log 会串台。

**C5 闸号牌同名不同义：画布 G1–G6 ≠ 豆包 G0–G6。**
画布 G1=设定集、G2=分镜校验、G3=一表一视频、G4=禁逐镜命名、G5=删除审计、G6=阶段越序（`production.js:349,362,391,399,409,425`）；豆包 G0=风格锁、G1=脚本、G2=角色卡、G3=场景卡、G4=生成前、G4.5=审计、G4.6=确认、G5=片段登记、G6=重试上限（`dsh-doubao-video/lib/index.mjs:3007-3015`）。表里与 `stage_log` 里必须带前缀写 `canvas:G2` / `doubao:G2`——画布 override 的 gate 字符串就是裸 `'G2'`（`index.js:2703`），不加前缀会串成同一个名字。

**C6 豆包线没有「剧本 / 设定集」概念，它的前置是 12 字段「脚本」，且脚本产自人在豆包网页上。**
豆包 G1 校验的是分镜脚本（段时长 / 每段 ≥3 分镜 / 12 字段 / 无占位 …，`lib/index.mjs:3008`），既不是画布 script 节点，也不是网文正文；脚本由人在豆包网页对话产出后 `doubao_script_submit` 回填。所以公司 `script` 段在豆包线上是**空跑**：画布剧本喂不进（字段口径不同），网文正文也喂不进（粒度不同）。三者的剧本/脚本格式互不兼容，是本案最大接缝。

**C7 conductor 的 `awaiting_author` 与 beat 的 `awaiting_author` 同名但不同机器。**
`RUN_STATES` 里的 `awaiting_author` 是 run 级（`dsh-novel-conductor/lib/consts.js:45`），beat `TASK_STATE.AWAITING_AUTHOR` 是章/任务级（`schema.js:79`）；conductor 靠同 session 工具收据判定过关（`run-machine.js:590-634`），换 session 就收不到 → `missing-receipt`。公司侧若把写正文派进 subagent（新 session），conductor 永远停在 verifying 前——这不是映射问题，而是必须照 design.md 取路①（常驻 conductor session）执行的原因。

**C8 workbench 七段与其余三条线无运行时耦合。**
`STAGE_IDS=['idea','setting','cast','outline','chapter','revise','finish']`（`dsh-novel-workbench/lib/core/pipeline.js:30`）只认自己的 `.dsh-novel-studio` 目录，无 HTTP 入口（仅宿主内部 RPC `POST /novel-studio/api/`）。它的 `finish` 与画布 `delivered`、抖音发布之间没有任何交接契约——公司侧 `post/publish` 对 workbench 只能报「无对应」，不硬造映射。

**C9 公司 `qc` 无豆包对应闸门；豆包 `G6` 不是质检。**
豆包 G6 是重试计数上限（超 `maxAttempts` 转人工，`lib/index.mjs:3015`），属流程容错而非内容质检。公司 `qc` 段在豆包线上没有镜像对象，只有 `attempts{}` 的失败信号可镜像。

**C10 终态语义不一致。**
画布 `delivered` 是线性终点（无失败态）；conductor 终态是 `completed/blocked/aborted`，`failed` 可 `cue_run(resume)` 恢复（`consts.js:43-58` 注释）；beat 无失败态，只有 `revert`/`fork`。公司 `stage_log` 若只存单值阶段，会丢掉「可恢复失败」这类信息——需要另存 `state + resumable` 两个字段。
