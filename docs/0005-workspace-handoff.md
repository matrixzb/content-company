# 0005 · 切到 content-company 工作区后的接续单

写给**下一个会话**（工作目录 = `/Users/wingzb/deepseek-harness/content-company`）。上一段会话的工作区是 `default-workspace`，台账插件按词法边界拒绝对本仓 `ledger_init` / `ledger_lock`，所以本仓记忆当时寄存在那份台账里。换工作区后第一件事就是把它落地。

## 先读（按序）

1. `docs/0004-first-session-brief.md` — 开工简报，范围与验收 5 条的权威副本
2. `HANDOFF.md` — 从 dsh-company 借什么、必须重写什么、八席 slug
3. `docs/design.md` — 设计案 v1（三层复用边界 A 直调 / B 带闸 / C 只代准备）
4. `docs/0001`~`0003` — 三条已定 ADR
5. `docs/inventory-novel-line.md`、`docs/inventory-video-line.md` — 两份插件接缝盘点
6. 当时寄存的台账（在另一份工作区，跨仓读）：`/Users/wingzb/deepseek-harness/default-workspace/default-workspace-ledger-memory/LEDGER.md`，找行首 `[cc1]` / sessionTag `b00f` 的条目

## 到新会话立刻做的两件事

- `ledger_init`：以本仓为根，三件必备 = 活跃台账 / 长期决策记录 / 追加式归档目录。把上面第 6 项里 `[cc1]` 的进展搬进来（搬运而不是复制整份——那份里还有 default-workspace 自己的事）。
- 检查 `git config user.name/email`（当时为空，提交前要用户定）。

## 上一段会话的进行中状态（截至 2026-12-07 19:19）

- 已派两路成员，产物落点：`docs/stage-map.md`（画布十态 × 网文状态机 × 豆包 G0–G6，逐条标自动推进/人工闸，每个枚举带核过的 `文件:行号`）与插件壳（`plugin.json`/`index.js`/`lib/store.js`/`lib/tools.js`/`client/panel.js`/`seats/*.json`）。新会话接手时先看它们在不在，再按简报验收 5 条自验，不要重做已完成的部分。
- 尚未做：最小探针（读回 kv + 一次跨会话 `send_message` 回执能否被 conductor 见证）——它决定「工位落常驻 conductor 会话、公司只读落盘镜像」这条设计成不成立，插件壳装得上才能做。

## 不变的硬约束

生成触发闸一律保留人工：豆包 `confirmText`、画布批准令牌、beat `awaiting_author`、抖音 `mode:"publish"`、讯飞凭据。第 1 段全程零生成调用（不碰豆包/画布生成，不花钱）。
