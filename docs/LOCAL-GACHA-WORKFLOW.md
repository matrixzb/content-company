# 本地抽卡工作流与新工具借鉴

> 首段摘要：本文分析本轮调研的四个对象——OpenMontage（agent-first 视频制作系统）、Wan2.2（开源本地视频模型）、混合抽卡工作流、三台硬件方案——拆出「可利用的技术与方式」，区分**可借鉴的理念**与**不可搬的代码**，并把可用部分落进本项目：影像线在按秒付费的云生成之前，新增一层**本地免费抽卡探索**（`.200` M4 Max 128G 跑 Wan2.2-TI2V-5B），胜出 prompt 才过既有闸 `G6-doubao-confirm` 上云重跑高清。核心理念：把「盲抽 N 次付费」反转为「本地免费抽 N 次 → 云端只为 1–2 条付费」。

## 1. 背景与范围

2026-12-18 晚连续调研了四个对象，用户要求「把可利用的技术和方式分析后，总结有用点，能利用的做到项目里」：

| 对象 | 一句话定位 | 许可证 | 与本项目的关系 |
|---|---|---|---|
| **OpenMontage** | 首个开源 agentic 视频制作系统（⭐89k，agent-first） | **AGPL-3.0**（强 copyleft） | 治理理念同构，可借鉴；代码不可搬 |
| **Wan2.2** | 阿里通义万相开源视频模型家族 | **Apache 2.0**（可商用，权重不传染） | 本地免费生成的核心能力 |
| **混合抽卡工作流** | 本地免费抽卡探方向 → 云端付费重跑高清 | —（方法，无代码） | 影像线 `generating` 前的探索层 |
| **三台硬件** | `.200` M4 Max 128G／`.69` 2080 8G／M4 mini 16G | — | 本地生成的部署选型 |

已就位的相邻能力（本轮不重复造）：Remotion（`/Users/wingzb/remotion-video`，React 视频框架）、video-shotcraft（DSH 技能，152 镜头配方卡）、lemo-opuscar（纯代码无模型风格箱，已调研未装）。本文聚焦**影像线生成环节**的本地化。

## 2. OpenMontage：架构与治理借鉴

### 2.1 它是什么

- **agent-first**：没有代码 orchestrator，AI 编码助手本身就是控制平面（`CLAUDE.md`/`AGENT_GUIDE.md`/`PROJECT_CONTEXT.md` 全平台入口）；Python 只提供工具与持久化（181 个工具模块、checkpoint、pipeline_loader、scoring）。
- **三层知识架构**：L1 `tools/`+`pipeline_defs/`「有什么」；L2 `skills/`「怎么用」（700+ 技能文件）；L3 `.agents/skills/` 外部技术知识。固定流程 research→proposal→script→scene_plan→assets→edit→compose，每阶段一份 director skill。
- **流水线**：13 份 YAML（animated-explainer／cinematic／documentary-montage／talking-head／screen-demo…）。
- **工具规模**：video/ 33 生成 provider＋Remotion/HyperFrames/FFmpeg 合成；audio/ 18 TTS＋6 音乐；graphics/ 29 图像＋3D；avatar/（HeyGen/Kling/SadTalker/Wav2Lip）。API 键全可选，有零 key 免费路径（Piper TTS＋Archive.org/NASA/Wikimedia＋Pexels/Unsplash/Pixabay）。

### 2.2 可借鉴（理念／模式，无版权风险）

OpenMontage 的治理设计与 content-company 高度同构，以下**理念**可直接对照吸收（理念不受版权保护，搬代码才受）：

| OpenMontage 机制 | content-company 对应 | 可吸收的动作 |
|---|---|---|
| 五处人工审批闸（proposal/script/scene_plan/assets/publish），checkpoint writer 拒收无批准记录的完成 | 既有闸 `G6-doubao-confirm`（`POST /api/content-company/gates/approve` 需 actor+reason，agent 不自批） | 把「无批准记录不得推进」硬化到更多阶段（script/storyboard/qc） |
| 预算 estimate→reserve→reconcile，默认总帽 $10、单动作审批阈 $0.50 | `company_record_metric`／costs.js | 云生成前出预算单、生成后对账（已有 canvas_auto_budget 雏形，可对齐三段式） |
| post-render 自审（ffprobe＋4 点抽帧＋音频电平＋承诺核验，不过不呈现） | `qc` 阶段 | 在 qc 阶段固化「抽帧＋电平＋承诺核验」自检清单 |
| 7 维 provider 评分选模型（fit 30/quality 20/control 15/reliability 15/cost 10/latency 5/continuity 5） | 模型选型（doubao/seedance/kling/wan） | 给「选哪个模型/哪台机器」一个可复核的评分口径 |
| 决策审计链（alternatives＋置信度＋理由） | handoffs／stage_log | 关键决策记录「备选项＋置信度＋理由」 |
| Backlot 活看板（阶段/场景卡/决策/花费自动点亮；REPLAY RUN 回放） | 进度看板三级下钻 | 场景卡级 contact sheet 人工批准；运行回放 |
| 参考视频驱动（贴 YouTube/TikTok/本地片段→分析→差异化概念＋成本估算） | 选题/调研岗 | 调研岗可增加「参考片段→差异化概念」产出物 |

### 2.3 不可搬（AGPL-3.0 红线）

- OpenMontage **代码是 AGPL-3.0**：修改后向网络用户提供交互 ⇒ 须开源修改版；**闭源商用集成是红线**。
- 纯内部、未修改使用不触发义务，但**把它的代码复制进本仓库＝引入 copyleft**，与项目其它代码的许可相容性需法务确认。
- ⇒ **结论：借理念（上表），不搬代码。** 若真要跑它的流水线，作为**独立外部工具**调用（像 video-shotcraft 那样作为 skill 安装），不内联进本仓库。
- 对比：Wan2.2 是 **Apache 2.0**（模型权重＋代码均可商用、不传染），本地用它的权重**无许可风险**——这是两者关键区别。

### 2.4 架构印证

OpenMontage 的 agent-first（助手即控制平面）＋三层知识（工具/技能/外部知识）与本项目 DSH agent＋`knowledge/`＋`seats/` 的取向一致——印证了路线，也说明 `knowledge/` 空脚手架应尽快填（见 §5.1）。

## 3. Wan2.2 与本地生成

### 3.1 模型事实

- **Wan2.2**＝阿里通义万相开源视频模型家族（Wan-AI/Wan-Video），**Apache 2.0 可商用**（模型权重不传染，与 OpenMontage 的 AGPL 代码是两码事）。
- 亮点：视频扩散 **MoE 架构**＋电影感美学标签；训练数据比 2.1 多 65.6% 图／83.2% 视频。
- **TI2V-5B**：5B dense＋Wan2.2-VAE 16×16×4 压缩，**文生视频＋图生视频双路**，720p@24fps 5 秒，专为消费级 GPU 设计。
- **A14B**：MoE 旗舰（总参 ~27B，fp16 ~54GB），T2V/I2V，需 40GB 级显存。
- 更轻备选：wan2.1-1.3b／ltx2-local／cogvideo-5b／hunyuan-1.5（验证速度用）。
- 本地机制（OpenMontage 路径）：`.env` 里 `VIDEO_GEN_LOCAL_ENABLED=true`＋`VIDEO_GEN_LOCAL_MODEL=wan2.2-ti2v-5b`；Mac 走 MPS（`uv pip install torch` 即含 MPS，自动选 device CUDA>MPS>CPU，`tools/video/_shared.py get_torch_device()`）。

### 3.2 硬件矩阵（三台）

| 机器 | 规格 | 带宽 | 定位 | 约束 |
|---|---|---|---|---|
| **`.200`** | M4 Max（40-core GPU）＋**128G 统一内存** | ~546 GB/s | ★**抽卡首选** | 同时跑 Hermes LLM（`192.168.1.200:47832`），抽卡前须确认闲／错峰；MPS 成熟度逊 CUDA，但 128G 免掉量化/卸载折腾 |
| **`.69`** | RTX 2080 **8G**＋16G 内存 | 448 GB/s | 备胎（快速 480p 草稿） | 8GB 显存墙 ⇒ TI2V-5B fp16(~10GB) 装不下，走 GGUF Q4/Q5(~3-4GB)＋umT5 CPU 卸载＋VAE tiling；Turing 无原生 FP8/bf16，只能 fp16+GGUF；480p 稳、720p 紧 |
| **本机 M4 mini** | 10 核 GPU＋16G 统一内存 | ~120 GB/s | 备胎／验证速度 | fp16 ~10GB 装得下但单步慢、MPS 落后、无 CPU 卸载逃生门（CUDA-only） |

**判据**：扩散推理是带宽绑定。`.200` 128G 是三台里唯一「没有内存墙」的——TI2V-5B fp16 轻松、连旗舰 A14B（~54GB）都能整个跑、720p 从容；`.69` 每步更快（448 vs 546 接近）但 8G 显存把模型压到量化版、质量牺牲。**净结论：`.200` 抽卡首选，`.69` 备胎。**

### 3.3 抽卡经济学反转

- 云端 API：**每抽一卡花钱**（按秒计费）；本地：**每抽只花时间和电费**（免费无限量）。
- 做法：模型**加载一次**＋不同 seed/prompt **循环批量**出 N 个 take 挑最优；TI2V-5B 支持 T2V＋I2V ⇒ 可从分镜图直接抽视频 take。
- ★约束：`.200` 上 TI2V-5B 每条 5s 720p 估数分钟～十几分钟，N=10 抽卡＝小时级过夜活（非实测，待在 `.200` 跑真实 benchmark）；先拿 wan2.1-1.3b／ltx2-local 验证速度。
- 词义区分：本项目小说线「抽卡」（`drafts.js`/DraftView）是**文本**抽卡（需 LLM）；Wan2.2 是**视频**模型，做不了文本抽卡；图像级抽卡（分镜/立绘）本地路径是 SD 系图像模型。

## 4. 混合抽卡工作流（核心方法）

### 4.1 流程

```
分镜图/分镜脚本（storyboard/shots_ready）
        │
        ▼
[本地免费抽卡] .200 跑 Wan2.2-TI2V-5B，N 个 prompt×seed → N 个 480p/720p take
        │      （免费，只花时间；load once 循环生成摊薄载入）
        ▼
[筛选] contact sheet 挑胜出 1–2 个方向（人审／自动评分）
        │
        ▼
[本地放大审片]（可选）480p → 本地免费放大 720/1080，看清构图/动态（非判画质）
        │
        ▼
[云端重跑高清] 胜出 prompt 过闸 G6-doubao-confirm → Seedance 2.5/Kling 1080p（只为 1–2 条花钱）
        │
        ▼
成片（post/publish）
```

省钱逻辑：**盲抽 20 次→重跑 2 次**（本地免费抽 20 prompt 探方向，筛 2 个验证，云端只为 2 个花钱）。

### 4.2 三种「上高清」方式

| 方式 | 做法 | 质量 | 建议 |
|---|---|---|---|
| ① **重跑 prompt** | 云端 1080p 重新生成 | 最好（真 1080p 细节） | ★**推荐** |
| ② 升级文件 | 放大 480p | 有天花板（480p 细节糊，放大只是更锐的软） | 仅内部审片 |
| ③ 折中 | 拿 480p 关键帧喂云端图生视频（I2V） | 保构图＋加细节但仍再演绎 | 需保构图时用 |

### 4.3 免费中间层

480p 抽卡→挑中→**本地免费放大 720/1080 做内部审片**（看清构图/动态，非判画质）→成片级才花钱云端重跑。放大工具：OpenMontage 本地路径含 `upscale`/`face_restore`（走 MPS）。

### 4.4 治理映射（时间闸）

本地抽卡无金钱成本，但有**时间成本**——预算闸门翻译成**时间帽**：budget 的 observe/warn/cap 三模式 → 「观察/预警/封顶」三档时间闸（如单轮抽卡 ≤ 4 小时过夜）。这正好对上 OpenMontage 的 budget estimate→reserve→reconcile 理念（§2.2）。

### 4.5 与现有人闸 G6 的关系（关键）

- 既有 `generation-operator` 席位＝**按秒付费岗**，云端生成，人工闸 `G6-doubao-confirm`（公司侧绝不代按、绝不触发 confirmText）。
- **本地抽卡不绕过任何闸**：它是付费云生成**之前**的免费探索层——减少的是「过闸付费生成的次数」，不是闸本身。胜出 prompt 仍须本人批 `G6` 才上云。
- ⇒ 混合工作流是**给现闸减负**，不是绕闸。这与项目铁律「人工闸须本人批、agent 不自批」完全兼容。

## 5. 落地进 content-company

### 5.1 知识条目（已落，本次交付）

`knowledge/` 空脚手架已补两条方法论条目（`company_knowledge` 可检索、seats 可引用）：

- `knowledge/短视频运营/本地抽卡混合工作流.md`（kind: sop）——混合抽卡流程＋硬件矩阵＋治理映射。
- `knowledge/短视频运营/openmontage治理借鉴.md`（kind: reference）——OpenMontage 可借鉴治理机制对照表＋AGPL 红线。

### 5.2 影像线阶段映射

本地抽卡插在 `storyboard`/`shots_ready` 与 `generating` 之间：

- `storyboard`/`shots_ready` 产出分镜图/脚本 → **（新增）本地免费抽卡探索** → `generating`（云端付费，过 G6）→ `qc` → `post` → `publish`。
- `qc` 阶段可顺带吸收 OpenMontage 的 post-render 自审（抽帧＋电平＋承诺核验）。

### 5.3 席位引用

- `generation-operator`（生成操作员）席位说明书可引用「本地抽卡混合工作流」条目：先本地探方向、再登记云端结果（其 output_contract 已要求回答「用了哪版提示词与哪些参考」——本地抽卡的 prompt 谱系正是答案来源）。
- 调研岗（若设）可引用「参考视频驱动」产出物（OpenMontage §2.2）。

### 5.4 下一步（需 `.200`，本次未做）

1. **`.200` 环境确认**：芯片/带宽实测（`system_profiler SPHardwareDataType`＋带宽 benchmark）、是否装 diffusers/torch、Hermes LLM（47832）闲不闲。
2. **跑通一镜验证**：`.200` 上 Wan2.2-TI2V-5B 跑通单条 720p（先 wan2.1-1.3b 验速度）。
3. **搭批量抽卡脚本**：load once＋N seeds＋contact sheet＋时间帽（observe/warn/cap）。
4. **接回影像线**：抽卡产出登记进 `generating`，胜出 prompt 走既有 G6 闸上云。

⚠ 以上依赖 `.200` 真实环境，本仓库（M4 mini，无可用 GPU 跑此模型）无法实测，故**本次只落方法与知识，不写未验证的 GPU 代码**。

## 6. 开放问题

- `.200` 的「395」语义不明（疑为测得带宽/跑分数值），不影响「首选」结论，但影响速度预估精度。
- 云端 Seedance/Kling 对同 prompt 演绎不同：480p 验证的是**方向好**，不保证画面一致；要保构图走 §4.2 ③（关键帧 I2V）。
- OpenMontage 是否值得作为**独立外部工具**浅克隆跑零 key 短片（不内联）——待用户拍板（此前 a/b/c 选项：a 实跑／b 拆契约借鉴／c 搁置）。
- 图像级抽卡（分镜/立绘）是否也本地化（SD 系图像模型，同样免费）——本次未展开。