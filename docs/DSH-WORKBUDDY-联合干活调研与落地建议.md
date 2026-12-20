# dsh × WorkBuddy 联合干活：调研与落地建议

> 调研日期：2026-12-19 · 全部 WorkBuddy 事实来自本机实机取证（`~/.workbuddy` 与 `/Applications/WorkBuddy.app`），非网络传闻。

## 一、结论摘要

两者可以联合，且有五条由易到难的工作面。最快见效的是「共享技能库」与「共享工作区文件交接」——零开发、当天可用；中期价值最大的是「MCP 互通」——把 content-company 的产线能力暴露给 WorkBuddy 的 agent；「ACP 互挂」是唯一需要实验验证的假设，但双方都已具备 ACP 能力，值得做一次一次性验证。

## 二、WorkBuddy 架构事实（实机取证）

| 面 | 事实 | 证据 |
|---|---|---|
| 本体 | 腾讯 CodeBuddy 系 Electron agent 工作台 | bundle id `com.tencent.workbuddy.mac`；app.asar 内大量 `CODEBUDDY_*` 环境变量 |
| agent 内核 | CodeBuddy CLI，可 serve 模式起服务 | 进程参数 `--system-prompt/--append-system-prompt/--settings/--mcp-config`；`--serve --port`；ACP 端点 `/api/v1/acp`；预热进程池（健康探针、idle TTL） |
| MCP | 插件经各自 `.mcp.json` 注入 MCP server | `~/.workbuddy/native-runtimes/browser-use/browser-use/.mcp.json`；`mcp-tool-list.json` 缓存 9 个 server 工具清单（含 `community_creation_*` 社区发布全家桶） |
| 插件市场 | 官方＋本地目录市场 | `installed_plugins.json`：wecom-unified/github/tiktok/tencent-docs/flux2-image；flux2-image 的 marketplace source=directory（path=`~/.workbuddy/plugins/marketplaces/workbuddy-plugins-local`）→ **自建插件可进本地市场** |
| 技能 | 目录可经环境变量注入 | `CODEBUDDY_SESSION_SKILL_DIRS`（多目录 path.delimiter 分隔）、`CODEBUDDY_SKILL_TIERS`；`~/.workbuddy/skills` 存在 |
| 连接器 | 企微 CLI＋腾讯文档本地 MCP＋社区发布 | `~/.workbuddy/cli-env/wecom-cli.sh`；`~/.workbuddy/tencent-docs-engine.port`=39099；imChannelsRuntime |
| 远程/A2A | 远程 agent 协议已埋点 | Workbuddy Remote.app v1.1.0.98；`CODEBUDDY_REMOTE_AGENTS_URL/TOKEN`、`CODEBUDDY_A2A_OUTBOUND_ENABLED`、`CODEBUDDY_A2A_DISCOVERY_TTL_MS` |
| 扩展 | .wbext 扩展包格式 | `~/.workbuddy/extensions/library/releases/<ver>/.wbext-meta` |
| 运行时 | 自带 node/python 二进制 | `~/.workbuddy/binaries/{node,python}` |

## 三、DSH 侧对应面

| 能力 | DSH 现状 |
|---|---|
| ACP | `dsh-acp-app` profile（`~/.dsh/profiles/acp`，bundles 含 `@deepseek-ai/dsh-acp-app`） |
| MCP | 插件模式已实证：desktop profile 装 `@openviking/dsh-memory-plugin` |
| 技能 | `~/.dsh/skills` 与 WorkBuddy 同为 SKILL.md 标准（video-shotcraft 即此标准安装） |
| 产线 API | content-company 42 条路由（novel/api 单端点 a 分发＋闸门/台账/工位等），Web GUI HTTP :62625 |
| IM | `integrations/dsh-im`、`dsh-weixin` |

## 四、五条联合工作面（成本升序）

### ① 共享技能库（零开发，当天可用）
双方技能同为 SKILL.md 标准。做法：把 `~/.dsh/skills`（video-shotcraft、guizang 系列等）经 `CODEBUDDY_SESSION_SKILL_DIRS` 指给 WorkBuddy；反向亦可。收益：video-shotcraft 的 152 镜头配方卡等能力 WorkBuddy 即插即用。风险：无（只读共享）。注意：技能内若引用 DSH 专有工具名，需在技能文档里注明依赖。

### ② 共享工作区文件交接（零开发，模式现成）
两边读写同一目录，用现成的 `_handoff/`＋LEDGER 协议传递产物。本项目 P1-share 四岗验收链就是这个模式。做法：约定一个共享目录（或各自工作区的一个子目录），产出物＋README 落盘，对方只读消费。风险：并发写冲突——用「一文件一作者」约定规避。

### ③ MCP 互通（1–2 天开发，中期价值最大）
把 content-company 的产线能力包成一个 MCP server（stdio 或 HTTP），WorkBuddy 经 `.mcp.json` 或插件市场消费；反向——DSH 经 MCP 消费 WorkBuddy 的企微/腾讯文档/社区发布连接器。建议先暴露只读面（查作品/章节状态、台账、闸门清单），写面（派单、推进阶段）二期。风险：鉴权——MCP server 须绑定本机且加 token。

### ④ ACP / 远程 agent 互挂（需一次性实验验证）
双方都已具备 ACP：WorkBuddy 暴露 `/api/v1/acp` 并有 `CODEBUDDY_REMOTE_AGENTS_URL/TOKEN`；DSH 有 `dsh-acp-app`。假设：DSH 可作为 WorkBuddy 的远程 agent 注册（或反向），实现「WorkBuddy 收需求→派给 DSH 产线→回传产物」。验证方法：在 WorkBuddy 的 A2A 配置里填 DSH ACP 端点，观察握手。这是五条中唯一未证实的，建议做一次性 spike。

### ⑤ IM / 触达互补（运营层分工，非技术集成）
WorkBuddy 强在触达与分发（企微、腾讯文档、社区发布），DSH 强在代码生产。理想分工：WorkBuddy 收需求、发成片、管发布合规；DSH 接单生产。落地形态＝②＋③ 的组合应用。

## 五、落地路线图

- **第 0 步（当天）**：①＋②。技能目录互指＋约定共享交接目录。验收：WorkBuddy 会话里能看到并调用 video-shotcraft；双方能经交接目录互传一份产物。
- **第 1 步（1–2 天）**：③ 只读 MCP server。验收：WorkBuddy 里能查到 content-company 作品/章节/闸门状态。
- **第 2 步（按需）**：④ ACP spike。验收：一次成功握手＋一条跨 agent 任务往返。
- **第 3 步（按需）**：③ 写面＋⑤ 运营分工固化。

## 六、待验证事项

1. WorkBuddy 用户级 MCP/技能配置的 UI 入口——本机取证只见到 env 注入与插件级 `.mcp.json`，未见设置面板证据；落地前需在 WorkBuddy 界面确认。
2. dsh-acp-app ↔ WorkBuddy ACP 握手行为——未实测。
3. WorkBuddy 对第三方 MCP server 的鉴权/审批机制（是否弹窗批准）。

## 七、风险与注意事项

- WorkBuddy 是腾讯闭源软件，内部协议可能随版本变化；集成层尽量走标准协议（MCP/ACP/SKILL.md），不依赖私有细节。
- 共享技能只读引用，不复制分叉（避免两边版本漂移）。
- MCP 写面务必加人工闸语义——沿用本项目「人工闸须本人批」的既有约束。