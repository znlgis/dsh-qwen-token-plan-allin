# 实施与验收状态（v0.3.3）

> 记录时间：2026-12-29（离线验证数字为收尾时实测；CI 以 `.github/workflows/ci.yml` 为准）。范围：按已确认方案实施 `@dsh-gis/dsh-qwen-token-plan-allin`（`qwen-token-plan-allin`），兼容 DSH `>=0.4.0-rc.1 <0.5.0-0`、Node `>=20.10`。仓库：<https://github.com/znlgis/dsh-qwen-token-plan-allin>。未发布 npm；本次收尾验证未重新发送真实 Token Plan / Harness API 请求，第 3、4 节为作者本机 2026-12-29 的历史 live 记录（同日后续 OAuth/AK/SK 真实额度实测见 LIVE-PROBE-RESULTS §7–§9）。

## 1. 已完成

| 模块 | 交付 | 位置 |
|---|---|---|
| 包骨架 / bundle | `@dsh-gis/dsh-qwen-token-plan-allin@0.3.3`，`engines.dsh >=0.4.0-rc.1 <0.5.0-0`，bundle patch、client 声明、locale、icon、files 白名单 | `package.json`、`cordis.patch.yml`、`index.js` |
| 零依赖 DSH 0.4 兼容层 | LlmAdapter 形状、带 `failure`/`code` 自有属性的 LlmError、retry policy、归属头、错误分类 | `lib/dsh-compat.js` |
| 模型 provider | `qwen-token-plan-allin`；Responses + Chat 双协议、流式解析、思考档位、图片输入、prompt_cache_key、重试策略、动态目录（无自动付费探测）、套餐可见性 | `lib/app.js`、`lib/adapter.js`、`lib/catalog.js`、`lib/model-plans.js`、`lib/builtin-catalog.json` |
| 媒体工具 | `qwen_image_generate`、`qwen_video_generate`、`qwen_tts_synthesize`、`qwen_asr_transcribe`、`qwen_media_list`、`qwen_image_list`（弃用别名）；工作区/大小/下载/续查/manifest/安全校验；`channel=auto|credits|harness`（`auto`：图像/TTS/ASR 在权益 MCP 连通且余额足够时优先 Harness，否则回落 Credits；视频始终 Credits） | `src/`、`src/register.js`、`lib/harness-media.js` |
| 决策模型 | `qwen_decide` → `/compatible-mode/v1/systemone`，`decision-model`，choice/score/noul 与图片 | `lib/app.js` |
| Harness 权益 MCP | 7 个已知服务经 `ctx.mcpManager.register` 动态挂载、`on-demand`、额度守卫与自动挂摘；仅显式 Standard/Pro 或 `allow-overage` 时启用，默认关闭 | `lib/mcp-equity.js`、`lib/budget.js`、`lib/app.js` |
| 额度 / 预算 | 本地账本（按周期、按能力单位）、Token Plan 权益额度（不查询服务自带免费额度）、可选控制台只读查询（`consoleAuth` 默认关闭）、`free-only` 默认拦截、超额显式开启 | `lib/budget.js`、`lib/gateway.js`、`lib/console-auth.js`、`lib/app.js` |
| 面板 API / Web Client | `GET /qwen-token-plan-allin/status`、`POST /refresh|/credentials|/config|/login|/login/cancel|/logout|/voice/start|/voice/stop|/voice/status`；`plugins.bundle.config` 八页签面板 + 输入栏徽标 | `lib/app.js`、`client.js`、`locale/*.json`、`icon.svg` |
| 实时语音 | 本机 Python 助手（官方 WebSocket 协议、16k/24k PCM、VAD、转写、错误脱敏、不自动重连）；缺依赖只提示不安装 | `realtime/qwen_realtime_voice.py`、`realtime/README.md` |
| Skill / 命令 | 内置 Skill `qwen-token-plan-media`；10 个 `/qwen-*` 命令 | `skill/`、`lib/app.js` |
| 文档 / 探针 | README、DETAIL、THIRD_PARTY_NOTICES、Host API 契约、Phase 0 探针（默认零成本，付费需 `--paid --yes`） | `README.md`、`docs/`、`scripts/probe.mjs` |

## 2. 验证结果（全部离线）

| 检查 | 结果 |
|---|---|
| `node scripts/check.mjs` | 119/119 文件语法通过 |
| `node scripts/test.mjs` | 核心 164/164 + 媒体 352/352 = 516 项全部通过；不触网、不需 Key |
| `node docs/client-tests/run.mjs` | 15/15 套件通过（原有 11 套 + `i18n_parity`、`a11y_redaction`、`robustness_state`、`quota_percentage`：COPY↔locale 一致性、脱敏/无障碍、状态竞态与重复点击回归、官网同款剩余百分比与进度条） |
| `node scripts/voice-test.mjs` | 21 passed / 0 failed / 1 skipped（依赖已齐全时跳过缺依赖用例；静态、`py_compile`、参数/环境行为；不联网、不打开音频设备） |
| `node scripts/verify-pack.mjs` | `pack: 144 files ok`（`npm pack --dry-run` 校验；含 `client.js`、`realtime/`、`skill/`、`docs/`、`locale`、`icon.svg`、许可与声明，且无本地/密钥文件） |
| GitHub Actions CI | `.github/workflows/ci.yml`：ubuntu（Node 20.10.0 下限 + 20/22/24）、windows-latest / macos-15-intel（Node 22；macOS 固定 Intel 镜像以规避 arm64 托管 runner 容量不足导致的排队取消）；步骤为 `npm run check` → `npm test` → `npm run test:client` → `node scripts/voice-test.mjs --require-python` → `npm run pack:verify`。本地可用 `npm run ci` 一次跑完离线门禁 |
| 隔离 profile 装载 | 临时 `DSH_HOME` 下 `qwen-allin-test` profile（`dsh plugin add link:...`，起 web `127.0.0.1`）：日志无插件激活错误；带启动 token 的会话 `GET /qwen-token-plan-allin/status` → 200，`provider.registered=true`、`models=25`、`mcp.enabled=false`、`policy=free-only`、`media.enabled=true`、`realtime.supported=true`（Python 3.12.16）；无密钥泄露 |
| 隔离 profile API 行为 | `POST /credentials` 非法前缀（`sk-ws-` 填入 Token Plan 槽位）→ 400 `WRONG_KEY_TYPE` 且不写入；无 Key 时 `POST /refresh {scope:"models"}` → 200 并报告 `models` 失败、`missing-credential`；页面已引用 `@dsh-gis/dsh-qwen-token-plan-allin/client.js` |

## 3. Live 探针实测（2026-12-29，使用用户已配置的两个 Key）

完整记录见 [LIVE-PROBE-RESULTS.md](LIVE-PROBE-RESULTS.md)。要点：

| 能力 | 结果 |
|---|---|
| `/models` | 200，25 个 id（Key 前缀正确；官方域名 `token-plan.maas.qianwenaiapi.com`） |
| 模型流式对话 | `qwen3.8-flash`（Responses）与 `glm-5.3`（Chat）均返回“你好”，`finishKind=stop` |
| function tool | 调用 `lookup_weather` → `finishKind=tool-calls`，解析出 name/args；回传结果后第二轮返回“上海今天是晴天，气温 12°C。” |
| 服务端内置工具 | Responses 声明 `web_search`：返回北京天气摘要与搜索链接标注 |
| 决策模型 | `/systemone` 200，返回 `answers/usage/latency_ms` |
| TTS | 200；`longanlingxin` 与 `longanhuan_v3.6` 均可；**省略 voice 返回 400** → 工具默认 voice 已改为 `longanlingxin` |
| ASR | 200；真实语音 URL 与 base64 均正确转写；静音 WAV 400 → 探针改为 TTS→ASR |
| 图像生成 | `qwen_image_generate`（`qwen-image-3.0-pro`）200，1024×1024 落盘 |
| 视频生成 | `qwen_video_generate`（`happyhorse-1.1-t2v` 480P/3s）：提交 pending → 续查 `succeeded` → 下载 544,624 字节 mp4 → `qwen_media_list` 收录 |
| Harness MCP | 7 个服务 `tools/list` 全 200，工具名与常量一致；`TextGenerateSpeech` 与 `TextGenerateImage` 真实调用 200（返回 JSON 文本结果） |
| 隔离 profile + 真实 Key | `/status` 200；两 Key 识别且脱敏、无泄漏；`catalogSource=live`、16 个对话模型；`plan=auto` → MCP 关闭（`plan-ineligible`） |

## 4. 第二轮验收（2026-12-29，按用户确认）

| 项目 | 结果 |
|---|---|
| Python 依赖 | 已安装 `websockets 17.4`、`sounddevice 0.5.6`（`certifi` 已有 2026.11.20）；`realtime/qwen_realtime_voice.py --check` 返回 `ok:true`，`audio.input=true`、`audio.output=true`、`problems=[]`；真实语音对话尚未进行 |
| 套餐配置 | 隔离 profile 与 desktop profile 均写入 `plan: personal-pro`、`harnessPolicy: free-only`、`allowOverage: false`、`consoleAuth: false`；`/status` 返回 `tier=个人版 Pro`、本地估算月额度 `200000` Credits（`lib/gateway.js` 内置快照已按官方 2026-11-09 调整更新） |
| Harness MCP DSH 挂载 | 修复为 `ctx.inject(['mcpManager'], …)` 后，隔离 profile（Pro）7 个服务全部 `connected`/`mounted=true`：EnhancedSearch、VerticalSearch、WebFetch、CodeInterpreter、TextGenerateSpeech、SpeechGenerateText、TextGenerateImage；`EnhancedSearch/search_pro` 实调 200 成功 |
| OAuth / 控制台额度 | 当天后续已分别用 OAuth 2.0 PKCE 与系统级只读 AK/SK 实测成功：真实套餐 Credits（Pro 200,000）与 7 项权益余额均来自网关（`tier.source=gateway`）；用户随后退出 OAuth 授权，桌面端改走 AK/SK。详见 LIVE-PROBE-RESULTS §7–§9；跨天续期与逐笔扣减核对未验 |
| desktop profile 安装（历史记录） | 当时通过插件管理器安装到作者本机 desktop profile：`~/.dsh/profiles/desktop/package.json` 含指向本地仓库目录的 `link:` 依赖（仓库目录后更名为 `dsh-qwen-token-plan-allin`）与 bundle 项；`cordis.patch.yml` 追加本插件行（Pro/free-only/consoleAuth=false），原文件备份为 `cordis.patch.yml.bak-qwen-allin`。安装结果 `application: restart-required`（当时运行中的 desktop 进程尚未加载新插件） |

## 5. 未验证 / 限制（必须知悉）

- **桌面 DSH 激活待重启**：安装已落盘，但当前运行的 desktop 实例未加载；重启后需在新会话确认 Plugins 页标题/图标/详情、模型选择器中的 `qwen-token-plan-allin`、面板 8 页签与输入栏徽标，以及 Harness MCP 7/7 connected（真实页面渲染与 `/qwen-*` 命令展示尚未目测）。
- **控制台真实额度**：OAuth 与系统级只读 AK/SK 均已实测拉到真实套餐 Credits 与权益余额（见 LIVE-PROBE-RESULTS §7–§9）；未做的是权益扣减逐笔核对与 OAuth 跨天续期验证。仓库默认 `consoleAuth: false`，需显式开启才查询。
- **实时语音真实对话**：依赖和音频设备自检通过，但尚未开口实测。
- **Harness 权益额度扣减与媒体自动路由**：MCP 挂载与工具调用已验，但未核对控制台权益余额扣减。插件已移除服务自带免费额度（第一层）的获取与展示，不展示该层扣减。**媒体自动路由已接通**（`lib/harness-media.js`）：`channel:auto` 在 Harness 权益 MCP 已连通、权益余额按本次请求单位数足够且参数可映射时优先经 MCP 执行（图像 `TextGenerateImage`、TTS `TextGenerateSpeech`、ASR `SpeechGenerateText`），扣权益不花 Credits；权益耗尽/未连通/不支持的参数回落 Credits 并在 `billing.reason` 说明；已进入 Harness 的失败不自动重试 Credits。离线单测（`test/harness-media-unit.test.mjs`，14 项）、经真实 `apply()` 的集成测试（`test/harness-media-integration.test.mjs`，4 项）与权益门控测试（`test/media-routing-gate.test.mjs`，3 项）覆盖；**真实账号已实机验证图像**：`qwen_image_generate({prompt})` 默认 `channel=auto` 返回 `model=mcp:bailian_image_gen`、`channel=harness`、`billing.fallback=false`，本地记 1 张权益、未耗 Credits；TTS/ASR 经统一工具走 MCP 的实机调用与控制台逐笔扣减仍待确认。
- **面板/徽标真实浏览器渲染、插件重载行为、`/qwen-*` 命令展示**：仅离线契约/客户端测试与页面引用检查。
- **部分模型参数与团队版**：`_estimated` 规格、Kimi/MiniMax/GLM-5.x、思考档位逐档、`prompt_cache_key`、视觉图片输入端到端、HappyWan 专有参数/45s/编辑延长、团队版模型等未逐一实测。
- **未发布 npm**；作者本机当时已停止隔离测试服务，临时 `DSH_HOME` 位于 `%TEMP%\dsh-qwen-allin-home`（仅用于复测，非仓库内容）。
- **费用提醒**：两轮 live 已验证的 Credits 调用 + Harness 权益/按量调用请以控制台账单与 Harness 权益用量为准（用户为 Pro，Harness 优先抵扣 Token Plan 权益额度；服务层免费额度由阿里云侧处理，本插件不查询）。

## 6. 下一步（待用户确认/操作）

1. **在已加载本插件的 DSH 会话中确认**：Plugins 页标题/图标/详情、模型选择器中的 `qwen-token-plan-allin`、面板 8 页签与输入栏徽标，以及 Harness MCP 7/7 connected（真实浏览器渲染与插槽挂载尚未由自动化覆盖）。
2. 需要真实额度时：配置只读 RAM AK/SK（`ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET`）或完成 OAuth，并将 `consoleAuth` 设为 `true`；仓库默认仍为 `false`。
3. 实时语音实测需用户使用本机麦克风/扬声器运行 `/qwen-voice`（或面板启动）。
4. 在真实账号下用 `channel=auto` 各实调一次图像/TTS/ASR（MCP 路径），并核对控制台账单的权益余额扣减；之后发布 npm。
