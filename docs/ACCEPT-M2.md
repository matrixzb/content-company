# M2 验收记录：角色与 SOA（roleflow）

- 验收时间：2026-12-14 02:17（Asia/Shanghai）· 验收方式：只读审查 + 亲自跑测试（不改任何代码）
- **M2 交付了什么（一句话）**：五个默认角色的定义与互斥声明、带 scope 与过期时间的角色持有（RoleHolding）、带 `delegatedBy` 审计链的委托、按 scope 计数的配额，以及职责分离判定（互斥在授权侧拦、同人自批在判定侧拦并留痕）——判定与存储在 `roleflow/lib/descriptors.mjs` / `soa.js` / `store.mjs`，工具面 6 个注册在 `roleflow/index.js:45-53`。
- **本轮结论：判据全部通过（15 用例 / 15 过 / 0 挂），但「工具面」这一层完全没有测试担保，见第 3 节。**
- ⚠ **第 3 节有 3 条与第 5 节的数字已被后续改动过期，读前先跳到第 6 节复核（27/27、7 个工具、级联已落地）；第 3 节 ①「工具面没有测试」也已在第 7 节补上。**

## 1. 验收口径出处（照抄，不改写）

- 判据原文 —— `docs/PLAN-ROLEFLOW-PLUGIN.md:284`（§9 分期与验收表，M2 行的「验收」列）：

  > 同人既开发又验收 → 被拒并留 `soa-violation`；同人跨任务多角色 → 允许

  同行「内容」列原文：`Role / RoleHolding / 委托 / 配额 + **职责分离校验**`
- **要更正任务书的一处引用**：PLAN 里**没有「§8 测试口径」**。§8 是 UI（`docs/PLAN-ROLEFLOW-PLUGIN.md:268-274`），`:250-270` 是 §7 执行体；全文 `grep -n "测试\|断言\|node --test"` 只命中 `:206`（任务状态机里的「待测试/测试中」字样）。⇒ 可依据的验收口径只有 §9 `:284` 这一行 + 「内容」列，测试口径实际以 `roleflow/tests/roleflow.test.mjs` 自述为准（`:9`）。
- 相邻里程碑（用于划边界）：M3 `:285` 内容列 `space/task/claim/complete/transfer（grants 校验）+ 审计日志`。

## 2. 判据 → 证据 → 结论

| 判据原文（或内容列条目） | 证据 | 结论 |
|---|---|---|
| 「同人既开发又验收 → 被拒」① 授权侧就拦 | 测试「判据①(a)：同人同事项上拿互斥角色，第二次授权就被拒」`roleflow/tests/roleflow.test.mjs:64` | 过 |
| 同一条判据 ② 判定侧拦 **并留痕** | 「判据①(b)：同人自批 → 判定被拒并落一条 soa_violations」`tests/roleflow.test.mjs:74`（断到 `violationId`、`listViolations().length === 1`）；写入见 `roleflow/lib/store.mjs:347-365` | 过（留痕是自有表行，非事件，见 §3-⑦） |
| 判据的反面：不是把 dev 一棍子打死 | 「判据①(c)：换个人验收就放行（不是把 dev 一棍子打死）」`:90` | 过 |
| 「同人跨任务多角色 → 允许」 | 「判据②：同人在 A 开发、在 B 验收 → 两个授权都成立，判定也放行」`:100` | 过 |
| 内容列：Role（定义 + 互斥声明） | 「存储打开时种子五个默认角色，dev↔accept 互为互斥」`:49`；互斥对定义 `roleflow/lib/descriptors.mjs:24-37` | 过 |
| 互斥只作用于声明过的角色对 | 「互斥未声明的角色对（qa ↔ review）同人同事项可以并存」`:113` | 过 |
| 内容列：RoleHolding（无持有不成立） | 「没有该角色的 hold 就判定 → 拒绝，且 reason 指出去授权」`:122` | 过 |
| 内容列：RoleHolding（撤销 / scope / 过期） | `:131`（撤销后不放行）、`:143`（global 覆盖所有事项、事项级撤销只摘那一条）、`:171`（过期与已撤销不占额度） | 过 |
| 内容列：配额 | 「配额按 scope 计数：global 那条计入所有事项的额度」`:157`（断言错误文案 `/最多同时持有 3 个/` 在 `:165`） | 过 |
| 内容列：委托 | `:185`（受托人拿到带 `delegatedBy` 的 hold，审计链不留空）、`:198`（委托人没有该 hold 就打回）、`:206`（不许 global 委托 / 不许自己委托自己 / 受托方要过自己的配额，断言 `:221`） | 过 |
| 内容列：职责分离校验的读出口 | 「roleSummary 把活持有挂到角色上，互斥只列活着的」`:226` | 过 |

共 11 条判据行，全部「过」。

## 3. 未覆盖项（照实列，不粉饰）

- **① 工具面（`roleflow/index.js` 注册层）没有测试 —— 事实成立。** 测试只 import `node:test`、`node:assert/strict`、`../lib/store.mjs`、`../lib/descriptors.mjs`（`tests/roleflow.test.mjs:11-17`）；`grep -rn "index.js\|ROUTES\|TOOLS" roleflow/tests/` 零命中。⇒ `roleflow/index.js:45-53` 的 6 个 handler、宿主侧参数校验、回执映射**从未被执行过**，本轮的 15 过 0 挂只担保 lib 层。
- **② 「global 持有与事项级持有共同占额度」——任务书说缺用例，现已有用例，不算缺口。** `tests/roleflow.test.mjs:157`「配额按 scope 计数：global 那条计入所有事项的额度」，断言在 `:165`。
- **③ 「委托撞受托方额度」——已覆盖，不算缺口。** `tests/roleflow.test.mjs:206`，断言 `:221`（`/最多同时持有 1 个/`，accept 配额 = 1）。
- **④ 岗位层 `Position` / `PositionFill` 未实现 —— 这是边界，不是漏项。** `grep -rn "Position\|岗位" roleflow/lib roleflow/index.js roleflow/client.js` 零命中；PLAN `:178-189` 定义了这两个结构，`:193-195` 给了「权限挂岗位、能力挂专家」「一人多角色＝一个 expertId 填多个岗位」的口径，但 §9 `:284` 的 M2 内容列没有岗位层，`:285` 的 M3 才引入 `grants 校验`。⇒ 建议在 PLAN §9 M3 行明确写「岗位层落地」，否则这条口径会漂。
- **⑤ 回执没有字段契约。** `jsonOutput()` 的 schema 就是裸的 `{ type: 'object' }`（`roleflow/lib/descriptors.mjs:40-47`，schema 在 `:42`），六个工具（`:53`/`:59`/`:76`/`:92`/`:110`/`:124`）的回执键名（`hold` / `holds` / `revoked` / `violationId`）目前只由测试与注释担保；工具面入参 schema（如 `soa_check` 的 `targetActors` 形状）与 lib 层实际接受的形状是否一致，同样无测试担保。
- **⑥ 「留 soa-violation」在工具面上查不到。** 工具面没有读 violations 的工具（`roleflow/index.js:45-53` 只有 6 个 handler），violations 只在面板路由里被取最近 10 条（`roleflow/index.js:75-77`）。⇒ 判据里的「留痕」目前只能由测试直接调 `store` 断言，同事在对话里无法自查。
- **⑦ `soa-violation` 的载体与 PLAN 不一致。** PLAN `:197` 写的是「拒绝并写一条 `soa-violation` **事件**」，代码写的是自有 domain 的表行（`roleflow/lib/store.mjs:347-365`，注释 `:321` 已自引 PLAN `:197`）。按 D19/D20 的「不共表、不复制官方事件流」这是有意取舍 ⇒ **该改文档**（把 `:197` 的「事件」改成「自有表行 + 面板读」），不是改代码。
- **⑧ `grants` 目前是死数据。** 定义已结构化（`roleflow/lib/descriptors.mjs:36-37`：`mayTransition` / `mayCommit` / `mayClaim`），但没有任何判定消费它，只有展示处读到（`roleflow/lib/store.mjs:409`）。按 PLAN `:285` 消费点在 M3 ⇒ 边界项，提醒 M3 别忘。

## 4. 时效与同期改动（本结论的适用范围）

- 文件 mtime：`lib/descriptors.mjs` 01:55:32、`tests/roleflow.test.mjs` 01:55:38、`lib/store.mjs` 02:04:17、`index.js` 00:08:58 —— 本轮跑的是改后状态；`index.js` 截至 02:17 仍是 6 个工具、无 `roleflow_soa_violations`。
- 同一条命令在更早一次（约 01:13，改动落地前）跑出的是 **15 用例 / 12 过 / 3 挂**，三条失败此后已被补掉。⇒ **同期有人在改 `descriptors.mjs` 与 `index.js`**（加 `roleflow_soa_violations` 与 response schema），那两处一旦落地，第 3 节 ①⑤⑥ 需重跑复核。
- 本次验收只读，未改任何代码、测试、PLAN 或 ledger。

## 5. 本次验收时的实际测试输出

```
$ cd ~/deepseek-harness/content-company && node --test roleflow/tests/ 2>&1 | tail -12
✔ 委托：受托人拿到带 delegatedBy 的 hold，审计链不留空 (0.420292ms)
✔ 委托不能凭空造角色：委托人自己没这个 hold 就打回 (0.142167ms)
✔ 委托的边界：不许 global 委托、不许自己委托自己、受托方要过自己的配额 (0.283083ms)
✔ roleSummary 把活持有挂到角色上，互斥只列活着的 (0.325958ms)
ℹ tests 15
ℹ suites 0
ℹ pass 15
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 49.728792
```

## 6. 复核（2026-12-14 02:55，第 3 节里三条已过期）

- **测试数变了**：`node --test roleflow/tests/` 现在 **18 用例 / 18 过 / 0 挂**（补了撤销级联、`listViolations` 过滤与排序、`violationCount` 全表计数三条）。第 3 节与第 5 节里的 15/15 是 02:17 那次的事实，保留不改。
- **⑤⑥ 已过期**：`roleflow/lib/descriptors.mjs` 七个工具**全部带 `output: jsonOutput(label, schema)`**（schema 在 :68 / :99 / :125 / :157 / :179 / :219 / :247）；第 7 个工具 `roleflow_soa_violations` 已定义（descriptors :235）并在 `roleflow/index.js:56` 注册 ⇒ 工具面从 6 个变 7 个，`index.js:45-56`。**但 ① 仍成立**：测试仍未 import `index.js`，注册层没有被执行过。
- **级联撤销已落地**：`roleflow/lib/store.mjs:249` 起筛 `delegatedBy === human` 的同角色同范围活持有，:252 落 `revokedAt`，回执 `cascaded[]`（:263）/ `cascadeCount`（:264）⇒ 第 3 节 ⑦「撤销不级联」不再成立。
- **「三处口径差」不成立**（曾写进 `roleflow/README.md` §6，现已删）：`listRoles` 自己 `await ensureSeed(store)` 并统一派生 `mutuallyExclusiveWith`；`grantRole` 有互斥打回；`soa.js:146-147` 把 `targetActors` 归一（裸字符串 → `{human, role:null}`，对象取 `human|humanId` / `role|roleId`）。
- **复核期间修掉一处 bug**：`soaCheck` 写违规行时 `const at = now()`，与判定用的 `args.at || now()`（:337）不一致 ⇒ 传历史 `at` 回填会记出一条比判定还新的违规，`listViolations` 的「新→旧」与跨台账对账会错开。已改为 `const at = args.at || now()`。

## 7. 第 3 节 ① 补上：工具面（注册层）测试（2026-12-14 06:14）

新增 `roleflow/tests/tools-surface.test.mjs`（9 用例）——用假 ctx 跑 `apply(ctx, config)`，再通过**注册出来的** `execute` 调进去，覆盖此前没人执行过的一层：

1. **七个工具全部注册**，且名字与 `TOOL_DEFINITIONS` 一一对应 —— 钉的是 `index.js:67` 的 `if (!handler) continue`：descriptor 改名而 handler 表没跟上，工具会**静默少一个**，测试和面板都不报错。这是这批用例里最有价值的一条。
2. 每个注册项都带 `execute` 与 `output`（`schema.type` + `render`）——面板按字段取值，只回文本不算契约。
3. kv 按 `STORE_UNIT` + 三张表打开（断言打开时的 spec：表名漏一个就是读空表）。
4. 打通一层：`roleflow_role_grant` → `roleflow_role_list` → `roleflow_role_holds`（按人过滤、不存在的人回空数组）。
5. 参数兜底：`holds` / `violations` 传空对象、**不传参数**都不炸；`limit: 0` 被忽略而不是当 0 条。
6. `roleflow_soa_check` 被拒后 `roleflow_soa_violations` 查得到（按人过滤 1 条 / 换人 0 条）——判据①的后半段在工具面上闭环。
7. 存储未就绪两态（无 `storage` 服务 / 有服务但没有 `json` 后端）都回 `ok:false` + `error` 以 `存储未就绪` 开头，**不抛异常**。
8. `enabled:false`：一个工具都不注册、面板路由也不注册。
9. 面板只读路由按 `POST` + `buffered` 登记（GET 未登记会 HTTP 400，见 `docs/ACCEPT-M1.md`）。

结果：`node --test roleflow/tests/` → **27 用例 / 27 过 / 0 挂**（18 lib + 9 工具面）。

**新踩的坑（值得记）**：`soaCheck` 被拒时回执也是 `ok: true` —— `ok` 是**调用是否成功**，判定结果在 `allowed` / `rule` / `violationId`。第一版断成 `ok === false`，连挂两次，第一次还误诊成「没先 grant 持有」。已在测试注释里写明这个口径。

