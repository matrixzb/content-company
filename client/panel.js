/**
 * content-company — 小说创作可视化工作台 client（r2 重写，TECHNICAL §3）。
 *
 * 形态：两段式 slot 挂载（sidebar.footer.action order10 + shell.overlay order26，
 * inject 参数与 register.name 逐字同名——AC-15 硬判据）；旧 sidebar.panellist/main
 * 挂载退役（DESIGN D6：focus/tree→并入 M2，gates→升级 M9，seats→升级 M7，costs 原样保留）。
 *
 * 单文件内联是交付契约硬约束：宿主 ModuleLoader 的 factory require 只解析注册过的
 * 模块 id，相对路径动态装载 views/*.js 在宿主从未成功过（旧 panel.js:236 注释实锤）。
 *
 * 结构：BUILD_TAG → window 守卫（AC-20：node 动态 import 不抛错）→ factory 内
 * DICT/call/callGet/studioCall/callRoleflow/report → M0–M11 组件 → INLINE_VIEWS
 * 注册表（window.__DSH_CC_VIEWS__，契约测试锚点）→ token CSS → apply。
 *
 * 写作力学（M10）直连 novel-workbench bridge RPC：POST /novel-studio/api/ body {a:<action>,…}；
 * 503→「工坊停用」、fetch 失败→「工坊不可用」，仅 M10 受影响（probe 缓存 30s）；
 * 写后读一律 force:true（服务端 30s 缓存）。
 */

if (typeof window !== 'undefined' && window.__ModuleLoader__) {
window.__ModuleLoader__.load({
  id: 'content-company',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'content-company';
    const BUILD_TAG = 'cc-workbench-20261220c-recruit-fix';
    // ctx.sessions（cordis 服务）在 apply 时捕获；null = 服务不可用，ChatView 降级。
    let SESSIONS = null;
    const API = new URL('api/content-company', document.baseURI).pathname;
    const STUDIO_API = new URL('novel-studio/api/', document.baseURI).pathname;
    const ROLEFLOW_API = new URL('api/roleflow', document.baseURI).pathname;

    // 自诊断：宿主里看不到 DevTools 时，把本模块的异常回传到 Host 落盘
    // （Host 侧写到包目录 client-diag.log）。诊断通道自身绝不抛。
    const report = (kind, detail) => {
      try {
        fetch(`${API}/diag`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind, detail: String(detail && detail.stack || detail || ''), build: BUILD_TAG }),
        }).catch(() => {});
      } catch { /* ignore */ }
    };
    report('boot', `factory evaluated ${BUILD_TAG}`);

    // apply 时注入 locale 绑定（Entry/Shell 由宿主经 h(Entry)/h(ShellView) 无 props 渲染，
    // 文案经模块级 lang.t 闭包取；未注册时退回键名，绝不白屏）。
    const lang = { t: (k) => k };

    const DICT = {
      zh: {
        title: '小说工作台', entryLabel: '小说工作台',
        loading: '读取中…', error: '读取失败', retry: '重试', reload: '刷新', close: '关闭',
        source: '数据源', needWork: '请先在顶栏选择作品',
        needOperator: '请先在顶栏填写署名（台账双键硬门：谁委托 + 哪个会话）',
        operator: '署名', operatorPh: '谁委托的（人名）',
        m1: '作品', m2: '流水线', m3: '题材', m4: '招募', m5: '流程', m6: '看板',
        m7: '岗位', m8: '创作讨论', m9: '拍板台', m10: '写作环', m11: '开关', costsTab: '花费',
        // 进度看板（A 版）
        progressTab: '进度', progressTitle: '进度看板（五区聚合 · 数据全部从落盘读取）',
        pZ1: '区1 · 总体进度', pZ2: '区2 · 三线流水线', pZ3: '区3 · 任务看板',
        pZ4: '区4 · 等待与阻塞', pZ5: '区5 · 活动流＋健康度',
        pFocus: '当前焦点', pGoals: '目标树', pRoadmapNote: '路线图骨架静态（计划本体），完成状态注出处；阶段↔需求归属手维护；树默认全展开，点行可折叠',
        pStuck: '席位卡点', pNoHandoff: '无进行中派单',
        pManga: '漫画线 · P1.5 已落盘（分支已建、漫画工作台已上线），待数据回流拍板',
        pTfBoard: 'teamflow 管线（只读——无 HTTP 写口，认领走 agent 工具；徽标附 dev/qa/验收分派 id）',
        pPending: '待拍板决策（批准/打回走 roleflow 身份闸，绝不代批）',
        pMore: '更多操作（再提交/关闭/收件箱）在 M9 拍板台。',
        pGates: '人工闸 · 前置对照', pGatesOk: '前置齐',
        pWaiting: '外部等待清单（手维，带出处）', pNoWaiting: '等待清单为空', pWaitingShort: '外部等待',
        // 闸门批准页（G0–G-list 人工闸；批准入审计台账、解开派单链）
        gatesTab: '闸门', gatesTitle: '人工闸批准',
        gatesPendingTitle: '待批闸（批准即入审计台账、解开对应派单）', gatesNoPending: '当前作品没有待批的人工闸',
        gatesApprove: '批准', gatesApproving: '批准中…', gatesReason: '批准/驳回理由（批准可选 · 驳回必填 · 入审计）',
        gatesReasonPh: '为什么批准这道闸（批准可不填，点上方短语快速填入）',
        gatesApproved: '已批准（入审计台账）', gatesApproveFail: '批准失败',
        gatesReject: '驳回', gatesRejecting: '驳回中…', gatesRejectRequired: '驳回必须填写理由',
        gatesRejected: '已驳回（入审计台账）', gatesRejectFail: '驳回失败',
        gatesPresets: '常用理由',
        gatesDefsTitle: '闸定义（12 道 · 全为人工闸）', gatesHistoryTitle: '审批历史（最近 20 条）',
        gatesNoHistory: '暂无审批记录', gatesStage: '阶段', gatesApprover: '审批人',
        gatesBatch: '可整批', gatesBlocks: '挡住',
        gatesPreconditions: '前置工作对照', gatesPreCurrent: '当前待批', gatesPrePending: '未完成',
        // M1.5 漫画工作台（C 线）
        comicTab: '漫画台', comicTitle: '漫画工作台（C 线 · 一页五区 · 数据从落盘读取）',
        cZ1: '区1 · 今日焦点', cZ2: '区2 · 任务拆解树（漫画十段）', cZ3: '区3 · 岗位席（13 席）',
        cZ4: '区4 · 拍板台', cZ5: '区5 · 沟通流',
        cNoComicWork: '没有 line=comic 的登记作品（开书的 line 参数在后端）——先显示静态十段序',
        cStageOrderNote: '阶段序以 LINE_STAGES.comic 为准（lib/tools.js）',
        cSeatMissing: '未落盘', cSeatNew: '新席',
        // M1 作品
        worksTitle: '作品列表', noWorks: '尚未登记作品（works 表为空）', newWork: '开新书',
        workName: '作品名', projectDir: '项目目录（缺省 worksRoot/<id>）', create: '创建', selectWork: '选为当前',
        lineLabel: '制作线', lineNovel: '网文线', lineVideo: '视频线', lineComic: '漫画线',
        artTab: '插图链', artTitle: '插图链 · 角色立绘', artCardPath: '角色卡路径（.json，作品目录内）', artCardPathPh: '人物/角色A.json', artLoad: '加载', artUpload: '上传立绘…', artUploadHint: '选图片文件 → 落进卡片「立绘」字段（png/jpg/webp/gif/avif，≤12MB）', artDelete: '删', artDeleteConfirm: '确定删这张？（删除即备份到 备份/立绘/，不是真删）', artEmpty: '还没有立绘：填卡片路径加载，或直接上传。', artNoWork: '先在工作台顶栏选一个作品。', artOthers: '目录里还有 {n} 张图没挂到这张卡。', artBusy: '处理中…', artBackedUp: '已备份到 {p}', artCard: '角色卡',
        // M2 流水线
        pipelineTitle: '流水线总览（题材→大纲→章节→修订→发布）', focusMissing: '缺失前置', pendingCount: '待拍板',
        stageLockedHint: '题材未确定，本段锁定——topics/confirm 是唯一解锁点',
        statusNotStarted: '未开始', statusActive: '进行中', statusWaiting: '待拍板', statusFinalized: '已定稿',
        sealFinalized: '已定稿', tasks: '任务', outputs: '产出', noOutputs: '没有产物', noTasks: '没有任务',
        topicConfirmed: '题材已确定', topicUnconfirmed: '题材未确定（后续四段锁定）',
        // M3 题材
        topicsTitle: '题材讨论与确定', topicTitle: '标题', topicIntro: '简介',
        topicSupports: '支撑（逗号分隔）', topicSource: '来源', addTopic: '添加候选',
        confirmTopic: '确定此题材', confirmAsk: '确定以此题材为准？此后大纲/章节/修订/发布解锁。',
        sealConfirmed: '已确定', confirmedOnly: '已确定',
        // M4 招募
        recruitTitle: '专家招募', libUnavailable: '专家库不可用', libMissingHint: '未找到专家库（roster.json）——库缺失是预期降级，不抛错',
        searchPh: '搜索姓名/头衔/岗位', occupation: '岗位', allOccupations: '全部岗位', recruit: '招募',
        seatIdPh: '绑定席位 slug（可选）', fillIdPh: '绑定 fill id（可选）', team: '团队名单',
        libTotal: '库内专家', libShown: '当前显示', libHintOcc: '选岗位或搜索看全量（一次最多列 200）',
        placementsTitle: '专家去向（跨项目）', noPlacements: '还没有招募记录',
        // M5 流程
        flowTitle: '流程设定（闸可配置，真实驱动派工）',
        flowHint: '取消勾选＝该阶段派工不再要求这道闸（覆盖表进 company_next/company_assign/guardDispatch）；缺省＝r1 默认闸表。',
        noGates: '本阶段无闸', saveFlow: '保存闸覆盖',
        // M6 看板
        boardTitle: '任务看板（tasks 表；台账统一走 stage_log）',
        colTodo: '待认', colClaimed: '在办', colDone: '已完工',
        claim: '认领', assign: '指派', done: '完工', seatPh: '席位', noTasks: '没有任务卡', unit: '单元',
        // P2 章节看板（board.js 内联，zh 与 BOARD_LABELS 同值）
        chapterBoardTitle: '章节看板',
        boardNoWork: '先在工作台顶栏选一个作品。',
        boardBusy: '处理中…',
        boardChipTotal: '{n} 章',
        boardChipWritten: '已写 {n}',
        boardChipChars: '{n} 字',
        boardChipSumMissing: '缺总结 {n}',
        boardFilterAll: '全部',
        boardFilterMissingText: '缺正文',
        boardFilterMissingSum: '缺总结',
        boardColChapter: '章',
        boardColTitle: '标题',
        boardColChars: '字数',
        boardColStatus: '状态',
        boardColOps: '操作',
        boardHasText: '有正文',
        boardNoText: '缺正文',
        boardHasSum: '有总结',
        boardNoSum: '缺总结',
        boardEdit: '编辑',
        boardShowSum: '看总结',
        boardHideSum: '收起总结',
        boardEmpty: '还没有章节。',
        boardEditTitle: '第{n}章 · {title}',
        boardSegs: '{n} 段',
        boardDirty: '● 未保存',
        boardClean: '已保存',
        boardBack: '返回',
        boardSave: '保存',
        boardSaved: '已保存',
        boardBackedUp: '已备份到 {p}',
        boardDirtyConfirm: '有未保存的改动，确定不保存就离开？',
        boardOverwriteConfirm: '将覆盖已有正文（服务端会先备份原稿），确定继续？',
        boardSumTitle: '第{n}章 剧情总结',
        boardSumMissing: '这章还没有总结。',
        boardSumSave: '存总结',
        boardSumClose: '收起',
        boardSumOverwriteConfirm: '将覆盖已有总结（旧稿会先备份），确定继续？',
        boardSumSaved: '总结已存',
        // M7 岗位
        seatsTitle: '岗位工作台', noSeats: '没有席位', problems: '校验问题', queue: '队列',
        handoffs: '派工', writeAuthority: '写权', onDemand: '按需岗',
        // M8 讨论
        discussTitle: '创作团队内部讨论', newDiscussion: '发起讨论', discTopic: '议题',
        discSeats: '席位（逗号分隔）', createDisc: '创建', reply: '续聊', replyPh: '发言内容',
        conclude: '结论', concludeTo: '结论去向', toDecision: '转决策（落 stage_log 台账）', toTask: '转任务',
        msgCount: '发言', noDiscussions: '还没有讨论', concluded: '已结论', conclusionPh: '结论内容',
        timelineTitle: '创作时间线（决策 · 派单 · 闸口，stage_log 台账）', noTimeline: '暂无台账记录',
        // M9 拍板台
        decisionTitle: '拍板台（roleflow 决策队列；M4 身份闸绝不代批）', pendingQueue: '待拍板',
        noPending: '没有待拍板决策', approve: '批准', reject: '打回', rejectFeedback: '打回理由（必填）',
        revise: '再提交', reviseTo: '目标状态（可留空）', reviseReason: '再提交理由（可留空）',
        closeD: '关闭', closeReason: '关闭理由（可留空）', inbox: '收件箱', noInbox: '收件箱为空',
        identityHint: '拍板须被问人本人身份：浏览器身份未绑定到 roleflow Person 时报 identity_unavailable / not_bound——请先在身份面板绑定（type=web）。',
        degraded: '续问已降级收件箱', ruleNotAsked: '您不是本决策的被问人',
        ruleIdentity: '身份未解析或未绑定——绝不代批',
        askedBy: '被问人', status: '状态', round: '轮次', to: '目标',
        // M10 写作环
        studioTitle: '章节写作环（直连 novel-workbench bridge RPC）',
        studioDisabled: '工坊停用（503）', studioUnavailable: '工坊不可用（未安装或不可达）',
        tabPack: '写作包', tabBoard: '章节看板', tabDraft: '抽卡合稿', tabLibrary: '成品书库', tabHealth: '情节体检', tabChat: '聊天', chatNew: '新建会话', chatSend: '发送', chatPh: '输入消息，回车发送（Shift+回车换行）', chatConnecting: '连接中…', chatEmpty: '暂无会话', chatEmptyConv: '会话还没有消息', chatNoSvc: '会话服务不可用（sessions 未注入）', chatLoadOlder: '加载更早',
        // 群聊＋专家讨论（工作台 IA）
        grpCreate: '创作', grpAssets: '作品与资产', grpGov: '流水线与治理', settingsBtn: '设置',
        expertStripLabel: '群聊成员（点选进入，多选＝群聊）：',
        chatSolo: '正在与{name}单独对话', chatGroupTpl: '群聊（{n}人）：{names}', chatPickExpert: '请在顶栏点选专家后开始对话',
        startDiscussion: '▶ 发起专家讨论（互相对话）', discussionTitle: '专家讨论', thinking: '思考中…',
        discRoundTimeout: '本轮等待超时（120 秒）', discNoWork: '未选择作品，讨论不落库', discPrompt: '输入议题并发送（或点上方按钮），所选专家将互相对话。',
        expGrpNovel: '小说专家', expGrpComic: '漫画专家', expGrpVideo: '动漫、视频专家', expGrpShared: '共用专家',
        allLines: '全部分类', lineNovel: '小说类', lineFilm: '影视类', lineComic: '漫画类', lineShared: '共用类',
        introBtn: '介绍', introHide: '收起', introLoading: '读取中…',
        expWriter: '编剧', expDirector: '导演', expProducer: '监制', expSentinel: '热点哨兵', expMarket: '市场调研员', expLibrarian: '资料研究员', expAnalyst: '对标分析师', expArtist: '美术指导',
        expPanelArtist: '漫画主笔', expIllustrator: '插画师', expLetterer: '字体师', expCoverDesigner: '封面设计师', expStoryboard: '分镜师', expPostEditor: '剪辑', expSoundDesigner: '音效师', expGenOp: '生成操作员',
        runAction: '执行', paramsPh: 'JSON 参数（可 {}）', writeForceHint: '写操作后自动带 force:true 重读 state（破 30s 缓存）',
        probe: '探测工坊', bookSwitchWarn: 'book.switch 返回的 projectDir 不是项目目录（缺 正文/ 或 剧情/ 或 大纲.md）——请改用 work.init',
        // M11 开关
        switchTitle: '全局开关（意图声明 + 落盘证据，反死开关）',
        switchFade: '长篇记忆（novel-fade）', switchConductor: '故事总控（conductor）',
        on: '开', off: '关', evidenceFade: '最近事件卡', evidenceConductor: '落盘运行',
        notTriggered: '尚未触发',
        switchHint: '开关只声明意图：novel-fade/conductor 无 HTTP 入口、按会话生效，GUI 不能远程开启。生效路径＝开关 on → 派工 brief 注入「/memo on」要求 → 写作会话生效 → 落盘 → 证据更新。',
        // 保留：costs 视图（原样保留，入口移入浮层导航）
        costsTitle: '花费', costsUnavailable: '暂无花费流水',
        costsUnavailableDetail: '花费流水未实现（costs 路由返回 available:false）',
        costsTokens: 'tokens', costsUsd: 'USD', costsAt: '时间', costsScope: '范围',
        costsUnavailableNote: '说明', noCosts: '暂无流水',
        pendingRoute: '路由未上线', missingRouteLabel: '缺失路由', viewUnavailable: '该视图不可用',
        gateRefused: '闸未过，操作被拒',
        // P2 成品书库（LibraryView 内联：入库 + 写作指令 + 设定文件）
        libTitle: '成品书库', libNoWork: '先在工作台顶栏选一个作品。',
        libTabLearn: '书库入库', libTabRules: '写作指令', libTabFiles: '设定文件',
        libConfirmOk: '确定', libConfirmCancel: '取消', libBusy: '处理中…',
        libUpload: '上传入库…',
        libUploadHint: '选 .txt 成品小说（≤40MB）：≤2MB 直接入库，更大自动分片上传。',
        libTxtOnly: '暂只支持 .txt（docx/epub 解析未内收）。',
        libUploading: '上传 {i}/{n} 片…',
        libImported: '已入库：{name}（{n} 块）',
        libTasksEmpty: '书库还是空的：上传一部 .txt 试试。',
        libColName: '书名', libColAuthor: '作者', libColType: '类型', libColChunks: '块', libColChars: '字数', libColAt: '入库时间', libColOps: '操作',
        libDetail: '详情', libDetailClose: '收起详情',
        libChunksTitle: '块清单（{n}）',
        libChunkItem: '块{i} · {title}（{chars} 字）',
        libMetaTitle: '元信息', libMetaType: '类型', libMetaAuthor: '作者', libMetaTags: '标签（逗号分隔）',
        libMetaSave: '存元信息', libMetaSaved: '元信息已存',
        libDelete: '删', libDeleteConfirm: '确定删掉《{name}》？任务目录真删，不可恢复。', libDeleted: '已删：{name}',
        libHasScan: '有扫描', libNoScan: '未扫描', libHasDigest: '有精读', libNoDigest: '未精读', libHasReport: '有汇总', libNoReport: '未汇总',
        libPipelineNote: '粗扫/精读/汇总（scan/digest/summarize）与跨书分析未内收——本期只收存储层。',
        libRulesActive: '{n} 条生效', libRulesFromDefaults: '缺省模板', libRulesCustom: '已自定义',
        libRuleDo: '必须', libRuleDont: '禁止', libRuleOn: '启用',
        libRuleTextPh: '规则内容…', libRuleAdd: '加一条',
        libRulesSave: '保存指令', libRulesSaved: '指令已保存',
        libRulesReset: '恢复缺省', libRulesResetConfirm: '确定丢弃当前指令、恢复缺省模板？',
        libRulesBlock: '注入的指令块', libRulesBlockHide: '收起指令块',
        libRulesTrash: '回收站', libRulesTrashEmpty: '回收站为空',
        libRuleRestore: '还原', libRuleDeleteConfirm: '确定移除这条指令？（进回收站，可还原）', libRulePurge: '彻底删', libRulePurgeConfirm: '确定彻底删除这条？不可恢复。',
        libRulesPurgeAll: '清空回收站', libRulesPurgeAllConfirm: '确定清空回收站？不可恢复。',
        libCheckTitle: '开工前清单',
        libCheckExists: '已定稿', libCheckMissing: '缺', libCheckCount: '{n} 份',
        libCreateHint: '按建议位置新建',
        libFileOpen: '读/改', libFileDelete: '删', libFileDeleteConfirm: '确定把 {p} 移入回收站？（回收站/设定文件/，可找回）', libFileDeleted: '已移入回收站：{p}',
        libEditorSave: '保存', libEditorSaved: '已存（旧稿先备份）', libEditorAppendPh: '要追加的内容…', libEditorAppend: '追加', libEditorAppended: '已追加（旧稿先备份）', libEditorClose: '关闭', libEditorDirty: '● 未保存', libEditorClean: '已保存',
        libCreateTitle: '新建文件', libCreatePathPh: '路径（如 设定/世界观.md）', libCreateContentPh: '内容（可空）', libCreate: '新建', libCreated: '已新建：{p}',
        libOthers: '未归类文件', libOthersEmpty: '没有未归类文件',
        libBindTo: '归到', libBind: '归类', libBound: '已归类',
        libMoveTo: '移到', libMove: '移动', libMoved: '已移动',
        libReload: '重读',
        draftTitle: '抽卡合稿', draftNoWork: '先在工作台顶栏选一个作品。', draftBusy: '处理中…',
        draftEmpty: '还没有候选稿。候选稿由章节写作产生——先去写一章，或检查作品目录。',
        draftChapter: '第{n}章', draftCharsUnit: '字', draftPicked: '勾 {n} 段',
        draftPickCandidate: '点左边的候选稿，读取段落。',
        draftPickAll: '全勾', draftPickNone: '全不勾', draftMerge: '合稿到正文',
        draftMergeConfirm: '把本章勾选的段合并写入正文（已有正文会先备份），确定？',
        draftMerged: '已合稿到正文：{path}（{picked} 段 / {chars} 字）',
        draftMergedNew: '（新建章）', draftBackup: '，旧稿已备份 {backup}',
        draftDeleteSel: '删勾选的候选稿', draftDeleteConfirm: '把勾选的候选稿移入回收站？（可找回）',
        draftDeleted: '已删 {moved} 篇（失败 {failed}）',
      },
      en: {
        title: 'Novel Workbench', entryLabel: 'Novel Workbench',
        loading: 'Loading…', error: 'Load failed', retry: 'Retry', reload: 'Reload', close: 'Close',
        source: 'Source', needWork: 'Pick a work in the top bar first',
        needOperator: 'Fill in the operator name in the top bar first (attribution double-key gate)',
        operator: 'Operator', operatorPh: 'who commissioned (a person name)',
        m1: 'Works', m2: 'Pipeline', m3: 'Topics', m4: 'Recruit', m5: 'Flow', m6: 'Board',
        m7: 'Seats', m8: 'Discussions', m9: 'Decisions', m10: 'Studio', m11: 'Switches', costsTab: 'Costs',
        // Progress board (A)
        progressTab: 'Progress', progressTitle: 'Progress board (five zones; all data read from disk)',
        pZ1: 'Zone 1 · Overall', pZ2: 'Zone 2 · Pipelines', pZ3: 'Zone 3 · Task board',
        pZ4: 'Zone 4 · Waiting & blockers', pZ5: 'Zone 5 · Activity & health',
        pFocus: 'Focus', pGoals: 'Goal tree', pRoadmapNote: 'Roadmap skeleton static; phase↔requirement mapping hand-kept; click phases/items to expand',
        pStuck: 'Stuck seats', pNoHandoff: 'No open dispatches',
        pManga: 'Comic line · P1.5 landed (branch created, workbench live), awaiting data-backflow decision',
        pTfBoard: 'teamflow pipeline (read-only — no HTTP write API; claiming via agent tools; badges show dev/qa/accept assignee ids)',
        pPending: 'Pending decisions (approve/reject via roleflow identity gate; never proxy-approve)',
        pMore: 'More actions (revise/close/inbox) live in the M9 decision board.',
        pGates: 'Human gates · input check', pGatesOk: 'inputs complete',
        pWaiting: 'External waiting list (manual, sourced)', pNoWaiting: 'Waiting list empty', pWaitingShort: 'External waiting',
        // Gate approval page (G0–G-list human gates; approval is audited and unblocks dispatch)
        gatesTab: 'Gates', gatesTitle: 'Human Gate Approval',
        gatesPendingTitle: 'Pending gates (approval is audited and unblocks dispatch)', gatesNoPending: 'No pending human gates for this work',
        gatesApprove: 'Approve', gatesApproving: 'Approving…', gatesReason: 'Approve/reject reason (optional to approve · required to reject · audited)',
        gatesReasonPh: 'Why approve this gate (optional — click a preset above to fill)',
        gatesApproved: 'Approved (logged to audit)', gatesApproveFail: 'Approval failed',
        gatesReject: 'Reject', gatesRejecting: 'Rejecting…', gatesRejectRequired: 'A reason is required to reject',
        gatesRejected: 'Rejected (logged to audit)', gatesRejectFail: 'Rejection failed',
        gatesPresets: 'Common reasons',
        gatesDefsTitle: 'Gate definitions (12 · all human gates)', gatesHistoryTitle: 'Approval history (last 20)',
        gatesNoHistory: 'No approval records yet', gatesStage: 'Stage', gatesApprover: 'Approver',
        gatesBatch: 'Batchable', gatesBlocks: 'Blocks',
        gatesPreconditions: 'Preconditions', gatesPreCurrent: 'pending now', gatesPrePending: 'not done',
        comicTab: 'Comic', comicTitle: 'Comic workbench (line C · five zones · all data read from disk)',
        cZ1: 'Zone 1 · Today', cZ2: 'Zone 2 · Breakdown (comic 10 stages)', cZ3: 'Zone 3 · Seats (13)',
        cZ4: 'Zone 4 · Decisions', cZ5: 'Zone 5 · Activity',
        cNoComicWork: 'No work with line=comic registered (the line param lives on the backend) — showing the static stage order',
        cStageOrderNote: 'Stage order follows LINE_STAGES.comic (lib/tools.js)',
        cSeatMissing: 'not registered yet', cSeatNew: 'new seat',
        worksTitle: 'Works', noWorks: 'No works registered', newWork: 'New work',
        workName: 'Work name', projectDir: 'Project dir (default worksRoot/<id>)', create: 'Create', selectWork: 'Select',
        lineLabel: 'Line', lineNovel: 'Novel', lineVideo: 'Video', lineComic: 'Comic',
        artTab: 'Art', artTitle: 'Illustration chain · portraits', artCardPath: 'Character card path (.json, in work dir)', artCardPathPh: 'characters/A.json', artLoad: 'Load', artUpload: 'Upload portrait…', artUploadHint: 'Pick an image → lands in the card portrait field (png/jpg/webp/gif/avif, ≤12MB)', artDelete: 'Delete', artDeleteConfirm: 'Delete this? (moves to backup/portraits/, not a true delete)', artEmpty: 'No portraits yet: enter a card path or upload.', artNoWork: 'Select a work in the top bar first.', artOthers: '{n} more image(s) in dir not attached to this card.', artBusy: 'Working…', artBackedUp: 'Backed up to {p}', artCard: 'Card',
        pipelineTitle: 'Pipeline (topic → outline → chapters → revision → publish)', focusMissing: 'Missing inputs', pendingCount: 'Pending',
        stageLockedHint: 'Topic not confirmed — this stage is locked; topics/confirm is the only unlock point',
        statusNotStarted: 'not started', statusActive: 'active', statusWaiting: 'waiting decision', statusFinalized: 'finalized',
        sealFinalized: 'FINALIZED', tasks: 'tasks', outputs: 'outputs', noOutputs: 'No outputs', noTasks: 'No tasks',
        topicConfirmed: 'Topic confirmed', topicUnconfirmed: 'Topic unconfirmed (next four stages locked)',
        topicsTitle: 'Topics & confirmation', topicTitle: 'Title', topicIntro: 'Intro',
        topicSupports: 'Supports (comma separated)', topicSource: 'Source', addTopic: 'Add candidate',
        confirmTopic: 'Confirm topic', confirmAsk: 'Confirm this topic? Outline/chapters/revision/publish unlock.',
        sealConfirmed: 'CONFIRMED', confirmedOnly: 'confirmed',
        recruitTitle: 'Expert recruiting', libUnavailable: 'Expert library unavailable', libMissingHint: 'No roster.json found — graceful degradation, no throw',
        searchPh: 'Search name/title/occupation', occupation: 'Occupation', allOccupations: 'All occupations', recruit: 'Recruit',
        seatIdPh: 'Seat slug (optional)', fillIdPh: 'Fill id (optional)', team: 'Team',
        libTotal: 'experts in library', libShown: 'showing', libHintOcc: 'pick an occupation or search for the full list (max 200 shown)',
        placementsTitle: 'Expert placements (cross-project)', noPlacements: 'No recruitments yet',
        flowTitle: 'Flow settings (configurable gates actually drive dispatch)',
        flowHint: 'Unchecking = dispatch of this stage no longer requires that gate (overrides feed company_next/company_assign/guardDispatch); absent = r1 default gates.',
        noGates: 'No gates for this stage', saveFlow: 'Save gate overrides',
        boardTitle: 'Task board (tasks table; ledger all goes to stage_log)',
        colTodo: 'To claim', colClaimed: 'Claimed', colDone: 'Done',
        claim: 'Claim', assign: 'Assign', done: 'Done', seatPh: 'Seat', noTasks: 'No task cards', unit: 'unit',
        // P2 chapter board (inlined from board.js)
        chapterBoardTitle: 'Chapter board',
        boardNoWork: 'Pick a work in the top bar first.',
        boardBusy: 'Working…',
        boardChipTotal: '{n} chapters',
        boardChipWritten: '{n} written',
        boardChipChars: '{n} chars',
        boardChipSumMissing: '{n} missing summaries',
        boardFilterAll: 'All',
        boardFilterMissingText: 'Missing text',
        boardFilterMissingSum: 'Missing summary',
        boardColChapter: 'Ch',
        boardColTitle: 'Title',
        boardColChars: 'Chars',
        boardColStatus: 'Status',
        boardColOps: 'Actions',
        boardHasText: 'Has text',
        boardNoText: 'No text',
        boardHasSum: 'Has summary',
        boardNoSum: 'No summary',
        boardEdit: 'Edit',
        boardShowSum: 'View summary',
        boardHideSum: 'Hide summary',
        boardEmpty: 'No chapters yet.',
        boardEditTitle: 'Ch.{n} · {title}',
        boardSegs: '{n} paragraphs',
        boardDirty: '● Unsaved',
        boardClean: 'Saved',
        boardBack: 'Back',
        boardSave: 'Save',
        boardSaved: 'Saved',
        boardBackedUp: 'Backed up to {p}',
        boardDirtyConfirm: 'You have unsaved changes. Leave without saving?',
        boardOverwriteConfirm: 'This will overwrite the existing text (the server backs up the original first). Continue?',
        boardSumTitle: 'Ch.{n} plot summary',
        boardSumMissing: 'No summary for this chapter yet.',
        boardSumSave: 'Save summary',
        boardSumClose: 'Close',
        boardSumOverwriteConfirm: 'This will overwrite the existing summary (the old one is backed up first). Continue?',
        boardSumSaved: 'Summary saved',
        seatsTitle: 'Seat workbench', noSeats: 'No seats', problems: 'Problems', queue: 'Queue',
        handoffs: 'Dispatches', writeAuthority: 'Write scope', onDemand: 'On-demand',
        discussTitle: 'Internal discussions', newDiscussion: 'New discussion', discTopic: 'Topic',
        discSeats: 'Seats (comma separated)', createDisc: 'Create', reply: 'Reply', replyPh: 'Message',
        conclude: 'Conclusion', concludeTo: 'Conclusion goes to', toDecision: 'To decision (stage_log ledger)', toTask: 'To task',
        msgCount: 'messages', noDiscussions: 'No discussions yet', concluded: 'Concluded', conclusionPh: 'Conclusion text',
        timelineTitle: 'Creative timeline (decisions · dispatches · gates, from stage_log)', noTimeline: 'No ledger records yet',
        decisionTitle: 'Decision board (roleflow queue; M4 identity gate, never proxy-approve)', pendingQueue: 'Pending',
        noPending: 'No pending decisions', approve: 'Approve', reject: 'Reject', rejectFeedback: 'Reject feedback (required)',
        revise: 'Revise', reviseTo: 'Target state (optional)', reviseReason: 'Revise reason (optional)',
        closeD: 'Close', closeReason: 'Close reason (optional)', inbox: 'Inbox', noInbox: 'Inbox empty',
        identityHint: 'Approval requires the asked person\'s own identity: unbound web identity reports identity_unavailable / not_bound — bind it in the identity panel first (type=web).',
        degraded: 'Follow-up degraded to inbox', ruleNotAsked: 'You are not the asked person of this decision',
        ruleIdentity: 'Identity unresolved or unbound — never proxy-approve',
        askedBy: 'Asked', status: 'Status', round: 'Round', to: 'To',
        studioTitle: 'Chapter studio (direct novel-workbench bridge RPC)',
        studioDisabled: 'Studio disabled (503)', studioUnavailable: 'Studio unavailable (not installed / unreachable)',
        tabPack: 'Writing pack', tabBoard: 'Chapter board', tabDraft: 'Draft cards', tabLibrary: 'Library', tabHealth: 'Health check', tabChat: 'Chat', chatNew: 'New session', chatSend: 'Send', chatPh: 'Type a message, Enter to send (Shift+Enter for a newline)', chatConnecting: 'Connecting…', chatEmpty: 'No sessions', chatEmptyConv: 'No messages yet', chatNoSvc: 'Sessions service unavailable (sessions not injected)', chatLoadOlder: 'Load earlier',
        // Group chat + expert discussion (workbench IA)
        grpCreate: 'Create', grpAssets: 'Works & assets', grpGov: 'Pipeline & governance', settingsBtn: 'Settings',
        expertStripLabel: 'Group members (click to join · multi-select = group chat):',
        chatSolo: 'Now chatting with {name} alone', chatGroupTpl: 'Group chat ({n} people): {names}', chatPickExpert: 'Pick experts in the top strip to start',
        startDiscussion: '▶ Start expert discussion (they talk to each other)', discussionTitle: 'Expert discussion', thinking: 'Thinking…',
        discRoundTimeout: 'This round timed out (120s)', discNoWork: 'No work selected — discussion not persisted', discPrompt: 'Type a topic and send (or click the button above); the selected experts will discuss with each other.',
        expGrpNovel: 'Novel', expGrpComic: 'Comic', expGrpVideo: 'Anime & Video', expGrpShared: 'Shared',
        allLines: 'All lines', lineNovel: 'Novel', lineFilm: 'Film & TV', lineComic: 'Comic', lineShared: 'Shared',
        introBtn: 'Intro', introHide: 'Hide', introLoading: 'Reading…',
        expWriter: 'Screenwriter', expDirector: 'Director', expProducer: 'Producer', expSentinel: 'Trend scout', expMarket: 'Market researcher', expLibrarian: 'Research librarian', expAnalyst: 'Benchmark analyst', expArtist: 'Art director',
        expPanelArtist: 'Panel artist', expIllustrator: 'Illustrator', expLetterer: 'Letterer', expCoverDesigner: 'Cover designer', expStoryboard: 'Storyboard artist', expPostEditor: 'Editor', expSoundDesigner: 'Sound designer', expGenOp: 'Generation operator',
        runAction: 'Run', paramsPh: 'JSON params ({} ok)', writeForceHint: 'After a write action, state is re-read with force:true (30s cache broken)',
        probe: 'Probe studio', bookSwitchWarn: 'book.switch projectDir is not a project dir (missing 正文/ or 剧情/ or 大纲.md) — use work.init instead',
        switchTitle: 'Global switches (intent declaration + on-disk evidence)',
        switchFade: 'Long memory (novel-fade)', switchConductor: 'Story conductor',
        on: 'on', off: 'off', evidenceFade: 'Last event card', evidenceConductor: 'Runs on disk',
        notTriggered: 'not triggered yet',
        switchHint: 'Switches only declare intent: novel-fade/conductor have no HTTP entry and take effect per session — the GUI cannot enable them remotely. Path = switch on → dispatch brief injects "/memo on" → writing session → on-disk → evidence updates.',
        costsTitle: 'Costs', costsUnavailable: 'No cost records yet',
        costsUnavailableDetail: 'Cost ledger not implemented (costs route returns available:false)',
        costsTokens: 'tokens', costsUsd: 'USD', costsAt: 'Time', costsScope: 'Scope',
        costsUnavailableNote: 'Note', noCosts: 'No ledger yet',
        pendingRoute: 'Route not live', missingRouteLabel: 'Missing route', viewUnavailable: 'This view is unavailable',
        gateRefused: 'Gate not passed — action refused',
        // P2 library (LibraryView inlined: intake + writing rules + setting files)
        libTitle: 'Finished library', libNoWork: 'Pick a work in the top bar first.',
        libTabLearn: 'Intake', libTabRules: 'Writing rules', libTabFiles: 'Setting files',
        libConfirmOk: 'Confirm', libConfirmCancel: 'Cancel', libBusy: 'Working…',
        libUpload: 'Upload…',
        libUploadHint: 'Pick a .txt novel (≤40MB): ≤2MB imports directly, larger uploads in parts.',
        libTxtOnly: '.txt only for now (docx/epub parsers not inlined).',
        libUploading: 'Uploading {i}/{n}…',
        libImported: 'Imported: {name} ({n} chunks)',
        libTasksEmpty: 'Library is empty: upload a .txt to try it.',
        libColName: 'Title', libColAuthor: 'Author', libColType: 'Type', libColChunks: 'Chunks', libColChars: 'Chars', libColAt: 'Imported', libColOps: 'Ops',
        libDetail: 'Details', libDetailClose: 'Close details',
        libChunksTitle: 'Chunks ({n})',
        libChunkItem: 'Chunk {i} · {title} ({chars} chars)',
        libMetaTitle: 'Meta', libMetaType: 'Type', libMetaAuthor: 'Author', libMetaTags: 'Tags (comma separated)',
        libMetaSave: 'Save meta', libMetaSaved: 'Meta saved',
        libDelete: 'Delete', libDeleteConfirm: 'Delete "{name}"? The task dir is really removed, not recoverable.',
        libDeleted: 'Deleted: {name}',
        libHasScan: 'scanned', libNoScan: 'not scanned', libHasDigest: 'digested', libNoDigest: 'not digested', libHasReport: 'summarized', libNoReport: 'not summarized',
        libPipelineNote: 'Scan/digest/summarize and cross-book analysis are not inlined — this pass covers the storage layer only.',
        libRulesActive: '{n} active', libRulesFromDefaults: 'defaults', libRulesCustom: 'customized',
        libRuleDo: 'Must', libRuleDont: 'Never', libRuleOn: 'on',
        libRuleTextPh: 'Rule text…', libRuleAdd: 'Add one',
        libRulesSave: 'Save rules', libRulesSaved: 'Rules saved',
        libRulesReset: 'Reset to defaults', libRulesResetConfirm: 'Discard current rules and restore defaults?',
        libRulesBlock: 'Injected rules block', libRulesBlockHide: 'Hide rules block',
        libRulesTrash: 'Trash', libRulesTrashEmpty: 'Trash is empty',
        libRuleRestore: 'Restore', libRuleDeleteConfirm: 'Remove this rule? (goes to trash, recoverable)', libRulePurge: 'Delete forever', libRulePurgeConfirm: 'Delete this forever? Not recoverable.',
        libRulesPurgeAll: 'Empty trash', libRulesPurgeAllConfirm: 'Empty the trash? Not recoverable.',
        libCheckTitle: 'Pre-writing checklist',
        libCheckExists: 'finalized', libCheckMissing: 'missing', libCheckCount: '{n} files',
        libCreateHint: 'Create at suggested location',
        libFileOpen: 'Read/edit', libFileDelete: 'Delete', libFileDeleteConfirm: 'Move {p} to trash? (回收站/设定文件/, recoverable)', libFileDeleted: 'Moved to trash: {p}',
        libEditorSave: 'Save', libEditorSaved: 'Saved (old copy backed up)', libEditorAppendPh: 'Text to append…', libEditorAppend: 'Append', libEditorAppended: 'Appended (old copy backed up)', libEditorClose: 'Close', libEditorDirty: '● unsaved', libEditorClean: 'saved',
        libCreateTitle: 'New file', libCreatePathPh: 'Path (e.g. 设定/世界观.md)', libCreateContentPh: 'Content (optional)', libCreate: 'Create', libCreated: 'Created: {p}',
        libOthers: 'Uncategorized files', libOthersEmpty: 'No uncategorized files',
        libBindTo: 'Bind to', libBind: 'Bind', libBound: 'Bound',
        libMoveTo: 'Move to', libMove: 'Move', libMoved: 'Moved',
        libReload: 'Reload',
        draftTitle: 'Draft cards', draftNoWork: 'Pick a work in the top bar first.', draftBusy: 'Working…',
        draftEmpty: 'No candidate drafts yet. Drafts come from chapter writing — write a chapter first, or check the work dir.',
        draftChapter: 'Chapter {n}', draftCharsUnit: ' chars', draftPicked: '{n} picked',
        draftPickCandidate: 'Pick a candidate draft on the left to read its segments.',
        draftPickAll: 'Pick all', draftPickNone: 'Clear picks', draftMerge: 'Merge to text',
        draftMergeConfirm: "Merge this chapter's picked segments into the text (existing text is backed up first). Continue?",
        draftMerged: 'Merged to text: {path} ({picked} segments / {chars} chars)',
        draftMergedNew: ' (new chapter)', draftBackup: ', old copy backed up {backup}',
        draftDeleteSel: 'Delete selected drafts', draftDeleteConfirm: 'Move selected drafts to trash? (recoverable)',
        draftDeleted: 'Deleted {moved} (failed {failed})',
      },
    };

    // ── 基础设施（沿用 r1：call/callGet/report/toast/dash/age/chip/SeatIcon/GATE_LABELS）──

    const DASH = '—';
    function dash(v) {
      if (v === null || v === undefined || v === '') return DASH;
      return String(v);
    }
    function age(iso) {
      if (!iso) return null;
      const ms = Date.now() - Date.parse(iso);
      if (!Number.isFinite(ms) || ms < 0) return null;
      const m = Math.round(ms / 60000);
      if (m < 60) return `${m}m`;
      const hr = Math.round(m / 60);
      if (hr < 48) return `${hr}h`;
      return `${Math.round(hr / 24)}d`;
    }
    function chip(label, value) {
      return h('span', { className: `${NS}-chip`, key: label }, h('b', null, value), h('span', null, label));
    }
    const noteListeners = new Set();
    function toast(message, kind) {
      noteListeners.forEach((fn) => { try { fn(message, kind || 'info'); } catch { /* 提示通道不制造新故障 */ } });
    }

    /**
     * POST /api/content-company/<op>。宿主 route() 包双层：{ok:true,value} / 400 {ok:false,error}。
     * 内层 value.ok===false（如 task already done）也当失败抛出——绝不把被拒条目显示成成功。
     */
    async function call(op, body) {
      const res = await fetch(`${API}/${op}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const payload = await res.json().catch(() => ({}));
      if (!payload || payload.ok !== true) {
        throw new Error((payload && payload.error && payload.error.message) || `request failed (${res.status})`);
      }
      const value = payload.value;
      if (value && typeof value === 'object' && value.ok === false) {
        throw new Error(String(value.error || 'rejected'));
      }
      return value;
    }

    // GET 优先、失败回退 POST（宿主 route() 只注册 POST）；两条都失败才报 missing-route:<op>。
    async function callGet(op) {
      let getMessage = '';
      try {
        const res = await fetch(`${API}/${op}`, { method: 'GET', headers: { accept: 'application/json' } });
        if (res.ok) {
          const payload = await res.json().catch(() => ({}));
          if (payload && payload.ok === true) return payload.value;
          getMessage = (payload && payload.error && payload.error.message) || 'ok:false';
        } else {
          getMessage = `GET ${res.status}`;
        }
      } catch (e) { getMessage = e.message; }
      try {
        const res = await fetch(`${API}/${op}`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}),
        });
        const payload = await res.json().catch(() => ({}));
        if (payload && payload.ok === true) return payload.value;
        throw new Error(`missing-route:${op} (GET ${getMessage}; POST ${(payload && payload.error && payload.error.message) || 'request failed'})`);
      } catch (e) {
        if (String(e.message).startsWith('missing-route:')) throw e;
        throw new Error(`missing-route:${op} (GET ${getMessage}; POST ${e.message})`);
      }
    }

    /**
     * roleflow 决策路由（§2.2 五条 transport）：响应体即 handler 结果（不包 value）。
     * ok:false 时把 rule/why/error 原样带回（not_asked / identity_unavailable / not_bound /
     * decision_not_found），拍板台按 rule 显示诚实文案——绝不代批、绝不假成功。
     */
    async function callRoleflow(routeName, body) {
      const res = await fetch(`${ROLEFLOW_API}/${routeName}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const payload = await res.json().catch(() => ({}));
      if (payload && payload.ok === false) {
        const err = new Error(String(payload.error || payload.why || payload.rule || `roleflow ${routeName} rejected`));
        err.rule = payload.rule || null;
        err.payload = payload;
        throw err;
      }
      if (!res.ok && !payload.ok) throw new Error(`roleflow ${routeName} HTTP ${res.status}`);
      return payload;
    }

    /**
     * novel-workbench bridge RPC 直连：POST /novel-studio/api/ body {a:<action>,…}。
     * 503 → code 'studio-disabled'（工坊停用）；fetch 失败 → 'studio-unreachable'（工坊不可用）。
     * 其余 10 个模块不受影响（TECHNICAL §5.9 错误隔离）。
     */
    async function studioCall(action, body) {
      let res;
      try {
        res = await fetch(STUDIO_API, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ a: action, ...(body || {}) }),
        });
      } catch (e) {
        const err = new Error('studio-unreachable');
        err.code = 'studio-unreachable';
        throw err;
      }
      if (res.status === 503) {
        const err = new Error('studio-disabled');
        err.code = 'studio-disabled';
        throw err;
      }
      const payload = await res.json().catch(() => null);
      if (payload && payload.ok === false) {
        throw new Error(String((payload.error && payload.error.message) || payload.message || 'studio rejected'));
      }
      if (!res.ok && !payload) throw new Error(`studio HTTP ${res.status}`);
      return payload && payload.value !== undefined ? payload.value : payload;
    }

    // 工坊探测缓存 30s（TECHNICAL §4.1：浮层打开时拉一次 state；异常只影响 M10）。
    const studioProbe = { at: 0, ok: null, err: null };
    async function probeStudio(force) {
      if (!force && studioProbe.ok !== null && Date.now() - studioProbe.at < 30000) return studioProbe;
      try {
        await studioCall('state', { force: true });
        studioProbe.ok = true; studioProbe.err = null;
      } catch (e) {
        studioProbe.ok = false;
        studioProbe.err = e && e.code === 'studio-disabled' ? 'studioDisabled' : 'studioUnavailable';
      }
      studioProbe.at = Date.now();
      return studioProbe;
    }

    // 浏览器身份（M9 拍板）：type:'web' + 持久 externalId（localStorage）。
    // 未绑定到 roleflow Person 时路由诚实报 identity_unavailable / not_bound——绝不代批。
    function webIdentity() {
      let id = '';
      try { id = localStorage.getItem('cc-web-identity') || ''; } catch { /* 隐私模式 */ }
      if (!id) {
        id = `web-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
        try { localStorage.setItem('cc-web-identity', id); } catch { /* ignore */ }
      }
      return { type: 'web', externalId: id };
    }

    // 署名双键（D17 硬门）：写路由（topics/confirm、board/*、discussions/conclude、flow/save）
    // 缺 on_behalf_of/session_key 一律 400。operator 由用户在顶栏填写（人名/Person id）。
    function attributionOf(operator) {
      return { on_behalf_of: String(operator || ''), session_key: 'web-gui' };
    }

    function SeatIcon() {
      return h('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 },
        h('rect', { x: 3, y: 4, width: 18, height: 12, rx: 2 }),
        h('path', { d: 'M8 20h8M12 16v4' }));
    }

    // 闸 id 用 lib/tools.js 的字面值，不改名（契约名不许改）。
    const GATE_LABELS = {
      'G0-brief': '创意闸', 'G1-bible': '设定集闸', 'G-script': '剧本闸',
      'G2-draft': '初稿闸', 'G3-continuity': '连续性闸', 'G3-reader': '读者闸',
      'G4-review': '审稿闸', 'G4-deflash': '去闪光闸', 'G5-canvas-approve': '画布批准闸',
      'G6-doubao-confirm': '生成确认闸', 'G7-publish-confirm': '发布确认闸', 'G-list': '清单闸',
    };

    // 阶段中文名（闸门「前置工作对照」用；取自 lib/tools.js STAGE_REQUIREMENTS 各阶段 note，
    // 未知 id 回退英文原样——不编造翻译）。
    const STAGE_LABELS = {
      brief: '立项', bible: '设定集', assets: '媒体资产', script: '剧本', draft: '正文',
      verify: '校对', qc: '审稿', storyboard: '分镜', shots_ready: '分镜就绪',
      generating: '视频生成', post: '后期', publish: '发布',
    };

    // 浮层开关总线：Entry（侧栏按钮）与 Shell（浮层壳）是两处独立 slot 注册，
    // 经模块级总线互通；everOpen＝首次打开后只 display:none 不卸载（TECHNICAL §4.1）。
    const shellBus = {
      open: false,
      subs: new Set(),
      setOpen(v) { this.open = v; this.subs.forEach((fn) => { try { fn(v); } catch { /* 提示通道不制造新故障 */ } }); },
      toggle() { this.setOpen(!this.open); },
      subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn); },
    };

    function loadOperator() {
      try { return localStorage.getItem('cc-operator') || ''; } catch { return ''; }
    }
    function saveOperator(name) {
      try { localStorage.setItem('cc-operator', String(name || '')); } catch { /* ignore */ }
    }

    // 写权边界（沿用 r1 语义红线：null ≠ 无权限；字段整体缺失走 pending 占位，不编语义）。
    function writeScope(seat) {
      const hasAuth = Object.prototype.hasOwnProperty.call(seat, 'writeAuthority');
      const hasPaths = Object.prototype.hasOwnProperty.call(seat, 'authorizedPaths');
      if (!hasAuth && !hasPaths) return { kind: 'pending', paths: [] };
      const paths = Array.isArray(seat.authorizedPaths) ? seat.authorizedPaths : [];
      if (seat.writeAuthority === 'none') return { kind: 'none', paths };
      if (seat.writeAuthority == null) {
        return paths.length ? { kind: 'contract', paths } : { kind: 'undeclared', paths };
      }
      return { kind: 'pending', paths };
    }
    function waLabel(t, sc) {
      if (sc.kind === 'none') return t('writeAuthority') + ': ' + DASH + '（零写权）';
      if (sc.kind === 'contract') return `${t('writeAuthority')}: ${sc.paths.length} 条授权路径`;
      if (sc.kind === 'undeclared') return `${t('writeAuthority')}: 未声明`;
      return `${t('writeAuthority')}: ${DASH}`;
    }

    // ─────────────────────────────────────────────────────────────────────
    // M0 入口 + 浮层壳（Entry / ShellView）
    // ─────────────────────────────────────────────────────────────────────

    function Entry() {
      const t = lang.t;
      return h('button', {
        className: `${NS}-entry`, onClick: () => shellBus.toggle(), title: t('title'),
      }, h(SeatIcon), h('span', null, t('entryLabel')));
    }

    // 工作台 IA：分组导航（纯渲染层，view id 不变）。创作主线置顶默认展开；作品与资产/流水线与治理默认折叠；系统设置收顶栏下拉。
    const NAV_GROUPS = [
      { id: 'create', labelKey: 'grpCreate', open: true, items: [['chat', 'tabChat'], ['M4', 'm4'], ['M8', 'm8'], ['M9', 'm9'], ['M10', 'm10'], ['board', 'tabBoard'], ['draft', 'tabDraft']] },
      { id: 'assets', labelKey: 'grpAssets', open: false, items: [['M1', 'm1'], ['library', 'tabLibrary'], ['art', 'artTab'], ['comic', 'comicTab']] },
      { id: 'gov', labelKey: 'grpGov', open: false, items: [['M2', 'm2'], ['M5', 'm5'], ['progress', 'progressTab'], ['costs', 'costsTab'], ['gates', 'gatesTab'], ['M6', 'm6']] },
    ];
    const NAV_SYS = [['M7', 'm7'], ['M3', 'm3'], ['M11', 'm11']];

    // 群聊专家：按内容线分三行（小说／漫画／动漫、视频）。id = 席位 slug（GET /seats 契约 {seats:[{id,name,persona}]}）；labelKey 为显示名。
    const CC_EXPERT_GROUPS = [
      { id: 'novel', labelKey: 'expGrpNovel', experts: [
        { id: 'screen-writer', labelKey: 'expWriter' },
        { id: 'editor-in-chief', labelKey: 'expProducer' },
      ] },
      { id: 'video', labelKey: 'expGrpVideo', experts: [
        { id: 'dop', labelKey: 'expDirector' },
        { id: 'art-director', labelKey: 'expArtist' },
        { id: 'storyboard-artist', labelKey: 'expStoryboard' },
        { id: 'post-editor', labelKey: 'expPostEditor' },
        { id: 'sound-designer', labelKey: 'expSoundDesigner' },
        { id: 'generation-operator', labelKey: 'expGenOp' },
      ] },
      { id: 'comic', labelKey: 'expGrpComic', experts: [
        { id: 'panel-artist', labelKey: 'expPanelArtist' },
        { id: 'illustrator', labelKey: 'expIllustrator' },
        { id: 'letterer', labelKey: 'expLetterer' },
        { id: 'cover-designer', labelKey: 'expCoverDesigner' },
      ] },
      { id: 'shared', labelKey: 'expGrpShared', experts: [
        { id: 'trend-scout', labelKey: 'expSentinel' },
        { id: 'market-researcher', labelKey: 'expMarket' },
        { id: 'research-librarian', labelKey: 'expLibrarian' },
        { id: 'benchmark-analyst', labelKey: 'expAnalyst' },
      ] },
    ];
    const CC_EXPERTS = CC_EXPERT_GROUPS.flatMap((g) => g.experts);
    const ccExpertSel = new Set(['screen-writer', 'dop', 'editor-in-chief']);
    const ccExpertListeners = new Set();
    function ccExpertToggle(id) {
      if (ccExpertSel.has(id)) ccExpertSel.delete(id); else ccExpertSel.add(id);
      ccExpertListeners.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
    }
    function ccExpertName(e) { return lang.t(e.labelKey); }
    function useExpertSel() {
      const [ver, bump] = React.useReducer((x) => (x + 1) % 1000000, 0);
      React.useEffect(() => {
        ccExpertListeners.add(bump);
        return () => { ccExpertListeners.delete(bump); };
      }, []);
      return { sel: ccExpertSel, ver };
    }

    function ShellView() {
      const t = lang.t;
      const [open, setOpen] = React.useState(shellBus.open);
      const [view, setView] = React.useState('M2');
      const [works, setWorks] = React.useState([]);
      const [work, setWork] = React.useState('');
      const [operator, setOperator] = React.useState(loadOperator());
      const [tick, setTick] = React.useState(0);
      const [notes, setNotes] = React.useState([]);
      const [openGroups, setOpenGroups] = React.useState(() => {
        const m = {};
        for (const g of NAV_GROUPS) m[g.id] = !!g.open;
        return m;
      });
      const [sysOpen, setSysOpen] = React.useState(false);
      const { sel: expertSel } = useExpertSel();
      const everOpen = React.useRef(false);

      React.useEffect(() => shellBus.subscribe(setOpen), []);
      React.useEffect(() => {
        const fn = (message, kind) => setNotes((prev) => [...prev.slice(-3), { key: `${Date.now()}-${prev.length}`, message, kind }]);
        noteListeners.add(fn);
        return () => { noteListeners.delete(fn); };
      }, []);

      // 作品列表：打开时 + 手动刷新拉一次（M1 创建/切换后 refresh 也走这里）
      React.useEffect(() => {
        if (!open) return undefined;
        let alive = true;
        call('works', {}).then((v) => {
          if (!alive) return;
          const list = (v && v.works) || [];
          setWorks(list);
          setWork((cur) => cur || String((list[0] && (list[0].id || list[0].work)) || ''));
        }).catch((e) => { if (alive) report('works:fail', e.message); });
        return () => { alive = false; };
      }, [open, tick]);

      if (open) everOpen.current = true;
      const refresh = () => setTick((n) => n + 1);
      const Comp = VIEW_COMPONENTS[view] || null;

      return h('div', {
        className: `${NS}-overlay`,
        style: { display: open ? 'flex' : 'none' }, // everOpen：关闭只隐藏不卸载
        'aria-hidden': open ? undefined : 'true',
      }, h('div', { className: `${NS}-scrim`, onClick: () => shellBus.setOpen(false) }),
      h('section', { className: `${NS}-shell` },
        h('header', { className: `${NS}-topbar` },
          h('b', { className: `${NS}-topbar-title` }, t('title')),
          h('select', {
            className: `${NS}-work-select`, value: work,
            onChange: (e) => setWork(e.target.value),
          }, h('option', { value: '' }, t('needWork')), works.map((w) => {
            const id = String(w.id || w.work || '');
            return h('option', { key: id, value: id }, w.name || id);
          })),
          h('label', { className: `${NS}-operator` },
            h('span', null, t('operator')),
            h('input', {
              className: `${NS}-operator-input`, placeholder: t('operatorPh'), value: operator,
              onChange: (e) => { setOperator(e.target.value); saveOperator(e.target.value); },
            })),
          h(SwitchBarView, { compact: true, t, work, refresh, active: open }),
          h('div', { className: `${NS}-syswrap` },
            h('button', { className: `${NS}-sysbtn${sysOpen ? ' is-open' : ''}`, onClick: () => setSysOpen((v) => !v), 'aria-expanded': sysOpen ? 'true' : 'false' }, `${t('settingsBtn')} ▾`),
            sysOpen
              ? h('div', { className: `${NS}-sysmenu` }, NAV_SYS.map(([id, key]) => h('button', {
                  key: id, className: `${NS}-nav-item${view === id ? ' is-now' : ''}`,
                  onClick: () => { setView(id); setSysOpen(false); },
                }, t(key))))
              : null),
          h('button', { className: `${NS}-close`, onClick: () => shellBus.setOpen(false) }, t('close'))),
        h('div', { className: `${NS}-expertstrip`, id: 'expertStrip' },
          h('span', { className: `${NS}-expertstrip-label` }, t('expertStripLabel')),
          CC_EXPERT_GROUPS.map((g) => h('div', { key: g.id, className: `${NS}-exprow` },
            h('span', { className: `${NS}-exprow-label` }, t(g.labelKey)),
            g.experts.map((e) => {
              const on = expertSel.has(e.id);
              return h('button', {
                key: e.id, className: `${NS}-expchip${on ? ' is-on' : ''}`,
                onClick: () => ccExpertToggle(e.id),
                'aria-pressed': on ? 'true' : 'false',
              }, ccExpertName(e));
            })))),
        h('div', { className: `${NS}-body` },
          h('nav', { className: `${NS}-nav` }, NAV_GROUPS.map((g) => {
            const isOpen = openGroups[g.id] || g.items.some(([id]) => id === view); // 活动视图所在组自动展开
            return h('div', { key: g.id, className: `${NS}-navgroup` },
              h('button', {
                className: `${NS}-navgroup-head`,
                onClick: () => setOpenGroups((m) => ({ ...m, [g.id]: !m[g.id] })),
                'aria-expanded': isOpen ? 'true' : 'false',
              }, `${isOpen ? '▾' : '▸'} ${t(g.labelKey)}`),
              isOpen
                ? h('div', { className: `${NS}-navgroup-items` }, g.items.map(([id, key]) => h('button', {
                    key: id, className: `${NS}-nav-item${view === id ? ' is-now' : ''}`,
                    onClick: () => setView(id),
                  }, t(key))))
                : null);
          })),
          h('main', { className: `${NS}-content` },
            notes.length
              ? h('ul', { className: `${NS}-notes` }, notes.map((n) => h('li', { key: n.key, className: `${NS}-note is-${n.kind}` }, n.message)))
              : null,
            !work && view !== 'M1' && view !== 'chat'
              ? h('p', { className: `${NS}-empty` }, t('needWork'))
              : Comp
                ? h(Comp, { key: `${view}-${work}`, t, work, operator, refresh, tick, active: open, toast })
                : h('p', { className: `${NS}-empty` }, `${t('viewUnavailable')}: missing-view:${view}`))),
        h('footer', { className: `${NS}-foot` },
          `${t('source')}: POST /api/content-company/* · POST /api/roleflow/* · POST /novel-studio/api/ · ${BUILD_TAG}`,
          h('button', { className: `${NS}-reload`, onClick: refresh }, t('reload')))));
    }

    // ─────────────────────────────────────────────────────────────────────
    // M1 作品列表（works / works-create）
    // ─────────────────────────────────────────────────────────────────────

    function WorksView(props) {
      const { t, refresh, toast } = props;
      const [data, setData] = React.useState(null);
      const [err, setErr] = React.useState(null);
      const [name, setName] = React.useState('');
      const [projectDir, setProjectDir] = React.useState('');
      const [line, setLine] = React.useState('novel');
      const [busy, setBusy] = React.useState(false);

      React.useEffect(() => {
        let alive = true;
        call('works', {}).then((v) => { if (alive) { setData(v); setErr(null); } })
          .catch((e) => { if (alive) { setErr(e.message); report('works:fail', e.message); } });
        return () => { alive = false; };
      }, [props.tick]);

      function create() {
        if (busy) return;
        if (!name.trim()) { toast(t('workName'), 'error'); return; }
        setBusy(true);
        // line 不随创建重置：连开多条同线作品是常态；后端 index.js:1497 按 LINE_STAGES 键校验
        call('works/create', { name: name.trim(), projectDir: projectDir.trim() || undefined, line })
          .then(() => { toast(`${t('create')}: ${name.trim()}`, 'ok'); setName(''); setProjectDir(''); refresh(); })
          .catch((e) => { toast(`works/create · ${e.message}`, 'error'); report('works/create:fail', e.message); })
          .finally(() => setBusy(false));
      }

      const list = (data && data.works) || [];
      return h('div', { className: `${NS}-view` },
        h('h3', null, t('worksTitle')),
        err ? h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`) : null,
        data === null && !err ? h('p', null, t('loading')) : null,
        list.length === 0 && !err
          ? h('p', { className: `${NS}-empty` }, t('noWorks'))
          : h('div', { className: `${NS}-card-grid` }, list.map((w) => {
            const id = String(w.id || w.work || '');
            return h('article', { key: id, className: `${NS}-card` },
              h('b', null, w.name || id),
              h('span', { className: `${NS}-badge` }, `${t('status')}: ${dash(w.stage)}`),
              h('span', { className: `${NS}-muted` }, `${t('pendingCount')}: ${dash(w.pendingCount)} · ${dash(w.updatedAt)}`),
              w.projectDir ? h('code', { className: `${NS}-muted` }, w.projectDir) : null);
          })),
        h('div', { className: `${NS}-form` },
          h('input', { className: `${NS}-input`, placeholder: t('workName'), value: name, onChange: (e) => setName(e.target.value) }),
          h('input', { className: `${NS}-input`, placeholder: t('projectDir'), value: projectDir, onChange: (e) => setProjectDir(e.target.value) }),
          h('select', { className: `${NS}-input`, value: line, onChange: (e) => setLine(e.target.value), title: t('lineLabel') },
            h('option', { value: 'novel' }, t('lineNovel')),
            h('option', { value: 'video' }, t('lineVideo')),
            h('option', { value: 'comic' }, t('lineComic'))),
          h('button', { className: `${NS}-primary`, disabled: busy, onClick: create }, t('create'))));
    }

    // ─────────────────────────────────────────────────────────────────────
    // M2 流水线总览（pipeline；并 focus/tree 旧视图——TECHNICAL §3.3 / DESIGN D6）
    // ─────────────────────────────────────────────────────────────────────

    const STAGE_STATUS_LABEL = {
      not_started: 'statusNotStarted', active: 'statusActive',
      waiting_decision: 'statusWaiting', finalized: 'statusFinalized',
    };

    function OverviewView(props) {
      const { t, work, toast } = props;
      const [data, setData] = React.useState(null);
      const [err, setErr] = React.useState(null);
      const [detail, setDetail] = React.useState(null);

      React.useEffect(() => {
        let alive = true;
        call('pipeline', { work }).then((v) => { if (alive) { setData(v); setErr(null); } })
          .catch((e) => { if (alive) { setErr(e.message); report('pipeline:fail', e.message); } });
        return () => { alive = false; };
      }, [work, props.tick]);

      if (err) return h('div', { className: `${NS}-view` }, h('h3', null, t('pipelineTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!data) return h('div', { className: `${NS}-view` }, h('h3', null, t('pipelineTitle')), h('p', null, t('loading')));

      const focus = data.focus || { missing: [], pendingCount: 0 };
      const stages = data.stages || [];
      return h('div', { className: `${NS}-view` },
        h('h3', null, t('pipelineTitle')),
        h('p', { className: data.topicConfirmed ? `${NS}-ok` : `${NS}-warn` },
          data.topicConfirmed ? t('topicConfirmed') : t('topicUnconfirmed')),
        h('div', { className: `${NS}-focusbar` },
          h('span', null, `${t('focusMissing')}: ${focus.missing && focus.missing.length ? focus.missing.join(', ') : DASH}`),
          h('span', null, `${t('pendingCount')}: ${dash(focus.pendingCount)}`)),
        h('div', { className: `${NS}-track` }, stages.map((s) => h('button', {
          key: s.id,
          className: `${NS}-track-stage is-${s.status}${s.locked ? ' is-locked' : ''}${detail === s.id ? ' is-now' : ''}`,
          onClick: () => {
            if (s.locked) { toast(t('stageLockedHint'), 'error'); return; }
            setDetail(detail === s.id ? null : s.id);
          },
        },
        h('b', null, s.label || s.id),
        h('span', { className: `${NS}-muted` }, t(STAGE_STATUS_LABEL[s.status] || 'statusNotStarted')),
        s.locked ? h('span', { className: `${NS}-lock` }, '🔒') : null,
        (s.status === 'finalized') ? h('span', { className: `${NS}-seal` }, t('sealFinalized')) : null))),
        detail
          ? h('div', { className: `${NS}-stage-detail` }, (() => {
            const s = stages.find((x) => x.id === detail);
            if (!s) return null;
            return h('div', null,
              h('h4', null, s.label || s.id),
              h('p', null, `${t('tasks')} (${(s.tasks || []).length}): ${dash((s.tasks || []).map((x) => x.title || x.id || x).join(', '))}`),
              h('p', null, `${t('outputs')} (${(s.outputs || []).length}): ${dash((s.outputs || []).map((o) => (o && (o.path || o.id || o))).join(', '))}`));
          })())
          : null,
        h('p', { className: `${NS}-muted` }, `${t('source')}: POST /pipeline`));
    }

    // ─────────────────────────────────────────────────────────────────────
    // M3 题材讨论与确定（topics*；朱印「已确定」只在 confirm 后出现）
    // ─────────────────────────────────────────────────────────────────────

    function TopicsView(props) {
      const { t, work, operator, refresh, toast } = props;
      const [data, setData] = React.useState(null);
      const [err, setErr] = React.useState(null);
      const [form, setForm] = React.useState({ title: '', intro: '', supports: '', source: '' });
      const [busy, setBusy] = React.useState(false);

      const load = React.useCallback(() => {
        let alive = true;
        call('topics', { work }).then((v) => { if (alive) { setData(v); setErr(null); } })
          .catch((e) => { if (alive) { setErr(e.message); report('topics:fail', e.message); } });
        return () => { alive = false; };
      }, [work, props.tick]);
      React.useEffect(load, [load]);

      function add() {
        if (busy) return;
        if (!form.title.trim()) { toast(t('topicTitle'), 'error'); return; }
        setBusy(true);
        call('topics/add', {
          work, title: form.title.trim(), intro: form.intro,
          supports: form.supports.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
          source: form.source,
        }).then(() => {
          toast(`${t('addTopic')}: ${form.title.trim()}`, 'ok');
          setForm({ title: '', intro: '', supports: '', source: '' });
          refresh();
        }).catch((e) => { toast(`topics/add · ${e.message}`, 'error'); report('topics/add:fail', e.message); })
          .finally(() => setBusy(false));
      }

      function confirm(id, title) {
        if (busy) return;
        if (!operator.trim()) { toast(t('needOperator'), 'error'); return; }
        if (typeof window !== 'undefined' && window.confirm && !window.confirm(t('confirmAsk'))) return;
        setBusy(true);
        call('topics/confirm', { work, id, ...attributionOf(operator) })
          .then(() => { toast(`${t('sealConfirmed')}: ${title}`, 'ok'); refresh(); })
          .catch((e) => { toast(`topics/confirm · ${e.message}`, 'error'); report('topics/confirm:fail', e.message); })
          .finally(() => setBusy(false));
      }

      if (err) return h('div', { className: `${NS}-view` }, h('h3', null, t('topicsTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!data) return h('div', { className: `${NS}-view` }, h('h3', null, t('topicsTitle')), h('p', null, t('loading')));

      const topics = data.topics || [];
      return h('div', { className: `${NS}-view` },
        h('h3', null, t('topicsTitle')),
        h('p', { className: data.confirmed ? `${NS}-ok` : `${NS}-warn` },
          data.confirmed ? `${t('topicConfirmed')}（${dash(data.topicId)}）` : t('topicUnconfirmed')),
        topics.length === 0
          ? h('p', { className: `${NS}-empty` }, t('noDiscussions'))
          : h('div', { className: `${NS}-card-grid` }, topics.map((tp) => h('article', { key: tp.id, className: `${NS}-card` },
            h('div', { className: `${NS}-card-head` },
              h('b', null, tp.title || tp.id),
              tp.confirmed || tp.status === 'confirmed'
                ? h('span', { className: `${NS}-seal` }, t('sealConfirmed'))
                : h('span', { className: `${NS}-muted` }, dash(tp.status))),
            tp.intro ? h('p', null, tp.intro) : null,
            (tp.supports || []).length ? h('p', { className: `${NS}-muted` }, `${t('topicSupports')}: ${tp.supports.join(' / ')}`) : null,
            tp.source ? h('p', { className: `${NS}-muted` }, `${t('topicSource')}: ${tp.source}`) : null,
            !data.confirmed && tp.status !== 'confirmed'
              ? h('button', { className: `${NS}-primary`, disabled: busy, onClick: () => confirm(tp.id, tp.title || tp.id) }, t('confirmTopic'))
              : null))),
        h('div', { className: `${NS}-form` },
          h('input', { className: `${NS}-input`, placeholder: t('topicTitle'), value: form.title, onChange: (e) => setForm({ ...form, title: e.target.value }) }),
          h('input', { className: `${NS}-input`, placeholder: t('topicIntro'), value: form.intro, onChange: (e) => setForm({ ...form, intro: e.target.value }) }),
          h('input', { className: `${NS}-input`, placeholder: t('topicSupports'), value: form.supports, onChange: (e) => setForm({ ...form, supports: e.target.value }) }),
          h('input', { className: `${NS}-input`, placeholder: t('topicSource'), value: form.source, onChange: (e) => setForm({ ...form, source: e.target.value }) }),
          h('button', { className: `${NS}-primary`, disabled: busy, onClick: add }, t('addTopic'))));
    }

    // M4 专家招募（recruits* + /api/roleflow/overview 取 fills；库缺失优雅降级）
    // ─────────────────────────────────────────────────────────────────────

    function RecruitView(props) {
      const { t, work, refresh, toast } = props;
      const [data, setData] = React.useState(null);
      const [fills, setFills] = React.useState([]);
      const [err, setErr] = React.useState(null);
      const [q, setQ] = React.useState('');
      const [occ, setOcc] = React.useState('');
      const [cat, setCat] = React.useState('');
      const [form, setForm] = React.useState({ expertId: '', seatId: '', fillId: '' });
      const [busy, setBusy] = React.useState(false);
      const [intros, setIntros] = React.useState({});
      const [introOpen, setIntroOpen] = React.useState('');

      React.useEffect(() => {
        let alive = true;
        callRoleflow('overview', {}).then((v) => { if (alive) setFills(v.fills || []); })
          .catch(() => { /* roleflow 未上线不阻塞招募视图 */ });
        return () => { alive = false; };
      }, [work, props.tick]);

      // q/occ/cat 全交服务端过滤（searchExperts 全量命中后再钳 limit），客户端不再对
      // 截断结果做二次过滤——否则岗位/分类下拉计数与卡片列表对不上、部分种类点开为空。
      React.useEffect(() => {
        let alive = true;
        const debounce = (q.trim() || occ || cat) ? 250 : 0;
        const timer = setTimeout(() => {
          call('recruits', { work, q, occupation: occ, line: cat, limit: 200 })
            .then((v) => { if (alive) { setData(v); setErr(null); } })
            .catch((e) => { if (alive) { setErr(e.message); report('recruits:fail', e.message); } });
        }, debounce);
        return () => { alive = false; clearTimeout(timer); };
      }, [work, props.tick, q, occ, cat]);

      function recruit() {
        if (busy) return;
        if (!form.expertId.trim()) { toast(t('recruit') + ': expertId', 'error'); return; }
        setBusy(true);
        call('recruits/add', {
          work, expertId: form.expertId.trim(),
          seatId: form.seatId.trim() || undefined, fillId: form.fillId.trim() || undefined,
        }).then((v) => {
          const who = (v && v.recruit && (v.recruit.name || v.recruit.expertId)) || form.expertId.trim();
          toast(`${t('recruit')}: ${who} → ${work}`, 'ok');
          setForm({ expertId: '', seatId: '', fillId: '' }); refresh();
        })
          .catch((e) => { toast(`recruits/add · ${e.message}`, 'error'); report('recruits/add:fail', e.message); })
          .finally(() => setBusy(false));
      }

      function toggleIntro(id) {
        if (introOpen === id) { setIntroOpen(''); return; }
        setIntroOpen(id);
        if (intros[id] === undefined) {
          call('experts/intro', { id })
            .then((v) => setIntros((m) => ({ ...m, [id]: v.intro || '' })))
            .catch((e) => { setIntros((m) => ({ ...m, [id]: '' })); report('intro:fail', e.message); });
        }
      }

      if (err) return h('div', { className: `${NS}-view` }, h('h3', null, t('recruitTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!data) return h('div', { className: `${NS}-view` }, h('h3', null, t('recruitTitle')), h('p', null, t('loading')));

      const experts = data.experts || {};
      const team = data.team || [];
      const entries = experts.available === false ? [] : (experts.entries || []);
      const occupations = experts.available === false ? [] : (experts.occupations || []);
      // q/occ/cat 已由服务端过滤（searchExperts 全量命中后再钳 limit），客户端不再二次过滤。
      const shown = entries;
      const lc = (experts && experts.lineCounts) || {};
      const lcTotal = (lc.novel || 0) + (lc.film || 0) + (lc.comic || 0) + (lc.shared || 0);

      return h('div', { className: `${NS}-view` },
        h('h3', null, t('recruitTitle')),
        experts.available === false
          ? h('p', { className: `${NS}-warn` }, `${t('libUnavailable')}: ${dash(experts.hint)}（${t('libMissingHint')}）`)
          : null,
        experts.available !== false
          ? h('div', { className: `${NS}-form` },
            h('input', { className: `${NS}-input`, placeholder: t('searchPh'), value: q, onChange: (e) => setQ(e.target.value) }),
            h('select', { className: `${NS}-input`, value: cat, onChange: (e) => setCat(e.target.value) },
              h('option', { value: '' }, `${t('allLines')} (${lcTotal})`),
              h('option', { value: 'novel' }, `${t('lineNovel')} (${lc.novel || 0})`),
              h('option', { value: 'film' }, `${t('lineFilm')} (${lc.film || 0})`),
              h('option', { value: 'comic' }, `${t('lineComic')} (${lc.comic || 0})`),
              h('option', { value: 'shared' }, `${t('lineShared')} (${lc.shared || 0})`)),
            h('select', { className: `${NS}-input`, value: occ, onChange: (e) => setOcc(e.target.value) },
              h('option', { value: '' }, t('allOccupations')),
              occupations.map((o) => h('option', { key: o.occupation, value: o.occupation }, `${o.zh || o.occupation} (${o.count})`))))
          : null,
        experts.available !== false
          ? h('div', { className: `${NS}-card-grid` }, shown.map((e) => h('article', { key: e.id, className: `${NS}-card` },
            h('div', { className: `${NS}-card-head` },
              h('b', null, `${e.nameZh || e.title || e.name || e.id}`),
              e.enriched || e.hasPersona ? h('span', { className: `${NS}-badge` }, 'persona') : null),
            h('span', { className: `${NS}-muted` }, `${dash(e.titleEn)} · ${dash(e.occupationZh || e.occupation)}`),
            h('button', { disabled: busy, onClick: () => setForm({ ...form, expertId: e.id }) },
              form.expertId === e.id ? `✓ ${e.id}` : t('recruit')),
            h('button', { onClick: () => toggleIntro(e.id) },
              introOpen === e.id ? t('introHide') : t('introBtn')),
            introOpen === e.id
              ? h('p', { className: `${NS}-muted` }, intros[e.id] || t('introLoading'))
              : null)))
          : null,
        h('div', { className: `${NS}-form` },
          h('input', { className: `${NS}-input`, placeholder: 'expertId', value: form.expertId, onChange: (e) => setForm({ ...form, expertId: e.target.value }) }),
          h('input', { className: `${NS}-input`, placeholder: t('seatIdPh'), value: form.seatId, onChange: (e) => setForm({ ...form, seatId: e.target.value }) }),
          h('select', { className: `${NS}-input`, value: form.fillId, onChange: (e) => setForm({ ...form, fillId: e.target.value }) },
            h('option', { value: '' }, t('fillIdPh')),
            fills.map((f) => h('option', { key: f.id, value: f.id }, `${f.id}${f.humanId ? ` · ${f.humanId}` : ''}`))),
          h('button', { className: `${NS}-primary`, disabled: busy, onClick: recruit }, t('recruit'))),
        experts.available !== false
          ? h('p', { className: `${NS}-muted` },
            `${t('libTotal')}: ${experts.total || 0} · ${t('libShown')}: ${shown.length}${t('libHintOcc') ? `（${t('libHintOcc')}）` : ''}`)
          : null,
        h('h4', null, `${t('team')} (${team.length}) · ${work}`),
        team.length === 0
          ? h('p', { className: `${NS}-empty` }, t('noTasks'))
          : h('ul', { className: `${NS}-list` }, team.map((r) => h('li', { key: r.id },
            `${dash(r.name || r.expertId)} · ${dash(r.seatId)} · ${dash(r.fillId)} · ${dash(r.status)}`))),
        h('h4', null, t('placementsTitle')),
        (data.placements || []).length === 0
          ? h('p', { className: `${NS}-empty` }, t('noPlacements'))
          : h('ul', { className: `${NS}-list` }, (data.placements || []).map((p) => h('li', { key: p.expertId || p.name },
            `${dash(p.name || p.expertId)} → ${p.works.map((w) => `${w.work}${w.status && w.status !== 'recruited' ? `(${w.status})` : ''}`).join(' · ')}`))));
    }

    // ─────────────────────────────────────────────────────────────────────
    // M5 流程设定（flow*；闸覆盖真实驱动派工——AC-5）
    // ─────────────────────────────────────────────────────────────────────

    function FlowView(props) {
      const { t, work, operator, refresh, toast } = props;
      const [data, setData] = React.useState(null);
      const [err, setErr] = React.useState(null);
      const [checked, setChecked] = React.useState({}); // {stage: Set(gateId)}
      const [busy, setBusy] = React.useState(false);

      React.useEffect(() => {
        let alive = true;
        call('flow', { work }).then((v) => {
          if (!alive) return;
          setData(v); setErr(null);
          const ov = (v && v.flow && v.flow.gateOverrides) || {};
          const gates = (v && v.gates) || [];
          const stages = (v && v.stages) || [];
          const init = {};
          for (const st of stages) {
            const stageGates = gates.filter((g) => g.stage === st).map((g) => g.id);
            if (Object.prototype.hasOwnProperty.call(ov, st)) {
              init[st] = new Set(stageGates.filter((g) => (ov[st] || []).includes(g)));
            } else {
              init[st] = new Set(stageGates); // 缺省＝r1 默认闸表全开
            }
          }
          setChecked(init);
        }).catch((e) => { if (alive) { setErr(e.message); report('flow:fail', e.message); } });
        return () => { alive = false; };
      }, [work, props.tick]);

      function toggle(stage, gate) {
        setChecked((prev) => {
          const next = { ...prev };
          const set = new Set(next[stage] || []);
          if (set.has(gate)) set.delete(gate); else set.add(gate);
          next[stage] = set;
          return next;
        });
      }

      function save() {
        if (busy) return;
        if (!operator.trim()) { toast(t('needOperator'), 'error'); return; }
        const gateOverrides = {};
        for (const [stage, set] of Object.entries(checked)) gateOverrides[stage] = Array.from(set);
        setBusy(true);
        call('flow/save', { work, gateOverrides, ...attributionOf(operator) })
          .then(() => { toast(t('saveFlow'), 'ok'); refresh(); })
          .catch((e) => { toast(`flow/save · ${e.message}`, 'error'); report('flow/save:fail', e.message); })
          .finally(() => setBusy(false));
      }

      if (err) return h('div', { className: `${NS}-view` }, h('h3', null, t('flowTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!data) return h('div', { className: `${NS}-view` }, h('h3', null, t('flowTitle')), h('p', null, t('loading')));

      const stages = data.stages || [];
      const gates = data.gates || [];
      return h('div', { className: `${NS}-view` },
        h('h3', null, t('flowTitle')),
        h('p', { className: `${NS}-muted` }, t('flowHint')),
        stages.map((st) => {
          const stageGates = gates.filter((g) => g.stage === st);
          return h('div', { key: st, className: `${NS}-flow-stage` },
            h('b', null, st),
            stageGates.length === 0
              ? h('span', { className: `${NS}-muted` }, t('noGates'))
              : stageGates.map((g) => h('label', { key: g.id, className: `${NS}-gate-check` },
                h('input', {
                  type: 'checkbox',
                  checked: (checked[st] || new Set()).has(g.id),
                  onChange: () => toggle(st, g.id),
                }),
                h('span', null, `${g.id} · ${(GATE_LABELS || {})[g.id] || ''}${g.humanRequired === false ? '（auto）' : ''}`))));
        }),
        h('button', { className: `${NS}-primary`, disabled: busy, onClick: save }, t('saveFlow')));
    }

    // ─────────────────────────────────────────────────────────────────────
    // M6 任务看板（board*；三列 + 认领 + 指派 + 完工；30s 轮询随浮层关闭暂停）
    // ─────────────────────────────────────────────────────────────────────

    function BoardView(props) {
      const { t, work, operator, refresh, toast, active } = props;
      const [data, setData] = React.useState(null);
      const [seats, setSeats] = React.useState([]);
      const [err, setErr] = React.useState(null);
      const [seatPick, setSeatPick] = React.useState({}); // {taskId: seatSlug}
      const [busy, setBusy] = React.useState(false);

      React.useEffect(() => {
        let alive = true;
        call('board', { work }).then((v) => { if (alive) { setData(v); setErr(null); } })
          .catch((e) => { if (alive) { setErr(e.message); report('board:fail', e.message); } });
        call('seats-detail', { work }).then((v) => { if (alive) setSeats((v && v.seats) || []); })
          .catch(() => { /* 席位清单缺失不阻塞看板 */ });
        return () => { alive = false; };
      }, [work, props.tick]);

      // 轮询：30s，服务端为准；浮层关闭暂停（TECHNICAL §4.1）
      React.useEffect(() => {
        if (!active) return undefined;
        const id = setInterval(() => {
          call('board', { work }).then((v) => setData(v)).catch(() => { /* 轮询失败静默，下轮再试 */ });
        }, 30000);
        return () => clearInterval(id);
      }, [work, active]);

      function act(op, task, seat) {
        if (busy) return;
        if (!operator.trim()) { toast(t('needOperator'), 'error'); return; }
        setBusy(true);
        call(op, {
          work, stage: task.stage, unit: task.unit == null ? null : task.unit,
          taskId: task.id, seat: seat || undefined, ...attributionOf(operator),
        }).then(() => { toast(`${op} · ${task.id}`, 'ok'); refresh(); })
          .catch((e) => { toast(`${op} · ${e.message}`, 'error'); report(`${op}:fail`, e.message); })
          .finally(() => setBusy(false));
      }

      if (err) return h('div', { className: `${NS}-view` }, h('h3', null, t('boardTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!data) return h('div', { className: `${NS}-view` }, h('h3', null, t('boardTitle')), h('p', null, t('loading')));

      const columns = data.columns || { todo: [], claimed: [], done: [] };
      const col = (title, key, list) => h('div', { key, className: `${NS}-board-col` },
        h('h4', null, `${title} (${(list || []).length})`),
        (list || []).length === 0
          ? h('p', { className: `${NS}-muted` }, t('noTasks'))
          : list.map((task) => h('article', { key: task.id, className: `${NS}-card is-${task.status}` },
            h('b', null, task.title || task.id),
            h('span', { className: `${NS}-muted` }, `${dash(task.stage)}${task.unit ? ` · ${t('unit')}=${dash(task.unit)}` : ''} · ${dash(task.seat)}`),
            key === 'todo'
              ? h('div', { className: `${NS}-form` },
                h('select', {
                  className: `${NS}-input`, value: seatPick[task.id] || '',
                  onChange: (e) => setSeatPick({ ...seatPick, [task.id]: e.target.value }),
                }, h('option', { value: '' }, t('seatPh')), seats.map((s) => h('option', { key: s.slug, value: s.slug }, `${s.name} (${s.slug})`))),
                h('div', { className: `${NS}-actions` },
                  h('button', { disabled: busy, onClick: () => act('board/claim', task, seatPick[task.id] || null) }, t('claim')),
                  h('button', { disabled: busy || !seatPick[task.id], onClick: () => act('board/assign', task, seatPick[task.id]) }, t('assign'))))
              : null,
            key === 'claimed'
              ? h('button', { disabled: busy, onClick: () => act('board/done', task, task.seat) }, t('done'))
              : null)));

      return h('div', { className: `${NS}-view` },
        h('h3', null, t('boardTitle')),
        h('div', { className: `${NS}-board` },
          col(t('colTodo'), 'todo', columns.todo),
          col(t('colClaimed'), 'claimed', columns.claimed),
          col(t('colDone'), 'done', columns.done)),
        h('p', { className: `${NS}-muted` }, `${t('source')}: POST /board · POST /board/claim|assign|done · stage_log(event:claim/assign/done)`));
    }

    // ─────────────────────────────────────────────────────────────────────
    // 进度看板（A 版）：五区聚合（POST /progress = lib/progress-snapshot.mjs，
    // 宿主侧 60s 缓存）＋两类动作：公司阶段任务（认卡/指派/完工——署名双键
    // 写 stage_log）；roleflow 决策（批准/打回——身份闸，绝不代批）。
    // teamflow 管线任务只读（无 HTTP 写口，认领走 agent 工具）。
    // ─────────────────────────────────────────────────────────────────────

    function ProgressView(props) {
      const { t, work, operator, refresh, toast, active } = props;
      const [snap, setSnap] = React.useState(null);
      const [board, setBoard] = React.useState(null);
      const [decisions, setDecisions] = React.useState(null);
      const [seats, setSeats] = React.useState([]);
      const [err, setErr] = React.useState(null);
      const [seatPick, setSeatPick] = React.useState({});
      const [busy, setBusy] = React.useState(false);
      const [note, setNote] = React.useState(null);
      const [treeOpen, setTreeOpen] = React.useState({});

      React.useEffect(() => {
        let alive = true;
        call('progress', {}).then((v) => { if (alive) { setSnap(v); setErr(null); } })
          .catch((e) => { if (alive) { setErr(e.message); report('progress:fail', e.message); } });
        call('board', { work }).then((v) => { if (alive) setBoard(v); }).catch(() => { /* 任务看板缺失不阻塞五区 */ });
        callRoleflow('overview', {}).then((v) => { if (alive) setDecisions(v); }).catch(() => { /* 决策队列缺失不阻塞 */ });
        call('seats-detail', { work }).then((v) => { if (alive) setSeats((v && v.seats) || []); }).catch(() => { /* 席位清单缺失不阻塞 */ });
        return () => { alive = false; };
      }, [work, props.tick]);

      // 轮询 60s（宿主侧也有 60s 缓存），浮层关闭暂停
      React.useEffect(() => {
        if (!active) return undefined;
        const id = setInterval(() => {
          call('progress', {}).then((v) => setSnap(v)).catch(() => { /* 轮询失败静默 */ });
          call('board', { work }).then((v) => setBoard(v)).catch(() => { });
        }, 60000);
        return () => clearInterval(id);
      }, [work, active]);

      function actTask(op, task, seat) {
        if (busy) return;
        if (!operator.trim()) { toast(t('needOperator'), 'error'); return; }
        setBusy(true);
        call(op, {
          work, stage: task.stage, unit: task.unit == null ? null : task.unit,
          taskId: task.id, seat: seat || undefined, ...attributionOf(operator),
        }).then(() => { toast(`${op} · ${task.id}`, 'ok'); refresh(); })
          .catch((e) => { toast(`${op} · ${e.message}`, 'error'); report(`${op}:fail`, e.message); })
          .finally(() => setBusy(false));
      }

      function actDecision(routeName, body, okMsg) {
        if (busy) return;
        setBusy(true);
        callRoleflow(routeName, { ...webIdentity(), ...body }).then((v) => {
          setNote(null);
          if (routeName === 'reject' && v && v.followup && v.followup.ok === false) {
            setNote(`${t('degraded')}（${v.followup.reason || dash(v.followup.degraded)}）`);
          }
          toast(okMsg, 'ok');
          callRoleflow('overview', {}).then((d) => setDecisions(d)).catch(() => { });
          refresh();
        }).catch((e) => {
          setNote(decisionError(t, e));
          report(`roleflow:${routeName}:fail`, `${e.rule || ''} ${e.message}`);
        }).finally(() => setBusy(false));
      }

      if (err && !snap) return h('div', { className: `${NS}-view` }, h('h3', null, t('progressTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!snap) return h('div', { className: `${NS}-view` }, h('h3', null, t('progressTitle')), h('p', null, t('loading')));

      const badge = (text, cls) => h('span', { className: `${NS}-badge${cls ? ` ${cls}` : ''}` }, text);
      const ledgerEntries = (snap.ledger && snap.ledger.entries) || [];
      const goals = snap.goals || [];

      // ── 区1 · 总体进度
      const phaseLabel = { done: '已完成', active: '进行中', pending: '未开工', paused: '暂停' };
      const stLabel = { pending: '待办', running: '进行中', testable: '待测试', testing: '测试中', acceptance: '待验收', accepted: '已完成', done: '已完成', closed: '已完结', 'needs-human': '需人工' };
      const focus = ledgerEntries.length ? ledgerEntries[ledgerEntries.length - 1] : null;
      const goalCount = { active: 0, done: 0, paused: 0 };
      for (const g of goals) if (goalCount[g.status] !== undefined) goalCount[g.status]++;
      // 三级下钻树（阶段→子项→任务）；快照无 roadmapTree 时退回平面 chip（旧行为）
      const treeGroups = snap.roadmapTree || [];
      const toggleKey = (k) => setTreeOpen((prev) => ({ ...prev, [k]: !prev[k] }));
      const isTreeOpen = (k, def) => (k in treeOpen ? treeOpen[k] : !!def);
      const treeHtml = treeGroups.map((g) => {
        const gk = `p:${g.id}`;
        const gOpen = isTreeOpen(gk, true);
        return h('div', { key: g.id, className: `${NS}-treePhase` },
          h('div', { className: `${NS}-treeRow${gOpen ? ' is-open' : ''}`, onClick: () => toggleKey(gk) },
            h('span', { className: `${NS}-treeCaret` }, gOpen ? '▾' : '▸'),
            badge(`${g.id} ${g.name} · ${phaseLabel[g.status] || '?'}`),
            h('span', { className: `${NS}-treeCount` }, g.items && g.items.length ? `子项 ${g.doneItems}/${g.items.length} 完成` : '无 teamflow 记录')),
          gOpen ? h('div', { className: `${NS}-treeKids` },
            (g.items && g.items.length) ? g.items.map((it) => {
              const ik = `r:${it.reqId}`;
              const hasKids = !!(it.tasks && it.tasks.length);
              const iOpen = isTreeOpen(ik, false);
              return h('div', { key: it.reqId, className: `${NS}-treeItem` },
                h('div', { className: `${NS}-treeRow lv2${iOpen && hasKids ? ' is-open' : ''}`, onClick: hasKids ? () => toggleKey(ik) : undefined, style: hasKids ? undefined : { cursor: 'default' } },
                  h('span', { className: `${NS}-treeCaret` }, hasKids ? (iOpen ? '▾' : '▸') : ''),
                  h('span', { className: `${NS}-treeTitle`, title: it.title }, `${it.reqId} ${it.title}`),
                  badge(stLabel[it.status] || it.status || '?'),
                  h('span', { className: `${NS}-treeCount` }, it.total ? `任务 ${it.done}/${it.total}` : (it.source ? '' : '无任务'))),
                hasKids && iOpen ? h('div', { className: `${NS}-treeTasks` },
                  (it.tasks || []).map((tk) => h('div', { key: tk.id, className: `${NS}-treeTask${tk.type === 'subtask' ? ' is-sub' : ''}`, title: `${tk.id} ${tk.title}` },
                    `${tk.type === 'subtask' ? '└ ' : ''}${tk.id} ${tk.title} · ${stLabel[tk.status] || tk.status}`))) : null,
                !hasKids && it.source ? h('div', { className: `${NS}-treeSource` }, it.source) : null);
            }) : h('p', { className: `${NS}-empty` }, '本阶段无子项记录（计划在台账／目标树里，见出处）')) : null);
      });
      const zone1 = h('section', { className: `${NS}-card` },
        h('h4', null, t('pZ1')),
        treeGroups.length
          ? h('div', { className: `${NS}-tree` }, treeHtml)
          : h('div', { className: `${NS}-track` }, (snap.roadmap || []).map((p) => badge(`${p.id} ${p.name} · ${phaseLabel[p.status] || '?'}`))),
        focus ? h('p', { className: `${NS}-muted` }, `${t('pFocus')}（${focus.date}）：${focus.title}`) : null,
        h('p', { className: `${NS}-muted` }, `${t('pGoals')}: active ${goalCount.active} · done ${goalCount.done} · paused ${goalCount.paused}（共 ${goals.length} 张）。${t('pRoadmapNote')}`));

      // ── 区2 · 三线流水线
      const lineLabel = { novel: '网文线', video: '视频线' };
      const lineBlock = (line) => {
        const p = (snap.pipelines || []).find((x) => x.line === line);
        if (!p) return h('p', { key: line, className: `${NS}-muted` }, `${lineLabel[line]}: 无登记作品`);
        return h('div', { key: line, style: { marginBottom: '6px' } },
          h('div', null, h('b', null, `${lineLabel[line]} · ${p.id}`), h('span', { className: `${NS}-muted` }, `（当前段：${dash(p.stage)}）`)),
          h('div', { className: `${NS}-track` }, (p.stages || []).map((s) => h('span', {
            key: s.stage,
            className: `${NS}-stagechip${s.state === 'done' ? ' is-done' : ''}${s.state === 'current' ? ' is-current' : ''}${s.humanRequired ? ' is-gate' : ''}`,
            title: s.inputs.filter((i) => !i.ok).map((i) => `${t('focusMissing')}: ${i.pat}`).join('；') || undefined,
          }, `${s.stage}${s.humanRequired ? '🔒' : ''}`))));
      };
      const openHandoffs = ((snap.company && snap.company.handoffs) || []).filter((x) => !x.completedAt);
      const stuckSeats = ((snap.company && snap.company.seats) || []).filter((s) => (s.status && s.status !== 'idle') || s.stuckAtGate);
      const zone2 = h('section', { className: `${NS}-card` },
        h('h4', null, t('pZ2')),
        lineBlock('novel'),
        lineBlock('video'),
        h('p', { className: `${NS}-muted` }, t('pManga')),
        openHandoffs.length
          ? h('p', null, `${t('handoffs')}: ${openHandoffs.map((x) => `${x.to}·${x.work}·${x.stage}${x.gate ? `(闸${x.gate})` : ''}`).join('；')}`)
          : h('p', { className: `${NS}-muted` }, t('pNoHandoff')),
        stuckSeats.length
          ? h('p', null, `${t('pStuck')}: ${stuckSeats.map((s) => `${s.name}(${s.slug})·${s.currentWork || '—'}${s.stuckAtGate ? `·闸${s.stuckAtGate}` : ''}·${s.status}`).join('；')}`)
          : null);

      // ── 区3 · 任务看板（公司阶段任务＝可认卡；teamflow＝只读）
      const columns = (board && board.columns) || { todo: [], claimed: [], done: [] };
      const col = (title, key, list) => h('div', { key, className: `${NS}-board-col` },
        h('h4', null, `${title} (${(list || []).length})`),
        (list || []).length === 0
          ? h('p', { className: `${NS}-muted` }, t('noTasks'))
          : list.map((task) => h('article', { key: task.id, className: `${NS}-card is-${task.status}` },
            h('b', null, task.title || task.id),
            h('span', { className: `${NS}-muted` }, `${dash(task.stage)}${task.unit ? ` · ${t('unit')}=${dash(task.unit)}` : ''} · ${dash(task.seat)}`),
            key === 'todo'
              ? h('div', { className: `${NS}-form` },
                h('select', {
                  className: `${NS}-input`, value: seatPick[task.id] || '',
                  onChange: (e) => setSeatPick({ ...seatPick, [task.id]: e.target.value }),
                }, h('option', { value: '' }, t('seatPh')), seats.map((s) => h('option', { key: s.slug, value: s.slug }, `${s.name} (${s.slug})`))),
                h('div', { className: `${NS}-actions` },
                  h('button', { disabled: busy, onClick: () => actTask('board/claim', task, seatPick[task.id] || null) }, t('claim')),
                  h('button', { disabled: busy || !seatPick[task.id], onClick: () => actTask('board/assign', task, seatPick[task.id]) }, t('assign'))))
              : null,
            key === 'claimed'
              ? h('button', { disabled: busy, onClick: () => actTask('board/done', task, task.seat) }, t('done'))
              : null)));
      const tfMain = ((snap.teamflow && snap.teamflow.tasks) || []).filter((x) => x.type !== 'subtask');
      const tfBugs = (snap.teamflow && snap.teamflow.bugs) || [];
      const tfReqs = (snap.teamflow && snap.teamflow.reqs) || [];
      // teamflow 分派状态：devAssign/qaAssign/acceptBy 为会话 id（逗号分隔＝多人）；空＝未分派
      const tfAssign = (x) => {
        const parts = [];
        if (x.devAssign) parts.push(`dev=${x.devAssign}`);
        if (x.qaAssign) parts.push(`qa=${x.qaAssign}`);
        if (x.acceptBy) parts.push(`收=${x.acceptBy}`);
        return parts.length ? ` · ${parts.join(' ')}` : '';
      };
      const zone3 = h('section', { className: `${NS}-card` },
        h('h4', null, t('pZ3')),
        h('div', { className: `${NS}-board` },
          col(t('colTodo'), 'todo', columns.todo),
          col(t('colClaimed'), 'claimed', columns.claimed),
          col(t('colDone'), 'done', columns.done)),
        h('h4', { style: { marginTop: '10px' } }, t('pTfBoard')),
        h('div', { className: `${NS}-track` },
          tfReqs.map((r) => badge(`${r.id} ${r.status}`)),
          tfMain.map((x) => badge(`${x.id} ${x.status}${tfAssign(x)}`)),
          tfBugs.map((x) => badge(`${x.id} bug:${x.status}${tfAssign(x)}`))));

      // ── 区4 · 等待与阻塞（决策批准/打回＝roleflow 身份闸）
      const pending = (decisions && decisions.pending) || [];
      const zone4 = h('section', { className: `${NS}-card` },
        h('h4', null, t('pZ4')),
        h('h5', null, t('pPending')),
        note ? h('p', { className: `${NS}-warn` }, note) : null,
        decisions === null
          ? h('p', { className: `${NS}-muted` }, t('loading'))
          : pending.length === 0
            ? h('p', { className: `${NS}-empty` }, t('noPending'))
            : h('div', { className: `${NS}-card-grid` }, pending.map((d) => {
              const id = d.id || d.decisionId;
              return h('article', { key: id, className: `${NS}-card` },
                h('div', { className: `${NS}-card-head` },
                  h('b', null, id),
                  h('span', { className: `${NS}-badge` }, `${t('to')}: ${dash(d.to)}`),
                  h('span', { className: `${NS}-muted` }, `${t('round')}: ${dash(d.round)}`)),
                d.reason ? h('p', null, dash(d.reason)) : null,
                h('p', { className: `${NS}-muted` }, `${t('askedBy')}: ${dash(d.askedFill && (d.askedFill.humanId || d.askedFill.id))}`),
                h('div', { className: `${NS}-actions` },
                  h('button', { className: `${NS}-primary`, disabled: busy, onClick: () => actDecision('commit', { decisionId: id }, `${t('approve')} · ${id}`) }, t('approve')),
                  h('button', {
                    disabled: busy,
                    onClick: () => {
                      const feedback = typeof window !== 'undefined' && window.prompt ? window.prompt(t('rejectFeedback'), '') : null;
                      if (feedback === null) return;
                      if (!feedback.trim()) { toast(t('rejectFeedback'), 'error'); return; }
                      actDecision('reject', { decisionId: id, feedback: feedback.trim() }, `${t('reject')} · ${id}`);
                    },
                  }, t('reject'))));
            })),
        h('p', { className: `${NS}-muted` }, t('pMore')),
        h('h5', null, t('pGates')),
        (snap.gateRows || []).length === 0
          ? h('p', { className: `${NS}-muted` }, t('noGates'))
          : (snap.gateRows || []).map((g) => h('p', { key: `${g.work}-${g.stage}`, style: { margin: '4px 0' } },
            h('b', null, g.work), ` · ${g.stage}${g.gate ? ` (${g.gate})` : ''} `,
            g.missing.length ? h('span', { className: `${NS}-warn` }, `${t('focusMissing')}: ${g.missing.join(', ')}`) : h('span', { className: `${NS}-ok` }, t('pGatesOk')),
            g.note ? h('span', { className: `${NS}-muted` }, ` — ${g.note}`) : null)),
        h('h5', null, t('pWaiting')),
        (snap.waiting || []).length === 0
          ? h('p', { className: `${NS}-muted` }, t('pNoWaiting'))
          : (snap.waiting || []).map((it, i) => h('p', { key: i, style: { margin: '4px 0' } }, `⏳ ${it.what} (${it.waiter}${it.since ? ` · ${it.since}` : ''} · ${it.from})`)));

      // ── 区5 · 活动流＋健康度
      const health = snap.health || {};
      const tests = health.tests || {};
      const gitInfo = health.git || {};
      const ledgerInfo = health.ledger || {};
      const testText = tests.skipped ? '测试未跑'
        : tests.fail ? `⚠ 测试 ${tests.pass}/${tests.tests} 过`
        : `✓ 测试 ${tests.pass}/${tests.tests} 全绿`;
      const gitText = gitInfo.ahead === null ? 'git 不可读'
        : `${gitInfo.dirty ? `⚠ 工作区脏 (${gitInfo.dirty} 处)` : '✓ 工作区干净'} · ahead ${gitInfo.ahead}${gitInfo.behind ? ` · behind ${gitInfo.behind}` : ''}`;
      const ledgerText = ledgerInfo.revision === null ? '台账不可读'
        : `台账 rev${ledgerInfo.revision} · ${ledgerInfo.lineCount} 行${ledgerInfo.lineCount >= 280 ? ' ⚠ 近上限' : ''}`;
      const events = [];
      for (const s of ((snap.company && snap.company.stageLog) || []).slice(0, 8)) {
        events.push(`📌 ${s.work} · ${s.event}${s.seat ? ` · ${s.seat}` : ''}${s.reason ? ` · ${String(s.reason).slice(0, 60)}` : ''}${s.at ? ` (${String(s.at).slice(0, 16).replace('T', ' ')})` : ''}`);
      }
      for (const c of (gitInfo.commits || []).slice(0, 6)) events.push(`⚙ ${c.hash} ${c.subject} (${c.date})`);
      for (const e of ledgerEntries.slice(-4)) events.push(`📒 ${e.date} [${e.tag}] ${e.title}`);
      const zone5 = h('section', { className: `${NS}-card` },
        h('h4', null, t('pZ5')),
        h('div', { className: `${NS}-track` },
          badge(testText), badge(gitText), badge(ledgerText),
          badge(`${t('handoffs')}: open ${openHandoffs.length}`),
          badge(`${t('pWaitingShort')}: ${(snap.waiting || []).length}`)),
        h('div', { className: `${NS}-list` }, events.map((e, i) => h('span', { key: i }, e))));

      return h('div', { className: `${NS}-view` },
        h('h3', null, t('progressTitle')),
        h('p', { className: `${NS}-muted` }, `${t('source')}: POST /progress · POST /board|board/claim|assign|done · POST /api/roleflow/* · ${dash(snap.generatedAt)}`),
        zone1, zone2, zone3, zone4, zone5);
    }

    // ─────────────────────────────────────────────────────────────────────
    // 漫画工作台（C 线）：一页五区（PLAN §三骨架）。与进度看板（A 版）的差别
    // 只在两处——区2 阶段序＝漫画十段（LINE_STAGES.comic 为准，快照缺失时走
    // 兜底常量）；区3＝13 席在岗名册（显式 slug 对照运行态，缺席显「未落盘」）。
    // 区1/4/5 为共用层（PLAN §九），与 A 版同口径、全局不过滤。零新路由：
    // 数据全部来自 POST /progress 快照＋roleflow overview（60s 轮询同 A 版）。
    // ─────────────────────────────────────────────────────────────────────

    // 漫画线 13 席（P1.5-③；panel-artist/letterer 为新席，落盘前显「未落盘」）
    const COMIC_SEATS = [
      'bible-keeper', 'illustrator', 'asset-librarian', 'art-director',
      'screen-writer', 'generation-operator', 'reviewer', 'continuity-editor',
      'cover-designer', 'post-editor', 'publisher-tool',
      'panel-artist', 'letterer',
    ];
    const COMIC_NEW_SEATS = new Set(['panel-artist', 'letterer']);
    // 过渡兜底：LINE_STAGES.comic 未随快照下发时用（P1.5-① 已落盘 lib/tools.js，
    // 正常路径应读到权威序；此处只防旧快照/旧缓存）
    const COMIC_STAGES_FALLBACK = ['brief', 'bible', 'assets', 'script', 'storyboard', 'generating', 'lettering', 'qc', 'post', 'publish'];

    function ComicWorkbenchView(props) {
      const { t, work, operator, refresh, toast, active } = props;
      const [snap, setSnap] = React.useState(null);
      const [decisions, setDecisions] = React.useState(null);
      const [err, setErr] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [note, setNote] = React.useState(null);

      React.useEffect(() => {
        let alive = true;
        call('progress', {}).then((v) => { if (alive) { setSnap(v); setErr(null); } })
          .catch((e) => { if (alive) { setErr(e.message); report('progress:fail', e.message); } });
        callRoleflow('overview', {}).then((v) => { if (alive) setDecisions(v); }).catch(() => { /* 决策队列缺失不阻塞 */ });
        return () => { alive = false; };
      }, [props.tick]);

      // 轮询 60s（宿主侧也有 60s 缓存），浮层关闭暂停
      React.useEffect(() => {
        if (!active) return undefined;
        const id = setInterval(() => {
          call('progress', {}).then((v) => setSnap(v)).catch(() => { /* 轮询失败静默 */ });
        }, 60000);
        return () => clearInterval(id);
      }, [active]);

      function actDecision(routeName, body, okMsg) {
        if (busy) return;
        setBusy(true);
        callRoleflow(routeName, { ...webIdentity(), ...body }).then((v) => {
          setNote(null);
          if (routeName === 'reject' && v && v.followup && v.followup.ok === false) {
            setNote(`${t('degraded')}（${v.followup.reason || dash(v.followup.degraded)}）`);
          }
          toast(okMsg, 'ok');
          callRoleflow('overview', {}).then((d) => setDecisions(d)).catch(() => { });
          refresh();
        }).catch((e) => {
          setNote(decisionError(t, e));
          report(`roleflow:${routeName}:fail`, `${e.rule || ''} ${e.message}`);
        }).finally(() => setBusy(false));
      }

      if (err && !snap) return h('div', { className: `${NS}-view` }, h('h3', null, t('comicTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!snap) return h('div', { className: `${NS}-view` }, h('h3', null, t('comicTitle')), h('p', null, t('loading')));

      const badge = (text, cls) => h('span', { className: `${NS}-badge${cls ? ` ${cls}` : ''}` }, text);
      const ledgerEntries = (snap.ledger && snap.ledger.entries) || [];
      const comicPipes = (snap.pipelines || []).filter((x) => x.line === 'comic');
      const pending = (decisions && decisions.pending) || [];

      // ── 区1 · 今日焦点（共用层：焦点＋comic 当前段＋待拍板数）
      const focus = ledgerEntries.length ? ledgerEntries[ledgerEntries.length - 1] : null;
      const zone1 = h('section', { className: `${NS}-card` },
        h('h4', null, t('cZ1')),
        focus ? h('p', { className: `${NS}-muted` }, `${t('pFocus')}（${focus.date}）：${focus.title}`) : null,
        comicPipes.length
          ? h('p', null, comicPipes.map((p) => `漫画线 · ${p.id}（当前段：${dash(p.stage)}）`).join('；'))
          : h('p', { className: `${NS}-muted` }, t('cNoComicWork')),
        h('p', { className: `${NS}-muted` }, `${t('pendingCount')}: ${pending.length}`));

      // ── 区2 · 任务拆解树（漫画十段；阶段序以 LINE_STAGES.comic 为准）
      const comicStages = (snap.company && snap.company.LINE_STAGES && snap.company.LINE_STAGES.comic) || COMIC_STAGES_FALLBACK;
      const comicFunnel = (p) => {
        const byName = {};
        for (const s of (p.stages || [])) byName[s.stage] = s;
        return h('div', { key: p.id, style: { marginBottom: '6px' } },
          h('div', null, h('b', null, `漫画线 · ${p.id}`), h('span', { className: `${NS}-muted` }, `（当前段：${dash(p.stage)}）`)),
          h('div', { className: `${NS}-track` }, comicStages.map((name) => {
            const s = byName[name];
            return h('span', {
              key: name,
              className: `${NS}-stagechip${s && s.state === 'done' ? ' is-done' : ''}${s && s.state === 'current' ? ' is-current' : ''}${s && s.humanRequired ? ' is-gate' : ''}`,
              title: s ? ((s.inputs || []).filter((i) => !i.ok).map((i) => `${t('focusMissing')}: ${i.pat}`).join('；') || undefined) : undefined,
            }, `${name}${s && s.humanRequired ? '🔒' : ''}`);
          })));
      };
      const zone2 = h('section', { className: `${NS}-card` },
        h('h4', null, t('cZ2')),
        comicPipes.length
          ? comicPipes.map((p) => comicFunnel(p))
          : h('div', { className: `${NS}-track` }, comicStages.map((name) => badge(name))),
        h('p', { className: `${NS}-muted` }, t('cStageOrderNote')));

      // ── 区3 · 岗位席（13 席名册；运行态对照 snap.company.seats，缺席显「未落盘」）
      const seatBySlug = {};
      for (const s of ((snap.company && snap.company.seats) || [])) seatBySlug[s.slug] = s;
      const zone3 = h('section', { className: `${NS}-card` },
        h('h4', null, t('cZ3')),
        h('div', { className: `${NS}-card-grid` }, COMIC_SEATS.map((slug) => {
          const s = seatBySlug[slug];
          return h('article', { key: slug, className: `${NS}-card` },
            h('div', { className: `${NS}-card-head` },
              h('b', null, slug),
              s ? badge(s.status || 'idle') : badge(t('cSeatMissing')),
              COMIC_NEW_SEATS.has(slug) ? badge(t('cSeatNew')) : null),
            s
              ? h('p', { className: `${NS}-muted` }, `${dash(s.name)} · ${dash(s.stage)}${s.currentWork ? ` · ${s.currentWork}` : ''}${s.stuckAtGate ? ` · 闸${s.stuckAtGate}` : ''}`)
              : h('p', { className: `${NS}-muted` }, `seats/${slug}.json`));
        })));

      // ── 区4 · 拍板台（共用层：全局 pending 决策＋闸门对照＋等待清单，身份闸同 A 版）
      const zone4 = h('section', { className: `${NS}-card` },
        h('h4', null, t('cZ4')),
        h('h5', null, t('pPending')),
        note ? h('p', { className: `${NS}-warn` }, note) : null,
        decisions === null
          ? h('p', { className: `${NS}-muted` }, t('loading'))
          : pending.length === 0
            ? h('p', { className: `${NS}-empty` }, t('noPending'))
            : h('div', { className: `${NS}-card-grid` }, pending.map((d) => {
              const id = d.id || d.decisionId;
              return h('article', { key: id, className: `${NS}-card` },
                h('div', { className: `${NS}-card-head` },
                  h('b', null, id),
                  h('span', { className: `${NS}-badge` }, `${t('to')}: ${dash(d.to)}`),
                  h('span', { className: `${NS}-muted` }, `${t('round')}: ${dash(d.round)}`)),
                d.reason ? h('p', null, dash(d.reason)) : null,
                h('p', { className: `${NS}-muted` }, `${t('askedBy')}: ${dash(d.askedFill && (d.askedFill.humanId || d.askedFill.id))}`),
                h('div', { className: `${NS}-actions` },
                  h('button', { className: `${NS}-primary`, disabled: busy, onClick: () => actDecision('commit', { decisionId: id }, `${t('approve')} · ${id}`) }, t('approve')),
                  h('button', {
                    disabled: busy,
                    onClick: () => {
                      const feedback = typeof window !== 'undefined' && window.prompt ? window.prompt(t('rejectFeedback'), '') : null;
                      if (feedback === null) return;
                      if (!feedback.trim()) { toast(t('rejectFeedback'), 'error'); return; }
                      actDecision('reject', { decisionId: id, feedback: feedback.trim() }, `${t('reject')} · ${id}`);
                    },
                  }, t('reject'))));
            })),
        h('p', { className: `${NS}-muted` }, t('pMore')),
        h('h5', null, t('pGates')),
        (snap.gateRows || []).length === 0
          ? h('p', { className: `${NS}-muted` }, t('noGates'))
          : (snap.gateRows || []).map((g) => h('p', { key: `${g.work}-${g.stage}`, style: { margin: '4px 0' } },
            h('b', null, g.work), ` · ${g.stage}${g.gate ? ` (${g.gate})` : ''} `,
            g.missing.length ? h('span', { className: `${NS}-warn` }, `${t('focusMissing')}: ${g.missing.join(', ')}`) : h('span', { className: `${NS}-ok` }, t('pGatesOk')),
            g.note ? h('span', { className: `${NS}-muted` }, ` — ${g.note}`) : null)),
        h('h5', null, t('pWaiting')),
        (snap.waiting || []).length === 0
          ? h('p', { className: `${NS}-muted` }, t('pNoWaiting'))
          : (snap.waiting || []).map((it, i) => h('p', { key: i, style: { margin: '4px 0' } }, `⏳ ${it.what} (${it.waiter}${it.since ? ` · ${it.since}` : ''} · ${it.from})`)));

      // ── 区5 · 沟通流（共用层：stageLog 事件＋git/台账健康＋handoffs）
      const health = snap.health || {};
      const tests = health.tests || {};
      const gitInfo = health.git || {};
      const ledgerInfo = health.ledger || {};
      const testText = tests.skipped ? '测试未跑'
        : tests.fail ? `⚠ 测试 ${tests.pass}/${tests.tests} 过`
        : `✓ 测试 ${tests.pass}/${tests.tests} 全绿`;
      const gitText = gitInfo.ahead === null ? 'git 不可读'
        : `${gitInfo.dirty ? `⚠ 工作区脏 (${gitInfo.dirty} 处)` : '✓ 工作区干净'} · ahead ${gitInfo.ahead}${gitInfo.behind ? ` · behind ${gitInfo.behind}` : ''}`;
      const ledgerText = ledgerInfo.revision === null ? '台账不可读'
        : `台账 rev${ledgerInfo.revision} · ${ledgerInfo.lineCount} 行${ledgerInfo.lineCount >= 280 ? ' ⚠ 近上限' : ''}`;
      const events = [];
      for (const s of ((snap.company && snap.company.stageLog) || []).slice(0, 8)) {
        events.push(`📌 ${s.work} · ${s.event}${s.seat ? ` · ${s.seat}` : ''}${s.reason ? ` · ${String(s.reason).slice(0, 60)}` : ''}${s.at ? ` (${String(s.at).slice(0, 16).replace('T', ' ')})` : ''}`);
      }
      for (const c of (gitInfo.commits || []).slice(0, 6)) events.push(`⚙ ${c.hash} ${c.subject} (${c.date})`);
      for (const e of ledgerEntries.slice(-4)) events.push(`📒 ${e.date} [${e.tag}] ${e.title}`);
      const openHandoffs = ((snap.company && snap.company.handoffs) || []).filter((x) => !x.completedAt);
      const zone5 = h('section', { className: `${NS}-card` },
        h('h4', null, t('cZ5')),
        h('div', { className: `${NS}-track` },
          badge(testText), badge(gitText), badge(ledgerText),
          badge(`${t('handoffs')}: open ${openHandoffs.length}`),
          badge(`${t('pWaitingShort')}: ${(snap.waiting || []).length}`)),
        h('div', { className: `${NS}-list` }, events.map((e, i) => h('span', { key: i }, e))));

      return h('div', { className: `${NS}-view` },
        h('h3', null, t('comicTitle')),
        h('p', { className: `${NS}-muted` }, `${t('source')}: POST /progress · POST /api/roleflow/* · ${dash(snap.generatedAt)}`),
        zone1, zone2, zone3, zone4, zone5);
    }

    // ─────────────────────────────────────────────────────────────────────
    // M7 岗位工作台（seats-detail；seats.js 升级——DESIGN D6 不保留两套）
    // ─────────────────────────────────────────────────────────────────────

    function SeatsWorkbenchView(props) {
      const { t, work } = props;
      const [data, setData] = React.useState(null);
      const [err, setErr] = React.useState(null);

      React.useEffect(() => {
        let alive = true;
        call('seats-detail', { work }).then((v) => { if (alive) { setData(v); setErr(null); } })
          .catch((e) => { if (alive) { setErr(e.message); report('seats-detail:fail', e.message); } });
        return () => { alive = false; };
      }, [work, props.tick]);

      if (err) return h('div', { className: `${NS}-view` }, h('h3', null, t('seatsTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!data) return h('div', { className: `${NS}-view` }, h('h3', null, t('seatsTitle')), h('p', null, t('loading')));

      const seats = data.seats || [];
      return h('div', { className: `${NS}-view` },
        h('h3', null, t('seatsTitle')),
        (data.seatLoadErrors || []).length
          ? h('p', { className: `${NS}-warn` }, dash(data.seatLoadErrors)) : null,
        seats.length === 0
          ? h('p', { className: `${NS}-empty` }, t('noSeats'))
          : h('div', { className: `${NS}-card-grid` }, seats.map((s) => {
            const sc = writeScope(s);
            return h('article', { key: s.slug, className: `${NS}-card is-${s.status || 'idle'}` },
              h('div', { className: `${NS}-card-head` },
                h('b', null, `${s.name || s.slug} · ${s.slug}`),
                h('span', { className: `${NS}-pill is-${s.status || 'idle'}` }, dash(s.status)),
                s.onDemand ? h('span', { className: `${NS}-badge` }, t('onDemand')) : null),
              h('span', { className: `${NS}-muted` }, `${dash(s.kind)} · ${dash(s.stage)}`),
              h('span', { className: `${NS}-muted`, title: sc.paths.join('\n') }, waLabel(t, sc)),
              (s.problems || []).length
                ? h('p', { className: `${NS}-warn` }, `${t('problems')}: ${s.problems.join('; ')}`) : null,
              h('p', null, `${t('queue')} (${(s.tasks || []).length}): ${dash((s.tasks || []).map((x) => x.title || x.id).join(', '))}`),
              h('p', null, `${t('handoffs')} (${(s.handoffs || []).length}): ${dash((s.handoffs || []).map((x) => `${x.stage}:${x.status}`).join(', '))}`));
          })));
    }

    // ─────────────────────────────────────────────────────────────────────
    // M8 内部讨论（discussions*；结论可转决策（落台账）或任务）
    // ─────────────────────────────────────────────────────────────────────

    function DiscussView(props) {
      const { t, work, operator, refresh, toast } = props;
      const [data, setData] = React.useState(null);
      const [err, setErr] = React.useState(null);
      const [openId, setOpenId] = React.useState(null);
      const [form, setForm] = React.useState({ topic: '', seats: '' });
      const [reply, setReply] = React.useState({ seat: '', text: '' });
      const [conclusion, setConclusion] = React.useState({ text: '', to: 'decision' });
      const [busy, setBusy] = React.useState(false);
      const [timeline, setTimeline] = React.useState(null);

      React.useEffect(() => {
        let alive = true;
        call('discussions', { work }).then((v) => { if (alive) { setData(v); setErr(null); } })
          .catch((e) => { if (alive) { setErr(e.message); report('discussions:fail', e.message); } });
        // 创作时间线：stage_log 台账（决策/派单/闸口）——次要数据，取数失败不阻塞讨论区
        call('log', { work }).then((v) => { if (alive) setTimeline((v && v.rows) || []); })
          .catch(() => { if (alive) setTimeline([]); });
        return () => { alive = false; };
      }, [work, props.tick]);

      function run(op, body, okMsg) {
        if (busy) return;
        setBusy(true);
        call(op, body).then(() => { toast(okMsg, 'ok'); refresh(); })
          .catch((e) => { toast(`${op} · ${e.message}`, 'error'); report(`${op}:fail`, e.message); })
          .finally(() => setBusy(false));
      }

      if (err) return h('div', { className: `${NS}-view` }, h('h3', null, t('discussTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!data) return h('div', { className: `${NS}-view` }, h('h3', null, t('discussTitle')), h('p', null, t('loading')));

      const discussions = data.discussions || [];
      const open = discussions.find((d) => d.id === openId) || null;
      const tlRows = (timeline || []).slice(-30).reverse();
      const tlText = (r) => '📌 ' + (r.event || '?') + (r.seat ? ' · ' + r.seat : '') + (r.unit ? ' · ' + r.unit : '') + (r.reason ? ' · ' + String(r.reason).slice(0, 60) : '') + (r.at ? ' (' + String(r.at).slice(0, 16).replace('T', ' ') + ')' : '');
      const timelineBody = timeline === null
        ? h('p', { className: `${NS}-muted` }, t('loading'))
        : tlRows.length === 0
          ? h('p', { className: `${NS}-empty` }, t('noTimeline'))
          : h('div', { className: `${NS}-list` }, tlRows.map((r, i) => h('span', { key: r.id || i }, tlText(r))));
      return h('div', { className: `${NS}-view` },
        h('h3', null, t('discussTitle')),
        discussions.length === 0
          ? h('p', { className: `${NS}-empty` }, t('noDiscussions'))
          : h('ul', { className: `${NS}-list` }, discussions.map((d) => h('li', { key: d.id },
            h('button', { className: `${NS}-link`, onClick: () => setOpenId(openId === d.id ? null : d.id) },
              `${d.topic || d.id}`),
            h('span', { className: `${NS}-muted` }, ` · ${t('msgCount')}: ${dash(d.msgCount)}`),
            d.conclusion
              ? h('span', { className: `${NS}-badge` }, `${t('concluded')} → ${dash(d.conclusionTo || conclusion.to)}`)
              : null))),
        open
          ? h('div', { className: `${NS}-card` },
            h('h4', null, open.topic || open.id),
            h('ul', { className: `${NS}-list` }, (open.messages || []).map((m, i) => h('li', { key: m.id || i },
              h('b', null, dash(m.seat || m.from)), ': ', m.text || m.body || ''))),
            open.conclusion
              ? h('p', { className: `${NS}-ok` }, `${t('conclude')}: ${open.conclusion}`)
              : h('div', { className: `${NS}-form` },
                h('input', { className: `${NS}-input`, placeholder: t('conclusionPh'), value: conclusion.text, onChange: (e) => setConclusion({ ...conclusion, text: e.target.value }) }),
                h('select', { className: `${NS}-input`, value: conclusion.to, onChange: (e) => setConclusion({ ...conclusion, to: e.target.value }) },
                  h('option', { value: 'decision' }, t('toDecision')),
                  h('option', { value: 'task' }, t('toTask'))),
                h('button', {
                  className: `${NS}-primary`, disabled: busy,
                  onClick: () => {
                    if (conclusion.to === 'decision' && !operator.trim()) { toast(t('needOperator'), 'error'); return; }
                    const body = { id: open.id, conclusion: conclusion.text };
                    if (conclusion.to === 'decision') Object.assign(body, attributionOf(operator));
                    run('discussions/conclude', body, t('conclude'));
                  },
                }, t('conclude')),
                h('div', { className: `${NS}-form` },
                  h('input', { className: `${NS}-input`, placeholder: 'seat', value: reply.seat, onChange: (e) => setReply({ ...reply, seat: e.target.value }) }),
                  h('input', { className: `${NS}-input`, placeholder: t('replyPh'), value: reply.text, onChange: (e) => setReply({ ...reply, text: e.target.value }) }),
                  h('button', {
                    disabled: busy || !reply.text.trim(),
                    onClick: () => { run('discussions/reply', { id: open.id, seat: reply.seat, text: reply.text }, t('reply')); setReply({ ...reply, text: '' }); },
                  }, t('reply')))))
          : null,
        h('div', { className: `${NS}-form` },
          h('input', { className: `${NS}-input`, placeholder: t('discTopic'), value: form.topic, onChange: (e) => setForm({ ...form, topic: e.target.value }) }),
          h('input', { className: `${NS}-input`, placeholder: t('discSeats'), value: form.seats, onChange: (e) => setForm({ ...form, seats: e.target.value }) }),
          h('button', {
            className: `${NS}-primary`, disabled: busy,
            onClick: () => run('discussions/create', {
              work, topic: form.topic,
              seats: form.seats.split(/[,，]/).map((s) => s.trim()).filter(Boolean),
            }, t('createDisc')),
          }, t('newDiscussion'))),
        h('section', { className: `${NS}-card`, style: { marginTop: '14px' } },
          h('h4', null, t('timelineTitle')),
          timelineBody));
    }

    // ─────────────────────────────────────────────────────────────────────
    // M9 拍板台（/api/roleflow/overview + commit/reject/revise/close/inbox；
    // M4 身份闸：解析不到→identity_unavailable 诚实报错，绝不代批）
    // ─────────────────────────────────────────────────────────────────────

    function decisionError(t, err) {
      const rule = err && err.rule;
      if (rule === 'not_asked') return t('ruleNotAsked');
      if (rule === 'identity_unavailable' || rule === 'not_bound') return `${t('ruleIdentity')}（${rule}）`;
      if (rule === 'decision_not_found') return `${err.message || 'decision_not_found'}`;
      return err.message || String(err);
    }

    function DecisionView(props) {
      const { t, refresh, toast, active } = props;
      const [data, setData] = React.useState(null);
      const [inbox, setInbox] = React.useState(null);
      const [err, setErr] = React.useState(null);
      const [note, setNote] = React.useState(null);
      const [busy, setBusy] = React.useState(false);

      const load = React.useCallback((force) => {
        let alive = true;
        callRoleflow('overview', {}).then((v) => { if (alive) { setData(v); setErr(null); } })
          .catch((e) => {
            if (!alive) return;
            setErr(decisionError(t, e));
            if (force) report('roleflow:overview:fail', e.message);
          });
        return () => { alive = false; };
      }, [t]);
      React.useEffect(load, [load, props.tick]);

      // 轮询：30s，随浮层关闭暂停
      React.useEffect(() => {
        if (!active) return undefined;
        const id = setInterval(() => { callRoleflow('overview', {}).then((v) => setData(v)).catch(() => {}); }, 30000);
        return () => clearInterval(id);
      }, [active]);

      function act(routeName, body, okMsg) {
        if (busy) return;
        setBusy(true);
        callRoleflow(routeName, { ...webIdentity(), ...body }).then((v) => {
          setNote(null);
          if (routeName === 'reject' && v && v.followup && v.followup.ok === false) {
            setNote(`${t('degraded')}（${v.followup.reason || dash(v.followup.degraded)}）`);
          }
          toast(okMsg, 'ok');
          refresh();
        }).catch((e) => {
          setNote(decisionError(t, e));
          report(`roleflow:${routeName}:fail`, `${e.rule || ''} ${e.message}`);
        }).finally(() => setBusy(false));
      }

      if (err && !data) return h('div', { className: `${NS}-view` }, h('h3', null, t('decisionTitle')), h('p', { className: `${NS}-error` }, `${t('error')}: ${err}`));
      if (!data) return h('div', { className: `${NS}-view` }, h('h3', null, t('decisionTitle')), h('p', null, t('loading')));

      const pending = data.pending || [];
      return h('div', { className: `${NS}-view` },
        h('h3', null, t('decisionTitle')),
        h('p', { className: `${NS}-muted` }, t('identityHint')),
        note ? h('p', { className: `${NS}-warn` }, note) : null,
        h('h4', null, `${t('pendingQueue')} (${pending.length})`),
        pending.length === 0
          ? h('p', { className: `${NS}-empty` }, t('noPending'))
          : h('div', { className: `${NS}-card-grid` }, pending.map((d) => {
            const id = d.id || d.decisionId;
            return h('article', { key: id, className: `${NS}-card` },
              h('div', { className: `${NS}-card-head` },
                h('b', null, id),
                h('span', { className: `${NS}-badge` }, `${t('to')}: ${dash(d.to)}`),
                h('span', { className: `${NS}-muted` }, `${t('round')}: ${dash(d.round)}`)),
              d.reason ? h('p', null, dash(d.reason)) : null,
              h('p', { className: `${NS}-muted` }, `${t('askedBy')}: ${dash(d.askedFill && (d.askedFill.humanId || d.askedFill.id))}`),
              h('div', { className: `${NS}-actions` },
                h('button', { className: `${NS}-primary`, disabled: busy, onClick: () => act('commit', { decisionId: id }, t('approve')) }, t('approve')),
                h('button', {
                  disabled: busy,
                  onClick: () => {
                    const feedback = typeof window !== 'undefined' && window.prompt ? window.prompt(t('rejectFeedback'), '') : null;
                    if (feedback === null) return;
                    if (!feedback.trim()) { toast(t('rejectFeedback'), 'error'); return; }
                    act('reject', { decisionId: id, feedback: feedback.trim() }, t('reject'));
                  },
                }, t('reject')),
                h('button', {
                  disabled: busy,
                  onClick: () => {
                    const to = typeof window !== 'undefined' && window.prompt ? window.prompt(t('reviseTo'), '') : null;
                    if (to === null) return;
                    const reason = typeof window !== 'undefined' && window.prompt ? window.prompt(t('reviseReason'), '') : '';
                    act('revise', { decisionId: id, to: to.trim() || undefined, reason: (reason || '').trim() || undefined }, t('revise'));
                  },
                }, t('revise')),
                h('button', {
                  disabled: busy,
                  onClick: () => {
                    const reason = typeof window !== 'undefined' && window.prompt ? window.prompt(t('closeReason'), '') : '';
                    if (reason === null) return;
                    act('close', { decisionId: id, reason: (reason || '').trim() || undefined }, t('closeD'));
                  },
                }, t('closeD'))));
          })),
        h('div', { className: `${NS}-actions` },
          h('button', {
            disabled: busy,
            onClick: () => {
              setBusy(true);
              callRoleflow('inbox', {}).then((v) => { setInbox(v.items || []); })
                .catch((e) => { setNote(decisionError(t, e)); })
                .finally(() => setBusy(false));
            },
          }, t('inbox')),
          inbox !== null
            ? h('span', { className: `${NS}-muted` }, inbox.length === 0 ? t('noInbox') : inbox.map((m) => `${dash(m.humanId || m.human)}:${dash(m.decisionId)}`).join(' · '))
            : null),
        h('p', { className: `${NS}-muted` }, `${t('source')}: POST /api/roleflow/overview|commit|reject|revise|close|inbox`));
    }

    // ─────────────────────────────────────────────────────────────────────
    // M10 章节写作环（直连 bridge RPC，五子页签；503/不可达只影响本模块）
    // ─────────────────────────────────────────────────────────────────────

    const STUDIO_TABS = [
      { id: 'pack', key: 'tabPack', actions: ['pack.preview', 'summary.get', 'summary.save', 'newchapter.setupDraft', 'newchapter.directions', 'newchapter.nextMoves'], writes: ['summary.save', 'newchapter.setupDraft'] },
      { id: 'board', key: 'tabBoard', actions: ['state', 'chapter.get', 'chapter.save', 'chapter.delete', 'newchapter.status', 'newchapter.brief', 'newchapter.draft'], writes: ['chapter.save', 'chapter.delete', 'newchapter.draft'] },
      { id: 'draft', key: 'tabDraft', actions: ['draft.read', 'draft.mark', 'draft.pick', 'draft.pickAll', 'draft.merge', 'draft.delete'], writes: ['draft.mark', 'draft.pick', 'draft.pickAll', 'draft.merge', 'draft.delete'] },
      { id: 'library', key: 'tabLibrary', actions: ['files.list', 'files.scan', 'files.dirs', 'file.read', 'file.save', 'file.classify', 'book.switch', 'work.create', 'work.init', 'setup.get', 'setup.save'], writes: ['file.save', 'file.classify', 'book.switch', 'work.create', 'work.init', 'setup.save'] },
      { id: 'health', key: 'tabHealth', actions: ['consistency.check', 'plot.analysis', 'people.index', 'people.suggestAliases'], writes: [] },
    ];

    function RpcRunner(props) {
      const { t, tab } = props;
      const [action, setAction] = React.useState(tab.actions[0]);
      const [params, setParams] = React.useState('{}');
      const [out, setOut] = React.useState(null);
      const [busy, setBusy] = React.useState(false);

      async function run() {
        if (busy) return;
        setBusy(true); setOut(null);
        try {
          let body = {};
          try { body = JSON.parse(params || '{}'); } catch (e) { throw new Error(`参数 JSON 不合法：${e.message}`); }
          const res = await studioCall(action, body);
          let after = null;
          // 写后读带 force:true（novel-workbench state 有 30s 服务端缓存——TECHNICAL §4.3）
          if (tab.writes.includes(action)) {
            try { after = await studioCall('state', { force: true }); } catch (e) { after = { probeError: e.message }; }
          }
          const warn = action === 'book.switch' && res && res.kind && res.kind !== 'project' ? t('bookSwitchWarn') : null;
          setOut({ res, after, warn });
        } catch (e) {
          const msg = e && e.code === 'studio-disabled' ? t('studioDisabled')
            : e && e.code === 'studio-unreachable' ? t('studioUnavailable')
              : e.message;
          setOut({ error: msg });
          report('studio:fail', `${action}: ${msg}`);
        } finally { setBusy(false); }
      }

      return h('div', { className: `${NS}-rpc` },
        h('div', { className: `${NS}-form` },
          h('select', { className: `${NS}-input`, value: action, onChange: (e) => setAction(e.target.value) },
            tab.actions.map((a) => h('option', { key: a, value: a }, a))),
          h('input', { className: `${NS}-input`, placeholder: t('paramsPh'), value: params, onChange: (e) => setParams(e.target.value) }),
          h('button', { className: `${NS}-primary`, disabled: busy, onClick: run }, busy ? '…' : t('runAction'))),
        h('p', { className: `${NS}-muted` }, t('writeForceHint')),
        out
          ? out.error
            ? h('p', { className: `${NS}-error` }, out.error)
            : h('div', null,
              out.warn ? h('p', { className: `${NS}-warn` }, out.warn) : null,
              h('pre', { className: `${NS}-pre` }, JSON.stringify(out.res, null, 2)),
              out.after ? h('pre', { className: `${NS}-pre is-after` }, JSON.stringify(out.after, null, 2)) : null)
          : null);
    }

    function StudioView(props) {
      const { t } = props;
      const [tabId, setTabId] = React.useState('board');
      const [probe, setProbe] = React.useState(null);

      React.useEffect(() => {
        let alive = true;
        probeStudio(false).then((p) => { if (alive) setProbe(p); });
        return () => { alive = false; };
      }, [props.tick]);

      const tab = STUDIO_TABS.find((x) => x.id === tabId) || STUDIO_TABS[0];
      return h('div', { className: `${NS}-view` },
        h('h3', null, t('studioTitle')),
        h('div', { className: `${NS}-actions` },
          h('button', {
            disabled: probe === null,
            onClick: () => { probeStudio(true).then((p) => setProbe({ ...p, at: Date.now() })); },
          }, t('probe')),
          probe
            ? probe.ok
              ? h('span', { className: `${NS}-ok` }, '✓ state')
              : h('span', { className: `${NS}-error` }, probe.err === 'studioDisabled' ? t('studioDisabled') : t('studioUnavailable'))
            : h('span', { className: `${NS}-muted` }, t('loading'))),
        probe && !probe.ok
          ? h('div', { className: `${NS}-card is-error` },
            h('p', { className: `${NS}-error` }, probe.err === 'studioDisabled' ? t('studioDisabled') : t('studioUnavailable')),
            h('p', { className: `${NS}-muted` }, '—— novel-workbench 未安装或已停用；其余模块不受影响（错误隔离）。'))
          : h('div', null,
            h('div', { className: `${NS}-tabs` }, STUDIO_TABS.map((x) => h('button', {
              key: x.id, className: `${NS}-tab${tabId === x.id ? ' is-now' : ''}`,
              onClick: () => setTabId(x.id),
            }, t(x.key)))),
            h(RpcRunner, { key: tab.id, t, tab })));
    }

    // ─────────────────────────────────────────────────────────────────────
    // M11 顶栏全局开关（意图 + 落盘证据；反死开关——无证据显「尚未触发」）
    // ─────────────────────────────────────────────────────────────────────

    function SwitchBarView(props) {
      const { t, work, refresh, compact, active } = props;
      const [data, setData] = React.useState(null);
      const [busy, setBusy] = React.useState(null);

      React.useEffect(() => {
        if (!work) return undefined;
        let alive = true;
        call('switches', { work }).then((v) => { if (alive) setData(v); })
          .catch((e) => { if (alive) { setData(null); report('switches:fail', e.message); } });
        return () => { alive = false; };
      }, [work, props.tick, active]);

      function toggle(which, on) {
        if (busy) return;
        setBusy(which);
        call('switches/save', { work, which, on }).then(() => {
          toast(`switches/save · ${which}=${on ? t('on') : t('off')}`, 'ok');
          refresh();
        }).catch((e) => toast(`switches/save · ${e.message}`, 'error'))
          .finally(() => setBusy(null));
      }

      const sw = (data && data.switches) || {};
      const fade = sw.fade || { on: false, evidence: {} };
      const conductor = sw.conductor || { on: false, evidence: {} };
      const fadeEv = fade.evidence && fade.evidence.lastEventCardAt
        ? `${t('evidenceFade')}: ${fade.evidence.lastEventCardAt}`
        : `${t('evidenceFade')}: ${t('notTriggered')}`;
      const condEv = conductor.evidence && conductor.evidence.runCount
        ? `${t('evidenceConductor')}: ${conductor.evidence.runCount}`
        : `${t('evidenceConductor')}: ${t('notTriggered')}`;

      const item = (which, label, on, ev) => h('span', { className: `${NS}-switch${on ? ' is-on' : ''}`, title: compact ? `${label} · ${ev}` : undefined },
        h('b', null, label),
        h('button', {
          disabled: busy === which || !work,
          onClick: () => toggle(which, !on),
        }, on ? t('on') : t('off')),
        compact ? null : h('span', { className: `${NS}-muted` }, ev));

      return h('div', { className: `${NS}-switchbar${compact ? ' is-compact' : ''}` },
        compact
          ? h('div', { className: `${NS}-actions` },
            item('fade', t('switchFade'), Boolean(fade.on), fadeEv),
            item('conductor', t('switchConductor'), Boolean(conductor.on), condEv))
          : h('div', null,
            h('h3', null, t('switchTitle')),
            h('div', { className: `${NS}-card` },
              item('fade', t('switchFade'), Boolean(fade.on), fadeEv),
              h('div', { className: `${NS}-actions` }, item('conductor', t('switchConductor'), Boolean(conductor.on), condEv))),
            h('p', { className: `${NS}-muted` }, t('switchHint')),
            h('p', { className: `${NS}-muted` }, `${t('source')}: POST /switches · POST /switches/save {which,on}`)));
    }

    // ─────────────────────────────────────────────────────────────────────
    // 保留视图：花费（costs 原样保留——DESIGN D6，入口移入浮层导航）
    // ─────────────────────────────────────────────────────────────────────

    function createCostsView(ui) {
      const { React: R, h: hh, NS: ns, t, callGet, report, dash, chip: ch } = ui;
      const [data, setData] = R.useState(null);
      const [note, setNote] = R.useState(null);

      R.useEffect(() => {
        let alive = true;
        callGet('costs').then((value) => {
          if (!alive) return;
          setData(value && typeof value === 'object' ? value : { available: false, note: null });
        }).catch((e) => {
          if (!alive) return;
          setData(null);
          setNote(e.message);            // missing-route:costs (…)
          report('costs:missing-route', e.message);
        });
        return () => { alive = false; };
      }, []);

      function unavailable(why) {
        return hh('div', { className: `${ns}-costs-empty` },
          hh('p', { className: `${ns}-empty` }, t('costsUnavailable')),
          hh('p', { className: `${ns}-muted` }, t('costsUnavailableDetail')),
          why ? hh('p', { className: `${ns}-muted` }, `${t('costsUnavailableNote')}: ${why}`) : null);
      }

      return {
        id: 'costs',
        render() {
          if (note) return hh('div', { className: `${ns}-costs` },
            hh('h3', null, t('costsTitle')),
            hh('p', { className: `${ns}-error` }, `${t('missingRouteLabel')}: ${note}`),
            unavailable(null));
          if (data === null) return hh('div', { className: `${ns}-costs` },
            hh('h3', null, t('costsTitle')), hh('p', null, t('loading')));
          if (data.available !== true) return hh('div', { className: `${ns}-costs` },
            hh('h3', null, t('costsTitle')), unavailable(dash(data.note)));
          const items = Array.isArray(data.items) ? data.items : [];
          if (items.length === 0) return hh('div', { className: `${ns}-costs` },
            hh('h3', null, t('costsTitle')), unavailable(t('noCosts')));
          return hh('div', { className: `${ns}-costs` },
            hh('h3', null, `${t('costsTitle')} (${items.length})`),
            hh('table', { className: `${ns}-cost-table` },
              hh('thead', null, hh('tr', null,
                hh('th', null, t('costsScope')), hh('th', null, t('costsTokens')),
                hh('th', null, t('costsUsd')), hh('th', null, t('costsAt')))),
              hh('tbody', null, items.map((c, i) => hh('tr', { key: i },
                hh('td', null, dash(c.scope || c.work || c.unit)),
                hh('td', null, dash(c.tokens)),
                hh('td', null, dash(c.usd)),
                hh('td', { title: dash(c.at) }, dash(c.at)))))),
            hh('p', { className: `${ns}-muted` }, ch(t('costsAt'), 'GET /api/content-company/costs')));
        },
      };
    }

    function CostsView(props) {
      // createCostsView 在组件体内调用（其内部 useState/useEffect 挂在本组件上）
      const view = createCostsView({ React, h, NS, t: props.t, callGet, report, dash, chip });
      return view.render(props);
    }

    // ─────────────────────────────────────────────────────────────────────
    // 闸门批准页（人工闸 G0–G-list）：待批队列＋批准（入审计）＋定义＋历史。
    // 数据：state.works[].pendingGateQueue（companyStatus 按闸 id 映射）＋ gates（定义＋records）。
    // 批准走 gates/approve（署名双键 D17：actor+reason+on_behalf_of+session_key），批准即解开派单链。
    // ─────────────────────────────────────────────────────────────────────

    function GatesView(props) {
      const { t, work, operator, toast } = props;
      const [stateData, setStateData] = React.useState(null);
      const [gateData, setGateData] = React.useState(null);
      const [reasons, setReasons] = React.useState({});   // 每闸各一份理由（key=`${gate}-${i}`），批准/驳回共用
      const [busyKey, setBusyKey] = React.useState(null); // 正在提交的「闸+动作」（`${gate}-${i}:approve|reject`），null=空闲
      const [err, setErr] = React.useState(null);

      function load() {
        Promise.all([callGet('state'), callGet('gates')])
          .then(([st, gt]) => { setStateData(st); setGateData(gt); setErr(null); })
          .catch((e) => setErr(e.message));
      }
      // 挂载拉一次；组件 key 含 work，切作品即重挂载，故依赖空数组。
      React.useEffect(() => { load(); }, []);

      const myWork = stateData && Array.isArray(stateData.works)
        ? stateData.works.find((w) => w && w.work === work) : null;
      const pending = myWork && Array.isArray(myWork.pendingGateQueue) ? myWork.pendingGateQueue : [];
      const defs = gateData && Array.isArray(gateData.gates) ? gateData.gates : [];
      const history = gateData && Array.isArray(gateData.records)
        ? gateData.records.filter((r) => !r.work || r.work === work) : [];

      const reasonKey = (p, i) => `${p.gate}-${i}`;
      function setReasonFor(key, val) { setReasons((m) => ({ ...m, [key]: val })); }
      function clearReason(key) { setReasons((m) => { const n = { ...m }; delete n[key]; return n; }); }

      // 批准：理由可选（2026-12-16 用户拍板——能走到批准闸＝前置活都干完且没差错）；署名必填。
      function approve(p, i) {
        const op = String(operator || '').trim();
        if (!op) { toast(t('needOperator'), 'warn'); return; }
        const key = reasonKey(p, i);
        const why = String(reasons[key] || '').trim();
        setBusyKey(`${key}:approve`);
        call('gates/approve', { gate: p.gate, work, actor: op, reason: why, decision: 'approved', ...attributionOf(op) })
          .then(() => { setBusyKey(null); clearReason(key); toast(t('gatesApproved'), 'ok'); load(); })
          .catch((e) => { setBusyKey(null); toast(`${t('gatesApproveFail')}: ${e.message}`, 'err'); });
      }

      // 驳回：理由必填（打回必须说清哪儿不行，否则执行侧无从改起）；署名必填。
      function rejectGate(p, i) {
        const op = String(operator || '').trim();
        if (!op) { toast(t('needOperator'), 'warn'); return; }
        const key = reasonKey(p, i);
        const why = String(reasons[key] || '').trim();
        if (!why) { toast(t('gatesRejectRequired'), 'warn'); return; }
        setBusyKey(`${key}:reject`);
        call('gates/approve', { gate: p.gate, work, actor: op, reason: why, decision: 'rejected', ...attributionOf(op) })
          .then(() => { setBusyKey(null); clearReason(key); toast(t('gatesRejected'), 'ok'); load(); })
          .catch((e) => { setBusyKey(null); toast(`${t('gatesRejectFail')}: ${e.message}`, 'err'); });
      }

      function gateMetaLine(p) {
        const parts = [`${t('gatesStage')}:${dash(p.stage)}`];
        if (p.approver) parts.push(`${t('gatesApprover')}:${p.approver}`);
        if (p.batchable) parts.push(t('gatesBatch'));
        return ` · ${p.gate} · ${parts.join(' · ')}`;
      }

      // 前置对照：本闸及其之前各阶段的完成情况（后端 pendingGateQueue[].preconditions），
      // 让你点批准前一眼确认「前面的活都齐了」。当前阶段标 ▶，已完成标 ✅，未齐标 ⬜。
      function preconditionsLine(p) {
        const pre = Array.isArray(p.preconditions) ? p.preconditions : [];
        if (pre.length === 0) return null;
        return h('div', { className: `${NS}-gate-pre` },
          h('span', { className: `${NS}-muted` }, `${t('gatesPreconditions')}:`),
          pre.map((s) => h('span', {
            key: s.stage, title: s.stage,
            className: `${NS}-gate-pre-item${s.current ? ' is-current' : s.done ? ' is-done' : ' is-pending'}`,
          }, s.current ? `▶ ${STAGE_LABELS[s.stage] || s.stage}（${t('gatesPreCurrent')}）`
            : s.done ? `✅ ${STAGE_LABELS[s.stage] || s.stage}`
              : `⬜ ${STAGE_LABELS[s.stage] || s.stage}（${t('gatesPrePending')}）`)));
      }

      // 常用理由预设：点一下填进本闸理由框（批准可选填，驳回也可用）。
      const REASON_PRESETS = ['前置工作已完成，无差错', '确认通过，同意推进'];
      function presetChips(p, i) {
        const key = reasonKey(p, i);
        return h('div', { className: `${NS}-gate-presets` },
          h('span', { className: `${NS}-muted` }, `${t('gatesPresets')}:`),
          REASON_PRESETS.map((ph) => h('button', {
            key: ph, type: 'button', className: `${NS}-gate-preset`, disabled: busyKey !== null,
            onClick: () => setReasonFor(key, ph),
          }, ph)));
      }

      const pendingList = pending.length === 0
        ? h('p', { className: `${NS}-muted` }, t('gatesNoPending'))
        : h('ul', { className: `${NS}-gate-pending` }, pending.map((p, i) => {
          const key = reasonKey(p, i);
          return h('li', { key, className: `${NS}-gate-item` },
            h('div', null,
              h('b', null, GATE_LABELS[p.gate] || p.name || p.gate),
              h('span', { className: `${NS}-muted` }, gateMetaLine(p))),
            p.blocks ? h('div', { className: `${NS}-muted` }, `${t('gatesBlocks')}: ${p.blocks}`) : null,
            preconditionsLine(p),
            presetChips(p, i),
            h('input', {
              className: `${NS}-gate-reason-input`, value: reasons[key] || '',
              placeholder: t('gatesReasonPh'), disabled: busyKey !== null,
              onChange: (e) => setReasonFor(key, e.target.value),
            }),
            h('div', { className: `${NS}-gate-actions` },
              h('button', { className: `${NS}-gate-approve`, disabled: busyKey !== null, onClick: () => approve(p, i) },
                busyKey === `${key}:approve` ? t('gatesApproving') : t('gatesApprove')),
              h('button', { className: `${NS}-gate-reject`, disabled: busyKey !== null, onClick: () => rejectGate(p, i) },
                busyKey === `${key}:reject` ? t('gatesRejecting') : t('gatesReject'))));
        }));

      const defRows = defs.map((g, i) => h('tr', { key: i },
        h('td', null, `${GATE_LABELS[g.id] || g.name || g.id} (${g.id})`),
        h('td', null, dash(g.stage)),
        h('td', null, dash(g.approver)),
        h('td', null, g.batchable ? '✓' : '—'),
        h('td', null, dash(g.blocks || g.note))));

      const historyList = history.length === 0
        ? h('p', { className: `${NS}-muted` }, t('gatesNoHistory'))
        : h('ul', { className: `${NS}-gate-history` }, history.slice(-20).reverse().map((r, i) => h('li', { key: i },
          h('span', null, `${dash(r.at)} · ${r.gate || ''} · ${r.actor || ''}${r.decision ? ` · ${r.decision}` : ''}`),
          r.reason ? h('span', { className: `${NS}-muted` }, ` · ${r.reason}`) : null)));

      if (stateData === null && gateData === null) {
        return h('div', { className: `${NS}-gates` },
          h('h3', null, t('gatesTitle')),
          h('p', null, t('loading')));
      }
      return h('div', { className: `${NS}-gates` },
        h('h3', null, t('gatesTitle')),
        err ? h('p', { className: `${NS}-error` }, err) : null,
        h('h4', null, t('gatesPendingTitle')),
        pendingList,
        h('h4', null, t('gatesDefsTitle')),
        h('table', { className: `${NS}-gate-def-table` },
          h('thead', null, h('tr', null,
            h('th', null, 'id'), h('th', null, t('gatesStage')), h('th', null, t('gatesApprover')),
            h('th', null, t('gatesBatch')), h('th', null, t('gatesBlocks')))),
          h('tbody', null, defRows)),
        h('h4', null, t('gatesHistoryTitle')),
        historyList);
    }

    // ─────────────────────────────────────────────────────────────────────
    // 注册表（契约测试锚点：window.__DSH_CC_VIEWS__ 含 M0–M11；宿主注入版优先）
    // ─────────────────────────────────────────────────────────────────────

    // ── P2 · 插图链视图（内联自 client/novel/art.js；portraits.* 经 call('novel/api') 走 CC novel 端点，非 studioCall）
    const ART_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'];
    const ART_MAX_BYTES = 12 * 1024 * 1024;

    function ArtWorkbenchView(props) {
      const { t, work, toast, refresh } = props;
      const [cardPath, setCardPath] = React.useState('');
      const [data, setData] = React.useState(null);
      const [err, setErr] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const fileRef = React.useRef(null);

      const tr = (key, vars) => {
        let s = t(key) || key;
        if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', String(v));
        return s;
      };
      const novelCall = (action, body) => call('novel/api', { a: action, ...(body || {}) });

      const load = React.useCallback(async (path) => {
        if (!work) return;
        const p = String(path || '').trim();
        if (!p) { setErr(''); setData(null); return; }
        setBusy(true); setErr('');
        try {
          setData(await novelCall('portraits.list', { work, path: p }));
        } catch (e) {
          setData(null); setErr(e.message);
          report('art:list:fail', e.message);
        } finally { setBusy(false); }
      }, [work]);

      React.useEffect(() => {
        const timer = setTimeout(() => { load(cardPath); }, 300);
        return () => clearTimeout(timer);
      }, [cardPath, load, props.tick]);

      const doUpload = (ev) => {
        const file = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        if (!file || !work) return;
        const low = file.name.toLowerCase();
        if (!ART_EXTS.some((x) => low.endsWith(x)) || file.size > ART_MAX_BYTES) { toast(tr('artUploadHint'), 'error'); return; }
        const reader = new FileReader();
        reader.onload = async () => {
          setBusy(true); setErr('');
          try {
            const res = await novelCall('portraits.save', { work, path: cardPath, name: file.name, data: String(reader.result) });
            toast(`${tr('artCard')}: ${res.file}`, 'ok');
            await load(cardPath);
            if (typeof refresh === 'function') refresh();
          } catch (e) {
            setErr(e.message); toast(`portraits.save · ${e.message}`, 'error');
            report('art:save:fail', e.message);
          } finally { setBusy(false); }
        };
        reader.readAsDataURL(file);
      };

      const doDelete = async (file) => {
        if (!work) return;
        if (typeof window !== 'undefined' && window.confirm && !window.confirm(tr('artDeleteConfirm'))) return;
        setBusy(true); setErr('');
        try {
          const res = await novelCall('portraits.delete', { work, path: cardPath, file });
          toast(tr('artBackedUp', { p: res.backup }), 'ok');
          await load(cardPath);
          if (typeof refresh === 'function') refresh();
        } catch (e) {
          setErr(e.message); toast(`portraits.delete · ${e.message}`, 'error');
          report('art:delete:fail', e.message);
        } finally { setBusy(false); }
      };

      if (!work) return h('div', { className: `${NS}-view` }, h('h3', null, tr('artTitle')), h('p', { className: `${NS}-empty` }, tr('artNoWork')));

      const items = (data && data.items) || [];
      return h('div', { className: `${NS}-view` },
        h('h3', null, tr('artTitle')),
        h('div', { className: `${NS}-form` },
          h('input', {
            className: `${NS}-input`, type: 'text', value: cardPath,
            placeholder: tr('artCardPathPh'), 'aria-label': tr('artCardPath'),
            onChange: (e) => setCardPath(e.target.value),
          }),
          h('button', { className: `${NS}-primary`, disabled: busy || !cardPath.trim(), onClick: () => load(cardPath) }, tr('artLoad')),
          h('button', { className: `${NS}-primary`, disabled: busy || !cardPath.trim(), onClick: () => fileRef.current && fileRef.current.click() }, tr('artUpload')),
          h('input', { ref: fileRef, type: 'file', accept: ART_EXTS.join(','), hidden: true, onChange: doUpload })),
        h('p', { className: `${NS}-muted` }, tr('artUploadHint')),
        err ? h('p', { className: `${NS}-error` }, `${tr('artTitle')}: ${err}`) : null,
        busy ? h('p', { className: `${NS}-muted` }, tr('artBusy')) : null,
        data && items.length
          ? h('div', { className: `${NS}-card-grid` }, items.map((it) => h('div', { key: it.file, className: `${NS}-card` },
            h('img', { src: it.dataUrl, alt: it.file, width: 160, loading: 'lazy' }),
            h('div', { className: `${NS}-card-head` },
              h('b', null, it.file),
              h('span', { className: `${NS}-badge` }, `${Math.max(1, Math.round(it.bytes / 1024))} KB`)),
            h('div', { className: `${NS}-actions` },
              h('button', { className: `${NS}-link`, disabled: busy, onClick: () => doDelete(it.file) }, tr('artDelete'))))))
          : h('p', { className: `${NS}-empty` }, tr('artEmpty')),
        data && data.othersCount
          ? h('p', { className: `${NS}-muted` }, tr('artOthers', { n: data.othersCount }))
          : null,
        data ? h('p', { className: `${NS}-foot` },
          `${tr('artCard')}: ${data.rel || cardPath} · ${tr('artCard')}: ${data.field || '—'}`) : null);
    }

    // ── P2 章节看板（内联自 client/novel/board.js，lead 收口进工厂闭包） ──────────────
    // 兜底文案：DICT 为准，这里只是 t() 缺键/返空时的回落；标题键用 chapterBoardTitle 避开 M6 boardTitle。
    const BOARD_LABELS = {
      chapterBoardTitle: '章节看板',
      boardNoWork: '先在工作台顶栏选一个作品。',
      boardBusy: '处理中…',
      boardChipTotal: '{n} 章',
      boardChipWritten: '已写 {n}',
      boardChipChars: '{n} 字',
      boardChipSumMissing: '缺总结 {n}',
      boardFilterAll: '全部',
      boardFilterMissingText: '缺正文',
      boardFilterMissingSum: '缺总结',
      boardColChapter: '章',
      boardColTitle: '标题',
      boardColChars: '字数',
      boardColStatus: '状态',
      boardColOps: '操作',
      boardHasText: '有正文',
      boardNoText: '缺正文',
      boardHasSum: '有总结',
      boardNoSum: '缺总结',
      boardEdit: '编辑',
      boardShowSum: '看总结',
      boardHideSum: '收起总结',
      boardEmpty: '还没有章节。',
      boardEditTitle: '第{n}章 · {title}',
      boardSegs: '{n} 段',
      boardDirty: '● 未保存',
      boardClean: '已保存',
      boardBack: '返回',
      boardSave: '保存',
      boardSaved: '已保存',
      boardBackedUp: '已备份到 {p}',
      boardDirtyConfirm: '有未保存的改动，确定不保存就离开？',
      boardOverwriteConfirm: '将覆盖已有正文（服务端会先备份原稿），确定继续？',
      boardSumTitle: '第{n}章 剧情总结',
      boardSumMissing: '这章还没有总结。',
      boardSumSave: '存总结',
      boardSumClose: '收起',
      boardSumOverwriteConfirm: '将覆盖已有总结（旧稿会先备份），确定继续？',
      boardSumSaved: '总结已存',
    };

    function ChapterBoardView(props) {
      const { t, work, toast, refresh } = props;
      const rep = (key, message) => report(key, message);
      const [list, setList] = React.useState(null);
      const [filter, setFilter] = React.useState('all');
      const [detail, setDetail] = React.useState(null);
      const [editText, setEditText] = React.useState('');
      const [savedText, setSavedText] = React.useState('');
      const [sum, setSum] = React.useState(null);
      const [sumText, setSumText] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [err, setErr] = React.useState('');

      const tr = (key, vars) => {
        let s = typeof t === 'function' ? t(key) : null;
        if (typeof s !== 'string' || s === '') s = BOARD_LABELS[key] || key;
        if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', String(v));
        return s;
      };
      const novelCall = (action, body) => call('novel/api', { a: action, ...(body || {}) });
      const say = (msg, kind) => {
        if (typeof toast === 'function') toast(msg, kind);
      };
      const confirmDanger = (msg) =>
        typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(msg) : true;
      const isDirty = () => detail !== null && editText !== savedText;

      const loadList = React.useCallback(async () => {
        if (!work) return;
        setBusy(true); setErr('');
        try {
          setList(await novelCall('chapter.list', { work }));
        } catch (e) {
          setList(null); setErr(e.message); rep('board:list:fail', e.message);
        } finally { setBusy(false); }
      }, [work]);

      React.useEffect(() => {
        setDetail(null); setEditText(''); setSavedText(''); setSum(null); setSumText('');
      }, [work]);
      React.useEffect(() => { loadList(); }, [loadList, props.tick]);

      const openChapter = async (row) => {
        if (!work || busy) return;
        setBusy(true); setErr('');
        try {
          const d = await novelCall('chapter.get', { work, chapter: row.chapter });
          setDetail(d); setEditText(d.text); setSavedText(d.text);
        } catch (e) {
          setErr(e.message); rep('board:get:fail', e.message);
        } finally { setBusy(false); }
      };

      const backToList = () => {
        if (isDirty() && !confirmDanger(tr('boardDirtyConfirm'))) return;
        setDetail(null); setEditText(''); setSavedText('');
      };

      const saveChapter = async () => {
        if (!work || !detail || busy || !isDirty()) return;
        if (savedText.trim() !== '' && !confirmDanger(tr('boardOverwriteConfirm'))) return;
        setBusy(true); setErr('');
        try {
          const res = await novelCall('chapter.save', { work, chapter: detail.chapter, text: editText });
          setSavedText(editText);
          say(`${tr('boardSaved')} · ${res.chars} ${tr('boardColChars')} · ${tr('boardBackedUp', { p: res.backup })}`, 'ok');
          await loadList();
          if (typeof refresh === 'function') refresh();
        } catch (e) {
          setErr(e.message); say(`chapter.save · ${e.message}`, 'error'); rep('board:save:fail', e.message);
        } finally { setBusy(false); }
      };

      const openSummary = async (row) => {
        if (!work || busy) return;
        if (sum && sum.chapter === row.chapter) { setSum(null); setSumText(''); return; }
        setBusy(true); setErr('');
        try {
          const s = await novelCall('chapter.summary', { work, chapter: row.chapter });
          setSum(s); setSumText(s.exists ? s.text : '');
        } catch (e) {
          setSum(null); setErr(e.message); rep('board:summary:fail', e.message);
        } finally { setBusy(false); }
      };

      const saveSummary = async () => {
        if (!work || !sum || busy) return;
        if (sum.exists && sumText !== sum.text && !confirmDanger(tr('boardSumOverwriteConfirm'))) return;
        setBusy(true); setErr('');
        try {
          const res = await novelCall('chapter.summary', { work, chapter: sum.chapter, text: sumText });
          say(`${tr('boardSumSaved')}${res.backup ? ' · ' + tr('boardBackedUp', { p: res.backup }) : ''}`, 'ok');
          setSum(await novelCall('chapter.summary', { work, chapter: sum.chapter }));
          await loadList();
          if (typeof refresh === 'function') refresh();
        } catch (e) {
          setErr(e.message); say(`chapter.summary · ${e.message}`, 'error'); rep('board:summary:fail', e.message);
        } finally { setBusy(false); }
      };

      if (!work) {
        return h('div', { className: `${NS}-view` },
          h('h3', null, tr('chapterBoardTitle')),
          h('p', { className: `${NS}-empty` }, tr('boardNoWork')));
      }

      const rowsAll = (list && list.chapters) || [];
      const totals = (list && list.totals) || null;
      const sumMissing = rowsAll.filter((r) => !(r.summary && r.summary.exists)).length;
      const rows = rowsAll.filter((r) => {
        if (filter === 'missingText') return !(r.chars > 0);
        if (filter === 'missingSum') return !(r.summary && r.summary.exists);
        return true;
      });

      function r_hasText(r) { return r.chars > 0; }
      function r_hasSum(r) { return Boolean(r.summary && r.summary.exists); }

      const sumPanel = sum
        ? h('div', { className: `${NS}-card` },
          h('div', { className: `${NS}-card-head` },
            h('b', null, tr('boardSumTitle', { n: sum.chapter })),
            h('span', { className: `${NS}-muted` }, sum.path || ''),
            h('button', { className: `${NS}-link`, onClick: () => { setSum(null); setSumText(''); } }, tr('boardSumClose'))),
          h('div', null,
            sum.exists ? null : h('p', { className: `${NS}-empty` }, tr('boardSumMissing')),
            h('textarea', {
              className: `${NS}-pre`, rows: 6, value: sumText,
              'aria-label': tr('boardSumTitle', { n: sum.chapter }),
              onChange: (e) => setSumText(e.target.value),
            }),
            h('div', { className: `${NS}-actions` },
              h('button', {
                className: `${NS}-primary`,
                disabled: busy || (sum.exists && sumText === sum.text) || sumText.trim() === '',
                onClick: saveSummary,
              }, tr('boardSumSave')))))
        : null;

      if (detail) {
        return h('div', null,
          h('div', { className: `${NS}-view` },
            h('h3', null, tr('boardEditTitle', { n: detail.chapter, title: detail.title || '' })),
            h('div', { className: `${NS}-card-head` },
              isDirty()
                ? h('span', { className: `${NS}-pill ${NS}-warn` }, tr('boardDirty'))
                : h('span', { className: `${NS}-pill ${NS}-ok` }, tr('boardClean')),
              h('span', { className: `${NS}-muted` }, `${detail.chars} ${tr('boardColChars')} · ${tr('boardSegs', { n: detail.segments })}`),
              h('button', { className: `${NS}-link`, disabled: busy, onClick: backToList }, tr('boardBack')),
              h('button', { className: `${NS}-primary`, disabled: busy || !isDirty(), onClick: saveChapter }, tr('boardSave'))),
            h('textarea', {
              className: `${NS}-pre`, rows: 18, value: editText,
              'aria-label': tr('boardEditTitle', { n: detail.chapter, title: detail.title || '' }),
              onChange: (e) => setEditText(e.target.value),
            })),
          sumPanel);
      }

      return h('div', null,
        h('div', { className: `${NS}-view` },
          h('h3', null, tr('chapterBoardTitle')),
          totals
            ? h('div', { className: `${NS}-track` },
              h('span', { className: `${NS}-badge` }, tr('boardChipTotal', { n: totals.chapters })),
              h('span', { className: `${NS}-badge` }, tr('boardChipWritten', { n: totals.written })),
              h('span', { className: `${NS}-badge` }, tr('boardChipChars', { n: totals.chars })),
              h('span', { className: `${NS}-badge` }, tr('boardChipSumMissing', { n: sumMissing })))
            : null,
          h('div', { className: `${NS}-tabs` },
            ['all', 'missingText', 'missingSum'].map((f) => h('button', {
              key: f,
              className: `${NS}-tab${filter === f ? ' is-now' : ''}`,
              onClick: () => setFilter(f),
            }, f === 'all' ? tr('boardFilterAll') : f === 'missingText' ? tr('boardFilterMissingText') : tr('boardFilterMissingSum')))),
          err ? h('p', { className: `${NS}-error` }, `${tr('chapterBoardTitle')}: ${err}`) : null,
          busy ? h('p', { className: `${NS}-muted` }, tr('boardBusy')) : null,
          rows.length
            ? h('table', { className: `${NS}-cost-table` },
              h('thead', null, h('tr', null,
                h('th', null, tr('boardColChapter')),
                h('th', null, tr('boardColTitle')),
                h('th', null, tr('boardColChars')),
                h('th', null, tr('boardColStatus')),
                h('th', null, tr('boardColOps')))),
              h('tbody', null, rows.map(renderRow)))
            : h('p', { className: `${NS}-empty` }, list ? tr('boardEmpty') : tr('boardBusy'))),
        sumPanel);

      function renderRow(r) {
        return h('tr', { key: r.chapter },
          h('td', null, String(r.chapter)),
          h('td', null, r.title || r.file || '—'),
          h('td', null, String(r.chars || 0)),
          h('td', null, statusChipsFor(r)),
          h('td', null, h('div', { className: `${NS}-actions` },
            h('button', { className: `${NS}-link`, disabled: busy, onClick: () => openChapter(r) }, tr('boardEdit')),
            h('button', { className: `${NS}-link`, disabled: busy, onClick: () => openSummary(r) },
              sum && sum.chapter === r.chapter ? tr('boardHideSum') : tr('boardShowSum')))));
      }

      function statusChipsFor(r) {
        return h('div', { className: `${NS}-track` },
          r_hasText(r) ? h('span', { className: `${NS}-pill ${NS}-ok` }, tr('boardHasText'))
                       : h('span', { className: `${NS}-pill ${NS}-warn` }, tr('boardNoText')),
          r_hasSum(r) ? h('span', { className: `${NS}-pill ${NS}-ok` }, tr('boardHasSum'))
                      : h('span', { className: `${NS}-pill ${NS}-warn` }, tr('boardNoSum')));
      }
    }

    // ── P2 · 抽卡合稿视图（契约源自 lib/novel/drafts.js；drafts.*/draft.* 经 call('novel/api') 走 CC novel 端点，非 studioCall）
    // 三态语义：mark＝👍👎 单段评级（只喂偏好档案）；pick＝进合稿勾选（合稿材料唯一来源）；merge＝确定性拼接勾选段。
    // 兜底文案：DICT 为准，这里只是 t() 缺键/返空时的回落。
    const DRAFT_LABELS = {
      draftTitle: '抽卡合稿', draftNoWork: '先在工作台顶栏选一个作品。', draftBusy: '处理中…',
      draftEmpty: '还没有候选稿。', draftChapter: '第{n}章', draftCharsUnit: '字', draftPicked: '勾 {n} 段',
      draftPickCandidate: '点左边的候选稿，读取段落。',
      draftPickAll: '全勾', draftPickNone: '全不勾', draftMerge: '合稿到正文',
      draftMergeConfirm: '把本章勾选的段合并写入正文（已有正文会先备份），确定？',
      draftMerged: '已合稿到正文：{path}（{picked} 段 / {chars} 字）',
      draftMergedNew: '（新建章）', draftBackup: '，旧稿已备份 {backup}',
      draftDeleteSel: '删勾选的候选稿', draftDeleteConfirm: '把勾选的候选稿移入回收站？',
      draftDeleted: '已删 {moved} 篇（失败 {failed}）',
    };

    function DraftView(props) {
      const { t, work, toast, refresh } = props;
      const tr = (key, vars) => {
        let s = typeof t === 'function' ? t(key) : null;
        if (typeof s !== 'string' || s === '') s = DRAFT_LABELS[key] || key;
        if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', String(v));
        return s;
      };
      const novelCall = (action, body) => call('novel/api', { a: action, ...(body || {}) });
      const rep = (key, message) => report(key, message);
      const say = (msg, kind) => { if (typeof toast === 'function') toast(msg, kind); };
      const confirmDanger = (msg) =>
        typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(msg) : true;

      const [list, setList] = React.useState(null);
      const [chapter, setChapter] = React.useState(0);
      const [name, setName] = React.useState('');
      const [draft, setDraft] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [err, setErr] = React.useState('');
      const [sel, setSel] = React.useState({});

      const loadList = React.useCallback(async () => {
        if (!work) return;
        setBusy(true); setErr('');
        try { setList(await novelCall('drafts.list', { work })); }
        catch (e) { setList(null); setErr(e.message); rep('draft:list:fail', e.message); }
        finally { setBusy(false); }
      }, [work]);

      const loadDraft = React.useCallback(async (ch, nm) => {
        if (!work || !ch || !nm) { setDraft(null); return; }
        setBusy(true); setErr('');
        try { setDraft(await novelCall('draft.read', { work, chapter: ch, name: nm })); }
        catch (e) { setDraft(null); setErr(e.message); rep('draft:read:fail', e.message); }
        finally { setBusy(false); }
      }, [work]);

      React.useEffect(() => { setChapter(0); setName(''); setDraft(null); setSel({}); }, [work]);
      React.useEffect(() => { loadList(); }, [loadList, props.tick]);
      React.useEffect(() => {
        if (chapter) return;
        const groups = (list && list.groups) || [];
        for (const g of groups) {
          const first = g && g.items && g.items[0];
          if (g && first) { setChapter(g.chapter); setName(first.name); return; }
        }
      }, [list, chapter]);
      React.useEffect(() => { if (chapter && name) loadDraft(chapter, name); else setDraft(null); }, [chapter, name, loadDraft]);

      const toggleMark = async (index, mark) => {
        if (!work || busy || !draft) return;
        const next = draft.segMarks[index] === mark ? undefined : mark;
        const body = { work, chapter, name, index };
        if (next) body.mark = next;
        setBusy(true); setErr('');
        try {
          const r = await novelCall('draft.mark', body);
          setDraft((d) => d && { ...d, segMarks: r.segMarks, goodCount: r.goodCount, badCount: r.badCount });
        } catch (e) { setErr(e.message); say(`draft.mark · ${e.message}`, 'error'); rep('draft:mark:fail', e.message); }
        finally { setBusy(false); }
      };

      const togglePick = async (index) => {
        if (!work || busy || !draft) return;
        const picked = !draft.segPicks[index];
        setBusy(true); setErr('');
        try {
          const r = await novelCall('draft.pick', { work, chapter, name, index, picked });
          setDraft((d) => d && { ...d, segPicks: r.segPicks, pickCount: r.count });
        } catch (e) { setErr(e.message); say(`draft.pick · ${e.message}`, 'error'); rep('draft:pick:fail', e.message); }
        finally { setBusy(false); }
      };

      const pickAll = async (picked) => {
        if (!work || busy || !draft) return;
        setBusy(true); setErr('');
        try {
          const r = await novelCall('draft.pickAll', { work, chapter, name, picked });
          setDraft((d) => d && { ...d, segPicks: r.segPicks, pickCount: r.count });
        } catch (e) { setErr(e.message); say(`draft.pickAll · ${e.message}`, 'error'); rep('draft:pickall:fail', e.message); }
        finally { setBusy(false); }
      };

      const doMerge = async () => {
        if (!work || busy || !chapter) return;
        if (!confirmDanger(tr('draftMergeConfirm'))) return;
        setBusy(true); setErr('');
        try {
          const r = await novelCall('draft.merge', { work, chapter });
          const tail = r.created ? tr('draftMergedNew') : tr('draftBackup', { backup: r.backup || '—' });
          say(tr('draftMerged', { path: r.path, picked: r.picked, chars: r.chars }) + tail, 'ok');
          await loadList();
          if (typeof refresh === 'function') refresh();
        } catch (e) { setErr(e.message); say(`draft.merge · ${e.message}`, 'error'); rep('draft:merge:fail', e.message); }
        finally { setBusy(false); }
      };

      const doDelete = async () => {
        const items = Object.keys(sel).filter((k) => sel[k]).map((nm) => ({ chapter, name: nm }));
        if (!work || busy || !items.length) return;
        if (!confirmDanger(tr('draftDeleteConfirm'))) return;
        setBusy(true); setErr('');
        try {
          const r = await novelCall('drafts.delete', { work, items });
          say(tr('draftDeleted', { moved: r.movedCount, failed: (r.failed || []).length }), 'ok');
          setSel({}); setName(''); setDraft(null);
          await loadList();
          if (typeof refresh === 'function') refresh();
        } catch (e) { setErr(e.message); say(`drafts.delete · ${e.message}`, 'error'); rep('draft:delete:fail', e.message); }
        finally { setBusy(false); }
      };

      if (!work) return h('div', { className: `${NS}-view` }, h('h3', null, tr('draftTitle')), h('p', { className: `${NS}-empty` }, tr('draftNoWork')));

      const groups = (list && list.groups) || [];

      const itemRow = (it) => h('div', { key: it.name, className: `${NS}-draft-item` },
        h('input', { type: 'checkbox', checked: !!sel[it.name], 'aria-label': it.name, onChange: (e) => setSel((s) => ({ ...s, [it.name]: e.target.checked })) }),
        h('button', { className: `${NS}-link${it.name === name ? ' is-now' : ''}`, onClick: () => setName(it.name) }, it.name),
        h('span', { className: `${NS}-badge` }, `${it.chars}${tr('draftCharsUnit')}`));

      const segCard = (seg, i) => h('div', { key: i, className: `${NS}-seg${draft.segMarks[i] === 'good' ? ' is-good' : draft.segMarks[i] === 'bad' ? ' is-bad' : ''}` },
        h('input', { type: 'checkbox', className: `${NS}-seg-pick`, checked: !!draft.segPicks[i], disabled: busy, 'aria-label': `seg${i}`, onChange: () => togglePick(i) }),
        h('div', { className: `${NS}-seg-text` }, seg),
        h('div', { className: `${NS}-seg-ops` },
          h('button', { className: `${NS}-link`, disabled: busy, title: 'good', onClick: () => toggleMark(i, 'good') }, '👍'),
          h('button', { className: `${NS}-link`, disabled: busy, title: 'bad', onClick: () => toggleMark(i, 'bad') }, '👎')));

      const chapterRow = (g) => {
        const itemsNode = (g.chapter === chapter && g.items && g.items.length)
          ? h('div', { className: `${NS}-draft-items` }, g.items.map(itemRow))
          : null;
        return h('div', { key: g.chapter, className: `${NS}-draft-chapter${g.chapter === chapter ? ' is-now' : ''}` },
          h('button', { className: `${NS}-link`, onClick: () => { setChapter(g.chapter); setName(''); setDraft(null); setSel({}); } },
            tr('draftChapter', { n: g.chapter })),
          itemsNode);
      };

      const sideNode = h('div', { className: `${NS}-draft-side` }, groups.map(chapterRow));

      let mainNode;
      if (draft && draft.name === name) {
        mainNode = h('div', null,
          h('div', { className: `${NS}-card-head` },
            h('b', null, `${tr('draftChapter', { n: chapter })} · ${name}`),
            h('span', { className: `${NS}-badge` }, tr('draftPicked', { n: draft.pickCount })),
            h('span', { className: `${NS}-badge` }, `👍 ${draft.goodCount} · 👎 ${draft.badCount}`)),
          h('div', { className: `${NS}-actions` },
            h('button', { className: `${NS}-link`, disabled: busy, onClick: () => pickAll(true) }, tr('draftPickAll')),
            h('button', { className: `${NS}-link`, disabled: busy, onClick: () => pickAll(false) }, tr('draftPickNone')),
            h('button', { className: `${NS}-primary`, disabled: busy, onClick: doMerge }, tr('draftMerge'))),
          h('div', { className: `${NS}-draft-segs` }, (draft.segments || []).map(segCard)));
      } else {
        mainNode = h('p', { className: `${NS}-empty` }, tr('draftPickCandidate'));
      }

      const bodyNode = groups.length
        ? h('div', { className: `${NS}-draft-cols` }, sideNode, mainNode)
        : h('p', { className: `${NS}-empty` }, tr('draftEmpty'));

      const selNode = Object.keys(sel).some((k) => sel[k])
        ? h('div', { className: `${NS}-actions` }, h('button', { className: `${NS}-primary`, disabled: busy, onClick: doDelete }, tr('draftDeleteSel')))
        : null;

      return h('div', { className: `${NS}-view` },
        h('h3', null, tr('draftTitle')),
        err ? h('p', { className: `${NS}-error` }, err) : null,
        busy ? h('p', { className: `${NS}-muted` }, tr('draftBusy')) : null,
        bodyNode,
        selNode);
    }

    // ─────────────────────────────────────────────────────────────────────
    // P2 · 成品书库（LibraryView 内联：LearnLibrary + RulesPage + FilesPage）
    // 覆盖 24/28 动作：learn 全 8 ＋ rules 全 7 ＋ file 全 5 ＋ files 4（checklist/dirs/bind/move）。
    // 延后 4：files.list（checklist 覆盖同域）、dir.list/dir.discover/dir.candidateOf（选书目录归 M1）。
    // LLM 流水线 scan/digest/summarize/runAll 与跨书分析后端未内收——视图里给诚实提示行。
    // 纪律：全部文案走 DICT+t()；危险操作走就地确认层 libConfirmBar，绝不用 window.confirm；
    //       零内联 style（token CSS 类）；file.delete 后端拒路径分隔符——只有根层文件给删按钮。
    // ─────────────────────────────────────────────────────────────────────

    const LIB_TABS = [['learn', 'libTabLearn'], ['rules', 'libTabRules'], ['files', 'libTabFiles']];
    const LIB_SINGLE_MAX = 2 * 1024 * 1024; // ≤2MB 单发 import；更大走分片上传（服务端 partSize 同值）

    function libTr(t) {
      return (key, vars) => {
        let s = (typeof t === 'function' && t(key)) || key;
        if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', String(v));
        return s;
      };
    }

    /** 就地确认层：危险操作（删/清空/覆盖/恢复缺省）先出这条，点「确定」才执行。 */
    function libConfirmBar(tr, ask, setAsk) {
      if (!ask) return null;
      return h('div', { className: `${NS}-card ${NS}-card-head` },
        h('div', null, ask.message),
        h('div', { className: `${NS}-actions` },
          h('button', { className: `${NS}-primary`, onClick: () => { const run = ask.run; setAsk(null); run(); } }, tr('libConfirmOk')),
          h('button', { className: `${NS}-link`, onClick: () => setAsk(null) }, tr('libConfirmCancel'))));
    }

    /** Blob/File → base64（去 data: 前缀）。浏览器 FileReader；node 测试注桩。 */
    function libReadAsB64(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const s = String(reader.result);
          resolve(s.slice(s.indexOf(',') + 1));
        };
        reader.onerror = () => reject(new Error('read fail'));
        reader.readAsDataURL(blob);
      });
    }

    function LearnTab(props) {
      const { t, work, toast } = props;
      const tr = libTr(t);
      const [tasks, setTasks] = React.useState(null);
      const [detail, setDetail] = React.useState(null);
      const [meta, setMeta] = React.useState({ type: '', author: '', tags: '' });
      const [busy, setBusy] = React.useState(false);
      const [err, setErr] = React.useState('');
      const [progress, setProgress] = React.useState('');
      const [ask, setAsk] = React.useState(null);
      const fileRef = React.useRef(null);

      const novelCall = (action, body) => call('novel/api', { a: action, ...(body || {}) });
      const fail = (e, where) => { setErr(e.message); toast(`${where} · ${e.message}`, 'error'); report(`library:${where}:fail`, e.message); };

      const load = React.useCallback(async () => {
        setBusy(true); setErr('');
        try { setTasks((await novelCall('learn.list', {})).tasks || []); }
        catch (e) { setTasks(null); fail(e, 'learn.list'); }
        finally { setBusy(false); }
      }, [work]);

      React.useEffect(() => { load(); }, [load, props.tick]);

      const openDetail = async (taskId) => {
        setErr('');
        try {
          const d = await novelCall('learn.get', { taskId });
          setDetail(d);
          setMeta({ type: d.meta.type || '', author: d.meta.author || '', tags: (d.meta.tags || []).join(',') });
        } catch (e) { setDetail(null); fail(e, 'learn.get'); }
      };

      const doUpload = async (ev) => {
        const file = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        if (!file || busy) return;
        if (!file.name.toLowerCase().endsWith('.txt')) { toast(tr('libTxtOnly'), 'error'); return; }
        setBusy(true); setErr(''); setProgress('');
        try {
          if (file.size <= LIB_SINGLE_MAX) {
            const res = await novelCall('learn.import', { name: file.name, data: await libReadAsB64(file) });
            toast(tr('libImported', { name: res.name, n: res.chunkCount }), 'ok');
          } else {
            const begin = await novelCall('learn.uploadBegin', { name: file.name });
            const total = Math.max(1, Math.ceil(file.size / begin.partSize));
            for (let i = 0; i < total; i += 1) {
              const b64 = await libReadAsB64(file.slice(i * begin.partSize, (i + 1) * begin.partSize));
              await novelCall('learn.uploadChunk', { uploadId: begin.uploadId, index: i, data: b64 });
              setProgress(tr('libUploading', { i: i + 1, n: total }));
            }
            const res = await novelCall('learn.uploadFinish', { uploadId: begin.uploadId });
            toast(tr('libImported', { name: res.name, n: res.chunkCount }), 'ok');
          }
          setProgress('');
          await load();
        } catch (e) { setProgress(''); fail(e, 'learn.import'); }
        finally { setBusy(false); }
      };

      const saveMeta = async () => {
        if (!detail || busy) return;
        setBusy(true); setErr('');
        try {
          await novelCall('learn.setMeta', {
            taskId: detail.taskId, type: meta.type, author: meta.author,
            tags: meta.tags.split(',').map((s) => s.trim()).filter(Boolean),
          });
          toast(tr('libMetaSaved'), 'ok');
          await openDetail(detail.taskId);
          await load();
        } catch (e) { fail(e, 'learn.setMeta'); }
        finally { setBusy(false); }
      };

      const doDelete = (task) => setAsk({
        message: tr('libDeleteConfirm', { name: task.name }),
        run: async () => {
          setBusy(true); setErr('');
          try {
            await novelCall('learn.delete', { taskId: task.taskId });
            toast(tr('libDeleted', { name: task.name }), 'ok');
            setDetail(null);
            await load();
          } catch (e) { fail(e, 'learn.delete'); }
          finally { setBusy(false); }
        },
      });

      const list = tasks || [];
      return h('div', null,
        libConfirmBar(tr, ask, setAsk),
        h('p', { className: `${NS}-muted` }, tr('libUploadHint')),
        h('div', { className: `${NS}-actions` },
          h('button', { className: `${NS}-primary`, disabled: busy, onClick: () => fileRef.current && fileRef.current.click() },
            busy && progress ? progress : tr('libUpload')),
          h('input', { ref: fileRef, type: 'file', accept: '.txt', hidden: true, onChange: doUpload })),
        err ? h('p', { className: `${NS}-error` }, `${tr('libTitle')}: ${err}`) : null,
        busy ? h('p', { className: `${NS}-muted` }, tr('libBusy')) : null,
        tasks === null ? null : list.length
          ? h('table', { className: `${NS}-cost-table` },
            h('thead', null, h('tr', null,
              h('th', null, tr('libColName')), h('th', null, tr('libColAuthor')), h('th', null, tr('libColType')),
              h('th', null, tr('libColChunks')), h('th', null, tr('libColChars')), h('th', null, tr('libColAt')), h('th', null, tr('libColOps')))),
            h('tbody', null, list.map((task) => h('tr', { key: task.taskId },
              h('td', null, task.name),
              h('td', null, task.author || '—'),
              h('td', null, task.type || '—'),
              h('td', null, String(task.chunkCount || 0)),
              h('td', null, String(task.totalChars || 0)),
              h('td', null, task.importedAt || '—'),
              h('td', null, h('div', { className: `${NS}-actions` },
                h('button', { className: `${NS}-link`, disabled: busy, onClick: () => openDetail(task.taskId) },
                  detail && detail.taskId === task.taskId ? tr('libDetailClose') : tr('libDetail')),
                h('button', { className: `${NS}-link`, disabled: busy, onClick: () => doDelete(task) }, tr('libDelete'))))))))
          : h('p', { className: `${NS}-empty` }, tr('libTasksEmpty')),
        detail ? h('div', { className: `${NS}-card` },
          h('div', { className: `${NS}-card-head` },
            h('b', null, detail.meta.name || detail.taskId),
            h('span', { className: `${NS}-badge` }, detail.meta.type || '—')),
          h('div', { className: `${NS}-track` },
            h('span', { className: `${NS}-pill ${detail.hasScan ? `${NS}-ok` : `${NS}-warn`}` },
              tr(detail.hasScan ? 'libHasScan' : 'libNoScan')),
            h('span', { className: `${NS}-pill ${detail.hasDigest ? `${NS}-ok` : `${NS}-warn`}` },
              tr(detail.hasDigest ? 'libHasDigest' : 'libNoDigest')),
            h('span', { className: `${NS}-pill ${detail.hasReport ? `${NS}-ok` : `${NS}-warn`}` },
              tr(detail.hasReport ? 'libHasReport' : 'libNoReport'))),
          h('p', { className: `${NS}-muted` }, tr('libPipelineNote')),
          h('div', { className: `${NS}-form` },
            h('label', null, tr('libMetaType'), ' ',
              h('input', { className: `${NS}-input`, type: 'text', value: meta.type, onChange: (e) => setMeta({ ...meta, type: e.target.value }) })),
            h('label', null, tr('libMetaAuthor'), ' ',
              h('input', { className: `${NS}-input`, type: 'text', value: meta.author, onChange: (e) => setMeta({ ...meta, author: e.target.value }) })),
            h('label', null, tr('libMetaTags'), ' ',
              h('input', { className: `${NS}-input`, type: 'text', value: meta.tags, onChange: (e) => setMeta({ ...meta, tags: e.target.value }) })),
            h('button', { className: `${NS}-primary`, disabled: busy, onClick: saveMeta }, tr('libMetaSave'))),
          h('p', { className: `${NS}-muted` }, tr('libChunksTitle', { n: (detail.chunks || []).length })),
          h('div', { className: `${NS}-pre` }, (detail.chunks || []).map((c) => h('div', { key: c.index }, tr('libChunkItem', { i: c.index, title: c.title, chars: c.chars }))))
        ) : null);
    }

    function RulesTab(props) {
      const { t, work, toast } = props;
      const tr = libTr(t);
      const [state, setState] = React.useState(null);
      const [draft, setDraft] = React.useState([]);
      const [dirty, setDirty] = React.useState(false);
      const [newText, setNewText] = React.useState('');
      const [newSide, setNewSide] = React.useState('do');
      const [showBlock, setShowBlock] = React.useState(false);
      const [busy, setBusy] = React.useState(false);
      const [err, setErr] = React.useState('');
      const [ask, setAsk] = React.useState(null);

      const novelCall = (action, body) => call('novel/api', { a: action, work, ...(body || {}) });
      const fail = (e, where) => { setErr(e.message); toast(`${where} · ${e.message}`, 'error'); report(`library:${where}:fail`, e.message); };

      const load = React.useCallback(async () => {
        setBusy(true); setErr('');
        try {
          const s = await novelCall('rules.get', {});
          setState(s);
          setDraft((s.items || []).map((it) => ({ ...it })));
          setDirty(false);
        } catch (e) { setState(null); fail(e, 'rules.get'); }
        finally { setBusy(false); }
      }, [work]);

      React.useEffect(() => { load(); }, [load, props.tick]);

      const applyState = (res) => {
        // save/reset 只回 {items[,fromDefaults]}——trash 缺省时保留现值，别把回收站洗空；
        // fromDefaults 缺省按 false（改过就是自定义），reset 回 true 让徽章切回「缺省模板」。
        setState((s) => ({
          ...s,
          items: res.items,
          trash: res.trash !== undefined ? res.trash : ((s && s.trash) || []),
          fromDefaults: res.fromDefaults !== undefined ? res.fromDefaults : false,
          active: res.active !== undefined ? res.active : (res.items || []).filter((it) => it.on !== false).length,
        }));
        setDraft((res.items || []).map((it) => ({ ...it })));
        setDirty(false);
      };

      const save = async () => {
        if (busy || !dirty) return;
        setBusy(true); setErr('');
        try {
          const res = await novelCall('rules.save', { items: draft });
          applyState(res);
          toast(tr('libRulesSaved'), 'ok');
        } catch (e) { fail(e, 'rules.save'); }
        finally { setBusy(false); }
      };

      const addRule = () => {
        const text = newText.trim();
        if (!text) return;
        setDraft((d) => [...d, { id: '', side: newSide, text, on: true }]);
        setNewText('');
        setDirty(true);
      };

      const patchItem = (i, patch) => {
        setDraft((d) => d.map((it, j) => (j === i ? { ...it, ...patch } : it)));
        setDirty(true);
      };

      /** 危险操作统一走就地确认层；res 带 trash 字段的（delete/restore/purge/purgeAll）直接回灌状态。 */
      const askRun = (message, action, body, where, okKey) => setAsk({
        message,
        run: async () => {
          setBusy(true); setErr('');
          try {
            const res = await novelCall(action, body);
            if (res && res.trash !== undefined) applyState(res);
            else if (res && res.items) applyState(res);
            toast(tr(okKey || 'libRulesSaved'), 'ok');
          } catch (e) { fail(e, where); }
          finally { setBusy(false); }
        },
      });

      if (!state) {
        return h('div', null,
          err ? h('p', { className: `${NS}-error` }, `${tr('libRulesSave')}: ${err}`) : null,
          busy ? h('p', { className: `${NS}-muted` }, tr('libBusy')) : null);
      }

      const trash = state.trash || [];
      return h('div', null,
        libConfirmBar(tr, ask, setAsk),
        h('div', { className: `${NS}-track` },
          h('span', { className: `${NS}-pill ${NS}-ok` }, tr('libRulesActive', { n: state.active || 0 })),
          h('span', { className: `${NS}-badge` }, tr(state.fromDefaults ? 'libRulesFromDefaults' : 'libRulesCustom')),
          h('button', { className: `${NS}-link`, disabled: busy, onClick: () => setShowBlock(!showBlock) },
            tr(showBlock ? 'libRulesBlockHide' : 'libRulesBlock'))),
        err ? h('p', { className: `${NS}-error` }, `${tr('libRulesSave')}: ${err}`) : null,
        busy ? h('p', { className: `${NS}-muted` }, tr('libBusy')) : null,
        showBlock ? h('div', { className: `${NS}-pre` }, state.block || '') : null,
        h('div', { className: `${NS}-form` },
          draft.map((it, i) => h('div', { key: `${it.id || 'new'}-${i}`, className: `${NS}-actions` },
            h('select', {
              className: `${NS}-input`, value: it.side === 'dont' ? 'dont' : 'do',
              disabled: busy,
              onChange: (e) => patchItem(i, { side: e.target.value }),
            },
              h('option', { value: 'do' }, tr('libRuleDo')),
              h('option', { value: 'dont' }, tr('libRuleDont'))),
            h('input', {
              className: `${NS}-input`, type: 'text', value: it.text || '',
              disabled: busy,
              onChange: (e) => patchItem(i, { text: e.target.value }),
            }),
            h('label', null,
              h('input', {
                type: 'checkbox', checked: it.on !== false, disabled: busy,
                onChange: (e) => patchItem(i, { on: e.target.checked }),
              }),
              ' ', tr('libRuleOn')),
            h('button', {
              className: `${NS}-link`, disabled: busy,
              onClick: () => askRun(tr('libRuleDeleteConfirm'), 'rules.delete', { id: it.id }, 'rules.delete', 'libRulesSaved'),
            }, tr('libFileDelete'))))),
        h('div', { className: `${NS}-form` },
          h('select', { className: `${NS}-input`, value: newSide, onChange: (e) => setNewSide(e.target.value) },
            h('option', { value: 'do' }, tr('libRuleDo')),
            h('option', { value: 'dont' }, tr('libRuleDont'))),
          h('input', { className: `${NS}-input`, type: 'text', value: newText, placeholder: tr('libRuleTextPh'), onChange: (e) => setNewText(e.target.value) }),
          h('button', { className: `${NS}-primary`, disabled: busy || !newText.trim(), onClick: addRule }, tr('libRuleAdd'))),
        h('div', { className: `${NS}-actions` },
          h('button', { className: `${NS}-primary`, disabled: busy || !dirty, onClick: save }, tr('libRulesSave')),
          h('button', { className: `${NS}-link`, disabled: busy, onClick: () => askRun(tr('libRulesResetConfirm'), 'rules.reset', {}, 'rules.reset', 'libRulesSaved') }, tr('libRulesReset')),
          dirty ? h('span', { className: `${NS}-warn` }, tr('libEditorDirty')) : null),
        h('h4', null, tr('libRulesTrash')),
        trash.length
          ? h('div', null, trash.map((it) => h('div', { key: it.id, className: `${NS}-actions` },
            h('span', null, it.text || it.id),
            h('button', {
              className: `${NS}-link`, disabled: busy, onClick: async () => {
                setBusy(true); setErr('');
                try { applyState(await novelCall('rules.restore', { id: it.id })); }
                catch (e) { fail(e, 'rules.restore'); }
                finally { setBusy(false); }
              },
            }, tr('libRuleRestore')),
            h('button', { className: `${NS}-link`, disabled: busy, onClick: () => askRun(tr('libRulePurgeConfirm'), 'rules.purge', { id: it.id }, 'rules.purge', 'libRulesSaved') }, tr('libRulePurge')))))
          : h('p', { className: `${NS}-empty` }, tr('libRulesTrashEmpty')),
        trash.length
          ? h('div', { className: `${NS}-actions` },
            h('button', { className: `${NS}-link`, disabled: busy, onClick: () => askRun(tr('libRulesPurgeAllConfirm'), 'rules.purgeAll', {}, 'rules.purgeAll', 'libRulesSaved') }, tr('libRulesPurgeAll')))
          : null);
    }

    function FilesTab(props) {
      const { t, work, toast } = props;
      const tr = libTr(t);
      const [check, setCheck] = React.useState(null);
      const [dirs, setDirs] = React.useState([]);
      const [editor, setEditor] = React.useState(null);
      const [appendText, setAppendText] = React.useState('');
      const [newPath, setNewPath] = React.useState('');
      const [newText, setNewText] = React.useState('');
      const [bindSel, setBindSel] = React.useState({});
      const [moveSel, setMoveSel] = React.useState({});
      const [busy, setBusy] = React.useState(false);
      const [err, setErr] = React.useState('');
      const [ask, setAsk] = React.useState(null);

      const novelCall = (action, body) => call('novel/api', { a: action, work, ...(body || {}) });
      const fail = (e, where) => { setErr(e.message); toast(`${where} · ${e.message}`, 'error'); report(`library:${where}:fail`, e.message); };

      const load = React.useCallback(async () => {
        setBusy(true); setErr('');
        try {
          const [c, d] = await Promise.all([novelCall('files.checklist', {}), novelCall('files.dirs', {})]);
          setCheck(c); setDirs((d && d.dirs) || []);
        } catch (e) { setCheck(null); fail(e, 'files.checklist'); }
        finally { setBusy(false); }
      }, [work]);

      React.useEffect(() => { load(); }, [load, props.tick]);

      const openFile = async (rel) => {
        setErr('');
        try {
          const d = await novelCall('file.read', { path: rel });
          setEditor({ path: rel, text: d.text, saved: d.text });
          setAppendText('');
        } catch (e) { fail(e, 'file.read'); }
      };

      const saveEditor = async () => {
        if (!editor || busy) return;
        setBusy(true); setErr('');
        try {
          await novelCall('file.save', { path: editor.path, text: editor.text });
          setEditor({ path: editor.path, text: editor.text, saved: editor.text });
          toast(tr('libEditorSaved'), 'ok');
        } catch (e) { fail(e, 'file.save'); }
        finally { setBusy(false); }
      };

      const appendEditor = async () => {
        if (!editor || busy || appendText === '') return;
        setBusy(true); setErr('');
        try {
          await novelCall('file.append', { path: editor.path, text: appendText });
          const d = await novelCall('file.read', { path: editor.path });
          setEditor({ path: editor.path, text: d.text, saved: d.text });
          setAppendText('');
          toast(tr('libEditorAppended'), 'ok');
        } catch (e) { fail(e, 'file.append'); }
        finally { setBusy(false); }
      };

      const doDelete = (rel) => setAsk({
        message: tr('libFileDeleteConfirm', { p: rel }),
        run: async () => {
          setBusy(true); setErr('');
          try {
            await novelCall('file.delete', { path: rel });
            toast(tr('libFileDeleted', { p: rel }), 'ok');
            if (editor && editor.path === rel) setEditor(null);
            await load();
          } catch (e) { fail(e, 'file.delete'); }
          finally { setBusy(false); }
        },
      });

      const doCreate = async () => {
        const p = newPath.trim();
        if (!p || busy) return;
        setBusy(true); setErr('');
        try {
          await novelCall('file.create', { path: p, text: newText });
          toast(tr('libCreated', { p }), 'ok');
          setNewPath(''); setNewText('');
          await load();
        } catch (e) { fail(e, 'file.create'); }
        finally { setBusy(false); }
      };

      const doBind = async (rel) => {
        const key = bindSel[rel];
        if (!key || busy) return;
        setBusy(true); setErr('');
        try {
          await novelCall('files.bind', { assignments: { [key]: [rel] } });
          toast(tr('libBound'), 'ok');
          await load();
        } catch (e) { fail(e, 'files.bind'); }
        finally { setBusy(false); }
      };

      const doMove = async (key, rel) => {
        const to = moveSel[key];
        if (!to || to === key || !rel || busy) return;
        setBusy(true); setErr('');
        try {
          await novelCall('files.move', { key, rel, to });
          toast(tr('libMoved'), 'ok');
          await load();
        } catch (e) { fail(e, 'files.move'); }
        finally { setBusy(false); }
      };

      const fillCreateHint = (hint) => {
        const dir = hint && typeof hint.dir === 'string' ? hint.dir : '';
        const name = (hint && hint.name) || '';
        setNewPath(dir ? `${dir}/${name}` : name);
      };

      const fileRow = (f, deletable) => h('div', { key: f.rel, className: `${NS}-actions` },
        h('span', null, f.rel),
        h('button', { className: `${NS}-link`, disabled: busy, onClick: () => openFile(f.rel) }, tr('libFileOpen')),
        deletable ? h('button', { className: `${NS}-link`, disabled: busy, onClick: () => doDelete(f.rel) }, tr('libFileDelete')) : null);

      if (!check) {
        return h('div', null,
          err ? h('p', { className: `${NS}-error` }, `${tr('libCheckTitle')}: ${err}`) : null,
          busy ? h('p', { className: `${NS}-muted` }, tr('libBusy')) : null);
      }

      const items = check.items || [];
      const others = check.others || [];
      const checkKeys = items.map((it) => it.key);

      return h('div', null,
        libConfirmBar(tr, ask, setAsk),
        h('div', { className: `${NS}-actions` },
          h('button', { className: `${NS}-primary`, disabled: busy, onClick: load }, tr('libReload'))),
        err ? h('p', { className: `${NS}-error` }, `${tr('libCheckTitle')}: ${err}`) : null,
        busy ? h('p', { className: `${NS}-muted` }, tr('libBusy')) : null,
        items.map((it) => it.multi
          ? h('div', { key: it.key, className: `${NS}-card` },
            h('div', { className: `${NS}-card-head` },
              h('b', null, it.key),
              h('span', { className: `${NS}-badge` }, tr('libCheckCount', { n: it.count || 0 })),
              h('span', { className: `${NS}-muted` }, it.note || '')),
            (it.files || []).length
              ? h('div', null, it.files.map((f) => fileRow(f, !f.rel.includes('/'))))
              : h('p', { className: `${NS}-muted` }, tr('libCheckMissing')))
          : h('div', { key: it.key, className: `${NS}-card` },
            h('div', { className: `${NS}-card-head` },
              h('b', null, it.key),
              h('span', { className: `${NS}-badge ${it.exists ? `${NS}-seal` : `${NS}-warn`}` },
                tr(it.exists ? 'libCheckExists' : 'libCheckMissing')),
              h('span', { className: `${NS}-muted` }, it.note || '')),
            it.exists && it.rel
              ? h('div', null,
                fileRow({ rel: it.rel, name: it.rel }, !it.rel.includes('/')),
                h('div', { className: `${NS}-actions` },
                  h('span', { className: `${NS}-muted` }, tr('libMoveTo')),
                  h('select', {
                    className: `${NS}-input`, value: moveSel[it.key] || '', disabled: busy,
                    onChange: (e) => setMoveSel({ ...moveSel, [it.key]: e.target.value }),
                  },
                    h('option', { value: '' }, '—'),
                    checkKeys.filter((k) => k !== it.key).map((k) => h('option', { key: k, value: k }, k))),
                  h('button', {
                    className: `${NS}-link`, disabled: busy || !moveSel[it.key] || moveSel[it.key] === it.key,
                    onClick: () => doMove(it.key, it.rel),
                  }, tr('libMove'))))
              : h('div', { className: `${NS}-actions` },
                h('button', {
                  className: `${NS}-link`, disabled: busy,
                  onClick: () => fillCreateHint(it.createHint),
                }, tr('libCreateHint')),
                it.createHint && it.createHint.name
                  ? h('span', { className: `${NS}-muted` },
                    `${(it.createHint.dir ? `${it.createHint.dir}/` : '') + it.createHint.name}`)
                  : null))),
        h('h4', null, tr('libOthers')),
        others.length
          ? h('div', null, others.map((f) => h('div', { key: f.rel, className: `${NS}-actions` },
            h('span', null, f.rel),
            h('select', {
              className: `${NS}-input`, value: bindSel[f.rel] || '', disabled: busy,
              onChange: (e) => setBindSel({ ...bindSel, [f.rel]: e.target.value }),
            },
              h('option', { value: '' }, '—'),
              checkKeys.map((k) => h('option', { key: k, value: k }, k))),
            h('button', { className: `${NS}-link`, disabled: busy || !bindSel[f.rel], onClick: () => doBind(f.rel) }, tr('libBind')),
            h('button', { className: `${NS}-link`, disabled: busy, onClick: () => openFile(f.rel) }, tr('libFileOpen')),
            !f.rel.includes('/') ? h('button', { className: `${NS}-link`, disabled: busy, onClick: () => doDelete(f.rel) }, tr('libFileDelete')) : null)))
          : h('p', { className: `${NS}-muted` }, tr('libOthersEmpty')),
        h('h4', null, tr('libCreateTitle')),
        h('div', { className: `${NS}-form` },
          h('input', {
            className: `${NS}-input`, type: 'text', value: newPath, list: `${NS}-lib-dirs`,
            placeholder: tr('libCreatePathPh'), onChange: (e) => setNewPath(e.target.value),
          }),
          h('datalist', { id: `${NS}-lib-dirs` }, dirs.map((d) => h('option', { key: d, value: d }))),
          h('textarea', { className: `${NS}-input`, rows: 4, value: newText, placeholder: tr('libCreateContentPh'), onChange: (e) => setNewText(e.target.value) }),
          h('button', { className: `${NS}-primary`, disabled: busy || !newPath.trim(), onClick: doCreate }, tr('libCreate'))),
        editor ? h('div', { className: `${NS}-card` },
          h('div', { className: `${NS}-card-head` },
            h('b', null, editor.path),
            h('span', { className: editor.text === editor.saved ? `${NS}-muted` : `${NS}-warn` },
              tr(editor.text === editor.saved ? 'libEditorClean' : 'libEditorDirty')),
            h('button', { className: `${NS}-link`, disabled: busy, onClick: () => setEditor(null) }, tr('libEditorClose'))),
          h('textarea', {
            className: `${NS}-input`, rows: 12, value: editor.text,
            onChange: (e) => setEditor({ ...editor, text: e.target.value }),
          }),
          h('div', { className: `${NS}-actions` },
            h('button', { className: `${NS}-primary`, disabled: busy || editor.text === editor.saved, onClick: saveEditor }, tr('libEditorSave')),
            h('input', {
              className: `${NS}-input`, type: 'text', value: appendText,
              placeholder: tr('libEditorAppendPh'), onChange: (e) => setAppendText(e.target.value),
            }),
            h('button', { className: `${NS}-link`, disabled: busy || appendText === '', onClick: appendEditor }, tr('libEditorAppend'))))
          : null);
    }

    function LibraryView(props) {
      const { t, work } = props;
      const tr = libTr(t);
      const [tab, setTab] = React.useState('learn');
      if (!work) {
        return h('div', { className: `${NS}-view` },
          h('h3', null, tr('libTitle')),
          h('p', { className: `${NS}-empty` }, tr('libNoWork')));
      }
      const Comp = tab === 'rules' ? RulesTab : tab === 'files' ? FilesTab : LearnTab;
      return h('div', { className: `${NS}-view` },
        h('h3', null, tr('libTitle')),
        h('div', { className: `${NS}-tabs` }, LIB_TABS.map(([id, key]) =>
          h('button', {
            key: id, className: `${NS}-tab${tab === id ? ' is-now' : ''}`,
            onClick: () => setTab(id),
          }, tr(key)))),
        h(Comp, props));
    }

    // ─────────────────────────────────────────────────────────────────────
    // 聊天壳（ChatView + 渲染 helpers）——经 ctx.sessions 浏览/续聊 DSH 会话。
    // 事件形状经 dsh-session SessionEventMap + session-controller contract 实证：
    //   user/message.data = UserMessage 本体 {content:ContentBlock[]}（无 .message 嵌套）；
    //   assistant/message.data.message.content 同构；tool/call.data={callId,name,arguments(JSON串)}；
    //   tool/result.data={message:ToolResultMessage,error?}；transient={type:'transient',event:{data:{attemptId,turn,step,chunk}}}。
    // settle 由 eventSource 内部完成（按 attemptId 滤 transient + 按 seq 插持久 entry）；
    // 这里每次 subscribe 通知全量重读 getSnapshot().entries，React 直接 re-render。
    // ─────────────────────────────────────────────────────────────────────

    function chatIsInjection(text) {
      // 稳定白名单口径：以 < 或 [ 开头＝系统/注入包装（openviking、system-reminder、
      // memsearch、插件注入…等一切 XML/方括号包装），一律隐藏；另加 ledger 纯文本标记兜底。
      const t = String(text || '').replace(/^\s+/, '');
      if (/^[<[]/.test(t)) return true;
      return /^(The following project-ledger facts|## 项目台账：这是一个未纳入台账)/.test(t);
    }

    function chatBlocksToText(content) {
      if (!Array.isArray(content)) return '';
      return content
        .filter((b) => b && typeof b.text === 'string' && b.type === 'text')
        .map((b) => b.text)
        .join('\n\n');
    }

    function chatRenderEvent(ev, key) {
      const d = (ev && ev.data) || {};
      switch (ev && ev.type) {
        case 'user/message': {
          const text = chatBlocksToText(d.content);
          if (!text || chatIsInjection(text)) return null;
          return h('div', { key, className: `${NS}-chat-msg is-user` }, text);
        }
        case 'assistant/message': {
          const text = chatBlocksToText(d.message && d.message.content);
          if (!text && d.interrupted !== true) return null;
          if (text && chatIsInjection(text)) return null;
          return h('div', { key, className: `${NS}-chat-msg is-assistant` },
            text, d.interrupted ? h('em', null, '（已中断）') : null);
        }
        case 'tool/call': {
          let args = '';
          try {
            const p = JSON.parse(d.arguments || '{}');
            args = Object.keys(p).slice(0, 3).map((k) => `${k}=${JSON.stringify(p[k]).slice(0, 40)}`).join(' ');
          } catch (e) { args = String(d.arguments || '').slice(0, 60); }
          return h('div', { key, className: `${NS}-chat-tool` }, `🔧 ${d.name || '?'}${args ? ' ' + args : ''}`);
        }
        case 'tool/result': {
          const m = d.message || {};
          const text = chatBlocksToText(m.content);
          const bad = m.isError === true || d.error;
          return h('div', { key, className: `${NS}-chat-tool${bad ? ' is-err' : ''}` },
            `↩ ${m.toolCallId || (m.source && m.source.callId) || ''}`,
            d.error ? h('span', null, ` ❌ ${d.error.name || ''} ${d.error.reason || ''}`) : null,
            text ? h('span', null, ` ${text.slice(0, 200)}`) : null);
        }
        default: return null;
      }
    }

    function chatBuildRows(entries) {
      const rows = [];
      let stream = null;
      const flush = () => { if (stream) { rows.push(stream); stream = null; } };
      (entries || []).forEach((entry, i) => {
        if (entry && entry.type === 'transient' && entry.event) {
          const d = entry.event.data || {};
          const chunk = d.chunk || {};
          if (!stream || stream.attemptId !== d.attemptId) {
            flush();
            stream = { kind: 'stream', attemptId: d.attemptId, key: `st-${i}`, blocks: [] };
          }
          const idx = chunk.index || 0;
          const prev = stream.blocks[idx] || { kind: 'text', text: '' };
          if (chunk.type === 'block-start') stream.blocks[idx] = { kind: chunk.blockType === 'reasoning' ? 'reasoning' : 'text', text: '' };
          else if (chunk.type === 'text-delta') stream.blocks[idx] = { kind: 'text', text: (prev.kind === 'text' ? prev.text : '') + (chunk.text || '') };
          else if (chunk.type === 'reasoning-delta') stream.blocks[idx] = { kind: 'reasoning', text: (prev.kind === 'reasoning' ? prev.text : '') + (chunk.text || '') };
          else if (chunk.type === 'block-end' && chunk.block) stream.blocks[idx] = { kind: chunk.block.type === 'reasoning' ? 'reasoning' : 'text', text: chatBlocksToText([chunk.block]) };
        } else if (entry && entry.type === 'event' && entry.event) {
          // 持久化 assistant/message 到达即取代同文流式气泡（去重）；其他事件先 flush 流式。
          if (entry.event.type === 'assistant/message') stream = null; else flush();
          const node = chatRenderEvent(entry.event, `e-${i}-${entry.event.seq}`);
          if (node) rows.push({ kind: 'event', key: `e-${i}`, node });
        }
      });
      flush();
      return rows;
    }

    function ChatMessageList(props) {
      const binding = props.binding;
      const t = props.t;
      const [win, setWin] = React.useState(null);
      const eventSource = binding && binding.eventSource;
      React.useEffect(() => {
        if (!eventSource || typeof eventSource.subscribe !== 'function') return undefined;
        const update = () => { try { setWin(Object.assign({}, eventSource.getSnapshot())); } catch (e) { /* ignore */ } };
        update();
        let unsub;
        try { unsub = eventSource.subscribe(update); } catch (e) { return undefined; }
        return () => { if (typeof unsub === 'function') { try { unsub(); } catch (e) { /* ignore */ } } };
      }, [eventSource]);
      if (!win) return h('div', { className: `${NS}-chat-empty` }, t('chatConnecting'));
      const loadOlder = () => { try { if (binding && binding.session && binding.session.loadOlder) binding.session.loadOlder(); } catch (e) { /* ignore */ } };
      const rows = chatBuildRows(win.entries);
      return h('div', { className: `${NS}-chat-logwrap` },
        win.hasMore
          ? h('div', { className: `${NS}-chat-more` }, h('button', { className: `${NS}-chat-morebtn`, onClick: loadOlder }, t('chatLoadOlder')))
          : null,
        rows.length
          ? h('div', { className: `${NS}-chat-log` }, rows.map((r) => {
              if (r.kind === 'stream') {
                const txt = (r.blocks || []).filter((b) => b && b.kind === 'text').map((b) => b.text).join('\n\n');
                return txt ? h('div', { key: r.key, className: `${NS}-chat-msg is-assistant is-streaming` }, txt, ' ▍') : null;
              }
              return r.node;
            }))
          : h('div', { className: `${NS}-chat-empty` }, t('chatEmptyConv')));
    }

    // 内容公司项目根（治本：聊天会话 cwd 作用域，避免绑到 desktop 宿主会话）。
    // 优先从会话列表发现真实 cwd，兜底本机路径。
    const CC_CWD_FALLBACK = '/Users/wingzb/deepseek-harness/content-company';

    // ── 群聊专家讨论编排（理想版）：席位专属会话缓存＋persona 拉取＋steer＋assistant 轮询 ──
    // seatId → 专属会话 id（懒建并缓存；cwd 沿用聊天作用域，避免绑到 desktop 宿主会话）。
    const ccSeatSessions = new Map();
    // persona 缓存：null=未拉取；{}=已拉取（可能为空）。拉取失败降级为不带 persona。
    let ccSeatPersonas = null;

    // GET /api/content-company/seats（契约 {seats:[{id,name,persona}]}）；失败降级空 persona。
    async function ccFetchSeatPersonas() {
      if (ccSeatPersonas) return ccSeatPersonas;
      const map = {};
      try {
        const v = await callGet('seats');
        const seats = (v && v.seats) || (Array.isArray(v) ? v : []);
        for (const s of seats) {
          if (s && s.id != null) map[String(s.id)] = String(s.persona || '');
        }
      } catch (e) { report('seats:fail', (e && e.message) || String(e)); }
      ccSeatPersonas = map;
      return map;
    }

    // 懒建席位专属会话（cwd 沿用治本作用域）。
    async function ccEnsureSeatSession(seatId, cwd) {
      const cached = ccSeatSessions.get(seatId);
      if (cached) return cached;
      if (!SESSIONS || !SESSIONS.create) throw new Error('sessions unavailable');
      const sid = await SESSIONS.create({ cwd: cwd || CC_CWD_FALLBACK });
      if (sid) ccSeatSessions.set(seatId, sid);
      return sid;
    }

    // 讨论提示词：persona＋角色＋议题＋迄今转录＋指令。persona 缺失时自动省略（降级）。
    function ccBuildDiscussionPrompt(seatName, topicText, transcript, persona) {
      const lines = [];
      if (persona) lines.push(`【你的角色设定】\n${persona}\n`);
      lines.push(`你正在参加一场专家讨论，你是「${seatName}」。`);
      lines.push(`议题：${topicText}\n`);
      if (transcript.length) {
        lines.push('迄今转录：');
        for (const item of transcript) lines.push(`【${item.name}】${item.text}`);
        lines.push('');
      }
      lines.push('请基于你的专业视角给出你的意见（简洁、直接、可执行）。');
      return lines.join('\n');
    }

    // 轮询会话事件流：等待 seq>baseline 的首个非空持久化 assistant/message（本轮最终应答）。单轮超时显式报。
    function ccWaitAssistant(eventSource, baselineSeq, timeoutMs, timeoutMsg) {
      return new Promise((resolve, reject) => {
        const start = Date.now();
        let stopped = false;
        const tick = () => {
          if (stopped) return;
          let text = '';
          try {
            const snap = eventSource.getSnapshot();
            const entries = (snap && snap.entries) || [];
            for (let i = entries.length - 1; i >= 0; i--) {
              const e = entries[i];
              if (e && e.type === 'event' && e.event && e.event.type === 'assistant/message'
                  && typeof e.event.seq === 'number' && e.event.seq > baselineSeq && e.event.interrupted !== true) {
                const t = chatBlocksToText(e.event.data && e.event.data.message && e.event.data.message.content);
                if (t) { text = t; break; }
              }
            }
          } catch (e) { /* 轮询错误忽略，下轮再试 */ }
          if (text) { stopped = true; resolve(text); return; }
          if (Date.now() - start > timeoutMs) { stopped = true; reject(new Error(timeoutMsg)); return; }
          setTimeout(tick, 400);
        };
        tick();
      });
    }

    // steer 进席位专属会话并等待应答：retain→baseline seq→prompt→轮询→release。返回 {seatId,seatName,text}。
    async function ccSteerSeat(seat, topicText, transcript, persona, cwd, timeoutMsg) {
      const seatName = ccExpertName(seat);
      const sid = await ccEnsureSeatSession(seat.id, cwd);
      const ref = SESSIONS.retain(sid, { source: 'content-company' });
      try {
        const binding = await ref.ready;
        const es = binding.eventSource;
        let baseline = 0; // baseline 之后的事件即本轮应答
        try {
          const snap = es.getSnapshot();
          for (const e of ((snap && snap.entries) || [])) {
            if (e && e.type === 'event' && e.event && typeof e.event.seq === 'number' && e.event.seq > baseline) baseline = e.event.seq;
          }
        } catch (e) { /* ignore */ }
        const promptText = ccBuildDiscussionPrompt(seatName, topicText, transcript, persona);
        await binding.session.prompt([{ type: 'text', text: promptText }], 'queue');
        const text = await ccWaitAssistant(es, baseline, 120000, timeoutMsg);
        return { seatId: seat.id, seatName, text };
      } finally {
        try { ref.release(); } catch (e) { /* ignore */ }
      }
    }

    // 专家讨论转录：议题气泡＋逐专家气泡（思考中/应答/错误）。
    function DiscTranscript(props) {
      const disc = props.disc;
      const t = props.t;
      return h('div', { className: `${NS}-disc-log` }, (disc.items || []).map((it, i) => {
        if (it.kind === 'topic') return h('div', { key: `d-${i}`, className: `${NS}-chat-msg is-user` }, it.text);
        if (it.kind === 'thinking') return h('div', { key: `d-${i}`, className: `${NS}-disc-bubble is-thinking` }, h('b', null, it.name), ' ', t('thinking'));
        if (it.kind === 'expert') return h('div', { key: `d-${i}`, className: `${NS}-disc-bubble` }, h('b', { className: `${NS}-disc-seat` }, it.name), h('div', null, it.text));
        if (it.kind === 'error') return h('div', { key: `d-${i}`, className: `${NS}-disc-bubble is-err` }, h('b', null, it.name), ' ', it.text);
        return null;
      }));
    }

    // ChatView：专家驱动（群聊＋专家互答讨论）。单选→专属会话；多选→讨论编排。
    // 受保护机制不动：cwd 作用域绑定（ccCwdRef）、chatIsInjection 白名单、流式去重（chatBuildRows/ChatMessageList）、SESSIONS null 处理。
    function ChatView(props) {
      const t = props.t;
      const work = props.work;
      const { sel: expertSel, ver: expertVer } = useExpertSel();
      const [sessionId, setSessionId] = React.useState('');
      const [binding, setBinding] = React.useState(null);
      const [draft, setDraft] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [err, setErr] = React.useState('');
      const [disc, setDisc] = React.useState(null); // 专家讨论转录：null=空闲
      const refRef = React.useRef(null);
      const ccCwdRef = React.useRef('');

      // 会话列表：仅用于发现 content-company cwd（治本作用域）；title 是客户端富化字段，必须经 ctx.sessions.list。
      React.useEffect(() => {
        if (!SESSIONS || !SESSIONS.list) return undefined;
        let alive = true;
        const update = () => {
          if (!alive) return;
          try {
            const snap = SESSIONS.list.getSnapshot();
            const byId = snap.byId || {};
            const list = (snap.ids || []).map((id) => byId[id] || {});
            const cc = list.filter((s) => /(^|\/)content-company$/.test(String(s.cwd || '')));
            ccCwdRef.current = (cc[0] && cc[0].cwd) || CC_CWD_FALLBACK;
          } catch (e) { report('chat:list', e.message); }
        };
        update();
        let unsub;
        try { unsub = SESSIONS.list.subscribe(update); } catch (e) { /* ignore */ }
        return () => { alive = false; if (typeof unsub === 'function') { try { unsub(); } catch (e) { /* ignore */ } } };
      }, []);

      // 单选专家 → 懒建并绑定该专家专属会话（cwd 沿用治本作用域）；退出讨论模式。
      React.useEffect(() => {
        const experts = CC_EXPERTS.filter((e) => expertSel.has(e.id));
        if (experts.length !== 1) return undefined;
        let alive = true;
        const seat = experts[0];
        ccEnsureSeatSession(seat.id, ccCwdRef.current)
          .then((sid) => { if (alive && sid) { setSessionId(sid); setDisc(null); } })
          .catch((e) => { if (alive) setErr(String((e && e.message) || e)); });
        return () => { alive = false; };
      }, [expertVer]);

      // 多选专家 → 退出单会话模式（清 binding）；讨论由发送/▶按钮触发。
      React.useEffect(() => {
        const experts = CC_EXPERTS.filter((e) => expertSel.has(e.id));
        if (experts.length >= 2) { setSessionId(''); setBinding(null); }
      }, [expertVer]);

      // 选中会话 → retain → binding（retain 自动开流；切换/卸载 release）。
      React.useEffect(() => {
        if (!SESSIONS || !sessionId) { setBinding(null); return undefined; }
        let alive = true;
        if (refRef.current) { try { refRef.current.release(); } catch (e) { /* ignore */ } refRef.current = null; }
        let ref = null;
        try { ref = SESSIONS.retain(sessionId, { source: 'content-company' }); }
        catch (e) { setErr(String((e && e.message) || e)); return undefined; }
        refRef.current = ref;
        setBinding(null);
        Promise.resolve(ref.ready)
          .then((b) => { if (alive) { setBinding(b); setErr(''); } })
          .catch((e) => { if (alive) setErr(String((e && e.message) || e)); });
        return () => { alive = false; };
      }, [sessionId]);

      // 卸载释放 retain
      React.useEffect(() => () => {
        if (refRef.current) { try { refRef.current.release(); } catch (e) { /* ignore */ } refRef.current = null; }
      }, []);

      // 讨论编排循环（理想版）：议题 → discussions/create（best-effort，需 work）→ 逐席 ccSteerSeat（persona＋议题＋转录）→ 追加转录 → discussions/reply 落库。
      const runDiscussion = (topicText) => {
        const seats = CC_EXPERTS.filter((e) => expertSel.has(e.id));
        if (seats.length < 2 || !topicText || busy) return;
        setBusy(true); setErr(''); setDraft('');
        setDisc({ items: [{ kind: 'topic', text: topicText }], running: true });
        (async () => {
          let discussionId = null;
          if (work) {
            try {
              const v = await call('discussions/create', { work, topic: topicText, seats: seats.map((s) => s.id) });
              discussionId = (v && v.discussion && v.discussion.id) || null;
            } catch (e) { report('discussions/create:fail', (e && e.message) || String(e)); }
          }
          const personas = await ccFetchSeatPersonas();
          const transcript = [];
          for (const seat of seats) {
            const seatName = ccExpertName(seat);
            setDisc((d) => (d ? { ...d, items: [...d.items, { kind: 'thinking', seatId: seat.id, name: seatName }] } : d));
            try {
              const res = await ccSteerSeat(seat, topicText, transcript, personas[seat.id] || '', ccCwdRef.current, t('discRoundTimeout'));
              transcript.push({ name: res.seatName, text: res.text });
              setDisc((d) => (d ? {
                ...d,
                items: [...d.items.filter((it) => !(it.kind === 'thinking' && it.seatId === seat.id)), { kind: 'expert', seatId: seat.id, name: res.seatName, text: res.text }],
              } : d));
              if (discussionId) {
                try { await call('discussions/reply', { work, id: discussionId, seat: seat.id, text: res.text }); }
                catch (e) { report('discussions/reply:fail', (e && e.message) || String(e)); }
              }
            } catch (e) {
              const msg = String((e && e.message) || e);
              setDisc((d) => (d ? {
                ...d,
                items: [...d.items.filter((it) => !(it.kind === 'thinking' && it.seatId === seat.id)), { kind: 'error', seatId: seat.id, name: seatName, text: msg }],
              } : d));
            }
          }
          setDisc((d) => (d ? { ...d, running: false } : d));
          setBusy(false);
        })();
      };

      // 发送：多选→讨论；单选→专属会话；无选→提示。
      const send = () => {
        const text = draft.trim();
        if (!text || busy) return;
        const n = CC_EXPERTS.filter((e) => expertSel.has(e.id)).length;
        if (n >= 2) { runDiscussion(text); return; }
        if (n === 1) {
          if (!binding) return;
          setBusy(true); setErr('');
          Promise.resolve()
            .then(() => binding.session.prompt([{ type: 'text', text }], 'queue'))
            .then((res) => {
              if (res && res.ok === false) {
                const e = res.error || {};
                setErr(String(e.message || e.reason || e.name || 'prompt rejected'));
              } else { setDraft(''); }
            })
            .catch((e) => setErr(String((e && e.message) || e)))
            .then(() => setBusy(false));
          return;
        }
        setErr(t('chatPickExpert'));
      };

      if (!SESSIONS) return h('div', { className: `${NS}-chat-empty` }, t('chatNoSvc'));

      const selExperts = CC_EXPERTS.filter((e) => expertSel.has(e.id));
      const names = selExperts.map((e) => ccExpertName(e));
      const header = names.length === 0
        ? t('chatPickExpert')
        : names.length === 1
          ? t('chatSolo').replace('{name}', names[0])
          : t('chatGroupTpl').replace('{n}', String(names.length)).replace('{names}', names.join('、'));
      const discRunning = !!(disc && disc.running);
      const sendDisabled = busy || discRunning || !draft.trim() || selExperts.length === 0 || (selExperts.length === 1 && !binding);

      return h('div', { className: `${NS}-chat` },
        h('div', { className: `${NS}-chat-bar` },
          h('span', { className: `${NS}-chat-header` }, header),
          selExperts.length >= 2
            ? h('button', { className: `${NS}-disc-start`, onClick: () => runDiscussion(draft.trim()), disabled: busy || !draft.trim() }, t('startDiscussion'))
            : null),
        err ? h('div', { className: `${NS}-chat-err` }, err) : null,
        h('div', { className: `${NS}-chat-main` },
          disc && selExperts.length >= 2
            ? h(DiscTranscript, { disc, t })
            : selExperts.length === 1
              ? (binding
                  ? h(ChatMessageList, { binding, t })
                  : h('div', { className: `${NS}-chat-empty` }, sessionId ? t('chatConnecting') : t('chatEmpty')))
              : selExperts.length >= 2
                ? h('div', { className: `${NS}-chat-empty` }, t('discPrompt'))
                : h('div', { className: `${NS}-chat-empty` }, t('chatPickExpert'))),
        h('div', { className: `${NS}-chat-input` },
          h('textarea', {
            className: `${NS}-chat-textarea`, value: draft, placeholder: t('chatPh'), rows: 2,
            onChange: (e) => setDraft(e.target.value),
            onKeyDown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } },
          }),
          h('button', { className: `${NS}-chat-send`, onClick: send, disabled: sendDisabled }, busy || discRunning ? '…' : t('chatSend'))));
    }

    const VIEW_COMPONENTS = {
      M1: WorksView, M2: OverviewView, M3: TopicsView, M4: RecruitView, M5: FlowView,
      M6: BoardView, M7: SeatsWorkbenchView, M8: DiscussView, M9: DecisionView,
      M10: StudioView, M11: SwitchBarView, progress: ProgressView, costs: CostsView, gates: GatesView,
      comic: ComicWorkbenchView,
      art: ArtWorkbenchView,
      board: ChapterBoardView,
      draft: DraftView,
      library: LibraryView,
      chat: ChatView,
    };

    const INLINE_VIEWS = { M0: ShellView, ...VIEW_COMPONENTS };
    if (typeof window !== 'undefined') {
      const reg = (window.__DSH_CC_VIEWS__ = window.__DSH_CC_VIEWS__ || {});
      for (const viewId of Object.keys(INLINE_VIEWS)) {
        if (typeof reg[viewId] !== 'function') reg[viewId] = INLINE_VIEWS[viewId];
      }
      try { window.__DSH_CC_BUILD_TAG__ = BUILD_TAG; } catch { /* ignore */ }
    }

    // token CSS（暖纸/墨字/主按钮/朱印——朱印只用于「已确定/已定稿」）。
    // 惰性注入：document.head 不存在（node 测试桩）时静默跳过。
    const CSS = `
.${NS}-entry{display:inline-flex;align-items:center;gap:6px;background:none;border:none;color:inherit;cursor:pointer;font:inherit;padding:6px 8px}
.${NS}-overlay{position:fixed;inset:0;z-index:9000;display:flex;align-items:stretch;justify-content:flex-end}
.${NS}-scrim{position:absolute;inset:0;background:rgba(42,38,32,.35)}
.${NS}-shell{position:relative;display:flex;flex-direction:column;width:min(1080px,94vw);height:100%;background:#f7f2e9;color:#2a2620;box-shadow:-8px 0 32px rgba(42,38,32,.25);font-size:14px;line-height:1.5}
.${NS}-topbar{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #d8cfbf;background:#f1e9db}
.${NS}-topbar-title{font-size:16px}
.${NS}-work-select,.${NS}-operator-input,.${NS}-input{background:#fffdf8;border:1px solid #d8cfbf;border-radius:6px;color:#2a2620;padding:5px 8px;font:inherit;max-width:220px}
.${NS}-operator{display:inline-flex;align-items:center;gap:4px;color:#8a8177}
.${NS}-close{margin-left:auto;background:none;border:1px solid #d8cfbf;border-radius:6px;color:inherit;cursor:pointer;padding:4px 10px}
.${NS}-body{display:flex;flex:1;min-height:0}
.${NS}-nav{display:flex;flex-direction:column;gap:2px;padding:10px 6px;border-right:1px solid #d8cfbf;background:#f1e9db;overflow-y:auto}
.${NS}-nav-item{background:none;border:none;border-radius:6px;color:#2a2620;cursor:pointer;font:inherit;padding:7px 12px;text-align:left}
.${NS}-nav-item.is-now{background:#0a6cc2;color:#fff}
.${NS}-content{flex:1;min-width:0;overflow-y:auto;padding:14px 18px}
.${NS}-view h3{margin:0 0 10px}
.${NS}-card-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}
.${NS}-card{background:#fffdf8;border:1px solid #d8cfbf;border-radius:8px;display:flex;flex-direction:column;gap:6px;padding:10px 12px}
.${NS}-card.is-error{border-color:#b03a2e}
.${NS}-card-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.${NS}-badge{background:#efe6d5;border-radius:999px;color:#2a2620;font-size:12px;padding:1px 8px}
.${NS}-pill{border-radius:999px;font-size:12px;padding:1px 8px;background:#efe6d5}
.${NS}-pill.is-busy{background:#0a6cc2;color:#fff}
.${NS}-muted{color:#8a8177}
.${NS}-ok{color:#2e7d4f}
.${NS}-warn{color:#a6611a}
.${NS}-error{color:#b03a2e}
.${NS}-draft-cols{display:flex;gap:14px;align-items:flex-start;margin-top:8px}
.${NS}-draft-side{flex:0 0 230px;max-height:68vh;overflow-y:auto;border-right:1px solid #d8cfbf;padding-right:10px}
.${NS}-draft-chapter{margin-bottom:4px}
.${NS}-draft-chapter.is-now>.${NS}-link{font-weight:700;color:#0a6cc2}
.${NS}-draft-items{margin:2px 0 6px 12px;display:flex;flex-direction:column;gap:3px}
.${NS}-draft-item{display:flex;align-items:center;gap:6px;font-size:13px}
.${NS}-draft-item>.${NS}-link{flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${NS}-draft-item>.${NS}-link.is-now{font-weight:700;color:#0a6cc2}
.${NS}-draft-main{flex:1;min-width:0}
.${NS}-draft-segs{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.${NS}-seg{display:flex;gap:8px;align-items:flex-start;background:#fffdf8;border:1px solid #d8cfbf;border-left:3px solid #d8cfbf;border-radius:6px;padding:8px 10px}
.${NS}-seg.is-good{border-left-color:#2e7d4f}
.${NS}-seg.is-bad{border-left-color:#b03a2e}
.${NS}-seg-pick{flex:0 0 auto;margin-top:3px}
.${NS}-seg-text{flex:1;min-width:0;white-space:pre-wrap;word-break:break-word}
.${NS}-seg-ops{flex:0 0 auto;display:flex;gap:2px}
.${NS}-seal{border:2px solid #b03a2e;border-radius:6px;color:#b03a2e;font-weight:700;padding:0 6px;transform:rotate(-4deg)}
.${NS}-focusbar{display:flex;gap:16px;background:#fffdf8;border:1px solid #d8cfbf;border-radius:8px;margin-bottom:10px;padding:8px 12px}
.${NS}-track{display:flex;gap:8px;flex-wrap:wrap}
.${NS}-track-stage{background:#fffdf8;border:1px solid #d8cfbf;border-radius:8px;color:#2a2620;cursor:pointer;display:flex;flex-direction:column;gap:2px;font:inherit;min-width:120px;padding:8px 10px;text-align:left}
.${NS}-track-stage.is-active{border-color:#0a6cc2}
.${NS}-track-stage.is-finalized{border-color:#b03a2e}
.${NS}-track-stage.is-locked{opacity:.55}
.${NS}-track-stage.is-now{outline:2px solid #0a6cc2}
.${NS}-stage-detail{background:#fffdf8;border:1px solid #d8cfbf;border-radius:8px;margin-top:10px;padding:8px 12px}
.${NS}-form{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.${NS}-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.${NS}-primary{background:#0a6cc2;border:none;border-radius:6px;color:#fff;cursor:pointer;font:inherit;padding:6px 12px}
.${NS}-primary:disabled{opacity:.5;cursor:default}
.${NS}-board{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.${NS}-board-col{background:#f1e9db;border:1px solid #d8cfbf;border-radius:8px;display:flex;flex-direction:column;gap:8px;min-height:180px;padding:8px}
.${NS}-list{display:flex;flex-direction:column;gap:4px;margin:0;padding:0 0 0 16px}
.${NS}-link{background:none;border:none;color:#0a6cc2;cursor:pointer;font:inherit;padding:0;text-decoration:underline}
.${NS}-gate-check{align-items:center;display:inline-flex;gap:4px;margin-right:12px}
.${NS}-flow-stage{border-bottom:1px dashed #d8cfbf;padding:8px 0}
.${NS}-switchbar{display:flex;flex-direction:column;gap:8px}
.${NS}-switch{align-items:center;display:inline-flex;gap:6px}
.${NS}-switch button{background:#efe6d5;border:1px solid #d8cfbf;border-radius:999px;color:#2a2620;cursor:pointer;font:inherit;padding:2px 10px}
.${NS}-switch.is-on button{background:#0a6cc2;border-color:#0a6cc2;color:#fff}
.${NS}-switchbar.is-compact .${NS}-actions{margin:0}
.${NS}-pre{background:#2a2620;border-radius:8px;color:#f7f2e9;font-size:12px;max-height:260px;overflow:auto;padding:8px 10px;white-space:pre-wrap}
.${NS}-pre.is-after{border:1px dashed #8a8177}
.${NS}-notes{display:flex;flex-direction:column;gap:4px;list-style:none;margin:0 0 10px;padding:0}
.${NS}-note{border-radius:6px;font-size:13px;padding:4px 10px}
.${NS}-note.is-info{background:#efe6d5}
.${NS}-note.is-ok{background:#dff0e5;color:#2e7d4f}
.${NS}-note.is-error{background:#f6dcd8;color:#b03a2e}
.${NS}-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
.${NS}-tab{background:#fffdf8;border:1px solid #d8cfbf;border-radius:999px;color:#2a2620;cursor:pointer;font:inherit;padding:4px 12px}
.${NS}-tab.is-now{background:#0a6cc2;border-color:#0a6cc2;color:#fff}
.${NS}-empty{color:#8a8177}
.${NS}-foot{color:#8a8177;display:flex;gap:10px;font-size:12px;padding:8px 14px}
.${NS}-reload{background:none;border:1px solid #d8cfbf;border-radius:6px;color:inherit;cursor:pointer;font:inherit;padding:2px 10px}
.${NS}-cost-table{border-collapse:collapse;width:100%}
.${NS}-cost-table td,.${NS}-cost-table th{border-bottom:1px solid #d8cfbf;padding:4px 8px;text-align:left}
.${NS}-stagechip{border:1px solid #d8cfbf;border-radius:6px;color:#8a8177;font-size:12px;padding:2px 8px}
.${NS}-stagechip.is-done{color:#2e7d4f;border-color:#2e7d4f}
.${NS}-stagechip.is-current{background:#0a6cc2;border-color:#0a6cc2;color:#fff}
.${NS}-stagechip.is-gate{border-style:dashed}
.${NS}-tree{display:flex;flex-direction:column;gap:2px}
.${NS}-treeRow{align-items:center;border-radius:6px;cursor:pointer;display:flex;gap:6px;padding:4px 6px}
.${NS}-treeRow:hover{background:#efe6d5}
.${NS}-treeRow.lv2{font-size:13px}
.${NS}-treeCaret{color:#8a8177;display:inline-block;width:12px}
.${NS}-treeTitle{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.${NS}-treeCount{color:#8a8177;font-size:12px;margin-left:auto;white-space:nowrap}
.${NS}-treeKids{border-left:1px dashed #d8cfbf;margin-left:16px;padding-left:8px}
.${NS}-treeTasks{border-left:1px dashed #d8cfbf;margin-left:14px;padding:2px 0 2px 10px}
.${NS}-treeTask{color:#4a453d;font-size:12px;overflow:hidden;padding:2px 0;text-overflow:ellipsis;white-space:nowrap}
.${NS}-treeTask.is-sub{color:#8a8177}
.${NS}-treeSource{color:#8a8177;font-size:12px;padding:0 6px 4px 20px}
.${NS}-gate-pending{display:flex;flex-direction:column;gap:10px;list-style:none;margin:0;padding:0}
.${NS}-gate-item{background:#fffdf8;border:1px solid #d8cfbf;border-radius:8px;display:flex;flex-direction:column;gap:6px;padding:10px 12px}
.${NS}-gate-pre{align-items:center;display:flex;flex-wrap:wrap;gap:6px}
.${NS}-gate-pre-item{border:1px solid #d8cfbf;border-radius:999px;color:#8a8177;font-size:12px;padding:1px 8px}
.${NS}-gate-pre-item.is-done{border-color:#2e7d4f;color:#2e7d4f}
.${NS}-gate-pre-item.is-current{background:#0a6cc2;border-color:#0a6cc2;color:#fff}
.${NS}-gate-pre-item.is-pending{border-style:dashed}
.${NS}-gate-presets{align-items:center;display:flex;flex-wrap:wrap;gap:6px}
.${NS}-gate-preset{background:#efe6d5;border:1px solid #d8cfbf;border-radius:999px;color:#2a2620;cursor:pointer;font:inherit;font-size:12px;padding:1px 10px}
.${NS}-gate-preset:hover{border-color:#0a6cc2;color:#0a6cc2}
.${NS}-gate-preset:disabled{opacity:.5;cursor:default}
.${NS}-gate-reason-input{background:#fffdf8;border:1px solid #d8cfbf;border-radius:6px;color:#2a2620;font:inherit;padding:5px 8px;width:100%}
.${NS}-gate-actions{display:flex;gap:8px}
.${NS}-gate-approve{background:#0a6cc2;border:none;border-radius:6px;color:#fff;cursor:pointer;font:inherit;padding:5px 14px}
.${NS}-gate-approve:disabled{opacity:.5;cursor:default}
.${NS}-gate-reject{background:#fffdf8;border:1px solid #b03a2e;border-radius:6px;color:#b03a2e;cursor:pointer;font:inherit;padding:5px 14px}
.${NS}-gate-reject:disabled{opacity:.5;cursor:default}
.${NS}-gate-def-table{border-collapse:collapse;width:100%}
.${NS}-gate-def-table td,.${NS}-gate-def-table th{border-bottom:1px solid #d8cfbf;padding:4px 8px;text-align:left}
.${NS}-gate-history{display:flex;flex-direction:column;gap:4px;list-style:none;margin:0;padding:0}
.${NS}-chat{display:flex;flex-direction:column;gap:8px;height:100%}
.${NS}-chat-bar{display:flex;gap:8px;align-items:center}
.${NS}-chat-select{flex:1;background:#fffdf8;border:1px solid #d8cfbf;border-radius:6px;color:#2a2620;font:inherit;padding:5px 8px}
.${NS}-chat-new{background:#efe6d5;border:1px solid #d8cfbf;border-radius:6px;color:#2a2620;cursor:pointer;font:inherit;padding:5px 12px}
.${NS}-chat-new:hover{border-color:#0a6cc2;color:#0a6cc2}
.${NS}-chat-err{color:#b03a2e;font-size:12px}
.${NS}-chat-main{flex:1;min-height:0;overflow-y:auto;border:1px solid #d8cfbf;border-radius:8px;background:#fffdf8;padding:10px}
.${NS}-chat-logwrap{display:flex;flex-direction:column;gap:8px;min-height:100%}
.${NS}-chat-more{text-align:center}
.${NS}-chat-morebtn{background:#efe6d5;border:1px solid #d8cfbf;border-radius:999px;color:#2a2620;cursor:pointer;font:inherit;font-size:12px;padding:2px 12px}
.${NS}-chat-log{display:flex;flex-direction:column;gap:8px}
.${NS}-chat-msg{border-radius:8px;padding:8px 10px;white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:1.5;max-width:88%}
.${NS}-chat-msg.is-user{background:#e7f0fa;align-self:flex-end}
.${NS}-chat-msg.is-assistant{background:#f1e9db;align-self:flex-start}
.${NS}-chat-msg.is-streaming{border:1px dashed #0a6cc2}
.${NS}-chat-tool{color:#8a8177;font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word}
.${NS}-chat-tool.is-err{color:#b03a2e}
.${NS}-chat-empty{color:#8a8177;padding:20px;text-align:center}
.${NS}-chat-input{display:flex;gap:8px;align-items:flex-end}
.${NS}-chat-textarea{flex:1;background:#fffdf8;border:1px solid #d8cfbf;border-radius:6px;color:#2a2620;font:inherit;padding:6px 8px;resize:vertical}
.${NS}-chat-send{background:#0a6cc2;border:none;border-radius:6px;color:#fff;cursor:pointer;font:inherit;padding:6px 16px}
.${NS}-chat-send:disabled{opacity:.5;cursor:default}
.${NS}-navgroup{display:flex;flex-direction:column}
.${NS}-navgroup-head{background:none;border:none;border-bottom:1px solid #e8e0d2;color:#5a5348;cursor:pointer;font:inherit;font-size:12px;font-weight:600;padding:8px 10px;text-align:left;width:100%}
.${NS}-navgroup-head:hover{color:#0a6cc2}
.${NS}-navgroup-items{display:flex;flex-direction:column}
.${NS}-syswrap{position:relative}
.${NS}-sysbtn{background:#efe6d5;border:1px solid #d8cfbf;border-radius:6px;color:#2a2620;cursor:pointer;font:inherit;padding:5px 12px}
.${NS}-sysbtn.is-open,.${NS}-sysbtn:hover{border-color:#0a6cc2;color:#0a6cc2}
.${NS}-sysmenu{background:#fffdf8;border:1px solid #d8cfbf;border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,.12);display:flex;flex-direction:column;max-height:280px;min-width:120px;overflow-y:auto;position:absolute;right:0;top:calc(100% + 4px);z-index:20}
.${NS}-expertstrip{align-items:flex-start;background:#f7f1e5;border-bottom:1px solid #e8e0d2;display:flex;flex-direction:column;gap:4px;padding:6px 10px}
.${NS}-expertstrip-label{color:#8a8177;font-size:12px;margin-right:2px}
.${NS}-exprow{align-items:center;display:flex;flex-wrap:wrap;gap:6px;width:100%}
.${NS}-exprow-label{color:#8a8177;font-size:11px;font-weight:600;min-width:72px}
.${NS}-expchip{background:#fffdf8;border:1px solid #d8cfbf;border-radius:999px;color:#5a5348;cursor:pointer;font:inherit;font-size:12px;padding:3px 10px}
.${NS}-expchip:hover{border-color:#0a6cc2;color:#0a6cc2}
.${NS}-expchip.is-on{background:#0a6cc2;border-color:#0a6cc2;color:#fff}
.${NS}-chat-header{color:#5a5348;flex:1;font-size:12px;line-height:1.4}
.${NS}-disc-start{background:#efe6d5;border:1px solid #d8cfbf;border-radius:6px;color:#2a2620;cursor:pointer;font:inherit;padding:5px 12px;white-space:nowrap}
.${NS}-disc-start:hover:not(:disabled){border-color:#0a6cc2;color:#0a6cc2}
.${NS}-disc-start:disabled{opacity:.5;cursor:default}
.${NS}-disc-log{display:flex;flex-direction:column;gap:8px}
.${NS}-disc-bubble{background:#f1e9db;border-radius:8px;font-size:13px;line-height:1.5;max-width:88%;padding:8px 10px;white-space:pre-wrap;word-break:break-word}
.${NS}-disc-bubble.is-thinking{background:#fffdf8;border:1px dashed #0a6cc2;color:#8a8177}
.${NS}-disc-bubble.is-err{background:#fbeae8;color:#b03a2e}
.${NS}-disc-seat{color:#0a6cc2;display:block;margin-bottom:2px}
`;

    function injectCss() {
      try {
        if (typeof document === 'undefined' || !document.head || !document.head.appendChild) return;
        if (document.getElementById && document.getElementById(`${NS}-css`)) return;
        const el = document.createElement('style');
        el.id = `${NS}-css`;
        el.textContent = CSS;
        document.head.appendChild(el);
      } catch { /* CSS 注入失败不阻塞功能 */ }
    }
    injectCss();

    function apply(ctx) {
      report('apply', `enter; slotNames=${JSON.stringify(Object.keys((ctx && ctx.slots) || {}))}`);
      ctx.effect(() => ctx.locale.register(NS, { zh: DICT.zh, en: DICT.en }), `${NS}: dictionaries`);
      lang.t = ctx.locale.bind(NS);
      // 聊天壳（ChatView）经 ctx.sessions 浏览/续聊 DSH 会话。sessions 是 cordis 服务
      // （dsh-api-session-controller 提供，ui-chat 同款注入）；缺失时置 null，ChatView 诚实降级。
      SESSIONS = (ctx && ctx.sessions) || null;
      report('apply', `sessions=${SESSIONS ? 'injected' : 'absent'}`);
      // 两段式 slot（AC-15 硬判据：inject 参数与 register.name 逐字同名）
      ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
        name: 'sidebar.footer.action', id: 'content-company', order: 10, label: () => '小说工作台', locale: NS,
      }, () => h(Entry)));
      ctx.slots.inject('shell.overlay', () => ctx.slots.register({
        name: 'shell.overlay', id: 'content-company-panel', order: 26,
      }, () => h(ShellView)));
      report('apply', 'both injections registered');
    }

    return { name: 'content-company', inject: ['slots', 'locale', 'sessions'], apply, BUILD_TAG };
  },
});
}
