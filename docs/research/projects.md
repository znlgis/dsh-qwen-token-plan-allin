# 五个 Qwen / Token Plan DSH 插件只读源码审计

> 审计执行：projects-auditor（只读）。范围：`D:\self\code\qwen` 下五个仓库；工作区只新增本文件，未改源仓库、未安装依赖、未运行测试或真实 API 请求。
> 版本快照：2026-12-29（Asia/Shanghai）；本机运行 DSH `0.4.0-rc.1`（read-only 核对 `app.asar/dsh/node_modules/@deepseek-ai/*`）。
> 证据格式：未写绝对路径的 `路径:行号` 均相对各自项目根；DSH 侧证据标注 `@deepseek-ai/<包>/lib/<文件>:<行>`。测试数为静态扫描，未实跑。

## 1. 执行摘要

- **五个项目都是社区/第三方 MIT 项目，没有官方 Qwen 或 DSH 仓库**：作者分别是 Fushena（token-plan-full）、AppsGanin（subscription）、PaysNatal（mcp）、sh-lsy（media）、znlgis（image-generate）。mcp 的 README 自述 community-maintained、非官方 Qwen 项目（`README.md:31,124`）。
- **三类认证、四套资源，不可混用**：
  1. **qwen.ai 订阅 OAuth**（`dsh-qwen-subscription`）：`qwen-code-cli` 公共客户端 + RFC 8628 设备流，token 落 `~/.dsh/plugins/qwen-subscription/auth.json`，走 `openai-compatible /compatible-mode/v1`；**不是 Token Plan API Key，也不是百炼控制台额度**。
  2. **Token Plan 订阅 API Key（`sk-sp-`）**：模型调用与媒体生成均消耗套餐 Credits；`token-plan-full` 默认引用 `QWEN_TOKEN_PLAN_CN_API_KEY`，`image-generate` 默认引用 `DASHSCOPE_API_KEY`，`media` 依次尝试 `QWEN_TOKEN_PLAN_CN_API_KEY`/`QWEN_TOKEN_PLAN_API_KEY`/`TOKEN_PLAN_API_KEY`。
  3. **百炼/千问平台按量付费 Key（`sk-` / `sk-ws-`）**：用于 Harness 权益 MCP 通道；`token-plan-full` 用 `BAILIAN_PAYG_API_KEY`，`dsh-qwen-mcp` 用 `QWEN_MCP_KEY`，`qwen_decide` 决策模型反而用 `QWEN_TOKEN_PLAN_CN_API_KEY`。
  4. **阿里云控制台只读 OAuth 2.0 PKCE / AK-SK**：仅 `token-plan-full` 用于查询套餐余量与两层免费额度，存储于 `~/.dsh/.qwen-token-plan-oauth.json`（`0600`，`lib/console-auth.js:347-366,76-78`）。
- **唯一声明适配 DSH 0.4.0-rc.1 的是 `image-generate@1.8.0`**（`package.json:31`，`^0.4.0-rc.1`）；`media` 声明 `>=0.2.0` 并做过 0.4 本地模拟验证；`subscription` 声明 `>=0.2.0`；`mcp` 仅声明 node、无 `engines.dsh`，但客户端仍依赖 0.2.x 的 `dsh-client-ui-settings-plugins` 与 `settings.plugins.tab` 槽位；`token-plan-full` 声明 `>=0.2.1-rc.5 <0.4.0-0`，被 0.4 启动兼容检查直接拒绝。
- **token-plan-full 在 DSH 0.4.0-rc.1 不兼容的直接原因（已核实）**：`package.json:61` 的 `engines.dsh` 上界 `<0.4.0-0` 不满足 0.4.0-rc.1；`unmetRequirements()` 一旦读到 `engines.dsh` 就只按它判定（`@deepseek-ai/dsh-app-boot/lib/index.js` 中 `function unmetRequirements`）。同时其 `peerDependencies` 的 `@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-credentials` 也为 `<0.4.0-0`（`package.json:63-68`）。**API 形态不是主要断点**：它使用的 `RetryPolicySchema`、`resolveRetryPolicy`、`LlmAdapter`、`llm.registerConfigurableProviders`、`llm.registerAdapter`、`tools.include`、`tools.guard`、`mcpManager.register`、`webServer.register`、`credentials.describe/set/unset`、`ctx.timeout/interval` 在 0.4.0-rc.1 包中仍存在。
- **媒体生成三处重叠**：`token-plan-full`（3 个原生工具 `qwen_generate_image`/`qwen_generate_speech`/`qwen_generate_video`，`lib/media-tools.js:902,1100,1187`）、`dsh-qwen-media`（skill + CLI，`SKILL.md:1-8`）、`image-generate`（3 个原生工具 `qwen_image_generate`/`qwen_video_generate`/`qwen_image_list`，`src/tools/*.js`）。工具命名、参数与落盘目录均不同，同一会话可同时出现重复能力与不同计费口径。
- **MCP 权益通道两套重复实现**：`dsh-qwen-mcp` 通过 bundle patch 在 `dsh-mcp-manager` 上配置 7 个托管服务（`cordis.patch.yml:6-57`）；`token-plan-full` 在运行时用 `mcpManager.register()` 动态注册同一批 7 个服务（`lib/mcp-equity.js:48-56,414-419`）。服务名不同（如 `qwen-search` vs `EnhancedSearch`），但底层是同一批权益，同时启用会出现两套工具、两套计费/额度认知。
- **重复/不一致的 UI**：`subscription` 的 Settings → Qwen 设置区；`mcp` 的 Settings → Plugins → 千问 MCP tab（0.4 槽位存疑）；`token-plan-full` 输入栏两个徽标 + 弹层 + 插件页凭据配置；`media` 无面板（skill/slash）；`image-generate` 无面板（纯工具 + manifest）。
- **测试与工程质量差距大**：`image-generate` 254 个 `node:test` 用例、覆盖率门槛 90%、CI Node 20/22/24；`token-plan-full` 282 个 `test()` 调用点（23 个文件/脚本，含客户端冒烟）但依赖本机 DSH 运行时与 mock DNS；`subscription` 9 个离线套件 + 3 个 live 套件；`mcp` 与 `media` 仓库内**没有任何测试**。
- **可复用结论**：直接复用 `image-generate`（媒体工具基座）与 `subscription`（OAuth 设备流与账号池参考）；`dsh-qwen-mcp` 轻量、可移植但需针对 DSH 0.4 重写面板槽位与 `when` 条件注册；`token-plan-full` 与 `media` 建议作为能力移植来源而非直接启用或原样保留。详见 §7。

## 2. 逐项目审计

### 2.1 dsh-qwen-token-plan-full（Fushena，v0.7.18，MIT）

#### 定位与功能清单
- **定位**：面向个人版 Qwen Token Plan 的「模型 provider + 服务端内置工具 + 权益 MCP + 两层额度面板 + 图片/视频/TTS 工具 + 动态目录」全能插件；README 自述为旧 `dsh-qwen-token-plan-cn-responses` 的替代品（`README.md:14,89-98`）。代码规模约 12,326 行 JS（25 个文件，不含测试），是五者中最重的单体插件。
- **模型 provider**：`providerId=qwen-token-plan-full`（默认），`ctx.llm.registerConfigurableProviders()` + `ctx.llm.registerAdapter([providerId], adapter)`（`index.js:222-232,631-638`）；`QwenTokenPlanAdapter extends LlmAdapter`（`lib/adapter.js:73`）。双协议：千问/DeepSeek 系走 Responses API，GLM 系走 Chat Completions（`lib/adapter.js:68-72,219-254`；`README.md:17,98`）。
- **认证与凭据名**：
  - 模型与目录：`QWEN_TOKEN_PLAN_CN_API_KEY`（`default` 来自 `Config.apiKeyEnv`，`index.js:29,123`；解析先 `ctx.credentials.resolve(credentialRef(ref))` 再环境变量，`lib/apikey.js:41-72`）。
  - MCP 权益：`BAILIAN_PAYG_API_KEY`（按量付费 `sk-`/`sk-ws-`；`index.js:39-40`；`README.md:79-83,299-303`）。
  - 控制台额度：可选 `ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET`（`index.js:65-66`）或面板 OAuth 2.0 PKCE（`lib/console-auth.js:10-16`）。**不使用浏览器 Cookie，不依赖 dsh-chrome-bridge**（`lib/console-auth.js:2-16`；`README.md:493-500`）。
- **API 端点与域名**：
  - 站点自动探测：国内 `https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/responses`，国际 `https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1/responses`（`lib/site.js:24-25`；`endpoint: auto` 启动并发探测，按完成顺序取值，`README.md:190-199`）。
  - 控制台 CLI 网关：国内 `https://bailian-cs.console.aliyun.com/cli/api.json`，国际 `https://bailian-singapore-cs.alibabacloud.com/cli/api.json`（`lib/gateway.js:8-9`）。
  - OAuth：`https://signin.aliyun.com/oauth2/v1/auth` + `https://oauth.aliyun.com`；国际 `https://signin.alibabacloud.com/oauth2/v1/auth` + `https://oauth.alibabacloud.com`（`lib/console-auth.js:37-51`）。
  - MCP 默认为 `https://dashscope.aliyuncs.com`（`lib/mcp-equity.js:29-32`；`index.js:46`），可配为 `https://maas.qianwenaiapi.com`。
  - 官方文档解析来源：`help.aliyun.com/zh/model-studio/text-generation-model`、`deepseek-api`、`models`（`lib/catalog.js:18-22`）。
- **模型目录与刷新机制**：
  - 内置 14 个基座模型（`lib/builtin-catalog.json` 的 `models`：`qwen4-max`、`qwen3.8-max`、`qwen3.8-flash`、`qwen3.7-max`、`qwen3.7-plus`、`qwen3.6-flash`、`glm-5.2`、`glm-5.3`、`deepseek-v4-pro`、`deepseek-v4-pro-0813`、`deepseek-v4-flash-0731`、`deepseek-v4.1-flash`、`deepseek-v4.1-flash-1017`、`auto`）。
  - 每 `catalogRefreshMinutes` 默认 30 分钟拉取线上 `/v1/models`（`index.js:61,151-152,979`），并与内置目录合并；解析官方文档表格/卡片获取规格（`lib/catalog.js:18-22,258+`）；同系继承 + 在线能力探测（7 天 TTL，`lib/capability-probe.js:48,196,338-365`），每个新模型探测器最多 11 次串行真实生成请求、独立 180s 预算（`lib/catalog.js:805`；`index.js:242-247`）。
  - 快照原子持久化到 `~/.dsh/.qwen-token-plan-catalog-cache.json`（`0600`，`lib/catalog.js:80,109-118`）；缓存按 `modelsUrl` 匹配（`lib/catalog.js:682-700`）。
  - 目录补货 `CatalogFeed`：把新对话模型经 `ctx.configEditor.edit()` 只追加到 `llm-pi-ai` provider（默认 `qwentokenplan`）的 `models`（`README.md:151-168`；`lib/catalog-feed.js:255-264`），状态落 `~/.dsh/qwen-token-plan-full.feed.json`（`lib/catalog-feed.js:89,97-101`）。
- **内置工具**：
  - 服务端内置工具（Responses 路）：`web_search`、`code_interpreter`、`web_extractor`、`web_search_image`、`image_search`，按 `harness` 模式与模型能力取交集（`lib/harness.js:5-13`；`lib/adapter.js:221-238`；`README.md:98`）。
  - 媒体工具：`qwen_generate_image`（MCP 权益与模型 API 双通道；`lib/media-tools.js:902-1049`）、`qwen_generate_speech`（仅 MCP TTS 权益通道；`lib/media-tools.js:1100-1182`）、`qwen_generate_video`（仅模型 API，异步轮询上限 15 分钟、单次 poll 30s；`lib/media-tools.js:8-10,1187-1306`）。按 `tools.include(registry)` 路由到 `providerId` 与 `watchedProviders`（`lib/media-tools.js:1313-1348`）。
  - `harness: auto` 可按需要求内置工具；`none` 关闭；缺省在 `reasoningEffort: none` 等场景抑制（`lib/harness.js:26-47,140-155`）。
- **MCP 服务**：`EnhancedSearch`、`VerticalSearch`、`WebFetch`、`CodeInterpreter`、`TextGenerateSpeech`、`SpeechGenerateText`、`TextGenerateImage` 共 7 个（`lib/mcp-equity.js:48-56`）；`VideoGenerate` 不作为默认权益实例（`lib/mcp-equity.js:58-59,269-271`）。运行时 `mcpManager.register()` 动态挂摘，默认 `on-demand` 工具加载（`lib/mcp-equity.js:265-419`；`README.md:305-355`）。按 `tools.guard` 做按服务权益计费/额度拦截与跨 provider 隔离（`lib/mcp-equity.js:560-606`；`README.md:340-346`）。
- **额度查询与预算**：
  - 两层免费额度：① 服务自带免费额度（`freetier/ListBailianFreetier` + `BssOpenAPI-V3/DescribeFqInstance`）；② Token Plan 附赠权益（`queryTokenPlanEquityInfo`）；③ 超出后 88 折按量付费不由插件承接（`lib/gateway.js:308-425`；`README.md:362-404`）。
  - 配额表：`ENTITLEMENT_QUOTAS` 7 项，standard/pro 分别为搜索 100/500、垂类 100/500、网页 1000/5000、代码 100/500、TTS 1 万字符、ASR 5 小时、图像 20/50 张（`lib/gateway.js:26-34`）；等级 Credits 配额兜底 `lite/essential/standard/pro`（`lib/gateway.js:15-20`）。
  - 本机记账：`~/.dsh/qwen-token-plan-full.budget.json`（+`.bak`、`.lock`），`0600` 原子写、进程间锁与跨实例合并（`lib/budget.js:16,48-50,140-143,263,444-518`）；源额度优先取控制台真实余额 + 本地增量（`README.md:260-278`）。
  - 预算执行：按余额摘除耗尽权益对应 MCP 服务、不再声明对应服务端内置工具、生图按剩余张数拦截（`README.md:274-281`；`lib/mcp-equity.js:229-245,560-568`）。
- **UI 面板/tab**：
  - 输入栏右侧两个徽标「◔ 套餐剩余 n%」「⚡ 权益」，分别打开套餐面板与权益面板（`lib/client.js:70-71,1167-1185`；`README.md:283-295`）；优先挂 `conversation.input.right`，回退 `conversation.input.left` / `conversation.input.dock`（`lib/client.js:1481-1497`）。
  - 插件页配置窗口：`plugins.bundle.config` 槽位渲染 API Key 配置区（`lib/client.js:1457-1476,215-238`），白名单凭据项包括 Token Plan Key、BAILIAN Pay-as-you-go Key、AK ID/Secret。
  - 本地路由：`GET /qwen-token-plan-full/status`、`POST /refresh|/login|/login/cancel|/logout`、`GET|POST|DELETE /qwen-token-plan-full/credentials`（`index.js:20,836-960`；`README.md:295`）。
- **skill/slash/脚本**：无 SKILL.md 或 slash 命令；以插件形态提供 provider、工具、面板。测试脚本见下。
- **媒体落盘显示**：媒体工具落盘到会话工作目录（`resolveWorkDir`，`lib/media-tools.js:21-29`）；图片优先 URL 下载、也支持 inline base64 落盘（`lib/media-tools.js:674-705,884-900`）；TTS 落 wav/mp3/ogg/aac/flac（`lib/media-tools.js:44-51,1180-1182`）；视频落 mp4（`lib/media-tools.js:1301-1306`）；返回本地路径与原始签名 URL（`lib/media-tools.js:920-922,1204-1208`）。
- **代理/重试/SSRF 等**：
  - 代理：`proxy` 配置或 `HTTPS_PROXY/HTTP_PROXY/ALL_PROXY`（含 `DSH_*` 前缀），用 undici `ProxyAgent`，仅支持 http/https，自动绕过回环与 `NO_PROXY`，日志中代理 URL 脱敏（`lib/proxy.js:22-31,42-54,165-203,212-228`）。
  - 重试：默认 2 次、退避 1000-10000ms、可重试码含 `STREAM_CLOSED`，交宿主 `llm-retry` 执行（`index.js:80-85`；`lib/adapter.js:118-133`）；流空闲超时默认 120s（`index.js:75`；`lib/timeout.js`）。
  - SSRF：媒体下载仅 https、禁内嵌凭据、禁私网字面量，手动跟随最多 5 跳重定向且每跳做 DNS 私网校验；对代理 fake-IP `198.18.0.0/15` 与解析失败明确取舍为放行 + warn（`lib/media-tools.js:255-339,475-534`）。
  - 路由守卫：插件 prefix 路由绕过 DSH Host 鉴权，因此自建 `trustedRouteRequest()`：回环 remoteAddress、Host 必须回环或绑定地址、`sec-fetch-site` 仅 same-origin/none(GET/HEAD)、Origin 必须同源且非 `null`；无 Origin 的本机进程请求放行（`lib/route-guard.js:1-23,141-196`；`index.js:836-856`）。
  - 凭据路由护栏：白名单 ref、仅 `describe()` 不回传明文、固定 12 点掩码、8 KiB 上限、JSON content-type、拒绝引号/Bearer/ENV=VAL、错误不记输入（`lib/credential-route.js:1-17,29-58,97-140,181-267`）。
- **依赖的 DSH 扩展点与版本范围**：`engines.dsh >=0.2.1-rc.5 <0.4.0-0`；peer `@deepseek-ai/cordis >=4.0.1 <5.0.0`（optional）、`@deepseek-ai/dsh-llm` 与 `@deepseek-ai/dsh-credentials` 同 `<0.4.0-0`、`@deepseek-ai/schemastery >=3.18.5 <4.0.0`（`package.json:60-73`）。运行时导入 `@deepseek-ai/schemastery`、`@deepseek-ai/dsh-llm`（`index.js:1-2`；`lib/adapter.js:1`；`lib/apikey.js:1-2`；`lib/credential-route.js:11`）。
- **测试与可维护性**：`npm test` 为 `node test/run.mjs`，串行跑 23 个文件/脚本（含 `client-smoke.mjs`）（`package.json:74-76`；`test/run.mjs:7`）；静态计 282 个 `test(` 调用点（不含 `client-smoke.mjs` 与独立 live 脚本 `test/entitlement-live.mjs`、`test/equity-pipeline.mjs`、`test/home.mjs`）。测试通过 `test/runtime.mjs` 从本机 DSH 安装解析 `@deepseek-ai/*`，默认路径写死 macOS（`test/runtime.mjs:4`），Windows/Linux 需 `DSH_TEST_RUNTIME`；CI 在 Node 24 + 隔离的 `.github/ci`、`HOME=$RUNNER_TEMP` 跑离线套件（`.github/workflows/regression.yml`）。**线上依赖**：目录探测/能力探测会打真实模型 API（11 次/新模型，7 天缓存），live 脚本需真实 key。维护性：模块划分较清晰（catalog/budget/gateway/media/mcp-equity/adapter 分离、注释详尽），但 `index.js` ~1,020 行、`client.js` ~1,510 行、`lib/media-tools.js` ~1,350+ 行、`lib/adapter.js` 360 行，且深度绑定 DSH 0.2/0.3 的 host 契约与 DOM/槽位探测，升级成本高。
- **安全与合规风险**：
  - OAuth token 落盘 `~/.dsh/.qwen-token-plan-oauth.json`（原子写、`0600`、含 `refresh_token`/`cliAccessToken`/STS 临时 AK 等，需按账号级敏感文件保护；`lib/console-auth.js:347-366`）。
  - 回调服务只监听 `127.0.0.1`、仅 GET `/oauth/callback`、校验 32 字节随机 `state`（`lib/console-auth.js:995-1099`）；回调页会回显 `error_description`（`lib/console-auth.js:1040-1044,1085`），可能含上游文本，属小面。
  - 同 uid 进程可直读凭据文件，路由守卫对无 Origin 本机请求放行是显式取舍（`lib/route-guard.js:19-22`），非防护缺口但需知道；同机其它端口页面被 Origin 精确匹配拦截。
  - 日志脱敏：代理 URL 脱敏（`lib/proxy.js:212-228`）；错误只返回固定中文原因不拼接原始网关报文（`index.js:234-241`）；MCP/凭据不落日志。
  - SSRF 残留风险已在源码自述：走代理时本地 DNS 校验仅 best-effort；DNS rebinding 时间窗存在；`198.18.0.0/15` 与解析失败按代理场景放行（`lib/media-tools.js:265-287`）。
  - 计费逻辑复杂：两层额度、MCP 乐观记账 + 官网回源、本地缓存/多实例合并；README 自述预算合并为 read-merge-write，无文件锁，两个进程同一毫秒级窗口可能丢一次增量（`README.md:966-969`）。误配置 `BAILIAN_PAYG_API_KEY` 与 `sk-sp-` 混淆会导致 Credits 被消耗或 401（`README.md:79-83,299-303,362-404`）。
  - 第三方与许可：MIT（`LICENSE:1-3`），作者 Fushena，非官方（README 未声明官方关系；仓库 `github.com/Fushena/dsh-qwen-token-plan-full`）。

#### 不兼容 DSH 0.4.0-rc.1 的具体分析
1. **硬门禁**：`engines.dsh = ">=0.2.1-rc.5 <0.4.0-0"`（`package.json:61`）不满足 `0.4.0-rc.1`；DSH 0.4 的 `evaluatePluginCompatibility()` / `unmetRequirements()` 先判 `engines.dsh`，不满足即返回 `incompatible-version` 并且**忽略 peerDependencies 的二次判定**（`@deepseek-ai/dsh-app-boot/lib/index.js`，`function evaluatePluginCompatibility` 与 `function unmetRequirements`）；启动时按插件清单跳过/拒绝加载（README 同款描述见 `dsh-qwen-image-generate/README.md:5-9`）。若通过 `dsh plugin allow-version` 或 plugin manager 做精确版本豁免，还需面对第 2 条。
2. **peerDependencies 同样越界**：`@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-credentials` 声明 `>=0.2.1-rc.5 <0.4.0-0`（`package.json:65-66`），实际 0.4.0-rc.1 为精确 `0.4.0-rc.1`。`@deepseek-ai/cordis`（`~4.3.0`）与 `@deepseek-ai/schemastery`（`~3.21.0`）在 0.4.0-rc.1 满足其 `>=4.0.1 <5`/`>=3.18.5 <4` 范围。
3. **比版本号更深的耦合点**：
   - 服务端内置工具/响应语义依赖 `dsh-llm` 的 `LlmAdapter` 形状与 `attributionHeaders()`、`resolveRetryPolicy()`、`RetryPolicySchema`；这些在 0.4.0-rc.1 仍导出，但适配器是直接继承 `LlmAdapter`（`lib/adapter.js:1,73`），若 0.4 基类默认行为变化需回归。
   - `tools.register` 的兼容分支：`lib/media-tools.js:1313-1348` 在检测到 `tools.include` 时走 0.3+ 路径，否则回退 `tools.register(tool, {when})`；0.4 的 `ctx.tools.register(tool)` 只接收 1 个参数（`@deepseek-ai/dsh-tools/lib/index.js:477`），旧 `when` 分支在 0.4 不再有效。其主路径应走 `include`，故属可修复而非必崩。
   - `client.js` 通过 DOM 查询 `ui-model-selection` 的 `data-provider-id` 等旧选择器定位输入栏徽标（`lib/client.js:872,1071-1077`）；0.4 的客户端 UI 曾重做（`dsh-qwen-image-generate/CHANGELOG.md:20-22` 提到 0.4 Web 端改用 `tool.call.toolview`），该 DOM 探测需实测，可能退化为挂不上徽标或错位。
   - 其余调用面（`mcpManager.register`、`tools.guard`、`tools.include`、`webServer.register`、`ctx.timeout/interval`、`credentials.describe/set/unset`、`sk-*`/`llm` 注入、`sessions.get`）在 0.4.0-rc.1 包中均存在；结论是**版本门禁为主、运行时 API 大多仍兼容，但客户端插槽/DOM 与旧注册回退分支是移植时必须重测的破坏点**。建议交 `dsh-arch` 用 0.4 隔离 profile 做真实挂载验证（本次只读、不安装、不运行）。

#### 可复用模块与必须重写部分
- 可复用/值得移植：`lib/route-guard.js`（可独立复用的路由守卫）、`lib/credential-route.js`（安全凭据 API 设计）、`lib/media-tools.js:137-339,475-534`（SSRF/DNS/重定向/限流下载）、`lib/gateway.js`（两层额度查询与单位归一/时区解析）、`lib/budget.js`（多实例合并与原子记账）、`lib/catalog.js` 的文档规格解析与合并逻辑、`lib/mcp-equity.js` 的按权益挂摘/guard 思路。
- 必须重写/裁剪：`index.js` 的 DSH 0.2/0.3 生命周期与 `client.js` DOM/槽位适配；`package.json` 版本范围；对于 0.4 的 `tools.register` 兼容分支；`lib/adapter.js` 的旧协议/旧选择器耦合；将媒体工具剥离为独立工具包（避免与 `image-generate` 重复）。

### 2.2 dsh-qwen-subscription（AppsGanin，包名 `dsh-llm-qwen-subscription`，v0.3.0，MIT）

#### 定位与功能清单
- **定位**：把 **qwen.ai 订阅**（Qwen Code CLI 可登录的账号）作为 DSH LLM provider，无 API Key；provider 名 `qwen`，默认展示名 `Qwen (qwen.ai subscription)`；支持多账号池、OAuth 设备流登录、用量统计、设置卡片（`README.md:9-10,14-15,37-53`；`lib/constants.js:18`；`lib/adapter.js:11`）。
- **模型 provider 与模型目录**：`ctx.llm.registerAdapter([provider], guardAdapter(adapter, ctx.logger))`（`lib/index.js:68`）；适配器为鸭子类型、不继承 `LlmAdapter`，用 Proxy 兜底未知成员，防止新版宿主调用缺失方法崩溃（`lib/index.js:24-50`；`lib/adapter.js:22-31`）。静态回退模型 3 个：`qwen4-max`、`qwen3.8-max`、`qwen3.8-flash`（`lib/constants.js:63-67`），默认 1M 上下文、32768 输出上限（`lib/constants.js:26-28`）；支持 `off/low/medium/high` 四档推理（`lib/constants.js:52-57`）。**刷新机制**：启动/缓存过期后向 `{apiBase}/models` 发现（`GET`，10s 超时、TTL 600s），静态目录兜底，401 时强制刷新 token 重试一次（`lib/catalog.js:82-161`；`lib/constants.js:36-38`）。
- **认证方式与凭据名**：qwen.ai OAuth 2.0 **Device Authorization Grant（RFC 8628）**，公共客户端 `client_id=qwen-code-cli`，scope `model:invoke profile:read`，授权页 `https://chat.qwen.ai/authorize`（`lib/constants.js:6-16,280-286`）。**不使用 API Key、不使用 `~/.dsh/.credentials.yaml`**；凭据文件 `~/.dsh/plugins/qwen-subscription/auth.json`（v2 多账号格式，`AUTH_DIR/AUTH_FILE`，`lib/constants.js:20-22`；`lib/store.js:118-134`），可用 `DSH_QWEN_AUTH_FILE` 覆盖（`lib/store.js:18-21`）。配套 CLI `dsh-qwen-login`（`package.json:13-15`；`bin/qwen-login.mjs`）。
- **API 端点与域名**：`https://auth.qwen.ai`（OAuth 设备码、token、userinfo、revoke：`/api/oauth/device/code|token|userinfo|revoke`，`lib/constants.js:6`；`lib/auth.js:36,152,264,344,363`）；推理 `https://api.qwen.ai/compatible-mode/v1/chat/completions`（`lib/constants.js:8`；`lib/adapter.js:236`）；模型列表 `{apiBase}/models`（`lib/catalog.js:144`）。支持 `config.apiBase` 覆盖（`lib/adapter.js:38`）。
- **内置工具**：不注册任何 DSH 工具，只透传 DSH 提供的函数工具（`lib/wire.js:157-186`），并处理图片输入（`lib/wire.js:50-87`）与多轮工具调用/推理/usage 流式转换（`lib/wire.js:89-154`；`lib/translate.js`）。
- **MCP 服务**：无。
- **额度查询与预算**：不是实时额度查询。本地 `UsageLedger` 按账号、按模型累计请求数/token（`lib/usage.js:21-86`，文件 `auth.json.usage.json`，`0600`）；配额仅在 provider 明确返回 quota 拒绝时记录（`exhausted/resetAt/observedAt/message`，`lib/pool.js:100-110`），由设置卡片展示「Quota exhausted until …」，每 60s 清理过期记录（`lib/index.js:86-90`；`lib/rpc.js:96-119,121-168`）。账号池 failover：按 `preferredId` 顺序尝试，遇 `QUOTA/RATE_LIMIT/AUTH/MISSING_CREDENTIAL/SERVER/TRANSPORT` 且尚未输出任何 chunk 时切换下一账号，冷却按 resetAt/Retry-After/默认表（`lib/pool.js:10-21,43-90`；`lib/adapter.js:114-169`）。
- **UI 面板/tab**：浏览器半边注册 **Settings → `Qwen` 独立设置区**（`settings.section`，id `qwen`、order 91；`lib/client.js:533-571`），不是插件页 tab。卡片支持登录（显示设备码/确认链接）、取消、按账号退出/全部退出、设为偏好、账号标签、模型 chip、本地用量（总/按模型）与配额横幅；内置英/俄/中三语（`lib/client.js:32-151,488-530`）。Headless 用 `dsh-qwen-login`（`README.md:14,37-40`；`bin/qwen-login.mjs`）。
- **skill/slash/脚本**：无 skill/slash；提供 `bin/qwen-login.mjs` CLI（`--status`/`--sign-out`/登录流程，`bin/qwen-login.mjs:1-90`）与 npm scripts `login/smoke/test/test:live/test:coverage`（`package.json:39-46`）。
- **媒体落盘显示**：无媒体生成；推理侧图片输入按长边 ≤4096px、编码前 ≤4MiB 投影（`lib/constants.js:30-34`；`lib/wire.js:13-23`），通过 `ctx.get('attachments').readImageRequest()` 读取。
- **代理/重试/SSRF 等**：无自定义代理与重试策略（`providerRetryPolicy()` 返回 `undefined` 交宿主默认；`lib/adapter.js:52-56`）；出站 `fetch` 用 `redirect: 'error'` 拒绝重定向（`lib/adapter.js:239`）；无用户可控 URL，SSRF 面极小；OAuth `OAUTH_TIMEOUT_MS=30s`（`lib/auth.js:21-22`）；流空闲超时默认 120s 并由每个 chunk 续命（`lib/constants.js:40-41`；`lib/adapter.js:174-215`）；401 自动强制刷新后重试一次（`lib/adapter.js:218-231`）。
- **依赖的 DSH 扩展点与版本范围**：`engines.dsh >=0.2.0`，`engines.node >=20`；无 peerDependencies 运行时依赖；仅 devDependencies（semantic-release、c8、react 19.3.1 等，`package.json:35-38,66-73`）。扩展点：`ctx.llm.registerAdapter`（`lib/index.js:68`）、`ctx.emit('llm/models-updated')`（`lib/index.js:78`）、`ctx.on/ctx.effect/ctx.logger/ctx.get('attachments')`（`lib/index.js:56-104`）、`ctx.inject(['connection'])` + `connection.rpc.handle('/qwen-auth')`（`lib/rpc.js:303-315`）、`connection.fetch.register('/api/qwen-auth.*')` 精确 POST 路由（`lib/rpc.js:328-386`）、客户端 `ctx.slots.inject('settings.section')`、`ctx.get('locale')`、`ctx.get('connection')`（`lib/client.js:534-571`）。
- **测试与可维护性**：`npm test` 跑 9 个离线脚本（`test/run-all.mjs:15-25`）：`smoke`、`accounts`、`rpc-transport`、`adapter-contract`、`mount`、`client-mount`、`regressions`、`credential-lock`、`usage-ledger`；另有 3 个 live 套件 `smoke.mjs --live`、`live-tools.mjs`、`live-image.mjs`（`package.json:43`）。测试为自研断言脚本（非 `node:test`），`client-mount.mjs` 含 25 个 `test()`；静态断言调用约 169 处（accounts 35、adapter-contract 24、credential-lock 7、regressions 16、rpc-transport 25、smoke 44、usage-ledger 18，client-mount 25 个用例）。代码约 2,988 行、模块边界清晰、注释完善、有 CHANGELOG/CI/语义化发布/安全策略；维护性五者中最好。**线上依赖**：live 套件需真实 qwen.ai 订阅登录与网络；离线套件无网络。
- **安全与合规风险**：
  - 凭据：`auth.json` 目录 `0700`、文件 `0600`、临时文件+rename 原子写、进程内串行 + 跨进程目录锁（35s 超时、60s 视为陈旧锁）（`lib/store.js:118-203`）；刷新 token 单飞 + 锁内重读防重复轮转（`lib/auth.js:130-179`）；独立于 Qwen CLI 凭据文件，注释说明刷新 token 会轮转，避免双写互踢（`lib/auth.js:1-8`；`lib/constants.js:21-22`）。
  - 日志：不打印 token；登录日志只记账号 label/失败 messages（`lib/rpc.js:247-253`）；`logger.debug` 只记账号 label 与 count（`lib/auth.js:176`；`lib/index.js:91-103`）。`account` 对象含邮箱/姓名等用户信息，会写入 `auth.json` 与设置页（`lib/store.js:55-65,247-260`）。
  - Cookie：完全不使用 Cookie；凭据是 OAuth bearer token。
  - **RPC 路由安全**：`/api/qwen-auth.*` 路由只校验 `content-type: application/json`、JSON envelope 与 `method` 名（`lib/rpc.js:328-363`），**没有自带 Host/Origin/sec-fetch-site 同源校验**；其安全性依赖 DSH 0.4 的共享 `/api` 通道是否已统一鉴权/同源守卫，以及 `/qwen-auth` rpc 通道的宿主鉴权。若宿主对 `/api` 放行无鉴权，任意网页可触发 `loginStart/signOut/test/prefer`（不能读取 token，但可操作账号/发起登录流程）。建议向 `dsh-arch` 确认宿主侧守卫，或在插件内加同源校验（token-plan-full 的 `lib/route-guard.js` 可直接复用）。
  - 设备流是公共客户端模式（`qwen-code-cli`），token 权限 scope 仅 `model:invoke profile:read`；存在被滥用/被平台限制为非官方客户端接入的政策合规风险（非技术漏洞）。
  - 许可：MIT（`LICENSE:1-3`），作者 AppsGanin，第三方社区项目（非 Qwen 官方）。支持多语言/多平台；发布走 npm `dsh-llm-qwen-subscription`。

### 2.3 dsh-qwen-mcp（PaysNatal，v1.2.0，MIT）

#### 定位与功能清单
- **定位**：把 Token Plan 附赠的 7 个 Harness 权益 MCP 服务 + `decision-model-preview`（`qwen_decide`）接成 DSH 原生工具，并提供平台钥匙录入卡片、逐服务开关与实时状态面板；自述社区维护、非 Qwen 官方（`README.md:3,14-31`；`docs/DETAIL.md:3`）。
- **模型 provider**：不注册 LLM provider；`qwen_decide` 是直连 Token Plan API 的工具，不是 provider（`README.md:47-51`；`index.js:5-14`）。
- **认证方式与凭据名**：
  - 7 个 MCP 服务：DSH 凭据 `QWEN_MCP_KEY`（千问 AI 平台 `sk-ws-` 按量付费 Key），在 `cordis.patch.yml` 中通过 `Authorization: 'Bearer ${credential:QWEN_MCP_KEY}'` 模板由宿主 `expandTemplates` 运行时展开（`cordis.patch.yml:13,20,27,34,41,48,55`；`README.md:61-74,90`）。
  - `qwen_decide`：Token Plan Key `QWEN_TOKEN_PLAN_CN_API_KEY`（`sk-sp-`），每次调用 `ctx.credentials.resolve()`（`index.js:12-14,30,59-63`；`README.md:51`）。
- **API 端点与域名**：
  - 7 个 MCP：`https://maas.qianwenaiapi.com/api/v1/mcps/{EnhancedSearch,WebFetch,CodeInterpreter,VerticalSearch}/mcp` 与 `https://cn-beijing.maas.qianwenaiapi.com/api/v1/mcps/{TextGenerateImage,TextGenerateSpeech,SpeechGenerateText}/mcp`，全部 `streamable-http`（`cordis.patch.yml:9-57`）。
  - `qwen_decide`：`https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/systemone`，模型 `decision-model-preview`（`index.js:28-29`）。
- **模型目录及刷新机制**：无模型目录；`decision-model-preview` 固定单模型、不刷新（`index.js:28-29`）。
- **内置工具**：`qwen_decide`（参数 `state` + `questions`，输出 JSON schema，30s 超时，`when: () => config.decisionModelEnabled.get()`；`index.js:32-96`）；另有动态 system prompt 段 `qwen-mcp-tool-routing`，当当前步骤工具集含 `mcp__qwen-*` 时提示优先使用 Qwen 工具（`index.js:98-131`）。
- **MCP 服务**：7 个，11 个原生工具：`qwen-search`（`search_pro`）、`qwen-web`（`web_fetch`）、`qwen-code`（`execute_code`）、`qwen-vsearch`（`poi_search`、`medical_search`）、`qwen-image`（`bailian_image_gen`、`bailian_image_edit`、`bailian_image_fusion`）、`qwen-tts`（`bailian_tts`）、`qwen-asr`（`bailian_speech_to_text`、`bailian_multichannel_speech_to_text`）（`README.md:33-45`；`docs/DETAIL.md:34-45`）。
- **额度查询与预算**：无实时额度、无预算拦截、无本地计数；仅文档说明每月免费 Harness 权益额度与超额 88 折（`README.md:45,96-103`；`docs/DETAIL.md:55-56`）。
- **UI 面板/tab**：**Settings → Plugins → 「千问 MCP」页签**（`lib client.js` 外壳）：顶部平台钥匙卡片（`sk-ws-` 前缀校验与 `sk-sp-` 专用报错、长度 >10、通过 credentials Remote 写入、遮罩预览、替换、两步移除）、8 行（7 服务 + 决策模型）开关、实时状态徽标（connected/connecting/reconnecting/disabled/failed/waiting-for-credentials）、单服务重启、底部诊断行（`README.md:76-85`；`client.js:71-82,138-201,338-390`；`docs/DETAIL.md:5-18`）。
- **skill/slash/脚本**：无。
- **媒体落盘显示**：无自有落盘；图片/TTS/ASR 由上游 MCP 返回（图片/音频结果格式由宿主 MCP 客户端转发，插件未处理落盘）。README 说明 ASR 需公网 HTTPS URL（`README.md:102`）。
- **代理/重试/SSRF 等**：无自定义代理/SSRF 逻辑；MCP 连接、重连、状态、重启、超时交给宿主 `dsh-mcp-manager`（`README.md:87-94`；`cordis.patch.yml:15,22,29,36,43,50,57` 的 `startupTimeoutMs: 30000`）；`qwen_decide` 仅直接 `fetch` 固定 HTTPS 端点，透传 `exec.signal`，30s 声明超时（`index.js:65-89`）。
- **依赖的 DSH 扩展点与版本范围**：package 无 `engines.dsh`（`package.json:53-55` 只有 node>=18），实际自测针对 DSH 0.2.x（`README.md:104-107`）；运行时只依赖 `@deepseek-ai/schemastery ~3.19.0`（`package.json:56-58`）。扩展点：`dsh-mcp-manager` 配置式 `servers`（`cordis.patch.yml:6-57`）、`${credential:...}` 模板、`tools.register(tool, {when})`、`systemPrompt.section()`、`tools.definitions(scope, toolSet)`、`credentials.resolve()`；客户端 `slots.inject('settings.plugins.tab')`、`remote.mcpManager.watch/restart`、`remote.settings.describe/mutate`、`remote.credentials.describe/set/unset`（`client.js:93-114,247-330,409-419`）。
- **DSH 0.4.0-rc.1 兼容性核实**：
  - `engines.dsh` 缺失，因此不会被 `evaluatePluginCompatibility` 拒绝；但 `dsh.client.inject` 声明 `@deepseek-ai/dsh-client-ui-settings-plugins`（`package.json:66-70`），**本机 0.4.0-rc.1 安装包中不存在该客户端包**（包清单只有 `dsh-client-ui-plugin-manager` 等）。
  - 0.4.0-rc.1 的客户端 bundle 中检索不到 `settings.plugins.tab` 槽位（只有 `settings.section`、`plugins.bundle.config`、`conversation.input.right` 等）；因此 `client.js:415-417` 的注册在 0.4 下大概率挂不上或失效。
  - `index.js:33-94` 以 `ctx.tools.register(tool, { when })` 注册 `qwen_decide`；0.4 的 `ctx.tools.register(tool)` 只接受一个参数（`@deepseek-ai/dsh-tools/lib/index.js:477`），第二参数 `{when}` 被忽略，`decisionModelEnabled` 开关将失效（工具仍注册）。
  - 其余 `systemPrompt.section()`、`tools.definitions()`、`credentials.resolve()`、`mcp-manager` 配置项在 0.4 仍存在。**结论**：工具可能仍可用，但面板/开关/决策工具禁用需按 0.4 契约重写。
- **测试与可维护性**：仓库**无 `test/` 目录、无 `scripts.test`**（`package.json`），仅 `scripts/README` 没有测试命令；代码量小（`index.js` 132 行、`client.js` 约 420+ 行，约 553 行 JS 总计），逻辑清晰、注释详尽；依赖单一 schemastery，无构建步骤；维护活跃度低（6 个 commit、最后更新 2026-12-08）。**线上依赖**：运行依赖真实 MCP 服务与 `sk-ws-`/`sk-sp-` Key；无离线测试。
- **安全与合规风险**：
  - Key 不落配置文件：MCP 头用 `${credential:QWEN_MCP_KEY}` 运行时模板；面板通过官方 credentials Remote 写入 `QWEN_MCP_KEY`，只显示 `masked` 预览（`cordis.patch.yml:13`；`client.js:138-157,355`）；`qwen_decide` 每次 `resolve()`（`index.js:59`）。
  - 风险：`qwen_decide` 抛错信息会截断上游响应 300 字符（`index.js:76,82,85`），可能把上游 error body 透给模型/会话记录；不含 key，但属上游文本外泄面。MCP 模板的宿主展开/脱敏由 DSH 保证（`README.md:90`）。`client.js:122` 的状态流无泄露。
  - 计费：决策模型按 Credits 计费、7 个 MCP 走免费 Harness 权益；面板只做开关，不提供预算/额度拦截，用户可能无意中在超额后继续消费（`docs/DETAIL.md:55-56`）。
  - `sk-ws-` 前缀校验在客户端完成（`client.js:170-177`），若直接改 credentials 文件可绕过，但服务端仍会 401。
  - 许可：MIT（`LICENSE:1-3`），作者 PaysNatal，社区第三方，非官方（`README.md:31,124`）。

### 2.4 dsh-qwen-media（sh-lsy，v1.2.2，MIT）

#### 定位与功能清单
- **定位**：用户级 DSH **技能**（skill）包，在任意项目会话中调用 Token Plan 图像/视频模型，消耗套餐 Credits（`README.md:3-5`；`SKILL.md:12-14`）。可作为插件安装（注册 bundled skill provider）或仅 clone 到 skills 目录；同时提供独立 CLI 脚本（`README.md:14-37`）。无模型 provider、无 DSH 原生工具、无 UI 面板。
- **模型 provider**：无。图像/视频模型不经 DSH 模型目录（`docs/DETAIL.md:61`），由技能文档引导 + 脚本直接调用。
- **认证方式与凭据名**：依次 `QWEN_TOKEN_PLAN_CN_API_KEY` → `QWEN_TOKEN_PLAN_API_KEY` → `TOKEN_PLAN_API_KEY`；解析层级镜像 `dsh-credentials-local`：`~/.dsh/.credentials.yaml` 的 `refs` → 进程环境 → 项目 `.env` → `~/.dsh/.env`（`scripts/lib.mjs:12,42-78`；`README.md:39-45`；`references/models.md:15-16`）。**强制校验 `sk-sp-` 前缀**，非订阅 Key 直接报 `WRONG_KEY_TYPE`（`scripts/lib.mjs:70-72`）；Key 不打印、不写文件、不进 argv（`scripts/lib.mjs:2,90-95`；`README.md:97-100`）。
- **API 端点与域名**：国内 `https://token-plan.cn-beijing.maas.aliyuncs.com`，国际 `https://token-plan.ap-southeast-1.maas.aliyuncs.com`（`scripts/lib.mjs:16`；`references/models.md:11-12`）。图像：`POST /api/v1/services/aigc/multimodal-generation/generation`（同步或 `X-DashScope-Async: enable`）；视频：`POST /api/v1/services/aigc/video-generation/video-synthesis` + `X-DashScope-Async: enable`；任务查询：`GET /api/v1/tasks/{task_id}`（`references/models.md:8-10`；`scripts/image.mjs:55,62,68`；`scripts/video.mjs:15`）。`--doctor` 用假 task_id 探测 `/api/v1/tasks/000...` 鉴权（零 Credits，`scripts/lib.mjs:345-363`）。
- **支持的模型目录及刷新机制**：静态目录（不刷新）：图像 `qwen-image-3.0-pro`、`wan2.7-image-pro`、`wan2.7-image`（`scripts/lib.mjs:10`）；视频 `wan3.0-video`、`happyhorse-1.1-t2v`、`happyhorse-1.1-i2v`、`happyhorse-1.1-r2v`（`scripts/lib.mjs:11`；`README.md:64-76`）。**不含** `qwen-image-2.0-pro`/`qwen-image-2.0`/`wan3.0-video-prime`（对比 image-generate 的 `src/config.js:164-179`）。模型能力/成本/限制写在 `references/model-cards.md`、`references/models.md`、`references/prompt-guide.md`（只读知识库，非机器可读 schema）。地域自动推断：显式 `--region` 优先；否则 Key 名为 `QWEN_TOKEN_PLAN_API_KEY` 时用 intl（`scripts/lib.mjs:81-88`）。
- **内置工具**：无 DSH 原生工具；通过技能让模型执行 `scripts/image.mjs` / `scripts/video.mjs` CLI。工具输出为 JSON（成功 `{ok:true,...}`、失败 `{ok:false,code,message}`；`scripts/lib.mjs:90-95`）。支持 `--dry-run` 零成本打印请求体、`--stats` 本地台账汇总、`--check`、`--doctor`、`--task <id>` 续查、`--async` 图像任务（`README.md:80-94`；`scripts/image.mjs:52-66`；`scripts/video.mjs:11-32`）。
- **MCP 服务**：无。
- **额度查询与预算**：无实时额度查询；通过 `ledger.jsonl` 记录本地估算（调用/模型/图片数/视频秒数×分辨率；`scripts/lib.mjs:326-342`），明确标注「以百炼控制台为准」。无预算拦截；429 `insufficient_quota` 停止不转按量（`SKILL.md:67`；`references/models.md:60`）。成本门槛靠 SKILL.md 提示模型在 >10s/1080P/n>1/4K 时先询问用户（`README.md:62`；`SKILL.md:35-38`），非强制代码拦截。
- **UI 面板/tab**：无；入口是技能目录中的 `dsh-qwen-media` 与 `/dsh-qwen-media` slash 触发（`README.md:60`；`docs/DETAIL.md:3,33`；`SKILL.md:3`）。
- **skill/slash/脚本**：`SKILL.md`（技能说明/选型/提示词/交付/错误路由/安全，约 72 行）；`scripts/image.mjs`（图像，~85 行）、`scripts/video.mjs`（视频，~105 行）、`scripts/lib.mjs`（共享，~394 行）；`references/` 3 份知识文档。插件入口仅注册技能：`ctx.skills.registerProvider()` 返回 `dsh-qwen-media` 候选（`index.js:30-74`），rank 600 低于用户根，本地 clone 优先（`index.js:15-16,62`；`docs/DETAIL.md:55-57`）。嵌套 slash `/dsh-qwen-media` 由技能名提供（skill 自带用户触发）。
- **媒体落盘显示**：默认输出 `<cwd>/qwen-media-output/`（可用 `--out` 覆盖为任意解析路径，`scripts/lib.mjs:17`），含 `ledger.jsonl`；图片命名 `{model}_{stamp}_{i}.png`、视频 `{model|resume}_{stamp}.mp4`（`scripts/image.mjs:74-79`；`scripts/video.mjs:18-24`）；SKILL.md 要求用 DSH `present` 交付 png/mp4 并内联展示（`SKILL.md:61-63`）。参考图可传 DSH 附件无扩展名路径（魔数嗅探，`scripts/lib.mjs:197-218`；`README.md:117`）。下载结果 URL 直接落盘，无独立大小上限/内容类型校验（`scripts/lib.mjs:189-195`）。
- **代理/重试/SSRF 等**：
  - 代理：零依赖自实现 HTTPS CONNECT 隧道与 HTTP 代理（`HTTP(S)_PROXY`/小写；`scripts/lib.mjs:98-137,159-177`），只支持 http/https 代理，代理凭据不参与认证头计算且若带账密未做 URL 编码/脱敏日志（错误消息含 `u.host`/`u.pathname`，不打印代理 URL；`scripts/lib.mjs:169`）。
  - 重试：**没有自动重试逻辑**；429/限流由 SKILL.md 指示模型人工等待 60s 重试一次（`SKILL.md:67`）；`video.mjs` 轮询每 10s、默认总等待 20 分钟（`--timeout` 分钟，`scripts/video.mjs:13,30`），`image.mjs --async` 轮询每 5s、默认 20 分钟（`scripts/image.mjs:58-62`）。
  - 超时：单次 HTTP 请求默认 120s（图像同步 300s，视频查询 60s，下载 300s；`scripts/lib.mjs:159,178`；`scripts/image.mjs:68`；`scripts/video.mjs:15`）。
  - SSRF：无 URL 校验；本地输入仅接受路径或 http(s)/data URL 并读文件；返回的下载 URL 由上游提供，未限制协议/内网/大小/重定向（`scripts/lib.mjs:189-218`）。风险低于面向任意用户 URL 的下载，但不满足 token-plan-full/image-generate 级别防护。
  - 并发/路径：`--out` 可指向任意目录（`path.resolve(args.out)`），不校验工作区；未防符号链接/junction 越界（对比 `image-generate` 的 `resolvesInside`）；命名仅秒级时间戳，连续/并发调用可能同名覆盖（无 `wx`/唯一后缀）。
- **依赖的 DSH 扩展点与版本范围**：`engines.dsh >=0.2.0`（`package.json:28-30`），node >=18（README:10）；零 npm 依赖（`README.md:12`）。扩展点仅 `ctx.skills.registerProvider()`（`index.js:33,40`）；脚本零 DSH 导入、独立读 `~/.dsh/.credentials.yaml`/`.env` 与 `DSH_HOME`（`scripts/lib.mjs:15,43-64`）。已验证宿主：`dsh 0.4.0-rc.1`（仅文档/本地模拟，`README.md:9,111`；`docs/DETAIL.md:16`）与 `dsh 0.2.2-rc.3`。
- **测试与可维护性**：仓库**无 `test/` 目录、无 `package.json` scripts**（`package.json:1-48` 无 scripts）；仓库无 `.github` 目录/CI 工作流。SKILL.md 手写质量高、领域知识（模型能力/成本/提示词/错误码）扎实，但脚本约 662 行均为手写 Node 标准库、无单测、无 schema 校验；维护活跃度中等（10 commits，最近 2026-12-28 文档更新）。**线上依赖**：真实 Token Plan 订阅 Key 与生成接口；`--doctor` 需要网络且真实计费调用不在测试范围。
- **安全与合规风险**：
  - Key 仅内存（合理），但直接读取并手写解析 `~/.dsh/.credentials.yaml` 的 `refs:`（`parseCredentialsRefs` 逐行正则，`scripts/lib.mjs:43-56`），不支持全部 YAML 语法（注释、多行、引号内特殊值等），可能与 DSH 实际解析结果不一致；若 DSH 将来更改凭据文件格式会静默 `KEY_MISSING`。
  - 前缀校验拒 `sk-` 是加分项，防止误用按量计费；`intl` Key 名唯一（`QWEN_TOKEN_PLAN_API_KEY`）但若用户把国际 Key 存在 `QWEN_TOKEN_PLAN_CN_API_KEY` 下，脚本不会自动切 intl，需 `--region intl`（`scripts/lib.mjs:84-88`）。
  - 无工作区落盘限制、无下载大小/类型上限、无重试/幂等保护；`--out` 由模型生成，提示注入可诱导写任意可写目录；`download()` 把整个响应缓冲内存（`scripts/lib.mjs:171-175,193`），大文件可能占内存。
  - 无日志脱敏框架：只对错误消息做完整 Key 字符串替换（`redact()`，`scripts/lib.mjs:90`）；若错误体部分回显截断 Key、或 Base64/URL 编码后的 Key，会漏脱敏；`README.md:99` 声明「错误信息统一脱敏」仅此一层。
  - 许可：MIT（`LICENSE:1-3`，版权 SH），作者 sh-lsy，社区第三方；非官方。

### 2.5 dsh-qwen-image-generate（znlgis / `@dsh-gis/dsh-qwen-image-generate`，v1.8.0，MIT）

#### 定位与功能清单
- **定位**：面向 DSH 0.4.0-rc.1 的原生媒体工具插件，注册 `qwen_image_generate`、`qwen_video_generate`、`qwen_image_list` 三个工具，生成图片/视频落盘到会话工作区（`README.md:1-13`；`index.js:1-49`）。无模型 provider、无 MCP、无面板、无 skill/slash。
- **模型 provider**：无。工具独立调用 Token Plan 图像/视频端点，不经过 DSH 模型目录。
- **认证方式与凭据名**：只保存凭据名 `apiKeyEnv`，默认 `DASHSCOPE_API_KEY`（`src/config.js:12`；`cordis.patch.yml:5-10`；`README.md:88-95`）；解析顺序 `ctx.get('credentials').resolve(apiKeyEnv)` → `process.env[apiKeyEnv]`（`src/http.js:46-67`）。**不做 `sk-sp-` 前缀校验**（README 引导用户填 `sk-sp-`，但代码接受任何凭据值；`README.md:90-93`；`src/http.js:50-67`）——与 media 的强前缀校验形成对比，误用按量 Key 时不会本地拦截，存在额外计费风险。
- **API 端点与域名**：
  - 图像：`https://token-plan.maas.qianwenaiapi.com/api/v1/services/aigc/multimodal-generation/generation`（`src/config.js:14`；`cordis.patch.yml:11`）。
  - 视频提交：`https://token-plan.maas.qianwenaiapi.com/api/v1/services/aigc/video-generation/video-synthesis`，任务查询 URL 由提交路径推导为 `@ /tasks/{task_id}`（`src/config.js:20,199`；`cordis.patch.yml:20-23`；`README.md:20-22`）。
- **支持的模型目录及刷新机制**：静态枚举，不刷新：图像 5 个 `qwen-image-3.0-pro`、`qwen-image-2.0-pro`、`qwen-image-2.0`、`wan2.7-image`、`wan2.7-image-pro`；视频 5 个 `wan3.0-video`、`wan3.0-video-prime`、`happyhorse-1.1-t2v/i2v/r2v`（`src/config.js:164-179`）。`defaultModel=wan2.7-image-pro`、`defaultVideoModel=wan3.0-video`；尺寸预设 11 档（`src/config.js:16-18,40,71-83`）；视频分辨率 3 档、ratio 10 档、duration -1 或 2-30、媒体类型 7 种（`src/config.js:22-30,181-196`）。不动态发现新模型。
- **内置工具**：三个 DSH 原生工具：
  - `qwen_image_generate`：单 prompt/多 prompts（1-6）、`count`、`name_prefix`、`model`、`size`、`negative_prompt`（仅 qwen-image-3.0 原样传，其余并入 prompt 并警告）、`image_urls`（1-3，URL/data URL）、`image_paths`（1-3，工作区内，240px 下限、8MiB 上限、编码后 10 万字符上限）、`edit_region`、`timeout_ms`（5s-600s）、`seed`、`watermark`、`prompt_extend`、`output_dir`（`src/tools/image.js:20-108,181-...`；`README.md:19-46`）。
  - `qwen_video_generate`：`prompt`/`model`/`resolution`/`ratio`/`duration`/`audio`/`watermark`/`seed`/`prompt_extend`/`media[]`（7 类）/`task_id`（续查）/`wait_seconds`（1-1800）/`output_dir`（`src/tools/video.js:21-119`；`README.md:48-73`）。
  - `qwen_image_list`：读输出目录 `.manifest.jsonl` 最近条目，支持 `output_dir`、`limit` 1-50（`src/tools/list.js:16-90`；`README.md:75-86`）。
- **MCP 服务**：无。
- **额度查询与预算**：无额度查询、无预算拦截、无本地用量台账；仅 `README.md:126` 提示按套餐用量计费、视频更贵；错误提示 `QWEN_IMAGE_FORBIDDEN` 会列出可用模型（`src/http.js:120-128`）。
- **UI 面板/tab**：无；通过工具结果 `output.render` 返回 `<generatedImages>` 文本 + 图片 attachment 块（仅当前模型声明支持图片输入时，`src/tools/image.js:144-173`；`src/workspace.js:115-129`），并 `presentationMeta.paths` 供 DSH 呈现。
- **skill/slash/脚本**：无 SKILL/slash；`scripts/test.mjs`、`scripts/check.mjs`、`scripts/coverage.mjs`、`_e2e.mjs` 为测试/校验脚本（`package.json:33-38`；`README.md:173-203`）。
- **媒体落盘显示**：默认落会话目录下 `qwen-images/` 与 `qwen-videos/`，可用 `output_dir` 改到会话工作区内子目录（`src/workspace.js:68-84`；`README.md:84-86`）。文件名默认 `qwen_<时间戳>_<n>.png` / `video_<时间戳>_<n>.mp4`，用 `wx` 排他创建避免覆盖（`src/workspace.js:92-103`；`README.md:84-85`）；写 `.manifest.jsonl` 记录 prompt/参数（`src/workspace.js:105-113`；`README.md:30-31`）；视频任务待办记 `.pending-tasks.json`，原子写、损坏留证（`src/ledger.js`；`README.md:70-73,142-144`）。图片通过 `attachments.saveImage` 进入对话 attachment（`src/tools/image.js` 后段；`README.md:11,149`）。
- **代理/重试/SSRF 等**：
  - 代理：无自定义代理支持，使用 Node 全局 `fetch`（不自动读系统代理/`HTTPS_PROXY`）；与 token-plan-full/media 的代理方案不同，受限网络下可能失败。
  - 重试：付费步骤 `withRetry`：图像请求/图像下载最多 3 次、429/5xx/网络错误按 Retry-After 或 800ms 指数退避，上限 30s；视频下载 3 次；视频轮询对查询失败按 5 次连续失败容忍（`src/retry.js:12-59`；`src/config.js:151-158,204-211`；`README.md:160-171`）。超时/取消不重试付费请求，避免重复扣费（`src/http.js:110-115`；`src/retry.js:37`）。
  - 超时：图像总预算默认 110s（`timeout_ms` 5s-600s），预留 15s 下载，宿主截止时间按最大值推导 690000ms（`src/config.js:85-105,225-227`；`src/tools/image.js:179,188-220`）；视频默认等待 90s、`wait_seconds` 上限 1800s，宿主截止 2170000ms（`src/config.js:28-38,229-245`；`CHANGELOG.md:19-21`）；`qwen_image_list` 30s（`src/tools/list.js:77-79`）。
  - SSRF/安全：下载响应有字节上限（图 64MiB、视频 512MiB）并流式中止（`src/http.js:149-186,189-253`；`README.md:147`）；图片/视频落盘前校验 content-type 或魔数（`src/http.js:201-224`）；参考图读取校验工作区内路径与符号链接（`src/image-args.js`；`src/workspace.js:28-62`）；`output_dir` 允许 `outputDir` 配置兜底但模型传入值必须 `resolvesInside` 会话目录（`src/workspace.js:56-84`）。**未做**结果 URL 的协议/内网地址校验（只下载上游生成的签名 URL/data URL，且 `data:` 仅检查 base64 标记，`src/http.js:189-208`），也未见 DNS rebinding 防护；无重定向限制。
- **依赖的 DSH 扩展点与版本范围**：`engines.node >=20`、`engines.dsh ^0.4.0-rc.1`（`package.json:29-32`）；**无运行时 npm 依赖**（`index.js:23-25`；`README.md:205-224` 说明刻意不 import Harness 包）。扩展点：`ctx.tools.register()`（输出 schema/render、`presentationMeta`、`isConcurrencySafe`、`timeoutMs`）、`ctx.get('workingDirectory').ensure()`、`ctx.get('credentials').resolve()`、`ctx.get('llm').resolveModelInfo()`、`ctx.get('attachments').saveImage()`、`exec.agent.session.requestHeader()`（`src/tools/image.js:20-186`；`src/workspace.js:15-26,115-129`；`src/http.js:50-67`；`CHANGELOG.md:14-18`）。未声明 `host`，非本地执行主机会话会被宿主 `HOST_UNSUPPORTED` 拒绝（`README.md:152-153`）。
- **测试与可维护性**：`npm test` 运行 `node scripts/test.mjs` 逐个调用 16 个 `test/*.test.mjs`，共 **254** 个 `node:test` 用例（静态计数：config 7、deadline 7、errors 5、http 30、image-tool 18、ledger 13、list 8、manifest 3、media 22、offline 54、properties 19、retry 14、util 15、video-args 12、video-tool 10、workspace 17）；离线桩掉 fetch/ctx，不联网不扣费（`README.md:175-201`）。`npm run check` 逐文件 `node --check`；`npm run coverage` 行/分支/函数及每文件分支均 ≥90% 才过（README 称实测行 99.6%、分支 96.0%、函数 98.0%；`README.md:177-201`）；CI Node 20/22/24 跑 test/check/pack，Node 24 跑覆盖率；`_e2e.mjs` 仅 `workflow_dispatch` 且需 `DASHSCOPE_API_KEY`（`.github/workflows/ci.yml`；`README.md:202-203`）。代码约 3,513 行、18 个源文件，模块化最好（错误类、args/媒体/工作区/账本/重试/HTTP/tools 分离），`README.md:205-224` 有代码结构；注释详尽，错误码稳定（`README.md:156-171`）。**线上依赖**：`_e2e.mjs` 需真实 Key 与额度；离线测试不联网。
- **安全与合规风险**：
  - 凭据只存引用名，经 DSH credentials 解析；不落盘、不写日志（错误信息仅上游响应截断 400 字符与 request_id，`src/http.js:14-28`）；未强制 `sk-sp-` 前缀（见上，属误配计费风险）。
  - 输出目录越界防护解析已有符号链接/junction（`src/workspace.js:51-62,72-79`），但 `outputDir` 配置兜底路径不受限（`src/workspace.js:82-83`；README 声明为运维配置，`README.md:127`）。
  - 账本/manifest 明文记录 prompt、模型、参数、文件路径（`src/tools/image.js`；`README.md:30-31`），可能含用户敏感提示词，随工作区共享/提交时有泄露面。
  - 单进程并发保护：`.manifest.jsonl` 按批 append、`.pending-tasks.json` 用进程内串行 + 原子 rename（`README.md:142-151`），多进程同目录提交视频可能互相覆盖。
  - 无自定义代理、无结果 URL 的 SSRF 防护；依赖上游响应可信。`downloadImage` 对 `data:` URL 不校验声明的 MIME、只校验魔数（`src/http.js:190-206`），可接受。
  - 许可：MIT（`LICENSE:1-3`，版权 znlgis），作者 znlgis（git author 亦见 `tj`），社区第三方，非官方；发布包 `@dsh-gis/dsh-qwen-image-generate`，仓库 `github.com/znlgis/dsh-qwen-image-generate`。

## 3. 逐项能力对比矩阵

符号：✅ 具备/直接支持；⚠️ 部分或条件支持；❌ 无；🧩 非本插件职责。

| 维度 | dsh-qwen-token-plan-full | dsh-qwen-subscription | dsh-qwen-mcp | dsh-qwen-media | dsh-qwen-image-generate |
|---|---|---|---|---|---|
| 类型 | 综合插件（provider+工具+面板） | LLM provider 插件 | MCP 集成+工具+面板插件 | skill 包 + CLI | 原生媒体工具插件 |
| 作者 / 许可 | Fushena / MIT | AppsGanin / MIT | PaysNatal / MIT | sh-lsy / MIT | znlgis / MIT |
| 是否官方 | 否（第三方） | 否（第三方） | 否（README 自述社区） | 否（第三方） | 否（第三方） |
| 认证体系 | Token Plan `sk-sp-` + 按量 `sk-ws-`/`sk-` + 控制台 OAuth/AK-SK | qwen.ai OAuth 设备流 | MCP `sk-ws-` + 决策模型 `sk-sp-` | Token Plan `sk-sp-` | Token Plan（默认读 `DASHSCOPE_API_KEY`，不校验前缀） |
| 凭据名 | `QWEN_TOKEN_PLAN_CN_API_KEY`、`BAILIAN_PAYG_API_KEY`、`ALIBABA_CLOUD_ACCESS_KEY_ID/SECRET` | 无凭据名；`~/.dsh/plugins/qwen-subscription/auth.json` | `QWEN_MCP_KEY`、`QWEN_TOKEN_PLAN_CN_API_KEY` | `QWEN_TOKEN_PLAN_CN_API_KEY` / `QWEN_TOKEN_PLAN_API_KEY` / `TOKEN_PLAN_API_KEY` | `DASHSCOPE_API_KEY`（可配 `apiKeyEnv`） |
| Provider id | `qwen-token-plan-full` | `qwen` | 无（`qwen_decide` 仅工具） | 无 | 无 |
| 模型端点 | Responses（国内/国际 `compatible-mode/v1/responses`）+ Chat（GLM） | `api.qwen.ai/compatible-mode/v1/chat/completions` | `token-plan.maas.qianwenaiapi.com/compatible-mode/v1/systemone` | 图像/视频 Token Plan 端点（cn/intl） | `token-plan.maas.qianwenaiapi.com` 图像/视频端点 |
| 模型目录 | 14 内置 + /v1/models + 文档解析 + 探测，30 分钟刷新、7 天探测缓存 | 3 静态 + /models 发现，TTL 600s | 无（固定 `decision-model-preview`） | 静态 3 图 + 4 视频 | 静态 5 图 + 5 视频 |
| 内置工具 | 3 媒体 + 5 服务端内置（按模型/模式） + 7 MCP 权益 | 仅透传 DSH 函数工具 | `qwen_decide` + 7 MCP 服务/11 工具 | ❌（CLI 脚本供技能调用） | 3 原生媒体工具 |
| MCP 服务 | 7（运行时 `mcpManager.register`，默认 on-demand） | ❌ | 7（bundle 配置托管，`streamable-http`） | ❌ | ❌ |
| 额度查询 | 套餐 + 两层权益/免费额度 + 官方回源，面板实时 | 仅本地用量 + 拒单后 quota 提示 | ❌ | ❌（仅本地 ledger 估算） | ❌ |
| 预算/拦截 | 有：权益按次/张/字符/秒拦截、耗尽摘除工具 | 无预算；账号池配额 failover | 无 | 无代码拦截；SKILL 提示先确认成本 | 无；参数/图片本地预检防浪费 |
| UI | 输入栏 2 徽标 + 弹层 + 插件页凭据区 + 路由 | Settings → Qwen 卡片 | Settings → Plugins → 千问 MCP tab（0.4 槽位存疑） | 无（skill/slash） | 无 |
| skill/slash | ❌ | ❌ | ❌ | ✅ SKILL.md + `/dsh-qwen-media` + CLI | ❌ |
| 媒体生成 | 图/视频/TTS（图支持 MCP/API 双通道；TTS 仅 MCP；视频 15min 轮询） | ❌ | 图/TTS/ASR 由 MCP 提供（不落盘） | 图/视频（含 HappyHorse、口型、参考视频/音频/文件/链接） | 图/视频（含参考图、首尾帧、媒体槽、图组 prompt、续查、清单） |
| 媒体落盘 | 会话工作目录；图/音/视频；签名 URL+本地路径 | ❌ | ❌（MCP 原始结果） | `<cwd>/qwen-media-output/` + `ledger.jsonl` | 会话目录 `qwen-images/`、`qwen-videos/` + `.manifest.jsonl` + `.pending-tasks.json` |
| 代理 | 配置/环境变量，undici ProxyAgent（http/https） | 无自定义（依赖环境/宿主） | 交宿主 mcp-manager | 自实现 CONNECT 隧道 | 无（全局 fetch） |
| 重试 | 宿主 `llm-retry` + 流内重试策略；MCP 轮询等 | 宿主默认；账号级 failover；401 刷新一次 | 交宿主 mcp-manager | 无自动重试 | 付费步骤有限重试（3 次/退避） |
| SSRF 防护 | 强（仅 https、私网、逐跳 DNS、重定向上限） | 不适用（固定域名） | 不适用（固定 MCP URL） | 无 | 无结果 URL 校验；有响应大小上限 |
| 声明的 DSH 范围 | `>=0.2.1-rc.5 <0.4.0-0` | `>=0.2.0` | 无 `engines.dsh`（自测 0.2.x） | `>=0.2.0` | `^0.4.0-rc.1` |
| 0.4.0-rc.1 现状 | ❌ manifest 拒绝加载（需主版本适配） | ⚠️ 未声明 0.4 上限；契约基本兼容，UI/RPC 需实测 | ⚠️ 工具可能可用，客户端包/槽位与 `when` 失效 | ⚠️ 技能入口与 0.4 兼容；仅本地模拟验证 | ✅ 已适配并隔离 profile 验证 |
| 自动化测试 | 23 文件/282 `test()` + client smoke；依赖本机 DSH 运行时 | 9 离线套件 + 3 live；自研断言 | 无 | 无 | 254 用例、覆盖率 ≥90%、CI 3 Node 版本 |
| 代码规模 | ~12.3k 行 JS | ~3.0k 行 JS | ~0.55k 行 JS | ~0.66k 行 JS + 文档 | ~3.5k 行 JS |
| 维护性评价 | 功能最全但最重、耦合深、迁移成本高 | 精炼、测试好、边界清晰 | 轻量、可读、缺测试、面板过时 | 文档/场景强、代码无测试、安全护栏弱 | 工程化最好、边界清晰、可维护性最高 |

## 4. 重叠、冲突与缺口

### 4.1 凭据名与认证体系重叠

| 凭据/认证 | 使用项目 | 问题 |
|---|---|---|
| `QWEN_TOKEN_PLAN_CN_API_KEY`（`sk-sp-`） | token-plan-full（模型/目录/探测）、mcp（`qwen_decide`）、media（首选 Key） | 三者语义一致但 mcp 只用于决策模型；字段名相同。image-generate 默认不用它，而用 `DASHSCOPE_API_KEY`，导致同一把 Key 要存两处或手工改 `apiKeyEnv`。 |
| `DASHSCOPE_API_KEY` | image-generate 默认；用户 profile 现状可能存的是 Token Plan 或按量 Key | 命名不表达 `sk-sp-`；与 DashScope 按量 Key 易混（`cordis.patch.yml:5-10` 注释亦承认）。 |
| `BAILIAN_PAYG_API_KEY`（`sk-`/`sk-ws-`） | token-plan-full MCP 权益 | 与 mcp 的 `QWEN_MCP_KEY` 重复表达同一类平台按量 Key；两套并存时用户需存两把（或同值两处），且一边的额度/计数看不到另一边。 |
| `QWEN_MCP_KEY`（`sk-ws-`） | mcp 7 服务 | 与 token-plan-full 的 `BAILIAN_PAYG_API_KEY` 重复；mcp client 强制 `sk-ws-` 前缀（`client.js:170-177`），token-plan-full 允许 `sk-`/`sk-ws-`，口径不一致。 |
| `ALIBABA_CLOUD_ACCESS_KEY_ID/SECRET` | token-plan-full 控制台额度 | 高权限云账号凭据，仅用于查额度；与模型调用 Key 完全不同的风险等级，但同放 DSH credentials。 |
| `~/.dsh/.qwen-token-plan-oauth.json` | token-plan-full 控制台 | 含阿里云 OAuth refresh token/STS/CLI token，敏感度高于普通模型 Key；与 `auth.json`（qwen.ai 订阅）是两套完全不同的 OAuth，容易混淆。 |
| `~/.dsh/plugins/qwen-subscription/auth.json` | subscription | 独立于 Token Plan，与其它四个项目不共享；UI 卡片与 token-plan-full 额度面板分别展示不同口径的「配额」。 |

**结论**：至少 5 个凭据名指向同一类 Token Plan Key，3 个凭据名指向平台按量 Key，2 套 OAuth 文件；统一配置层必须做归一化/别名映射，否则「装了哪个插件、Key 存哪、余额看哪」无法自洽。

### 4.2 模型目录与刷新机制重叠/差异

- **token-plan-full** 是唯一做动态 `/v1/models` + 文档解析 + 能力探测 + `llm-pi-ai` 目录补货的方案（`lib/catalog.js:641+`；`lib/catalog-feed.js:255-264`）；其能力探测会对新模型发起 11 次真实生成（计费！`lib/capability-probe.js:99`；`README.md:406-413`），**并非零成本**。
- **subscription** 只做 `/models` 发现（10 分钟 TTL，失败回退 3 个静态模型），针对 qwen.ai 订阅端点，不能用于 Token Plan。
- **image-generate / media** 均为静态模型清单且互相不一致：`image-generate` 有 `qwen-image-2.0*`、`wan3.0-video-prime`；`media` 有 HappyHorse 能力卡与大量参数知识但无 `qwen-image-2.0*`。两套清单都需人工维护，无动态刷新；新模型上线后能力会静默缺失。

### 4.3 媒体工具重复与冲突

| 项目 | 工具/入口 | 模型覆盖 | 计费通道 | 落盘 | 安全/健壮性 |
|---|---|---|---|---|---|
| token-plan-full | `qwen_generate_image`（`lib/media-tools.js:902`） | 3 模型（`index.js:18`） | MCP 权益优先，失败回落模型 API | 会话工作目录 | 强（SSRF/大小/重定向/原子写） |
| token-plan-full | `qwen_generate_speech`（`lib/media-tools.js:1100`） | TTS（经 MCP） | 仅 MCP 权益 | 会话工作目录（wav/mp3/ogg/aac/flac） | 强 |
| token-plan-full | `qwen_generate_video`（`lib/media-tools.js:1187`） | 仅 `wan3.0-video`（`index.js:19`） | 仅模型 API（Credits） | 会话工作目录 mp4 | 强，但 15 分钟上限、单次 30s 轮询（`lib/media-tools.js:8-10`） |
| dsh-qwen-media | `/dsh-qwen-media` + `scripts/image.mjs`、`video.mjs` | 3 图 + 4 视频（含 HappyHorse） | 仅模型 API（Credits） | `<cwd>/qwen-media-output/` | 弱：无测试、无工作区限制、下载无上限、无重试 |
| image-generate | `qwen_image_generate` / `qwen_video_generate` / `qwen_image_list` | 5 图 + 5 视频 | 仅模型 API（Credits） | 会话 `qwen-images/`、`qwen-videos/` | 最强：254 测试、限长下载、工作区越界、续查账本、宿主 deadline |

**冲突点**：
1. **工具名不同但语义重复**：`qwen_generate_image` vs `qwen_image_generate`、`qwen_generate_video` vs `qwen_video_generate`；同时启用会出现 6 个媒体工具（3+3）与 2 个 TTS 入口（speech 只有 token-plan-full 有），模型选择困难、schema token 翻倍。
2. **MCP 权益 vs Credits 计费口径不同**：token-plan-full 生图优先 MCP 扣权益（免费额度），image-generate 永远走模型 API 扣 Credits；两个工具同时存在时，模型若调用错误工具会花错钱且面板/台账不统一。
3. **落盘与产物发现分裂**：`qwen-media-output/ledger.jsonl`、`qwen-images/.manifest.jsonl`、token-plan-full 直接落工作目录（无统一索引）；用户无法用一个入口复盘「生成过什么」。
4. **参数/能力覆盖互补但不同步**：image-generate 有参考图本地路径、240px 下限、首尾帧、`media[]`、续查、清单；media 有 HappyHorse、组图/框选/口型、能力卡与提示词公式；token-plan-full 有 MCP 双通道与 TTS。合并时需明确唯一工具与参数并集。

### 4.4 MCP 权益通道重复/冲突

- **同一批服务、两套挂载**：`dsh-qwen-mcp` 在 `cordis.patch.yml` 以 **bundle 托管配置**声明 7 个服务（`qwen-search` 等 7 个 server key；`maas.qianwenaiapi.com` + `cn-beijing.maas.qianwenaiapi.com`）；`token-plan-full` 在运行时以 **`EnhancedSearch` 等原始服务名** 调 `mcpManager.register()`（`lib/mcp-equity.js:48-56,414`），host 默认 `dashscope.aliyuncs.com`。server key 不同（`qwen-*` vs 原始名），因此**不会因重名直接注册失败**，但同一批底层服务会被连接两次、暴露两套工具名（`mcp__qwen-search__*` vs `mcp__EnhancedSearch__*`）。
- **权限与计费控制不对等**：token-plan-full 有按权益余额自动挂/摘、额度预检、`tools.guard` 按真实计费单位拦截、跨 provider 隔离、on-demand 加载（`lib/mcp-equity.js:265-606`；`README.md:305-355`）；dsh-qwen-mcp 仅开关 + 状态流，无额度拦截。若同时启用，dsh-qwen-mcp 暴露的工具不受 token-plan-full 的 `guard` 约束（它只匹配自己的 server 前缀/注册项），可能绕过额度耗尽摘除，继续消耗权益或转按量付费。
- **工具路由提示冲突**：dsh-qwen-mcp 注入 `qwen-mcp-tool-routing` 系统提示，优先 `mcp__qwen-*`（`index.js:103-131`）；token-plan-full 则抑制已由自己 MCP 接管的服务端内置工具并过滤 `harnessTools`（`lib/adapter.js:222-238`）。两套同时打开时提示词会同时推荐两套 MCP 工具，模型选择不确定；且 token-plan-full 的 `filterMcpShadowedBuiltins` 只识别自己的 server 名（`lib/mcp-equity.js:883-905`），无法识别 `qwen-search` 前缀。
- **域名口径不统一**：dsh-qwen-mcp 用 `maas.qianwenaiapi.com` / `cn-beijing.maas.qianwenaiapi.com`；token-plan-full 默认 `dashscope.aliyuncs.com`，README 称两者对同一服务名一致（`README.md:330-335,834-835`）；需以官方文档/实测为准，不宜在统一实现里混用两套而不做探测。
- **结论**：MCP 权益通道**必须二选一或合并为一套**，不能并行启用；若目标包含额度护栏与自动回退 Credits，应以 token-plan-full 的能力为蓝本重写到 0.4；若只需要「一键接 7 服务 + 开关面板」，dsh-qwen-mcp 更轻、移植成本更低（但需补额度层并重写面板）。

### 4.5 UI 面板/入口重复与冲突

- **Settings → Qwen**（subscription，`lib/client.js:564-570`）与 **Settings → Plugins → 千问 MCP**（mcp，`client.js:415-417`）与 **输入栏徽标 + 插件页凭据区**（token-plan-full，`lib/client.js:1457-1497`）分属三个不同 UI 位置。若同时安装：用户会在「设置」看到两个 Qwen 相关条目（Qwen 订阅卡片、千问 MCP tab），在输入栏看到 token-plan-full 的两个徽标；再加上 media 的 `/dsh-qwen-media` 与 image-generate 的 3 个工具，入口碎片化。
- **数据口径不同**：subscription 卡片显示本地 token 用量（`lib/rpc.js:131-168`），token-plan-full 面板显示官方套餐/权益/服务额度（`lib/gateway.js`），dsh-qwen-mcp 面板只显示连接状态（`client.js:71-82`）；无统一「Qwen 额度中心」。
- **0.4 客户端风险**：mcp 的 `settings.plugins.tab` 与 `@deepseek-ai/dsh-client-ui-settings-plugins` 依赖在 0.4.0-rc.1 中未找到（见 §2.3），而 token-plan-full 的 `plugins.bundle.config`、`conversation.input.right` 槽位在 0.4 中存在（经包内检索确认 `plugins.bundle.config` 与 `conversation.input.right` 仍被使用）。

### 4.6 能力缺口（五者合计仍缺失）

- **无统一的 `sk-sp-` 凭据校验**：仅 media 强制 `sk-sp-`；token-plan-full 依赖用户配置名，image-generate 接受任意值，mcp 仅校验 `sk-ws-`（客户端）。统一层应拒绝把 `sk-`/`sk-ws-` 当作 Token Plan 模型 Key，并给出清晰提示。
- **无统一额度/预算中心**：订阅 OAuth 的配额、Token Plan 套餐 Credits、两层权益、本地媒体台账分属四处，无单一数据源；token-plan-full 有最完整网关查询，但仅在 0.4 不可用且与其他项目不共享。
- **无统一的媒体产物索引**：三种落盘/账本格式（`qwen-media-output/ledger.jsonl`、`qwen-images/.manifest.jsonl`、token-plan-full 无索引），缺跨工具的统一清单/重放。
- **无 0.4 兼容的 MCP 权益 + 额度面板组合**：token-plan-full 有额度但 0.4 拒绝加载；dsh-qwen-mcp 可加载但面板/槽位与 `when` 失效、无额度；需要新写或移植。
- **无 0.4 兼容的模型 provider 方案**：subscription 面向 qwen.ai 订阅，不是 Token Plan API Key；Token Plan provider 目前只有 token-plan-full（0.3 时代）。若要在 0.4 用 `sk-sp-` 模型路由，需移植 token-plan-full 的 adapter/catalog 或新写 provider（DSH 0.4 也可通过 `llm-pi-ai` 自定义 provider 配 Token Plan OpenAI 兼容端点，但会失去 Responses 内置工具与服务端能力）。
- **媒体工具无统一代理/重试策略**：image-generate 无代理、media 无重试、token-plan-full 有完整但不可用；三者策略不一致。
- **既有项目普遍缺合规声明**：无隐私政策/遥测说明；media 与 image-generate 会把 prompt/参数写入本地账本；token-plan-full 会扫描官方文档、访问控制台；subscription 使用非官方 OAuth 客户端；dsh-qwen-mcp 使用平台 Key 调 MCP。上线前需补充数据流/计费/权限说明。

## 5. 专项：qwen.ai OAuth 订阅 provider 与 Token Plan API Key 的关系差异

| 维度 | `dsh-qwen-subscription`（qwen.ai 订阅 OAuth） | Token Plan API Key（`sk-sp-`，由 token-plan-full / media / image-generate 使用） |
|---|---|---|
| 账号体系 | qwen.ai 消费者订阅账号，登录态由 Qwen OAuth 签发（`lib/constants.js:5-16`） | 阿里云百炼 Token Plan 订阅，Key 在百炼/千问平台控制台生成（`sk-sp-`） |
| 凭据形态 | 设备流换得短期 `access_token` + 可轮转 `refresh_token`，存插件自有 `auth.json`（`lib/auth.js:69-82`；`lib/store.js:118-134`） | 静态 API Key，存 DSH credentials（如 `QWEN_TOKEN_PLAN_CN_API_KEY`、`DASHSCOPE_API_KEY`） |
| 端点与协议 | `https://api.qwen.ai/compatible-mode/v1/chat/completions`（OpenAI 兼容 Chat） | `https://token-plan.{cn-beijing|ap-southeast-1}.maas.aliyuncs.com/compatible-mode/v1/responses`（Responses，部分模型 Chat） |
| 模型清单 | `qwen4-max`、`qwen3.8-max`、`qwen3.8-flash`（`/models` 可发现） | 14+ 动态目录（含 Qwen/DeepSeek/GLM 等，`lib/builtin-catalog.json`） |
| 计费/额度 | 订阅包内配额；插件只能从 429/错误体读 `resetAt`，无额度查询 API；本地仅统计 token | 套餐 Credits + 两层 Harness 免费权益；token-plan-full 可通过控制台网关查询套餐/权益/服务额度 |
| 工具能力 | 只透传 DSH 函数工具；不支持服务端内置 web_search/code_interpreter | Responses 路支持服务端内置工具（web_search、code_interpreter 等，需按权益/模式） |
| 多账号 | 支持账号池、按配额/限流故障转移（`lib/pool.js`；`lib/adapter.js:114-169`） | token-plan-full 无多 Key 池；单一凭据引用；image-generate/media 各用单 Key |
| UI/CLI | Settings → Qwen 卡片 + `dsh-qwen-login` 设备流 CLI | token-plan-full 输入栏徽标 + 插件页 Key 表单（+ OAuth 控制台登录）；其余无 UI |
| 合规/稳定性 | 依赖非官方公共客户端 `qwen-code-cli`，服务端可能变更/限制；refresh token 轮转需防双写（作者已处理） | 官方 API Key 机制，稳定性高；但 Key 与站点绑定，跨区 401，`sk-sp-` vs `sk-`/`sk-ws-` 易混 |

**关系**：二者是**两套完全独立的接入路径**，不是同一凭据的两种写法。`dsh-qwen-subscription` 不能代替 Token Plan API Key provider，也不消耗 Token Plan Credits；反之，Token Plan `sk-sp-` Key 也不能用来登录 qwen.ai 的 OAuth 订阅。二者可以在同一 DSH 中共存为两个 provider（如 `qwen` 与 `qwen-token-plan-full`），但 UI 上会形成两个「Qwen」入口、两套额度口径，应在产品层明确区分名称（如「Qwen 订阅（OAuth）」vs「Token Plan（API Key）」），不要合并展示为同一余额。

## 6. 专项：token-plan-full 为何在 DSH 0.4.0-rc.1 不兼容（供 dsh-arch 深挖的初步结论）

1. **确定性原因（已从本机 0.4.0-rc.1 安装包核实）**：
   - DSH 0.4 的插件兼容性评估 `evaluatePluginCompatibility(manifest, exemptions, runtimeVersion)` 调用 `unmetRequirements()`；若 manifest 有 `engines.dsh`，**只**检查该范围，不做 peer 回退；`0.4.0-rc.1` 不满足 `>=0.2.1-rc.5 <0.4.0-0`，返回 `{ 'engines.dsh': '>=0.2.1-rc.5 <0.4.0-0' }`，安装/启动以 `incompatible-version` 拒绝或跳过，除非显式对该 `name@version` + `0.4.0-rc.1` 做精确版本豁免（`@deepseek-ai/dsh-app-boot/lib/index.js`：`function unmetRequirements` / `function evaluatePluginCompatibility` / `function pluginCompatibilityWarning`）。`package.json:61` 是直接触发点。
   - 同时 `peerDependencies` 的 `@deepseek-ai/dsh-llm`、`@deepseek-ai/dsh-credentials` 也写死 `<0.4.0-0`（`package.json:65-66`），若不改 peer 范围，未来即使扩展 `engines.dsh` 仍会触发同类校验（不过 0.4 先看 engines）。
2. **API 形态核查（本机 0.4.0-rc.1，只读静态）**：
   - 仍存在：`@deepseek-ai/dsh-llm` 导出 `LlmAdapter`、`RetryPolicySchema`、`resolveRetryPolicy`、`attributionHeaders`；`llm.registerConfigurableProviders(entries)`、`llm.registerAdapter(providers, adapter)`、`llm.emitAdaptersUpdated`（`@deepseek-ai/dsh-llm/lib/index.js:1981,2058` 及导出列表）；`tools.include/register/guard`（`@deepseek-ai/dsh-tools/lib/index.js:477,527,849`）；`mcpManager.register(name, entry)`（`@deepseek-ai/dsh-mcp-manager/lib/index.js:230`）；`webServer.register(route)`（`@deepseek-ai/dsh-host-webserver/lib/index.js:372`）；`ctx.timeout/interval`（`@deepseek-ai/cordis-plugin-timer`）；`credentials.resolve/describe/set/unset`（`@deepseek-ai/dsh-credentials-local/lib/index.js:569-615`）。
   - 已变化/风险点：`tools.register(tool)` 在 0.4 只接收 1 个参数（`@deepseek-ai/dsh-tools/lib/index.js:477`），所以依赖第二参数 `{when}` 的旧回退路径失效；`client.js` 的 DOM 选择器（`ui-model-selection`）与旧输入栏结构在 0.4 Web UI 改版后需重测；`tools.include` 是 0.3+ 主路径，0.4 仍走它，因此媒体工具注册大概率可用。
   - `@deepseek-ai/dsh-mcp-manager` 在 0.4 的 `register` 只接受 `{...entry, enabled:true}` 并把 entry 纳入 `ServerEntrySchema`（`@deepseek-ai/dsh-mcp-manager/lib/index.js:230-249`）；token-plan-full 传入的 `toolLoading`、`allowedProviders` 等参数并不在该函数签名内（`lib/mcp-equity.js:395-419` 自行拼 entry），需在 0.4 实机验证字段是否被 schema 接受/忽略。
3. **结论**：token-plan-full 在 0.4.0-rc.1 的不可用首先是 **manifest 门禁**（`engines.dsh` + peer 范围）；解除门禁后，大部分 host API 仍兼容，但 **client UI 挂载、`{when}` 回退、MCP 注册字段、适配器默认行为**必须在 0.4 隔离 profile 中逐项回归。因此「只改 package.json 版本」不足以证明可用，「完全重写」又过重；较稳妥路径是：从 token-plan-full 抽离非 UI 模块（额度网关/目录/媒体下载/路由守卫）移植到新 provider/工具，client 与生命周期按 0.4 契约重写。

## 7. 复用建议：直接复用 / 移植重写 / 废弃

### 7.1 逐项目建议

| 项目 | 建议 | 理由 |
|---|---|---|
| **dsh-qwen-image-generate** | **直接复用（首选媒体工具基座）** | 唯一已适配 DSH 0.4.0-rc.1 且经隔离 profile 验证注册/schema/deadline；254 测试 + 覆盖率门槛 + 多 Node CI；工作区越界/下载上限/续查账本/原子写完善；无运行时依赖。需补：`sk-sp-` 前缀校验/别名归一、可选代理、把 media 的 HappyHorse 模型与参数知识并入。 |
| **dsh-qwen-subscription** | **直接复用（订阅 OAuth provider）或小幅移植** | 实现精炼（~3k 行）、边界清晰、测试最完整之一（9 离线套件 + 3 live）；独立凭据文件与跨进程锁设计正确；仅声明 `>=0.2.0`，0.4 下需实测 `settings.section`/RPC 守卫；若目标不需要 qwen.ai 订阅，则不必引入。建议保持独立 provider，不与 Token Plan 混用。 |
| **dsh-qwen-mcp** | **移植重写（轻量 MCP 入口）** | 7 服务配置正确、代码小、无自定义后端；但 0.4 下 `@deepseek-ai/dsh-client-ui-settings-plugins` 已不存在、`settings.plugins.tab` 槽位缺失、`tools.register(tool,{when})` 第二参数被忽略；无测试、无额度护栏。若需要「一键 7 服务 + 面板」，移植到 0.4 的 `settings.section` 或插件详情配置槽位并重写 `qwen_decide` 的条件注册；若已采用 token-plan-full 额度体系，只保留其配置模板即可。 |
| **dsh-qwen-media** | **移植内容/降级使用（不直接作为唯一媒体实现）** | 领域资产极有价值：HappyHorse/wan3.0 参数、参考保真、提示词公式、错误码、`/dsh-qwen-media` skill 入口；但无测试、无自动重试/SSRF 防护、无工作区限制、无下载大小上限、手写 YAML 解析脆弱、并发命名/代理能力有限。建议把 `SKILL.md` 与 `references/` 作为知识层移植进新方案，脚本逻辑被 image-generate 取代；若保留 skill，需至少补工作区限制/`wx` 命名/上限/测试。 |
| **dsh-qwen-token-plan-full** | **移植重写（拆解复用，不直接启用；0.4 上废弃为单体）** | 单一仓库覆盖 provider/目录/额度/MCP/媒体/面板，功能最全但 ~12k 行、深度耦合 0.2/0.3 host 与旧 DOM；0.4 被 manifest 拒绝；整体移植成本高、回归面大。应拆出可验证模块：目录解析/网关额度/预算（服务端）、SSRF 下载/路由守卫/凭据路由（复用库）、MCP 权益 guard 设计；provider 与 UI 按 0.4 新写。若维护者不升级，则作为 0.4 兼容性参照与模块来源，不再整包安装。 |

### 7.2 必须取舍点（产品/架构决策）

1. **模型 provider 路线**：是否同时提供 (A) qwen.ai 订阅 OAuth provider（subscription）与 (B) Token Plan `sk-sp-` API Key provider？二者计费体系完全不同。若做「all-in-one」须并列两个 provider 并明确命名，不可合并额度面板。Token Plan provider 在 0.4 上没有现成可用实现（token-plan-full 不可加载），需移植其 adapter/catalog（或退化为 `llm-pi-ai` OpenAI 兼容配置并放弃服务端内置工具）。
2. **MCP 权益通道唯一实现**：`dsh-qwen-mcp` 与 token-plan-full 的 `mcp-equity` 只能留一个。推荐以 token-plan-full 的权益 guard/预算/自动挂摘为需求蓝本，重写到 0.4 的 `dsh-mcp-manager` 配置/注册 API；若只做轻量方案，选 dsh-qwen-mcp 但必须补额度拦截并统一 `sk-ws-` Key。
3. **媒体工具唯一入口**：`image-generate` 的三工具 vs `token-plan-full` 的三工具 vs `media` skill/CLI 三者择一为主，其余废弃或降级为知识文档。推荐 `image-generate` 为唯一原生工具（改名统一 `qwen_image_generate`/`qwen_video_generate`/`qwen_image_list`），把 token-plan-full 的 MCP 权益生图双通道与 TTS 作为后续增强；`media` 的模型卡/提示词作为 SKILL 参考；移除 `qwen_generate_*` 旧工具避免重名能力。
4. **凭据归一层**：统一 `QWEN_TOKEN_PLAN_CN_API_KEY`（`sk-sp-`）为模型与媒体生成的唯一默认 Token Plan 凭据名，`DASHSCOPE_API_KEY` 与 `QWEN_TOKEN_PLAN_API_KEY`/`TOKEN_PLAN_API_KEY` 仅作兼容别名并在读取时做 `sk-sp-` 校验；平台按量 Key 统一为 `BAILIAN_PAYG_API_KEY`（或 `QWEN_MCP_KEY` 二选一，但所有插件共享）；控制台 OAuth/AK-SK 独立命名空间并提示高敏感度。
5. **额度面板统一**：若保留 token-plan-full 的额度能力，应将「套餐/权益/服务额度/本地记账」抽成独立共享服务，供媒体工具与 MCP 通道读取；不要每个插件各存 `.budget.json`/`ledger.jsonl`/`auth.json.usage.json`。若不移植，则明确告知用户只有本地估算，避免用「套餐剩余」误导。
6. **0.4 兼容基线**：以 `image-generate@1.8.0` 的 manifest/CI 做法为基线（`engines.dsh ^0.4.0-rc.1`、隔离 profile 实机挂载、host 契约测试）；其它插件在未通过 0.4 挂载测试前不得宣称兼容。

## 8. 未验证项与开放问题（交 lead / dsh-arch）

1. **未实机安装/运行**任何插件（只读要求）；token-plan-full 豁免后的真实 0.4 行为、client 徽标/弹层挂载、`tools.include` 路由效果未验证。
2. **dsh-qwen-subscription 的 `/api/qwen-auth.*` 路由**是否有宿主级同源/鉴权保护未验证（插件自身无 Host/Origin 校验，仅 JSON/method 校验；见 `lib/rpc.js:328-363`）。需 dsh-arch 确认 0.4 `connection.fetch.register` 的鉴权模型。
3. **dsh-qwen-mcp 在 0.4**：缺失的 `@deepseek-ai/dsh-client-ui-settings-plugins` 注入是否阻塞插件加载或仅 UI 不显示；`settings.plugins.tab` 无替代槽位确认；`tools.register(tool, {when})` 被忽略后 `decisionModelEnabled` 开关无效（需改为 `when` 之外的条件注册/工具过滤）。
4. **token-plan-full 的 MCP entry 字段**在 0.4 `ServerEntrySchema` 下是否接受 `toolLoading` 等字段，需实测。
5. **官方文档/费用口径**：两层权益配额、88 折按量、`sk-sp-` vs `sk-ws-` 规则、两个 MCP 域名是否等价，需与 docs-auditor 的官方文档结论对齐（本报告仅引用源码与 README）。
6. **subscription OAuth 合规性**：使用 `qwen-code-cli` 公共客户端 id 接入 qwen.ai 订阅，是否违反服务条款/是否会被平台限流，属产品合规判断，未从官方条款核实。

## 9. 关键证据索引

| 主题 | 项目 | 证据 |
|---|---|---|
| 版本/许可/作者 | 全部 | token-plan-full `package.json:1-5,60-81`；subscription `package.json:1-5,35-38`；mcp `package.json:1-9,53-58`；media `package.json:1-5,28-30,46-47`；image-generate `package.json:1-5,29-32`；各 `LICENSE:1-3` |
| token-plan-full 拒绝 0.4 | token-plan-full | `package.json:61,63-68`；`@deepseek-ai/dsh-app-boot/lib/index.js` 的 `unmetRequirements`/`evaluatePluginCompatibility` |
| token-plan-full 端点/认证 | token-plan-full | `lib/site.js:24-25`；`lib/console-auth.js:2-16,37-51,76-78,347-366,995-1099`；`lib/gateway.js:8-9`；`lib/apikey.js:41-72`；`lib/credential-route.js:1-17,29-58,97-140,181-267` |
| token-plan-full 目录/额度 | token-plan-full | `lib/catalog.js:18-22,641-700,805,952`；`lib/capability-probe.js:48,99,196,338-365`；`lib/gateway.js:15-56,202-425`；`lib/budget.js:16,48-50,263,444-518`；`README.md:249-404` |
| token-plan-full 媒体/安全 | token-plan-full | `lib/media-tools.js:8-10,21-29,137-339,475-534,796-905,1100-1182,1187-1348`；`lib/mcp-equity.js:29-59,265-606`；`lib/route-guard.js:1-23,141-196`；`lib/proxy.js:22-31,42-54,165-228` |
| subscription OAuth/凭据 | subscription | `lib/constants.js:5-28,63-67`；`lib/auth.js:1-8,69-82,130-179,263-338`；`lib/store.js:118-203`；`lib/rpc.js:20,122-168,303-386` |
| subscription UI/测试 | subscription | `lib/client.js:534-571`；`README.md:37-53`；`package.json:39-46`；`test/run-all.mjs:15-25` |
| mcp 配置/工具/面板 | mcp | `cordis.patch.yml:6-65`；`index.js:16-31,33-131`；`client.js:23-26,71-82,138-201,338-390,409-419`；`package.json:53-73`；`README.md:33-45,76-107` |
| media 技能/端点/安全 | media | `index.js:30-74`；`SKILL.md:1-72`；`scripts/lib.mjs:10-18,42-98,159-218,326-363`；`scripts/image.mjs:18-81`；`scripts/video.mjs:11-32`；`references/models.md:5-16` |
| image-generate 工具/安全/测试 | image-generate | `index.js:1-49`；`src/config.js:12-245`；`src/http.js:46-67,149-253`；`src/workspace.js:15-129`；`src/tools/image.js:20-179`；`src/tools/video.js:21-119`；`src/tools/list.js:16-90`；`src/retry.js:12-59`；`CHANGELOG.md:3-22`；`.github/workflows/ci.yml` |
| 0.4 宿主槽位/注册面 | DSH 0.4.0-rc.1 | `@deepseek-ai/dsh-tools/lib/index.js:477,527,849`；`@deepseek-ai/dsh-llm/lib/index.js:1981,2058`；`@deepseek-ai/dsh-mcp-manager/lib/index.js:230`；`@deepseek-ai/dsh-host-webserver/lib/index.js:372`；`@deepseek-ai/dsh-credentials-local/lib/index.js:569-615`；客户端 bundle 中 `settings.plugins.tab` 检索为空 |

> 说明：本文件所有「静态计数」均由源码文本扫描得出，未执行测试。测试运行方式与实际通过情况请在有依赖环境（`image-generate` 可直接 `npm test`；`token-plan-full` 需设置 `DSH_TEST_RUNTIME` 指向 DSH 安装；`subscription` 直接 `npm test`）中复核。
