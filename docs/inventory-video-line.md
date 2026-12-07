# 视频/短剧线接缝盘点（`video-inventory` 2026-12-07，只读）

包根 `/Users/wingzb/.dsh/profiles/desktop/node_modules/`

## 1 @ninkch/dsh-infinite-canvas 0.21.4（41 个 canvas_* 工具）
- 工具分组：项目/画布 `list_projects create_project delete_project open relayout layout_get layout_node my_canvas`；节点 `create_node update_node delete_node write_node connect run_node generate_node node_status`；内容 `get_bible update_bible write_node read_memory write_memory list_skills skill_pack`；自动创作 `auto_start auto_status auto_budget auto_generate auto_abort`；制作状态机 `production_status production_advance production_set_price`；资产 `list_assets import_asset`；供应商 `provider_list/get/save/validate/delete/guide`；3D `director_stage apply_preset list_presets`。
- 落盘：`~/.dsh/infinite-canvas/projects/<folder>/project.json`（默认画布）、`canvases/<canvasId>.json`（子画布）、`assets.json`、`craft/director-stage.json`、`craft/3dbox/<stageId>.json`、`memory/`；配置 `~/.dsh/infinite-canvas/config.json`，适配器 `~/.dsh/infinite-canvas/providers/`。工作区来源项目改写 `<workspace>/.dsh-.../project.json`（`index.js:1237 PROJECTS_DIR`，可被 env `DSH_IC_PROJECTS_DIR` 覆盖）。
- 阶段机：`brief→bible→assets→script→storyboard→shots_ready→generating→qc→post→delivered`（`production.js:27`）。闸门 `gateBible`=**G1**（设定集先行）、`gateStoryboard`=**G2**（机械校验 shots）、`gateOneVideoPerStoryboard`；越闸记 `recordOverride`。自动创作链 `auto_start→…→预算单→auto_generate`（需有效批准令牌，按秒计费）。
- 接缝缺口：**无对外 HTTP 入口**（唯一 JSON-RPC 路由 `/infinite-canvas/api/rpc` 是宿主给画布前端调 llm 用的，不是派单口）；`canvas_generate_node` 明确「**画布页面必须处于打开状态**」（`index.js:6086`）；会话绑定 canvas 后跨画布操作被硬拒。公司插件只能走 tool 调用 + 必须让画布开着。

## 2 dsh-doubao-video 1.1.1（41 个 doubao_* 工具）
- 分组：状态 `status gate_table selfcheck resume`；素材闸 `style_lock idea_submit topic mode_authorize model_select`；脚本 `script_submit script_review`；卡 `role_register scene_register reuse_assets asset_prompt`；生成前 `shot_check prompt_audit generate_confirm batch_authorize`；浏览器 `browser_status browser_stage browser_send browser_clear browser_capture browser_open(image_batch)`；登记后期 `clip_register tail_frame concat seam frame_review cover motion beat_grid clip_recipe`；音频 `audio_confirm dub tts bgm audio_balance asr_subtitle`；交付 `delivery ffmpeg_status`。
- 落盘：`~/.dsh/doubao-video/projects/<slug>.json` + `.log`（`store.mjs defaultHome`，`$DSH_HOME` 可改）；成片 `~/.dsh/doubao-video/clips/`；图片 `…/assets/images/img-01.png`（`images.mjs outDir`）；BGM `~/.dsh/doubao-video/bgm/`。state 字段：`styleLock / script / roles{} / scenes{} / clips{seg:{file,durationSeconds,tailFrame,tailTimeSeconds,hash}} / pending{auditHash,confirmedAt} / attempts{} / history(200)`。
- 闸门序列（`gate_table` 原文）：**G0 风格锁 → G1 脚本 → G2 角色卡 → G3 场景卡 → G4 生成前（含上一段尾帧）→ G4.5 审计（拿 auditHash）→ G4.6 本人确认 → G5 片段登记 → G6 重试上限**。代码级硬前置：`!styleLock→E_NO_STYLE_LOCK`；`!scriptReviewedAt` ⇒ `shot_check` 拒绝（`DOUBAO_SKIP_SCRIPT_REVIEW=1` 可跳）；无 auditHash ⇒ `generate_confirm` 拒。人工确认类必须 `confirmText` 含原话（「确定生成视频」「确定使用豆包原声」「确定连续生成」）。
- 接缝缺口：**CDP 依赖已核实** —— `lib/browser.mjs:24 CDP_URL='http://127.0.0.1:9333'`，连不上会自行 launchEdge 到 9333，profile `~/.dsh/doubao-browser/profile`；生成实际靠豆包网页而非 API，额度/风控在页面。无 HTTP 服务入口。

## 3 dsh-douyin-publish 0.6.4
- 只有 1 个工具 `douyin_upload`（`lib/index.js:79`）。无自有状态目录；`serve.js` 在 127.0.0.1 起临时只读单文件服务（`/f/<token>/<name>`，用完即关）把文件塞进页面 input；`handover.js`+`handover.ps1` 走 PowerShell 系统对话框（Windows 路径；mac 靠 attach/DataTransfer）。
- 无阶段机，只有版式自检 `layout-changed`；默认 `visibility=private`、`mode=draft`，真发需显式 `publish`。依赖宿主 `ctx.browser`（`browserOf(ctx)=ctx.get('browser')`）；仅 douyin/bilibili 已核对。

## 4 dsh-voice-engine 0.8.1
- 9 工具：`voice_listen`（转写）`voice_account voice_voices voice_speak voice_clone voice_project voice_book voice_studio voice_scene`。
- 输出到当前工作目录 `voice-output/`（可传 outputDir）；配置在 `$DSH_HOME`（`~/.dsh`）下 `config/credstore`。**本机讯飞凭据未配置**。无阶段机；studio/timed 有工程（cues/字幕/时长检查）。
- 音频是本地文件路径，与 `doubao_dub` 的 bgm 参数同形 ⇒ 接缝最省事。

## 5 dsh-ffmpeg 0.7.22
- `ffmpeg_probe cut concat encode subtitle extract gif frames adjust health`。无状态目录，输出落在输入同目录（`.cut/.concat/.encoded/.sub`，防覆写自动加序号；`paths.js assertInputFile/sanitizeName`）。无闸门。纯函数式 ⇒ 公司插件最适合直接复用做后处理。

## 人工搬运发生在哪（现状）
1. **画布→豆包**：画布参考图在 `~/.dsh/infinite-canvas/projects/<folder>/` 资产库，豆包要 `doubao_role_register/scene_register` 逐个喂本地路径 + source 溯源，现在靠人复制路径/重生成图。
2. **豆包内部**：脚本成稿由人在豆包网页产出再 `script_submit`；每段要人点 `browser_stage/send` 并口头确认。
3. **豆包→发布**：`doubao_concat` 产物在 `~/.dsh/doubao-video/clips/`，要人把绝对路径填给 `douyin_upload videoPath`。
4. **声音→视频**：`voice-output/` 与 `doubao_dub` bgm、`doubao_tts` 之间靠人挪文件（同为本地路径）。

## 公司插件最省力的接管层
- **画布层**：可直调 `canvas_update_bible / canvas_write_node / canvas_update_node(shots) + canvas_run_node/generate_node`，但必须 `canvas_open` 让页面在线；预算与批准仍走 `canvas_auto_budget→canvas_auto_generate` 的批准令牌，绕不过。
- **豆包层**：接管「填参数 + 落盘路径」最省力（`style_lock/role_register/scene_register/script_submit/prompt_audit` 全自动）；`generate_confirm` 的 confirmText 与 CDP 页面生成是**设计上的硬人工闸**，只能代人准备不能代人按。
- **ffmpeg + douyin_upload 层**：零人工闸，可用绝对路径直接接管 concat→upload（默认停在 draft）。
- 结论：**接管点从下到上成本递增** —— 后期/发布全自动可行；素材与脚本登记可自动；生成触发保留人工确认。
