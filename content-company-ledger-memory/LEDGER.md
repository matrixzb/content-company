# 项目台账 · 当前状态


- [0299] **补档 15/15 完成（23:44–23:50）**：2026-12-10～12-11 的中段（15 段 / 242 行正文）已逐字进 `_ledger-archive/2026-12/week2/LEDGER-archive.md`，
  seg01→seg15 顺序连续、零重复；校验＝每段在归档文件中逐字命中 15/15 且 LEDGER 无残留（`residue:false`）。不变式已修好。
  真相源＝`_backup/LEDGER.pre-1813.recovered.md`（B＝L32..L278，34081 chars）；切片＝`/tmp/seg01.md`…`/tmp/seg15.md`；工具＝`node /tmp/archive-seg.mjs N --label=… [--dry]`
  （条目与 newActive 全由 node 在 LEDGER.md 现文内切 ⇒ 零转述；四道不变式不过就不落盘；插件随后把批次 hash 重画成它自己的口径，内容不变）。
  ★ 教训（kind 守卫错）：`ledger_archive` 三次被打回的根因＝**凭被截断的显示文本复述**（15K/26K 省略）⇒ 逐字只能从快照或台账现文取；
  本会话无 `ledger_*` 工具、`command -v ledger` 无输出 ⇒ 走「盘上复刻插件归档」，并如实补 L0/L1 日志（标注非插件所写）。
> 结构：项目目标 → 当前状态 → 进行中 → 下一步 → 关键锚点。条目行首 `[ccN]` = 会话编号。

## 项目目标

content-company：把「网文线 + 视频线」已有插件能力编排成一条可追溯的流水线（岗位排班表，不是抢单公司）。
模型 `Work ── Stage ── Seat ── Handoff`；MVP = 骨架 + 网文线只读贯通，全程零生成调用。

## 历史（已归档，本段不再展开）

- 2026-12-07 建仓与骨架段（[cc1]–[cc4]：设计案 v1 / stage-map / 插件壳 / ADR 0001-0003 / 迁移单与任务书）已挪进
  `_ledger-archive/2026-12/week2/LEDGER-archive.md`；细节在 `docs/design.md`、`docs/stage-map.md` 与 `docs/` 里的 ADR。
- 2026-12-10 ～ 12-11 的 P1（T1–T8）、回流分析三路由、面板接线等条目仍在本文件下方段落；需要时同样按段归档。

- **开工令已到**（User said m00347：「补完之后，按已定稿的口径开工」）⇒ roleflow 第一期 M0 开始动手：范围＝把网文八岗从 preset 侧迁进专家库入库通道，
  插件侧只写 roleflow 编排层；代码只在本 worktree，**不 commit、不 push**（仍待单独批准）。




- [df99] **M0 开工（本会话）**：口径按 18:10 定稿执行——库里单真相源 + 一次性迁八岗，代码只在本 worktree，不 commit 不 push。
- [df99] **侦察结论（实测）**：本 worktree 就是主检出 `/Users/wingzb/deepseek-harness/content-company`（`git worktree list` 只有一条、分支 main、HEAD `de1cf34`），
  与「代码只在本 worktree」并存 ⇒ 库里 `default-workspace/expert-library-source/` 与 `~/.dsh` 都在 worktree 外，写入需逐步申请 sandbox 升级（不批量开 full-access）。
  本机无独立 worktree：`deepseek-harness/` 下无 `*-worktree*` 目录、`git branch -a` 仅 main。
- [df99] **待实测的关键前提**：定稿引用的「库里可注册指本地目录、无 upstream 的条目」——本机无源码可读（app.asar 内未落盘的 `dsh-expert-library/lib/index.js:1625-1641`），
  只能靠运行时实证：本机已装 `dsh-expert-library` v0.4.0（插件 id `dsh-expert-library`）。M0 第一步＝用插件的 inspect 通道读出源注册表 schema，再决定怎么写 sources.json。
- [df99] **八岗落盘实况已核**：preset 侧 `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/merged/custom/` 实有 8 个 `custom-*.md`（8 岗全在，含 triggers）；
  库里 `library-data/curated/custom/` 只有 `expert-selftest.md` ⇒ 迁移 = 把 8 个 frontmatter+正文 转成库的 `expert/v1` 条目写进 curated/custom，再让 rebuildMergedView 生成合并视图。

  这样单次调用只带 ~60 行台账而不是 285 行（成本从 ~25K 降到 ~7K 字符）。


- [df99] **★ 更正一条被写进 D5/D7/D8 的前提**：八岗在 preset 侧**没有 triggers、没有 model、没有 tools**。实测
  `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/merged/custom/custom-*.md` 的 frontmatter 只有 `name` + `description`；
  `expert-sources/custom-experts.json`（顶层键 `customExperts`，8 条）字段全集＝`slug,name,description,prompt,division,enabled,createdAt,updatedAt`；
  `grep -c triggers /Users/wingzb/deepseek-harness/default-workspace/build/dsh-expert-library/lib/*.js` ⇒ **零命中** ⇒ triggers 不是专家源/库条目字段。
  旧说法来自压缩摘要转述的 `~/Desktop/dsh-expert-runtime-plan.md:41`，那是编排层派子代理的路由口径，不是库条目格式 ⇒ M0 写码前先重证「调度靠什么字段选岗」。
- [df99] **八岗 division 实测**：总编 project-management／主笔·设定圣经·去味改写 documentation-writing／网文运营 operations-growth／
  AI 读者模拟组 research-analysis／连续性校对·网文审稿人 qa-testing（全部 enabled:true）。
- [df99] **M0 落点已确认（不必靠运行时 inspect）**：库插件源码在 `/Users/wingzb/deepseek-harness/default-workspace/build/dsh-expert-library/`（`lib/index.js` 104KB、`lib/tools.js` 147KB、`lib/expert-profiles.js`、`lib/summon-preset.js` 可读）；
  库的源仓库＝`/Users/wingzb/deepseek-harness/default-workspace/expert-library-source/`（git 仓库，`library-data/roster.json` schema `library/v1`，
  其 `source_roster` 现指 preset 侧 `merged/roster.json` ⇒ 今天库里仍是 preset 的下游，M0 要倒转的正是这条方向；`VERSION` 0.1.1 / entries_total 900 / entries_live 642 / occupations 21）。
  库里 README 自己写了第二条消费方式＝「`kind: custom` 指本地路径」⇒ 库里单真相源无需改插件。
- [df99] **下一步（M0 第 1 动作，按序）**：① 实跑 `node --test tests/` 取当前回归基线（我记的 256 与另一会话记的 216 不一致，以实跑为准）；
  ② 读 `build/dsh-expert-library/lib/` 里选岗路径（`summon-preset.js` / `index.js`）定字段契约（`division`？语义匹配？）；③ 再写 `sources.json` 的 kind:custom 条目 + 一次性迁移脚本。仍未改任何文件、未 commit、未 push。

- [e4c6] **M0-③ 验收：未生效（实测，00:21）** — 两份花名册都不含八岗：源仓 `library-data/roster.json` 与 preset 缓存
  `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/merged/roster.json` 的 `novel-` 命中数都是 **0**；
  全机只有源仓 `library-data/curated/custom/novel-chief-editor.md` 一处提到这些 slug（grep -rl 在 library-data/config 里唯一命中就是它自己）。
  ⇒ 八岗文件已入库但**没有任何索引引用它们**，选岗时看不见。缺的是「把 custom 条目登记成一条专家来源 + 重建合并视图」。
- [e4c6] **更正我此前的误判**：并不存在 `~/.dsh/plugins/dsh-expert-library/` 这个运行态目录（find 全 ~/.dsh 只有 `.agent-presets/expert-orchestrator/*`）。
  23:19 那个 mtime 是**源仓自己**的 `library-data/`（df99 的 commit `6b94d86`），不是运行态落地。app.asar 内 grep `curated/custom` 无命中（asar 不可 grep，非结论）。
- [e4c6] **机制线索（README L5-L10）** — 消费方式＝插件「专家来源」加一条：`kind: download`（指仓库 tarball）或 `kind: custom`（指本地路径）；
  更新＝重跑 `node tooling/collect.mjs` → 覆盖本目录 → commit + tag；校验＝`shasum -a 256 roster.json` 前缀 == VERSION 的 `roster_sha256_16`。
  基线 total 900 / live 642 / shadowed 258。**`tooling/collect.mjs` 不在本仓**（仓内无 scripts/），所以八岗要进 roster 走的是上游采集仓，或走 `kind: custom` 直连本地路径。
- [e4c6] **口径待确认（不重复别人在做的步）** — df99 已做入库与 commit（库仓是独立 git 仓，非 content-company），
  我这轮只做了只读验收；下一步「登记专家来源」由谁做需用户裁定，避免两个会话改同一处。

## [010e] 2026-12-13 01:14 我（本会话）核完的实况 —— 上面 [e4c6] 三条结论已被推翻，勿再用

- [010e] **八岗已生效 8/8**（[e4c6] 的「选岗时看不见」是误判）：判据错在按库内 id 查 —— 运行时认的是 `custom-<md5(id)前8位>` slug（算法见 `default-workspace/tooling/write-custom-experts.mjs`）。实测 8/8 命中 `custom-experts.json`（novel-chief-editor→custom-043401b3 网文总编 等）。
- [010e] **脚本路径核准（我上一行原先写错成 `expert-library-source/tooling/`，那里没有 tooling/）** — tooling 在两处：`default-workspace/tooling/` 与 `default-workspace/build/dsh-expert-library/tooling/`（`collect.mjs` 410 行、`write-custom-experts.mjs` 91 行、`add.mjs`）⇒ [e4c6] 说「`tooling/collect.mjs` 不在本仓」也对了一半：不在 `expert-library-source/` 仓内，在 mirror 工作区里。
- [010e] **M0-⑤⑥ 已闭合**：反向 ingestion 已存在 = `default-workspace/tooling/write-custom-experts.mjs`（91 行，默认 dry-run 落 `build/custom-experts.staged.json`，`--apply` 原子写 `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/custom-experts.json`，注释自带契约出处 index.js:1348-1372 / :1371 saveCustomExpertsAtomic / tools.js:243 loadCustomExperts）。⇒ 方向已正（库→运行时），不需新建 ingestion。
- [010e] **库仓 commit 更正**：`24522e3`（首次入库）→ `cd96bd2`（八岗入库 + 接线脚本）；`6b94d86` 是误记。库仓根 = `/Users/wingzb/deepseek-harness/default-workspace`（**不是** `/Users/wingzb/xiaohongshu-mcp/...`）。
- [010e] **来源 kinds 实测**：`download` / `custom` / `legacy-frozen`；`custom` 启用需一次性 `ackRisks:true`（落 `confirmedAt`），扫描命中＝硬拒。运行时现有 4 来源全 `download`，无 local 来源目录；八岗走的是 custom-experts.json 通道而非 roster 来源通道（两种合法形状）。
- [010e] **两个会话同时在改台账**（[e4c6] 与 [010e]）：已按上文标注口径归属，后续我以实测为准、不重复 df99 的入库动作。
- [010e] **M0 进度**：①基线 256/256 pass ②`roleflow-identity` 脚手架已委派成员 `rf-m0-scaffold`（写 `content-company/roleflow-identity/`，要求宿主 API 出处实测 + 测试跑绿；尚无文件落盘）③④⑤⑥ 已闭合。

## [010e] 2026-12-13 01:45 — ⚠️ 旧工作区已从盘上消失（待用户确认是否有意）
- 实测：`/Users/wingzb/xiaohongshu-mcp` **整个目录不存在**（`find /Users/wingzb -maxdepth 3 -type d -name '*xiaohongshu*'` 空；`~/.Trash` 无）。全盘 `DECISIONS.md` 只剩两处：本仓 5 行（stub，见下）、default-workspace 16 行。
- 本仓决策记忆＝**卡片制**，`decisions/D1.md…D12.md`（12 张 + INDEX 缓存，重算于 12-12 01:20）；`content-company-ledger-memory/DECISIONS.md` 自 12-07 20:07 起就是 5 行 stub（与 D4「记忆落地本仓」同一时刻）⇒ 「见 D<n>」读卡片，勿 grep stub。
- 之前引用的「1336 行 DECISIONS.md、D3@1272、D22@1005、D34@1207」属旧仓那份，**D13…D54（含 50 条补录）现已不在盘上**；归档 `week2/LEDGER-archive.md`（324 行，mtime 12-12 23:50）内不含 D13+ 正文；`~/.dsh` 插件数据里无旧仓日志副本；memory 目录未进 git ⇒ 无 git 可恢复。
- 可恢复面：只有我压缩块里带过的那部分标题/口径（b21/b23 等，`decompress` 可回看）⇒ 若需要，只能**部分重建**，不是逐字全量。
- 未受影响：本仓 LEDGER 94 行、卡片 D1–D12、归档 324 行、基线测试 256/256、八岗 8/8 生效。


## 变更登记（插件自动维护）

> 这张表由插件**自动**维护：每次写台账 / 归档追加一行，只留最近 12 条（条数可在设置里调，项目清单里的 `changeRegisterMax` 优先）。
> 完整历史在活动日志的 `L0-ledger-changes.md`（用 `ledger_log({view:"audit"})` 查）。

- 2026-12-13 01:48:02 (append) [61db] +7 行 → 82 行 · revision→220
- 2026-12-13 00:23:08 (append) [61db] +12 行 → 65 行 · revision→219
- 2026-12-12 23:50:58 (archive) [0299] -16 行 → 83 行 · revision→218
- 2026-12-12 23:50:57 (archive) [0299] -16 行 → 99 行 · revision→217
- 2026-12-12 23:50:57 (archive) [0299] -16 行 → 115 行 · revision→216
- 2026-12-12 23:50:57 (archive) [0299] -16 行 → 131 行 · revision→215
- 2026-12-12 23:50:57 (archive) [0299] -16 行 → 147 行 · revision→214
- 2026-12-12 23:49:30 (archive) [0299] -16 行 → 163 行 · revision→213
- 2026-12-12 23:49:30 (archive) [0299] -16 行 → 179 行 · revision→212
- 2026-12-12 23:49:30 (archive) [0299] -16 行 → 195 行 · revision→211
- 2026-12-12 23:49:30 (archive) [0299] -17 行 → 211 行 · revision→210
- 2026-12-12 23:47:34 (archive) [0299] -17 行 → 228 行 · revision→209
