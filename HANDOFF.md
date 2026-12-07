# HANDOFF — 新会话开场先读这个

**日期**：2026-12-07 · **上一会话**：孵化（调研 + 建仓），实作未开始

## 读的顺序

1. 本文件
2. `docs/`（若已存在设计案/调研报告）
3. `README.md` 的 MVP 范围与本机环境事实

## 目标（不可自行改写）

自建一个 DSH 插件「内容创作公司」，形态参照 `dsh-company@0.7.0`（面板副标题「CEO 工作台」）：席位 = 可召唤角色、派单 = 任务分派、工作流 = 图执行。整合写小说 → 漫画/动漫的思路、工作流、现有插件、多机器分工与八席专家团队。**同一仓内长期养知识资产**（网络教程 / 网文创作 / 文案创作 / 短视频创作运营）。

MVP 已定：**公司骨架 + 网文线**（漫画线、短视频线后接）。

## 已确认的 dsh-company 形态事实（源码根 `/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-company/`）

- 宿主侧声明只有一条：`cordis.patch.yml:14-17` → `- insert: [{id:'dsh-company', name:'dsh-company', config:{}}]`；浏览器半身由 `package.json:61-65` 的 `dsh.client{platform:'web',immediately:true}` 声明。`engines` 只有 `node>=20`（无 DSH 版本锁）；无 settings schema，可覆盖项写在 `cordis.patch.yml:6-13` 注释里（companyName / cwd / bidTimeoutMs=360000 / workTimeoutMs=1800000）。
- 文件规模：`index.js` 2669 行（Host）、`client.js` 3773 行（Web）、`groups.js` 162、`quant-status.js` 209、`quant-roster.js` 99、`office/office3d.js` 27.5KB + 自带 Three.js。
- **工具面只有 1 个**：`company_dispatch`（`index.js:2509-2563`，含 `output.render`）+ 斜杠命令 `/dsh-company`（`index.js:2576-2637`）。
- 认单/强指派状态机：`runMission` `index.js:1442-1573` — `Promise.all` 并行认单（`bidPrompt:1130` 要求首行 `【接单】/【不接】`）→ `parseBid` → 认单失败重试一次且 `runBid` catch 标 `bid:'error'` 返回 null（`:1235-1248`，**认单失败 ≠ 拒单**）→ 零接单且无 error 才进 `assignByDirector:1334-1440`（首行 `指派：<员工名>`，`parseAssign:1318`）→ 仍无人则 `unclaimed`。
- 角色：7 角色硬编码 `ROLE_TEMPLATES`（`index.js:74-159`），字段 `{id,name,title,accent,persona,skills[]}`，**无 per-role model**（provider/model 在 employee 实例上）；存 storage 表 `employees`，另有文件态记忆 `~/.dsh/dsh-company/employees/<id>/memory.md` + `memory/<id>.json`（`index.js:596-670`）。
- 多智能体：不用 `room_*`/`subagent`/`send_message`，直接 `ctx.agents.create({sessionId, agentOptions:{provider,model}, setup})`（`index.js:1032-1083`）+ persona/memory 两个 systemPrompt section（memory 为动态 text）+ `restrictEmployeeTools` 白名单（fail closed）+ `fingerprintOf`(`:1020`) 复用键 + per-employee 串行锁；群聊侧 `MAX_RUNNING=3`（`groups.js:4`）；`team/member`、`team/task` 事件镜像到宿主团队面板（`:762-843`）。
- 工作流图：节点 `{id,type:'start'|'employee',x,y,title?,employeeId?,instruction?}`、连线 `{id,source,target}`（注释即定义，`index.js:1592-1594`）；保存期 Kahn 判环（`:1683-1698`）、必须恰好一个 start；执行器 `executeWorkflow:1750-1905` 按「上游全部终结」波次 `Promise.all` 并行 + 同员工串行 + 每节点状态变化即落盘 + run 内冻结图快照。UI 与画布**插件自带**（手写 `client.js` + Three.js），未复用宿主画布服务。
- 存储：`kv.open({name:'dsh_company', version:1, layout:'per-record', tables:[employees,missions,memories,workflows,company_plans,chat_groups,quant_team]})`（`index.js:481-508`），`restore()` 把中断态归位（bidding/working→interrupted、running→failed），不 git-add；22 条 `connection.fetch` POST 路由（`:2441-2472`）+ 3 条静态 GET（`:2493-2505`）。
- UI：`client.js:3771` `{name, inject:['slots','locale'], apply}`，挂载 `ctx.slots.inject('sidebar.panellist',{order:25})` + `ctx.slots.inject('main', Panel)`（`client.js:3756-3767`），入口 `window.__ModuleLoader__.load`（`:12-16`）。「CEO 工作台」只在 `client.js:139`；manifest 标题是「公司」（`locale/zh.json:3`）。

## 最小必需清单（照这套形态起步）

1. `cordis.patch.yml`：`- insert: [{id:<pkg>, name:<pkg>, config:{}}]`；`package.json`：`dsh.bundle.patch` + `dsh.client{platform:'web',immediately:true}` + exports `.`/`./client`/`./locale/*.json`/`./icon`（无 row/entryId、无 engines.dsh）。
2. `index.js`：`export const inject=[...]` → `apply(ctx, config)` → `kv.open({name,version:1,layout:'per-record',tables})` + `restore()` → `ctx.agents.create(...)`（persona/memory section + 工具白名单）→ 1 个 `ctx.tools.register` + `commands.register` + N 条 `connection.fetch.register` → `ctx.effect` 收尾。
3. 图执行：`nodes[{id,type,x,y,…}] / edges[{id,source,target}]` + 保存期 Kahn 判环 + 「每轮挑上游全部终结的节点，`Promise.all` 波次并行 + 同角色串行锁」+ 运行快照 `graph` + 每节点状态变化即落盘。
4. 存储：一切状态进 storage 表（跨重启、不 git）；人可读记忆才落 `~/.dsh/<pkg>/…` 文件（md 摘要 + 每条一 json，双写进表）。
5. UI：`client.js` 里 `window.__ModuleLoader__.load({id:<pkg>, factory})` → `return {name,inject:['slots','locale'],apply}` → `ctx.slots.inject('sidebar.panellist',{order})` + `ctx.slots.inject('main', Panel)`，标题走 `locale/*.json` 与 `ctx.locale`。

**必须重写**（不能照抄）：`ROLE_TEMPLATES` 与工具白名单（白名单 fail closed，工具名必须是宿主真实存在的）；认单/指派语义与提示词协议（内容公司更可能是「排期/主笔制」而非认单制）；工作流节点提示词与审批不变量（`checkedReviewGraph:1937`、`company_plans` 的 awaiting_approval 链）；画布 UI 与 3D 办公室；群聊 / quant 遥测 / dual-entry 模块。

## 可直接复用的既有资产

八席网文专家已落地验证：`~/.dsh/.agent-presets/expert-orchestrator/expert-sources/custom-experts.json`（网文总编 custom-043401b3、网文主笔 0283c4ae、设定圣经管理员 b41571e4、网文运营 d80f99f0、AI 读者模拟组 eee03f72、连续性校对 1811a104、网文审稿人 d6f01ef4、去味改写 0a4e2aa7）。手写专家文件不会自动进候选池——必须 `rebuildMergedView(dst,{force:true})`（`~/.dsh/profiles/desktop/node_modules/dsh-expert-library/lib/index.js`）；召唤只用中文名或 slug。生成器：`/Users/wingzb/deepseek-harness/default-workspace/tooling/write-custom-experts.mjs`（dry-run → `build/custom-experts.staged.json`，`--apply` 原子写，按 slug 幂等）。更轻的路线：文件层 `~/.dsh/experts/*.md` + `<cwd>/.dsh/experts/*.md`（召唤时读取，无需 rebuild）。

## 未完成 / 下一步

1. 两路接缝盘点：网文线（已委托 `company-anatomy`）、视频线（已委托 `video-inventory`）——结果若未落进 `docs/`，新会话先补做。
2. 写 `docs/design.md`：公司模型（席位↔员工↔机器）、工作流谁驱动谁、与现有插件的复用边界（借用 / 包一层 / 自建三档）、MVP 切段。
3. 首次提交前设提交身份：`git config user.name/email`（本仓**当前为空**）。
4. GitHub 远端：用户已选 **HTTPS + PAT**；等空仓 URL 后 `git remote add origin https://github.com/<owner>/<repo>.git` 并首推。PAT 交 `git credential`，**绝不写进仓库**。本机 `gh` 未装、22 端口被拒。

## 环境约束（踩过的坑）

- 本 harness 会话 approval prompts 关闭 ⇒ 任何工具调用**不要传 `sandbox_permissions`**。
- `expert-library` 只有插件侧实现，app.asar 与文档里都没有；`node --input-type=module -e` 不能混用 `require()` + 顶层 await；源码里不要嵌裸控制字符（用 `new RegExp('\\u0000-\\u001F')`）。
