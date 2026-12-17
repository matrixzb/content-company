# P2 合体设计稿 · 小说工坊全量内收 ＋ UI 整体重设计

> 状态：**待用户核**——核过才拆路实施。
> 写于 2026-12-17 · lead · 分支 feat/p2-integration
> 输入：docs/P2-inventory-server.md（260 行）、docs/P2-inventory-client.md（232 行），两路盘点均带 文件:行号 证据。
> 本文新增判断标【设计判断】，其余论断以两份盘点报告为据；行号缩写 WB＝dsh-novel-workbench/lib、CC＝content-company。

---

## 〇、一页纸摘要

**目标**（PLAN-ONE-PLUGIN.md:371＋§八-8:179）：dsh-novel-workbench 的四簇能力——章节看板／候选稿抽卡／成品书库／插图链——在 content-company 内原生实现，不再跳转；UI 整体按 company 口径重设计。

**体量**：服务端 ~12.9k 行（105 动作）＋客户端 6979 行。

**核心策略一句话**：
**纯逻辑 core（~5.4k 行，零宿主绑定）近乎原样内联 ＋ action 壳（~3k 行，单作品模型）按 company handler 形态重写 ＋ 客户端不搬旧样式、直接按 company 口径（className＋DICT＋注册表）重写四视图。**

**数据总纲**：works 行＝身份，projectDir＝落盘根；章节级数据保持文件形态（人可读口径，store.js:4）；公司级状态保持 kv（works/stage_log/handoffs＋r2 7 表不动）。

**节奏**：6 阶段——Phase 0 底座 → 四簇各自成路（插图链最薄先做）→ Phase 5 收尾退役桥。

**待拍板**：8 个决策点（§六 D1–D8），核设计稿时一并定。

---

## 一、依据与边界

### 1.1 出处
- PLAN-ONE-PLUGIN.md:371（P2 定义）：「小说工坊功能全量内收＋UI 整体重设计（§八-8），dsh-novel-workbench 的能力（章节看板、候选稿抽卡、成品书库、插图链）在本插件内原生实现，不再跳转。」
- PLAN-ONE-PLUGIN.md:179（§八-8 用户拍板）：「小说工坊功能全部做进插件，UI 整体重新设计——路线由 P1（壳层）改为 P2（合体）；I 组从『接入』升为『内收重写』。」
- 现状锚点：CC/client/panel.js:1697-1764 的 M10 StudioView 是 P1 壳层产物——RPC 跑手（STUDIO_TABS 五子页签 pack/board/draft/library/health ＋ RpcRunner 动作选择器＋JSON 参数框＋裸 JSON 输出），直连 bridge `POST /novel-studio/api/`（panel.js:342-365 studioCall）。**P2 做完，它被四个原生视图取代。**

### 1.2 非目标（本设计不做）
- 不动三线阶段机、36 岗名册、roleflow 决策流（P2 只内收小说工坊能力）。
- 不启用 annotate.js 批注微调（死代码，server 报告 §1.5；除非 D4 拍板启用）。
- cross-learn 跨书分析默认缓收 P3（server 报告 §六；除非 D3 拍板）。
- 不改变 company 记账模型：章节写作过程仍在作品目录内，公司侧照旧用 stage_log/handoffs 记账。

---

## 二、服务端架构

### 2.1 目录规划【设计判断】

```
content-company/
  lib/novel/
    core/            # ~5.4k 行近原样内联（纯逻辑，零宿主绑定）
      text.js        # 215 行：splitSegments/charCount/writeAtomic/enqueueWrite…（WB core/text.js）
      draft.js       # 377 行：候选稿全流程纯逻辑＋确定性合稿 mergeSelection
      detail.js      # 70 行：细纲取材
      novel-stages.js# 1023 行：原 WB core/pipeline.js——★改名（与 CC lib/pipeline.js 同名不同物，server §七-8）
      plot.js        # ~900 行纯函数群：张力曲线/伏笔欠账/情节问题
      pack.js        # 521 行：写作包①-⑪节组装，15000 字硬顶（pack.js:42，勿改，server §七-4）
      rules.js       # 210 行：指令.json 硬约束
      provenance.js  # 349 行：规则溯源
      ledger.js      # 715 行：作品内道具台账——与 stage_log 语义不同，不合并（server §2.3）
    prompts/         # 提示词＋解析组（~0.9k 行）
      summary.js / distill.js / novel-import.js / novel-learn.js / pack-assemble.js
    llm.js           # 宿主 llm 适配器（WB core/llm.js 124 行移植，见 §2.4）
    works.js         # ★新写：作品定位层（见 §2.2）
    api.js           # ★重写：action 壳（~3k 行，company handler 形态，见 §2.3）
```

- **不收**：WB core/annotate.js（374 行，v3.4.2 未接线死代码）。
- **旧目录兼容**：`.dsh-novel-craft → .dsh-novel-studio` 改名探测保留（WB context.js:83-90），存量作品无感迁移。
- **状态目录约定照抄**：每作品 projectDir 下 `.dsh-novel-studio/`（候选稿/作者偏好档案.md/书配置.json/回收站/章节设定/写作包/备份…全清单见 server 报告 §2.1）。

### 2.2 作品定位与多作品改造（缺口最大处，server §2.3）

WB 是**全局单作品**（cx.requireProject，WB context.js:128-132；book.switch 切换，api.js:4246）；company 是多作品表。改造三原则：

1. **所有 novel 动作签名带 `work` 参数**；novelCx＝`{ projectDir, stateDir, config }` 按调用解析，废除全局「当前作品」态。
2. **projectDir 解析优先级**：works 行 `projectDir` 字段（index.js:1502，works/create 已接收）→ 空则回落 `resolveWorkDir(cfg.worksRoot, workId)`（lib/tools.js:890-903，自带保留名/路径逃逸校验）。
3. **废除 book.switch**：company 天然多作品，「切书」＝选作品，无需状态切换动作。

### 2.3 路由与传输

- **单端点＋a 分发**：`POST /api/content-company/novel/api`，body `{a:<action>, ...参数}`，api.js 内分发。与 WB 单端点形态同构（WB index.js:88-123），company 的 route() 机制（index.js:828-847）提供 `{ok,value}` 信封与 400 错误形态——**不搬路由表，只搬动作函数**（server §〇）。
- **动作名不改**：105 个动作保持原 `a` 值（state/chapter.get/newchapter.draft/learn.scan/portraits.add…），端点不同故无冲突，客户端迁移成本最低。
- **客户端传输**：新增 `novelCall(action, body)`——studioCall 同款调用形态，指向 company 自有路由；不再有 503→studio-disabled／fetch 失败→studio-unreachable 的桥错误码（同源同进程，桥不存在了）。studioCall/probeStudio 于 Phase 5 退役（D7）。

### 2.4 LLM 通道

**实证：company 现状零 LLM 通道**（index.js/lib 无 llm/hostCtx/callModel 任何命中）。方案：

- 移植 WB core/llm.js（124 行薄适配器）→ lib/novel/llm.js：loadLlmModule 动态 import `@deepseek-ai/dsh-llm`（llm.js:33）＋ resolveRoute（:44）＋ callModel（:67）。宿主 llm 服务在 DSH 内同源，company 的 ctx 同样可取（WB 走 hostCtx.get('llm')，api.js:1350）。
- provider/model 配置对应 WB 的 distillProvider/distillModel（WB index.js:27-28 config schema）→ 进 company 设置。
- 15 处 callModel 调用点（api.js:1396,1754,1890,1947,2247,2581,2918,3060,3977,4108,4427,4486,4518,4751 等）全部经此通道，无旁路。

### 2.5 数据并入总表（哪些进文件、哪些进 kv）

| 数据 | WB 现状 | 内收形态 | 依据 |
|---|---|---|---|
| 章节正文/剧情总结/人物卡/候选稿/marks/picks/写作包/回收站/备份 | projectDir 文件系统 | **保持文件形态**（projectDir/.dsh-novel-studio/） | store.js:4「状态一律进表，人可读」之 human-readable 半句；文件即事实源，看板聚合层现算（WB workspace.js:370 readWorkspace）；「删除不真删」安全网保留（server §七-7） |
| 公司级状态 | —— | kv 不动：works/stage_log/handoffs＋r2 7 表（store.js:12-15） | §八-6 唯一事实源裁定 |
| 小说作品级配置（绑定类型等，原书配置.json） | projectDir/书配置.json | **work_settings 行**（index.js:210 已有按 work 取行模式） | kv 化，公司可查 |
| 小说 UI 设置（字号/缩放） | config.save（WB index.js:17-33） | 插件 settings（全局，非作品级） | UI 级偏好跨作品一致 |
| 成品书库 | ~/.dsh/novel-learn/<taskId>/（用户级，跨作品） | **原样保留**（D1 豁免） | 天然跨作品资产，与 works 无关（server §1.3） |
| 类型库 | ~/.dsh/novel-studio-types/（用户级） | **原样保留**（D1 豁免） | 同上 |
| 插图 | 人物卡 json「立绘」字段＋卡片同目录 立绘/ | 保持；阶段挂钩 ILLUSTRATION（lib/tools.js:46，novel 线 qc 后）已预留 | server §1.4/§2.3 |

### 2.6 阶段机挂钩

- 插图链 → `ILLUSTRATION = { line:'novel', stage:'assets', afterStage:'qc' }`（tools.js:46）：正文过终审后才配图，不反向影响视频线。
- 其余三簇不新增阶段；写作进度照旧经 stage_log/handoffs 记账（P2 不改记账模型）。

---

## 三、四簇内收明细

> 动作全清单与行号见 server 报告 §一；此处只记处理决策。

### 3.1 插图链（3 动作，最薄，第一路）
- portraits.list/add/remove（api.js:3698/3719/3770）：数据层薄——人物卡 json＋立绘/ 子目录＋base64 内联返回；写卡先备份再串行写（api.js:3658-3665）。
- UI 从 WB「设定页人物卡右栏 244px 竖栏」（WB:5085-5179/5806-5914）升为**独立 art 视图**：左人物卡列表（只读）＋右立绘管理；保留「删除即备份（移 备份/立绘/）」「同目录还有 N 张没挂到这张卡」两个细腻交互；dataURL 内联 DOM 改 objectURL/懒加载（client 报告包袱⑩）。
- 「书→章→插图」关联链路是 WB 没有的新功能 → D6 拍板。

### 3.2 章节看板（26 动作＋文件底座）
- 动作：state 聚合／chapter.get·save·delete（保存带备份）／setup.*／summary.*（YAML 头 6 行给机器）／people.*（别称投票/人物卡草稿/字段猜测）／consistency.check／plot.analysis／config.save。
- 文件底座 files.checklist/dirs（设定文件核对单）随本簇内收（它同时是书库簇入口，Phase 4 直接复用）。
- UI【设计判断】：**新建真看板**（按状态分列：缺正文/有正文/缺总结/有总结＋筛选 Chip）＋**表格留作兜底视图**；编辑视图（textarea 整章）与总结查看层合并为一套渲染（WB 两套重复，client 报告槽点③）→ 具体形态 D2 拍板。
- 反向引入：WB 的 leaveFlow 脏守卫（WB:61-120）＋就地确认层（WB:6743-6813）补进 company 全局（CC 现状没有，client 报告⑥-4 建议）。

### 3.3 候选稿抽卡（22 动作，最重）
- 动作：newchapter.*（status/directions/brief/setupDraft/nextMoves/draft）／drafts.list·delete／draft.read·mark·pick·pickAll·merge／trash.*／distill.*／profile.*／types.*／pack.preview。
- **三条产品立场，内收时一字不改**（server §七-4/5）：① 合稿确定性——只拼选中段落、缺口明写〔此处需过渡〕、绝不让模型补写（draft.js:15,285-288）；② 写作包 15000 字硬顶与分节配额（pack.js:42，作者实测参数）；③ 双通道分离——勾选＝进合稿、👍👎＝只进偏好档案（WB:1035-1096）。
- distill 闭环（好坏标注→LLM 压规律→勾选采纳写偏好档案）是抽卡簇收尾，必须收（server §六）。
- UI：双栏阅读器＋四步开新章向导（WB:821-1792 心智完整）；tab 多开收敛与否 → D5；写作包透明面板（WB:1640-1670）保留并强化；ChapterBrief 成本分层（免费本地统计自动载＋付费建议手动触发，WB:1899-2138）保留。

### 3.4 成品书库（33 动作）
- 动作：learn.*（import/uploadBegin/uploadChunk/uploadFinish/scan/digest/summarize/runAll/setMeta/get/list/delete/cross*）／files.*/file.*/dir.*（文件底座复用）／rules.*（指令 CRUD）／work.create·init（**合并进 works/create**：四子目录骨架作 projectDir 初始化选项，server §六）。
- runAll 单本编排收（断点续跑以 scan-progress.json 为准，api.js:4578-4586，按「已判定最大序号+1」续传而非条数——防死循环设计原样保留）；cross-learn 缓收 → D3。
- 分片上传算法搬、实现换标准姿势（FileReader+fetch 替代手写 CH=0x8000 base64，client 报告槽点③）。
- UI：从 WB「藏在偏好档案→作品分析按钮后」（WB:4141-4155 自认太密）升为**独立 library 视图**；verdicts「为什么挑中」可解释＋结果默认收起降噪保留。

---

## 四、UI 重设计

### 4.1 视图映射（WB 8 页 → company 4 视图＋共享件）

| WB 页 | 内收去处 | 说明 |
|---|---|---|
| chapters＋plot＋files（核对单部分） | **novel 章节看板** | 真看板＋表格兜底＋编辑＋总结层＋人物卡＋体检 |
| drafts＋profile（偏好档案/类型/提炼） | **drafts 候选稿抽卡** | 双栏＋向导＋distill；类型库管理收进本视图 |
| learn（书库）＋rules（指令） | **library 成品书库** | 独立入口；四步流水线＋指令 CRUD |
| files（人物卡立绘右栏） | **art 插图链** | 独立视图＋人物卡选择 |
| settings | 插件 settings | 不单独成视图 |
| trash（回收站） | 共享组件 | trash.*/rules.* 结构同构，抽一套通用回收站组件（client 报告③对账提示） |
| ——（M10 StudioView RPC 跑手） | **被四视图取代** | Phase 5 退役 studioCall/probeStudio/STUDIO_TABS（D7） |

- 注册方式：四簇各注册一个 view 进 VIEW_COMPONENTS＋INLINE_VIEWS（panel.js:2068-2075 注册表机制），契约锚点 `window.__DSH_CC_VIEWS__` 同步更新；组件统一 props `{t, work, operator, refresh, tick, active, toast}`（panel.js:544）。
- 【设计判断】NAV 显示条件：选中 novel 线作品时四项常显；其他线显示空态引导（不隐藏入口，避免「功能消失」错觉）。

### 4.2 company 口径重写清单（**直接按新口径写，不做「先搬后改」二段式**）

| 维度 | WB 写法 | 内收写法 | 工作量 |
|---|---|---|---|
| 样式 | 648 处内联 style 对象＋token C | className token CSS（CC 现 317 处） | **最大工程量**，逐视图重写 |
| i18n | 中文硬编码 | DICT zh/en 全量进典＋t() | 全量校对 |
| 版本 | VERSION_TEXT 单点（WB:38） | BUILD_TAG 三处同步（index.js:55/panel.js:27/tests:24） | 每 Phase 同步 |
| 刷新 | 'novel-studio:refresh' CustomEvent | refresh/tick props（panel.js:544 机制） | 弃事件 |
| 弹窗 | window.confirm/alert 原生＋就地确认层混用 | 统一就地确认层（pageAsk 模式反向引入） | 全替换 |
| 传输 | 单 rpc() POST bridge | novelCall() 走 company 自有路由 | 新写一个传输函数 |
| React/单文件 | require('react')＋createElement，6979 行 | 同源零改造；四视图仍留 panel.js 同一文件（契约），按区段注册 | 区段纪律防互踩 |

### 4.3 保留交互清单（进新设计，client 报告⑥）
1. 抽卡双通道心智（勾选＝合稿 / 👍👎＝偏好，彻底分离）。
2. 写作包透明面板（让用户看见模型拿了什么料）。
3. 成本分层：免费本地统计自动载＋付费模型建议手动触发；批量操作先报调用次数再执行。
4. leaveFlow 统一离开守卫＋就地确认层（反向引入 company 全局）。
5. 删除即备份（立绘移 备份/立绘/、章节移回收站、合稿原稿自动备份）。
6. 断点续扫按序号续传＋verdicts 可解释＋结果默认收起。
7. TensionChart SVG 折线（最近 12 章、5 分制、4 分参考线）。
8. 「同目录还有 N 张没挂到这张卡」防漏挂提示。

### 4.4 甩掉的包袱（client 报告⑥后十条 → 处理）
名不副实的表格看板→真看板（D2）；648 内联 style→className；中文硬编码→DICT；原生 confirm→就地确认层；6979 行单页→四视图分区段；CustomEvent→props；书库深埋→独立视图；插图嵌右栏→独立视图＋（D6 链路）；972 行三层嵌套→收敛（D5）；dataURL 内联 DOM→objectURL/懒加载。

---

## 五、实施拆路建议（用户核后执行）

| Phase | 内容 | 交付物 | 验收 | 依赖 |
|---|---|---|---|---|
| **0 底座** | core 内联＋novel-stages 改名＋llm 适配器＋works.js 定位层＋route 骨架（novel/api 空实现回 state）＋冒烟测试基线（WB 无 tests 目录，从零建） | lib/novel/**＋index.js 路由挂载＋tests/novel-*.test.js | node --test 全绿；novelCx 可解析（projectDir 两级回落）；route 回 {ok,value} | — |
| **1 插图链** | portraits 3 动作＋art 视图 | lib/novel/api.js 增 3 动作＋panel.js art 区段＋tests | 挂图/摘图/备份/渲染/空态；ILLUSTRATION 阶段挂钩可查 | 0 |
| **2 章节看板** | 看板 26 动作＋文件底座（files.checklist/dirs）＋novel 视图＋leaveFlow 引入 | 同上结构＋novel 视图 | 看板聚合/编辑保存带备份/总结生成回填/人物卡/体检；脏守卫拦未保存切页 | 0 |
| **3 候选稿抽卡** | 22 动作（newchapter/drafts/trash/distill/profile/types/pack.preview）＋drafts 视图＋通用回收站组件 | 同上结构 | 向导四步跑通/双通道分离/确定性合稿/distill 写偏好档案闭环 | 0 |
| **4 成品书库** | learn.*＋rules.*＋library 视图（独立入口＋分片上传标准姿势＋断点续扫） | 同上结构 | 上传/粗扫续传/精读/报告/指令 CRUD；work.create 合并进 works/create | 0,2（文件底座） |
| **5 收尾** | M10 退役（studioCall/probeStudio/STUDIO_TABS 删除）＋BUILD_TAG 同步＋DICT 全量校对＋__DSH_CC_VIEWS__ 锚点更新＋全量测试＋文档 | panel.js/index.js/tests/docs | 全量测试绿；桥代码零残留；报告落档 | 1-4 |

- **并行建议**【设计判断】：Phase 0 先行定样板；随后 1＋2 可双路试点（服务端动作组文件互不相交），3、4 串行；panel.js 单文件——并行路各占独立区段、**集成按序落盘**（同工作区并发写同一文件无冲突检测，须由集成方逐段落盘＋复核 diff）。保守替代：全串行 0→1→2→3→4→5。
- 每 Phase 出口同一道闸：node --test 全绿＋BUILD_TAG 同步＋提交。

---

## 六、决策点（待拍板）

| # | 问题 | 选项 | 建议 |
|---|---|---|---|
| D1 | 用户级目录豁免：novel-learn（~/.dsh/novel-learn）与类型库（~/.dsh/novel-studio-types）与 store.js:4「不往 ~/.dsh/ 写自定义记忆文件」口径有张力 | a) 保留原位＋决策记录明示豁免；b) 迁到 company 数据目录 | **a**——该口径本意是记忆文件，这两处是用户资产库；且跨作品共享是特性 |
| D2 | 章节看板形态 | a) 新建真看板（状态分列）＋表格兜底，拖拽列 P2 内增强；b) 只做表格增强（筛选 Chip 强化） | **a 分两步**——先分列看板（无拖拽），拖拽视工作量进 P2 尾或 P2.5 |
| D3 | cross-learn 跨书分析 | a) 缓收 P3；b) 进 Phase 4 | **a**——依赖多本书各自出报告，且产出反哺路径与 distill 重叠，先跑通 distill 闭环 |
| D4 | annotate.js 批注式微调（374 行死代码） | a) 不收；b) 顺带启用批注 UI | **a**——v3.4.2 无 API 无 client 引用 |
| D5 | 候选稿 tab 多开 | a) 收敛单开＋快速切换；b) 保留多开 | **a**——WB:821-1792 三层嵌套是最重认知负担 |
| D6 | 插图链「书→章→插图」关联 | a) P2 保持现状（人物卡→立绘）；b) 新建关联（章节→出场人物→卡片→立绘，新功能） | **a**——内收先忠实；关联链路是新产品功能，单列需求 |
| D7 | M10 桥退役时机 | a) Phase 5 内收完成后删 studioCall/probeStudio/STUDIO_TABS；b) 迁移期双轨并存 | **a**——双轨意味着双份错误码与双份状态，P2 口径是「不再跳转」 |
| D8 | 路由粒度 | a) 单端点 /api/content-company/novel/api＋a 分发；b) 每动作一路由 | **a**——与 WB 同构、客户端迁移成本最低、105 路由不现实 |

---

## 七、风险与坑（实施前必读，汇总自两份盘点）

1. **单作品全局态是最大架构差异**：所有动作签名带 work；novelCx 按调用解析（§2.2）。
2. **用户级目录两处**（novel-learn/types）跨作品共享——D1 豁免要在决策记录明示（§2.5）。
3. **LLM 通道零起点**：company 无现成设施，llm.js 移植＋15 处调用点收口，勿留旁路（§2.4）。
4. **写作包 15000 字硬顶与分节配额是作者实测参数，勿顺手改**（pack.js:42）。
5. **合稿确定性原则是产品立场**：缺口明写标记、绝不模型补写（draft.js:15,285-288）。
6. **旧目录兼容**：.dsh-novel-craft→.dsh-novel-studio 探测保留（context.js:83-90）。
7. **回收站两域＋备份目录是安全网，别丢**（context.js:29-31、api.js:3658）。
8. **pipeline.js 同名陷阱**：内收即改名 novel-stages.js（§2.1）。
9. **客户端两大全量重写**（client 报告关键判断）：648 处内联 style→className、中文→DICT i18n——按视图逐段重写，不做二段式。
10. **WB 无测试目录**：Phase 0 要建冒烟测试基线（core 纯函数＋works 定位＋route 信封），否则 5.4k 行内联无安全网。
11. **panel.js 单文件契约**：四视图＋共享件仍在一个文件（无构建步骤硬约束，panel.js:8-9），区段纪律＋集成方复核 diff。
12. **state 有 30s 服务端缓存**（WB TECHNICAL §4.3，panel.js:1723 写后读 force:true 的由来）：内收后 novel 侧 state 聚合是否保留缓存是 Phase 0 决策——【设计判断】保留同款缓存但写后失效，而非固定 30s。

---

*设计稿完。待用户核（含 D1-D8 拍板）后拆路实施。*