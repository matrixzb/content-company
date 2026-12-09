# 0002 借形态，不借语义

**背景**：`dsh-company@0.7.0`（面板副标题「CEO 工作台」，源码 `/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-company/`）已把「插件内开员工会话 + 派活 + 图执行 + 持久化」这套机制跑通，但它的增长场景语义（认单、总监强指派、群聊、量化团队遥测、3D 办公室）与内容创作不一致。

**决定**：借用它的**形态骨架**——Cordis 声明、`kv.open(per-record)` + `restore()` 归位、`ctx.agents.create` + persona/memory section + 工具白名单 + `fingerprintOf` 复用键、图执行（波次并行 + 同角色串行 + 每节点落盘）、`slots.inject` 挂载方式。**不借用**：`ROLE_TEMPLATES` 七个角色、认单/指派语义、审批不变量实现、画布与 3D UI、群聊与 quant 遥测。

**理由**：内容创作的组织方式是**排期 / 主笔制**（一个作品长期归一个主笔 + 审稿环），不是「谁愿意接谁接」；认单制会让长期协作的席位失去连续性。

**影响**：派单工具需要自己的分派语义（指派 + 认领混合），且席位要带长期状态（正在做哪部作品、进展到哪个闸门）。

## 修订（2026-12-10）：认单语义部分推翻本 ADR

出品人裁决：按 `docs/PLAN-ONE-PLUGIN.md` §八-3 与 §十一 P0 的原文「**认单制默认开**」实现 claim 语义，`dispatchMode` 默认值从 `assign` 改为 `claim`。**本 ADR 第 5 行「不借用：认单/指派语义」与第 7 行的理由，就"认单"这一项作废**；其余（不借 `ROLE_TEMPLATES`、群聊、quant 遥测、3D UI、审批不变量实现）仍然有效。

保留的边界（本 ADR 的理由没有被推翻的部分）：

- **指派语义并存且仍是兜底**：`company_assign` 在 claim 模式下仍可用（总监直接指派）；席位全部拒单时由 `forceAssignOnAllDecline` 强制指派一人，记录带 `forced:true`。也就是说连续性靠"强制指派兜底 + 席位长期状态"守住，不是靠"谁愿意接谁接"。
- **拒单必须指归属**（`declineHandoff` 要求 `redirect_to`，且目标席的 stage 与写权契约必须接得住），否则 fail-closed 不落盘——避免 dsh-company 那种"全员拒单空转"。
- **认单不绕任何闸**：`claimEligibility` 里前置未过、本阶段闸未过（如 `G-script`）都不算合格；派单/认单两条入口都要过 `guardDispatch` 写权闸。

代码口径见 `lib/tools.js` 的 `claimEligibility` / `declineHandoff` / `forceAssignOnAllDecline` 与 `index.js` 的 `/api/content-company/dispatch/claim`、`/dispatch/resolve`。
