# Live 探针实测结果（2026-12-29）

> 后续变更（本记录之后）：插件已不再查询/展示「服务自带免费额度」（`freetier/ListBailianFreetier`、`BssOpenAPI-V3/DescribeFqInstance`），刷新不再因该层失败报错；旧的“尚未使用真实 Key 完成联调验证”提示与 `dev.liveVerified` 硬编码标记也已移除。下文涉及服务免费额度/联调提示的描述均为当时历史状态。
>
> 说明：本文是 2026-12-29 的历史实测记录；文中各处测试计数（如 7 套、11/11、78/78、85/85、399 项）是各阶段当时的快照，不代表当前仓库；当前计数与命令见 [`README.md`](../README.md)「开发」与 [`IMPLEMENTATION-STATUS.md`](IMPLEMENTATION-STATUS.md)。
> 使用用户已配置的 `QWEN_TOKEN_PLAN_CN_API_KEY`（`sk-sp-…aFqM`）与 `BAILIAN_PAYG_API_KEY`（`sk-ws-…Wa04`）；Key 值未写入仓库、日志或报告。付费调用均已获用户“继续执行”确认，按最小规格执行一次（TTS/ASR 各 2 次小请求、1 张 1024×1024 图、1 条 3 秒 480P 视频、若干对话与 1 次 Harness TTS/图像 MCP 调用）。

## 1. 实测通过

| 能力 | 实测 | 结论/证据 |
|---|---|---|
| `GET /compatible-mode/v1/models` | 200，25 个模型 id（含 `qwen4-max`、`decision-model`、`qwen-image-3.0-pro`、`wan3.0-video`、`happywan`、`qwen-audio-3.0-tts-plus`、`qwen-audio-3.0-asr-flash`、`qwen-audio-3.0-realtime-plus` 等） | 官方域名与 Key 有效；`/models` 为混合目录，插件刷新后保留 16 个对话模型 |
| 模型流式对话 — Responses | `qwen3.8-flash` 返回“你好”，`finishKind=stop`，reasoning chunks=11 | 自研 adapter 的 Responses 路径可用 |
| 模型流式对话 — Chat | `glm-5.3` 返回“你好”，`finishKind=stop` | 自研 adapter 的 Chat 路径可用 |
| 外部 function tool 调用 | 声明 `lookup_weather` → `finishKind=tool-calls`，解析出 `name=lookup_weather`、`args={"city":"上海"}` | 流式 tool-call 协议可用 |
| function tool 结果回传第二轮 | 返回“上海今天是晴天，气温 12°C。”，`finishKind=stop` | tool-result 往返可用 |
| Responses 服务端内置 `web_search` | 返回北京天气摘要并附搜索结果链接/`[内置工具：联网搜索]` 标注 | 服务端内置工具声明与结果解析可用（按 Credits 计费，具体扣费以控制台为准） |
| 决策模型 `/compatible-mode/v1/systemone` | 200；返回 `model/request_id/answers/usage/latency_ms` | 可用 |
| 原生 TTS | 200；`output.audio.url` 有值，`usage.characters` 正常；**`voice=longanlingxin` 与 `longanhuan_v3.6` 均 200**；**省略/空 voice 返回 400 `InvalidParameter: Request voice is invalid!`** | 端点可用；工具默认 voice 已改为 `longanlingxin`（实测） |
| 原生 ASR | 200；用 TTS 生成的真实语音（URL 与 base64 两种输入）均正确转写“你好，这是一段语音识别测试。”，`usage.duration=3` | 端点可用；**静音 WAV 会 400**，探针已改为 TTS→ASR 链路 |
| 图像生成（Credits） | `qwen-image-3.0-pro` 200，返回 1024×1024 图片并落盘 `qwen-images/`（约 20–23s） | 通过 `qwen_image_generate` 工具实测；渠道 `credits` |
| 视频生成（Credits） | `happyhorse-1.1-t2v` 480P/16:9/3s：提交返回 pending + `taskId`，约 50s 后用 `task_id` 续查 `succeeded`，落盘 `qwen-videos/*.mp4`（544,624 字节），`qwen_media_list` 可列出 | 通过 `qwen_video_generate` 工具实测；提交→续查→下载→清单闭环可用 |
| 媒体统一清单 | `qwen_media_list` 聚合图像/视频/音频条目；`qwen_image_list` 仅返回图像条目 | 可用 |
| Harness 7 个 MCP 服务 `tools/list` | 7/7 HTTP 200；工具名与插件 `lib/mcp-equity.js` 常量一致（EnhancedSearch: search_pro；VerticalSearch: poi_search/medical_search；WebFetch: web_fetch；CodeInterpreter: execute_code；TextGenerateImage: bailian_image_gen/edit/fusion；TextGenerateSpeech: bailian_tts；SpeechGenerateText: bailian_speech_to_text/multichannel_speech_to_text） | 服务 slug、按量 Key 与鉴权正确 |
| Harness MCP `TextGenerateSpeech` 真实调用 | 200，`isError=false`，返回 JSON 字符串含音频结果 URL（引擎标注 cosyvoice-v3-flash） | PAYG 通道可调用；权益/按量扣减以控制台为准 |
| Harness MCP `TextGenerateImage` 真实调用 | 200，`isError=false`，返回 `results: [url]`（1 张图） | PAYG 通道可调用；权益/按量扣减以控制台为准 |
| 插件在隔离 profile + 真实 Key 下启动 | `GET /status` 200；token/payg 均已识别且 masked 无泄漏；`catalogSource=live`、16 个对话模型；`realtime.supported=true`（Python 3.12.16） | 凭据解析、目录刷新、状态接口在真实 Key 下工作 |

## 2. 本轮发现并已修复/调整

- **TTS 默认必须带 voice**：实测省略 voice 返回 400。已将 `qwen_tts_synthesize` 默认 voice 改为 `longanlingxin`，更新工具描述、模型卡与 DETAIL，并更新对应离线测试（默认请求体带 `voice`）。
- **探针 ASR 不应使用静音 WAV**：已改为先用 TTS 生成语音再分别以 URL 与 base64 跑 ASR（实测通过）；`scripts/probe.mjs` 增加 `--no-image` / `--no-responses` / `--no-video` 用于省费重跑。
- **`consoleAuth` 默认关闭时的 `/login`**：此前会启动 OAuth 流程；现返回 200 + `login.error='not-available'` 并提示先在配置启用，避免用户在未启用时误触发浏览器授权。

## 3. 本轮未验证 / 已知限制

- **控制台额度查询网关与 OAuth 流程**：用户没有阿里云账号、明确不需要 OAuth，已取消授权并保持 `consoleAuth: false`；未配置 AK/SK，真实额度查询未启用、未实测；当前面板的套餐/权益数字为本地估算，真实余额请以控制台为准。
- **实时语音真实会话**：已安装 `websockets 17.4`、`sounddevice 0.5.6`，`--check` 返回 `ok:true` 且音频输入/输出设备可用；但尚未进行真实语音对话。
- **Harness 媒体自动路由**：本记录之后已接通（见 `docs/IMPLEMENTATION-STATUS.md` §1 与 `lib/harness-media.js`）；当时 `channel=auto` 仍回退 Credits，原始 Harness MCP 工具由模型直接调用。
- **插件内 MCP 运行时挂载**：已在隔离 profile（`plan=personal-pro`）验收：7 个服务全部 connected/mounted；`plan=auto` 下仍按安全策略默认关闭。
- **面板 / 徽标真实浏览器渲染**：仅做客户端离线 6 套测试与页面引用检查，未目测真实页面。
- **部分新模型参数**（qwen4-35b-a3b、团队专属 Kimi/MiniMax/GLM-5.1/5 等）仍为推断值，未逐个实测；模型清单与能力显示以实际返回为准。
- **视频**仅测 `happyhorse-1.1-t2v` 480P 3s；HappyWan 的编辑/延长与 45 秒等未实测，且当前工具参数 schema 不含专有字段。

## 4. 费用提示

- Credits 消耗包括：对话探针（qwen3.8-flash、glm-5.3、qwen4-max web_search）、decision-model、TTS ×2（首轮+复测）、ASR ×3（失败静音 1 次 + 成功 2 次）、图像 ×1（另有模型清单探针的 1 次）、视频 ×1（3 秒 480P）。具体 Credits 以控制台用量分析为准。
- Harness 侧实际调用了 1 次 TTS + 1 次图像（若为 Standard/Pro 则先扣两层免费额度；若为 Lite/Essential 或额度已耗尽则按 88 折按量计费，请核对控制台账单与 Harness 权益用量）。

## 5. 第二轮验收（同日，按用户确认）

| 项目 | 结果 |
|---|---|
| Python 依赖 | 已安装 `websockets 17.4`、`sounddevice 0.5.6`（`certifi` 原有 2026.11.20）；`python realtime/qwen_realtime_voice.py --check` 返回 `ok:true`，`audio.input=true`、`audio.output=true`、`problems=[]` |
| 个人版 Pro 配置 | 隔离 profile patch 设置 `plan: personal-pro`、`harnessPolicy: free-only`、`allowOverage: false`；`/status` 返回 `tier=个人版 Pro`、本地估算月额度 `200000` Credits（内置快照已按 2026-11-09 官方调整修正）、权益行按 Pro 档显示（均为 estimated）；无控制台授权时 `source=estimated` 符合预期 |
| Harness MCP 在 DSH 内挂载 | 修复为 `ctx.inject(['mcpManager'], …)` 后，隔离 profile 中 7 个服务全部 `connected` / `mounted=true`（`mcp.enabled=true, reason=mounted, keyPresent=true, toolLoading=on-demand`）：EnhancedSearch、VerticalSearch、WebFetch、CodeInterpreter、TextGenerateSpeech、SpeechGenerateText、TextGenerateImage |
| Harness MCP 真实调用 | 直接调用 `EnhancedSearch/search_pro` 返回 200、`isError=false`、结果含 `pages`；此前 TTS 与图像 MCP 也已实测成功 |
| 控制台额度查询 / OAuth | 依次验证：启用 `consoleAuth` 后 `/login` 启动官方阿里云 OAuth 并打开 Edge 登录页；**用户明确表示没有阿里云账号、不需要 OAuth**，遂取消登录（`loginState=cancelled`）并将配置改回 `consoleAuth: false`；`/login` 现在返回 200 + `error=not-available`。未配置 AK/SK，因此控制台真实额度查询**未启用、未实测**，面板/权益数字为本地估算，真实余额以控制台为准 |
| 桌面正式 profile 安装 | 通过插件管理器安装到 `desktop` profile：`package.json` 出现依赖 `@dsh-gis/dsh-qwen-token-plan-allin: link:<本地仓库目录>` 与 bundle 项；`cordis.patch.yml` 追加本插件覆盖行（`plan: personal-pro`、`consoleAuth: false`、`harnessPolicy: free-only`、`allowOverage: false`），原 patch 已备份为 `cordis.patch.yml.bak-qwen-allin`。安装结果为 `application: restart-required`（运行中的 desktop DSH 尚未加载新插件） |

**待用户/后续**：

- 重启桌面 DSH 后，在新会话中确认插件已激活（Plugins 页出现“千问 Token Plan 全能版”、模型选择器出现 `qwen-token-plan-allin`、面板与徽标可见）；可再在面板确认 Harness 7 个 MCP 状态为 connected。
- 实时语音：依赖与音频设备自检已通过，但真实语音对话尚未进行。
- OAuth/控制台额度：按用户要求保持关闭；如以后需要真实额度，可配置只读 RAM AK/SK 并开启 `consoleAuth`。

## 6. 后续修复：输入栏「个人版 Pro」徽标按当前模型 provider 条件显示（2026-12-29）

- 用户反馈：模型选择器左侧/输入栏的「个人版 Pro」标签一直显示，应只在选中本插件的 `qwen-token-plan-allin` 模型时显示。
- 修改 `client.js` 的 `BadgeEntry`：新增 `useSelectedProvider(ctx, props)`，优先订阅 `ctx.modelDirectories.directoryFor(sessionId).store` 的 `current.provider`，并以 `props.useProjection('modelSelection')` 作为无目录服务时的回退；仅当 provider 为 `qwen-token-plan-allin` 时渲染徽标，其他 provider 或无选中模型时返回 `null`；无法取得选择的极端情况保留旧行为。
- 新增客户端测试 `docs/client-tests/badge_provider.test.mjs`（本插件模型显示、其他模型隐藏、无选中隐藏、投影回退显示），客户端测试套件现为 7 套全部通过；核心 16/16、媒体 347/347、语法 78/78、语音 21 passed + 1 skipped。
- 桌面实际验证：当前会话使用 `DeepSeek-V4.1-Flash`（`cherryai-subscription`）时，输入栏「个人版 Pro」徽标已不再显示。选中 `qwen-token-plan-allin` 模型后应出现（由离线测试覆盖，未在用户当前会话中切换模型做目测）。

## 7. OAuth 授权实测（2026-12-29，用户已清空 AK/SK 后）

| 项目 | 结果 |
|---|---|
| 授权流程 | 插件的 `QwenConsoleAuth.start()` 启动真实阿里云 OAuth 2.0 PKCE（`signin.aliyun.com`，回环回调 127.0.0.1），用户在浏览器完成安全手机短信验证并同意授权；首次未验证时返回 `access_denied`，重新发起后成功 |
| 会话文件 | `~/.dsh/.qwen-token-plan-oauth.json` 已生成（含 `accessToken/refreshToken/accessTokenExpiresAt/sts/cliAccessToken/cliTokenFetchedAt`，0600 权限，仅 SYSTEM/Administrators/当前用户可读） |
| CLI 令牌 | 用 OAuth 会话换取 `cliAccessToken` 成功（`source=oauth`、`region=cn-beijing`） |
| 真实套餐 Credits | 成功：`specCode=pro`、月额度 200,000、`per1MonthPercentage=0.4%`（已用约 800–1000 Credits）、重置时间 2027-01-29 03:19:50（UTC+8）、剩余 365 天 |
| Harness 权益（真实余额） | 成功：搜索增强 499/500、垂类 500/500、网页解析 5000/5000、代码解释器 500/500、TTS 9995/10000 字符、ASR 18000/18000 秒、图像 49/50 张 |
| 服务自带免费额度 | `freetier/ListBailianFreetier` 返回 Bad Request，`serviceQuotas` 为空并显示“阿里云拒绝了查询请求，暂时无法获取数据”（两层抵扣的差额据此不显示，以控制台为准） |
| 桌面端状态 | `auth.mode=oauth`、`hasOAuth=true`、`hasAksk=false`、`consoleAuth=true`；`tier.source=gateway`、`error=null`；MCP 7/7 connected/mounted |

**本轮代码调整**：`consoleAuth` 新增 `preferOAuth`（开启 `consoleAuth` 时默认 true）：已授权 OAuth 会话优先于静态 AK/SK，AK/SK 仍作为回退；`authState`/`/status` 增加 `hasOAuth`、`hasAksk` 标志；OAuth CLI 令牌解析抽取为私有方法供两条路径复用；`consoleAuth=false` 时 `/login` 仍返回 `not-available`。

**已知小问题**：服务自带免费额度（第一层）接口返回 400，暂未做进一步适配；OAuth 会话有效期/refresh_token 长期续期未跨天验证。

## 8. 摘要弹层优化与真实额度被测试覆盖问题的修复（2026-12-29）

- **Harness 权益 7 项全部显示**：输入栏额度摘要弹层原来只渲染前 5 项并用 `+2` 折叠，现在改为全部列出（中英文合计 7 项：联网搜索增强、垂类搜索、网页解析、代码解释器、语音合成、语音识别、图像生成）；服务免费额度同样不再截断；弹层 `max-height` 从 380px 放宽到 `min(62vh, 540px)` 以容纳全部条目。
- **摘要内可自主刷新额度**：弹层标题右侧新增「刷新额度 / Refresh quota」按钮，调用 `POST /qwen-token-plan-allin/refresh {scope:"all"}`（经控制台 OAuth 重新拉取套餐 Credits、权益与免费额度，并刷新模型目录），成功显示“额度已刷新（时间）”，部分失败显示具体失败项与原因（如服务免费额度被阿里云拒绝），刷新中禁用按钮。点击遮罩外/Esc 仍可关闭。
- **“来源：内置兜底”根因与修复**：`test/media-integration.test.mjs` 等 5 个导入根入口的测试没有隔离 `DSH_HOME`，跑测试时把真实的 `~/.dsh/qwen-token-plan-allin/budget.json` 写成了兜底快照（`source: builtin`，且 `fallbackReason` 是 `plan=auto` 的默认文案），导致 OAuth 真实数据被覆盖显示成“内置兜底”。修复：新增 `test/_isolate.mjs`，在导入 `index.js` 前设置临时 `DSH_HOME`；5 个测试文件统一引入；`HarnessBudget.setTierFallback` 与 tier 合并逻辑增加“新鲜 gateway 快照不被兜底写覆盖”的保护。修复后跑全量测试桌面 `budget.json` 哈希不再变化。
- **免费额度错误文案**：服务自带免费额度接口返回 Bad Request 时提示改为“服务自带免费额度不可用（阿里云拒绝查询；不影响套餐 Credits 与 Harness 权益）”。
- **新增客户端测试** `docs/client-tests/badge_summary_equities.test.mjs`：断言 7 项权益全部渲染且无 `+2`、刷新按钮调用 `/refresh` 并采用新快照、失败时显示提示且不崩溃。客户端测试套件现为 8 套，全部通过；桌面端当前 `auth.mode=oauth`、`tier.source=gateway`、`error=null`、Credits 199,000/200,000（0.5% 已用）、7 项权益均为 gateway 真实值。

## 9. 系统环境变量 AK/SK 实测（2026-12-29）

- 用户在 Windows「系统（Machine）」级设置了 `ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET`（ID 24 位、Secret 30 位，未写入 `~/.dsh/.env` 或凭据库）。
- 用插件自身的 `lib/console-auth.js`（`preferOAuth:false`，从环境变量读取）+ `lib/gateway.js` 实测：`resolveCliSession` 返回 `source: aksk`（已成功换取 CLI 访问令牌），`fetchTierInfo` 拿到 `specCode: pro`、月度额度 200,000、已用约 0.6%（1,200，剩余 198,800）、重置时间 2027-01-29 03:19:50（UTC+8）、剩余 365 天；`fetchEquityInfo` 拿到 7 项真实值（联网 499/500、垂类 500/500、网页解析 5000/5000、代码解释器 500/500、TTS 9995/10000、ASR 18000/18000、图像 49/50）。
- 在隔离 `DSH_HOME` 中用完整入口 `apply()` 跑通：`auth.mode=aksk`、`hasAksk=true`、`tier.source=gateway`、`error=null`，7 项权益均来源 `gateway`。`freetier/ListBailianFreetier` 仍返回 Bad Request（与 OAuth 时相同，属服务端拒绝查询，不影响套餐 Credits 与 Harness 权益）。
- 结论：该 AK/SK 具备读取 Token Plan 额度的权限，可作为 OAuth 的等效回退。桌面运行的 DSH 进程启动早于环境变量写入，需完全退出并重启才能继承；且插件在已授权 OAuth 时默认优先 OAuth（`consoleAuth !== false` 时 `preferOAuth=true`），要让桌面端改走 AK/SK 需在面板「凭据」页退出授权（或删除 `~/.dsh/.qwen-token-plan-oauth.json`）后刷新额度。
- **重启后桌面端实测（13:26）**：用户退出 OAuth 授权并重启桌面 DSH 后，主进程已继承系统级 AK/SK；插件状态为 `auth.mode=aksk`、`hasOAuth=false`、`hasAksk=true`、`tier.source=gateway`、`error=null`，Credits 198,800/200,000（已用 0.6%）、重置时间 2027-01-29 03:19:50（UTC+8），7 项 Harness 权益全部为 `gateway` 真实值（联网 499/500、垂类 500/500、网页解析 5000/5000、代码解释器 500/500、TTS 9995/10000、ASR 18000/18000、图像 49/50）；模型目录 `catalogSource=live`（16 个模型）、MCP 7/7 mounted。`freetier` 免费额度仍被阿里云以 Bad Request 拒绝查询（与 OAuth 时一致），不影响 Credits 与 Harness 权益。

## 10. 预算 / 暂停开关补齐与测试（2026-12-29）

- **pauseHarness（暂停 Harness 权益通道）**：`apply()` 的 `mcpMode` 在 `config.pauseHarness` 为真时直接为 `off`（`mcp.reason='paused'`，`servers=[]`，不向宿主 `mcpManager` 注册任何权益服务）；同时适配器在本次请求里不再声明任何服务端内置工具（本地 function 工具保留）。取消暂停后需重载插件（面板保存会触发重载）即可恢复挂载。
- **pauseCredits（暂停 Credits 通道）**：在本地拦截且**不发任何 HTTP 请求**——适配器 `stream` 直接抛 `LlmError(…, 'PROVIDER_ERROR')`；`qwen_decide` 保留原有拦截；`qwen_image_generate`/`qwen_video_generate`/`qwen_tts_synthesize`/`qwen_asr_transcribe` 经 `deps.pauseCredits` 在解析 Key 前抛 `QWEN_CREDITS_PAUSED`；实时语音 `POST /voice/start` 与 `/qwen-voice` 返回错误提示。状态页 `policy.pauseCredits=true` 且诊断 checks/warnings 明确提示。
- **budgets（各权益月度预算）落地**：`HarnessBudget` 构造时接收 `budgets` 与 `overage`；新增 `byBudget` 台账（本周期两层免费额度 + 超额按量合计，跨实例合并、随订阅周期清零；旧 `budget.json` 无 `snapshotId` 时自动迁移并持久化新代次）；新增 `budgetState()`/`budgetsState()`/`gate(key, units)` 统一判定：`used + units > limit` → 拦截（原因 `budget`，对 `allow-overage` 同样生效）；`free-only` 下两层免费额度合计不足 `units` → 拦截（原因 `equity`），`allow-overage` 下免费额度耗尽不拦；`harnessBudget:false`/`disabled` 关闭全部拦截。`filterTools`、MCP `shouldMountService`/`refresh`/`tools.guard`/`usesEquity`、及状态 `chargeSources` 全部改用同一 `gate`；`allow-overage` 不再等于关闭预算（免费额度耗尽放行按量，但月度预算仍生效）。
- **默认预算按套餐**：`resolveConfig` 新增 `defaultEntitlementBudgets(plan)`：Pro 默认 500/500/5000/500/10000/18000/50（搜索/垂类/网页解析/代码解释器/TTS/ASR/图像），其余（Standard 等）维持 100/100/1000/100/10000/18000/20；用户显式配置的项覆盖默认值。
- **面板/状态**：`GET /status` 的 `usage` 新增 `budgets[]`（limit/used/remaining/exceeded/enforced）与 `chargeSources` 新值 `budget`/`paused`；`policy.pauseHarness` 时 `mcp.reason=paused`；诊断 warnings 提示暂停通道与预算已用尽；客户端概览计费来源新增「月度预算已用尽」「通道已暂停」标签，「预算与策略」每项显示「本周期已用 x / limit 单位」或「已用尽…已停止该通道」，Harness 页 reason 显示「已暂停（pauseHarness）」，中英文 `client.js` 与 `locale/*.json` 同步。
- **测试**：新增 `test/core-budget-policy.test.mjs`（12 项：默认预算、手数/单位拦截、两层计入预算、free-only vs overage、harnessBudget:false、周期重置、服务层、shouldMountService、持久化合并、旧账本迁移）、`test/core-pause-channels.test.mjs`（8 项：适配器 pauseCredits 不发请求/pauseHarness 不声明内置工具、预算耗尽只移除对应内置工具、app 级 pauseHarness 不注册 MCP 且 reason=paused、pauseCredits 拦截 decide/媒体/语音且 0 次网络、status budgets/chargeSources/诊断、默认预算随套餐）、`test/core-mcp-gate.test.mjs`（5 项：预算触顶摘除 MCP、guard 预算拦截、overage 放行到预算上限、free-only 免费余额 0 拦截、单权益预算隔离）；新增客户端套件 `docs/client-tests/budget_pause_status.test.mjs`（预算用量/已用尽显示、概览 budget/paused 标签、Harness paused 原因与英文文案）。回归：语法 82/82、核心 41/41（6 文件）+ 媒体 347/347（23 文件）、客户端 9/9 套件全过；测试期间真实桌面 `budget.json` 哈希不变。

## 11. Credits 精度与刷新问题（2026-12-29）

### 现象与根因

用户反馈：点击「刷新额度」后额度未变，且与千问平台后台不一致，后台 Credits 有两位小数而插件只显示整数。

用真实 AK/SK 直连控制台 Gateway 核对原始响应（2026-12-29 15:00–15:20）：

```json
{
  "per1MonthPercentage": 0.01055481227,
  "promoUsedCredits": 0,
  "promoTotalCredits": 0,
  "per1MonthUsedCredits": 2110.962454,
  "per1MonthTotalCredits": 200000,
  "per1MonthResetTime": 1801192790000
}
```

（同一时段 `fetchTierInfo` 旧归一化只输出 `usage: { per1MonthPercentage: 0.0097…, per1MonthResetTime }`，丢弃了 `per1MonthUsedCredits` / `per1MonthTotalCredits` / `promoUsedCredits` / `promoTotalCredits`。）

- **原因 1（精度截断 + 反推失真）**：`HarnessBudget.setTier` 把 `per1MonthPercentage` 四舍五入到 0.1%（`Math.round(x*1000)/10`），`app.js buildStatus` 再用 `Math.round(monthlyCredits * percentage / 100)` 反推整数。Pro 20 万额度下百分比 0.1% 对应 200 Credits，但四舍五入后的 1.0% 会让 `used = round(200000 × 1.0%) = 2000`、`remaining = 198000`，与真实已用 1,940.33 不符；少量请求后（如 2110.96）仍显示 2000/198000，所以刷新后“数字没变”。
- **原因 2（刷新链路本身正常，但被原因 1 掩盖）**：隔离环境用真实网关跑 `POST /refresh`，两次刷新均重新请求 `usage` 并更新了 `budget.json` 的 `tier.fetchedAt`；桌面账本中权益 `equitiesFetchedAt` 每次刷新都会更新，但套餐 `tier.fetchedAt` 在旧代码下因显示值被取整为同一个整数而看不出变化。桌面面板/徽标走的同源 `/refresh`（带 DSH 会话鉴权；直接 HTTP 访问 401 属正常）。

### 修复

- `lib/gateway.js` `fetchTierInfo`：保留 `per1MonthUsedCredits`、`per1MonthTotalCredits`、`promoUsedCredits`、`promoTotalCredits` 原始精确值（缺字段时不伪造 0）。
- `lib/budget.js` `setTier`：写入 `totalCredits`、`usedCredits`、`promoUsedCredits`、`promoTotalCredits`（内部保留 6 位小数），`planUsagePercent` 改为由 `已用 ÷ 总额` 计算的 0–100 百分数并保留 6 位小数（如 1.055481）；`setTierFallback` 同档位保留上次精确读数，`clearRemoteSnapshots` 清除。旧账本无精确字段时仍兼容回退。
- `lib/app.js` `buildStatus`：`tier.credits.total/used/remaining` 由精确字段计算并四舍五入到两位小数（`remaining = round2(total - 已用_两位)`，保证已用+剩余=总额），`percentage` 保留 4 位小数（0–100 口径，如 1.0555）。`promoTotal/promoUsed` 仅非 0 时带出，不混入套餐总额。`/qwen-status` 文本同步改为“剩余 X / 总额（已用 Y）”两位小数格式。`qwen_plan_status` 工具共用同一 `buildStatus`。
- `client.js`：新增 `fmtCredits`（固定两位小数、千分位），用于概览「总额度/已用/剩余」、输入栏徽标「Credits 剩余 x」与摘要弹层；摘要弹层新增「已用」行。权益表格/预算/调用次数等整数计数继续用 `fmtNum` 不受影响。
- 桌面端 `qwen_plan_status`、`/qwen-status`、面板与徽标均读取同一 `tier.credits`，因此各处显示一致。

### 验证

- 隔离环境用真实 AK/SK 重跑 `POST /refresh`：`usage` 返回 `usedCredits: 2363.321302` → `GET /status` 与账本均为 `used: 2363.32 / remaining: 197636.68 / total: 200000 / percentage: 1.1817`；再次刷新 `tier.fetchedAt` 更新、`tier.changed=true`。
- 新增测试 `test/core-credits-precision.test.mjs`（7 项）：网关归一化保留精确/promo 字段、缺字段兼容、`setTier` 精确持久化与小幅变化可见、fallback 保留与 logout 清除、旧账本回退估算、真实 `apply()` + 模拟网关 `POST /refresh` 两次刷新断言 `1940.33/198059.67/0.9702` 与 `2110.96/197889.04/1.0555` 及账本 6 位小数、基准示例。
- 客户端测试：更新 `render_basic` / `actions_voice_diag_badge` / `badge_summary_equities` 为两位小数断言，新增 `docs/client-tests/credits_precision.test.mjs`（概览、徽标、弹层两位小数与英文文案），客户端套件 10/10 通过。
- 回归：`scripts/check.mjs` 83/83 文件；核心 48/48（7 文件）+ 媒体 347/347（23 文件）= 395 项；客户端 10/10 套件；测试期间真实桌面 `budget.json` 未被修改。

## 12. 模型启停开关（2026-12-29）

用户反馈：插件下的模型在 DSH 模型选择列表中显示了全部，实际只会用其中一部分，希望插件提供按模型的自定义开关，关闭的模型不再出现在选择列表。

### 机制确认（DSH 0.4.0-rc.1）

- DSH 的模型选择器与 `/model` 弹层读取 `adapter.listModels(provider)`（`@deepseek-ai/dsh-llm`：`isModelInCatalog` 基于 `listModels`）。
- 目录/显示元数据变化时，provider 发 `llm/models-updated(provider)` 事件，客户端（model-selection、settings-models）收到后重新拉取 `listModels`。本插件原有目录刷新已经用这个事件。
- 因此只需在 `adapter.listModels()` 中过滤被关闭的模型，并在切换时 `ctx.emit('llm/models-updated', providerId)` 即可即时更新选择列表。

### 实现

- **持久化** `lib/model-visibility.js`：`ModelVisibilityStore` 读写插件数据目录 `models.json`（`{ version: 1, disabled: [ids] }`，原子写、0600、去重/长度校验、损坏文件按全部启用来处理并告警）。放在数据目录而非插件配置中：切换即时生效、不触发插件整行重载，也不会打断对话。
- **适配器** `lib/adapter.js`：`listModels()` 过滤 `!modelVisibility.isEnabled(id)`；新增 `listAllModels()`（不受开关影响）供面板与命令使用；`resolveModel()` 仍保留被关闭模型的元数据，不破坏既有会话。
- **路由** `lib/app.js`：`POST /models` 支持 `{ id, enabled }`、`{ disabled: [...] }`（全部关闭）、`{ action: "reset" }`（全部启用）；只接受当前套餐目录里存在的 id（未知 → 404 `MODEL_NOT_FOUND`，缺 id → 400 `MODEL_ID_REQUIRED`，写盘失败 → 500 `MODEL_VISIBILITY_SAVE_FAILED`）；成功后 `emit llm/models-updated` 并返回最新 status。`GET /status` 新增 `models[]`（id/name/description/enabled）、`provider.modelsAvailable`、`provider.modelsHidden`，`provider.models` 改为“当前选择列表可见数量”。`/qwen-models` 标注每个模型是否关闭、诊断 warnings 在有隐藏模型时给出提示；诊断/`qwen-status` 显示可见/总数。
- **面板** `client.js`：模型目录页新增「模型选择列表」区块，逐模型开关（显示/已关闭 Chip + 开关），带「全部启用」「全部关闭」（全部关闭排除 `auto`）、可见/隐藏计数、全部关闭时警告、成功/失败 Notice；概览「对话模型数」在有关闭项时显示 `可见 / 总数 · 已关闭 n 个`；中英文文案与 `locale/*.json` 同步（当时记录；当前格式见 2026-12-29 客户端加固）。
- **测试**：`test/core-model-visibility.test.mjs`（4 项：store 持久化/容错、`listModels` 隐藏与 `listAllModels`/`resolveModel` 保留、`POST /models` 即时生效/持久化/`llm/models-updated` 事件/重置/批量/错误、重启保持与诊断警告）；`docs/client-tests/models_visibility.test.mjs`（开关、全部启用/全部关闭、失败提示、刷新目录后保持隐藏、概览计数、英文文案）；全套客户端 11/11。

### 验证

- 全量回归：`scripts/check.mjs` 85/85 文件；核心 52/52（8 文件）+ 媒体 347/347（23 文件）= 399 项；客户端 11/11 套件；测试不改动真实桌面 `budget.json`。
- 桌面端重载后 `qwen_plan_status` 返回 `provider: { models: 16, modelsAvailable: 16, modelsHidden: 0 }` 与 16 个 `models[]` 条目（`enabled: true`）。桌面面板路由有 DSH 会话鉴权（直接 HTTP 为 401），因此真实桌面上的开关点击未通过外部 HTTP 脚本执行；开关→`listModels`→事件→状态→持久化的完整链路由 4 项核心测试（真实 `apply()` + 路由）与客户端交互测试覆盖。
