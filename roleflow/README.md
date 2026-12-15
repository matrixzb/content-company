# roleflow —— 身份 × 角色 × 事项的权限判定层

> 下列行号是写 README 时的版本（2026-12-14），`lib/` 同期在改，可能漂移。

## 1. 这是什么 · 与 roleflow-identity 的边界

- roleflow 管「某人以某角色能否对某事项动作」：角色目录、持有（RoleHolding）、委托、配额、SOA 判定与违规留痕。
- 两个包：`roleflow-identity` 认人（Person、渠道绑定、whoami，存储单元 `roleflow_person`）；本包认角色与判定（单元 `roleflow_role`）。
- 边界见 `content-company-ledger-memory/decisions/D19.md`：两包不共表、不互写，跨包只读引用。本包不自造动作事件流，某事项上「已动作的人」由调用方传（D20，`roleflow/index.js:11`）。

## 2. 七个工具，各挡什么

- `roleflow_role_list` 只读：角色目录 + 有效持有计数（`roleflow/lib/store.mjs:324 roleSummary`）。
- `roleflow_role_grant` 挡重复持有（`store.mjs:151`）、挡配额满（`store.mjs:157`）。
- `roleflow_role_revoke` 挡「无匹配持有」；命中范围 = 本人 + 可选 role + 可选 scope（`store.mjs:180`）。
- `roleflow_role_delegate` 挡 global 委托、挡委托人不自持、挡受托方配额（`store.mjs:204-207`）。
- `roleflow_role_holds` 只读：按人列持有，`includeInactive` 才带已撤销/过期。
- `roleflow_soa_check` 挡无有效持有、挡自批、挡同事项互斥（`store.mjs:265` → `roleflow/lib/soa.js:115 evaluate`）；被拒也返回 `ok:true`，拒因写进留痕。
- `roleflow_soa_violations` 只读：读违规账（可按人 / 按规则过滤，默认 50 条，`store.mjs:304 listViolations`）。

## 3. grants 的形状

- 规格口径（PLAN `docs/PLAN-ROLEFLOW-PLUGIN.md:168`）：`{mayTransition:[from→to], mayCommit:[decisionKind], mayClaim:[taskType]}`，状态名对齐 teamflow 卡片状态序（待办→开发中→待测试→测试中→待验收→已验收）。
- 代码已按这个三段形状写：`grants` 是 `{mayTransition, mayCommit, mayClaim}` 结构化对象（种子在 `roleflow/lib/descriptors.mjs` 的 `DEFAULT_ROLES`），dev 三项给满、qa 只有 mayTransition、accept 只有 mayClaim、review 与 qa-gate 三项全空（收口角色不授权推进）。
- 与 teamflow 并存、各管各的域（`decisions/D20.md`）：不改 teamflow 一行、不镜像官方事件、本包不长 dev 域状态机。

## 4. 判定链（结论，不涉代码细节）

- 先认 direct 持有（scope 覆盖目标 + `expiresAt` 未过期），没有再看委托持有；**委托链不能凭空长出来**——委托人须自持该角色，且只一跳。
- 配额算在**受托方**头上：委托不绕过 `maxConcurrent`，拒时回执带 `quota:{max,held}`。
- 自批拦截：收口类角色 `CLOSING_ROLES`（accept / review / qa-gate）拒「同一人自己收自己」。
- actor 未标角色时，收口类角色按安全侧拦（未知即拦）；要精确判定就传 `targetActors: [{human, role}]`（`roleflow/lib/descriptors.mjs:125`）。
- 回执 `via` 是枚举 `direct` / `delegated`，委托来源单放 `viaFrom`（`roleflow/lib/soa.js:173`）；参与判定的持有回显在 `held`。
- 互斥只在**同一事项**上生效：同一人跨事项分别持有 dev / accept 是允许的（PLAN `docs/PLAN-ROLEFLOW-PLUGIN.md:284` 判据②），压在同一事项上才拒。

## 5. 存储

- 宿主 kv（`withPluginContextStorage`，`store.mjs:43 openStore`），**七张表**（`store.mjs:73`）：`roles`（目录 + soa 对 + 配额）、`holds`（持有）、`soa_violations`（判定被拒的留痕）、`positions`、`fills`、`tasks`、`decisions`。★ 加表要同时改 `openStore` 的 `tables` 清单（`store.mjs:23`）：只加常量不改清单，写的时候拿「table not in layout」，而读路径可能静默回空行。
- 一条 hold 的关键字段：`humanId / roleId / scope{kind,id} / since / grantedBy / delegatedBy / expiresAt`（另有 `reason / createdAt / updatedAt`，`store.mjs:164`）。
- 撤销不物理删：写 `revokedAt`（`store.mjs:195`），列出时标 `inactive` / `expired`。
- 撤销会**级联**：撤掉委托人时，同角色 + 同范围、且 `delegatedBy` 指向他的子持有一并落 `revokedAt`，回执带 `cascaded[]` / `cascadeCount`（`store.mjs revokeRoles`）。只带走这一条链上的一跳，别的角色的委托链不受影响（测试见 `roleflow/tests/roleflow.test.mjs`「撤销委托人会把同角色同范围的受托持有带走」）。理由：否则委托人已撤、受托人还在行使，PLAN `docs/PLAN-ROLEFLOW-PLUGIN.md:198` 的审计链就断了。

## 6. 两段式提交（宿主没有原生 approval 回路）

宿主不提供「等人点同意」的原生回路（裁定见 `decisions/D23.md`），所以改任务状态的每一步都拆成两段，闸门由本包自己走：

- **第一段只产提案，不改状态**：`roleflow_task_claim`（`host.mjs:156 claimTask` → `taskflow.mjs:204 prepareClaim`）、`roleflow_task_advance`（`host.mjs:172` → `taskflow.mjs:156 prepareAdvance`）、`roleflow_task_transfer`（`taskflow.mjs:238 prepareTransfer`）。提案统一经 `host.mjs:141 persistProposal` 落库，写 `status:'pending'` 并把 `type` 归一（移交类落 `type:'transfer'`，其余 `advance`）。
- **第二段 `roleflow_commit` 才真改状态**：`index.js:100` 按类型分派 —— `type === 'transfer'` 走 `host.mjs:221 acceptTransfer`，其余走 `host.mjs:250 commitDecision`。三条硬拒：不是 pending → `decision_not_pending`（`host.mjs:226`）；来的人不是被点名的那个 fill → `not_proposer`（`host.mjs:262`）；任务状态已经被人移动过 → `stale_proposal`（`taskflow.mjs:186`，不覆盖别人的改动）。
- 面板侧只读列 pending（`roleflow/client.js` 的「待批队列」，取最近 20 条倒序），**不放同意按钮**：批不批由人拿「提案 ID」去跑 `roleflow_commit`（口径见 `decisions/D20.md`）。
- 代价写在脸上：没有原生回路意味着「谁批的」只能靠 `decisions` 表里那条决策的 `acceptedBy` 自证，跨包看不到宿主 UI 的确认痕迹；这也是 `stale_proposal` 必须存在的原因——第二段可能隔了很久才跑，中间任务早被别处改动。

## 7. 还没做的

- 跨包不校验 human 是否存在（见 §1）：身份层的 Person id 与本包 `humanId` 的一致性由调用方保证。
- 面板只有只读表格（持有 / 违规 / 待批队列），没有审批入口与筛选；审批仍靠人跑工具。
- `roleflow_commit` 的两段式没有 UI 侧的「提案已过期」提示，只有回执 `stale_proposal`，靠调用方自己重查。

跑测试：`node --test roleflow/tests/`（53 条）、`node --test roleflow-identity/tests/`（15 条）；一把跑完两个包 + 语法 + 接线锁 + 口径锁：`bash tests/smoke.sh`（在仓库根 `/Users/wingzb/deepseek-harness/content-company` 下执行）。验收归 `docs/ACCEPT-M2.md` / `docs/ACCEPT-M3.md`。

`roleflow_task_board` 已注册（`read:task-board`），回执带 `tasks` + 待批 `pending`；面板读接口（`roleflow/index.js:123`）返回同一份 `board()` 概览。
