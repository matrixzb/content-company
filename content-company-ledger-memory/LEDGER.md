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

## 12-13 09:31 · 用户第二次重启完 ⇒ live 复核最后两项（本轮跑）

- User said (m00929):「重启完了」⇒ 上一轮的 whoami 修复（`/Users/wingzb/deepseek-harness/content-company/roleflow-identity/lib/host.mjs:177` 改成 `.filter((c) => matchChannel(p, c))`）此时才在 live 工具上生效（link 安装 ⇒ 源码即时可见但模块已加载，只有重启能换模块）。
- 本轮要跑穿的 M0 最后两项：`roleflow_whoami(qq/10001)` 应命中「小周」；只读路由 `GET /api/roleflow-identity/persons` 应回三人（小陈/小林/小周）。其余四项已 live 通过（add×3 / bind×2 / 拒静默改绑 / 未登记→needsBinding 候选清单）。
- 仍等用户裁定：`docs/PLAN-ROLEFLOW-PLUGIN.md` §10 五条未决（首要形态 / 是否 patch dsh-core / 与 teamflow 关系 / `subagent-session-91b7755c-…json` 样本仍缺 / seat 是否成为 Actor `seat:<slug>`）⇒ 决定 M1（IM 接入）还是 M2（空间）。
- 提醒：M0 判据里「IM 消息→面板显示属于谁」这半在 M0 达不成（面板只显人名+角色，消息真实字段要 M1）⇒ 验收结案时需改判据或挪到 M1，不能默默判过。

### 2026-12-13 09:51 [61db] M0 验活 A 通过（重启后），剩 B + §10 裁决
- [61db] `roleflow_whoami(qq/10001)` → `matched:true`，命中 小周(`p-mxktdnfb`)，roles `dev/accept`，via `qq/10001` ⇒ `lib/host.mjs:177` 谓词修复在真实 kv 上生效，M0 两项遗留验活之一已闭。
- [61db] 落盘核验：`~/.dsh/storages/roleflow_person/persons/` 三条记录在重启后未丢 —— 小陈(dev/accept，无渠道)、小林(dev，无渠道)、小周(`qq/10001`+`wechat/wx-xiao`)。
- [61db] 仍开放：① 只读路由 `GET /api/roleflow-identity/persons` 回读三人（不读 `.env`，走安全路径或面板回读）；② `docs/PLAN-ROLEFLOW-PLUGIN.md` §10 五问待用户裁决 → 决定下一阶段 M1(IM 接入) vs M2(空间)，否则 M0 验收不能全闭。

- 12-13 10:48 [a2be] **面板 400 已定位并改码**：根因＝路由只注册 GET（宿主拒 GET，见 D14）；改成 POST + `requestBody:'buffered'`（`roleflow-identity/index.js:63`）+ 客户端同步 POST（`roleflow-identity/client.js:42`）；新增 `tests/roleflow-identity.test.js`（5 pass，钉住路由形态 / kv 降级 503 / 一行一人渠道内嵌 / whoami 必按渠道命中）。插件已 `set_plugin` 关→开热加载。**M0 验活 B 仍待验收：请刷新 GUI 左侧「身份」面板，应显示 3 条人员（小陈 dev·qq、阿乔 qa·qq、主编 accept·qq）**；若仍报 400 则是浏览器侧旧客户端 bundle 未重载，需走客户端 bundle 那条路。

- 12-13 11:11 [a2be] `ledger_conform` 预览后**未 apply**：它唯一可修项＝往 `.gitignore` 追加 `/content-company-ledger-memory/`，会推翻 **D13**（你用 `!content-company-ledger-memory/` 把记忆目录纳入版本控制）。保持 D13 优先，插件 v3 合规 verdict 留 `upgradeable`；要么接受不合规（记忆继续入库），要么撤 D13（记忆改不入库）——**待你裁定**。

- `[a2be]` 2026-12-13 11:20 `include:roleflow-identity` 已完成进程内热加载（`set_plugin` 关→开，两次均 `changed:true, application:"applied"`）⇒ 新路由（POST+buffered）已在本进程生效，面板验收只差用户刷新 GUI。
- `[a2be]` 机制事实：本机 `ledger_compact` 返回「本机没有 compaction 服务，无法压缩」⇒ **全量压缩不可用**，上下文只能靠 `compress` 手动折叠 + 分流；下次别指望自动收尾压缩。逐字备份：`/tmp/dsh-context/b14-originals.md`（§10 裁定）、`b25-originals.md`（M1 前身份审计）——临时目录，必要时挪进 `_stash/`。

- `[a2be]` 2026-12-13 11:41 **M0 验活 B 通过（用户截图实证）**：「身份」面板渲染出人员表格，无 400 报错。列＝人／角色／绑定渠道／更新于；三行＝小陈(p-mxktdndo) dev+accept 未绑渠道、小林(p-mxktdnee) dev 未绑渠道、小周(p-mxktdnfb) dev+accept 渠道 `qq:10001` + `wechat:wx-xiao`（渠道内嵌渲染正确，即 D11 的「渠道内嵌在人行里」形态）。底部提示文案＝「M0 只读：这里只看，不改。写走 roleflow_person_add / roleflow_person_bind / roleflow_whoami」＋「刷新」按钮在场。⇒ 400 根因修复（POST+buffered）经热加载后在 GUI 侧确认生效。
- 注：面板现存人员是 p-mxktdndo/p-mxktdnee/p-mxktdnfb（小陈/小林/小周），与我此前 test/seed 里提到的「阿乔/主编」不同——store 里实际落的是早前会话登记的那三人；身份 id 以面板为准。

- `[a2be]` 2026-12-13 11:50 **用户问「P0 全部完成了吗」**。回答口径（待逐项核对 `docs/PLAN-ROLEFLOW-PLUGIN.md` §10 验收表）：M0 两条验活里 **B（面板出表、400 消除）已过**；**A（whoami 按渠道命中实机回测）** 有 5/5 单测覆盖但缺真人渠道回测；§10-4 仍缺 `subagent-session-91b7755c-…json` 样本 ⇒ 若清单含这两项，P0 尚未全绿，不静默宣布完成。

- `[a2be]` 2026-12-13 11:52 **M0 验收逐项核对完成**（据 `docs/PLAN-ROLEFLOW-PLUGIN.md:277-320`）：**3 绿**＝渠道绑定／只读面板出表／同人两渠道归一行（小周单行 qq+wechat，即验收表后半句已证）；**1 红**＝验收表前半句「在 IM 里发消息→面板显示归属」未证（缺 bridge 落盘→绑定→归属这条链的实机回测）；**2 黄**＝面板缺 :273 设计的「当前会话」「待答决策数」两列、§10-4 样本仍缺。已向用户提议：在已绑 `qq:10001` 的 QQ 会话发一句 → 跑 `roleflow_whoami` 回测补前半句证据（等用户回答，未擅自动手）。

- `[a2be]` 2026-12-13 11:52 **M0 验收口径核到原文**（`docs/PLAN-ROLEFLOW-PLUGIN.md:277-320` 的 §9 表与 §10 未决）＋分流单已更（`_stash/2026-12/week2/2026-12-13-114727-a2be.md`）。**M0 现场六项全过**：add×3／bind×2／拒静默改绑／未登记→needsBinding 候选／whoami live 命中小周（61db 09:51）／**只读面板出表（本轮用户截图＝验活 B 通过）**。仍未结案的只有两条：① §9 验收句前半「在 IM 里发消息→面板显示属于谁」在 M0 结构上做不到（要 M1 的 IM 落盘 + 面板补「当前会话/待答决策数」两列，:273）；② §10 五条未决未裁（首要形态／是否 patch core／与 teamflow 关系／缺 `subagent-session-91b7755c-…json` 样本／seat 是否成 Actor）⇒ M1 与 M2 谁先没定。已请用户在「补做 IM 回测」与「改判据移 M1」之间定一个。

- `[a2be]` 2026-12-13 12:02 **§10-1 已裁＝A（单人多角色优先）**（用户原话「先按 A 吧」）。推论：M1（actor 双键事件流＋按人查事件）**先开工且不依赖 IM 桥**；M2 的 SOA 重心从「按人投递给不同人」改为「**同人自批链要拆开**」（自己既开发又验收要被拒并留 `soa-violation`）；M4 的三级投递先做「会话内＋收件箱」，IM 那级等桥接通；§10-2（patch dsh-core）在 A 下价值低，建议**不 patch**、走 M4 两段式 `proposal→roleflow_commit`，待用户确认。缺口记账：`roleflow-identity` 只有 add/bind/whoami，**无 update/unbind/delete 工具** ⇒ 面板里 4 条样例改不掉，样例留作回归样本，真实 Person 另建（update/delete 列入 M1）。决策卡 `decisions/D15.md`（M0 的 IM 判据挂起待回补）。

- **2026-12-13 13:12 身份层首次有真人**：`roleflow_person_add` → Person `id/name=wingzb`，roles 五种（dev/qa/review/accept/qa-gate，§10-1=A 的一人多帽）；`roleflow_person_bind` → `web:wingzb`（externalId 由本人 13:12 选定，见 m00541 卡片选项「web:wingzb（推荐）」）；`roleflow_whoami(web,wingzb)` → `matched:true, via:[web/wingzb]`。store 单元 `roleflow_person`。
  样例数据（小陈/阿乔/主编/小周，qq:10001-10004）仍在，M1 补 update/unbind/delete 后再清；M2 的「同人自批」拦截用例可直接拿 wingzb 这一身五角色当夹具。

- **2026-12-13 13:15 §10-5 已裁＝seat 只作修饰键**（卡片选项原文「双键都要，seat 只作修饰键（推荐）」）⇒ 事件签名硬门 `human:<id>`+`session:<id>`，席位记 `via.seat`；`stage_log` 加 `on_behalf_of`+`session_key` 两列，`actor` 原义不动。写进 `content-company-ledger-memory/decisions/D17.md` + `docs/PLAN-ROLEFLOW-PLUGIN.md:298`。§10-3（与 teamflow 关系）已给建议「并存划界、M1 不动 teamflow」**待用户确认**；§10-4 样本仍缺。

## 变更登记（插件自动维护）

> 这张表由插件**自动**维护：每次写台账 / 归档追加一行，只留最近 12 条（条数可在设置里调，项目清单里的 `changeRegisterMax` 优先）。
> 完整历史在活动日志的 `L0-ledger-changes.md`（用 `ledger_log({view:"audit"})` 查）。

- 2026-12-13 13:16:19 (append) [a2be] +2 行 → 173 行 · revision→245
- 2026-12-13 13:12:40 (append) [a2be] +3 行 → 171 行 · revision→243
- 2026-12-13 12:02:51 (append) [a2be] +2 行 → 168 行 · revision→241
- 2026-12-13 11:50:39 (append) [a2be] +2 行 → 166 行 · revision→239
- 2026-12-13 11:48:40 (append) [a2be] +2 行 → 164 行 · revision→238
- 2026-12-13 11:46:42 (append) [a2be] +2 行 → 162 行 · revision→237
- 2026-12-13 11:41:42 (append) [a2be] +3 行 → 160 行 · revision→236
- 2026-12-13 11:21:11 (append) [a2be] +3 行 → 157 行 · revision→235
- 2026-12-13 11:12:02 (append) [a2be] +2 行 → 154 行 · revision→234
- 2026-12-13 10:48:18 (append) [a2be] +2 行 → 152 行 · revision→233
- 2026-12-13 09:52:34 (append) [a2be] +5 行 → 150 行 · revision→231
- 2026-12-13 09:32:12 (append) [61db] +7 行 → 145 行 · revision→230
