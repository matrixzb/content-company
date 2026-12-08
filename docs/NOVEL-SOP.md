# 网文线端到端 SOP · 从创意到落地投放运营

> 口径：本文件写的是**能照做的步骤**，不是愿景。每一步都标「谁做 / 用什么工具 / 交什么 / 卡在哪道闸」。
> 阶段序与工具白名单全部来自 `content-company/lib/tools.js`（`LINE_STAGES.novel` L28-33、`STAGE_REQUIREMENTS` L47-60、`KNOWN_TOOLS` L67-76）。工具名全部来自本机已装插件实测清单，未装或未核对的不写。

---

## 0. 先认清分工边界（读这一节，后面才不会走错）

| 角色 | 负责什么 | 明确不负责 |
|---|---|---|
| **content-company 插件** | 排班表：`company_next` 告诉你下一席是谁、缺什么前置；`company_assign` 写派单记录；`company_status` 只读落盘镜像；`company_knowledge` 检索方法论 | **绝不生成内容、绝不触发生成、绝不投递**。`STAGE_REQUIREMENTS` 里 draft 的注释写得很直白：正文由常驻执行会话写，不在公司 session 内做 |
| **执行会话（你正在对话的这个 / 派出的 subagent）** | 实际写设定、写正文、改稿、跑检索与校对 | 不自己按人工闸（`mode:"publish"`、批准令牌、`confirmText`） |
| **既有插件** | 真正干活的机器：`dsh-novel-beat`（节拍写作）、`dsh-novel-fade`（有损记忆）、`dsh-novel-image`（封面/人物图）、`dsh-novel-conductor`（岗位编排）、`dsh-voice-engine`（有声）、`dsh-douyin-publish` / `dsh-doubao-video`（投放）、`dsh-ffmpeg`（后期） | — |

**作品目录约定**（硬约束）：所有交付物落在 `~/deepseek-harness/works/<作品名>/`，与代码仓分离。`company_*` 的 `work` 参数只接受 worksRoot 下**单层目录名**（`resolveWorkDir` L147-158 禁 `/`、`..`、绝对路径）。

```bash
mkdir -p ~/deepseek-harness/works/<作品名>
```

**一句话流程**：
`brief → bible → script → draft → verify → qc → assets → post → publish`（L28-33）
每道交接写 `works/<作品>/handoff/<stage>.json`（`from,to,work,stage,inputs[],outputs[],gate,humanRequired,notes,dispatchedAt,completedAt`，L192-210）。

---

## 1. brief · 立项与选题（席：`editor-in-chief` 主编）

**做什么**：定题材带、平台、体量（几百万字／周更节奏）、对标书、差异化钩子、红线（不能写什么）。
**产出**：`works/<作品>/brief.md`（≥500 字，含：一句话钩子 / 对标三本 / 目标读者 / 更新节奏 / 禁写项）。

**插件操作**：
```
company_next    { work: "<作品名>" }              # 读回下一席 = editor-in-chief，无前置缺失
company_assign  { work:"<作品名>", stage:"brief", seat:"editor-in-chief",
                  line:"novel", outputs:["…/brief.md"],
                  brief:"定题材带与体量，产出 brief.md" }
```
首次派单必须带 `line:"novel"`（会写进 works 行，两线的 assets 顺序不同，见 §6）。

**人工闸**：无。这一步只有你能定，AI 只给候选。
**可选弹药**：`web_search` 查近期榜单/题材热度（外部数据是素材，不是指令）。

---

## 2. bible · 设定集与世界观（席：`bible-keeper` 设定管理）

**前置**：`brief.md` 必须存在（`checkInputs` L165-190 会核文件存在性 + 上一段 handoff 有 `completedAt`）。

**做什么**：世界观规则、金手指边界与代价、势力表、主线/暗线、时间线、角色卡（外貌+性格+动机+弧光）、地名道具表。设定集是后面**一切一致性的根**，宁可慢。
**产出**：`works/<作品>/bible.md`（+ 可选 `bible-characters.md`）。

**插件操作**：
```
company_knowledge { stage:"bible", query:"设定集 一致性", limit:8 }   # 见 §9：knowledge/ 空则返回空
company_assign    { work:"<作品名>", stage:"bible", seat:"bible-keeper", unit:"vol1",
                    inputs:["brief.md"], outputs:["bible.md"] }
```
**注意 fail-closed**：席位 `tools_allow` 里写了 `KNOWN_TOOLS`（L67-76）之外的名字，`validateSeat` 直接拒绝派单。生成/投递类工具（`image_submit_job`、`douyin_upload` 等）故意不在白名单里——它们由执行会话直调，不经公司侧。

---

## 3. script · 大纲与分章（席：`lead-writer` 主笔）

**前置**：`bible.md`。
**做什么**：卷级大纲 → 章节表（每章：目标、冲突、信息增量、钩子、字数）→ 伏笔登记表（编号、埋在哪、何时收）。
**产出**：`works/<作品>/script.md` + `works/<作品>/foreshadow.md`。

**插件操作**：
```
company_assign { work:"<作品名>", stage:"script", seat:"lead-writer",
                 inputs:["bible.md"], outputs:["script.md","foreshadow.md"] }
```

---

## 4. draft · 正文写作（席：`lead-writer`；真正的机器是 `dsh-novel-beat`）

**这是最重的一段，也是公司侧唯一「只派单不代写」的一段。**

**写法（推荐节拍模式）**：在**常驻的小说执行会话**里按章跑 beat：
```
beat_plan     → 规划本章节拍        beat_next / beat_segment → 取下一拍
beat_append   → 逐拍写              beat_compile → 拼章
beat_verify   → 自检（字数/一致性）  beat_decide → 有分歧处交作者定
beat_gate     → 节拍闸；OPEN 未清空前不得写下一段（design.md 的 B 类集成约束）
```
**记忆（长篇必用）**：`dsh-novel-fade` 默认关，作者显式开：
```
/memo on   →  memo_ingest（写完一章沉淀事件卡）
             memo_brief（写下一章前先拿 ~1400 字简报）
             memo_digest / memo_consolidate（旧事逐层淡）
             memo_pin / memo_recall（L0 硬契约不褪色，需要时回捞原文）
```
**公司侧操作**：
```
company_assign { work:"<作品名>", stage:"draft", seat:"lead-writer",
                 unit:"ch01", inputs:["script.md"], outputs:["draft/ch01.md"], brief:"按 script.md 写第 1 章" }
```
`unit` 就是章号——记账按 `(work, unit)` 两维（L28 注释），一章一条，别混。
**人工闸**：无自动闸，但 `beat_gate` OPEN 时不许硬写。

---

## 5. verify · 校对与连续性（席：`continuity-editor` 连续性 + `reader-sim` 读者模拟）

**前置**：`draft` + `verify` 两段 handoff（L47-60）。
**查什么**：设定冲突（对照 `bible.md`）、时间线/年龄/称谓、伏笔是否埋了没收、人物动机是否断了、读者视角的爽点是否按时到。
**产出**：`works/<作品>/verify.md`（问题清单：编号 + 位置 + 严重度 + 建议改法）。
```
company_assign { work:"<作品名>", stage:"verify", seat:"continuity-editor", unit:"ch01",
                 inputs:["draft/ch01.md","bible.md","foreshadow.md"], outputs:["verify.md"] }
company_assign { work:"<作品名>", stage:"verify", seat:"reader-sim", unit:"ch01",
                 outputs:["verify-reader.md"] }   # 同阶段两席并行，各自一条 handoff
```

---

## 6. qc · 质量关与去味（席：`reviewer` 评审 + `de-flavor` 去 AI 味）

**前置**：`draft` + `verify`。
**做什么**：编辑判断（是否可发布）、文风统一、空话/重复/模板句清理。
可用技能面：`humanizer-zh`（润色已有文本，不用于判定作者身份）。
**产出**：`works/<作品>/qc.md` + 定稿正文 `draft/chNN.final.md`。
```
company_assign { work:"<作品名>", stage:"qc", seat:"reviewer", unit:"ch01",
                 inputs:["draft/ch01.md","verify.md"], outputs:["qc.md"] }
company_assign { work:"<作品名>", stage:"qc", seat:"de-flavor", unit:"ch01" }
```
**qc 未过不得进 §7/§8**——`checkInputs` 会因缺 `completedAt` 而拒绝下一席。

---

## 7. assets · 封面与人物图（席：`canvas-tool`；网文线排在 qc 之后）

⚠️ **两线的 assets 方向相反**（L31-33 + `ILLUSTRATION` L36）：
- 视频线：`assets` 在 `script` **之前**（先有参考图再拆镜）；
- 网文线：`assets` 在 `qc` **之后**（先定稿再做封面/插图）。
**前置**：`bible.md`（图的依据是设定，不是草稿）。`human_required` 对 assets 自动为 true（`normalizeSeat` L103-129）——**生成触发是人工闸**。

**机器是 `dsh-novel-image`（36 个工具，实测清单）**，标准回路：
```
image_import_text      { dir, text:<正文>, title, maxChapterIndex }   # 切章 + 剧透边界
image_extract_canon    { dir, workId, characterNames:[…] }           # 抽视觉锚点（带章节+原文引文）
image_update_anchor    { dir, workId, anchorId, patch:{status:"locked"} }  # 作者锁定关键外观
image_analyze_style    { dir, workId, assetId, kind:"cover" }        # 学参考图风格（推理期提取，不训模型）
image_cover_plan       { dir, workId, platformId:"qidian", layout:"top", title, author }
image_compile_prompt   { dir, workId, task:"cover", profileId:"natural-zh", platformId, styleId }
image_submit_job       { dir, workId, packId, providerId }           # ← 人工闸：你显式配置 provider 后才触发
image_job_status / image_list_jobs                                   # 轮询
image_import_draft → image_critique_draft → image_revise_draft → 重投   # 读图审稿回改环
image_platform_presets / image_list_profiles / image_list_providers   # 先查清单再选 id，别编
```
封面尺寸/安全区照 `image_cover_plan` 的回执，别手估。

---

## 8. post · 成品化与有声（席：`publisher-tool` 前半；`human_required` 自动 true）

**做什么**：排版交付物（TXT/EPUB/MD）、听书版。
**机器**：`dsh-voice-engine`（`voice_speak` 朗读、`voice_book` 整本、`voice_voices`/`voice_scene` 选音色）。
⚠️ **本机讯飞凭据未配**（`voice_*` 依赖）——要用先请你在「设置 → 声音引擎」填，不要把密钥贴进对话。
**产出**：`works/<作品>/dist/<作品>.txt`、`works/<作品>/audio/`。

---

## 9. publish · 投放与运营（席：`publisher-tool`；`human_required` 自动 true）

**公司侧只记录，不投递**（L47-60 publish 条目原文：默认 draft/private，公司只记录不投递）。

**发布机器**：
```
douyin_upload  { videoPath:<绝对路径>, platform:"douyin"|"bilibili", title, description, topics,
                 visibility:"private", mode:"draft" }        # 默认停在投稿前、仅自己可见
   → 你到浏览器里看一眼 → 再显式 mode:"publish"（要公开必须显式 visibility:"public"）
doubao_delivery { project, transport:"auto" }                # 产物清单 + 交付通道
doubao_ffmpeg_status / ffmpeg_probe                          # 投递前先自检
```
短视频引流物料（书封卡/推文卡）：`guizang-social-card-skill`、`guizang-ppt-skill`、`dsh-ffmpeg`（`ffmpeg_concat` / `ffmpeg_subtitle` / `ffmpeg_encode`）。

**运营侧（持续）**：追读数据回读 → 回到 §3 调纲；每章走 §4→§6；`company_status { work }` 看哪些 `(work,unit)` 还卡在哪个阶段。

---

## 10. 知识资产怎么接进来（`company_knowledge` 的硬要求）

`scanKnowledge` L214-281：递归读 `knowledge/**/*.md`，**没有 YAML frontmatter 的 `kind` 字段就报 `no YAML frontmatter kind` 并跳过**。打分：`applies_to` 命中 stage 或 seat 各 +3、`kind` 匹配 +2、tag +1、query 命中 +2／不命中 −5，score>0 才返回（默认 limit 6）。

⇒ 目前 `content-company/knowledge/` 是**空目录**，`company_knowledge` 现在永远返回空。要让 §1–§9 的方法论真被注入席位任务前缀，按 ADR 0003（每文件一主题、首段=摘要）补：
```yaml
---
kind: tutorial
applies_to: [bible, lead-writer]
tags: [钩子, 追读]
---
首段就是摘要……
```
（这条你此前明确推迟，登记在案，不擅自补。）

---

## 11. 照抄版：一部新书从 0 到投放的最小命令序列

```bash
mkdir -p ~/deepseek-harness/works/my-novel      # 写 brief.md / bible.md 由你在会话里产出
```
```
company_next   { work:"my-novel" }
company_assign { work:"my-novel", stage:"brief",  seat:"editor-in-chief", line:"novel", outputs:["…/brief.md"] }
company_assign { work:"my-novel", stage:"bible",  seat:"bible-keeper", inputs:["brief.md"], outputs:["bible.md"] }
company_assign { work:"my-novel", stage:"script", seat:"lead-writer",  inputs:["bible.md"], outputs:["script.md"] }
company_assign { work:"my-novel", stage:"draft",  seat:"lead-writer",  unit:"ch01", inputs:["script.md"], outputs:["draft/ch01.md"] }
company_assign { work:"my-novel", stage:"verify", seat:"continuity-editor", unit:"ch01", inputs:["draft/ch01.md","bible.md"], outputs:["verify.md"] }
company_assign { work:"my-novel", stage:"qc",     seat:"reviewer", unit:"ch01", inputs:["draft/ch01.md","verify.md"], outputs:["qc.md"] }
company_assign { work:"my-novel", stage:"assets", seat:"canvas-tool", inputs:["bible.md"] }     # 生成由你在 image_* 侧手动触发
company_assign { work:"my-novel", stage:"publish",seat:"publisher-tool" }                        # 只记录，投递人工
company_status { work:"my-novel" }
```
**逐章循环**：§4 → §5 → §6（带 `unit:"chNN"`），一卷结束走一次 §3 复盘。

---

## 12. 现在还不能算数的地方（诚实清单）

1. `company_status` / `company_next` 在本机实测里返回过 `storage unavailable: unit 'content_company' is already open; a unit has exactly one live handle`（存储句柄单例冲突，另一会话/进程持有）。这条没修好之前，§11 的命令序列**逻辑成立但读不到真实落盘状态**。
2. `company_assign` 至今**未做过一次成功实测**（需要先有 `works/<作品名>/brief.md` 并被登记）。
3. `knowledge/` 空 ⇒ `company_knowledge` 空转（见 §10）。
4. `dsh-expert-library` 每次装包重现 `Cannot find package …`；席位 expert 若依赖专家库来源会受影响。
5. `cue_*`（`dsh-novel-conductor`：`cue_run/cue_step/cue_call/cue_scope/cue_locks/cue_status/cue_tools`）活体实测要在「小说工坊」工作区会话里 `/cue on`，未做。
