# @dsh-gis/dsh-qwen-token-plan-allin

[![CI](https://github.com/znlgis/dsh-qwen-token-plan-allin/actions/workflows/ci.yml/badge.svg)](https://github.com/znlgis/dsh-qwen-token-plan-allin/actions/workflows/ci.yml)

千问 Token Plan 一站式 DeepSeek Harness（DSH）插件：一个 npm 包、一个 bundle、一套凭据与一个控制面板，覆盖模型路由、服务端内置工具、媒体生成、决策模型、Harness 权益 MCP、额度/预算与实时语音。

兼容 DSH `>=0.4.0-rc.1 <0.5.0-0`、Node `>=20.10`（`lib/` 使用 JSON import attributes 与 `AbortSignal.any`；CI 覆盖 Node 20.10.0 下限与 20/22/24）。provider id 为 `qwen-token-plan-allin`，不与 DSH 内置的 4 条 pi-ai Token Plan 路由冲突。

> 验证记录（2026-12-29，作者本机）：已在隔离 profile 完成装载、`GET /qwen-token-plan-allin/status` 与两轮真实 Key live 验收（模型 Responses/Chat、内置搜索、决策、图像、视频、TTS、ASR、Harness MCP 直接调用与 DSH 内 7/7 挂载）；`websockets`/`sounddevice` 已安装且 `--check` 通过；控制台真实额度查询已分别用 OAuth 与系统级只读 AK/SK 实测成功（`tier.source=gateway`、7 项权益为真实值），但未在控制台逐笔核对权益扣减，实时语音真实会话仍待实测。完整记录与未验证项见 [docs/LIVE-PROBE-RESULTS.md](docs/LIVE-PROBE-RESULTS.md) / [docs/IMPLEMENTATION-STATUS.md](docs/IMPLEMENTATION-STATUS.md)。

> 方案与调研（历史设计存档；当前行为以本文与 [docs/DETAIL.md](docs/DETAIL.md) 为准）：[docs/PROPOSAL.md](docs/PROPOSAL.md)、[docs/research/docs.md](docs/research/docs.md)、[docs/research/projects.md](docs/research/projects.md)、[docs/research/dsh-ext.md](docs/research/dsh-ext.md)。

## 功能

- **模型 Provider（`qwen-token-plan-allin`）**：千问/DeepSeek 走 Responses（支持 `web_search`、`code_interpreter`、`web_extractor`、`web_search_image`、`image_search` 服务端内置工具），GLM/Kimi/MiniMax 等走 Chat Completions；自动动态目录刷新（默认 30 分钟，不自动做付费能力探测）；套餐感知的模型可见性；思考档位、图片输入、`prompt_cache_key`、重试策略与超时。
- **媒体工具（Harness 权益 MCP 优先，`sk-sp-` 的 Credits 兜底）**：`qwen_image_generate`、`qwen_video_generate`（含 HappyHorse/HappyWan 参数、续查、下载上限、工作区约束）、`qwen_tts_synthesize`、`qwen_asr_transcribe`、`qwen_media_list`（保留 `qwen_image_list` 弃用别名）。工具带 `channel: auto|credits|harness`：`auto`（默认）在 Harness 权益 MCP 已连通且对应权益**还有余额**（按本次请求张数/字符数预检，扣除在途预留）时优先走 MCP 扣权益、不花 Credits——图像走 `TextGenerateImage`（纯文生图，支持 prompt/size/n/negative_prompt/prompt_extend），TTS 走 `TextGenerateSpeech`（输出 WAV，支持 text 与 MCP 音色表），ASR 走 `SpeechGenerateText`（仅公网音频 URL）；参考图/编辑、非 WAV 格式/非 MCP 音色、本地音频文件、带 seed/watermark/非默认模型等 MCP 无法承载的参数，以及权益耗尽/未挂载/未连通时，`auto` 回落 Credits 并在结果 `billing.reason` 说明原因；显式 `channel=credits` 强制 Credits，显式 `channel=harness` 不可用时明确报错（不静默改走 Credits/按量）。已进入 Harness 的调用失败只上抛错误、不自动重试 Credits（避免同一请求双扣费）。视频生成没有独立权益实例，`auto` 仍走 Credits。
- **决策模型**：`qwen_decide` 调用官方 `/compatible-mode/v1/systemone`（`decision-model`），支持 choice / score / noul 与图片输入，按 Credits 计费。
- **Harness 权益 MCP**：使用按量付费 Key（`sk-ws-` / 早期 `sk-`）经 `ctx.mcpManager.register` 动态挂载 7 个已知 One Key MCP 服务（搜索增强、垂类搜索、网页抓取、代码解释器、图像生成、TTS、ASR）；默认 `on-demand` 工具加载；按权益额度与开关自动挂/摘。**默认不启用**：仅当你在面板显式选择 `personal-standard`/`personal-pro`，或显式开启 `allow-overage`（88 折按量超额）时才可能挂载；团队版与未知套餐（`auto`）不会启用。
- **Credits 精度与百分比**：控制台 Gateway 的 `per1MonthUsedCredits` / `per1MonthTotalCredits` 精确到 6 位小数，插件据此计算并在面板/徽标/摘要/命令中按千问后台口径保留两位小数（不再由四舍五入到 0.1% 的百分比反推整数，解决了“刷新后额度不变、与后台不一致”的问题）。官网同款剩余百分比 = `剩余 ÷ 总额`，固定 1 位小数（如 `剩余 197,889.04 (98.9%)`），在概览「套餐与 Credits」、输入栏徽标、摘要弹层和 `/qwen-status` 中与剩余量并列显示；概览与摘要弹层另带进度条（剩余 ≤15% 转警告色、≤5% 转危险色，无有效总额时不渲染百分比/进度条）。
- **额度与预算**：`HarnessBudget` 本地账本 + 可选控制台只读查询（`consoleAuth: false` 默认关闭；打开后可用阿里云 OAuth 2.0 PKCE 或只读 AK/SK 拉取真实套餐 Credits 与 Token Plan 权益额度）。本插件不查询也不管理「服务自带免费额度」（第一层）；刷新不会请求 `freetier/ListBailianFreetier` / `DescribeFqInstance`，也不会因此报「服务免费额度」失败。默认 `harnessPolicy=free-only`：Token Plan 权益额度耗尽即拦截，不自动进入 88 折按量；开启 `allow-overage` 才放行超额（仍受各权益月度预算上限约束）。`pauseCredits` / `pauseHarness` 可本地暂停 Credits 或 Harness 权益通道（不发请求、不扣费）；`budgets` 按权益设置月度上限（默认随套餐取权益额度），用量达上限即停止对应通道（内置工具不再声明、权益 MCP 被摘除、调用前拦截；媒体工具的 Harness 权益 MCP 通道与内置工具共用同一 gate，按本次请求单位数预检，预算/权益不足即回落到 Credits 或拒绝）。Credits 精确余额以控制台为准，本插件只记录调用次数。
- **面板与命令**：插件详情页（`plugins.bundle.config`）完整面板 + 输入栏轻量徽标；`/qwen-status`、`/qwen-doctor`、`/qwen-models`、`/qwen-usage`、`/qwen-voice`、`/qwen-image`、`/qwen-video`、`/qwen-tts`、`/qwen-asr`、`/qwen-media` 命令；内置 Skill `qwen-token-plan-media`（选型、提示词、成本门槛知识）。
- **实时语音**：`/qwen-voice` 或面板启动本机 Python 助手（官方 WebSocket 协议、16k 输入/24k 输出、server VAD、转写），Key 经环境变量注入子进程，不进浏览器；缺 Python 依赖时只提示 `pip install`，不自动安装。

## 安装

**推荐先装到隔离 profile 验证（不要直接在 desktop profile 上试）：**

```powershell
$env:DSH_HOME = "$env:TEMP\dsh-qwen-allin-home"
$repo = (Get-Location).Path   # 本仓库根目录
dsh --profile qwen-allin-test --from-default-profile web
dsh plugin --profile qwen-allin-test add "link:$repo"
dsh --profile qwen-allin-test --host 127.0.0.1 --port 57321 --no-open
```

日常安装（装好后重启 DSH）：在 DSH **Plugins → Add plugin** 选择本仓库目录，或执行 `dsh plugin --profile desktop add "link:<本仓库目录>"`（Windows 下 `dsh` 位于 DSH 安装目录的 `resources\runtime\cli\bin\dsh.cmd`，也可直接用其完整路径）。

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
| `quotaRefreshMinutes` | `10` | 套餐 Credits 与 Harness 权益额度共用的控制台回源周期（分钟，最小 1）；两项同一 tick 刷新。旧键 `tierRefreshHours` 仍兼容（未设本项时按小时折算） |
| `mediaTools` / `decisionTool` / `registerProvider` | `true` | 分别控制工具、决策模型、provider 注册 |
| `defaultImageModel` | `qwen-image-3.5` | 默认图像模型（官方个人版最便宜，1K 0.08 元/张、2K 0.16 元/张）；可改为 `wan2.7-image`（0.20 元/张）或 `wan2.7-image-pro`（0.50 元/张）等。`channel=auto` 纯文生图仍优先 Harness 图像权益 MCP |
| `defaultVideoModel` | `wan3.0-video` | 默认视频模型（与 `happywan` 并列最便宜：480P 0.3 / 720P 0.6 / 1080P 1.2 元/秒；HappyHorse 1.1 为 0.45/0.9/1.2） |

> 输入栏额度徽标仅在当前会话选中的模型 provider 为 `qwen-token-plan-allin` 时显示（其他模型/未选模型时隐藏）；徽标显示「Credits 剩余 x (y%)」，点开摘要弹层会列出剩余量+百分比+进度条与全部 7 项 Token Plan 权益，并带一个「刷新额度」按钮（经控制台 OAuth 重新拉取套餐 Credits/权益；不再查询服务免费额度）。完整数据仍在插件详情页面板中。

> 自动刷新：开启 `consoleAuth` 后，套餐 Credits 与 7 项 Harness 权益额度共用同一个定时器，每 `quotaRefreshMinutes`（默认 10 分钟）一起向控制台回源；面板/徽标每 20 秒读取的是内存快照（不回源）。权益官方余额的新鲜度窗口 = 刷新周期 × 1.5（默认 15 分钟），超窗未回源时未耗尽项退回本地估算；额度查询只读、不消耗 Credits，失败保留上次真实数据并提示，下个周期重试。

## 验证状态与已知限制

- **已用真实 Key 做首轮 live 探针（2026-12-29，详见 [docs/LIVE-PROBE-RESULTS.md](docs/LIVE-PROBE-RESULTS.md)）**：`/models`（25 个 id）、`qwen3.8-flash` Responses 与 `glm-5.3` Chat 流式对话、外部 function tool 调用与结果回传、Responses 服务端 `web_search`、`decision-model`、原生 TTS/ASR、图像生成、HappyHorse 480P 3 秒视频（提交→续查→下载→清单）、媒体清单、Harness 7 个 MCP `tools/list` 与 TTS/图像 MCP 真实调用、隔离 profile + 真实 Key 状态（`catalogSource=live`，16 个对话模型，无密钥泄露）均通过。
- **实测修正**：TTS 服务拒绝省略 voice（400）；`qwen_tts_synthesize` 默认 voice 已改为实测可用的 `longanlingxin`，探针 ASR 改为先用 TTS 生成真实语音再识别；`consoleAuth=false` 时 `/login` 返回 `not-available`。
- **第二轮验收补充**：已装 `websockets 17.4`、`sounddevice 0.5.6`，`realtime/qwen_realtime_voice.py --check` 返回 `ok:true` 且输入/输出设备可用；隔离 profile `plan=personal-pro` 下 Harness 7 个 MCP 全部 connected/mounted（修复了 `mcpManager` 未注入导致的 `no-manager` 问题），`EnhancedSearch/search_pro` 实调成功；Pro 本地估算月额度 200,000 Credits（内置快照已更新）；OAuth 登录页已验证可打开，按用户要求取消并保持 `consoleAuth:false`（`/login` 返回 `not-available`）。
- **仍未验证**：Harness 权益额度在控制台的实际扣减行（已能用网关读到真实余额，但未逐笔核对调用后的变化）；实时语音真实对话（依赖与设备自检已通过，未进行实际语音会话）；真实 DSH 会话中的面板/徽标浏览器渲染与 `/qwen-*` 命令展示（自动化测试为 DOM-free 近似，需在已加载本插件的 DSH 会话中目测确认）；Kimi/MiniMax/GLM-5.x 等新模型（保守配置，未逐一实测）；HappyWan 专有参数/45 秒等。
- 模型清单与能力部分为官方文档快照 + 合理推断（标注 `_estimated`）；`/models` 刷新后保留 16 个对话模型，首次使用请以实际返回与控制台账目为准。
- 控制台额度网关（`bailian-cs.console.aliyun.com/cli/api.json`）与 OAuth 客户端参数沿用旧项目实现，属非公开接口，可能变更或不可用；失败自动回退本地估算，不影响核心对话与媒体功能。
- Harness 媒体工具自动路由已接通（`lib/harness-media.js`）：图像/TTS/ASR 在权益余额存在且 MCP 连通时 `channel=auto` 优先走 MCP；视频无权益实例仍走 Credits。MCP 工具的入参按真实 schema 映射（`bailian_image_gen`：prompt/size/n/negative_prompt/prompt_extend；`bailian_tts`：text/voice（MCP 音色表十档）；`bailian_speech_to_text`：file_urls）。MCP 无法承载的参数（参考图/编辑、非 WAV 格式、非 MCP 音色、本地 ASR 文件、seed/watermark/非默认模型、language_hints/sample_rate 等）自动回落 Credits 并在 `billing.reason` 标明 `harness-unsupported`；MCP 失败不自动重试 Credits。
- 实时语音仅支持本机运行 DSH 且具备麦克风/扬声器的环境；远程执行主机/无音频环境不可用；`pip` 依赖（`websockets>=15`、`sounddevice`、`certifi`）在作者验收环境中曾安装并通过 `--check`；其他环境缺失时插件只提示命令、不自动安装。
- 未解析或未注册的自定义模型（`/models` 新增）按保守文本能力处理；不做自动付费探测。

## 开发

```powershell
node scripts/check.mjs           # 全部 JS 语法检查（当前 119/119）
node scripts/test.mjs            # 核心 164（21 文件）+ 媒体 352（23 文件）= 516 项（离线，不触网）
node docs/client-tests/run.mjs   # Web Client 15 套无 DOM 渲染/交互测试（含 i18n 一致性、脱敏/无障碍、状态竞态与额度百分比回归）
node scripts/voice-test.mjs      # 实时语音脚本 21 passed + 1 skipped（依赖已齐全时跳过缺依赖用例）
node scripts/verify-pack.mjs     # npm pack --dry-run 校验：必需文件齐全、无本地/密钥文件混入
node scripts/probe.mjs           # 可选：实机探针；默认零成本（仅 GET /models），付费需 --paid --yes
```

一条命令跑完离线门禁（等同 CI）：`npm run ci`（语法检查 → 核心/媒体测试 → 客户端测试 → 语音脚本 `--require-python` → tarball 校验）。也可用 `npm test`、`npm run test:client`、`npm run test:voice`、`npm run pack:verify` 单项执行。测试不访问网络、不需要真实 Key。

## 持续集成

- 工作流：[.github/workflows/ci.yml](.github/workflows/ci.yml)，矩阵为 **ubuntu-latest**（Node 20.10.0 下限 + 20/22/24）与 **windows-latest / macos-15-intel**（Node 22），`fail-fast: false`。macOS 固定使用 Intel 镜像以避开 `macos-latest`（arm64）托管 runner 容量不足导致的排队取消（作业未获取到 runner 即失败）；job 超时设为 35 分钟，为 macOS Intel 的排队等待留出余量。
- 步骤：`npm run check` → `npm test` → `npm run test:client` → `node scripts/voice-test.mjs --require-python` → `npm run pack:verify`；Python 为 3.12（仅用于实时语音助手的静态/`--check` 测试，不需要音频设备或网络）。
- 本地没有 CI 环境时可按上面「开发」命令逐项复现；真实浏览器渲染、插槽挂载与实机探针不在 CI 中，需在 DSH 内手动验证。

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
