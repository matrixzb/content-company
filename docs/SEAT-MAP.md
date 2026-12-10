# 席位映射表 · 工具白名单 / 写权限 / 绑定阶段

单源：`seats/*.json`（36 席 = 原 10 + 新 26）。本表由脚本从席位文件导出后核对，改席位请同步改本表。
闸 id 合法集见 `lib/tools.js` 的 `GATE_IDS`（12 项）；工具合法集见同文件 `KNOWN_TOOLS`（**Set，36 项**）。它只是「席位声明合法性」白名单——唯一功能性引用是 `lib/tools.js:212`（`validateSeat` 内 `tool not in KNOWN_TOOLS whitelist`），`index.js` 与 `client/panel.js` 都不引用它 ⇒ **登记 ≠ 授权**：本插件的工具面是 `TOOL_NAMES`（只有 4 个 `company_*`，`index.js:420` 有 `TOOL_NAMES.length !== 4` 启动断言）；执行会话能不能真用某工具，取决于宿主给它的工具面，与本白名单无关。已登记 4 个 `ledger_*`（`ledger_read` / `ledger_write` / `ledger_log` / `ledger_status`，来自本机已装的 `dsh-ledger-memory`），其余 ledger 命名仍未登记。
写权限判定实现在 `lib/tools.js`：`isZeroWriteSeat`(:350) / `contractPaths`(:361) / `matchContractPath`(:377) / `checkOutputPaths`(:401) / `guardDispatch`(:563) / `guardAcceptance`(:597)；接线 `index.js:454`（`company_assign` → `companyDispatch`）与 `index.js:567` 的 `/api/content-company/accept`（:572 调 `guardAcceptance`）。
§一 的表可用脚本从 `seats/*.json` 重生成（替换 `## 一、` 到 `## 二、` 之间的内容），改席位后不必手改表。

## 一、按阶段（stage）绑定

| stage | 闸（gate） | 席位 | kind | 人闸 | 工具白名单 | 写权限（output_contract.paths） |
|---|---|---|---|---|---|---|
| brief | G0-brief | benchmark-analyst | expert | – | read glob grep web_search web_fetch write edit | benchmarks/*.md |
| brief | G0-brief | editor-in-chief | expert | – | read glob grep web_search web_fetch present write edit | brief.md |
| brief | G0-brief | market-researcher | expert | – | read glob grep web_search web_fetch write edit | research/market-*.md, research/candidates.md |
| brief | G0-brief | production-planner | expert | – | read glob grep company_status company_next company_knowledge | （空）`write_authority:"none"` |
| brief | G0-brief | trend-scout | expert | – | read glob grep web_search web_fetch write edit | research/trend-*.md |
| bible | G1-bible | bible-keeper | expert | – | read glob grep write edit web_search web_fetch present | bible.md, characters/, scenes/, props/ |
| bible | G-list | prompt-curator | expert | – | read glob grep write edit canvas_skill_pack image_compile_prompt | library/prompts/*.md, library/prompts/changelog.md, library/prompts/ledger/*.md |
| bible | G1-bible | research-librarian | expert | – | read glob grep web_search web_fetch write edit | research/notes/*.md, research/sources.md |
| script | G-script | screen-writer | expert | – | read glob grep write edit | script/screenplay-*.md |
| script | G-script | story-architect | expert | – | read glob grep write edit | structure/outline.md, structure/beats-*.md |
| draft | G2-draft | hook-optimizer | expert | – | read glob grep write edit | hooks/read-through-*.md, hooks/openings.md |
| draft | G2-draft | lead-writer | expert | – | read glob grep write edit web_search web_fetch present | draft/ch-*.md |
| verify | G3-continuity | continuity-editor | expert | – | read glob grep write edit present | verify/continuity.md |
| verify | G3-reader | reader-sim | expert | – | read glob grep web_search web_fetch present write edit | verify/reader.md |
| qc | G4-deflash | de-flavor | expert | – | read glob grep write edit present | qc/deflash.md, qc/deflash/*.patch.md |
| qc | G4-review | reviewer | expert | – | read glob grep write edit present | qc/review.md |
| qc | G4-review | subject-expert | tool | – | read glob grep web_search web_fetch write edit | subject/notes-*.md |
| qc | G4-review | subject-reviewer | expert | – | read glob grep write edit | subject/review-*.md |
| assets | G5-canvas-approve | art-director | expert | 人 | read glob grep write edit | art/look.md, art/palette.md |
| assets | G5-canvas-approve | asset-librarian | expert | 人 | read glob grep write edit doubao_reuse_assets image_import_asset canvas_import_asset canvas_list_assets | library/assets/index.md, library/assets/refs/*/, library/assets/audit/*.md |
| assets | G5-canvas-approve | canvas-tool | tool | 人 | canvas_inspect canvas_list_projects canvas_node_status canvas_layout_get | 画布项目/分镜表节点, 画布项目/图片节点 |
| assets | G5-canvas-approve | illustrator | expert | 人 | read glob grep write edit | illustrations/index.md |
| storyboard | G5-canvas-approve | dop | expert | – | read glob grep write edit canvas_list_projects canvas_node_status canvas_production_status canvas_layout_get | camera/lens-plan-*.md |
| storyboard | G5-canvas-approve | storyboard-artist | expert | – | read glob grep write edit canvas_list_projects canvas_node_status canvas_production_status canvas_layout_get | storyboard/shots-*.md |
| generating | G6-doubao-confirm | generation-operator | expert | 人 | read glob grep canvas_list_projects canvas_node_status canvas_production_status doubao_status doubao_selfcheck doubao_ffmpeg_status write edit | generation/log-*.md |
| post | G6-doubao-confirm | cover-designer | expert | 人 | read glob grep write edit | covers/plan-*.md, covers/index.md |
| post | G6-doubao-confirm | doubao-video-tool | tool | 人 | doubao_status doubao_ffmpeg_status doubao_selfcheck | post/clips/, post/成片.mp4 |
| post | G6-doubao-confirm | post-editor | expert | 人 | read glob grep write edit doubao_ffmpeg_status doubao_delivery | post/subtitles/*.srt, post/edl-*.md |
| post | G6-doubao-confirm | sound-designer | expert | 人 | read glob grep write edit doubao_ffmpeg_status | sound/cue-sheet-*.md, sound/bgm-index.md |
| publish | G7-publish-confirm | audience-listener | expert | 人 | read glob grep web_search web_fetch write edit | audience/feedback-*.md, audience/drop-points.md |
| publish | G7-publish-confirm | compliance-reader | expert | 人 | read glob grep write edit | compliance/review-*.md |
| publish | G7-publish-confirm | editorial-scheduler | expert | 人 | read glob grep write edit | schedule/calendar.md, schedule/backlog.md |
| publish | G7-publish-confirm | growth-operator | expert | 人 | read glob grep web_search web_fetch write edit | growth/plan-*.md, growth/titles.md |
| publish | G7-publish-confirm | publisher-tool | tool | 人 | （空，见§三-D） | post/成片.mp4, publish/record.md |
| publish | G7-publish-confirm | readthrough-analyst | expert | 人 | read glob grep write edit | analytics/perf-*.md |
| publish | G7-publish-confirm | retro-lead | expert | 人 | read glob grep write edit | retro/*.md |

## 二、闸 → 阶段（`lib/tools.js` 的 `gatesForStage`）

| 闸 id | 主阶段 | 回挂阶段 | 可批量 |
|---|---|---|---|
| G0-brief | brief | – | **否** |
| G1-bible | bible | – | 是 |
| G-script | script | – | 是（addedBy: docs/PLAN-ONE-PLUGIN.md:309） |
| G2-draft | draft | – | 是 |
| G3-continuity / G3-reader | verify | – | 是 |
| G4-review / G4-deflash | qc | – | 是 |
| G5-canvas-approve | storyboard | shots_ready, assets | 是 |
| G6-doubao-confirm | generating | post | **否** |
| G7-publish-confirm | publish | – | **否** |
| G-list | –（全局清单闸） | – | **否** |

## 三、口径与已裁定不一致

- **A（12 席，已落地）＝ 声明了 paths 但 `tools_allow` 无 write/edit**：editor-in-chief、benchmark-analyst、market-researcher、trend-scout、research-librarian、generation-operator、subject-expert、reader-sim、audience-listener、growth-operator、readthrough-analyst、retro-lead。裁决＝**采 (a) 补 `write`/`edit` 让 paths 成立**（报告岗要能落盘，paths 才有意义）；p0-seats 已改完，现全表 `paths` 与写工具一致。
- **B（已落地）＝ production-planner**：文档明令零写权（只出建议，产物由人落）。裁决＝**清空 paths 并用顶层显式字段 `"write_authority": "none"` 声明**（紧跟 `kind`）。lib 与 tests 一律按这个字段判定，**不按席名特判**。现带此字段的共 **2 席**：`production-planner`、`canvas-tool`（后者原因见 C 条）；防漂移测试钉的是这份**名单**（`tests/seat-schema.test.js:106`、`tests/seat-write-authority.test.js:118`），加席会红，是故意的。
- **写权不变量**（`isZeroWriteSeat` + `validateSeat` 已实现，测试 `A1-zero`/`A8` 守）：带 `write_authority:"none"` ⇒ `output_contract.paths` 必须是 `[]` 且 `tools_allow` 不含 `write`/`edit`，任何产出路径 deny-all **逐条点名打回**；不带该字段 ⇒ `paths` 必须非空，缺失/非数组 fail-closed。**「刻意零写权」与「漏写契约」是两条路，回执 note 措辞必须不同**（后者才用「无法判定契约」）。
- **C（已改，原判收回）＝ 三个 tool 岗（canvas-tool / doubao-video-tool / publisher-tool）**：原先写「paths 属语义声明，不算 bug，维持不动」——**这条不成立**，实测两条机理：① `matchContractPath`（`lib/tools.js:392`）只比相对路径、支持 `dir/` 前缀与 `*`（=`[^/]*`），**中文散文结构上永不命中** ⇒ 守卫形同关闭；② `checkOutputPaths`（`lib/tools.js:448`）`if (kind !== 'file') { unverified.push(t); continue; }` ⇒ **凡 `output_contract.kind` 不是 `'file'`，其 `paths` 一条都不会被判定**。现按 lead 裁定改成可判定契约：`canvas-tool` 声明 `write_authority:"none"` + `paths:[]`（刻意 deny-all，散文语义移进 notes）；`doubao-video-tool` 与 `publisher-tool` 的 `kind` 分别由 `clip`/`publish` 改 `file`，paths 逐条判定生效（`post/clips/`、`post/成片.mp4` 等）。`tests/video-segment-ledger.test.js` 有全表反向断言「再无 `kind≠file` 的可判定契约」。
- **D（已改）＝ publisher-tool 的 `tools_allow` 原为空数组**：空数组会让该席验收永远 `incomplete`（无任何可用工具面），现补 `read/glob/grep/write/edit`。**投递工具本身仍不进白名单**——`douyin_upload` 不在 `KNOWN_TOOLS`（`lib/tools.js:93-94`），写进去会被 `validateSeat` fail-closed 当场打回；发布 `mode:"publish"`、可见性 `public` 依旧是作者的人工闸（默认 draft + private 由插件自身守住），公司只记录投递结果与时间。
- **上报工具 `company_record_video`（P1·T1）只进两席白名单**：`generation-operator`、`doubao-video-tool`。它只往 `stage_log` 写一条流水（`event:'video-segment'`、`stage:'generating'`），**不推阶段、不触发生成**；`required` 为 `work/unit/segment/seconds`，`seconds` 必须是正整数（缺失/0/负/小数当场打回，**不默认 10 秒**）。段数与按秒金额此前不可数：`countVideoSegments`（`lib/costs.js:139-169`）旧去重键 `${work}::${unit}::${stage}` 会把同一集多段折成 1 段，现按 `${work}::${unit}::${id}`（`id` 取 `segment`，回落 `seq:`/`event:`，再回落行序）。
- **已修**：9 席的 `gate` 原写 `G6-publish-confirm`（不在 `GATE_IDS`，`assertGate` 会抛 `unknown gate id`）⇒ post 三席改 `G6-doubao-confirm`、publish 六席改 `G7-publish-confirm`，复核残留 = 0。
- **占位符口径**：`output_contract.paths` 不许含 `<…>`，模式语法单一来源（`dir/` 前缀 + `*`=`[^/]*`，不支持 `**`），含 `<`/`>` 声明 fail-closed 当场报错。
- **常驻/按需：本表没有这一列，判定源在结构字段**。§一 的 `kind` 只有 `expert`/`tool`（岗位归属），不含常驻/按需；过去这个信息只散在 `notes` 里（`ON_DEMAND_MARKER` 对「按需」二字做**子串匹配**，notes 里含该词的常驻说明会误命中——sound-designer 实例）。现按 lead 裁决采**结构优先**：`isOnDemandSeat`（`lib/tools.js:186`）先看 `seat.trigger` 是否存在，没有 trigger 才回落 notes（`lib/tools.js:191-194` 的 `onDemandForStage(seats, stage)` 是查表、不是事件触发器）。
  实测按需 **9 席**（与 §10.3 条件触发岗一致，名单按 `onDemandForStage` 分组）：`brief`→benchmark-analyst｜`qc`→subject-expert, subject-reviewer｜`post`→sound-designer｜`publish`→audience-listener, compliance-reader, editorial-scheduler, growth-operator, retro-lead。其余 27 席无 `trigger` ⇒ 常驻。改席位时把条件写进 `trigger`（`{stage, when, requires[], after[], note}`，`stage` 必须在 `STAGES`），不要只写在 notes 里。
  > **12-10 更新（P1·T4 后）**：按需增至 **10 席**——`research-librarian` 新增 `trigger.stage="bible"`（`requires:[]`、`after:["market-researcher"]`）；`market-researcher`、`trend-scout` **刻意保持无 trigger（常驻）**。上表的 9 席名单是 T4 前实数，§一 由脚本生成需重跑才同步。写常驻岗 notes 时**绝不要出现「按需」二字**（`ON_DEMAND_MARKER` 是子串匹配，实测写「即判按需」会被误判 `onDemand:true`，与 `tests/on-demand.test.js` 的 OD3 同源）。
- **`shots_ready` 是 assign-only（总监指派）阶段，不配席位**（12-10 定口径）：这一阶段的工作实体在画布侧完成（G5 人已批），公司侧只做「分镜已落盘 + 闸已过」的登记，没有「人写分镜」的岗。机理依据：`normalizeTrigger`（`lib/tools.js:286-295`）只认**单个** `trigger.stage`，`seatStageOf`（`lib/tools.js:767-768`）= `trigger.stage || stage` ⇒ 给 `storyboard-artist` 挂 `shots_ready` 等于把它从 `storyboard` 阶段**摘走**，为补一个登记点破坏真正的分镜认领，净亏。**因此测试里对该阶段用 `config:{dispatchMode:'assign'}` 是符合口径的用法，不是绕开 claim**（`index.js:128` 默认 claim）。
- **视频每秒单价的单一来源**：`~/.dsh/infinite-canvas/config.json` → `production.videoUnitPricePerSecond`（`readVideoUnitPrice`，`lib/costs.js:49-60`），读不到返回 `null` **不猜价**。12-10 用户定 **6 元/秒**（经 `canvas_production_set_price` 写入，画布预算单与公司侧读同一份）。
