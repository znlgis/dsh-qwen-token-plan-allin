# 千问 Token Plan 全能版（`@dsh-gis/dsh-qwen-token-plan-allin`）· 插件详情

> 版本：`0.3.3` · 兼容 DSH `>=0.4.0-rc.1 <0.5.0-0` · 许可：MIT（第三方社区插件，非千问/阿里云/DSH 官方产品）
> 本文面向使用者与管理员，说明能力、安装与凭据配置、计费边界、工具与命令、实时语音、验证状态和限制。方案与调研（历史设计存档，当前行为以本文与 README 为准）见 [`docs/PROPOSAL.md`](PROPOSAL.md) 与 [`docs/research/`](research/)。

## 一、验证状态（请先读）

**已使用真实 Key 完成两轮 live 验收（2026-12-29）；仍有部分能力未在真机/真实账号验证。** 详见 [`docs/LIVE-PROBE-RESULTS.md`](LIVE-PROBE-RESULTS.md)。

- **已实测通过**：`/models`（25 个 id）；`qwen3.8-flash` Responses 与 `glm-5.3` Chat 流式对话；外部 function tool 调用与结果回传；Responses 服务端 `web_search`；`decision-model`；原生 TTS（`longanlingxin`/`longanhuan_v3.6`）与 ASR（真实语音 URL/base64）；`qwen_image_generate`（1 张 1024×1024）；`qwen_video_generate`（HappyHorse 480P/3s 提交→续查→下载→清单）；`qwen_media_list`/`qwen_image_list`；Harness 7 个 MCP 的 `tools/list` 与 TTS/图像 MCP 真实调用；隔离 profile + 真实 Key 下 `/status` 200、`catalogSource=live`、16 个对话模型、凭据脱敏。
- **实测发现并已修正**：TTS 服务拒绝省略/空 `voice`（400 `InvalidParameter: Request voice is invalid!`），工具默认 voice 已改为 `longanlingxin`；探针 ASR 改为先用 TTS 生成真实语音再识别（静音 WAV 会 400）；`consoleAuth=false` 时 `/login` 返回 `not-available` 不再启动 OAuth。
- **第二轮验收**：已安装 `websockets 17.4`、`sounddevice 0.5.6`，`realtime/qwen_realtime_voice.py --check` 返回 `ok:true`（输入/输出设备可用）；隔离 profile 设 `plan: personal-pro` 后 Harness 7 个 MCP 全部 `connected`/`mounted=true`（修复了 `mcpManager` 未注入导致的 `no-manager`），`EnhancedSearch/search_pro` 实调成功；本地估算 Pro 月额度修正为 200,000 Credits；`consoleAuth` 启用后 `/login` 能打开官方阿里云 OAuth 登录页。
- **控制台真实额度实测（同日后续，见 LIVE-PROBE-RESULTS §7–§9）**：OAuth 2.0 PKCE 与系统级只读 AK/SK 两条路径均成功拉取真实套餐 Credits（Pro 200,000）与 7 项 Token Plan 权益余额（`tier.source=gateway`、`auth.mode=oauth|aksk`）；随后用户退出 OAuth，桌面端改走 AK/SK，`consoleAuth` 当前配置见各 profile 实际设置（仓库默认仍为 `false`）。
- **尚未实测**：Harness 权益额度在控制台的实际扣减行（已能读到真实余额，未逐笔核对调用后变化）；实时语音真实对话（依赖与设备自检通过，未进行实际语音会话）；真实 DSH 会话中的面板/徽标浏览器渲染与 `/qwen-*` 命令展示（自动化测试为 DOM-free 近似）；Kimi/MiniMax/GLM-5.x 等未逐一实测（保守配置）；HappyWan 专有参数/45s 未验；团队版与管理 API 未验。Harness 媒体自动路由已接线并有离线单测/集成测试覆盖（见下），真实账号下走 MCP 生成一次图片/TTS/ASR 并核对控制台权益扣减仍待实机确认。
- 模型目录仍为官方文档快照 + 合理推断（部分标注 `_estimated`）；`/models` 刷新后只保留对话模型（16 个），媒体模型清单仍按配置；首次使用请以实际返回与控制台账目为准。
- Harness 媒体自动路由（`lib/harness-media.js`，2026-12-29 接通）：图像/TTS/ASR 在 Harness 权益 MCP 已连通、对应权益按本次请求单位数仍有余额（扣除在途预留）且参数能被 MCP 承载时，`channel: auto` 优先经 MCP 执行、扣权益不花 Credits；权益耗尽/未挂载/未连通或参数无法映射（参考图/编辑、非 WAV、非 MCP 音色、本地 ASR 文件、seed/watermark/非默认模型、language_hints/sample_rate 等）回落 Credits 并在 `billing.reason` 说明（`harness-unavailable` / `harness-unsupported`）。显式 `channel=harness` 不可用时明确报错；已进入 Harness 的调用失败不自动重试 Credits。视频生成无独立权益实例，`auto` 仍走 Credits。
- 历史记录（作者本机 2026-12-29，DSH `0.4.0-rc.1`）：已在临时 `DSH_HOME` 的隔离 profile 用 `dsh plugin add link:<本地包>` 安装并启动 Web：日志无插件激活错误；`GET /qwen-token-plan-allin/status` 均 200，响应无密钥泄露；非法前缀凭据 400 拒绝。**桌面正式 profile** 当时已通过插件管理器安装（`package.json` 依赖 + bundle 项 + patch 覆盖行 `plan: personal-pro`、`consoleAuth: false`、`harnessPolicy: free-only`，原 patch 备份为 `cordis.patch.yml.bak-qwen-allin`），安装返回 `restart-required`。该记录不代表当前机器状态；请在已加载本插件的 DSH 会话中确认实际效果。
- 离线验证（2026-12-30 收尾时实测，Node 26 / Windows；CI 覆盖 Node 20.10.0 下限及 ubuntu/windows/macos，见 `.github/workflows/ci.yml`）：`node scripts/check.mjs` 语法 119/119 文件；`node scripts/test.mjs` 核心 164 项（21 文件）+ 媒体 352 项（23 文件）= 516 项全部通过，不触网、不需 Key；`node docs/client-tests/run.mjs` 15 套 Web Client 测试全部通过（含 `i18n_parity` COPY↔locale 一致性、`a11y_redaction` 脱敏/无障碍、`robustness_state` 竞态/重复点击/真实 status 字段兼容、`quota_percentage` 官网同款剩余百分比/进度条与缺失数据降级）；`node scripts/voice-test.mjs` 21 passed + 1 skipped（依赖已齐全时跳过缺依赖用例）；`node scripts/verify-pack.mjs` 144 files ok。本地可执行 `npm run ci` 一次跑完离线门禁；CI job 超时 35 分钟以覆盖 macOS Intel 排队等待。

## 二、能做什么

| 能力 | 说明 | 计费通道 |
|---|---|---|
| 模型对话 / 推理 / 视觉 | 自定义 provider `qwen-token-plan-allin`：千问/DeepSeek 等走 Responses，GLM/Kimi/MiniMax 等走 Chat Completions；支持思考档位、图片输入、`prompt_cache_key`；动态目录默认每 30 分钟刷新（不做自动付费能力探测） | Credits（`sk-sp-`） |
| 服务端内置工具 | Responses 路可声明 `web_search`、`web_search_image`、`image_search`、`web_extractor`、`code_interpreter`（受模型能力与 `harness` 模式约束） | Credits |
| 决策模型 | `qwen_decide` → `/compatible-mode/v1/systemone`，模型 `decision-model`；choice / score / noul，支持图片，多问题并行 | Credits |
| 图像 | `qwen_image_generate`：文生图、参考图编辑/多图融合、框选提示、多 prompt 批量/组图、落盘、清单 | `auto`：纯文生图优先 Harness MCP（`TextGenerateImage` 权益余额充足时），其余/耗尽回落 Credits（`sk-sp-`） |
| 视频 | `qwen_video_generate`：wan3.0（含 prime）、HappyHorse t2v/i2v/r2v、HappyWan；`duration` 校验为 -1 或 2–30 秒（HappyWan 官方 45 秒/24 fps 与编辑/延长专有模式本版未开放为独立参数）；异步提交、`task_id` 续查与补下载；落盘、待办账本 | 默认 Credits（Harness 需显式开启，见验证状态） |
| TTS | `qwen_tts_synthesize`：`qwen-audio-3.0-tts-plus`，mp3/wav/pcm/opus，默认 22050 Hz；落盘 `qwen-audio/` | `auto`：WAV 且使用 MCP 音色表内音色/省略默认音色时优先 Harness MCP（`TextGenerateSpeech` 权益）；其余/耗尽回落 Credits |
| ASR（非实时） | `qwen_asr_transcribe`：`qwen-audio-3.0-asr-flash`，本地工作区音频（base64，≤约 20 MiB）或 https URL，单次 ≤5 分钟；返回文本/句级信息/usage | 本地=Credits；公网 URL 在 `auto` 下优先 Harness MCP（`SpeechGenerateText` 权益），耗尽/不支持参数回落 Credits |
| 媒体清单 | `qwen_media_list`（统一图像/视频/音频）；保留 `qwen_image_list` 弃用别名 | 只读本地 |
| Harness 权益 MCP | 7 个已知服务（联网搜索增强 `EnhancedSearch`、垂类搜索 `VerticalSearch`、网页解析 `WebFetch`、代码解释器 `CodeInterpreter`、图像生成 `TextGenerateImage`、TTS `TextGenerateSpeech`、ASR `SpeechGenerateText`），按 DSH `mcpManager` 动态挂载；默认 `on-demand` | 独立计量（`sk-ws-`，仅个人版 Standard/Pro；默认 free-only） |
| 额度与预算 | 本地账本 + 可选控制台只读查询（默认关闭）；Token Plan 权益额度展示（不查询/不展示服务自带免费额度）；预算预检与超限拦截；`free-only` 默认 | 只读/本地 |
| 实时语音 | `qwen-audio-3.0-realtime-plus` 本机 Python 助手（WebSocket），终端转写与播放；手动启动、不自动重连 | Credits |
| 控制面板与命令 | 插件详情页完整面板 + 输入栏轻量徽标；10 个 `/qwen-*` 命令；内置 Skill `qwen-token-plan-media` | 无（命令仅提示/只读，`/qwen-voice` 启动语音除外） |

### 当前模型清单（媒体 / 语音 / 决策 / 实时语音）

| 类别 | 当前支持的模型 | 默认 | 说明 |
|---|---|---|---|
| 图像 | `qwen-image-3.5`、`qwen-image-3.0-pro`、`wan2.7-image-pro`、`wan2.7-image`；团队版另有 `qwen-image-2.0-pro`、`qwen-image-2.0` | `qwen-image-3.5` | 官方原价（2026-12-30）：3.5 的 1K 输出 0.08 元/张（2K 0.16 元），为个人版最便宜；wan2.7-image 0.20 元/张；3.0 Pro 1K 0.25 / 2K 0.50 元/张（强在文字/海报/编辑）；wan2.7-image-pro 0.50 元/张（4K 文生图/组图）；团队版 2.0 对个人版不可用。可按需在面板/配置中把默认改回 `wan2.7-image-pro` 等。详见 `skill/references/model-cards.md` |
| 视频 | `wan3.0-video`、`wan3.0-video-prime`、`happyhorse-1.1-t2v`、`happyhorse-1.1-i2v`、`happyhorse-1.1-r2v`、`happywan` | `wan3.0-video` | 2–30 秒（-1 由模型决定）、480P/720P/1080P、10 档画幅；HappyWan 的 45 秒/24 fps/编辑延长专有能力本版未开放为独立参数（详见验证状态与能力卡） |
| TTS | `qwen-audio-3.0-tts-plus` | 同左 | 非实时；mp3/wav/pcm/opus；音色以官方音色表与工具 schema 为准 |
| ASR（非实时） | `qwen-audio-3.0-asr-flash` | 同左 | ≤5 分钟；本地文件或 https URL |
| 决策 | `decision-model`（原 `decision-model-preview`，已弃用旧名） | 同左 | `/compatible-mode/v1/systemone`；choice / score / noul；支持图片 |
| 实时语音 | `qwen-audio-3.0-realtime-plus` | 同左 | 本机 Python 助手，非模型工具；WebSocket 协议 |
| 对话/视觉 | 内置目录 25 个条目：千问（`qwen4-max`、`qwen3.8-max/flash`、`qwen3.7-max/plus`、`qwen3.6-flash/plus`、`qwen4-35b-a3b`、`auto` 等）、DeepSeek（`deepseek-v4-pro`、`deepseek-v4.1-flash` 等）、GLM（`glm-5.2`–`glm-5.4`）、Kimi（`kimi-k3.1-pro` 等）、MiniMax（`MiniMax-M2.5`） | — | 以官方目录快照 + `/models` 合并为准；按 `plan` 过滤/标注；个人版/团队版可见集合不同；新增模型保守按文本处理 |

**明确不做 / 不在范围内**：Embedding / Rerank、OCR 专项、音乐生成、3D、世界模型、实时流式 ASR/TTS、语音克隆/音色设计；按量计费模型域名（`*.maas.qianwenaiapi.com` 按量端点）；购买/升级/续费/退订、席位与 SSO、团队管理后台；qwen.ai 消费者 OAuth 订阅（`dsh-qwen-subscription` 属独立账号与计费，不并入）；定时任务、后台批量/刷量、自动付费能力探测；Web 页内实时语音中继（V1 仅本机助手）。

## 三、安装与启用

### 前置

- DSH `>=0.4.0-rc.1 <0.5.0-0`（更高版本未验证）；Node `>=20.10`（`lib/` 使用 JSON import attributes 与 `AbortSignal.any`；CI 覆盖 Node 20.10.0 下限与 20/22/24）。
- 仅支持本机执行主机（工具依赖会话工作区落盘；远程/无工作区执行主机不支持）。

### 安装

1. **推荐先装到隔离 profile 验证**，避免直接影响日常 desktop profile。可参考根目录 [`README.md`](../README.md) 的隔离 profile 启动命令（`DSH_HOME` 指向临时目录 + `dsh --profile <name> --from-default-profile web`）。
2. 在 DSH **Plugins → Add plugin** 选择本地包目录，或由插件管理器安装本地包（`plugin_manager` 工具的 `install_bundle`，`target` 为包绝对路径）。
3. 安装/启用后重启或等待热重载；打开 **Plugins** 确认 bundle 标题、图标、描述与行状态，详情页应出现本插件面板。
4. 会话内模型选择器出现 **千问 Token Plan 全能版**（provider id `qwen-token-plan-allin`）即表示 provider 注册成功（若 `registerProvider: false` 则不出现，为“观察模式”）。

> 安装方式随 DSH 版本可能变化，以当前 DSH 的 Plugins 页面/插件管理器为准；不要手改 profile 的 `package.json` 或 `cordis.patch.yml`。

### 启用开关（面板“预算与策略”或 profile 配置）

| 配置键 | 默认 | 说明 |
|---|---|---|
| `registerProvider` | `true` | `false` = 观察模式：只启用面板/工具/MCP/额度，不注册模型 provider（适合把对话固定在内置 pi-ai 路由） |
| `mediaTools` / `decisionTool` | `true` | 独立开关媒体工具与 `qwen_decide` |
| `plan` | `auto` | 个人版 `personal-lite/essential/standard/pro`、团队版 `team-standard/advanced/premium`、`auto`。用于目录过滤与 Harness 资格判断 |
| `harness` | `auto` | Responses 内置工具声明模式：`auto` / `none` / 指定列表 |
| `mcpEquity` | `auto` | Harness 权益 MCP 开关；`off` 关闭。**只有** `plan` 显式为 `personal-standard`/`personal-pro`，或显式开启 `allowOverage` 时才可能挂载 |
| `mcpToolLoading` | `on-demand` | MCP 工具按需加载（省 schema Token）或 `eager` |
| `harnessPolicy` | `free-only` | `free-only` = Token Plan 权益额度耗尽即停；`allow-overage` = 允许 88 折按量超额（需配预算并知悉现金账单风险） |
| `allowOverage` | `false` | 显式开启超额按量（与 `harnessPolicy` 联动的保护开关） |
| `consoleAuth` | `false` | 开启后可用控制台 OAuth 2.0 PKCE 或只读 AK/SK 查询真实额度（非公开接口，失败自动降级） |
| `quotaRefreshMinutes` | `10` | 套餐 Credits 与 Token Plan 权益额度共用的控制台自动刷新周期（分钟，最小 1）。两者同源同鉴权并在面板并排展示，合并为同一个定时器同一 tick 刷新；旧键 `tierRefreshHours` 在未配置本项时按小时折算兼容 |
| `configEditor`（面板保存） | — | 面板保存可编辑字段后会提示“可能重载插件行”；部分字段保存后需稍等刷新 |

`plan`、`harnessPolicy`、`allowOverage`、`mcpEquity`、`registerProvider`、`budgets`、`pauseCredits`、`pauseHarness`、`mcpToolLoading`、`consoleAuth`、`catalogRefreshMinutes`、`quotaRefreshMinutes`、`mediaTools`、`decisionTool`、`recordPrompts`、`legacyAliases`、`proxy`、`endpoint`、`billingDay`、默认媒体模型、`mcpHost` 等可在面板/配置中调整（完整字段与白名单见 `lib/config.js` 的 `resolveConfig` 与 `EDITABLE_CONFIG_KEYS`）。

## 四、凭据配置（Key 不要贴聊天、不要写进配置文件）

### 两把 Key、两个引用名

| 凭据 | 默认引用名 | 格式 | 用途与计费 |
|---|---|---|---|
| Token Plan 订阅 Key | `QWEN_TOKEN_PLAN_CN_API_KEY` | 必须以 `sk-sp-` 开头 | 模型/视觉/内置工具/决策/图像/视频/TTS/ASR/实时语音，全部 **Credits** |
| Harness 按量付费 Key（可选） | `BAILIAN_PAYG_API_KEY` | `sk-ws-`（早期 `sk-`） | 仅 Harness 权益 MCP；独立计量，不占 Credits；仅个人版 Standard/Pro 有权益 |
| 阿里云只读授权（可选） | `ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET` | RAM AK/SK（只读） | 仅控制台额度查询；需同时开启 `consoleAuth`；不会用于模型或媒体调用 |

- **两把 Key 不可混用**：Token Plan 调用只接受 `sk-sp-`；Harness MCP 只接受 `sk-ws-` / 早期 `sk-`。前缀不符时插件在写入与调用前给出明确错误/提示，不会把 `sk-sp-` 用于 MCP，也不会把按量 Key 当 Credits 用。
- **配置方式（推荐）**：打开本插件详情页面板 → **凭据** 页：
  1. 在“Token Plan 订阅 Key”输入 `sk-sp-…`，点击保存（经 `POST /qwen-token-plan-allin/credentials` 走 DSH `ctx.credentials.set`，只显示掩码与来源）；
  2. 可选：在“Harness 按量付费 Key”输入 `sk-ws-…` 保存；
  3. 可选：在“控制台只读授权”完成 OAuth 登录，或填只读 AK/SK（需先在配置中开启 `consoleAuth`）。
  4. 也可在 DSH 的凭据设置/凭据库中直接写入相同引用名；若 profile 没有凭据服务，面板会提示改用 DSH 凭据库或环境变量。
- **兼容别名（只读回退，默认 `legacyAliases: true`）**：Token Plan 依次 `QWEN_TOKEN_PLAN_CN_API_KEY` → `QWEN_TOKEN_PLAN_API_KEY` → `DASHSCOPE_API_KEY` → `TOKEN_PLAN_API_KEY`；Harness 依次 `BAILIAN_PAYG_API_KEY` → `QWEN_MCP_KEY`。仅当前缀合法时生效；生效来源会在面板标为“别名”。插件**不会**自动复制、覆盖或删除旧凭据。
- **无任何凭据时**：插件仍可加载并显示面板/诊断；模型、媒体、实时语音与 MCP 显示“未配置/不可用”，不会发无效付费请求。
- **Key 纪律**：Key 只在 DSH 凭据库与 Host 进程内存中；浏览器只能拿到遮罩与 `configured/source`；不进入配置、目录缓存、账本、会话日志、URL 或错误回显。**不要把 Key 发到聊天、Issue、截图或日志里**；也不要在终端命令行参数里传 Key（实时语音脚本只从环境变量读取）。

## 五、模型路由与内置 pi-ai 4 路由共存

- DSH 内置的 `llm-pi-ai` 已自带 4 条 Qwen Token Plan 路由（`qwen-token-plan`、`qwen-token-plan-cn`、`qwen-token-plan-individual`、`qwen-token-plan-individual-cn`），它们继续可用；**本插件不覆盖、不删除、不改写它们**。
- 本插件注册自己的 provider id **`qwen-token-plan-allin`**（显示名“千问 Token Plan 全能版”），与内置路由并存，互不冲突。
  - 选内置 pi-ai 路由：仅 Chat Completions，使用官方内置的模型与能力，不具备本插件的 Responses 内置工具声明、动态目录与插件侧治理。
  - 选 `qwen-token-plan-allin`：可使用 Responses/Chat 双协议分流、服务端内置工具、动态目录、预算与媒体/MCP 统一治理。
  - 不想让对话走本插件时：设 `registerProvider: false`（观察模式），或直接在模型选择器选择其他路由。
- **模型启停开关（2026-12-29）**：面板「模型目录」页列出当前套餐可见的全部模型，每个模型一个开关（另提供「全部启用」「全部关闭」）。关闭的模型不再由 `adapter.listModels(provider)` 返回，因此不会出现在 DSH 的模型选择器/`/model` 弹层中；点击开关即时生效（`POST /models`，无需重载插件行），状态保存在插件数据目录的 `models.json`（`{ version: 1, disabled: [...] }`），并在同档位重载/重启后保持；每次变更发出 `llm/models-updated(provider)` 让宿主刷新选择列表。关闭的模型仍保留在目录中（`listAllModels`、`resolveModel`），可随时重新启用；`/qwen-models` 与概览会标注可见/总数，诊断在有关闭项时给出 warning。若全部关闭，面板会给出醒目提示（DSH 模型列表将为空）。
- **动态目录**：冷启动使用内置官方快照（当前内置 25 个条目，含 `auto` 与千问/DeepSeek/GLM/Kimi/MiniMax 等对话/视觉模型，按 `plan` 过滤/标注）；随后 `GET /compatible-mode/v1/models` 合并（默认 30 分钟、可关），失败保留旧快照；不自动做付费能力探测，也不自动改写 `llm-pi-ai` 配置。新增模型默认按保守文本能力处理。
- **端点**：默认官方 `https://token-plan.maas.qianwenaiapi.com`（北京）：
  - Responses：`/compatible-mode/v1/responses`；Chat：`/compatible-mode/v1/chat/completions`；目录：`/compatible-mode/v1/models`；决策：`/compatible-mode/v1/systemone`；
  - 图像：`/api/v1/services/aigc/multimodal-generation/generation`；视频：`/api/v1/services/aigc/video-generation/video-synthesis` + `/api/v1/tasks/{task_id}`；
  - TTS：`/api/v1/services/audio/tts/SpeechSynthesizer`；ASR：`/api/v1/services/aigc/multimodal-generation/generation`；实时语音：`wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime?model=qwen-audio-3.0-realtime-plus`。
  以上路径以官方文档/实测为准；`endpoint` 可改为官方兼容端点，但请勿指向按量计费域名（会另行计费）。
- **冲突诊断**：面板诊断会提示检测到的旧插件 provider/同名 MCP 服务/其他 qwen 订阅 provider；插件只提示，不自动停用或修改其他插件。

## 六、两份账本与计费策略（默认 free-only）

### 两套账互不混算

| | Token Plan Credits | Harness 权益 |
|---|---|---|
| Key | `sk-sp-` 订阅 Key | `sk-ws-`（早期 `sk-`）按量 Key |
| 覆盖 | 模型/视觉、Responses 内置工具、决策模型、图像/视频/TTS/ASR、实时语音 | 7 个自研工具的 MCP（搜索、垂类、网页、代码、图像、TTS、ASR）；另有 4 个平台服务（RAG、Memory、Managed Agent、云沙箱）无免费额度、默认不接入 |
| 额度 | 套餐 Credits + 加油包；用尽被上游阻断，**不会自动转按量** | 先 Token Plan 权益免费额度（个人版 Standard/Pro 按月；服务自带免费额度由阿里云侧先抵扣，本插件不查询/不展示）→ 超出后 **88 折按量**（现金账单，不占 Credits） |
| 资格 | 个人版/团队版均有 | **仅个人版 Standard/Pro**；Lite/Essential 无；团队版无 |

### 默认策略：权益额度优先、用尽即停、超额必须显式开启

- 默认 `harnessPolicy: free-only`：Token Plan 权益额度耗尽时，停用对应 MCP 通道并提示，**不会自动进入 88 折按量**；若 Credits 仍可用，可回落 Credits 通道（由工具/路由决定）。本插件不管理服务自带免费额度（第一层），也不向 `freetier/ListBailianFreetier` 或 `BssOpenAPI-V3/DescribeFqInstance` 发请求。
- `plan: auto`（未确认套餐）与团队版：**不启用 Harness 权益 MCP**（避免未知套餐误用按量）；面板会提示先选择 `personal-standard` 或 `personal-pro`。
- 只有你显式切换 `harnessPolicy: allow-overage`（或 `allowOverage: true`）并配置预算，才允许按量超额；此时可能产生真实现金账单，面板会有醒目警告。`allow-overage` 下权益额度耗尽**不再摘除/拦截**（超出按 88 折计费），但**各权益月度预算仍然生效**：预算触顶时同样停止声明内置工具、摘除对应 MCP 并拦截调用——要让超额真正可继续，需把对应预算调到本周期已用量之上（或设足够大的上限）。
- 4 个平台服务（RAG/Memory/Managed Agent/云沙箱）与 `VideoGenerate`（无免费额度）**默认不挂载**；自定义 MCP 需在配置 `extraMcpServers` 显式标记会产生按量费用（面板只读展示）。
- `pauseCredits` / `pauseHarness` 可一键暂停对应通道：`pauseCredits` 在**本地**拦截模型请求（适配器 `stream` 直接报错，不发 HTTP）、`qwen_decide`、`qwen_image_generate` / `qwen_video_generate` / `qwen_tts_synthesize` / `qwen_asr_transcribe`（`QWEN_CREDITS_PAUSED`）、实时语音启动（面板与 `/qwen-voice` 均提示），全部不发请求、不扣费；`pauseHarness` 使 7 个权益 MCP 完全不挂载（`mcp.reason=paused`，`servers=[]`），同时该 provider 的模型请求不再声明任何服务端内置工具（本地 function 工具不受影响）。
- `budgets` 可按权益设置月度上限（单位：图像=张、TTS=字符、ASR=秒、搜索/网页/代码=次；**默认随所选套餐取权益额度**：Pro 为 500/500/5000/500/10000/18000/50，Standard 为 100/100/1000/100/10000/18000/20）。本周期用量按「权益额度 + 超额按量」合计计入（`byBudget`，跨实例合并、随订阅周期清零），`used + 本次单位数 > limit` 即判不足：对应内置工具不再声明、权益 MCP 被摘除、调用前 `tools.guard` / 媒体工具预检直接拦截并说明预算上限与已用量；面板「预算与策略」显示每项「本周期已用 x / limit 单位」与「已用尽」状态，概览计费来源标为「月度预算已用尽」。`harnessBudget:false` 或 `{disabled:true}` 会关闭整个预算机制（含权益额度拦截与月度预算）。
- 计费来源（`usage.chargeSources`）新增 `budget`（月度预算已用尽，调用会被拦截）与 `paused`（对应通道被 `pauseHarness` / `pauseCredits` 暂停）；面板概览与摘要可据此直接看到某权益当前状态。

### 额度数据来源与诚实标注

- **本地账本**（始终可用）：`HarnessBudget` 记录本周期调用次数与各权益单位数（张/字符/秒/次），不伪造“精确 Credits 余额”。
- **控制台真实数据**（可选增强，`consoleAuth: false` 默认关闭）：通过阿里云 OAuth 2.0 PKCE 或只读 AK/SK 调控制台 CLI 网关（非公开接口，可能变更/失效），拉取套餐 Credits 与 Token Plan 权益额度（不查询服务免费额度）；失败只降级，不影响核心功能；面板/命令会标注来源（`gateway`=控制台真实、`estimated`=本地估算、`fallback`=内置/配置兜底）与时间。**自动刷新**：套餐 Credits 与 7 项权益共用同一个定时器与同一周期 `quotaRefreshMinutes`（默认 **10 分钟**，最小 1；旧 `tierRefreshHours` 未设新键时按小时折算），同一 tick 一起回源；面板/徽标每 20 秒轮询的是内存快照，不触发回源。权益官方余额的新鲜度窗口 = `max(15, ceil(周期 × 1.5))` 分钟（默认 15 分钟），超窗未回源时未耗尽项退回本地估算；`GET /status` 的 `usage.equitiesFresh` / `usage.equityFreshMinutes` 暴露该窗口与当前是否新鲜。单次刷新失败仅记录错误并保留上次真实快照（`tier.credits` 不被清空），下个周期自动重试；若仅 `usage` 被拒而 `quota-config` 仍可用（partial），会保留上一次网关快照的精确已用/剩余 Credits，不覆盖成估算值。
- **Credits 口径与精度（2026-12-29 修正，2026-12-30 补充官网同款百分比）**：网关 `usage` 同时返回 `per1MonthPercentage`（0–1 的比例，如 `0.01055481227` = 1.0555%）与精确字段 `per1MonthUsedCredits`（可到 6 位小数，如 `2110.962454`）/ `per1MonthTotalCredits`（当前周期有效总额度）。插件直接采用精确字段：概览、输入栏徽标、摘要弹层、`/qwen-status` 与 `qwen_plan_status` 的 Credits 一律保留**两位小数**（与千问后台一致，如已用 `2,110.96`、剩余 `197,889.04`）；状态里的 `percentage` 仍按 `已用 ÷ 总额` 计算并保留 4 位小数（供状态/兼容用途）。界面另按官网「剩余量 (百分比)」口径显示**剩余百分比** = `剩余 ÷ 总额`（0–100，限制在 0–100 区间），固定 1 位小数：概览「剩余」行显示 `197,889.04 (98.9%)` 并带进度条；输入栏徽标显示 `Credits 剩余 197,889.04 (98.9%)`；摘要弹层显示同一百分比、紧凑进度条及重置时间；`/qwen-status` 显示 `剩余 197,889.04 (98.9%) / 200,000.00`。进度条宽度 = 剩余百分比（≤15% 警告色、≤5% 危险色），无有效总额/剩余（null、0、负数、非数值）时不显示百分比和进度条，不出现 `NaN%`。`remaining = round2(已用) 与 total 相减`，保证显示上 `已用 + 剩余 = 总额`。账本内部保存 6 位小数的 `totalCredits/usedCredits` 与 `promoUsedCredits/promoTotalCredits`（加油包/赠送额度仅在非 0 时单独带出为 `tier.credits.promoTotal/promoUsed`，不混入套餐 `total`）；旧账本无精确字段时回退到百分比估算，下一次刷新即被精确值覆盖。此前版本把百分比四舍五入到 0.1% 再反推整数 Credits（20 万额度下每约 2,000 Credits 才变化 1 格），因此既与后台两位小数不一致，也让刷新后的小幅用量变化“看起来没变”。
- 计费真源是千问/百炼控制台；本插件的数字、本地清单与 `usage` 仅作核对与防超额提示。
- Credits 无逐模型单价，本地不做精确余额硬上限；可设“本周期最多调用 N 次”的软/硬计数；Credits 用尽由上游 `429 insufficient_quota` 阻断，插件对该错误**停止并提示**，不重试、不转按量。
- 本地账本与目录缓存在 `$DSH_HOME/qwen-token-plan-allin/`（默认 `~/.dsh/qwen-token-plan-allin/`；待办任务账本在输出目录的 `.pending-tasks.json`）。多实例/热重载按合并策略处理；损坏文件会留证并尝试恢复。

## 七、工具清单（模型可见）

| 工具 | 关键参数（摘要，完整 schema 以工具注册为准） | 行为 / 输出 |
|---|---|---|
| `qwen_image_generate` | `prompt` / `prompts`(1–6)、`model`（默认 `qwen-image-3.5`，可选 `qwen-image-3.0-pro`、`wan2.7-image`、`wan2.7-image-pro` 及团队版 `qwen-image-2.0-pro`/`qwen-image-2.0`）、`size`（`宽*高`，默认 `1024*1024`）、`count`(1–6，总张数≤6)、`negative_prompt`（仅 qwen-image 3.0/2.0 系列作为独立字段；3.5 与 wan2.7 折入提示词并告警）、`image_urls` / `image_paths`(1–3)、`edit_region`、`seed`、`watermark`、`prompt_extend`、`timeout_ms`(5s–600s)、`output_dir`、`name_prefix`、`channel`(`auto`/`credits`/`harness`) | 同步生成，落盘 `qwen-images/`（可改），图片进入对话附件；返回路径/尺寸/字节/`billing`/warnings/`manifestPath` |
| `qwen_video_generate` | `prompt`、`model`（`wan3.0-video`、`wan3.0-video-prime`、`happyhorse-1.1-t2v/i2v/r2v`、`happywan`）、`resolution`(480P/720P/1080P)、`ratio`（`adaptive` 等 10 档）、`duration`（-1 或 2–30）、`audio`、`watermark`、`seed`、`prompt_extend`、`media[]`（`first_frame`/`last_frame`/`reference_image`/`reference_video`/`reference_audio`/`file`/`link`）、`task_id`、`wait_seconds`(1–1800)、`output_dir`、`channel` | 异步提交；默认等待 90s，未完成返回 `status: pending` + `task_id`；用同一 `task_id` 再调用续查/补下载（不重复提交、不重复计费）；落盘 `qwen-videos/`；待办记录 `.pending-tasks.json`（24h 内有效）。首帧与参考/file/link 的互斥组合会在本地提前拒绝 |
| `qwen_tts_synthesize` | `text`（必填，按字符计费）、`voice`（省略用默认 `longanlingxin`；实测服务不接受省略/空 voice，返回 400 `Request voice is invalid!`；`longanhuan_v3.6` 亦实测可用）、`format`(`mp3`/`pcm`/`wav`/`opus`，默认 `mp3`)、`sample_rate`(8000–96000，默认 22050)、`model`（默认 `qwen-audio-3.0-tts-plus`）、`output_dir`、`name_prefix`、`channel` | 同步合成，流式下载到 `qwen-audio/`（默认上限 32 MiB），返回 `path`/`bytes`/`format`/`sampleRate`/`voice`/`usage`/`billing`/manifest；付费请求不自动重试 |
| `qwen_asr_transcribe` | `audio_path`（工作区本地文件，≤20 MiB，编码为 data URL）或 `audio_url`（公网 https，禁止内嵌凭据与私网地址），二选一；`format`（缺省按扩展名推断，上游必填）、`sample_rate`、`language_hints`（≤4）、`model`（默认 `qwen-audio-3.0-asr-flash`）、`channel` | 非实时，单次 ≤5 分钟（超长由上游拒绝并报 `QWEN_ASR_AUDIO_TOO_LONG`，请切分）；返回 `text`/`sentence`/`usage`/`billing`/`source` |
| `qwen_media_list` | `kind`(`all`/`image`/`video`/`audio`)、`output_dir`（省略则聚合默认媒体目录 `qwen-images`、`qwen-videos`、`qwen-audio` 与旧 `qwen-media-output`）、`limit`(1–50，默认 10) | 只读 `.manifest.jsonl` 清单，支持旧清单（无 `kind` 视为图像）；按时间排序返回最近条目 |
| `qwen_image_list` | `qwen_media_list` 的弃用别名（保留一个版本）；旧图像清单行为：只读单个目录（默认 `qwen-images/`），不聚合多目录 | 只读本地，不消耗 Credits |
| `qwen_decide` | `state`（字符串/对象/数组）、`questions`（按 id 键控：`choice`/`score`/`noul`，含 instructions 与 criteria/scale）、`image`、`images`（最多 16 张，每题最多 4 张）、`timeout_ms`(5s–120s，默认 30s) | 调 `/systemone`（模型 `decision-model`），返回结构化 `answers`（含 choice/score/noul、probabilities、confidence）；仅 Credits；`pauseCredits` 时拒绝 |
| `qwen_plan_status` | 无参数 | 只读返回套餐/凭据可用性（无密钥）/目录摘要/预算/MCP/策略等状态；不消耗 Credits |

**通道约定（媒体工具）**：

- `channel: auto`（默认）：Harness 权益 MCP 已连通、对应权益仍有余额（按本次请求单位数预检并在途预留；与内置工具/预算共用 `budget.gate`）且本次参数能被 MCP 工具承载时优先走 Harness（扣权益、不花 Credits），并在结果 `billing` 中写明 `requested/available/fallback/reason`；否则回落 Credits（`reason=harness-unavailable|harness-unsupported`）。`model: "mcp:<tool>"` 与清单 `channel: "harness"` 标明实际通道。
- `channel: credits`：强制 Credits。`channel: harness`：强制 Harness；适配器不可用时**明确报错**，不会静默回落到 Credits 或按量。
- 所有付费调用仅在当前会话回合由模型/用户触发；不提供后台批量或定时任务。视频/图像等失败重试遵循“付费步骤不重复提交、结果可续查”的原则。

**产物与清单**：默认写入会话工作区的 `qwen-images/`、`qwen-videos/`、`qwen-audio/`（`output_dir` 可改，但必须留在会话工作区内并防 symlink/junction 越界）；`.manifest.jsonl` 记录模型、提示词/文本、参数、文件、时间与 usage（`recordPrompts: false` 可关闭提示词记录）；下载有字节上限与类型/魔数校验；视频任务账本 `.pending-tasks.json` 原子写、损坏留证。

## 八、命令（10 个 `/qwen-*`）

| 命令 | 说明 | 是否产生付费调用 |
|---|---|---|
| `/qwen-status` | 查看凭据是否配置、Provider/模型数、套餐与 Credits 来源、Harness 策略与 MCP 状态摘要 | 否（只读） |
| `/qwen-doctor` | 只读诊断：Provider、Token Plan 凭据、模型目录、Harness 按量 Key、MCP 状态、警告与冲突提示 | 否（只读） |
| `/qwen-models` | 列出当前套餐可见的模型（id + 描述） | 否（只读目录） |
| `/qwen-usage` | 查看周期起点、本周期调用记录与 Token Plan 权益剩余摘要 | 否（只读本地账本/快照） |
| `/qwen-voice [start\|stop\|status]` | 启动 / 停止 / 查看本机实时语音助手；缺省 `start` | 启动后语音会话消耗 Credits；`status` 不消耗 |
| `/qwen-image` | 返回 `qwen_image_generate` 的用法提示（知识型，不直接调用） | 否 |
| `/qwen-video` | 返回 `qwen_video_generate` 的用法提示 | 否 |
| `/qwen-tts` | 返回 `qwen_tts_synthesize` 的用法提示 | 否 |
| `/qwen-asr` | 返回 `qwen_asr_transcribe` 的用法提示 | 否 |
| `/qwen-media` | 媒体选型/提示词知识提示；指向内置 Skill `qwen-token-plan-media` 与 `/qwen-models` | 否 |

说明：`/qwen-image` 等 5 个命令只给提示、不发起付费请求；真正生成请直接向会话描述需求（模型调用对应工具）。`/qwen-voice` 的 `start|stop|status` 为原始输入，大小写不敏感、缺省 `start`。

## 九、内置 Skill：`qwen-token-plan-media`

- 位置：`skill/SKILL.md` + `skill/references/model-cards.md` + `skill/references/prompt-guide.md`；由本插件通过 `ctx.skills.registerProvider` 以 `provider: qwen-token-plan-allin`、`rank: 600`、`source: bundled` 注册（名字 `qwen-token-plan-media`，避免与旧 `dsh-qwen-media` 冲突）。
- 触发：会话中描述生图/生视频/配音/转写/判定需求时由模型加载；或 `/qwen-media`、`/qwen-image` 等命令给出提示；也可在 Skill 目录中手动选择。
- 内容：模型选型两段式提问（Q1 模型对比 → Q2 规格与成本确认）、成本确认门槛（视频 >10s / 1080P+、图像 4K / n>1 / 组图等）、提示词公式、参考图保真（特征锁/画风锁/先立绘再视频/首帧互斥）、TTS/ASR/决策提示、错误路由（401/403/404/429/审核/超时/额度耗尽）。
- 纪律：知识层**不直接执行旧脚本**，只引导使用本插件的原生工具；强调 Credits 由 `sk-sp-` 扣、Harness 由宿主路由且默认 `free-only`；**不编造未公开参数**；**不后台批量、不自动探测免费额度**；未确认能力明确标注“以实测为准”。
- 来源与许可：改写自 `sh-lsy/dsh-qwen-media@1.2.2`（MIT，Copyright (c) 2026 SH），详见 [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)。

## 十、实时语音（本机助手）

**入口**：插件面板 →「实时语音」页点击“开始实时语音/停止”；或 `/qwen-voice [start|stop|status]`；也可在本机终端手动运行 `python realtime/qwen_realtime_voice.py`（详见 [`realtime/README.md`](../realtime/README.md)）。

**依赖（需手动安装，插件不会自动安装）**：

```bash
pip install "websockets>=15" sounddevice certifi
```

- 需要 Python 3.9+、麦克风与扬声器（本机运行 DSH；远程主机/无音频环境不可用）；Linux 若缺 PortAudio 需先用系统包管理器安装（如 `libportaudio2`）。
- 缺 Python 或依赖缺失时：面板显示 `supported: false` 与 `pip install` 提示；`/qwen-voice` 返回失败原因；不会自动 pip 安装。可用 `--check` 自检（不联网、不打开音频流）：输出单行 JSON，含 `python`、`deps: {websockets,sounddevice,certifi}`、音频设备可用性、Key 是否配置（仅布尔值）；退出码 0=可用 / 3=依赖或音频不可用。

**启动方式与安全**：

- Host 从 DSH 凭据库解析 `QWEN_TOKEN_PLAN_CN_API_KEY`，通过**子进程环境变量**注入；Key 不进浏览器、不进命令行参数、不落盘。
- 子进程参数：`--voice <音色>`、`--instructions <指令>`（面板/命令默认不传，使用默认值：音色 `longanqian`、指令“你是语音助手，回答简洁自然。”）；也可用环境变量 `QWEN_REALTIME_VOICE` / `QWEN_REALTIME_INSTRUCTIONS` 覆盖。
- 协议：官方 `wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime?model=qwen-audio-3.0-realtime-plus`；`session.update` 指定 `modalities: [audio, text]`、`voice`、`instructions`、PCM 格式与 `server_vad`（阈值 0.5、静音 600 ms）；16 kHz 输入 / 24 kHz 输出单声道 int16；事件含 `input_audio_buffer.append`、`response.audio.delta`、`response.audio_transcript.*`、用户语音转写完成事件等。
- 输出：`[你说] …` 与 `[AI] …` 转写、错误提示打印在启动它的终端/子进程 stdout；当前面板只展示运行状态、PID、启动时间与最近错误，不内嵌转写文本。Host 在 `/status` 的 `realtime.output` 中暂存最近约 20 段（≤4000 字符、已脱敏）子进程输出，供诊断（及后续界面）使用。用户开始说话时清空本地待播放缓冲，减少模型语音盖住用户。
- 退出：`Ctrl+C` 或面板“停止”（Host 向子进程发送终止信号）后干净退出（脚本退出码 0）；**不自动重连**（避免重复消耗 Credits）、不后台常驻、不自动启动。
- 只走 Credits（`sk-sp-`）；不占 Harness 权益。依赖（`websockets`/`sounddevice`/`certifi`）与音频设备自检已通过，但**未用真实 Key 做 live 语音会话验证**；当前只做纯语音对话，不支持工具调用。地址仅允许官方 `wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime` 或显式回环 IP（`127.0.0.1`/`[::1]`），其它 `wss://` 主机一律拒绝，避免 Key 被 `--url`/`QWEN_REALTIME_WS_URL` 发往第三方。
- 转写文本会打印到启动实时语音的终端/子进程输出，并暂存在 Host 的 `realtime.output`；请按隐私要求使用，敏感对话不要在不信任的环境中启动。

## 十一、控制面板与界面

- **插件详情页完整面板**（`plugins.bundle.config`，key=包名）：8 个页签——概览、凭据、模型目录、预算与策略、Harness 权益、媒体、实时语音、诊断导出。
  - 概览：套餐/额度来源与时间、Credits 概览（总额度/已用/剩余，剩余行带官网同款百分比与进度条）、Token Plan 权益额度、凭据状态、警告与冲突。
  - 凭据：Token Plan Key、PAYG Key、控制台 OAuth/AK-SK 的保存/移除/登录/退出（只显示掩码，不显示明文）。
  - 模型目录：Provider 状态、模型数（可见/总数）/来源/同步时间、刷新按钮、默认模型；下方「模型选择列表」逐模型开关（全部启用/全部关闭），用于把不需要的模型从 DSH 模型选择列表中隐藏。
  - 预算与策略：`plan`、`harnessPolicy`/`allowOverage`、各权益预算、`pauseCredits`/`pauseHarness`、`recordPrompts`、`consoleAuth` 等；保存后可能重载插件行并轮询状态。
  - Harness 权益：总开关/原因、服务列表与状态、工具加载模式、自定义 MCP 只读展示。
  - 媒体：默认图像/视频/TTS/ASR 模型、目录；实时语音：环境支持/Python/依赖/PID/启动时间/最近错误/提示 + 开始/停止按钮。
  - 诊断导出：只读展示与复制当前状态 JSON（不含密钥），供排障。
- **输入栏轻量徽标**（`conversation.input.right`，不可用时回落 `conversation.input.left`/`dock`）：显示「Credits 剩余 x (y%)」额度摘要，点击打开摘要弹层（剩余量+百分比+紧凑进度条、已用、来源、重置时间、7 项权益）或跳转面板；不阻塞对话。
- 界面使用 DSH 主题 token（`--dsw-alias-*`）与自绘控件，中英文文案；对话式摘要仅展示状态，不含密钥。
- 面板只调用本插件同源前缀路由 `/qwen-token-plan-allin/*`（`GET /status`、`POST /refresh`、`/credentials`、`/login`、`/login/cancel`、`/logout`、`/config`、`/voice/start`、`/voice/stop`、`/voice/status`），全部经宿主鉴权；浏览器拿不到明文 Key。
- 客户端兼容与安全（2026-12-29 加固）：`COPY` 与 `locale/zh.json`、`locale/en.json` 逐键/逐值一致（由 `i18n_parity` 套件守护）；诊断导出与只读自定义 MCP 列表会屏蔽敏感字段名（`value`/`secret`/`token`/`accessToken`/`clientSecret`/`cookie`/`privateKey` 等）以及 URL 查询参数中的密钥（`key`/`api_key`/`token`/`access_token`/`accessKeySecret` 等）；`mcp.reason` 覆盖真实 Host 值（`missing-key`/`mounted`/`none-mounted`/`plan-ineligible`/`team-unsupported`/`init-failed` 等）并兼容旧 `ok`/`no-key`；旧载荷中的 `dev.liveVerified`/`dev.testedLive`、`usage.serviceQuotas` 与 `service` 计费来源会被静默忽略（旧版“尚未使用真实 Key 完成联调验证 / 尚未做真实 Key 联调验证”两处提示已移除，因为 Host 曾把 `liveVerified` 硬编码为 `false`，提示恒真且无法反映真实联调状态）；`credentials.console.enabled`/`policy.consoleEnabled` 为 `false` 时直接禁用 OAuth 登录并显示“未启用”，登录链接仅接受 `http(s)` 协议；同一 tick 的停止/重启会重新拉取状态，重复点击只发一次请求。

## 十二、隐私、安全与合规

- **密钥**：只存在 DSH 凭据库/受控 credential record；配置、缓存、账本、清单、日志、错误、HTTP 响应均不含明文；写操作走 DSH 凭据服务；掩码展示。实时语音 Key 只经子进程环境变量传递，脚本输出前对 `sk-…` 脱敏。
- **出站**：默认仅官方 `token-plan.maas.qianwenaiapi.com`（媒体/模型/实时语音）、必要按量域名（Harness MCP，仅显式启用后）、控制台域名（仅开启 `consoleAuth` 后）；支持 HTTP(S) 代理并遵循 `NO_PROXY`（仅 http/https 代理，绕过回环）；媒体结果下载限 https/大小/类型；ASR URL 拒绝私网与内嵌凭据；参考图只读会话工作区并解析符号链接/junction。
- **本地产物**：默认仅写会话工作区（`qwen-images/`、`qwen-videos/`、`qwen-audio/`、清单、待办账本）与 `$DSH_HOME/qwen-token-plan-allin/`（账本/目录缓存/凭据状态等）；清单默认记录提示词/文本，共享工作区或提交仓库前请清理或设 `recordPrompts: false`；不保存实时语音音频与会话转写到磁盘（除宿主暂存的最近输出）。
- **合规**：所有媒体/语音/决策调用只由用户交互或当前会话回合触发；不提供定时任务、后台轮询、批量脚本或对外 API 服务；不做自动付费能力探测；不把 Credits Key 用于 Harness MCP，也不把按量 Key 用于模型路由。控制台额度查询为非公开接口、需主动开启，失败自动降级。
- **数据使用**：输入内容、生成的提示词、参考素材、音频会发送至千问/阿里云相应 API 进行处理，请遵守其服务条款与数据政策；本插件不额外上传数据到其他服务（除用户自行配置的代理与自定义 MCP）。

## 十三、限制与未验证清单（诚实版）

**已实测（2026-12-29，详见 LIVE-PROBE-RESULTS.md）**：`/models`、Responses/Chat 流式对话、外部 function tool 调用与结果回传、服务端内置 `web_search`、决策模型、原生 TTS/ASR、图像生成、HappyHorse 480P 3s 视频（提交→续查→下载→清单）、媒体清单、Harness 7 个 MCP `tools/list` 与 TTS/图像 MCP 真实调用、隔离 profile 真实 Key 状态与目录刷新。

**未验证 / 未跑通**：

1. 控制台真实额度查询：已分别用 OAuth 与系统级只读 AK/SK 实测成功（套餐 Credits 与 7 项权益为 gateway 真实值）；仍未在控制台逐笔核对 Harness 权益扣减行，且 OAuth 会话跨天续期未验证。
2. Harness 权益 MCP 的**权益额度扣减**（实际余额）未在控制台核对；但 DSH 运行时挂载已验收（Pro：7/7 connected/mounted），服务与工具调用已实测；Harness MCP 返回为 JSON 字符串（含预签名 URL）。媒体自动路由（图像/TTS/ASR 权益 MCP 优先）已接线并通过离线单测/集成测试，真实账号下经统一工具走 MCP 并核对控制台权益扣减待实机确认。
3. 实时语音真实会话：依赖与音频设备自检已通过，但尚未进行实际麦克风/扬声器会话。
4. 真实 DSH 会话中的插件激活、面板/徽标真实浏览器渲染与 `/qwen-*` 命令展示（历史 live 记录只覆盖隔离 profile 的 API 与页面引用；自动化测试为 DOM-free 近似）；仍属未由自动化覆盖的验收项。
5. 模型参数细节：`prompt_cache_key`、思考档位逐档枚举、图片输入（视觉）端到端、Kimi/MiniMax/GLM-5.x 新模型（保守配置）、团队版模型；HappyWan 专有参数/45 秒/编辑延长、视频 1080P 等。
6. 部分新模型规格为推断值（`_estimated`）；`/models` 中的 25 个 id 含媒体模型，对话模型由过滤规则保留 16 个，媒体模型清单按配置维护。

**已知限制**：

- 仅支持本机执行主机与 DSH `0.4.x`；DSH 0.5+ 未验证。
- 团队版无 Harness 权益，且席位/成员用量/管理无公开 API，本插件不提供团队管理；团队模型按 `plan` 过滤。
- 本地账本不计算精确 Credits 余额，不替代控制台；没有控制台授权时，余额/权益可能显示“估算/未知”。
- Harness 媒体通道自动路由已接通（图像/TTS/ASR 在权益余额存在且 MCP 连通时 `auto` 优先走 MCP；其余回落 Credits）；VideoGenerate 无免费额度、默认不挂载，视频保持 Credits。
- 实时语音仅纯语音对话（无工具调用）、仅本机、依赖 Python 与音频设备；不自动安装依赖、不自动重连。
- `qwen_image_list` 仅保留一个版本作为弃用别名，之后请用 `qwen_media_list`。
- 插件不内置任何模型权重；模型与输出内容由上游服务提供，内容审核与生成质量以官方为准。

## 十四、升级、卸载与排障

- **升级**：通过 DSH 插件管理器更新本包；升级前保留 DSH 凭据库与 `$DSH_HOME/qwen-token-plan-allin/`（账本/目录缓存）；`qwen_image_list` 别名可能在下个版本移除。
- **卸载**：禁用/移除本插件不会删除 DSH 凭据库中的 `sk-sp-` / `sk-ws-` 凭据，也不会删除你的媒体产物；如需彻底清理，可手动删除 `$DSH_HOME/qwen-token-plan-allin/`（本地账本/缓存）并移除不再需要的凭据。旧插件（`dsh-qwen-token-plan-full`、`dsh-qwen-mcp`、`dsh-qwen-media`、`dsh-qwen-image-generate`）需你手动停用/卸载；本插件只诊断提示，不会自动改动它们。
- **常见问题**：
  - 模型选择器看不到本插件路由：检查 `registerProvider` 是否为 `true`、插件行是否已加载（HMR/重启）、是否与旧插件冲突；看 `/qwen-doctor`。
  - 提示 Key 前缀不符：Token Plan 需 `sk-sp-`，Harness 需 `sk-ws-`/`sk-`；不要混填。
  - 401/403：Key 失效、过期、站点不匹配或套餐无权限；到凭据页重新配置或检查套餐。
  - `429 insufficient_quota`：Credits/用量包用尽，立即停止；等待订阅月重置/购买用量包/升级套餐，不会自动转按量。
  - 手机/远程环境启动实时语音失败：实时语音仅支持运行 DSH 的本机；先 `--check` 或 `/qwen-voice status` 看 Python/依赖/音频设备；手动安装 `pip install "websockets>=15" sounddevice certifi`。
  - 模型/参数 400：确认模型不在团队版专属、素材格式/大小/时长合规、未传模型不支持的参数（如给 wan2.7-image 传 `negative_prompt`、首帧与参考图混用）。
  - 控制台额度显示“不可用/未授权”：`consoleAuth` 默认关闭；如需要真实额度可配置只读 RAM AK/SK（`ALIBABA_CLOUD_ACCESS_KEY_ID`/`ALIBABA_CLOUD_ACCESS_KEY_SECRET`）并把 `consoleAuth` 设为 `true`（OAuth 为可选路径，需要阿里云账号）；非公开接口失败会自动降级，不影响核心功能。
- **报告问题**：请附脱敏后的 `/qwen-doctor` 输出与面板导出的状态 JSON（不要附 Key、完整请求头或含隐私的提示词/产物）。

## 十五、来源、许可与附录

- 本包：MIT（[`LICENSE`](../LICENSE)）。上游复用与版权声明见 [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)：`Fushena/dsh-qwen-token-plan-full@0.7.18`（`lib/` 多数模块来源）、`znlgis/dsh-qwen-image-generate@1.8.0`（`src/` 基线）、`sh-lsy/dsh-qwen-media@1.2.2`（`skill/` 知识）；`AppsGanin/dsh-qwen-subscription` 与 `PaysNatal/dsh-qwen-mcp` 仅设计参考、未复制代码。
- 方案与调研（历史设计存档）：[`docs/PROPOSAL.md`](PROPOSAL.md)、[`docs/research/docs.md`](research/docs.md)、[`docs/research/projects.md`](research/projects.md)、[`docs/research/dsh-ext.md`](research/dsh-ext.md)。
- 实时语音细节：[`realtime/README.md`](../realtime/README.md)。
- 官方文档：
  - Token Plan 概览 / 用量与额度 / 权限与使用规范 / 常见问题：https://platform.qianwenai.com/docs/token-plan/overview 、https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota 、https://platform.qianwenai.com/docs/token-plan/token-plan-permissions-and-usage 、https://platform.qianwenai.com/docs/token-plan/token-plan-faq
  - 个人版 / Harness 权益 / 团队版：https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview 、https://platform.qianwenai.com/docs/token-plan/personal/token-plan-harness-benefits 、https://platform.qianwenai.com/docs/token-plan/team/token-plan-team-overview
  - 接入概览与最佳实践：https://platform.qianwenai.com/docs/token-plan/best-practices/integration-overview 、实时语音 https://platform.qianwenai.com/docs/token-plan/best-practices/realtime-voice 、图像/视频/语音合成/语音识别/决策模型各 `best-practices/*` 页
  - DSH 接入：https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/deepseek-harness

---

**一句话**：本插件把 Token Plan 的模型、内置工具、媒体、决策、Harness 权益与额度治理收进一个 DSH bundle；默认只花 Credits、Token Plan 权益额度用尽即停、绝不擅自进入 88 折按量。**已完成真实 Key live 探针（模型/媒体/决策/Harness MCP 通过）与控制台账单实测（OAuth + AK/SK），实时语音真机与权益扣减逐笔核对仍未验收**（见 [`docs/LIVE-PROBE-RESULTS.md`](LIVE-PROBE-RESULTS.md)），首次使用请从小额度、短任务开始，并以官方控制台账目为准。
