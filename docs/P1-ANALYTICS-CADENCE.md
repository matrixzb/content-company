# 回流数据：每日节律与收数契约（P1）

裁定来源：用户（m01046，转述）——「平台有接口的直接接口拿；没有接口就自动化平台截图 + OCR 识别；**回流数据每天都要拿，持续跟踪分析，给后续动作调整给出辅助决策**」。

这份文档只回答一件事：**每天谁来拿数、拿完写到哪、拿不到怎么办、节律有没有生效怎么验**。
分析口径本身在 `lib/analytics.js`（纯函数、不联网），参数校验在 `lib/routes-analytics.js`。

---

## 1 分两层：取数在宿主侧，收数与分析在公司侧

| 层 | 归谁 | 做什么 | 明确**不**做什么 |
|---|---|---|---|
| 取数 | 宿主侧会话（浏览器自动化 / 平台接口 / 截图 + 视觉识别） | 按缺数清单去抖音、B 站、番茄等平台把当天的数捞出来 | 不直接改画布节点、不自己算趋势 |
| 收数 | 公司插件 `company_record_metric`（`lib/tools.js`） | 把读数落成 `stage_log` 的 `event:'metric'` 流水行 | 不联网、不自己取数、不替人编数值 |
| 分析 | `lib/analytics.js` + 三个只读路由 | 缺数清单（该采哪些）+ 日 digest（已采的说明了什么） | 不给建议数值：没上报一律 `noData` / `lastValue:null` |

分层是刻意的：**取数源永远不进公司插件**（凭据、风控、页面改版都在宿主侧承担），公司侧只保证「报上来的数口径统一、缺了什么看得见」。

---

## 2 每日节律（每天一次，固定时刻）

**一个节律会话跑这四步，顺序不能换**——先问「缺什么」再去取，取完才回看「说明了什么」：

1. **读缺数清单**：`POST /api/content-company/analytics/gaps`，body 可缺省（全清单）或带 `{work,unit}`。
   返回 `{items, skipped}`；`items[]` 每项带 `metricId`、`segments`（该对象已生成几段）、`lastValue`、`lastDay`、`gapDays`、`why`（人话说明为什么要这个数）。
   `items` 为空 **不等于** 数据好——先看 `skipped`：没有 `video-segment` 行就没有可跟踪对象（`reason` 会写明「先用 `company_record_video` 上报段」）。
2. **按清单取数**（宿主侧）：优先平台接口；没有接口就浏览器打开数据中心截图，用视觉模型把数字读出来。**读不准就不报**，不要填估算值——`company_record_metric` 会按受控词表与取值范围打回越界值，但不负责识别「你猜的」。
3. **逐条上报**：`company_record_metric({work, unit, metric, value, source, note})`。
   - `metric` 走**受控词表**（完播率 / 3 秒留存 / 掉点秒 / 点赞转粉率 / 评论区情绪 / 追读率 / 完读率 / 付费转化率 / 采纳热点条目），未知名一律打回；
   - `source` **必填**（平台名 / 人工统计 / 发布侧回灌）——没有来源的数无法复核；
   - `note` 写样本量与统计时段，否则第二天的对比没有依据。
4. **回看并给建议**：`POST /api/content-company/analytics/digest`（别名 `analytics/daily`，同一实现、同一形状）。
   拿到的是每 `(work,unit)` 的 `metrics`（含 `latestDay`、`trend` ∈ up/flat/unknown、前后窗口均值）、`anomalies`（掉点秒超阈、百分比类下滑超阈）、`stale`、`noData`。
   **建议要落到动作上**：完播掉了改前几秒的钩子和镜头长度；3 秒留存掉了只换首镜/第一句台词；掉点秒给出具体秒数才落到某一格分镜。阈值默认 `dropSeconds:3`、`declinePct:5`。

单条指标要历史就 `POST /api/content-company/analytics/series`，`work`/`unit`/`metric` 三者必填（少一个不猜），返回 `[{day,value,source,ts}]`。

> **代理侧会话的读入口**：上面三个 HTTP 路由挂在宿主 connection 层，要浏览器会话 cookie（`dsh-auth-*`，HMAC 签名）才过鉴权——代理会话拿不到（curl 实测 401，2026-12-17）。代理侧改用 `node scripts/analytics-read.mjs <gaps|digest|series> [--date/--work/--unit/--metric/--days/--drop-threshold/--decline-threshold]`：它只读扫 `~/.dsh/storages/content_company/<table>/*.json`（`{version,record}` 信封）还原 `loadAll()` 快照，与插件 in-process 读的是同一份数据，**绝不写盘**。写路径不变，仍走 `company_record_metric` / `company_record_video` 工具。

---

## 3 缺数与异常的处理口径

- **拿不到数**：什么都不要写。清单里它明天还会在（`lastValue:null`），这比填一个假数有用——假数会让 digest 出假趋势。
- **段都没上报**（`skipped` 里有「没有 video-segment 行」）：这是**上报缺了**，不是平台缺数。生成侧的 `generation-operator` 必须逐段调 `company_record_video`（Q1 裁定：会话自觉上报，不改画布插件）。
- **参数不合法**：路由返回 `{ok:false, refused:'中文说明'}`，不走 400 的错误通道——看板要的是能读懂的原因（例：`asOfDate 要 YYYY-MM-DD 这样的日期字符串`）。
- **阈值边界是严格大于**：`掉点秒 > 3` 才算异常、百分比类**下滑超过** 5 个百分点才算异常。恰好 3 秒、恰好 5 个百分点落在**不判**一侧——要按「≥」判就改 `DEFAULT_DROP_SECONDS_THRESHOLD` / `DEFAULT_DECLINE_PCT_THRESHOLD` 的用法（`lib/analytics.js:385` 一带），同时把 digest 回包的 `thresholds` 与测试一起改，别只挪判定。
- **窗口起点算不出来时不做边界过滤**：`asOfDate` 传了 `2026-13-40` 这种形状对、语义错的串，`from` 为 `null`，此时按全部历史判有无数据，**不能**把已上报的指标误报成 `noData`（否则「有数却没数」会骗着人再去采一遍）。

- **跨窗口对比不足**（只有一个窗口的数）：`trend:'unknown'`，**不判涨跌**。至少要两个窗口才谈趋势。

---

## 4 节律本身怎么挂、怎么验有没有生效

挂法（用户已授权的定时任务）：`schedule_create`，`target:'new_once'` —— 固定同一个回流会话，好处是它能跟昨天比、能把「哪个平台取不到数」的经验累积下来；若更想要每天独立会话（更干净但跨日对比要自己捞），改成 `target:'new'` 即可。

节律 prompt 只写四步的动作，不写数值口径（口径在本文件与 `lib/analytics.js`，改一处就够）。

验生效（不靠感觉）：

1. `POST /api/content-company/analytics/gaps` → 有 `items`，且每项 `why` 非空；
2. 第二天的台账里应出现新的 `event:'metric'` 行（`stage_log` 里按 `(work,unit)` 能对上）；
3. `POST /api/content-company/analytics/digest` 里对应指标的 `latestDay` **往前挪了一天**——`latestDay` 不挪，就是节律没跑或取数全失败；
4. 缺数清单连续多天不动 ⇒ 说明取数层没接上（不是分析层的问题），先查宿主侧能不能打开那个页面。

---

## 5 现在到哪儿了 / 还缺什么

已落地：`lib/analytics.js`（缺数清单、单条序列、日 digest、`localDay` 本地日口径）、`lib/routes-analytics.js`、三条路由挂载（`index.js:1299` 起，别名 `daily` 不另写一份实现）、`tests/wiring-analytics-gates.test.js`（W-1..W-7 锁路由名、空台账口径、refused 通道、别名同形、`gateEvidence` 共存、释放抢拍不炸）、`tests/analytics-metrics.test.js`（指标级对象断言）。

仍缺：
- **取数适配器还没有**——宿主侧目前得人工/半自动截图读数，节律里第 2 步是最脆的一环；
- **豆包侧回流不经过公司台账**（`doubao_beat_grid`/`doubao_seam` 的数只在豆包项目目录），要进趋势就得由节律会话读出来再 `company_record_metric` 上报；
- 阈值目前全局默认，未按 `work`/`line` 覆盖（改阈值要同时改 digest 回包里的 `thresholds`，别只改判定）。
