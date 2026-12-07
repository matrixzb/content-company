# 0002 借形态，不借语义

**背景**：`dsh-company@0.7.0`（面板副标题「CEO 工作台」，源码 `/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-company/`）已把「插件内开员工会话 + 派活 + 图执行 + 持久化」这套机制跑通，但它的增长场景语义（认单、总监强指派、群聊、量化团队遥测、3D 办公室）与内容创作不一致。

**决定**：借用它的**形态骨架**——Cordis 声明、`kv.open(per-record)` + `restore()` 归位、`ctx.agents.create` + persona/memory section + 工具白名单 + `fingerprintOf` 复用键、图执行（波次并行 + 同角色串行 + 每节点落盘）、`slots.inject` 挂载方式。**不借用**：`ROLE_TEMPLATES` 七个角色、认单/指派语义、审批不变量实现、画布与 3D UI、群聊与 quant 遥测。

**理由**：内容创作的组织方式是**排期 / 主笔制**（一个作品长期归一个主笔 + 审稿环），不是「谁愿意接谁接」；认单制会让长期协作的席位失去连续性。

**影响**：派单工具需要自己的分派语义（指派 + 认领混合），且席位要带长期状态（正在做哪部作品、进展到哪个闸门）。
