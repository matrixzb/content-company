# 台账归档 · 2026-12 week2

## 台账瘦身归档（2026-12-10 16:37，会话 1260 · 307→294 行）

## 进行中

- 步骤③只读探针在跑：成员 `member-probe`（只允许 company_status / company_next / company_knowledge + 只读 ls，禁 company_dispatch 与任何写/生成）。
  它同时回报工具存在性（company_register / company_advance / summon_expert / company_send / doubao_* / douyin_* / canvas 生成类）与 `knowledge/` 的 md 数量。
- conductor 见证测试（C7）尚未做：跨会话 `send_message` 收据能否被常驻 conductor 会话见证。
- 本会话 commit `99aa626`（C2 定案 + 可安装打包）**尚未推送远端**。

## 下一步

1. 收 `member-probe` 的探针事实，按 A–E 核对验收 1–3；异常写进交付报告（含 `dsh-expert-library` 既有导入失败、缺 `meta.detail` / `icon.svg` 的省略项）。
2. conductor witness 测试：读 `dsh-novel-conductor` 的 `lib/run-machine.js:590-591` 判定范围，不通则网文线走常驻 conductor session（C7）。
3. `git push` 本会话 commit；works 登记需要一个真实作品（无 company_register 工具，line 只能经 company_dispatch 的 line 参数落库）。
4. 网文线只读贯通：跑一次 handoff 落盘，验证 works/seats/handoffs/stage_log/knowledge_index 五表读写（验收 5：全程零生成调用）。


## 手工归档 2026-12-10 17:27（会话 1260）· T7 收尾两节（已被冒烟结论取代）

- 待办：worktree（`.agents/worktrees/dsh-b5d9e853-1260`，含 T1 6974160 / T3 712a148 / T5 83798fb / T7 f60baf5）未合并 main、未推送。P1 剩 T2/T4/T6/T8/T9。
- 台账瘦身已完成（2026-12-10 16:37，会话 1260）：被取代的 cc5 时代「进行中 / 下一步」13 行已**逐字**追加进归档 `content-company-ledger-memory/_ledger-archive/2026-12/week2.md`（当期首个归档文件，此前该目录为空），LEDGER.md 307 → 294 行（上限 300），`ledger_conform` 现为 ok。改动前快照 `/tmp/ledger-before-arch.md`。

## 台账瘦身收尾 · 两处更正（2026-12-10 16:44，会话 1260）

- 更正 LEDGER.md:272：测试基线不是「30 文件 259 项」。实测 worktree `tests/` = **16 个 .test.js + helpers/**（costs-contract / costs / dispatch-claim / empty-works / gscript-gate / metric-ledger / on-demand / publish-compliance-gate / reserved-names / seat-contract-matchable / seat-schema / seat-write-authority / seats-release / video-segment-ledger / video-shots-ready-gate / write-boundary），210 项全绿。根因：主工作目录 HEAD 上 `git ls-files | grep -c '^tests/'` = 0，测试从 T1 起只在 worktree 分支 ⇒ 旧数字无法复现。
- 更正 LEDGER.md:274 的剩余任务：P1 已完 T1 d12a2d0 / T2 4032b7a / T3 712a148 / T4 5f91d18 / T7 f60baf5；**T5 进行中（写 authority 单点化）**，剩 T6 / T8 / T9。worktree `.agents/worktrees/dsh-b5d9e853-1260` 仍未合并 main、未推送。
