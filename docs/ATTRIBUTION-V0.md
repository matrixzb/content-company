# 署名层 v0 — 写入点分类表（裁定 D17）

> 实现：`lib/attribution.js`（132 行，只有 `RESERVED_ACTORS` / `ATTRIBUTION_MAX_LEN` / `AUTO_EXEMPT` / `resolveAttribution` / `attributionColumns`）。
> 决策全文在 `content-company-ledger-memory/decisions/D17.md`（仓外记忆，见 D13）。本文是**代码引用的那张分类表**：谁来写、谁发起、豁不豁免。

## 双键口径

每条**事件类** `stage_log` 行必须带两列，缺任一键整次拒写、不留半行：

| 键 | 含义 | 上限 | 拒绝条件 |
| --- | --- | --- | --- |
| `on_behalf_of` | 谁委托这次写入（自然人：人名或 roleflow Person id，如 `鱼` / `小陈` / `p-12`） | 200 字符 | 缺失 / 空 / 命中保留词 |
| `session_key` | 哪个会话写的（发起调用的会话标识） | 200 字符 | 缺失 / 空 |

`actor` 语义不变（"哪个执行体写的"：`company` / `company:record` / 席位 slug / `human` / `panel`）——双键是**新增两列**，不是替换 `actor`。`seat` 只是修饰键，席位不是人，不参与署名。

保留词（`RESERVED_ACTORS`）：`company`、`company:record`、`panel`、`body`、`subagent`、`human`。拿它们当 `on_behalf_of` 等于没署名（"company 委托的"没有可追责的人）。

★ **这不是安全边界**：服务端能拿到的 ctx 只有 `connection / effect / get / locale / logger / slots / tools`——**拿不到当前会话 id，也拿不到当前真人**，所以两键只能由调用方自报，可被伪造。它的价值只有事后审计与面板归因，不要在下游据此放行权限。

## 写入点分类表（v0：全部按"人发起"处理，豁免清单为空）

`resolveAttribution` 的调用点（`grep -n resolveAttribution index.js` 实得 8 处，2026-12-13）：

| # | site 标签 | 位置 | 触发方 | 写几条 stage_log 行 | 豁免 |
| --- | --- | --- | --- | --- | --- |
| 1 | `route:/api/content-company/gates/approve` | `index.js:848` | 人在闸面板点批准/打回（批量时顶层带一次，逐条回退到顶层） | 每闸 1 条 `event:'gate'` | 否 |
| 2 | `appendGateRow` | `index.js:193` | 闸行统一写入口（再校验一次，防止上游漏传） | 同上 | 否 |
| 3 | `tool:company_assign` | `index.js:324` | 模型调用 `company_assign` | **5 条**（blocked / rejected×2 / accepted / …，见 `index.js:320` 注释） | 否 |
| 4 | `tool:company_record_video` | `index.js:523` | 生成岗上报视频段（`company_record_video`） | 1 条 `event:'video-segment'` | 否（上报动作本身是人发起的工具调用） |
| 5 | `tool:company_record_metric` | `index.js:608` | 跟踪岗上报度量（`company_record_metric`） | 1 条 `event:'metric'` | 否（同上） |
| 6 | `route:/api/content-company/seats/release` | `index.js:881` | 人在面板点"释放席位" | 1 条 | 否 |
| 7 | `route:/api/content-company/dispatch/claim` | `index.js:931` | 成员认单 / 派单认领 | 1 条 | 否 |
| 8 | `route:/api/content-company/dispatch/resolve` | `index.js:1028` | 总监裁决强行指派 | 1 条 | 否 |

已核过、**不在此列**的两个候选（别误当漏洞）：

- `index.js:891` 的 stale-claim 自动转派走 **handoffs 表**，不写 `stage_log` ⇒ 不在署名范围。
- 定时/内部自动行在 v0 **不存在**：上表 8 处全部能追到"人发起的工具调用"或"人在面板上点的请求"。

## 加自动行的唯一路径（将来）

`AUTO_EXEMPT` 为空数组（`lib/attribution.js:58` 附近）。要加自动行必须同时满足三条，否则拒：

1. 调用 `resolveAttribution` 时传 `auto:true`；
2. 在本文表里补一行，写明是哪个写入点、为什么自动、由谁配置触发；
3. **不给人发起的路径开 `auto`**（否则双键硬门被绕过）。

豁免判据（同时成立才免）：(a) `actor` 是保留词（执行体自己写的，不是人转述的）且 (b) 行里显式 `auto: true`。没有"参数可选、缺了就填 null"这条路——不存在后门。
