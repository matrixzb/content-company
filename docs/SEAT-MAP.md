# 席位映射表 · 工具白名单 / 写权限 / 绑定阶段

单源：`seats/*.json`（36 席 = 原 10 + 新 26）。本表由脚本从席位文件导出后核对，改席位请同步改本表。
闸 id 合法集见 `lib/tools.js` 的 `GATE_IDS`（12 项）；工具合法集见同文件 `KNOWN_TOOLS`（33 项）。
写权限判定实现在 `lib/tools.js`：`contractPaths` / `matchContractPath` / `checkOutputPaths`(:318) / `guardDispatch`(:460) / `guardAcceptance`，接线 `index.js:298`（company_assign）、`index.js:501`（accept 路由）。

## 一、按阶段（stage）绑定

| stage | 闸（gate） | 席位 | kind | 人闸 | 工具白名单 | 写权限（output_contract.paths） |
|---|---|---|---|---|---|---|
| brief | G0-brief | editor-in-chief | expert | – | read glob grep web_search web_fetch present | brief.md ⚠A |
| brief | G0-brief | benchmark-analyst | expert | – | read glob grep web_search web_fetch | benchmarks/*.md ⚠A |
| brief | G0-brief | market-researcher | expert | – | read glob grep web_search web_fetch | research/market-*.md, research/candidates.md ⚠A |
| brief | G0-brief | trend-scout | expert | – | read glob grep web_search web_fetch | research/trend-*.md ⚠A |
| brief | G0-brief | production-planner | expert | – | read glob grep | production/schedule.md, production/budget.md, production/seat-load.md ⚠B |
| bible | G1-bible | bible-keeper | expert | – | read glob grep write edit web_search web_fetch present | bible.md, characters/, scenes/, props/ |
| bible | G1-bible | research-librarian | expert | – | read glob grep web_search web_fetch | research/notes/*.md, research/sources.md ⚠A |
| bible | G-list | prompt-curator | expert | – | read glob grep write edit | library/prompts/*.md, library/prompts/changelog.md, library/prompts/ledger/*.md |
| script | G-script | story-architect | expert | – | read glob grep write edit | structure/outline.md, structure/beats-*.md |
| script | G-script | screen-writer | expert | – | read glob grep write edit | script/screenplay-*.md |
| draft | G2-draft | lead-writer | expert | – | read glob grep write edit web_search web_fetch present | draft/ch-*.md |
| draft | G2-draft | hook-optimizer | expert | – | read glob grep write edit | hooks/read-through-*.md, hooks/openings.md |
| storyboard | G5-canvas-approve | storyboard-artist | expert | – | read glob grep write edit + canvas_list_projects canvas_node_status canvas_production_status canvas_layout_get | storyboard/shots-*.md |
| storyboard | G5-canvas-approve | dop | expert | – | 同上（无 write/edit 差别：有 write edit） | camera/lens-plan-*.md |
| assets | G5-canvas-approve | art-director | expert | 人 | read glob grep write edit | art/look.md, art/palette.md |
| assets | G5-canvas-approve | illustrator | expert | 人 | read glob grep write edit | illustrations/index.md |
| assets | G5-canvas-approve | asset-librarian | expert | 人 | read glob grep write edit | library/assets/index.md, library/assets/refs/*/, library/assets/audit/*.md |
| assets | G5-canvas-approve | canvas-tool | tool | 人 | canvas_inspect canvas_list_projects canvas_node_status canvas_layout_get | 画布节点（不落文件）⚠C |
| shots_ready | G5-canvas-approve | —（闸回挂，无席位绑定） | – | – | – | – |
| generating | G6-doubao-confirm | generation-operator | expert | 人 | read glob grep + canvas_list_projects canvas_node_status canvas_production_status doubao_status doubao_selfcheck doubao_ffmpeg_status | generation/log-*.md ⚠A |
| qc | G4-review | reviewer | expert | – | read glob grep write edit present | qc/review.md |
| qc | G4-review | subject-reviewer | expert | – | read glob grep write edit | subject/review-*.md |
| qc | G4-review | subject-expert | tool | – | read glob grep web_search web_fetch | subject/notes-*.md ⚠A |
| qc | G4-deflash | de-flavor | expert | – | read glob grep write edit present | qc/deflash.md, qc/deflash/*.patch.md |
| verify | G3-continuity | continuity-editor | expert | – | read glob grep write edit present | verify/continuity.md |
| verify | G3-reader | reader-sim | expert | – | read glob grep web_search web_fetch present | verify/reader.md ⚠A |
| post | G6-doubao-confirm | doubao-video-tool | tool | 人 | doubao_status doubao_ffmpeg_status doubao_selfcheck | post/clips/, post/成片.mp4 ⚠C |
| post | G6-doubao-confirm | post-editor | expert | 人 | read glob grep write edit doubao_ffmpeg_status doubao_delivery | post/subtitles/*.srt, post/edl-*.md |
| post | G6-doubao-confirm | sound-designer | expert | 人 | read glob grep write edit doubao_ffmpeg_status | sound/cue-sheet-*.md, sound/bgm-index.md |
| post | G6-doubao-confirm | cover-designer | expert | 人 | read glob grep write edit | covers/plan-*.md, covers/index.md |
| publish | G7-publish-confirm | publisher-tool | tool | 人 | （无工具，产物由人投递） | post/成片.mp4, publish/record.md ⚠C |
| publish | G7-publish-confirm | compliance-reader | expert | 人 | read glob grep write edit | compliance/review-*.md |
| publish | G7-publish-confirm | editorial-scheduler | expert | 人 | read glob grep write edit | schedule/calendar.md, schedule/backlog.md |
| publish | G7-publish-confirm | audience-listener | expert | 人 | read glob grep web_search web_fetch | audience/feedback-*.md, audience/drop-points.md ⚠A |
| publish | G7-publish-confirm | growth-operator | expert | 人 | read glob grep web_search web_fetch | growth/plan-*.md, growth/titles.md ⚠A |
| publish | G7-publish-confirm | readthrough-analyst | expert | 人 | read glob grep | analytics/perf-*.md ⚠A |
| publish | G7-publish-confirm | retro-lead | expert | 人 | read glob grep | retro/*.md ⚠A |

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

- **A（10 席）＝ 声明了 paths 但 `tools_allow` 无 write/edit**：editor-in-chief、benchmark-analyst、market-researcher、trend-scout、research-librarian、generation-operator、subject-expert、reader-sim、audience-listener、growth-operator、readthrough-analyst、retro-lead。裁决＝**采 (a) 补 write/edit 让 paths 成立**（报告岗要能落盘，paths 才有意义）；改动归 p0-seats 落地，本表先按裁决标记。
- **B＝ production-planner**：文档明令零写权（只出建议，产物由人落）。裁决＝**清空其 paths**，避免「声明了永远用不上的写权」。
- **C＝ 三个 tool 岗（canvas-tool / doubao-video-tool / publisher-tool）**：paths 描述的是画布/成片产物而非本席写出的文件，属语义声明，**不算 bug**，维持不动。
- **本轮已修**：9 席的 `gate` 原写 `G6-publish-confirm`（不在 `GATE_IDS`，`assertGate` 会抛 `unknown gate id`）⇒ post 三席改 `G6-doubao-confirm`、publish 六席改 `G7-publish-confirm`，复核残留 = 0。
- **占位符口径**：`output_contract.paths` 不许含 `<…>`，模式语法单一来源（`dir/` 前缀 + `*`=`[^/]*`，不支持 `**`），含 `<`/`>` 声明 fail-closed 当场报错。
