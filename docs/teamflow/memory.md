# TeamFlow 产品记忆（约定与技术决策）

> 幂等维护：同主题只替换一行，不做 changelog 式追加。

## 约定

- 插件形态与安装（2026-12-16，r2 确立）：content-company 为单插件「小说创作可视化工作台」宿主；client UI 挂载一律走两段式 slot 写法（`ctx.slots.inject('<slot>', () => ctx.slots.register({ name: '<同一 slot 字符串>', id: 'content-company', order: N }, C))`，权威样本 dsh-novel-workbench/lib/client.js:6857），不再用裸 `__ModuleLoader__.load` 独立形态。
- 契约面 AC 不得降级（2026-12-16，r2 确立）：plugin-full 交付契约（装载安全/入口声明/端到端可见）必须真实执行验证，不得因「流水线子代理权限受限」列为人工补测后无人真跑（r1 AC-13 教训）；安装由主 agent 执行并附回滚。
- ESM 装载检查（2026-12-16，r2 确立）：本项目 `"type":"module"`，装载安全用动态 import 检查（`node -e "import('file://…/index.js')…"`），不得按 `require` 写法误判。
- 回归口径（沿用 r1）：roleflow 侧一律 `node --test` 三套，勿对 roleflow/tests 跑 vitest。
- 写作力学整合方式（2026-12-16，r2 暂定）：bridge 起步——content-company 调 dsh-novel-workbench 的 `/novel-studio/api/` RPC，数据单一存储在 novel-workbench 作品目录；深度移植与否待用户裁定（r2 openQuestions Q2）。
