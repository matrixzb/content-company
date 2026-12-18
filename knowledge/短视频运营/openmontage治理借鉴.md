---
kind: reference
title: OpenMontage 治理借鉴（可借理念·不可搬代码·AGPL 红线）
applies_to: [script, storyboard, generating, qc, publish]
tags: [openmontage, 治理, 人工闸, 预算, 审计, provider选型, 自审, agpl]
---

OpenMontage（首个开源 agentic 视频制作系统，⭐89k）的治理设计与本项目高度同构，其**理念/模式**可直接对照吸收（理念不受版权保护）；但其**代码是 AGPL-3.0 强 copyleft，闭源商用集成是红线，不可搬进本仓库**——若要用它的流水线，只作为独立外部工具调用（像 video-shotcraft 那样装成 skill），不内联。对比：Wan2.2 模型是 Apache 2.0（可商用、不传染），本地用权重无许可风险。

## 可借鉴机制对照表

| OpenMontage 机制 | 本项目对应 | 可吸收的动作 |
|---|---|---|
| 五处人工审批闸（proposal/script/scene_plan/assets/publish），checkpoint writer 拒收无批准记录的完成 | 既有闸 `G6-doubao-confirm`（approve 需 actor+reason，agent 不自批） | 把「无批准记录不得推进」硬化到更多阶段 |
| 预算 estimate→reserve→reconcile，默认总帽 $10、单动作审批阈 $0.50 | `company_record_metric`／costs.js／canvas_auto_budget | 云生成前出预算单、生成后对账（三段式） |
| post-render 自审（ffprobe＋4 点抽帧＋音频电平＋承诺核验，不过不呈现） | `qc` 阶段 | qc 固化「抽帧＋电平＋承诺核验」自检清单 |
| 7 维 provider 评分选模型（fit 30/quality 20/control 15/reliability 15/cost 10/latency 5/continuity 5） | 模型选型（doubao/seedance/kling/wan） | 给「选哪个模型/哪台机器」一个可复核评分口径 |
| 决策审计链（alternatives＋置信度＋理由） | handoffs／stage_log | 关键决策记录「备选项＋置信度＋理由」 |
| Backlot 活看板（阶段/场景卡/决策/花费自动点亮；REPLAY RUN 回放） | 进度看板三级下钻 | 场景卡级 contact sheet 人工批准；运行回放 |
| 参考视频驱动（贴 YouTube/TikTok/本地片段→分析→差异化概念＋成本估算） | 选题/调研岗 | 调研岗增加「参考片段→差异化概念」产出物 |
| 零 key 免费路径（Piper TTS＋Archive.org/NASA/Wikimedia＋Pexels/Unsplash/Pixabay） | 本地/免费层 | 与「本地免费抽卡」同向：先用免费资源探，付费只投胜出项 |

## 架构印证（与本项目同构）

- **agent-first**：OpenMontage 无代码 orchestrator，AI 助手本身是控制平面（`AGENT_GUIDE.md` 入口）；Python 只提供工具与持久化。↔ 本项目 DSH agent 即控制平面。
- **三层知识**：L1 工具「有什么」／L2 技能「怎么用」／L3 外部技术知识。↔ 本项目 `knowledge/`（方法论）＋`seats/`（席位）＋skills。印证 `knowledge/` 空脚手架应尽快填。
- 固定流程 research→proposal→script→scene_plan→assets→edit→compose，每阶段一份 director skill。↔ 本项目影像线十态 brief→…→publish。

## 红线（务必记住）

- OpenMontage 代码＝**AGPL-3.0**：修改后向网络用户提供交互 ⇒ 须开源修改版；**闭源商用集成是红线**。纯内部未修改使用不触发义务，但复制代码进本仓库＝引入 copyleft。
- ⇒ **借理念（上表），不搬代码。**
- Wan2.2 模型＝**Apache 2.0**：可商用、不传染，本地用权重无风险。

详细分析见 `docs/LOCAL-GACHA-WORKFLOW.md` §2。