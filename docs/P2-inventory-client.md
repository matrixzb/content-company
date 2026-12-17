# P2 源码盘点 · dsh-novel-workbench 客户端 UI 侧

> 盘点员：p2-inventory-client · 写于 2026-12-17 22:59 · 只读盘点，未改任何代码、未做 git 操作
> 依据：交接单 `content-company-ledger-memory/_handoff/2026-12-17-2126-P2-合体开工（小说工坊内收＋UI-重设计）.md`；总规划 `docs/PLAN-ONE-PLUGIN.md` §八-8（:179，「小说工坊功能全部做进插件，UI 整体重新设计」）与 §十一 P2（:371，「章节看板、候选稿抽卡、成品书库、插图链在本插件内原生实现，不再跳转」）。

**路径缩写**（全文论断均带 文件:行号）：
- **WB** = `/Users/wingzb/.dsh/profiles/desktop/node_modules/dsh-novel-workbench/lib/client.js`（6979 行 / 337,596 字节）
- **CC** = `/Users/wingzb/deepseek-harness/content-company/client/panel.js`（2219 行）

---

## ① UI 总体结构

### 1.1 形态与挂载

- WB 是一个 **React 插件**：`window.__ModuleLoader__.load({ id:'dsh-novel-workbench', factory })` 包裹整个文件（WB:11-13），factory 内 `require('react')` 并解构 hooks（WB:18-19）。全程 `React.createElement`，**无 JSX、无构建步骤**——这点与 CC 一致（CC:24-25 `h = React.createElement`）。
- `exports.apply(ctx)` 注入两个宿主插槽：`sidebar.footer.action`（侧栏入口按钮）＋ `shell.overlay`（全屏工作区浮层）（WB:4-9 头注释；apply 在文件尾）。
- 宿主基址兜底：桌面版页面是 `file://`，`location.origin` 为字符串 `"null"`，故用 IIFE 探测后回退 `http://dsh.internal`（WB:26-29）；API 前缀 `/novel-studio/api/`（WB:30）。
- 界面版本号 `VERSION_TEXT='v3.4.2'` 只在 WB:38 写一次（注释明言由 `version.ps1` 替换该字面量）——对应 CC 的 `BUILD_TAG` 三处同步机制（CC:27 定义、CC:549 底栏显示、CC:2081 挂 `window.__DSH_CC_BUILD_TAG__`）。

### 1.2 区段划分（行号速查表）

| 区段 | 行号 | 体量 | 内容 |
|---|---|---|---|
| 头注释＋模块加载 | WB:1-38 | 38 | 形态说明、ModuleLoader、版本字面量 |
| 开合状态单例 | WB:40-54 | 15 | `openStore`＋`setOpen`/`useOpen`（两插槽共享开关） |
| 离开守卫单例 | WB:61-120 | 60 | `leaveFlow`：脏守卫注册/挂起/保存后离开 |
| 设计系统 | WB:122-185 | 64 | 色板 token `C`、`btn()` 5 档、card/input/area style、fmt 三件套 |
| RPC 与小组件 | WB:188-275 | 88 | `rpc()`、`copyText`、`revealPath`、`Chip`、`Empty` |
| **章节页 ChapterPage** | WB:279-816 | 538 | 列表表格＋编辑视图＋总结查看层 |
| **候选稿页 DraftsPage** | WB:821-1792 | 972 | 双栏抽卡＋开新章向导（最大单页） |
| 张力折线 TensionChart | WB:1801-1890 | 90 | SVG 折线，最近 12 章、5 分制、4 分参考线 |
| 开章体检 ChapterBrief | WB:1899-2138 | 240 | 向导右侧栏：四块统计/建议 |
| 回收站页 TrashPage | WB:2142-2336 | 195 | 回收/彻底删除 |
| CrossApply | WB:2358-2454 | 97 | 横向对比结果采纳区 |
| 作品分析弹窗 AnalysisModal | WB:2455-2613 | 159 | 左书库右结论、可拖分隔条 |
| **成品书库 LearnLibrary** | WB:2621-3447 | 827 | 上传→粗扫→精读→汇总四步流水线 |
| 指令页 RulesPage | WB:3448-3781 | 334 | 指令 CRUD＋回收站 |
| 偏好档案页 ProfilePage | WB:3782-4387 | 606 | 档案正文＋类型 CRUD＋提炼规律＋分析入口 |
| 情节体检页 PlotPage | WB:4391-4979 | 589 | 情节分析/一致性/人物卡草稿 |
| 设定页 FilesPage | WB:4983-5951 | 969 | 设定文件树＋**插图链（角色立绘）** |
| 目录选择器 DirPicker | WB:5964-6374 | 411 | 选书/建书/发现候选目录 |
| 设置页 SettingsPage | WB:6375-6542 | 168 | config.save 三处＋候选稿目录说明 |
| 导航数组 PAGES | WB:6546-6555 | 10 | 8 页定义 |
| 外壳 Studio | WB:6557-6815 | 259 | 顶栏/左导航/页面分发/就地确认层 |
| 入口 Entry | WB:6826-6853 | 28 | 侧栏底部按钮 |
| 浮层 Shell | WB:6868-6968 | 101 | everOpen 机制＋z-index 分层 |
| 导出 | WB:6972-6975 | 4 | `Entry/Studio/Shell/rpc` |

### 1.3 导航组织

- **8 页左导航**：`PAGES = [chapters📖章节, drafts✍️候选稿, trash🗑回收站, plot📈情节, rules📌指令, profile📋偏好档案, files📁设定, settings⚙️设置]`（WB:6546-6555）。Studio 内 `page` state 分发到各 Page 组件（WB:6725-6739）。
- **切页有守卫**：`gotoPage` 先查 `leaveFlow.dirtyOnes()`，有未保存改动就弹**就地确认层**（pageAsk，WB:6568-6576、6743-6813），不跳浏览器 confirm。
- **顶栏**：书选择按钮→DirPicker→`rpc('book.switch',{projectDir})`（WB:6608-6626）；刷新按钮广播 `window CustomEvent 'novel-studio:refresh'`（WB:6706）；`uiScale` 用 CSS zoom 整体缩放（clamp 0.8–1.6，WB:6602-6603）。
- **Shell everOpen**：首次打开前不渲染 Studio；打开后**永不卸载、只 `display:none` 收起**——保状态（当前页/开着的候选稿/生成循环）（WB:6868-6968，主体 fixed inset0 zIndex900，未保存确认层 zIndex980，面板 `min(1240px,100%)×min(820px,100%)`）。CC 已有同款机制（CC:505-511）。

### 1.4 状态管理

三层并存，无统一 store：
1. **模块级单例**：`openStore`（WB:40-54）、`leaveFlow`（WB:61-120，guards/pending/listeners 三集合＋subscribe 发布订阅）。
2. **每页 useState**：各 Page 组件自持（如 DraftsPage 的 groups/tabs/activeKey、LearnLibrary 的任务列表），页面卸载即丢——靠 everOpen 保住。
3. **全局 state prop**：Studio 用 `rpc('state')` 拉全书状态（WB:6580），以 `state` prop 下发给 chapters/drafts/profile 等页，`onRefresh` 回调刷新。
4. **跨页通信**：`'novel-studio:refresh'` window CustomEvent（发 WB:6706，听 WB:978-984 等）。
5. **DOM 直写极少**：仅 `readerRef.scrollTop=0`（WB:991-994）、`bodyRef.scrollTop` 顶/底（WB:427-560 编辑视图工具条）等个别处；主体是 React 受控渲染。

---

## ② 四簇逐簇 UI 分析

### 2.1 章节看板 → ChapterPage（WB:279-816）

**现状：名为「看板」，实为表格＋编辑视图双形态，无拖拽。**

- 列表视图（WB:564-815）：顶部工具条（N 章 Chip、缺总结数 Chip、补写进度 Chip、「📝 补全缺失总结」按钮）；主体是 **table**（章/标题/字数/状态/操作，WB:596-719）。状态列两个可点 Chip（有正文·/缺正文、有总结·/缺总结）；操作列 编辑/看总结/总结或重写/删除。
- 编辑视图（WB:427-560）：返回按钮遇脏弹 askBack 就地确认层；未保存 Chip（● 未保存/已保存）；⤒顶/⤓底；📋复制整章；📂目录（`revealPath`）；保存按钮 busy 态；textarea 字号 `readFS+1`（`config.readFontSize` 默认 12.5）。
- 剧情总结查看层（WB:722-814）：fixed 覆盖层 zIndex950 点蒙层关闭；手改/保存/重写（confirm 旧总结会备份）/✨生成；生成完自动 `summary.get` 回填。
- 关键交互流：点行「编辑」→`rpc('chapter.get')`（WB:324）→textarea 编辑→`rpc('chapter.save')`（WB:337，toast 报备份路径）；「补全缺失总结」→confirm 报「会调 N 次模型」→`fillAllSummaries` 循环 `rpc('summary.generate')` 带 sumProgress（WB:389-410）；删除→`rpc('chapter.delete')`（WB:417，confirm 说明移回收站可找回）。
- 脏守卫：`leaveFlow.add('chapter')`，editingRef/saveRef 挂载（WB:306-319）。
- **亮点**：状态 Chip 一眼可点筛选；批量补总结「先报调用次数再执行」；就地确认层（不离开本页）。
- **槽点**：①「看板」只是表格，P2 要的真看板（拖拽/分列）不存在，需新建；②编辑视图整章塞一个 textarea，无分节/无大纲侧栏；③总结查看层与列表层是两套渲染，重复代码多。

### 2.2 候选稿抽卡 → DraftsPage（WB:821-1792，全文件最大单页）

**现状：双栏「左列表右阅读器」＋四步开新章向导，抽卡心智完整。**

- 数据：`rpc('drafts.list')` 按章分组（WB:964）；tab 多开机制 `keyOf=chapter|name`，`rpc('draft.read')` 返回 `{path,segments,segMarks,segPicks,chars}`（WB:1006-1022）；activeKey 变化时 `readerRef.scrollTop=0` 回顶（WB:991-994）。
- 左列表 320px（WB:1186-1287）：章组头（checkbox 全选本章）＋行（checkbox=待删除、双击打开、已打开单击切换、👍/👎 计数 Chip）；底栏 全选全部/已勾选 N 篇/🗑删除。
- 右阅读器（WB:1289-1456）：tab 条（点切换、×关闭、.txt 后缀剥掉）；工具条（N 段/👍/👎 计数、☑全勾本篇、☐全不勾、清空、⤒⤓、📋复制、📂目录、📕合稿定稿 primary）；段行渲染（WB:1376-1455）：左侧自绘 checkbox（勾进合稿=蓝色✓，`rpc('draft.pick')` WB:1035）、段序号、正文 pre-wrap、右侧 👍/👎 按钮（`rpc('draft.mark')` WB:1069/1084）；good 绿底/bad 红底、左竖条 蓝=勾选 绿=good 红=bad。
- **核心心智：勾选＝进合稿；👍/👎 只影响偏好档案——两通道完全分离**（合稿 confirm 文案明示，WB:1096 附近；`rpc('draft.pickAll')` WB:1051、`rpc('draft.merge')` WB:1096，原稿自动备份）。
- 开新章向导（覆盖层不离开本页，WB:1458-1790）：4 步胶囊「这一章写什么/方向/写候选/完成」。step1 章号 input（换章号 `rpc('newchapter.status')` WB:843/874 读已有设定/候选数）＋本章设定 textarea＋「🔍 让模型去书里找」`rpc('newchapter.setupDraft')`（WB:892，从大纲/细纲/设定/人物卡/台账搬运拼设定）＋「清空」`rpc('setup.reset')`（WB:908）＋方向数 3-16 默认 8＋额外要求 textarea。step2 方向清单 `rpc('newchapter.directions')`（WB:919，checkbox 勾选、A-Z 字母 Chip、名字+说明），顶部 **📦写作包透明面板**（packInfo：大纲窗口/总结升级/上一章正文截取/人物卡读了几张，WB:1640-1670）。step3 进度循环 `rpc('newchapter.draft')`（WB:950）逐方向串行写、abortRef「停一下」可中断、写完即落盘。step4 完成页。
- 向导右侧 ChapterBrief 开章体检（WB:1899-2138）：四块=张力曲线/结构问题/下一章往哪写/这一章要注意；前三块纯本地统计 `rpc('newchapter.brief')`（WB:1912）不花钱、随章号自动重载；「下一章往哪写」`rpc('newchapter.nextMoves')`（WB:1933）花钱调模型，建议可一键填入额外要求。左右栏可拖分隔条调宽（briefWidth 320-900）＋可收起。
- 批量勾选 helpers（WB:1145-1180）：组全选/全部全选；`rpc('drafts.delete')`（WB:1130）confirm 按章列数、跨章全选提示。
- **亮点**：双通道（合稿 vs 偏好）心智清晰；向导「写作包透明面板」让用户看见模型拿了什么料；体检「免费本地统计自动载＋付费模型建议手动触发」成本分层；abort 可中断生成循环。
- **槽点**：①972 行单页最重，双栏＋tab 多开＋向导三层嵌套，认知负担大；②tab 多开状态（openTab 数组）复杂，P2 可考虑收敛；③段级自绘 checkbox/竖条全是内联 style 手搓，无组件抽象。

### 2.3 成品书库 → LearnLibrary（WB:2621-3447，藏在 ProfilePage 的 AnalysisModal 里）

**现状：四步流水线（上传→粗扫挑块→精读→汇总），入口埋得深。**

- 入口：ProfilePage 里「📊 作品分析」按钮开 AnalysisModal（WB:4141-4155，注释「原先整块书库铺在这里太密，收进一个按钮」）；AnalysisModal（WB:2455-2613）左 LearnLibrary 右「🧬 模型给出的风格」结论栏，可拖分隔条（startResize 340-800，WB:2465-2480），kind='cross' 时插 CrossApply（prefer/avoid/missing 采纳区）。
- 任务列表 `rpc('learn.list')`（WB:2744），新上传默认勾上＋`__touched__` 记忆用户手动取消（WB:2742-2759）；维度 DIM_LIST 5 维 style/speech/plot/tension/setting（WB:2639-2645）。
- 上传（WB:2766-2809）：≤1.5MB 单发 `rpc('learn.import',{name,data:base64})`（WB:2785）；>1.5MB 分片 `rpc('learn.uploadBegin')`→循环 `rpc('learn.uploadChunk')`（1.5MB/片，CH=0x8000 手写 base64，WB:2777）→`rpc('learn.uploadFinish')`（WB:2795）；进度文案「上传 i/N 片」。
- 粗扫 scanAll（WB:2887-2927）：`rpc('learn.scan',{taskId,from,batchSize:40})` 循环（WB:2910）；**断点续扫按「已判定最大序号+1」而非条数**（注释解释条数<块数会死循环）；guard=maxRounds 防模型不返回。
- 精读 digestAll（WB:2929-2955）：对 `keep===true&&digested!==true` 逐块 `rpc('learn.digest')`（WB:2944），先 confirm 报调用次数。
- 汇总 summarize（WB:2957-2970）：`rpc('learn.summarize')`（WB:2962）。
- 一键分析 startRunAll（WB:2660-2719）：`rpc('learn.runAll',{taskIds,mode,dims,cross:true})`（WB:2675）前端循环驱动（next==='book' 继续，guard 400），跑完抓每本 verdicts 展示「扫了哪些块、为什么挑中」（kept 前 12 条）；cross 结果推右栏。
- 横向对比 runCross（WB:2720-2740）：`rpc('learn.crossAnalyze',{taskIds,dims})`（WB:2728），toast 报「比了 N 本，喂进去 X 字」。
- 删任务 `rpc('learn.delete')`（WB:2815/2833，confirm 不可恢复）；清空全部循环删（WB:2825-2843）；`learn.setMeta`（WB:3229）；扫描判定/粗扫结果**默认收起**（showVerdicts/showScans，WB:2636-2638，注释「478 条铺在页面上太占地方」）。
- 分析结果落档案：`rpc('profile.append')` 写入「`<!-- 来源：成品小说分析 -->`」块（WB:4360-4372）。
- **亮点**：四步每步可停＋成本透明（confirm 报次数）；断点续扫的序号续传设计；verdicts「为什么挑中」可解释；默认收起降噪。
- **槽点**：①入口太深（藏在偏好档案→作品分析按钮后），P2 应升为独立视图；②827 行内联在 ProfilePage 区段，与档案页耦合；③分片上传手写 base64（CH=0x8000）是底层细节，P2 可换 FileReader+fetch 标准姿势。

### 2.4 插图链 → 角色立绘（在 FilesPage 内，WB:5085-5179 逻辑＋WB:5806-5914 UI）

**现状：嵌在设定页人物卡右侧的 244px 竖栏，「读、加、删」三动作完整。**

- 触发：`cardOpen`=选中 `人物/*.json` 卡时才出现（WB:5091-5092）；图存在卡片同目录的 `立绘/` 里，卡片的「立绘」字段由后端自动增删，前端只负责读、加、删（WB:5086-5087 注释）。
- 读：`picReload=rpc('portraits.list',{path})`（WB:5095-5107，`rpc('portraits.list')` WB:5102）。
- 加：addPics（WB:5114-5152）：FileReader 读 dataURL（≤12MB 超限提示压图）→`rpc('portraits.add',{path,name,data})`（WB:5135）→成功后 `rpc('file.read')` 重读卡片同步「立绘」字段（WB:5145）。
- 删：delPic（WB:5154-5167）：`rpc('portraits.remove')`（WB:5159）移到 `备份/立绘/`（confirm 明示「不是直接消失」）＋`rpc('file.read')` 同步（WB:5161）。
- UI（WB:5806-5914）：右侧 244px 竖栏（正文左、图片右），头部「🖼 立绘（N）」＋「＋ 图片」隐藏 input（accept png/jpeg/webp/gif/avif multiple）；图卡 img dataUrl 高 210 objectFit:cover 点击放大（picZoom lightbox）；✕ 删除；底栏显示目录＋「同目录还有 N 张没挂到这张卡」。
- **亮点**：删除即备份（移 `备份/立绘/`）；「同目录还有 N 张没挂到这张卡」提示防漏挂；卡片字段后端自动同步、前端零维护。
- **槽点**：①嵌在设定页右栏，与人物卡强绑定，不是独立「插图链」视图；②dataURL 内联进 DOM（高 210 缩略图），多图时内存压力；③与成品书库、候选稿完全无连线——P2 的「插图链」要补「书→章→插图」的链路。

---

## ③ API 调用清单（按调用点归类，供与 server 侧对账）

WB 全部走单一 RPC 端点 `rpc(action, payload)`（WB:188-213，POST `/novel-studio/api/`，body `{a:<action>,...payload}`）。按区段归类：

| 区段 | 路由（action） | 行号 |
|---|---|---|
| 外壳/全局 | `state`、`book.switch`、`path.reveal`、`config.save`×3 | WB:6580, 6615, 252, 6395/6462/6506 |
| 目录选择器 | `dir.list`、`dir.browse`、`work.init`、`work.create`、`dir.discover`、`dir.candidateOf` | WB:5991, 6040, 6062, 6079, 6094, 6142 |
| 章节页 | `chapter.get/save/delete`、`summary.get/save/generate` | WB:324/337/417, 354/365/378/401/785 |
| 候选稿页 | `newchapter.status/setupDraft/directions/draft/brief/nextMoves`、`setup.reset`、`drafts.list/read/delete`、`draft.pick/pickAll/mark/merge` | WB:843/874/892/919/950/1912/1933, 908, 964/1014/1130, 1035/1051/1069/1084/1096 |
| 回收站页 | `trash.list/read/restoreFile/restore/purgeFile/purge/purgeAll`、`file.read` | WB:2153/2175/2187/2201/2216/2217/2234, 2171 |
| 成品书库 | `learn.runAll/get/list/import/uploadBegin/uploadChunk/uploadFinish/delete/scan/digest/summarize/crossAnalyze/setMeta` | WB:2675/2684/2744/2785/2787/2792/2795/2815/2833/2910/2944/2962/2728/3229 |
| 指令页 | `rules.get/save/delete/restore/purge/purgeAll/reset` | WB:3462/3479/3501/3514/3529/3544/3559 |
| 偏好档案页 | `profile.get/save/clear/append`、`types.list/bind/create/saveAs/delete/trashList/trashRestore/trashPurge/trashPurgeAll`、`distill.pending/run/apply` | WB:3879/3897/3956/4372, 3879/3975/3991/4007/4025/4038-4087, 3816/3842/3863 |
| 情节体检页 | `plot.analysis`、`consistency.check`、`people.suggestAliases/setAliases/cardDraft/cardSave/fieldGuess`、`summary.headsMissing/fillHead` | WB:4409/4411, 4413/4430/4432/4458/4471/4486, 4507/4517 |
| 设定页 | `files.checklist/dirs/scan/bind/move`、`file.read/save/delete/create/classify/append`、`portraits.list/add/remove` | WB:5005/5019/5173/5185/5269, 5049/5062/5075/5214/5233/5252, 5102/5135/5159 |

> 对账提示：`learn.*` 14 个、`types.*` 9 个、`newchapter.*` 6 个是四簇内收的主战场；`trash.*`/`rules.*` 结构同构（list/read/restore/purge/purgeAll），P2 可抽一套通用回收站组件。

---

## ④ 样式与组件

- **CSS 组织：零样式表、全内联 style 对象。** WB 无 `<style>` 标签、无 `insertRule`、无 `cssText`（grep 实测 0 命中），但 `style: {` 内联对象出现 **648 次**。所有颜色/间距/字号走设计 token 对象 `C`（WB:122-134：bg/card/text/sub/border/accent `#0a84ff`/ok `#34c759`/warn `#ff9f0a`/danger `#ff3b30`/rail），颜色值优先读宿主 CSS 变量 `var(--dsh-alias-*, 兜底)`（WB:124-128）。
- **可复用组件模式（极少，全是 WB 内联小组件）**：
  - `btn(kind)`：5 档按钮工厂（primary/ghost/danger 等），返回 style 对象（WB:137-154）。
  - `Chip`：tone 色胶囊标签（WB:255-271）——状态列、计数、👍/👎 全用它。
  - `Empty`：空态占位（WB:273-275）。
  - `cardStyle/inputStyle/areaStyle`：卡片/输入框/文本域统一 style（WB:156-166）。
  - 格式化三件套 `fmtBytes/fmtChars(万/字)/fmtTime`（WB:168-185）。
- **没有的**：无表格组件（章节页 table 是裸 `<table>` 手搓，WB:596-719）；无弹层组件（每个查看层/确认层各自 fixed 手搓 zIndex 950/980）；无拖拽组件（分隔条用 startResize 鼠标事件手搓，WB:2465-2480）；无列表虚拟化。
- **对比 CC**：CC 走 `className=${NS}-*` token CSS（grep className 317 次命中），有独立样式区——**这是两文件最大的写法分歧**（详见 ⑤）。

---

## ⑤ 与 panel.js 契约的冲突面

CC 契约要点（CC:1-17 头注释、CC:8-9「单文件内联是交付契约硬约束，宿主 ModuleLoader require 只解析注册模块 id，相对路径动态装载从未成功过」）：
- 单文件、无构建、`require('react')`＋`h=React.createElement`（CC:24-25）；
- `DICT` 中英 i18n＋`lang.t` 闭包，未注册退回键名绝不白屏（CC:47/49）；
- `BUILD_TAG` 三处同步（CC:27/549/2081）；
- `report` 自诊断回传 `/diag`（CC:34-43）；
- 四条传输层：`call`（POST `/api/content-company/<op>` 双层信封 `{ok,value}`，CC:274-288）、`callGet`（GET 优先失败回退 POST，CC:291-314）、`callRoleflow`（CC:321-335）、`studioCall`（POST `/novel-studio/api/` `{a:action}` 直连工坊 bridge，503→studio-disabled、fetch 失败→studio-unreachable 错误码隔离，CC:342-365）；`probeStudio` 30s 缓存（CC:368-371）；
- `VIEW_COMPONENTS` 注册表 15 项＋`INLINE_VIEWS={M0:ShellView,...}`（CC:2068-2075），契约测试锚点 `window.__DSH_CC_VIEWS__`（CC:2078-2079）；NAV 15 项（CC:471-472）；
- 组件统一 props `{t, work, operator, refresh, tick, active, toast}`（CC:544），key=`${view}-${work}` 换作品强制重挂载（CC:544）；toast 走 noteListeners 发布订阅（CC:265-268）。

**冲突/差异逐条**：

| 维度 | WB 写法 | CC 契约 | 内收处理 |
|---|---|---|---|
| 样式 | 648 处内联 style 对象＋token `C` | `className` token CSS（317 处） | **全部重写成 CSS 类**，token `C` 映射到 CC 的样式变量 |
| i18n | 中文硬编码，无 i18n | DICT zh/en＋t() 闭包 | **所有 UI 文案进 DICT**，t() 取词 |
| 版本 | `VERSION_TEXT` 单点（WB:38） | `BUILD_TAG` 三处同步 | 统一并轨到 BUILD_TAG |
| 导航 | 8 页 PAGES 数组＋page state | NAV 15 项＋VIEW_COMPONENTS 注册表＋`__DSH_CC_VIEWS__` | 四簇各注册一个 view（如 `novel`/`drafts`/`library`/`art`），进注册表 |
| 状态 | 模块单例＋每页 useState＋state prop＋CustomEvent | ShellView props 下发＋key 重挂载 | leaveFlow/openStore 单例可保留（模块级），但刷新改走 CC 的 refresh/tick props，弃 `'novel-studio:refresh'` CustomEvent |
| 传输 | 单 `rpc()` POST | 四条传输层＋错误码隔离 | 复用 CC 的 `studioCall`（已直连工坊 bridge，CC:342-365），四簇 API 全走它 |
| 弹窗 | window.confirm/alert 原生对话框（WB:1096/5157 等）＋就地确认层混用 | 就地确认层（pageAsk 模式） | 原生 confirm 全部替换成 CC 就地确认层 |
| React | require('react')＋hooks | 同（CC:24-25） | **一致，可直接搬** |
| 单文件 | 6979 行 | 2219 行单文件契约 | 四簇拆成独立 view 函数，仍留同一文件（契约要求），但按区段注册 |

**可直接搬进 panel.js 视图注册制的 UI 模式**：
1. React＋hooks＋createElement 技术栈（两文件同源，零改造）。
2. `Chip`/`btn`/`Empty`/`cardStyle` 小组件——改写成 className 版即插即用。
3. everOpen 保状态机制（WB:6868-6968 ↔ CC:505-511 已有同款）。
4. 就地确认层 pageAsk（WB:6743-6813）——比 CC 现有 confirm 更完整，可反向补进 CC。
5. 拖分隔条 startResize（WB:2465-2480）——双栏视图（书库/插图链）直接复用。
6. 分片上传＋断点续扫逻辑（WB:2766-2927）——算法可原样搬，只换传输层。

**必须重写成 CC 口径的**：全部内联 style→className；全部中文文案→DICT；VERSION_TEXT→BUILD_TAG；CustomEvent 刷新→refresh/tick props；window.confirm→就地确认层；8 页 PAGES→VIEW_COMPONENTS 注册表。

---

## ⑥ UI 重设计素材

### 值得保留的交互（进设计稿）

1. **抽卡双通道心智**：勾选＝进合稿、👍/👎＝偏好档案，两通道彻底分离（WB:1035-1096）——这是候选稿簇最核心的产品心智，原样保留。
2. **写作包透明面板**：向导里展示「模型拿了什么料」（大纲窗口/总结升级/上一章截取/人物卡几张，WB:1640-1670）——建立信任，重设计必须保留并强化。
3. **成本分层体检**：免费本地统计自动载＋付费模型建议手动触发（ChapterBrief，WB:1899-2138）；批量操作「先报调用次数再执行」（fillAllSummaries WB:389-410、digestAll WB:2929-2955）。
4. **leaveFlow 统一离开守卫**（WB:61-120）＋就地确认层（WB:6743-6813）——CC 目前没有这么完整的守卫，建议反向引入。
5. **删除即备份**：立绘删移 `备份/立绘/`（WB:5154-5167）、章节删移回收站（WB:417）、合稿原稿自动备份（WB:1096）——「不是直接消失」的安全感贯穿全文件。
6. **断点续扫按序号续传**（WB:2887-2927 注释）＋verdicts「为什么挑中」可解释（kept 前 12 条）＋结果默认收起降噪（WB:2636-2638）。
7. **TensionChart SVG 折线**（最近 12 章、5 分制、4 分参考线，WB:1801-1890）——轻量可视化范本。
8. **「同目录还有 N 张没挂到这张卡」提示**（WB:5806-5914）——防漏挂的细腻交互。

### 应借重设计甩掉的包袱

1. **「章节看板」名不副实**：现状是表格（WB:596-719）无拖拽——P2 要新建真看板（分列/拖拽/泳道），表格可留作兜底视图。
2. **648 处内联 style**：全部重写为 token CSS（最大工程量）。
3. **中文硬编码无 i18n**：全量进 DICT。
4. **原生 window.confirm/alert**（WB:1096/5157 等）：替换为就地确认层。
5. **单文件 6979 行**：四簇拆独立 view 进注册表，降低单页认知负担。
6. **`'novel-studio:refresh'` 全局 CustomEvent**（WB:6706/978-984）：改 refresh/tick props。
7. **成品书库入口太深**（藏 ProfilePage→作品分析按钮后，WB:4141-4155 自认「太密」）：P2 升独立视图。
8. **插图链嵌设定页右栏**（WB:5806-5914）：P2 应成独立「插图链」视图，并补「书→章→插图」链路（现与书库/候选稿零连线）。
9. **候选稿页 972 行三层嵌套**（双栏＋tab 多开＋向导）：考虑收敛 tab 多开、简化嵌套。
10. **dataURL 内联进 DOM**（立绘高 210 缩略图，WB:5806-5914）：多图内存压力，改 objectURL/懒加载。

---

## 附：一句话现状（四簇）

- **章节看板**：表格＋编辑双形态（WB:279-816），无拖拽看板，总结查看层独立。
- **候选稿抽卡**：双栏＋四步向导，双通道心智完整，全文件最重（WB:821-1792）。
- **成品书库**：四步流水线（上传→粗扫→精读→汇总），入口埋太深（WB:2621-3447）。
- **插图链**：设定页人物卡右栏立绘「读加删」，无跨簇链路（WB:5085-5179/5806-5914）。