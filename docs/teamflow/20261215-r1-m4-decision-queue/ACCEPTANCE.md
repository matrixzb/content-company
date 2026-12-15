# M4 决策队列 · 验收报告（ACCEPTANCE）

- 日期：2026-12-15 ｜ 验收人：产品/验收负责人（agent-18）｜ 分支：main（改动未提交，待收口）
- 依据：本任务夹 PRD.md（13 条 AC）、TECHNICAL.md（架构蓝图）、QA-REPORT.md（第 1 轮）＋ 验收阶段独立复核。
- 环境说明：注入文本所指 products/<product>/AGENTS.md 在本工作区不存在（QA 已同判），团队规则以任务夹文档与仓库实测为准。

## 一、验收结论

**✅ 通过。** 13 条 AC 全部有已执行检查佐证且验收阶段独立复核通过；未发现缺陷；架构与蓝图一致。遗留 3 项人工补测/裁定事项（环境限制或待 wingzb 裁定，非代码缺陷），不构成验收阻塞。

## 二、验收阶段独立复核（不依赖 QA 转述）

| # | 复核项 | 方式 | 结果 |
|---|--------|------|------|
| 1 | 三套测试全绿 | 验收现场重跑 `node --test roleflow/tests/`（72/72）、`roleflow-identity/tests/`（15/15）、`tests/`（278/278），退出码均 0 | ✅ 365 过 0 败，与 QA/dev 一致（AC-12） |
| 2 | askedOf 唯一实现 | grep 全仓：`export function askedOf` 仅在 roleflow/lib/taskflow.mjs:161；host/notify 均消费同一函数 | ✅ 无重复实现/漂移（AC-1） |
| 3 | 身份闸收敛 | host.mjs 内 identityGate/auditIdentityReject 共 13 处引用，reject/revise/close/commit/accept 共用同一闸 | ✅ 唯一收敛（AC-4/5） |
| 4 | inbox 表入清单 | store.mjs:31 TABLE_INBOX 常量；:89 tables 清单 8 张表含 inbox（蓝图警示的漏加清单坑已避开） | ✅（AC-7/8/9 持久化基础） |
| 5 | 隐式默认移除 | host.mjs:291 注释在案「移除 `fill || decision.byFill` 隐式默认」，全文无残留实现 | ✅ 本期唯一既有行为改动落地（AC-5） |
| 6 | 工具面 17→21 | 运行时 import descriptors.mjs 实测 TOOL_DEFINITIONS.length=21、TOOL_NAMES.length=21 | ✅（AC-2/7/10/11 工具入口） |
| 7 | 新工具 handler 装配 | index.js 含 roleflow_decision_reject/revise/close/inbox 四工具注册与 handler | ✅ 无「descriptor 有、handler 缺」静默坑 |
| 8 | 投递挂钩层级 | index.js:29 import queueDelivery；:117-124 handler 层调用＋catch 不冒泡（AC-8 投递失败不阻塞） | ✅ 符合蓝图「挂 handler 层」口径 |
| 9 | 面板降级状态 | client.js 含 decisionsNotBuilt/decisionsQueueFailed 占位与 queue 聚合分支 | ✅ P1 代码层达成（AC-13） |

## 三、AC 逐项验收

| AC | 判定 | 佐证（QA 执行检查 ＋ 验收复核） |
|----|------|------|
| AC-1 askedFill 落账＋读取回退 | ✅ | askedOf 唯一实现（taskflow.mjs:161）；check-askedof 12/12；decision-queue.test 用例覆盖；不迁移不 bump version |
| AC-2 按人 pending 队列 | ✅ | board(store,{askedFill})（host.mjs:507 区）；归组/字段/过滤/空队列 [] 用例过 |
| AC-3 处理完即出流 | ✅ | applied/close 出流用例过（测试 :469/:442） |
| AC-4 身份核验 not_asked＋审计 | ✅ | identityGate 三路拒绝均 auditIdentityReject（含实际身份与 askedFill）；not_asked 与 not_proposer 错误码可区分 |
| AC-5 fail-closed＋移除隐式默认 | ✅ | 未注入 deps⇒identity_unavailable；host.mjs:291 移除注释在案（验收复核 #5） |
| AC-6 既有链不回退、回归全绿 | ✅ | 身份闸位于 stale→authorize→soaGate 之前；host.test.mjs 仅机械补 stub、断言语义不变；三套 365 全绿（验收复核 #1） |
| AC-7 两级投递 | ✅ | notify.mjs queueDelivery：inbox 必落＋transport 推送 best-effort；transport 经宿主服务组装（index.js:83-105）；IM 留口子注释 |
| AC-8 投递失败不阻塞 | ✅ | queueDelivery 异常全包＋二次兜底；index.js:124 catch 不冒泡（验收复核 #8）；notify-smoke 11/11 |
| AC-9 收件箱按人可查 | ✅ | listInbox(store,{humanId,askedFill,undeliveredOnly})（store.mjs:572 区）；inbox-store-check 全过 |
| AC-10 打回续问 | ✅ | rejectDecision 轮次入账＋rejectFollowup 向 subagent_ref 原会话 send_message、不新建子代理 |
| AC-11 ref 缺失降级 | ✅ | index.js:150 降级收件箱＋明示原因；skipped 三口覆盖 |
| AC-12 测试覆盖 | ✅ | decision-queue.test.mjs 17 用例（≥7 场景要求）；未对 roleflow/tests 跑 vitest；三套全绿（验收复核 #1） |
| AC-13 面板待答数（P1） | ✅（代码层） | overview 聚合按 askedHuman 归 Person 行；失败/未启用保留占位并说明；浏览器实渲染列人工补测 |

## 四、架构一致性（M3 质量门）

- 蓝图 12 模块落点逐一核验，接口契约全部达成；装配顺序正确（store→taskflow→identity→notify→host→descriptors→index→client）。
- 无重复实现：读取回退收敛于 askedOf，身份闸收敛于 identityGate；验收复核 #2/#3 独立确认。
- 已记录偏差（QA 申报、验收认可，非缺陷）：① `loadIdentityHost(ctx)` 需 ctx 实参（蓝图为略写，fail-closed 语义不变）；② identity 多命中归 `identity_unavailable` 而非 `not_bound`（契约仅两值时取 fail-safe 方向，文件头注明理由）。

## 五、意见与遗留

1. **人工补测（环境限制，非缺陷）**：① AC-13 面板浏览器实渲染（沙箱不可启动浏览器）；② 会话推送真实投递（需宿主 ctx 服务运行中实测）。判据与方法见 QA-REPORT 第五节。
2. **待 wingzb 裁定（合同内待确认项）**：.gitignore 两项——① 记忆目录恢复入库（删 50-51 行）vs 维持忽略；② 是否补 .vscode/ .idea/。dev 已给出实测证据与确认后单次 edit 方案，裁定前未动文件（符合硬前置）。
3. **收口建议**：验收通过后统一提交（9 改动文件＋3 新文件＋任务夹文档）；若裁定恢复入库，commit 阶段一并 `git add content-company-ledger-memory/`；不 push（遵守工程约束）。
4. **文档约定**：docs/teamflow/memory.md 本需求未引入新约定/技术栈决策、已知待办无变化，按约定不写回。

验收结论：✅ 通过
