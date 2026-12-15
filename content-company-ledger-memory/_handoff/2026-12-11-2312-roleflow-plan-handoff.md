# 交接单 · roleflow-plan-handoff

> 写于 2026-12-11 23:12:39 · 会话 `5a88`
> **给下一个会话看的**。接手时先读这一份，再去读台账与决策记录。

## 这次做了什么

roleflow（专家团）插件规划前 3 段：① 底座与专家库口径定型（编辑部岗位＝固定槽位，专家＝从库选的填充）；② 现成底座实测并写进 docs/PLAN-ROLEFLOW-PLUGIN.md §2.5（dsh-expert-orchestrator 的 summon/任务板/reviewer 闸/经验池、A2A 有脚本未接线、dsh-company 已有常驻 Agent 原语）；③ 两项裁定落卡 decisions/D6.md（主编常驻会话、入库以专家库为准）与 decisions/D7.md（更正：rebuildMergedView 现成、custom-experts 实为 8 条已在 merged）；④ 用户裁「按方案 b 执行：新建 roleflow 插件，自建 Actor/Position/PositionFill/Intent，复用 ctx.agents.create + 面板事件 + restrictEmployeeTools」，并要求把后续工作搬到新会话。

## 当前状态（什么能跑、什么不能、什么是半截的）

纯规划阶段，未写任何插件代码、未改 plugin_manager。docs/PLAN-ROLEFLOW-PLUGIN.md（326 行）已按两层口径 + §2.5 改完，未 commit。台账：LEDGER.md 口径段、decisions/D6.md、decisions/D7.md（rev172）、JOURNAL.md T26（rev173，436 行）、_stash/2026-12/week2/2026-12-11-225200-5a88.md（6 条原语指针）。已知悬空引用待修：PLAN-COMPANY-PERSONA.md、docs/adr/0001-0006、teamflow-patch-guide.md、patch-teamflow-dryrun.yml 在 content-company 不存在（ADR 内容以 D1–D3 卡片存在）；目录 /Users/wingzb/workspaces/ 已消失。用户提过的 subagent-session-91b7755c-….json 本机不存在（已全盘搜过，别再搜）。

## 下一步

新会话按 b 开工，第 4 段＝包结构 + 能力清单 + 里程碑。开工前先核两件事（未定）：① `ctx.agents.create` 的 TS 契约位置（在 DSH checkout 里 grep `create(` 或插件类型定义）；② `~/.dsh/.agent-presets/expert-orchestrator/expert-sources/sources.json` 能否声明本地来源目录（决定入库闭环怎么写）。用户偏好分段输出：一段一个决定点，别一次性长篇。每回合收尾做 ledger_write + ledger_triage（压缩硬门）。

## 关键文件路径

/Users/wingzb/deepseek-harness/content-company/docs/PLAN-ROLEFLOW-PLUGIN.md（规划主文档，326 行，§2.5 现成底座 / §4.3 Position+PositionFill）
/Users/wingzb/deepseek-harness/content-company/content-company-ledger-memory/decisions/D6.md（主编常驻 + 入库走库 + 第一版范围）
/Users/wingzb/deepseek-harness/content-company/content-company-ledger-memory/decisions/D7.md（对 D6 的更正：合并器现成 / 8 条自定义专家已在 merged）
/Users/wingzb/deepseek-harness/content-company/content-company-ledger-memory/LEDGER.md（两层口径全文）
/Users/wingzb/deepseek-harness/content-company/content-company-ledger-memory/_stash/2026-12/week2/2026-12-11-225200-5a88.md（原语指针：index.js:14/:286/:688、applyPersona、rebuildMergedView 行号、8 个 custom id、roster 口径）
/Users/wingzb/deepseek-harness/content-company/node_modules/dsh-company/index.js（要复用的原语）

## 卡点 / 需要人拍板

无阻塞。两个待核事实（ctx.agents.create 契约 / sources.json 本地来源）只影响第 4 段细节。

---

## 去哪重读（真源，比本文件可靠）

- 活跃台账：`/Users/wingzb/deepseek-harness/content-company/content-company-ledger-memory/LEDGER.md`
- 关键决策：`/Users/wingzb/deepseek-harness/content-company/content-company-ledger-memory/decisions`
- 活动日志：`/Users/wingzb/deepseek-harness/content-company/content-company-ledger-memory/_ledger-log`（用 `ledger_log` 按需查）
- 归档：`/Users/wingzb/deepseek-harness/content-company/content-company-ledger-memory/_ledger-archive`
