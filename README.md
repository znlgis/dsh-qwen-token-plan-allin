# @dsh-gis/dsh-qwen-token-plan-allin

千问 Token Plan 一站式 DeepSeek Harness（DSH）插件：一个 npm 包、一个 bundle、一套凭据与一个控制面板，覆盖模型路由、服务端内置工具、媒体生成、决策模型、Harness 权益 MCP、额度/预算与实时语音。

兼容 DSH `>=0.4.0-rc.1 <0.5.0-0`（本机 `0.4.0-rc.1` 已做隔离 profile 装载与 `GET /qwen-token-plan-allin/status` 实测；**已用真实 Key 完成两轮 live 验收**：模型 Responses/Chat、内置搜索、决策、图像、视频、TTS、ASR、Harness MCP 直接调用与 **DSH 内 7/7 挂载（Pro）** 均通过；`websockets`/`sounddevice` 已安装且 `--check` 通过；**已安装到 desktop profile，等待重启 DSH 后激活**；OAuth 按用户要求保持关闭，控制台真实额度未实测（显示本地估算），详见 [docs/LIVE-PROBE-RESULTS.md](docs/LIVE-PROBE-RESULTS.md)）。provider id 为 `qwen-token-plan-allin`，不与 DSH 内置的 4 条 pi-ai Token Plan 路由冲突。

> 方案与调研：[docs/PROPOSAL.md](docs/PROPOSAL.md)、[docs/research/docs.md](docs/research/docs.md)、[docs/research/projects.md](docs/research/projects.md)、[docs/research/dsh-ext.md](docs/research/dsh-ext.md)。

## 功能

- **模型 Provider（`qwen-token-plan-allin`）**：千问/DeepSeek 走 Responses（支持 `web_search`、`code_interpreter`、`web_extractor`、`web_search_image`、`image_search` 服务端内置工具），GLM/Kimi/MiniMax 等走 Chat Completions；自动动态目录刷新（默认 30 分钟，不自动做付费能力探测）；套餐感知的模型可见性；思考档位、图片输入、`prompt_cache_key`、重试策略与超时。
- **媒体工具（Credits，`sk-sp-`）**：`qwen_image_generate`、`qwen_video_generate`（含 HappyHorse/HappyWan 参数、续查、下载上限、工作区约束）、`qwen_tts_synthesize`、`qwen_asr_transcribe`、`qwen_media_list`（保留 `qwen_image_list` 弃用别名）。工具带 `channel: auto|credits|harness`，当前版本自动模式下统一走 Credits（Harness 媒体映射尚未实机验证）；显式 `channel=harness` 会明确报不可用。
- **决策模型**：`qwen_decide` 调用官方 `/compatible-mode/v1/systemone`（`decision-model`），支持 choice / score / noul 与图片输入，按 Credits 计费。
- **Harness 权益 MCP**：使用按量付费 Key（`sk-ws-` / 早期 `sk-`）经 `ctx.mcpManager.register` 动态挂载 7 个已知 One Key MCP 服务（搜索增强、垂类搜索、网页抓取、代码解释器、图像生成、TTS、ASR）；默认 `on-demand` 工具加载；按权益额度与开关自动挂/摘。**默认不启用**：仅当你在面板显式选择 `personal-standard`/`personal-pro`，或显式开启 `allow-overage`（88 折按量超额）时才可能挂载；团队版与未知套餐（`auto`）不会启用。
- **Credits 精度**：控制台 Gateway 的 `per1MonthUsedCredits` / `per1MonthTotalCredits` 精确到 6 位小数，插件据此计算并在面板/徽标/摘要/命令中按千问后台口径保留两位小数（不再由四舍五入到 0.1% 的百分比反推整数，解决了“刷新后额度不变、与后台不一致”的问题）。
- **额度与预算**：`HarnessBudget` 本地账本 + 可选控制台只读查询（`consoleAuth: false` 默认关闭；打开后可用阿里云 OAuth 2.0 PKCE 或只读 AK/SK 拉取真实套餐/权益/服务免费额度）。默认 `harnessPolicy=free-only`：免费额度耗尽即拦截，不自动进入 88 折按量；开启 `allow-overage` 才放行超额（仍受各权益月度预算上限约束）。`pauseCredits` / `pauseHarness` 可本地暂停 Credits 或 Harness 权益通道（不发请求、不扣费）；`budgets` 按权益设置月度上限（默认随套餐取免费额度），用量达上限即停止对应通道。Credits 精确余额以控制台为准，本插件只记录调用次数。
- **面板与命令**：插件详情页（`plugins.bundle.config`）完整面板 + 输入栏轻量徽标；`/qwen-status`、`/qwen-doctor`、`/qwen-models`、`/qwen-usage`、`/qwen-voice`、`/qwen-image`、`/qwen-video`、`/qwen-tts`、`/qwen-asr`、`/qwen-media` 命令；内置 Skill `qwen-token-plan-media`（选型、提示词、成本门槛知识）。
- **实时语音**：`/qwen-voice` 或面板启动本机 Python 助手（官方 WebSocket 协议、16k 输入/24k 输出、server VAD、转写），Key 经环境变量注入子进程，不进浏览器；缺 Python 依赖时只提示 `pip install`，不自动安装。

## 安装

**推荐先装到隔离 profile 验证（不要直接在 desktop profile 上试）：**

```powershell
$env:DSH_HOME = "$env:TEMP\dsh-qwen-allin-home"
$cli = "C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
& cmd /c "set DSH_HOME=$env:TEMP\dsh-qwen-allin-home&& `"$cli`" --profile qwen-allin-test --from-default-profile web"
& cmd /c "set DSH_HOME=$env:TEMP\dsh-qwen-allin-home&& `"$cli`" plugin --profile qwen-allin-test add link:D:\self\code\dsh-qwen-token-plan-all-in"
& cmd /c "set DSH_HOME=$env:TEMP\dsh-qwen-allin-home&& `"$cli`" --profile qwen-allin-test --host 127.0.0.1 --port 57321 --no-open"
```

日常安装（装好后重启 DSH）：在 DSH **Plugins → Add plugin** 选择本地目录 `D:\self\code\dsh-qwen-token-plan-all-in`，或执行 `dsh plugin --profile desktop add link:D:\self\code\dsh-qwen-token-plan-all-in`。**当前状态**：已通过插件管理器安装到本机 desktop profile 并写入 `plan: personal-pro` / `consoleAuth: false` / `harnessPolicy: free-only` 配置；安装返回 `restart-required`，需重启 DSH 后生效。

## 凭据

密钥只存在于 DSH 凭据库，插件配置只写引用名：

| 凭据引用（默认） | 格式 | 用途 |
|---|---|---|
| `QWEN_TOKEN_PLAN_CN_API_KEY` | `sk-sp-…` | 模型、内置工具、决策模型、图像/视频/TTS/ASR、实时语音（Credits） |
| `BAILIAN_PAYG_API_KEY` | `sk-ws-…`（早期 `sk-…`） | Harness 权益 MCP（独立计量，仅个人版 Standard/Pro） |
| `ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET` | 只读 RAM AK/SK（可选） | 控制台额度查询；需同时开启 `consoleAuth` |

在面板“凭据”页录入（经 DSH credentials Remote 写入，不回显明文）；也可以直接编辑 DSH 凭据设置。`sk-sp-` 与 `sk-ws-` 不可混用，插件会按前缀拒绝并给出提示。旧引用（`DASHSCOPE_API_KEY`、`QWEN_TOKEN_PLAN_API_KEY`、`TOKEN_PLAN_API_KEY`、`QWEN_MCP_KEY` 等）仅在 `legacyAliases` 开启且前缀正确时只读回退。

## 配置

入口：插件详情页控制面板，或 profile 的 `cordis.patch.yml` 中本插件行的 `config`（字段见 [lib/config.js](lib/config.js)；可编辑字段白名单见 `EDITABLE_CONFIG_KEYS`）。部分字段（如 `plan`、`harnessPolicy`、`allowOverage`、`mcpEquity`、`registerProvider`）保存后需要插件行重载，面板会提示。

重要默认值：

| 键 | 默认 | 说明 |
|---|---|---|
| `endpoint` | `https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/responses` | Responses 端点；Chat/目录由它派生 |
| `plan` | `auto` | `personal-lite/essential/standard/pro`、`team-standard/advanced/premium`、`auto` |
| `harnessPolicy` | `free-only` | 改为 `allow-overage` 才允许 88 折按量超额 |
| `mcpEquity` | `auto` | 已知服务开关；`off` 关闭 |
| `consoleAuth` | `false` | 是否启用控制台额度查询（OAuth/PKCE 或只读 AK/SK） |
| `catalogRefreshMinutes` | `30` | `/models` 刷新周期；自动付费能力探测已关闭 |
| `mediaTools` / `decisionTool` / `registerProvider` | `true` | 分别控制工具、决策模型、provider 注册 |

> 输入栏额度徽标仅在当前会话选中的模型 provider 为 `qwen-token-plan-allin` 时显示（其他模型/未选模型时隐藏）；点开摘要弹层会列出全部 7 项 Harness 权益，并带一个「刷新额度」按钮（经控制台 OAuth 重新拉取 Credits/权益/免费额度）。完整数据仍在插件详情页面板中。

## 验证状态与已知限制

- **已用真实 Key 做首轮 live 探针（2026-12-29，详见 [docs/LIVE-PROBE-RESULTS.md](docs/LIVE-PROBE-RESULTS.md)）**：`/models`（25 个 id）、`qwen3.8-flash` Responses 与 `glm-5.3` Chat 流式对话、外部 function tool 调用与结果回传、Responses 服务端 `web_search`、`decision-model`、原生 TTS/ASR、图像生成、HappyHorse 480P 3 秒视频（提交→续查→下载→清单）、媒体清单、Harness 7 个 MCP `tools/list` 与 TTS/图像 MCP 真实调用、隔离 profile + 真实 Key 状态（`catalogSource=live`，16 个对话模型，无密钥泄露）均通过。
- **实测修正**：TTS 服务拒绝省略 voice（400）；`qwen_tts_synthesize` 默认 voice 已改为实测可用的 `longanlingxin`，探针 ASR 改为先用 TTS 生成真实语音再识别；`consoleAuth=false` 时 `/login` 返回 `not-available`。
- **第二轮验收补充**：已装 `websockets 17.4`、`sounddevice 0.5.6`，`realtime/qwen_realtime_voice.py --check` 返回 `ok:true` 且输入/输出设备可用；隔离 profile `plan=personal-pro` 下 Harness 7 个 MCP 全部 connected/mounted（修复了 `mcpManager` 未注入导致的 `no-manager` 问题），`EnhancedSearch/search_pro` 实调成功；Pro 本地估算月额度 200,000 Credits（内置快照已更新）；OAuth 登录页已验证可打开，按用户要求取消并保持 `consoleAuth:false`（`/login` 返回 `not-available`）。
- **仍未验证**：控制台真实额度查询（无 OAuth 账号、未配置 AK/SK，当前显示本地估算；如需请配置只读 RAM AK/SK 并开启 `consoleAuth`）；实时语音真实对话（依赖与设备自检已通过，未进行实际语音会话）；面板/徽标真实浏览器渲染与 `/qwen-*` 命令展示（desktop 需重启后确认）；Kimi/MiniMax/GLM-5.x 等新模型（保守配置，未逐一实测）；HappyWan 专有参数/45 秒等。
- 模型清单与能力部分为官方文档快照 + 合理推断（标注 `_estimated`）；`/models` 刷新后保留 16 个对话模型，首次使用请以实际返回与控制台账目为准。
- 控制台额度网关（`bailian-cs.console.aliyun.com/cli/api.json`）与 OAuth 客户端参数沿用旧项目实现，属非公开接口，可能变更或不可用；失败自动回退本地估算，不影响核心对话与媒体功能。
- Harness 媒体工具自动路由（图像/TTS/ASR/视频走 MCP 权益）在本版未接通：原始 Harness MCP 工具已暴露时请由模型直接选择；统一媒体工具默认走 Credits。
- 实时语音仅支持本机运行 DSH 且具备麦克风/扬声器的环境；远程执行主机/无音频环境不可用；`pip` 依赖（`websockets>=15`、`sounddevice`、`certifi`）已在本机安装，缺失时插件只提示命令、不自动安装。
- 未解析或未注册的自定义模型（`/models` 新增）按保守文本能力处理；不做自动付费探测。

## 开发

```powershell
node scripts/check.mjs           # 全部 JS 语法检查（当前 78/78）
node scripts/test.mjs            # 核心 52 + 媒体 347（离线，不触网）
node docs/client-tests/run.mjs   # Web Client 11 套无 DOM 渲染/交互测试（含摘要 7 项权益/刷新、徽标按 provider 显隐、预算/暂停状态、Credits 两位小数精度、模型启停开关）
node scripts/voice-test.mjs      # 实时语音脚本 21 passed + 1 skipped（依赖已齐全时跳过缺依赖用例）
node scripts/probe.mjs           # 可选：实机探针；默认零成本（仅 GET /models），付费需 --paid --yes
```

核心测试位于 `test/core-*.test.mjs`；媒体测试（含基线 16 个文件与新增 TTS/ASR/channel/清单/集成测试）位于 `test/*.test.mjs`。完整验收状态与未验证项见 [docs/IMPLEMENTATION-STATUS.md](docs/IMPLEMENTATION-STATUS.md)。

### 实机探针（Phase 0）

把 Key 存入 DSH 凭据库或临时环境变量后（不要贴到聊天里）：

```powershell
$env:QWEN_TOKEN_PLAN_CN_API_KEY = 'sk-sp-…'
node scripts/probe.mjs                      # 零成本：GET /models
node scripts/probe.mjs --paid --yes         # 最小付费：decision、TTS、ASR、图像、Responses web_search
node scripts/probe.mjs --paid --yes --video # 追加一条 3s 480P HappyHorse 视频任务（较费，先确认）
node scripts/probe.mjs --paid --yes --no-image --no-responses  # 只测 decision/TTS/ASR，省费重跑
$env:BAILIAN_PAYG_API_KEY = 'sk-ws-…'; node scripts/probe.mjs --mcp  # Harness 各 MCP tools/list
```

探针输出脱敏摘要（HTTP 状态、耗时、request id、是否拿到 URL/字段）；`--json report.json` 可保存报告（报告含生成结果 URL，注意保管，勿公开）。脚本不会由插件或 CI 自动执行。

## 来源与许可

MIT。详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 `LICENSE*` 文件：本包大量复用 [Fushena/dsh-qwen-token-plan-full@0.7.18](https://github.com/Fushena/dsh-qwen-token-plan-full) 的 MIT 代码（`lib/` 多数模块），媒体工具基线来自 [znlgis/dsh-qwen-image-generate@1.8.0](https://github.com/znlgis/dsh-qwen-image-generate)，媒体知识来自 [sh-lsy/dsh-qwen-media@1.2.2](https://github.com/sh-lsy/dsh-qwen-media)；`dsh-qwen-mcp` 与 `dsh-qwen-subscription` 仅作设计参考，未复制其代码。
