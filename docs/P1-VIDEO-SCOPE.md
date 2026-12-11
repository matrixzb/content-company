# P1 侦察稿：影像线（工作台 B）范围与任务拆分

> 侦察时间 2026-12-10。**只写这一个文件**，没有改任何代码、没有 commit。
> 事实源：`docs/PLAN-ONE-PLUGIN.md` §10.2（:247-271）/ §10.5（:293-336）/ §十一（:337）/ §十二（:342-359）；`seats/` 36 席实况；`index.js` 路由 15 条（:506-945）；`lib/costs.js` 的 `countVideoSegments`。

## 0 先纠正两处口径（照这两条派活才不会错）

1. **§10.2 的表是 B1–B17，不是 B1–B15**。多出的是 B16 反馈与二次迭代（`audience-listener` → 回灌 B6）和 B17 合规（`compliance-reader`，发布前必上）。本表按 17 行覆盖。
2. **影像线的阶段序是 video 十阶**：`brief → bible → assets → script → storyboard → shots_ready → generating → qc → post → publish`（`assets` 在 `script` 前）。派单带错 `line` 会被 `lib/tools.js` 的 `LINE_STAGES` 校验直接打回。

---

## 1 B1–B17 逐行对照表

可见性三档：**✅ 能看到**（有路由/字段直接读得到）· **🟡 只有影子**（知道走到过这个阶段，但内容/度量拿不到）· **⛔ 私有存储**（只有画布或豆包自己的存储里才有，公司侧结构上读不到——P0 已裁决不去读）

| 行 | 负责岗（seats slug） | 公司侧现在能看到吗 | 缺什么 |
|---|---|---|---|
| B1 命题与投放目标 | `editor-in-chief` | ✅ `/state`、`/next`、`/tree`；写域 `brief.md` | 投放目标（给谁看/什么情绪/预期完播）没有结构化字段，只在 `brief.md` 正文里 |
| B2 选题与热点 | `trend-scout` | 🟡 席位存在、写域 `research/trend-*.md`；**无专用路由**，靠 `/log` 与文件 | 没有"热点条目"的结构化记录（哪条点、时效、被谁采纳）；采纳关系无法追 |
| B3 资料与专业知识 | `research-librarian` | 🟡 写域 `research/notes/*.md`、`research/sources.md` | 来源可信度/引用是否进了正文，无字段；按需岗的 `trigger` 已在 seats 里但**没有事件触发器** |
| B4 剧本 | `screen-writer` | ✅ 闸 `G-script` 有记录（`/gates` 的 `records`） | 豆包线 **12 字段脚本格式**（§10.2 备注 C6）在公司侧完全没有对应结构——剧本与豆包脚本之间的接缝不可见 |
| B5 美术基准/风格锁 | `art-director` | 🟡 写域 `art/look.md`、`art/palette.md` | `styleAnchor` 与豆包**风格锁**是否真的锁定、`force:true` 有没有作废过脚本，公司侧一无所知 ⛔（`doubao_style_lock` 状态在豆包侧） |
| B6 分镜表拆解 | `storyboard-artist` | 🟡 闸 `G5-canvas-approve`；写域 `storyboard/shots-*.md` | **镜数 / 每镜秒数 / ASL** 拿不到 ⛔（分镜表正文在画布节点里）；`/tree` 只知道"到过 storyboard" |
| B7 角色/场景参考图 | `illustrator` | 🟡 写域 `illustrations/index.md` | 三视图/干净参考图是否真生成、体量体检有没有过 ⛔（图在画布/豆包资产库）；`asset-librarian` 的 `library/assets/audit/*.md` 是人工写，非自动 |
| B8 镜头与运镜 | `dop` | ✅ 写域 `camera/lens-plan-*.md` | 3D-BOX 预演结果不可见 ⛔（`canvas_director_stage` 的 spec 在画布侧） |
| B9 视频生成与选段 | `generation-operator` | 🟡 闸 `G6-doubao-confirm`（按秒付费确认）+ 写域 `generation/log-*.md` | **段数 / 每段秒数 / 失败重试次数 / 实际花费** 全部缺 ⛔。`lib/costs.js` 的 `countVideoSegments` 已就位但**无数可数**（见 §2 T1） |
| B10 连贯性与接缝 | `continuity-editor` | ✅ 写域 `verify/continuity.md`、闸 `G3-continuity` | SSIM 接缝体检数值 ⛔（`doubao_seam` 只回给会话） |
| B11 配音/音效/BGM | `sound-designer` | 🟡 写域 `sound/cue-sheet-*.md`、`sound/bgm-index.md` | BGM 是用户提供（版权）——**是否已归档、用了哪版**不可见 ⛔（`doubao_bgm` 的归档在豆包状态目录） |
| B12 字幕与卡点 | `post-editor` | ✅ 写域 `post/subtitles/*.srt`、`post/edl-*.md` | ASR 实测条数 vs 脚本台词条数的差、卡点评分 ⛔ |
| B13 封面与标题 | `cover-designer` | 🟡 写域 `covers/plan-*.md`、`covers/index.md` | 标题由人给（插件不改字）——**人给的原文**没有落公司侧，事后无法追溯 |
| B14 发布与平台适配 | `publisher-tool` | 🟡 闸 `G7-publish-confirm`、写域 `publish/record.md` | 实际投稿结果（可见性、平台版式自检 `layout-changed`）⛔。**另有硬伤：`tools_allow` 是空数组**（见 §2 T6） |
| B15 数据跟踪 | `readthrough-analyst` | 🟡 写域 `analytics/perf-*.md` | 完播/3 秒留存/点赞转粉/评论区情绪——**没有任何结构化落点**，`/tree` 的节点只有 `stages[]`（见 §2 T5） |
| B16 反馈与二次迭代 | `audience-listener` | 🟡 写域 `audience/feedback-*.md`、`audience/drop-points.md` | "哪一秒掉点 → 回灌 B6" 的回灌链不可见：掉点数据没有和 `unit`/镜号绑定 |
| B17 合规 | `compliance-reader` | ✅ 写域 `compliance/review-*.md`、闸 `G7` | 「发布前必上」这条**没有强制校验**在 `checkInputs` 里（可被跳过） |

**最缺的三项**：B9（段数/秒数/花费——花费中心按秒口径整条空转）、B15+B16（数据回流无处落，拆解树只有阶段名）、B6（镜数与每镜秒数，预算单的前置，全部 ⛔）。

---

## 2 P1 任务拆分

写域约定：**公司侧** = `index.js` / `lib/*` / `seats/*` / `tests/*`；**共用层** = `library/`、`production/`；**作品目录** = `worksRoot/<作品>/`（插件只读）。

### T1 视频段台账：把段数与秒数写进公司自有记录 ⭐（P1 的主线）

- **目标**：`countVideoSegments` 从"无数可数"变成能出 `segments`/`seconds`/`cents`；且**同一集多段不再被折叠成 1 段**。
- **要改的文件**
  - `lib/costs.js`：`countVideoSegments` 的去重键由 `${work}::${unit}::${stage}` 改成带段号的键（`${work}::${unit}::${stage}::${segment}`），无 `segment` 字段时退回旧键并记 note。
  - `lib/tools.js`：新增工具 `company_record_video`（写 `stage_log`，参数 `work/line/unit/segment/seconds/source/model/attempt`）；把工具名加进 `KNOWN_TOOLS`（现表 `:93-94` 只有 canvas_* 与 doubao_status/ffmpeg_status/selfcheck/delivery，**没有 `doubao_clip_register`，也没有任何 `company_record_*`**）。
  - `index.js`：新增路由 `POST /api/content-company/video/segment`（供宿主/插件侧调用，与 `costs/scan` 同级；写一条 `event:'video-segment'`、`stage:'generating'` 的 `stage_log` 行）。
  - `seats/generation-operator.json`、`seats/doubao-video-tool.json`：`tools_allow` 追加 `company_record_video`。
  - `tests/costs.test.js`：多段不折叠 + 缺秒数仍报 unknown。
- **写域**：只写 `stage_log`（宿主存储）。**不给任何席位开作品目录新写域**，与 §十一 P0「数据由宿主写、公司席位层只读」一致。
- **由谁写**：`generation-operator` 会话——它已白名单 `canvas_production_status` / `canvas_node_status` / `doubao_status`，**读得到**每段的状态与产物，再由它调 `company_record_video` 写进公司自有记录。**公司侧绝不直接读画布私有存储**（P0 已裁决否掉：`canvas-data/*/production/default.json` 只有阶段机 history，`canvas.db` 是 sqlite 无驱动）。
- **画布侧需要的最小改动**：**零改代码也可跑通**——路径 (a) 由 `generation-operator` 会话读 `canvas_production_status` 后逐段上报；若要做到不依赖会话自觉，才需要路径 (b)：画布插件在一段生成结束时主动 `POST /api/content-company/video/segment`（改动落在画布插件的生成完成回调，约 15 行）。**选 (a) 还是 (b) 见 §4 Q1**。
- **验收标准**：`/api/content-company/costs` 对一部有 3 段（各 10 秒）影像作品的作品返回 `segments:3`、`seconds:30`、`cents = 30 × 单价 × 100`；缺秒数时 `cents:null` 且 note 说明；`/api/content-company/log?event=video-segment` 能逐段列出。
- **预计行数**：约 130（route 40 / costs 键改 15 / tool schema 35 / seats 4 / tests 40）。
- **并行性**：可与 T2、T3、T6 **并行**（不同文件）；与 T5 **串行**（两者都改 `lib/costs.js` 与 `/tree` 读取侧）。

### T2 拆解树加度量（B15/B16 回流的落点）

- **目标**：`/tree` 节点从 `{work,unit,line,stages[]}` 扩成可带 `metrics`，让 A20/B15 的回流有地方挂。
- **要改的文件**：`index.js` 的 `tree` 路由（:791-808，按 `stage_log` 里 `event:'metric'` 聚合）；`lib/tools.js` 加 `company_record_metric`（参数 `work/unit/metric/value/source`）；`seats/readthrough-analyst.json` + `seats/audience-listener.json` 的 `tools_allow` 追加工具名；`tests/`。
- **写域**：`stage_log`（结构化行）。文件侧仍归各自 `analytics/perf-*.md`、`audience/drop-points.md`，**不开新目录**。
- **验收标准**：写入 `完播率`/`掉点秒` 后 `/tree` 对应 `unit` 节点带出该值；写不进未知 metric 名要报错而不是静默。
- **预计行数**：约 90。**并行性**：与 T1 串行（同文件区），与 T3/T4/T6 并行。
- **已落地（P1）**：比原计划多一处——白名单是**三席**（追加 `seats/benchmark-analyst.json`，热点条目的采纳事实也要能回流）。metric 走**受控词表**（`COMPANY_METRICS` 九项 + `normalizeMetric`/`checkMetricValue`）而非自由字符串：否则「完播率/完播/completion」会散成互不相认的键，回灌链对不齐。metric 行 `stage` 恒 null ⇒ 不会给 `/tree` 的 `stages[]` 凭空添一态误导前置判定。测试 `tests/metric-ledger.test.js`（14 条）。

### T3 G2 闸在影像线的落地（B6 分镜质量）

- **目标**：影像线走 `shots_ready` 时有质量闸记录可查，`checkInputs` 对缺镜数/缺秒数的分镜表打回。
- **要改的文件**：`lib/tools.js`（`checkInputs` 的 video 线阶段前置 + 新增闸 id 若要新闸）、`tests/`。
- **验收标准**：未登记分镜（无 `storyboard/shots-*.md` 或闸未过）时 `company_assign stage:shots_ready` 返回 `ok:false` + `missingGates`。
- **预计行数**：约 60。**并行性**：与 T1/T2 并行（只碰 `lib/tools.js` 的 `checkInputs` 区，与 T1 的 KNOWN_TOOLS 区不同段落，**同文件需串行或分 PR**）。

### T4 四岗会话化（详见 §3）

- **要改的文件**：`seats/market-researcher.json`、`trend-scout.json`、`research-librarian.json`、`benchmark-analyst.json`（补 `trigger` 与产出契约口径）、可能 `docs/SEAT-MAP.md` §三。
- **预计行数**：约 40（纯 json）。**并行性**：完全并行，零代码。

### T5 花费中心按秒出预算单（B1 预算单）

- **目标**：`/costs` 能同时显示"已花（measured）"与"预算（estimate）"，预算按 `镜数×秒×单价` 出。
- **依赖**：T1 的段/秒数据 + `readVideoUnitPrice`（已读 `body.canvasConfigPath`）。**单价数值本身要用户拍板**（§4 Q2）。
- **要改的文件**：`index.js` 的 `summarizeCostRows`/`costs`、`lib/costs.js`、`tests/costs.test.js`。
- **预计行数**：约 110。**并行性**：与 T1、T2 **串行**。

### T6 修两处席位契约硬伤（低成本、先做）

- `seats/publisher-tool.json`：`tools_allow` 为 **空数组** 但 `output_contract.paths` 有 `post/成片.mp4`、`publish/record.md` ⇒ 验收永远判 incomplete。
- `seats/canvas-tool.json`：`paths` 写成中文散文（`画布项目/分镜表节点`），`matchContractPath` 结构上不可能命中 ⇒ 写权守卫对它形同虚设。
- **要改的文件**：仅这两个 json（改成可判定形式或显式标 `contract:'n/a'`，口径见 §4 Q3）。
- **预计行数**：约 15。**并行性**：完全并行。

### T7 B17「发布前必上」强制化

- **要改的文件**：`lib/tools.js`（`checkInputs` 里 `publish` 前置要求 `compliance/review-*.md` 存在 + 闸记录）。
- **预计行数**：约 30。**并行性**：与 T3 同文件同区，**串行**。

### T8 派单/验收回执带上产物清单（让 B2/B3/B5 的 🟡 变 ✅ 的最小一步）

- **目标**：`/gates` 与 `/accept` 回执里带上该阶段期望产出与实际落盘文件的对照，不必读文件正文就能判断有没有交付。
- **要改的文件**：`index.js`（gates :526、accept :571）、`tests/`。
- **预计行数**：约 70。**并行性**：与 T1/T2/T3 并行。

**任务条数：8 条**（T1–T8；其中 3 条互相串行：T1→T5、T2→(与 T1 串行)、T3→T7）。

---

## 3 四岗会话化（`market-researcher` / `trend-scout` / `research-librarian` / `benchmark-analyst`）

| 岗 | 现有写域 | 触发（seats 里是否已有 `trigger`） | 需要新路由吗 | 与现有写权冲突 |
|---|---|---|---|---|
| `market-researcher` | `research/market-*.md`、`research/candidates.md` | 有（brief 段） | **不需要**，`dispatch` + `accept` 足够 | 无。`research/` 是它的命名空间，别人没占 |
| `trend-scout` | `research/trend-*.md` | 有（brief 段，常驻） | 不需要 | **同目录不同前缀**（`trend-` vs `market-`），pattern 不重叠 ⇒ 不冲突；但两岗同写 `research/` 目录，验收按文件名前缀判，别按目录判 |
| `research-librarian` | `research/notes/*.md`、`research/sources.md` | 有（bible 段） | 不需要 | `research/sources.md` 是**单文件**，多岗引用时只有它能写 ⇒ 保持"引用登记归 librarian"；其他岗想加来源只能写自己前缀文件 |
| `benchmark-analyst` | `benchmarks/*.md` | 有（brief 段） | 不需要 | 无 |

结论：**四岗只需 `dispatch`，不需要任何新路由**。缺的是「产出被谁采纳」这条链——若要可见，走 T2 的 `metric` 机制（记录"采纳了某热点条目"）而不是给四岗开新目录。另外注意 `library/` 已在 `RESERVED_WORK_NAMES`（`lib/tools.js`）里，不会被误当成 workId。

---

## 4 不明处清单（Q1–Q7 已全部裁定，2026-12-11 归档）

原清单是「请用户拍板」。**现在七条都有结论**，逐条记下裁定与落点，避免后面有人重新讨论一遍。

- **Q1 段数/秒数由谁上报** → 选 **(a) 会话自觉上报**：`generation-operator` 调 `company_record_video` 逐段上报（已落地，工具在 `index.js:650` 导出）。**不改画布插件**。(b) 那条（生成回调里主动 POST）留作可选增强。**漏报可见化**归 Q4：缺数清单会把「有段无数」的对象点名出来。
- **Q2 每秒单价** → **不写死在公司侧**。`readVideoUnitPrice`（`lib/costs.js:50-62`）从画布配置读 `production.videoUnitPricePerSecond`，读到才算钱、读不到返回 `{unitPricePerSecond:null, note}`。要按 6 元/秒计费就在画布设置里设（`canvas_production_set_price`），改价不影响已批准的预算单指纹。
- **Q3 契约 `paths` 写成非路径中文** → **显式承认「工具型/零写权席位不判文件契约」**，不改中文伪路径。落法：顶层 `write_authority:"none"` + `paths:[]`（现 2 席：`production-planner`、`canvas-tool`，见 `docs/SEAT-MAP.md:67-68`），判定走 `contractMustAnswer`/`isZeroWriteSeat` 的通用字段口径，**不按席名特判**；「刻意零写权」与「漏写契约」回执措辞必须不同。
- **Q4 回流数据从哪来** → **要自动化，不能靠人工填**（用户 m01046 原话：「平台有接口的直接接口拿；自动化平台截图 ocr 识别；回流数据每天都要拿，持续跟踪分析，给后续动作调整给出辅助决策」）。分工刻意为两层：**取数**在宿主侧做（平台有接口走接口，没有就浏览器截图 + 视觉识别），**收数与分析**在公司侧做——`company_record_metric` 落流水（受控词表 + `source` 必填），新增分析面出「今天缺哪些数」（缺数清单）与「趋势/掉点异常 + 下一步建议」（日 digest），并配每日节律。取数源仍不在公司插件手里，这一条不变。
- **Q5 是否按秒出预算单** → **仅在 `/costs` 与预算闸展示，不把 `production/budget.md` 放开写权**。`production-planner` 保持零写权（`docs/PLAN-ONE-PLUGIN.md:317`、`:368` 的 P0 不变）；它缺的花费数据源已由 T5 打通（`countVideoSegments` + `readVideoUnitPrice`）。
- **Q6 豆包 12 字段脚本格式** → **公司侧不再建一套 12 字段校验器**（同一规则两处维护必然漂移，豆包 `doubao_script_submit`/`doubao_shot_check` 已在校验）。公司侧只做**引用**：`G-script` 闸证据带豆包校验结论（过没过、何时、结论文件在哪），读不到就写 `unknown` 并说明去哪看，**绝不代替豆包声称已校验**。12 字段清单将来作为**模板资产**进 `library/prompts/`（归 `prompt-curator`，该岗未开工）。
- **Q7 B7/B8/B10/B11 的 ⛔ 项** → **不给 `asset-librarian`/`continuity-editor` 增加「回抄一条结构化行」的义务**（席位契约不加必填字段）。存在性一律**读盘**得出：B7 参考图是否真生成 → 已由 T8「期望产出 vs 实际落盘」对照覆盖；B8 SSIM 数值 → 留在 `doubao_seam`（只报数据、不改片）；B10 BGM 归档 → 读豆包 BGM 归档目录，进闸证据；B11 预演 spec → 留在画布 3D-BOX。
