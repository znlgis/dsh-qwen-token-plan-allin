# DSH 0.4.0-rc.1 扩展点调研与旧插件迁移约束

> 只读调研产物（task-3）。运行环境：本机 DSH `0.4.0-rc.1`，desktop profile，安装目录 `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\`（Electron `v24.22.3`）。
> 引用约定：`ASAR/` = 上述 `dsh\` 目录；`@ds/` = `ASAR/node_modules/@deepseek-ai/`；`qwen/` = `D:\self\code\qwen\`。`docs/upgrade-guide/...` 相对 `@ds/dsh/docs/upgrade-guide/`。行号来自本机 0.4.0-rc.1 的 `src/`/`lib/` 与 Markdown 原文。
> 本文件所有 API 结论以安装包真实源码为准；带「未验证」的条目未在运行中的 Host/页面实测。

## 0. 结论摘要（TL;DR）

- **0.4 的插件仍是「bundle 包 = package.json 声明 `dsh.bundle.patch` + 一条或多条 Loader 行」**，同一 bundle 完全可以在一个 patch 里同时插入 Host 插件行（provider/skill/tools）、复用/覆盖既有行（`mcp-manager`、`llm-pi-ai`），并在同包声明 `dsh.client` + `./client` 导出提供 Web UI（`@ds/dsh-agent-preset/skills/dsh-doc/references/host-plugin.md:1-29`、`ui-plugin.md:1-13`、`templates/decoration/package.json`）。
- **运行版本必须用 `engines.dsh` 精确声明**：`^0.4.0-rc.1` 接受 `0.4.0-rc.1`；`>=0.2.0` 也接受（includePrerelease），但 `>=0.2.1-rc.5 <0.4.0-0` 被拒（实测 `semver.satisfies('0.4.0-rc.1', ...)`）；`engines.dsh` 一旦存在就独占判定，DSH peer 被忽略（`@ds/dsh-app-boot/src/plugin-compatibility.ts:51-102`）。
- **模型接入首选官方 `@ds/dsh-llm-pi-ai`**：0.4 内置 pi-ai 1.11.0 已原生带 4 条 Qwen Token Plan 路由（`qwen-token-plan`、`qwen-token-plan-cn`、`qwen-token-plan-individual`、`qwen-token-plan-individual-cn`），含 Chat Completions 流、思考档位、图片输入（`pi-ai/dist/providers/qwen-token-plan*.models.js`、`providers/data/qwen-token-plan-cn.json`）。自研专项能力（服务端 `web_search`/`code_interpreter` Responses 内置工具、动态模型补货、两层额度、媒体生成）仍需自写适配器或扩展，但 0.4 未发现服务端内置工具的通用接缝（全仓搜 `code_interpreter` 0 命中）。
- **旧五项目中 4 个通过版本闸门、1 个（token-plan-full）被拒**：`dsh-qwen-image-generate@1.8.0`（`^0.4.0-rc.1`）、`dsh-qwen-media@1.2.2`（`>=0.2.0`）、`dsh-qwen-subscription@0.3.0`（`>=0.2.0`）版本上兼容（API 层见 §6，image/media/subscription 源码层兼容，但仍未实装运行）；`dsh-qwen-mcp@1.2.0` 未声明 `engines.dsh`，但客户端槽位 `settings.plugins.tab` 已删、Host 端 `tools.register(tool, {when})` 第二参被忽略；`dsh-qwen-token-plan-full@0.7.18`（`>=0.2.1-rc.5 <0.4.0-0`）**被拒装**。
- **凭据与设置的正确姿势**：配置只写引用（`apiKeyEnv`，Schemastery `.role('credential-ref')`）；写密钥用 `ctx.credentials.set/unset` 或客户端 `remote.credentials.set/unset`（单向写入、永不回读）；OAuth/多字段记录用 `ctx.credentials.modifyRecord(credentialKey(owner,id), mutator)`；自定义页面读/写配置用 `remote.settings.describe()/mutate()`（`{ op:'set', path, value }` + `expectedRevision`）。
- **UI 入口在 0.4 的现状**：`settings.plugins.tab` 自 v0.2.2-rc.3 删除（`docs/upgrade-guide/v0.2.2-rc.3/settings-section-plugins-page/guide.md`）；插件自有面板用 `plugins.bundle.config`（key=包名）或 `plugins.tab`（Plugins 页一级页签）、`settings.section`（Settings 导航/Plugins 页）、`conversation.composer.dock`/`conversation.input.*`/`conversation.session.header.utilities`/`main`+`sidebar.panellist` 等（`@ds/dsh-cordis-client-runner/src/client/slot-catalog.ts`，共 161 个 slot）。
- **工具条件注册在 0.4 的替代**：`ctx.tools.register(tool)` 只收 1 个参数，且 `ctx.tools.definitions/registered/resolve/executable` 已移除；条件可见性用 `AgentToolRegistry` + `ctx.tools.include(registry)`，在 `agent/created` 与相关事件里 `set(agent, names)`（`@ds/dsh-tool-web/src/readiness.ts:24-74`）；策略拒绝用 `ctx.tools.guard()`，结果旁路用 `tools/result`，`systemPrompt.section().text` 回调只给 `{ session, scope, signal }`、**没有 `toolSet`**。
- **建议的一站式架构**：单 bundle 可以，但不要单入口巨无霸。推荐「1 个 bundle 包 + 1 个 Host 主入口（组合子模块）+ 1 个 client.js + 若干复用官方子路径行」；provider 走 pi-ai 内置 Qwen 路由或自有适配器，MCP 走 `mcp-manager/server` 行或 `ctx.mcpManager.register`，媒体工具独立模块，设置页用 `plugins.bundle.config`，模型选择观测用 `llm/models-updated`。详见第 8 节。

## 1. 0.4.0-rc.1 下 Host + Web Client bundle 的结构与清单要求

### 1.1 最小结构与 patch 语法

- bundle 判定：`package.json` 的 `dsh.bundle.patch` 必填，值为一个或有序多个相对包根的 YAML/JSON 补丁路径；`platforms` 可选（Node 平台名或 `wsl`），`listedByDefault` 可选（`@ds/dsh-package-manifest/src/types.ts:70-78`、`@ds/dsh-app-boot/src/bundle-platform.ts:27-35`）。
- patch 方言：`- insert: [rows]` 追加行；带 `id` 无 `insert` 的行覆盖既有行，**只覆盖给出的字段，`config` 整体替换、不深合并**；`!!js` 仅在 `config` 与 `disabled` 里求值；行字段还有 `group`、`inject`、`intercept`、`isolate`（`@ds/dsh-agent-preset/skills/dsh-doc/references/composition-reference.md:5-20`）。
- 因此一个 all-in 包可以这样同时做三件事：插入自有 Host 行（provider/tools）、覆盖 `mcp-manager` 的 `config.servers`（追加/替换 servers）、可再插入 `@deepseek-ai/dsh-mcp-manager/server` 行；注意覆盖 `servers` 会整表替换 base 层，需重新声明所需全部 server（`@ds/dsh-mcp-manager/README.md:52-64`）。

### 1.2 package.json 关键字段（0.4 实测）

```json
{
  "name": "@scope/your-bundle",
  "version": "1.0.0",
  "type": "module",
  "exports": { ".": "./index.js", "./client": "./client.js", "./locale/*.json": "./locale/*.json", "./icon": "./icon.svg", "./package.json": "./package.json" },
  "files": ["index.js", "lib/", "client.js", "cordis.patch.yml", "locale/*.json", "docs", "icon.svg"],
  "engines": { "node": "^24.22.3 || >=26.13.1", "dsh": "^0.4.0-rc.1" },
  "dsh": {
    "manifestVersion": 1,
    "bundle": { "patch": "./cordis.patch.yml", "platforms": ["win32", "darwin", "linux"], "listedByDefault": true },
    "client": { "platform": "web", "immediately": false, "inject": ["@deepseek-ai/dsh-client-ui-conversation", "@deepseek-ai/dsh-api-remotes", "@deepseek-ai/dsh-client-ui-settings"], "external": [] }
  }
}
```

- `engines.dsh` 语义（证据：`@ds/dsh-app-boot/src/plugin-compatibility.ts:51-102`；`references/dsh-version.md:5-11`）：
  - 使用 `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`；
  - 存在 `engines.dsh` 时**只看它**，忽略 `@deepseek-ai/dsh*` peers；缺失时回退逐个校验 DSH peers；
  - 空串、非法范围、`workspace:` 一律不满足；非字符串使 manifest 畸形；两者都无则任意版本可加载；
  - 不满足返回 `incompatible-version`，含 `runtimeVersion` 与 `requirements`（key 为 `engines.dsh` 或 peer 包名），安装前（本地路径读 manifest）或安装后（git/tarball 回滚）拒绝（`@ds/dsh-plugin-manager/README.md:81-87`）。
  - 实测 `0.4.0-rc.1`：`^0.4.0-rc.1`=true，`>=0.4.0-rc.1 <0.5.0`=true，`^0.4.0`=false，`>=0.2.0`=true，`>=0.2.0 <0.4.0`=true，`>=0.2.1-rc.5 <0.4.0-0`=false，`^0.2.2-alpha.2`=false。
- `dsh.client` 字段与客户端加载（`@ds/dsh-client-modules/README.md:32-67`、`src/protocol.ts:61-90,196-217`、`src/index.ts:819-846`）：
  - `platform` 必须为字符串且 Web 只选 `'web'`；`inject?: string[]`（仅排序/依赖顺序提示，**非 Cordis 服务注入**）、`immediately?: boolean`（stage-one 预装；`script` 隔离与 `immediately` 互斥）、`external?: string[]`（超出共享 module table 的精确模块请求，如 `<pkg>/client`）。
  - 缺 `./client` 导出或清单畸形会在启动扫描时报错；`client.js` 缺失抛 `MissingClientBundleError`（构建提示 `run pnpm run build`）；`immediately` 与 `script` 隔离冲突报错（`src/index.ts:1015-1017`）。
  - **一个声明的包只能由一个 active Loader source 持有**：同一 `packageName` 出现多行且启用会抛 `package ... resolves from multiple active Loader sources`（`src/index.ts:1021-1034`）。所以 bundle 包自身只放一行；其余行用别包名或子路径，如 `@deepseek-ai/dsh-mcp-manager/server`、`@deepseek-ai/dsh-llm-pi-ai/provider`。
  - client.js 形态：`window.__ModuleLoader__.load({ id: '<包名>', factory(require){ ... return { inject:[...], apply(ctx){...} } } })`，React 由 `require('react')` 从共享表取得（`templates/decoration/client.js:1-22`）。旧的 `exports.apply/exports.inject; return module.exports` 形态（subscription client）仍可被 CJS 懒加载表接纳（`@ds/dsh-client-modules/README.md:83-86`）。

### 1.3 Host 导出形态

`index.js` 只能二选一（`references/host-plugin.md:68-75`）：`export function apply(ctx, config){}`（可带 `export const inject=[...]`、`export const Config`），或默认导出 Service 类。所有资源在 `apply` 内用 `ctx.effect`/`ctx.on` 注册并返回 cleanup。不要手写 profile 的 `cordis.patch.yml` 或 `package.json`；用 `plugin_manager` 的 `install_bundle`（`dsh-doc` `plugin-development.md:3-5`）。

### 1.4 显示元数据与资源

- `locale/en.json` + 用户语言文件里的 `meta.title`、`meta.description`、可选 `meta.detail`（Markdown 路径，默认上限 1 MiB），`./icon` 导出 SVG/PNG/JPEG/WebP ≤256 KiB；`package.json` 的 `icon` 优先于 `./icon`；缺失回退 `name`/`description`（`references/host-plugin.md:31-64`）。
- 图标/详情在未激活插件时就被 Plugin Manager 读取，所以 `exports` 必须暴露 `./locale/*.json` 与 `./icon`（以及可选的 `./package.json`）。

## 2. 模型 Provider 接入（LLM service / adapter / 目录 / 协议 / 思考档位 / 图片 / 内置工具 / retry）

### 2.1 核心服务与适配器契约（0.4 现状）

服务 `ctx.llm`（`@ds/dsh-llm/src/index.ts:344-1199`，默认导出 `LlmRuntime extends TypertRemoteService`）：

| 能力 | 0.4 API | 证据 |
|---|---|---|
| 注册路由 | `ctx.llm.registerAdapter(providers: string[], adapter: LlmAdapter): AdapterRegistrationHandle`；返回 disposer 且带 `.replace(nextProviders)` 原子替换 | `dsh-llm/src/index.ts:383-466` |
| 声明可配置目录 | `ctx.llm.registerConfigurableProviders(entries: LlmConfigurableProvider[]): DirectoryRegistrationHandle`（`.replace(entries)`） | `:477-538` |
| 端点模型发现 | `ctx.llm.registerModelDiscovery(settingsNs, discover)`；`ctx.llm.discoverModels(settingsNs, req, signal)`（Remote `discoverModels`） | `:549-639` |
| 列出模型 | `ctx.llm.listModels(provider)`；`isModelInCatalog(provider, model)`；`resolveModelInfo(provider, model, signal)` | `:696-778` |
| 摘要调用准备 | `ctx.llm.prepareCall(provider, model, signal?)` → `PreparedLlmCall`（冻结 config、重试策略、上下文、模态、`systemPromptUpdate`、`toolUpdate`、一次性 `stream`） | `:963-1020` |
| 流式入口 | `ctx.llm.stream(options: GenerateOptions): AsyncIterable<StreamChunk>`，经 `llm/stream` waterfall（`(options, next)`） | `:1184-1198`；事件声明 `src/index.ts:78-80` |
| 事件 | `llm/adapters-updated()`（注册/注销/目录变更）、`llm/models-updated(provider)`（目录/显示元数据变化，客户端重拉 `listModels`） | `dsh-llm/src/types.ts:13-31` |
| Remote | `listProviders`、`listConfigurableProviders`、`discoverModels` | `dsh-llm/src/index.ts:472-475,544-547,632-639` |

`abstract class LlmAdapter`（`@ds/dsh-llm/src/index.ts:198-293`，运行时不强制 `instanceof`，鸭子类型可用）：

- 必选：`stream(options: GenerateOptions): AsyncIterable<StreamChunk>`；
- 可选覆盖：`providerInfo(provider)→{id,name}`（id 必须等于 provider、name 非空，否则 `INVALID_ADAPTER`）、`providerRetryPolicy(provider)`、`resolveModel(provider, model, signal)`、`prepareCall(provider, model, signal)`（动态适配器应覆盖，绑定一次注册代际的模型能力与端点/凭据）、`listModels(provider)`、`imageRequestPricing`、`imageRequestTarget`。
- `LlmModelInfo`（`listModels` 返回）：`provider,id,name,description?,inputModalities?,badge?`；`LlmResolvedModelInfo`（`resolveModel` 返回）：再加 `context?.contextWindow`、`defaultMaxTokens?`、`reasoning?: { efforts: {id,name,description?}[], defaultEffort? }`、`systemPromptUpdate?: 'in-history'`、`toolUpdate?: 'in-history'|'addition-only'`（`dsh-llm/src/types.ts:378-475`）。
- **可交互选择的前提**：GUI 只允许目录内模型；适配器要实现 `listModels` 并返回模型（`dsh-llm/README.md:28`），`ctx.llm.isModelInCatalog` 也据此判断。
- **`GenerateOptions`（请求装配后）**：`provider, model, reasoningEffort?, messages, system?, tools?, toolHistory?, temperature?, maxTokens?, stop?, signal?, sessionId?, purpose?`（`types.ts:581-623`）。**不支持** `tool_choice/top_p/penalty`（`dsh-llm/README.md:186`）。
- **StreamChunk 协议**（`types.ts:506-525`）：`block-start`/`text-delta`/`reasoning-delta`/`tool-call-delta`/`block-end`/`usage`/`finish`；`finish.reason` 为 `stop | tool-calls | max-tokens | error | aborted`，可带 `replayState` 与 `requestId/traceId`。适配器可抛错，runtime 归一为 terminal `error/aborted` 的 `finish`（`:1071-1171`）。
- **失败码**：`LLM_FAILURE_CODES` 含 `AUTH/QUOTA/RATE_LIMIT/TIMEOUT/TRANSPORT/SERVER/STREAM_CLOSED/CONTEXT_WINDOW_EXCEEDED/INVALID_CREDENTIAL/MISSING_CREDENTIAL/NO_CREDENTIAL_STORE/EMPTY_RESPONSE/...` 与 `HTTP_<status>`（`src/error.ts:17-77`）。`new LlmError(msg, code, options?)` 运行时只校验 `message`/`code` 为非空串（`src/index.ts:105-156`，实测 `new LlmError('x','PROVIDER_ERROR')` 可构造）；TS 类型层只允许内置码，其他码用 `LlmError.fromFailure({message,code,...})`（`docs/upgrade-guide/v0.2.2-alpha.2/llm-error-builtin-codes/guide.md`）。
- **归属头**：每个 provider HTTP 请求必须带 `attributionHeaders()`（`user-agent: deepseek-harness/<ver> (+url) [suffix]`，`src/attribution.ts:60-90`、`dsh-llm/README.md:193-196`）。

### 2.2 模型目录：动态刷新与配置驱动

- **配置驱动（推荐给 all-in）**：pi-ai 适配器每次 `listModels/resolveModel` 读当前 profiles；`settings/document-updated` 或配置重载使 UI 刷新（`@ds/dsh-client-ui-settings-models/src/client/index.ts:142-147`）。pi-ai 自身**不**发 `llm/models-updated`（`@ds/dsh-llm-pi-ai/src` 全文无 emit 命中）。
- **动态目录（自研适配器）**：适配器返回实时 `listModels/resolveModel` 结果，并在目录变化后 `ctx.emit('llm/models-updated', provider)`；Host API 公开事件即此（客户端经 `api-remotes` 转发：`@ds/dsh-api-remotes/src/remote-events.ts:49-50`，模型选择器 `dsh-client-ui-model-selection/src/client/service.ts:49-54` 会重拉）。`llm/adapters-updated` 由注册/注销/目录 replace 自动触发，**没有公开的 `emitAdaptersUpdated()` 方法**：`src/index.ts:357` 为 private，但编译产物 `lib/index.js:1958` 仍保留该方法名（旧 token-plan-full 的 `ctx.llm.emitAdaptersUpdated?.()` 在 0.4 实际可调到，属未公开接口，不能依赖）。
- **`LlmConfigurableProvider` 目录条目**（`types.ts:262-295`）：`provider, displayName, settingsNs, settingsPath, declared?, defaultBaseURL?, baseURLEnv?, nativeAuth?: {env, oauth}, error?`。Models 页把「已注册路由 ∪ 目录条目」合并为 provider 行；`settingsNs`/`settingsPath` 指向可读取 `apiKeyEnv` 的 settings 命名空间与路径（`dsh-client-ui-settings-models/src/client/store.ts:78-109,360-399`）。
- **Models 页限制**：**只有 `llm-pi-ai` 路由支持在页面手写新建（“Custom model API”）**；`llm-deepseek` 与自研 provider 的编辑表单只能来自其自己的 settings namespace/schema 或扩展槽（`dsh-client-ui-settings-models/README.md:80-84,162-163`）。自研 provider 建议：提供 `Config`（含 `apiKeyEnv: z.string().role('credential-ref').volatile()` 等字段）→ 以该行 id 作为 `settingsNs`、`settingsPath: []` 注册目录条目（旧 token-plan-full 即此形态，`index.js:223-231`，可继续沿用）。
- **内置 pi-ai Qwen Token Plan 路由（0.4.0-rc.1 实测）**：
  - 路由 id 与默认 baseURL/环境变量（`@earendil-works/pi-ai/dist/providers/qwen-token-plan-cn.js:5-16`、`@ds/dsh-llm-pi-ai/src/provider-data.generated.ts:38-41`）：
    - `qwen-token-plan`（env `QWEN_TOKEN_PLAN_TEAM_API_KEY` → `QWEN_TOKEN_PLAN_API_KEY`，`https://token-plan.maas.qwencloudapi.com/compatible-mode/v1`）
    - `qwen-token-plan-cn`（env `QWEN_TOKEN_PLAN_TEAM_CN_API_KEY` → `QWEN_TOKEN_PLAN_CN_API_KEY`，`https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1`）
    - `qwen-token-plan-individual`（env `QWEN_TOKEN_PLAN_INDIVIDUAL_API_KEY` → `QWEN_TOKEN_PLAN_API_KEY`）
    - `qwen-token-plan-individual-cn`（env `QWEN_TOKEN_PLAN_INDIVIDUAL_CN_API_KEY` → `QWEN_TOKEN_PLAN_CN_API_KEY`）
  - 模型目录（`pi-ai/dist/providers/data/qwen-token-plan-cn.json`）：**20 个** chat 模型，全部 `api: openai-completions`。含 `deepseek-v4-flash-0731`（1M ctx / 384K out / text）、`deepseek-v4.1-flash`、`deepseek-v4.1-flash-1214`（1M / 384K / text+image）、`qwen4-max`（1M / 262K / text+image，`reasoningEfforts` 含 `off=none,low,high,xhigh`）、`qwen3.8-max/flash`、`kimi-k3.1-pro`、`glm-5.4` 等；`qwen-token-plan-individual-cn` 为 13 个。注意 `deepseek-v4-flash-0731`、`glm-5.1/5.2/5.3/5.4` 的思考档位是 `low/high/max`（部分含 `off`），`qwen3.8-*` 是 `low/medium/xhigh`，`qwen3.6/3.7` 无 `thinkingLevelMap`（`reasoning: true` 但无档位映射）。
  - 迁移提示：pi-ai 1.8.0 起 Qwen Token Plan 端点已搬到 `token-plan.maas.*`，1.9.0 从标准路由移除了 `glm-5`、`kimi-k2.5`、`MiniMax-M2.5`（`docs/upgrade-guide/v0.2.3-alpha.4/pi-ai-1-9-model-catalog/guide.md:14-22`、`v0.2.3-alpha.3/pi-ai-model-catalog/guide.md:21-35`）。
  - 接入方式：设置里给这 4 条路由写 provider profile（`apiKeyEnv` 可指向已有 `QWEN_TOKEN_PLAN_CN_API_KEY`；`models` 可覆盖/收窄；`compat`/`reasoningEfforts` 可按模型改），或 home patch 加 `@deepseek-ai/dsh-llm-pi-ai/provider` 行（`dsh-llm-pi-ai/README.md:36-128`）。**pi-ai 的 `openai-completions` 保留思考档位 (`reasoningEfforts` 键映射到线路值，如 `max: ultra`)、图片输入（`input: [text,image]`、`requestImagePixelBudget`/`requestImageMaxDimension`/`requestImageMaxBytes`）**（README:79-103,138-148）。

### 2.3 协议（Responses/Chat）、思考档位、图片、内置工具 harness、retry/timeout

- **协议面**：pi-ai 适配器支持 `openai-completions`、`openai-responses`、`azure-openai-responses`、`openai-codex-responses`、`anthropic-messages`、`google-generative-ai` 等（`dsh-llm-pi-ai/src/provider.ts:10-30`，README:83-90）。Qwen Token Plan 的内置模型全为 `openai-completions`；若要走 DashScope/百炼的 **Responses**（`/responses`）或 **Chat**（`/chat/completions`）直连，需自研适配器或自定义 pi-ai route（`api: openai-completions|openai-responses` + `baseURL` + `models`）。旧 token-plan-full 已实现双协议（`lib/adapter.js:219-254` 按 `model.transport==='chat'` 分流；`lib/chat.js`、`lib/responses-sse.js`）。
- **思考档位**：统一通过 `reasoning.efforts: {id,name}[]` 暴露，默认 `defaultEffort`；`prepareCall` 前校验具体 `reasoningEffort`。pi-ai 每条模型有 `thinkingLevelMap`，`reasoningEfforts` 可重命名或声明 `off`（README:138-142）。旧自研目录里的 `model.reasoningEfforts` / `rejectedReasoningEfforts`（`qwen/lib/harness.js`、`lib/adapter.js:27`）只是适配器私有字段，宿主不读；宿主只读 `reasoning.efforts`。
- **图片**：
  - 输入：`ImageBlock` 携带 `ImageAttachmentRef`；适配器可选 `imageRequestTarget(provider,model,ref)` 设定缩放目标、`imageRequestPricing` 给视觉 token 估价；`LlmImageRequestBudget`（`maxBytes/maxImages/...`）超限时以 `IMAGE_OFFLOAD_REQUIRED` 触发 `dsh-compaction-image-offload` 记录 `image/offload` 后重试（`dsh-llm/src/types.ts:404-421`、README:135-147）。pi-ai 侧配置项 `requestImagePixelBudget`(默认 4,194,304px)、`requestImageMaxDimension`(默认 2000)、`requestImageMaxBytes`(默认 1 MiB)、`requestImageBudgetCount`(20)、`maxRequestImageBytes`(20 MiB)、`maxRequestImages`(50)、`imageOffloadCountQuantum`(10)，`input` 声明为 `image` 才会给模型发图，否则 runtime 把图投影成文本占位（`dsh-llm/src/index.ts:1110-1114`、README:90-103）。
  - 生成图展示：工具 `output.render` 返回 `[{type:'text',...},{type:'image',attachment:{attachmentId,mediaType,bytes,width,height,name}}]`；用 `ctx.attachments.saveImage({data,mediaType,name})` 落成 attachment（`@ds/dsh-attachment/src/index.ts:116-186`，`qwen/dsh-qwen-image-generate/src/tools/image.js:144-173,393` 为 0.4 兼容样例）。图片/附件不会自动清理（`dsh-attachment/README.md:118-122`）。
  - 文件落盘：`ctx.get('workingDirectory')?.ensure(exec.agent, exec.signal)` 取会话目录（`@ds/dsh-working-directory/src/index.ts:204-212`），回退 `exec.agent?.session?.header?.cwd` 或 `process.cwd()`（`dsh-qwen-image-generate/src/workspace.js:15-22`）；写入必须限制在会话目录内（防 symlink 逃逸）并自行防重名。
- **内置工具 harness（服务端内置 `web_search`/`code_interpreter` 等）**：0.4 官方包中**未发现**任何服务端内置工具接缝——全仓搜 `code_interpreter` 0 命中，`web_search` 仅出现在本地 `dsh-tool-web` 与 Chat 过程文案；`@ds/dsh-deepseek-llm-api-extensions` 只给 DeepSeek Messages 适配器注册顶层请求字段/header，且明确不接入 pi-ai（`dsh-deepseek-llm-api-extensions/README.md:26-36,47-52`）。**结论**：要在 Chat Completions 下继续使用百炼服务端内置工具（`web_search/code_interpreter/web_extractor/image_search`），只能保留自研 Responses 适配器（旧 `qwen/dsh-qwen-token-plan-full/lib/responses-sse.js`、`lib/content.js`、`lib/harness.js`），或改为本地 `dsh-tool-web` + 百炼 MCP 权益通道（见 §5）。
- **retry/timeout 挂接点**：
  - 适配器在 `providerRetryPolicy(provider)` 返回 `resolveRetryPolicy(config, path)` 结果，注册时被捕获；`@ds/dsh-llm-retry` 作为 `agent/request-finish` waterfall 监听者，在失败步骤上记录持久 `llm/retry`/`llm/retry-started` 事件后重跑该步骤（`@ds/dsh-llm-retry/README.md:28-58,72-86`）。默认 normal 模式 5 次，可重试码 `EMPTY_RESPONSE/INVALID_TOOL_ARGUMENTS/RATE_LIMIT/SERVER/TIMEOUT/TRANSPORT`，退避 500ms→10s、jitter 0.1；`always` 模式无上限；`Retry-After` 在策略界内优先（`dsh-llm/src/retry-policy.ts:15-26,156-201`）。
  - 适配器自身不要再做 SDK 级重试（pi-ai 显式关闭 SDK retries，README:318）。自研适配器的请求超时用 `AbortSignal.any([options.signal, AbortSignal.timeout(ms)])` 并把失败归一为 `TIMEOUT`/`STREAM_CLOSED` 等内置码；`dsh-llm-deepseek` 是 raw `fetch` 不接 proxy（README:216），自研如需代理需自带 fetch。
  - 工具侧超时：`ToolDefinition.timeoutMs` 由 `dsh-tool-call-timeout-policy` 在 `tools/execute` 外层设 `exec.signal` 截止并返回 `TOOL_TIMEOUT`（`dsh-tools/README.md:95,103`；`packages.md:347`）。

### 2.4 0.2 / 0.3 → 0.4 关键差异（LLM 面）

| 项 | 旧（0.2/0.3 时代） | 0.4 | 证据 |
|---|---|---|---|
| 适配器元数据 | 有的自研读 `model.reasoningEfforts`/`rejectedReasoningEfforts` | 只认 `reasoning.efforts`/`defaultEffort`；`prepareCall` 校验 | `dsh-llm/src/types.ts:424-475` |
| 目录刷新 | `ctx.llm.emitAdaptersUpdated()`（旧 token-plan-full 仍带 `?.` 回退） | 公开事件 `ctx.emit('llm/models-updated', provider)` 或 `llm/adapters-updated`；`emitAdaptersUpdated` 源码 private（产物可调，不建议） | `dsh-llm/src/index.ts:357,391-420`；`types.ts:13-31` |
| 错误码 | `new LlmError(msg, anyCode)` | 运行时仍接受任意非空串；TS 只许内置码/`HTTP_<n>`，其他用 `LlmError.fromFailure` | `v0.2.2-alpha.2/llm-error-builtin-codes` |
| 请求用途 | `purpose` 字符串 | 需在 `@deepseek-ai/dsh-llm/types` 上 `declare module` 扩展 `LlmRequestPurposeMap`；普通对话不传 | `dsh-llm/README.md:64`；`v0.4.0-alpha.3/llm-type-map-declarations` |
| 辅助模型 | 标题/时间线各自配置 | 统一 `auxiliary-model` 行（`model` 可 `automatic`/`primary`/`auxiliary`/显式对），标题/时间线/翻译均走它 | `v0.4.0-alpha.1/auxiliary-models` |
| 模型目录/默认模型 Remote | `remote.session.modelCatalog()` 等 | `remote.models.catalog()` / `initializeDefaultModel()` | `v0.2.3-alpha.3/models-remote`；`dsh-api-settings-controller/src/models.ts:116-155` |
| pi-ai 目录 | 1.8/1.9 多次删模型、移 Qwen Token Plan 端点；1.10/1.11 再删 | 固定 1.11.0：Qwen Token Plan 4 路由/20+13 模型、`qwen4-max` 等；默认图尺寸 2000px；OpenRouter 等容量变化 | `v0.2.3-alpha.3/pi-ai-model-catalog`、`v0.2.3-alpha.4/pi-ai-1-9-model-catalog`、`v0.3.0-rc.2/pi-image-dimensions`、`v0.4.0-alpha.1/pi-ai-1-11-model-catalog` |
| 流式/SSE | 旧 `lib/responses-sse.js` 解析自身协议 | 不变（`StreamChunk` 协议稳定）；新增 `toolUpdate` 投影、`fitOutputCap` 自动压输出上限、`replayState` | `dsh-llm/src/index.ts:1105-1133`；README:102,190 |
| 内置工具 harness | 旧 Responses 请求直接带 `tools:[{type:'web_search'}...]` | 官方无接缝，需自研适配器维持 | 全仓检索结果；`dsh-deepseek-llm-api-extensions/README.md:47-52` |

## 3. 凭据与设置（credentials / settings / secrets / Remote）

### 3.1 凭据服务（Host）

`ctx.credentials`（`@ds/dsh-credentials/README.md:46-93`、`src/index.ts`）：

- 引用（`CredentialRef`）：`credentialRef('NAME')`，POSIX 环境变量形状；`resolve(ref)` 逐次读（无跨调用缓存，轮换即刻生效）、`describe(ref)` 返回 `{configured, source?, writable, masked?}`（不含值）、`set(ref, value)`（空串拒绝；stored 值优先于 launch env/项目 `.env`/`$DSH_HOME/.env`，见 `@ds/dsh-base/cordis.patch.yml:125-128`）、`unset(ref)`。环境回退读取用 `resolveCredentialRef(ctx, ref)`/`credentialRefConfigured`；格式校验 `normalizeApiKey(raw)` 返回 `{ok}` 或 `{reason:'empty'|'illegalCharacters'}`（pi-ai 的用法：`@ds/dsh-llm-pi-ai/src/index.ts:175-211`）。
- 记录（`CredentialKey` = `<owner>/<id>`，如 `credentialKey('llm-pi-ai','openai-codex')`）：`readRecord(key)`、`describeRecord(key)`、`listRecords()`、`modifyRecord(key, async current => next)`（唯一写路径；返回 `undefined` 不写；跨进程锁；记录可为空作为“已确认 ambient 认证”）、`deleteRecord(key)`（`dsh-credentials/README.md:65-83`）。
- 事件：`credentials/reference-updated(ref)` 与 `credentials/record-updated(key)`（均被 `dsh-api-remotes` 转发到浏览器：`remote-events.ts:40-41`）。
- 旧 token-plan-full 通过 `ctx.get('credentials')` 调 `resolve/describe/set`（`qwen/dsh-qwen-token-plan-full/lib/apikey.js:49`、`lib/credential-route.js:94`、`lib/console-auth.js:292`），与 0.4 服务契约一致。旧 subscription 把 OAuth 令牌写在自有文件 `~/.dsh/plugins/qwen-subscription/auth.json`（`qwen/dsh-qwen-subscription/lib/constants.js:20-21`）；这在 0.4 仍可运行，但若要接入统一凭据 UI/事件，建议改用 `credentialKey('qwen-subscription', <accountId>)` 的 `modifyRecord/readRecord`（迁移兼容性未验证）。

### 3.2 设置（Host + Remote）

- 设置命名空间 = 某个 profile Loader 行的 `id`（`ui-settings`→`ui-settings`、`llm-pi-ai`、`mcp-manager`、自有行 id）。表单只暴露**声明为 `.volatile()` 的字段**，普通字段仍走 Cordis 配置文件（`@ds/dsh-settings/README.md:33-39,47-50`）。
- 读/写入口：`remote.settings.describe()` → `{ writable, hasDocument, namespaces: [{ ns, schema(JSON), value, base?, user?, applies:'live', secrets, revision, autoGenerate }] }`；写入 `mutate(ns, [{op:'set'|'unset', path, value?}], expectedRevision?)`，或 `update`/`replace`（`@ds/dsh-api-settings-controller/src/index.ts:101-189`；类型 `@ds/dsh-settings/src/types.ts:22-76`）。value 全部脱敏（`role('secret')` 字段只给 presence）。
- 插件后端落配置：`ctx.fiber.entry` + `ctx.get('configEditor').edit(entry, current => ({...current, field:value}))`（`dsh-doc references/configuration.md:3-12`；`@ds/dsh-config-editor` 存在 `edit`）。普通字段编辑会重启插件；`.volatile()` 字段原地更新，通过 `config.field.get()` 读取（pi-ai 的 `ctx.on('loader/volatile-update', ...)` 与 `Config` 的 `.volatile()` 是范例：`@ds/dsh-llm-pi-ai/src/index.ts:128-130,320-326`、`config.ts:402-417`）。
- 设置写并发：带 `expectedRevision` 的 `mutate` 在版本冲突时拒绝并保留草稿；浏览器端可封装用 `ctx.configForms.get(entryId)`（共享镜像/写队列/`set/unset/mutate`），其整页级共享 reader 由 `ui-settings` 持有（`@ds/dsh-client-ui-settings/README.md:34-40,67-73`）。
- 密钥不落配置：配置只有 `apiKeyEnv: NAME`；UI 写密钥只走 `remote.credentials.set`，读只 `describe`（`dsh-credentials/README.md:97-99`、`dsh-client-ui-settings-models/README.md:50-56`）。`${credential:NAME}` 模板仅 `mcp-client`/`mcp-manager` 在 `expandTemplates: true` 时解析（`@ds/dsh-mcp-client/README.md:114`），manager 把模板展开委托给 client（`mcp-manager/README.md:124`）；`dsh-mcp-manager` 行建议带 `inject: [credentials]`（web-app 已如此：`@ds/dsh-web-app/cordis.patch.yml:174-176`）。

### 3.3 浏览器带凭据/设置的专用通道（如需自定义 HTTP 路由）

- 旧 token-plan-full 用 `webServer.register({kind:'prefix', path:'/qwen-token-plan-full', handler})` 自建面板 API 与凭据端点，并在 handler 内做 loopback/Origin 校验（`qwen/dsh-qwen-token-plan-full/index.js:836-956`、`lib/route-guard.js:137-143`）。0.4 的 `webServer.register` **默认 `auth: 'required'`**（需 live Peer 凭据，浏览器 cookie 由 Connection 校验；in-process `resource()` 读取不做 cookie 但 `deny` 返回 403；无授权监听时 `required` 返回 503、`anonymous` 放行）（`@ds/dsh-host-webserver/README.md:59-67`、`src/index.ts:89-150,775-786`）。旧代码未显式带 `auth`，在 0.4 下会变成需要登录 Peer；浏览器已登录用户可正常访问，但若 host 内代码用裸 `fetch('http://127.0.0.1:...')` 自触发（旧 token-plan-full 的 `triggerFeed` loopback POST，`index.js:537-557`）将**没有 cookie 被 503 拒绝**（未验证；迁移建议声明 `auth: 'anonymous'` 并在 handler 内复核 loopback/Origin，或改为直接调用函数而不走 HTTP）。
- 既有 `connection.rpc.handle(channel, handler)` / `connection.fetch.register(route)` 在 0.4 仍存在；`connection.rpc.register` 包的是 `kind:'prefix', auth:'required'` 的路由（`@ds/dsh-client-connection/src/rpc-host.ts:170-210`）。旧 subscription 的 `/qwen-auth` 自定义 RPC 通道与 `/api/qwen-auth.*` 精确 Fetch 路由据此可继续注册；**0.4 官方新增 Remote 时优先 `TypertRemoteService` + `@Remote` 自动生成命名空间，浏览器用 `ctx.remote.<ns>`**。

## 4. UI 注册（Plugins tab、自定义页/面板、slot、状态流、按钮动作、入口）

### 4.1 0.4 的页面骨架与可用 slot（161 个，清单见 `@ds/dsh-cordis-client-runner/src/client/slot-catalog.ts`）

| 目的 | slot / 方式 | 说明与证据 |
|---|---|---|
| Plugins 页一级页签 | `plugins.tab`（list, root） | 位于 Installed 之后的页签（如 `discover`）；`label` 可为 thunk；owner 提供 `install/update/openPage`。`@ds/dsh-client-ui-plugin-market/src/client/index.ts:55-57`、`slot-catalog.ts` `plugins.tab` |
| 插件自己的配置页（在 Plugins 页插件详情内） | `plugins.bundle.config`（keyed, key=**包名**） | 渲染于该 bundle 页面描述与行之间（`view:'page'`）；官方 read-aloud/connector-account 用法：`@ds/dsh-client-ui-read-aloud/src/client/mount.ts:76-78`、`@ds/dsh-client-ui-connector-account/src/client/index.ts:32-33`。旧 token-plan-full 即用此槽，0.4 仍兼容 |
| 浏览器配置/权限扩展 | `plugins.bundle.settings`、`plugins.bundle.activation`、`plugins.row.config`、`plugins.item`、`plugins.item.control`、`plugins.item.preview`、`plugins.detail.section`、`plugins.detail.actions`、`plugins.detail.badge`、`plugins.section.detail`、`plugins.add.actions` | 均在 slot-catalog 中仍在 |
| Settings 导航页 | `settings.section`（list, root；可配 `settings.section.icon` 同 id） | 在 Settings 与 Plugins 页对应 bundle 行均出现（无自有 config 时）；label 用 thunk 跟随语言；渲染经 `settings.section.view` Factory。`@ds/dsh-client-ui-settings/README.md:42-49` |
| Models 页 provider 卡片扩展 | `settings.models.provider-card`（keyed, entryKey=适配器命名空间）；footer `settings.models.footer` | 适用于自研适配器家族或数据展示；`@ds/dsh-client-ui-settings-models/README.md:90-92` |
| 会话头 | `conversation.session.header.actions` / `.utilities` / `.leading` / `.corner` / `.lineage` / `.views.actions`；`conversation.header*` | 均为 list/single，scope=session；`utilities` 右对齐 |
| 输入框/快捷键入口 | `conversation.composer.dock`（session, list）、`conversation.input.left/right/dock/overlay/activity/attachments/model/...`、`conversation.input.model.*`、`conversation.composer.bar` | 旧 token-plan-full 的徽标占位即用 `conversation.input.right/left/dock`（`qwen/dsh-qwen-token-plan-full/lib/client.js:1481-1509`），0.4 全部仍在；`conversation.input.model` 等可做模型面板扩展 |
| 新会话入口 | `sidebar.session.action`（hoc，包裹 New-session 行 children，仅当 Peer 可建会话时渲染）；`conversation.hero.*`（新会话首页） | HOC 必须 `children` 透传（slot-catalog `sidebar.session.action`）；可加“新建会话带 qwen 路由/配额”按钮 |
| 状态栏/底栏/悬浮 | `shell.bottom`（single，全宽底栏，跨 main 导航持久）、`shell.overlay`（list，root 级点击穿透浮层，放全局状态 pill/toast）、`shell.leading`、`shell.quota-notice`、`conversation.input.overlay` | `shell.overlay` 官方定位为“badge/toast/status pill 的加法位”；`shell.bottom` 会占三栏高度，适合状态栏 |
| 左侧栏入口/自定义页 | `sidebar.panellist`（list，全局面板图标）+ `main`（keyed，中央面板，`key` 与 sidebar id 对应，除 `conversation` 外无 Session 绑定）；`sidebar.footer.action`；`sidebar.panellist.actions`；`sidebar.session.row.*`；`sidebar.workspaces.*` | 自定义整页入口的官方组合：`sidebar.panellist` 注册 `{id:'qwen',order,label}` + `main` 注册 `{key:'qwen'}`（slot-catalog `main` 示例）；`sidebar.panellist` 的 id 寻址对应 main panel |
| Session 面板 | `conversation.session.panel.section`（list, session，需 `label`）、`conversation.session.panel.activity.*` | 适合放置“本会话 qwen 用量/权益”section，会随 Session 头部面板开关出现 |
| Chat 行/工具卡片/图片 | `conversation.chat.node`（注册事件定义 + 视图）、`conversation.chat.*`、`tool.call.toolview`（按工具名定制卡片）、`conversation.chat.message.images`、`tool.call.images` | 自定义模型/额度卡片若出现在对话流需走 `uiConversation.events.register()` + `conversation.chat.node`；图片渲染已有通用槽 |
| 通用弹窗/菜单 | `contextMenu.content`、`workspace.toast`、`settings.action`、`settings.header` 等 | 按钮动作可直接调 `ctx.remote.*` 或自定义通道 |

> 完整键清单见 `slot-catalog.ts` 的 161 个 `key:`；本次核对包括 `shell.overlay`、`shell.bottom`、`sidebar.panellist`、`main`、`sidebar.session.action`、`conversation.session.header.utilities`、`plugins.tab`、`plugins.bundle.config`、`settings.section`、`settings.models.provider-card`、`conversation.composer.dock`。

### 4.2 客户端插件写法与 0.4 约束

- `dsh.client` 注入声明与 Cordis 服务注入是两套：`dsh.client.inject` 只排加载顺序（包名），真正运行期服务在 `apply` 返回的 `inject: ['slots','locale','remote','remote:mcpManager','remote:settings','remote:credentials','configForms',...]` 中声明。0.4 官方统一 **冒号键** `remote:<namespace>`（旧 `remote.mcpManager` 点号仍兼容但已被 v0.4.0-alpha.1 标记为后续移除：`docs/upgrade-guide/v0.4.0-alpha.1/cordis-associate-colon/guide.md`；官方示例 `@ds/dsh-client-ui-plugin-market/src/client/index.ts:32`、`@ds/dsh-client-ui-read-aloud/src/client/mount.ts:89`）。
- 注册 slot 的统一形式：`ctx.slots.inject(slotName, () => ctx.slots.register({ name, id?/key?, order?, label?, locale?, inject? }, ComponentOrFactory))`；`inject` 可返回 `{ hooks: { useX: observable } }` 等注入面，组件通过 `useX(selector)` 订阅最小切片（`@ds/dsh-client-modules/README.md:52-54`，read-aloud 示例）。
- **不要** `require('@deepseek-ai/dsh-client-ui-primitives')` 或其他 Harness Client 包；其变动不保通知且会崩槽。样式用 `--dsw-alias-*` 主题 token，不写死颜色；不要操作其他插件 DOM 或向 `document.body` 追加应用（`references/practices.md:31-39`、`ui-plugin.md:9-13`）。
- 官方 `remote` 服务：`ctx.remote.<ns>.<method>()`；命名空间必须在 `inject` 中以 `remote:<ns>` 声明后才保证就绪。`ctx.remote.$on(event, fn)` 订阅转发事件（允许列表 `@ds/dsh-api-remotes/src/remote-events.ts:28-61`，含 `settings/document-updated`、`credentials/reference-updated`、`credentials/record-updated`、`llm/adapters-updated`、`llm/models-updated`、`plugin-manager/changed` 等）；**`mcp-manager/status` 不在转发列表**，需用 `remote.mcpManager.watch(signal)` 流（`@ds/dsh-mcp-manager/src/index.ts:194-219`）。
- 流式 Remote：宿主用 `@Remote({mode:'stream'}) async *watch(signal)`；浏览器可用 `ctx.remote.$stream<Item>({...})`（要求 `interactions=answer` 的页面）或 `await remote.<ns>.watch(new AbortController().signal)` 返回 `RemoteStreamHandle`（可 async-iterate，旧 mcp 客户端的 `consumeStream` 已兼容该形态：`qwen/dsh-qwen-mcp/client.js:119-128`）。
- 按钮动作：纯前端状态直接本地；改变配置/凭据/服务调用走 `ctx.remote.settings.mutate`、`ctx.remote.credentials.set/unset`、`ctx.remote.mcpManager.restart`；同一操作要同时给 agent 用就抽 Host 服务方法，UI 与工具共用（`references/user-actions.md:5-15`）。
- 客户端可用全局服务：`ctx.locale.register(ns, dicts)` / `locale.bind(ns)`（0.4 保留双签名：`@ds/dsh-client-locale/src/client/index.ts:403-404,459-460`）；`ctx.connection.rpc.call('/api', 'qwen-auth.'+endpoint, payload)`（旧 subscription 用法）仍可用（`ClientConnectionRpc.call` 在 `@ds/dsh-client-connection/src/rpc.ts:260-293`）。

### 4.3 现有插件与 0.4 UI 的实证

- `dsh-qwen-image-generate@1.8.0` 自身无 client UI，只注册工具；声明 `engines.dsh: ^0.4.0-rc.1`（`qwen/dsh-qwen-image-generate/package.json`）。
- `dsh-qwen-media@1.2.2` 无 client，仅 Host 注册 skill provider（`index.js` 43-86 行），`engines.dsh: >=0.2.0`。
- `dsh-qwen-subscription@0.3.0`：client.js 用 `inject=['slots','connection']`，`slots.inject('settings.section', () => slots.register({name:'settings.section', id:'qwen', order:91, label:()=>t('nav'), inject:()=>({rpc, locale})}, QwenSection))`（`qwen/dsh-qwen-subscription/lib/client.js:534-574`）。0.4 下 `settings.section` 仍是合法 slot（Settings 导航中显示为“Qwen”页）；其 `inject` 未声明 `remote` 命名空间，RPC 走 `connection.rpc.call('/api',...)`/`/qwen-auth`，需在真实页面验证（**未验证**）。
- `dsh-qwen-mcp@1.2.0`：client.js 注册 `settings.plugins.tab`（`client.js:415-417`）——该槽**自 v0.2.2-rc.3 已删除**（`v0.2.2-rc.3/settings-section-plugins-page/guide.md:10-19`），且包 `@deepseek-ai/dsh-client-ui-settings-plugins` 不存在于 0.4（ASAR 包清单 394 个中无此包；`dsh.client.inject` 引用它会按 `system.ts:423-425` 忽略未知行，但面板不渲染）。迁移：改注册到 `plugins.tab`（id 如 `qwen-mcp`）或 `plugins.bundle.config`（key 用包名）或 `settings.section`；原 `panel` 里用 `remote.settings.describe/mutate`、`remote.credentials.describe/set/unset`、`remote.mcpManager.watch/restart` 的调用签名与 0.4 一致，仅需把 `inject` 中的 `'remote.mcpManager'` 等改为 `'remote:mcpManager'` 等冒号形式。
- `dsh-qwen-token-plan-full@0.7.18`：`plugins.bundle.config`（key=`dsh-qwen-token-plan-full`）+ `conversation.input.right/left/dock` 徽标（`qwen/dsh-qwen-token-plan-full/lib/client.js:1457-1509`、`client.js:21-25` 用 `require('react')`/`require('react-dom')`），这些 slot 0.4 仍存在；但 `engines.dsh: >=0.2.1-rc.5 <0.4.0-0` 使其在 0.4 被拒装。其 `dsh.client.external: ['react-dom']` 在 0.4 仍可工作：`react`、`react/jsx-runtime`、`react-dom`、`react-dom/client`、`@tanstack/react-virtual` 都是 0.4 共享基线表由 `immediately` 行 `@deepseek-ai/dsh-client-ui-react` 提供的模块（`@ds/dsh-client-ui-react/README.md:43-57`；基线规则 `@ds/dsh-client-modules/README.md:61-63`）；`external` 只用于**超出**基线的精确请求，`react-dom` 已属基线，保留属于冗余声明、可删除（未验证重复声明是否报错）。

## 5. 工具与服务端扩展（tools / MCP manager / systemPrompt / skills / slash commands / session 事件 / 后台任务 / 文件与图片）

### 5.1 工具注册与条件可见性

- 注册：`ctx.tools.register(definition)`，**仅 1 个参数**（`@ds/dsh-tools/src/index.ts:162-191`；`ToolDefinition` 见 `src/contracts.ts:57-172`）。字段：`name, description, parameters(JSON Schema 对象或 DSL), output:{schema, render?(args,value), presentationMeta?}, execute(args, exec), isConcurrencySafe?(args), timeoutMs?, guidance?: {section?, text}, host?: 'bound'|'explicit'|'independent', projectContent?/finalizeContent?, presentCall?/presentResult?`。
- 旧 `ctx.tools.register(tool, { when })` 的第二参在 0.4 被忽略（JS 多传参数不报错）；`ctx.tools.definitions()/registered()/resolve()/executable()/schemas()` 不存在（`dsh-tools/src/index.ts` 全文无这些方法）。证据：`v0.2.1-rc.2/conditional-tools/guide.md` 曾引入 `{when}`，`v0.2.3-alpha.2/tool-registry-roots/guide.md:10-29` 明确将其移除，迁移为 `AgentToolRegistry`。
- **0.4 推荐的条件工具**：`const reg = new AgentToolRegistry()`（`@deepseek-ai/dsh-tools/pipeline`），`ctx.tools.include(reg)`，`reg.register(tool)`，随后在 `agent/created`（await）、`session/event`（`model/selection`、`request/header`、`agent-preset/selected`）、`credentials/*` 等变化时 `reg.set(agent, names)`；`get(name, agent)`/`getAll(agent)` 为空即对该 Agent 隐藏，schema/引导/PTC 绑定一致（`@ds/dsh-tool-web/src/readiness.ts:24-74`、`@ds/dsh-tools/src/agent-tools.ts:16-50`）。
- 其它策略：`ctx.tools.guard(exec => {reason}|undefined)` 单调同步拒绝（`dsh-tools/src/index.ts:580-592`；旧 mcp-equity 的 `guardHandler` 在 0.4 仍可用：`exec.name`/`exec.arguments`/`exec.callId`/`exec.agent` 均在 `ToolExecution`，`ToolExecution` 无 `exec.tool`，旧代码已有 `exec?.tool?.name ?? exec?.name` 回退）；`ctx.tools.restrict({allow?,deny?})` 只能用在 agent 作用域 context（`index.ts:267-289`）；`tools/pre-execute`、`tools/execute`、`tools/post-execute`、`tools/result` 事件（`src/events.ts:6-65`）；`ctx.tools.include(registry)` 可注入动态 `{get,getAll}` 视图（旧 media-tools 的 provider 门控走此分支，`qwen/dsh-qwen-token-plan-full/lib/media-tools.js:1313-1349`；但 scope 的 `model.current()` 字段需按 0.4 核验，**未验证**）。
- 工具结果展示：`output.render` 返回 `ContentBlock[]`（`text`/`image` 等）；`presentationMeta(args,value)` 存 UI 卡片元数据；`ToolDefinition.timeoutMs` 由超时策略强制。`dsh-client-ui-tool` 依 `tool.call.toolview` 渲染，不消费 `presentCall/presentResult`（`dsh-tools/README.md:103-105`）。
- `ctx.tools.execute()` 的 `ToolExecution` 字段：`callId, rootCallId, name, schema?, arguments, agent?, toolStep?, parent?, signal, token, definition?, host?`（`contracts.ts:252-340`）。

### 5.2 MCP manager（受管条目、注册与状态流）

- 既有行：`@deepseek-ai/dsh-mcp-manager` 已在 `dsh-web-app/cordis.patch.yml:174-176` 以 `id: mcp-manager`、`inject: [credentials]` 挂载；`config.servers` 为 volatile 字典（`@ds/dsh-mcp-manager/src/index.ts:27-35`），字段见 `README.md:66-76`：`transport ('stdio'|'streamable-http'), command/args/env/cwd, url/headers, enabled(默认 true), startupTimeoutMs(30000), toolCallTimeoutMs?, closeTimeoutMs?, reconnect?, toolLoading('eager'|'on-demand')`。
- 覆盖方式：`- id: mcp-manager` + `config.servers`（**整表替换**；每项需全量重写）；或插入 `@deepseek-ai/dsh-mcp-manager/server` 行（`serverName` + 除 `enabled` 外字段，`disabled: true` 关闭；`README.md:78-118`）；或插件在 `apply` 里 `ctx.mcpManager.register(name, {transport,url,headers,...})`，生命周期与插件一致，`settings` 不可编辑注册条目（`README.md:126-146`、`src/index.ts` 中 `register`）。
- 命名空间冲突：`servers` 条目与 `register` 共用同一 serverName 空间；行与条目重名会失败；`servers` 写入若与运行中的行重名会被拒（`README.md:118,146`）。旧 `dsh-qwen-mcp` 的 `cordis.patch.yml` 直接覆盖 `mcp-manager.config.servers` 为 7 个 `streamable-http` 服务（`qwen/dsh-qwen-mcp/cordis.patch.yml`），在 0.4 结构上可用；但配套的 `qwen-mcp-panel` 行（`id: qwen-mcp-panel`）中 `decisionModelEnabled` 的 `{when}` 条件注册已失效（工具常驻），且其 `systemPrompt.section` 文本回调依赖的 `toolSet` 与 `ctx.tools.definitions` 在 0.4 不存在（见 §6）。
- 状态：`McpManagedServerView { name, configured, status, authorization? }`；`status` = `connecting | connected{toolCount,connectedAt} | reconnecting{attempt,maxAttempts,nextRetryAtMs} | failed(reason: gave-up/reconnect-disabled/unclosed-generation) | closed | waiting-credentials | waiting-authorization`（client，`@ds/dsh-mcp-client/src/types.ts:28-83`）加 manager 的 `disabled | failed(reason:'load') | failed(reason:'cleanup')`（`@ds/dsh-mcp-manager/src/types.ts:14-22`、`src/index.ts:461,471,490`）；事件 `mcp-manager/status(name,status)`（parallel，不转发浏览器）；Remote：`watch(signal)` 流、`restart(name)`、`probe(name, signal)`（`src/index.ts:194-266`）。凭据模板 `${credential:REF}` 缺失时进入 `waiting-credentials`，凭据更新后重试/重连（`README.md:124`、`mcp-client/README.md:114`）。
- 工具命名：`mcp__<serverName>__<rawName>`（`mcp-client/README.md:12,86-88`）；`toolLoading: on-demand` 时只暴露 `mcp__<serverName>__load_tools` + 系统提示目录，按需为 Agent 装载（`mcp-client/README.md:106-109,237-241`）。旧 `mcp-equity` 通过 `manager.register` 挂 7 个权益服务并用 `on-demand`，与 0.4 兼容。

### 5.3 systemPrompt section

- `ctx.systemPrompt.section({ name, order, text: string | ((ctx: AssembleContext) => string), interpolate?: boolean, replacement?, retirement? })`（`@ds/dsh-system-prompt/src/index.ts:66-100,581+`；`AssembleContext = { session?, scope?, signal? }` 在 `src/index.ts:53-63`）。**回调没有 `toolSet`**，也没有 `ctx.tools.definitions`；旧 qwen-mcp 的 routing 段会因 `if (!toolSet) return ''` 永远为空。
- 动态文本可读取 `ctx.tools.get(name, scope)`/`getAll(scope)`（0.4 只返回选中 root 的可见工具；Native root 下是全部可见、PTC root 下只有 `run_code`），或用工具定义自身的 `guidance: { text }`（工具被限制/隐藏时自动不渲染；`dsh-tools/README.md:64`）。系统提示是会话日志派生：节更新/退休以增量写入，名字稳定（`dsh-system-prompt/README.md:58-91`）。
- 其它 prompt 贡献：`ctx.systemPrompt.variable(name, fn)` 与 `{{name}}` 插值；`agent.inject()` 注入按步上下文（记 `agent/inbox/spliced`）；`agent/pre-step`/`agent/request` waterfall 可改写请求（必须 `next()` 并展开 decision 保留 `startsRequestSeries` 等字段），`agent/request-finish` 替代旧 `agent/request-error`（`references/practices.md:14-22`；`v0.3.0-rc.4/agent-request-finish-event`）。

### 5.4 Skills

- `ctx.skills`：`register(skill)`（内存 runtime skill，默认 `modelInvocable/userInvocable` 都 true）或 `registerProvider(control => ({ name, list(options), get(candidate, options) }))`；`list()`/`get()` 合并全局与 scope 层、按 rank 去重（`@ds/dsh-skill/README.md:48-68`、`src/index.ts:65-108,418-488`）。
- Provider 候选字段：`name(kebab), description, whenToUse?, invocation{modelInvocable,userInvocable}, source(字符串，含 'bundled' 等), provider(必须等于 provider 名), rank(number), locator`, 可选 `path`、`resourceBase`；`get` 返回带 `content` 的完整定义（`src/index.ts:742-802`）。旧 `dsh-qwen-media/index.js` 的 `registerProvider` 输出（含 `provider:'qwen-media', source:'bundled', rank:600, resourceBase:{kind:'directory',path}, locator`）与 0.4 校验完全匹配；`get` 返回的 candidate 去掉 rank/locator 后附带 `content` 也符合 `SkillDefinition`。
- 0.4 的 `dsh-skill-filesystem` 提供本地 SKILL.md 发现；模型侧 `dsh-tool-skill` 提供 `skill` 工具加载。skill 的 `userInvocable` 走用户面目录/命令（`dsh-commands`/`dsh-client-ui-skill`）。`dsh-qwen-media` 的 `engines.dsh: >=0.2.0` 通过 0.4 版本检查，且其 `inject=['skills']`、`readFile` 读取包根 SKILL.md 的用法与 0.4 一致。

### 5.5 Slash commands

- `ctx.commands.register({ name(lowercase), description, input?:{hint?, attachments?}, definitionId?, recordInput?, handler: ({agent, rawInput, invocation}) => CommandResult | Promise })`；可选 `@deepseek-ai/dsh-commands/builtin` 的 `definitionId` 与中英文 token（`@ds/dsh-commands/README.md:30-70`、`src/builtin.ts`）。
- `handler` 返回 `{kind:'success'|'error', text?}`；会写 `command/run` 与 `command/done` 日志事件（无 turn 包裹）；每 scope 同名重复抛错；未知命令在适配器处被拒，不会变成模型 prompt（README:48-52,91-93）。用户命令入口由 `dsh-client-ui-commands` 提供（`/` 源与 popup 选择器），`commands/change` 事件被转发浏览器（`remote-events.ts:37`）。

### 5.6 session/event 旁路观察与 session 投影

- 旁路只读观察：`ctx.on('session/event', (session, event) => {...})` 仍是公开事件（旧 token-plan-full 用 `request/context`、`request/header`、`assistant/message` 计数，`qwen/dsh-qwen-token-plan-full/index.js:640-684`）；`assistant/message` 事件里的 `event.data.message.source.provider` 在 0.4 仍可用（消息来源类型声明在 `@deepseek-ai/dsh-llm/types`，见 `v0.4.0-alpha.3/llm-type-map-declarations`）。`session/event` 的回调在事件提交后触发，异常不影响会话。
- **更推荐**：`ctx.sessionProjections.register({...})` 做持久、可 checkpoint 的纯 fold 投影（`apply(state,event)` 纯同步、同引用忽略；`stateVersion`；`wire.view` 可下发到客户端），见 `references/practices.md:24-29` 与 `@ds/dsh-session-projection`；需要每步工具/模型信息可监听 `agent/created` 等。
- 不要 `Session.append()` 新事件类型：未知类型只有信封 `ignorable:true` 才可读，live append 不能设置该标记，会导致 session 无法重开；`appendPluginRecord()` 仅限 DSH 实验包（`references/practices.md:21`）。插件自有数据放到 storage/settings/credentials。
- 可用事件：`agent/created`、`agent/pre-step`、`agent/request`、`agent/request-finish`、`agent/assistant-stream`、`agent/inbox/spliced`、`tools/*`、`credentials/*`、`settings/document-updated`、`llm/*`、`mcp-manager/status`、`session/event` 等（`dsh-tools/src/events.ts`、`dsh-llm/src/types.ts:13-31`、`dsh-credentials/src/types.ts`、`dsh-mcp-manager/src/types.ts`、`dsh-tools/src/index.ts:78-80`）。

### 5.7 后台任务、文件落盘与图片展示

- 后台任务：`ctx.jobs`（`dsh-jobs-local` / `dsh-tool-jobs`：`job_output/job_list/job_kill`，`JobRegistry.detach()` + `'detached'` 事件为 0.4 外部消费者新增要求，见 `v0.4.0-alpha.1/job-registry-detach`）；定时用 `ctx.std.timer`（**0.4 把 `timer` 服务键迁到 `std:timer`，`ctx.timer` 改为 `ctx.std.timer`**，`v0.4.0-alpha.2/cordis-std-timer`；旧 token-plan-full `inject=['llm','timer','credentials']` 且使用 `ctx.interval/ctx.timeout` 在 0.4 不会激活——必须改 `ctx.std.timer` 或 `ctx.inject(['std:timer'],...)`）。`ctx.schedule` 可做 Host 级定时提醒。
- 文件：模型工具一律用 `ctx.fs` 服务面或 `node:fs` 写工作区（写前验证 `workingDirectory.ensure` 根与 symlink 逃逸），`dsh-working-directory-context` 自动向请求注入当前目录（`v0.2.3-alpha.4/working-directory-context-plugin`）。交付文件可用 `present` 工具/`dsh-deliverable-file-references`；工具返回文件路径供 UI/模型读取。
- 图片展示：见 §2.3（`ctx.attachments.saveImage` → `{type:'image',attachment}`；`conversation.chat.message.images`/`tool.call.images` 槽自动渲染）。附件永不自动删除；`readAttachment` 需完整 `ImageAttachmentRef`（`v0.2.1-rc.3/attachment-read-access`）。`dsh-spill-policy` 对大工具输出做 token 预算保留、可回收文本/图片路径（`packages.md:526-531`），媒体工具应尽量返回路径而非内联大载荷。

## 6. 五个项目用到的 API 对照：0.4 不兼容点 / 弃用项 / 替代方案

> 只读核对 `D:\self\code\qwen` 五项目当前工作树（未改任何源项目）。下表每行给出证据；「未验证」表示未在运行中安装执行。

| 项目 | 版本/gate | 用到的旧 API / 配置 | 0.4 结论与替代 |
|---|---|---|---|
| **dsh-qwen-token-plan-full** | 0.7.18；`engines.dsh: >=0.2.1-rc.5 <0.4.0-0`；peer 亦 `<0.4.0-0` | `@deepseek-ai/dsh-llm` 的 `LlmAdapter/LlmError/attributionHeaders/resolveRetryPolicy/RetryPolicySchema`、`llm.registerAdapter/registerConfigurableProviders`、`ctx.emit('llm/models-updated')`；`ctx.tools.register(tool,{when})` 回退、`ctx.tools.include(registry)`；`ctx.mcpManager.register`；`ctx.tools.guard`；`ctx.on('tools/result')`；`ctx.on('session/event')`；`ctx.webServer.register({kind:'prefix',handler})`；`ctx.configEditor.edit`；`ctx.on('credentials/reference-updated')`；`inject=['llm','timer','credentials']`；`ctx.interval/ctx.timeout`；`ctx.get('webServer'/'slots'/'credentials'/'mcpManager'/'tools'/'sessions'/'attachments'/'fs')` | **版本闸门先拒**（实测 `satisfies` false）→ 改 `^0.4.0-rc.1`（并处理 peerDeps；`engines.dsh` 存在时 peer 被忽略，但重装仍可能被 pnpm peer 检查影响，**未验证**）。API 层：`LlmAdapter` 等导出仍在；`llm.registerAdapter/registerConfigurableProviders` 仍在且签名一致；`ctx.emit('llm/models-updated')` 正确；`ctx.llm.emitAdaptersUpdated?.()` 源码 private（产物可调，弃用）；`tools.register` 第二参被忽略（但该处若走 `include` 分支仍可用）；`ctx.tools.guard`、`tools/result`、`session/event`、`configEditor.edit`、`credentials` 均兼容；**`timer` 服务已迁 `std:timer`**，`inject=['llm','timer','credentials']` 在 0.4 不会激活（未验证运行时表现，源码/指南明确）；`ctx.interval/ctx.timeout` 改 `ctx.std.timer`（`setInterval` 等包装见 `v0.2.1-alpha.2/cordis-timer-wrappers`）或自建 timer；`webServer.register` 默认 `required`（见 §3.3）；`@deepseek-ai/dsh-session-query`/`session.store` 等旧会话 API 未在本项目直接使用；旧 `lib/media-tools.js` 的 `include` 注册与 `lib/mcp-equity.js` 的 `manager.register` 结构兼容，但 scope 的 `model.current()` 需核对（未验证）。升级后仍需为 0.4 自测所有工具与设置页（未验证）。 |
| **dsh-qwen-mcp** | 1.2.0；`engines` 仅 `node >=18`，无 `dsh` → 版本闸门放行；`dependencies: @deepseek-ai/schemastery ~3.19`（0.4 装 ~3.21，**未验证**兼容）；`dsh.client.inject` 含已删除包 `@deepseek-ai/dsh-client-ui-settings-plugins` | Host：`ctx.tools.register(tool,{when})`、`ctx.systemPrompt.section({text:({scope,toolSet}) => ...ctx.tools.definitions(...)})`、`ctx.credentials.resolve(CREDENTIAL_REF)`（**直接传字符串**，非 brand；运行时可用但 TS 不符）；patch 覆盖 `mcp-manager.config.servers`，插入 `qwen-mcp-panel`；client：`settings.plugins.tab`、`remote.mcpManager.watch/restart`、`remote.settings.describe/mutate`、`remote.credentials.describe/set/unset`、`remote.$on('credentials/reference-updated')`、`inject:['slots','remote','remote.mcpManager','remote.settings','remote.credentials']` | **可装但多处失效**：① `settings.plugins.tab` 已删 → 面板不显示；改 `plugins.tab`/`plugins.bundle.config`/`settings.section`。② `{when}` 被忽略 → `qwen_decide` 始终注册，`decisionModelEnabled` 开关失效；改 `AgentToolRegistry` + `include` + 按 settings 事件 `set(agent,names)`（或把开关显示为禁用/卸载工具）。③ `systemPrompt` 回调无 `toolSet`、`ctx.tools.definitions` 不存在 → 路由提示段恒为空；改读 `ctx.tools.getAll(scope)`/`get(sc.name, scope)` 或改用 `dsh-tool-web` 的 guidance 模式，并注意 `AssembleContext` 只有 `{session,scope,signal}`。④ `remote.mcpManager/settings/credentials` 点号注入改冒号 `remote:mcpManager` 等（旧点号运行时兼容，指南标明后续移除）。⑤ `credentials.resolve(CREDENTIAL_REF)` 用 `credentialRef(...)` brand 更规范（运行时当前无校验）。⑥ `dsh.client.inject` 里已删包名会被 `system.ts:423-425` 忽略但不报错，应删。⑦ `settings.describe()` 返回对象形状（`{writable,hasDocument,namespaces}`）与旧 `d.readConfigState` 已兼容（`namespaces[].value.servers`）；`mutate(ns, ops)` 不传 `expectedRevision` 合法。⑧ patch `id: mcp-manager` 无 `name` 是合法覆盖（`composition-reference.md:10-13`）。⑨ MCP 7 服务、`${credential:QWEN_MCP_KEY}` 模板在 0.4 manager 中自动开启展开（README:124）。 |
| **dsh-qwen-subscription** | 0.3.0；`engines.dsh: >=0.2.0`（实测通过）；无 `@deepseek-ai` 运行时依赖（鸭子类型 adapter） | `lib/index.js`：`ctx.llm.registerAdapter([provider], guardAdapter(adapter))`、`ctx.emit('llm/models-updated', provider)`、`ctx.inject(['connection'], child => ...)`、`connection.rpc.handle('/qwen-auth', ...)`、`connection.fetch.register(route)`；`lib/adapter.js`：`providerInfo/providerRetryPolicy/imageRequestPricing/imageRequestTarget/listModels/resolveModel/prepareCall/stream` 鸭子类型；`lib/client.js`：`window.__ModuleLoader__.load({id,factory})` + `exports.apply/exports.inject`、`ctx.get('connection').rpc.call('/api','qwen-auth.'+ep,payload)`、`ctx.get('locale').register/bind`、`slots.inject('settings.section', register({id:'qwen',order:91,label:()=>t('nav'),inject:()=>({rpc,locale})}))`；`inject=['llm']`（Host 用 `ctx.inject` 取 connection） | **最兼容**：0.4 仍有 `LlmAdapter` 鸭子面（无 `instanceof`）、`registerAdapter/listModels/prepareCall` 契约一致（其 `modelInfo`（`lib/catalog.js:51-82`）已返回 `{provider,id,name,inputModalities,context:{contextWindow},defaultMaxTokens,reasoning:{efforts,defaultEffort}}`，`constants.js:52-57` 的 `REASONING_EFFORTS` 已是 `{id,name}[]` 形态，与 0.4 `LlmResolvedModelInfo` 契约一致（源码核对））；`ctx.emit('llm/models-updated')` 正确；`connection.rpc.handle` 与 `connection.fetch.register` 在 0.4 存在（`rpc-host.ts:170-210`）且路由 `required`（浏览器有 cookie 可用）；客户端 `connection.rpc` 仍在 `ConnectionHandle`（`dsh-client-connection/src/client/index.ts:154-192`），`rpc.call('/api','qwen-auth.'+ep,payload)` 兼容；`locale.register/bind` 兼容；`settings.section` 仍合法（会在 Settings 导航出现；是否在 Plugins 页同步出现取决于其 bundle 行是否有自有 config，**未验证**）；`ctx.get('connection')` 在 `apply` 同步阶段可能尚未就绪，旧代码保存 `connection`/`rpc` 引用若为空则永远为空，建议 `ctx.inject(['connection'], ...)` 或每次调用 `ctx.get('connection')`（**未验证**）；`settings.section` 的 `inject` 未声明 `remote` 服务，若改用 Remote 需加 `inject: ['slots','locale','remote','remote:settings','remote:credentials']` 等。 |
| **dsh-qwen-image-generate** | 1.8.0；`engines.dsh: ^0.4.0-rc.1`（实测通过）；零运行时 Harness import | `ctx.tools.register({name,description,parameters:{type:'object',properties,required},output:{schema,render},execute,timeoutMs,isConcurrencySafe,presentationMeta})`；`ctx.get('attachments').saveImage({data,mediaType,name})`；`ctx.get('workingDirectory').ensure(exec.agent, exec.signal)`；`exec.signal`、`exec.agent`；`routeAcceptsImages` 用 `exec.agent.session?.requestHeader?.()?.config` 与 `exec.agent.options`；`attach` 图片块 `{type:'image',attachment:{...}}` | 自有 `parameters` 原始 JSON Schema + 原始 `output:{schema:{type:'object'},render}` + `timeoutMs`/`isConcurrencySafe`/`presentationMeta` 均符合 0.4 `ToolDefinition`（`contracts.ts:19-172`）；`tools.register` 单参正确；`saveImage` 在 0.4 存在（`dsh-attachment/src/index.ts:116-186`）；`workingDirectory.ensure` 在 0.4 存在（`dsh-working-directory/src/index.ts:204-212`）。仅 `routeAcceptsImages` 依赖的 `exec.agent.session.requestHeader()`/`agent.options` 字段在 0.4 是否保留**未验证**（失败时 catch 返回 false，只会少发聊天图片块，不影响主流程）；`dsh-attachment` 是否有 `attachmentId` 字段与 `ImageAttachmentRef` 一致（`image.js:155-161`）以 0.4 类型为准（`attachmentId, mediaType, bytes, width, height, name?`，`dsh-llm/src/types.ts:92-102`、`dsh-attachment/src/types.ts`，**已在 0.4 源码核对字段名，运行时未验证**）。 |
| **dsh-qwen-media** | 1.2.2；`engines.dsh: >=0.2.0`（实测通过） | `export const inject=['skills']`；`ctx.skills.registerProvider(control => ({name, list(options), get(candidate, options)}))`；候选 `{name,description,invocation:{modelInvocable:true,userInvocable:true},provider:'qwen-media',source:'bundled',rank:600,resourceBase:{kind:'directory',path},locator}`；`get` 返回去除 rank/locator 加 `content` | **兼容**：0.4 `registerProvider` 签名与候选校验一致（`dsh-skill/src/index.ts:418-450,742-802`）；`SkillSource` 允许 `'bundled'`（`:44`）；`resourceBase` 类型与字段一致；`inject=['skills']` 不变；`control.invalidate()` 仍在 provider control（`:302`）。无 UI、无 LLM 依赖。 |

### 6.1 其它已核实的不兼容/弃用项清单（按 0.4 升级指南）

- `settings.plugins.tab` 与 `@deepseek-ai/dsh-client-ui-settings-plugins`、`@deepseek-ai/dsh-client-ui-settings-plugin-inventory`：v0.2.2-rc.3 删除（`settings-section-plugins-page`）。
- `ctx.tools.register(tool,{when})`、`ctx.tools.definitions()/registered()/schemas()/resolve()/executable()`：v0.2.3-alpha.2 删除（`tool-registry-roots`）；`ctx.tools.setRoot` 存在。
- `timer` 服务键 → `std:timer`；`ctx.timer` → `ctx.std.timer`（v0.4.0-alpha.2 `cordis-std-timer`）。
- `ctx.agentLoop.create()` → `ctx.agents.create()`（v0.4.0-alpha.2 `agent-loop-create`）。
- `ctx.on/once` 第二参布尔 `prepend` → `{prepend:true}`（v0.4.0-alpha.1 `cordis-event-options`）；关联服务键点号→冒号（`cordis-associate-colon`）。
- 自定义上下文 `declare module '@deepseek-ai/dsh-llm'` 的映射表扩展 → 改 `@deepseek-ai/dsh-llm/types`（v0.4.0-alpha.3 `llm-type-map-declarations`，类型层）。
- `agent/request-error` → `agent/request-finish` 并检查 finish reason（v0.3.0-rc.4）。
- `ctx.emit()` 现在隔离监听器错误、聚合为 `AggregateError` 抛出；监听器若在派发中被注销则不再运行（v0.2.3-alpha.3 `cordis-emit-error-isolation`、`cordis-listener-removal-snapshot`）。
- `dsh-tool-office`→`dsh-tool-document`（`document_*`）；`tool-exec-host`→`exec-host-policy`；`workflow`/Ralph 工具移除；`@deepseek-ai/dsh-client-ui-rewind` 移除；`session.fork` 不再接受 `origin`（`v0.3.0-rc.2`）；`session/page` 移除改 `session/events`（`v0.3.0-rc.3`）；`session/search` 一元端点改 `session/searchStream`（v0.4.0-alpha.2）；`session.title` 等辅助模型配置迁 `auxiliary-model`（v0.4.0-alpha.1）。
- 模型目录：pi-ai 1.8/1.9/1.10/1.11 多次删模型、调容量、换 Qwen Token Plan 端点；依赖模型 ID 的配置需按 0.4 目录重核（`v0.2.3-alpha.3/pi-ai-model-catalog`、`v0.2.3-alpha.4/pi-ai-1-9-model-catalog`、`v0.3.0-rc.2/pi-ai-1-10-model-catalog`、`v0.4.0-alpha.1/pi-ai-1-11-model-catalog`）。
- `dsh-client-ui-theme`/`ui-chat` 等设置字段走 `.volatile()`，若旧插件直接改 profile `cordis.patch.yml` 要改 `configEditor.edit`。
- `ctx.emit`/`ctx.on` 服务注入：`export const inject` 缺服务时插件不会激活（v0.2 起硬规则），可选依赖用 `ctx.inject([...], child => ...)` 或 `ctx.get(name)`（`dsh-doc references/plugin-development.md` 案例、旧 image-generate `ctx.get` 风格）。

## 7. 安装、验证、测试与发布约束

- **版本与引擎**：`@deepseek-ai/dsh` 声明 `engines.node = ^24.22.3 || >=26.13.1`（`@ds/dsh/package.json`），插件 `engines.node` 建议同范围；`engines.dsh` 取 `^0.4.0-rc.1`（若后续兼容 0.5 可用 `>=0.4.0-rc.1 <0.6.0-0` 之类，但只在实测过的情况下放宽）。
- **安装路径**：`plugin_manager` 工具 `action: install_bundle`（`target`=本地包绝对目录）或 Web 侧 **Plugins → Add plugin**；不要手改 profile 的 `package.json`/`cordis.patch.yml`。`plugin_manager` 在 `danger-full-access` 或审批下可用；安装执行包管理（pnpm）与构建脚本审批（`approvedBuilds` 仅在用户明确同意 `pendingBuilds` 后传）；`installBundle` 前对本地路径读 manifest 做兼容检查，失败回滚 `package.json`/`pnpm-lock.yaml`（`@ds/dsh-plugin-manager/README.md:31-33,72-87`）。
- **验证目标**：`application` 与 `warnings` 判定是否生效，不以日志/进程/页面 boot payload 为准；`failed` 需诊断，`overridden` 表示更高层 patch 覆盖，`restart-required` 表示未生效。安装/启用后打开 **Plugins** 确认 bundle 标题/详情/图标与行状态；有 `cordis_inspect` 时可查 `Config` provider 与客户端 `Slots.listSubTree` 验证注册。
- **热重载**：Base 在 launcher 提供 `profileContext` 时默认启用 HMR（`root: []` 仅配置监听）；`hmr` 可配置 `root:['.']` 监视源码模块。Plugin Manager 操作/配置重载走同一重排队列；profile 目录下（`node_modules` 与 linked 目标）文件变化在下次 profile 重排时替换插件，不需重启；替换失败会停旧插件并报 `failed`；`package.json` 单独变更不被 HMR 监听（`@ds/dsh-hmr/README.md:27-49,108-118`）。Web 客户端 `client.js` 变更经 Client HMR 下发打开页面；Host 重启后页面按 release 校验，只有同 release 才替换模块（`dsh-client-modules/README.md:45-67`）。**Headless/SDK/ACP bundle 在 YAML 里禁用 HMR**（`@ds/dsh-headless/cordis.patch.yml:39-40`），这些组合需要重启生效；无 HMR 时保存变更返回 `restart-required`。
- **Profile lock/写锁**：Plugin Manager 的 profile 写操作串行，等待 `lockWaitMs`（默认 120000ms）；配置编辑经 ConfigEditor 按 revision 校验，拒绝覆盖被更高层/overlay 固定的字段（`dsh-plugin-manager/README.md:99,130`、`references/configuration.md:3-12`）。
- **Headless 兼容**：`dsh-headless` 禁用 `hmr`、`credentials`、`authorization`、`deepseek-account`（`cordis.patch.yml:39-50`），凭据从 launch env / cwd `.env` / `$DSH_HOME/.env` 读，没有 `settings`（base 的 `settings` 行在无 `profileContext` 时禁用：`@ds/dsh-base/cordis.patch.yml:121-123`）、`webServer`、`slots`、`client`。插件必须把 `credentials`、`settings`、`webServer`、`slots`/`client` 当可选依赖（`ctx.inject`/`ctx.get`），provider 的 `apiKeyEnv` 解析在 credentials 缺失时回退 `ctx.get('launchEnvironment')`/env；Host 代码不得在 `apply` 顶层直接调用 `ctx.settings`/`ctx.webServer`/`ctx.credentials`（否则 headless 不激活）。`@ds/dsh-base` 是否挂载 `dsh-skill`/`dsh-commands` 需按头less profile 实测（本次未逐一核对 headless 完整组合，**未验证**）。
- **Execution host（实验性）**：`dsh-exec-host` + `dsh-fs-exec-host` 把工具文件/进程操作放到执行主机；工具定义可声明 `host:'bound'|'explicit'|'independent'`，`'bound'` 会经 `ctx.tools.setHosts(registry)` 解析目标并在 `exec.host` 提供 `{id,cwd}`；调用目标主机但工具未声明 `'bound'` 会在策略前 `HOST_UNSUPPORTED`（`@ds/dsh-tools/README.md:99-101`、`@ds/dsh-exec-host/README.md:12,41-63`）。all-in 的媒体/文件工具若只在本地执行，应声明 `'independent'`（不随执行主机）或 `'bound'` 并读取 `exec.host.cwd`；当前 `qwen_image_generate` 未声明 `host`，默认按 `'independent'` 还是 `'bound'` 取决于定义缺省（`ToolDefinition.host` 可选，`dsh-tools/src/index.ts` 的 `resolveHost` 默认行为**未验证**；在只连本地主机时无影响）。
- **测试与验证建议**：纯函数/工具用 `node --test` 或仓库自带测试脚本；安装后真实跑：① 新会话选到 qwen 模型并能流式回复；② `llm/models-updated` 后选择器刷新；③ Plugins 页图标/详情/设置页；④ 设置页读写 `apiKeyEnv`（仅通过 credentials Remote，不落 `cordis.patch.yml`）；⑤ MCP 面板开关/重启/状态流；⑥ 工具出现在模型声明中且条件不满足时消失；⑦ headless 启动不因缺 `webServer`/`settings`/`credentials` 崩溃；⑧ 重启后 HMR/配置恢复。

## 8. 对一站式 all-in 插件的架构建议

### 8.1 能否单 bundle 合并 provider + client + skill + mcp manager 配置？

**可以，但是「一个 bundle 包 + 多行 + 模块化文件」，不是「一个入口函数包办所有」**。理由与证据：

1. 一个 bundle 的 `cordis.patch.yml` 可 `insert` 多行（自有入口行、`@deepseek-ai/dsh-mcp-manager/server` 行、可选 `@deepseek-ai/dsh-llm-pi-ai/provider` 行、`@deepseek-ai/dsh-skill-filesystem` 配置行）并覆盖既有行（`mcp-manager` 的 `config`）；每行可独立启用/禁用/配置，优先级与覆盖语义由 Loader 处理（`composition-reference.md:5-20`）。
2. 一个包只有一个 `dsh.client` 与一个 `./client`，且**同包只能有一个 active Loader 行**（否则 client-modules 报多源错误）。所以 client UI 只能由那个自有入口行的包名承载；其他行用子路径行（如 `@deepseek-ai/dsh-llm-pi-ai/provider`、`@deepseek-ai/dsh-mcp-manager/server`）不受此限（`client-modules/src/index.ts:819-846,1021-1034`）。
3. 自有入口 `index.js` 可按 `inject` 可选服务做组合：`ctx.inject(['llm'], ...)` 注册自研/配置 provider；`ctx.inject(['tools'], ...)` 注册工具；`ctx.inject(['mcpManager'], ...)` 注册权益 MCP；`ctx.inject(['skills'], ...)` 注册内置 skill；`ctx.inject(['systemPrompt'], ...)` 加 prompt section；`ctx.inject(['commands'], ...)` 加 slash command；`ctx.inject(['settings'], ...)` 禁用自动表单并读 Config。不要在一个 `inject` 数组里把全部服务设为硬依赖，否则 headless/精简 profile 下整插件不激活。
4. **不要把 MCP `servers` 硬编码进自有代码**：最优是「patch 里给出默认 `mcp-manager.servers`（或 `mcp-manager/server` 行），同时暴露设置页让用户开关/改 key；运行期用 `ctx.mcpManager.register` 仅用于无法由配置表达的动态权益服务」。注意覆盖 `mcp-manager.config.servers` 的整表替换特性：如果用户的 profile 或其它插件也写过 servers，整表覆盖会丢别人的条目——更安全的是每个服务一条 `@deepseek-ai/dsh-mcp-manager/server` 行（按 serverName 幂等，`disabled: true` 可关闭），并把用户可编辑项放 `settings`/`credentials`（README:78-118）。
5. **provider 首选方案**：直接依赖 0.4 内置 `@deepseek-ai/dsh-llm-pi-ai` 的 Qwen Token Plan 4 路由（配置 profile 即可，无需自写适配器），all-in 插件只负责：写入/合并 `llm-pi-ai.providers` 的 qwen 路由 profile（经 `configEditor.edit` 或指导用户在 Models 页配置，不要覆盖用户已有 `providers` 全字典——`llm-pi-ai` 的 `providers` 是整字典，覆盖会丢其它 provider；优先 `@deepseek-ai/dsh-llm-pi-ai/provider` 独立行，只增这一条路由）；提供 Qwen 思考档位/图片能力的 UI 提示与校验。**若必须保留 Responses 服务端内置工具（`web_search/code_interpreter`）**，则自写适配器（可基于旧 token-plan-full 的 `lib/adapter.js`+`responses-sse.js`+`chat.js` 拆分）注册为独立路由（如 `qwen-token-plan` 之外的全新 provider id，避免与内置 pi-ai 路由冲突：`DUPLICATE_ADAPTER` 会拒绝同 id；内置已占用 `qwen-token-plan*` 四个 id，请用 `qwen-token-plan-allin` 等）。
6. **符号与冲突**：`provider id` 不能与 `deepseek-official/deepseek-account/qwen-token-plan*` 冲突；`mcp serverName` 不能与已有 servers 冲突（如旧 qwen-mcp 的 `qwen-search` 等）；tools 名全局按 root 解析，同名冲突会 `INVALID_TOOL_COMPOSITION`；slot 的 `id`/`key` 用自有前缀避免替代内置（`shell.overlay` 用新 id 即加法；`plugins.bundle.config` 固定用包名 key）；不要在 `systemPrompt` 里复制工具说明或与 `dsh-tool-web` 的 guidance 重复（`references/practices.md:10-22`、`tool-design.md`）。

### 8.2 建议的模块划分

```text
qwen-all-in/
  package.json           # dsh.bundle.patch, dsh.client, exports(./, ./client, ./locale/*.json, ./icon), engines.dsh ^0.4.0-rc.1, icon, files
  cordis.patch.yml       # 1 个自有入口行 + 若干 mcp-manager/server 行 + （可选）llm-pi-ai/provider 行；不覆盖 mcp-manager 整表
  index.js               # Host 组合根：按 inject 可选地调用各模块，全部资源走 ctx.effect/ctx.on
  lib/
    config.js            # Schemastery Config：apiKeyEnv(role credential-ref).volatile()、bailianKeyEnv、mcp 开关、catalog 刷新、代理、超时/retryPolicy 等
    llm-adapter.js       # 仅当保留自研 Responses/Chat/内置工具时：LlmAdapter 子类（stream/prepareCall/listModels/resolveModel/providerRetryPolicy）
    catalog.js           # 动态目录：/models 拉取、能力探测、缓存、变更后 ctx.emit('llm/models-updated', provider)
    credentials.js       # 封装 ctx.credentials.resolve/set/modifyRecord + credentialRef；只存引用
    mcp.js               # 权益 MCP：ctx.mcpManager.register(name, entry) / 状态订阅 / guard 额度拦截 / tools/result 观察
    media-tools.js       # image/speech/video 工具：define 自 ctx.tools + AgentToolRegistry 条件可见；产物写会话目录 + attachments.saveImage
    routing.js           # systemPrompt.section（不要依赖 toolSet；读 ctx.tools.get/getAll(scope)）+ slash command
    session-observer.js  # 轻量只读旁路（session/event）或更好的 sessionProjections 投影：本周期用量计数
    settings.js          # 后端 settings/configEditor 读写桥（可选）
  client.js              # Host+Web Client：plugins.bundle.config 配置卡 + 状态徽标/浮层 + 按钮动作，统一 ctx.remote.*（冒号服务注入）
  locale/en.json, zh.json# meta.title/description/detail + 客户端文案
  docs/DETAIL.md, icon.svg
  skill/SKILL.md (或根 SKILL.md + ctx.skills.registerProvider)
```

### 8.3 热重载与状态一致性

- 所有注册返回 disposer 并 `ctx.effect`/`ctx.on` 包裹；`AgentToolRegistry` 的 per-agent 状态在插件卸载时随 include disposer 释放，`agent.ctx` 上的注册需在插件侧也保存 disposer（`references/practices.md:6-8,19`）。
- 目录/状态缓存可放内存（进程内），但 durable 状态（授权记录、计数）必须来自 credential record 或 session projection/log；不要用 `Session.append()` 自定义事件类型（会坏重开）。
- 配置热更新：顶层字段 `.volatile()`（原地更新，`config.field.get()` 读取）或监听 `loader/volatile-update` 重建注册（pi-ai 范式：`@ds/dsh-llm-pi-ai/src/index.ts:320-326`）；一般字段修改会重启插件，所以 `apply` 要能被重复调用且幂等。
- 客户端 `client.js` 改动经 HMR 热替换；Host 重载后客户端重连刷图；旧页面与新 release 不同不会替换模块，只能刷新页面（`dsh-client-modules/README.md:56-63`）。
- 图标、locale、`docs/DETAIL.md` 在未激活时读取，改动后需重装/重排（Plugin Manager 重新读取）并验证。

### 8.4 冲突与风险清单

1. **版本**：旧 token-plan-full 的 `engines.dsh` 直接拒装；若把范围放宽到 `^0.4.0-rc.1` 则要同时适配 API 与 `timer` 注入。`dsh-qwen-mcp` 无 `engines.dsh` 与 DSH peer，会被放行——若复用其代码需自行加范围（`>=0.4.0-rc.1 <0.5.0-0`）并在用户处显示 0.4 不兼容诊断。
2. **provider id 冲突**：内置 `qwen-token-plan*` 四条路由已存在；自研路由必须换 id 或只做配置层（不注册 adapter）。同一 `provider` 两条 adapter 注册抛 `DUPLICATE_ADAPTER`，`registerConfigurableProviders` 重名抛 `DUPLICATE_DIRECTORY`。
3. **MCP serverName 冲突**：`mcp-manager` 的 servers/行/注册三者共享命名空间（`README.md:118,146`）；覆盖整表 servers 会丢其他插件条目；旧 qwen-mcp 的 7 个名字要保留给兼容迁移。
4. **工具名冲突**：`ctx.tools` 同一 scope 下同名两定义使该 Agent 的 `getAll` 抛 `INVALID_TOOL_COMPOSITION`；`mcp__*` 前缀由 serverName 决定，不要手工建同名前缀工具。
5. **凭据泄漏**：`role('secret')` 从 settings 视图脱敏；密钥只写 credentials；`${credential:REF}` 只在 MCP 传输串展开；日志/错误信息不得带出解析后的值（mcp-client 已做 `[redacted]`，自有 HTTP 工具需自屏蔽）。
6. **Headless/无 UI**：`slots`、`remote`、`settings`、`webServer`、`credentials` 都可能缺失；可选服务必须 `ctx.inject`/`ctx.get` 守卫；`webServer` 路由默认 `auth:'required'` 对无 cookie 的 host 内自调用会 503；`timer` 服务键已改 `std:timer`。
7. **`systemPrompt` 与工具声明解耦**：section 回调拿不到 `toolSet`；工具引导优先 `guidance`；PTC 模式下 `ctx.tools.get()` 仅见 `run_code`，动态可见性应统一用 `AgentToolRegistry`。
8. **服务端内置工具**：0.4 官方不提供接缝；若把内置工具失败降级到本地 `web_search/web_fetch`，应在 systemPrompt 中明确优先级并处理 `mcp__*` 与内置同名能力互斥（旧 token-plan-full 的 `filterMcpShadowedBuiltins` 逻辑仍需要；额度/权益耗尽时摘除内置工具声明并回退）。

## 9. 未验证清单（明确不能确认的项）

1. 五个旧项目**实际安装并在 0.4 运行**的结果（本次只读，未安装、未改 profile、未启动插件）。
2. 旧 `dsh-qwen-token-plan-full` 仅把 `engines.dsh` 改到 `^0.4.0-rc.1` 后的真实失败点/兼容程度（特别是 `inject=['llm','timer','credentials']`、`ctx.interval/ctx.timeout`、`webServer` 路由自触发、`configEditor` 在 HMR 事务中的嵌套限制等）。
3. `@deepseek-ai/schemastery` `~3.19`（旧 mcp 依赖）与 0.4 的 `~3.21` 混用风险；旧 `dsh-qwen-mcp` 在 profile 安装时 pnpm peer 解析结果。
4. `dsh-qwen-subscription` 的 `modelInfo` 已按源码核对为符合 0.4 的 `reasoning.efforts` 契约；仍**未验证**的是：其 client 在 0.4 `settings.section` 上的真实渲染、`ctx.get('connection')` 在 `apply` 同步阶段是否已就绪，以及 `/qwen-auth` 自定义通道在浏览器端到端可用性。
5. `dsh-qwen-image-generate` 的 `routeAcceptsImages` 依赖的 `exec.agent.session.requestHeader()`/`agent.options` 在 0.4 是否存在；其 `output.render` 图片块在 0.4 页面中的实际显示。
6. `dsh-qwen-mcp` 的 `systemPrompt` 段在 0.4 恒为空（源码推导，未运行确认）；`qwen_decide` 的 `{when}` 失效后是否影响其它逻辑；`mcpManager.watch` 在 0.4 `ClientStreamHandle`/`RemoteStreamHandle` 上的实际迭代（旧 `consumeStream` 兼容性未运行验证）。
7. `dsh-opencode-go@0.7.15` 在当前 profile 已启用且版本范围覆盖 0.4（已读 package.json），但它是压缩产物、未反编译验证其内部 API；仅证明 0.4 存在可用的第三方 provider+UI 形态。
8. `settings.plugins.tab` 之外的旧组件/类名（如 `dsh-client-ui-settings-plugins`）在运行时是否还有别的引用；`dsh.client.inject` 指向不存在包只被 `system.ts` 忽略（已读源码），是否产生构建/诊断警告未实测。
9. `webServer` 路由 `auth:'required'` 下浏览器页内 `fetch('/qwen-token-plan-full/status')`（带 cookie）是否自动通过 Connection 鉴权（按源码应通过，未实测）；旧 token-plan-full 的 loopback 自触发 `feed` 是否会被 503 拒绝（源码推断会，未实测）。
10. `dsh-attachment` 的 `ImageAttachmentRef` 与旧 image-generate 的 `attachmentId/attachmentBytes` 字段是否完全一致（0.4 类型按 `types.ts` 核对，未真跑 saveImage）；`shell.overlay`/`shell.bottom`/`sidebar.panellist`+`main` 在 0.4 页面中的实际布局效果（仅读 slot-catalog 与源码，未用浏览器验证）。
11. `exec-host` 下未声明 `host` 的工具默认语义（`ToolDefinition.host` 省略时，是否按 `'bound'` 还是 `'independent'` 处理，本次未在 `dsh-tools` 源码逐行确认）及媒体文件写入远程执行主机时的路径映射。
12. 旧 `dsh-qwen-token-plan-full` 的同一 bundle 内多行/patch 与 `mcp-manager` 覆盖是否会在用户已有 `mcp-manager` 配置时产生整表丢失（源码语义已明，实际用户配置未测）。

## 10. 关键证据索引（源码/文档路径速查）

- Bundle/patch/插件规范：`@ds/dsh-agent-preset/skills/dsh-doc/references/host-plugin.md`、`ui-plugin.md`、`composition-reference.md`、`plugin-development.md`、`dsh-version.md`、`plugin-details.md`；模板 `templates/decoration/`、`templates/mcp/`；`@ds/dsh-package-manifest/src/types.ts:1-100`、`@ds/dsh-app-boot/src/plugin-compatibility.ts:51-102`、`bundle-platform.ts:27-35`。
- 客户端模块：`@ds/dsh-client-modules/README.md:32-67`、`src/protocol.ts:61-90,196-217`、`src/boot-graph.ts:19-99`、`src/index.ts:819-846,1001-1034`、`src/client/system.ts:405-428,689-715`。
- LLM：`@ds/dsh-llm/README.md:26-103`、`src/index.ts:158-538,549-778,963-1198`、`src/types.ts:13-31,239-475,506-623`、`src/error.ts:17-164`、`src/retry-policy.ts:15-201`、`src/attribution.ts:60-90`；pi-ai：`@ds/dsh-llm-pi-ai/README.md:36-166,288-323`、`src/index.ts:93-343`、`src/config.ts:343-420`、`src/provider-data.generated.ts:38-41`；pi-ai 安装包：`node_modules/@earendil-works/pi-ai/dist/providers/qwen-token-plan*.js`、`dist/providers/data/qwen-token-plan*.json`。
- 凭据/设置：`@ds/dsh-credentials/README.md:46-99`、`src/index.ts`；`@ds/dsh-settings/README.md:26-50`、`src/types.ts:9-76`；`@ds/dsh-api-settings-controller/src/index.ts:77-217`、`src/credentials.ts:68-119`、`src/models.ts:116-155`；`@ds/dsh-llm-pi-ai/src/index.ts:175-211`；`@ds/dsh-base/cordis.patch.yml:121-152`；`@ds/dsh-web-app/cordis.patch.yml:159-180`；`@ds/dsh-client-ui-settings-models/src/client/store.ts:73-109,360-399`、`README.md:50-92,162-163`。
- UI/slots：`@ds/dsh-cordis-client-runner/src/client/slot-catalog.ts`（161 slot 的 summary/doc/registerOptions/example/source）；`@ds/dsh-client-ui-settings/README.md:42-49`；`@ds/dsh-client-ui-settings-models/README.md:90-92`；`@ds/dsh-client-ui-plugin-manager/README.md:34-58`；`@ds/dsh-client-ui-plugin-market/src/client/index.ts:55-57`；`@ds/dsh-client-ui-read-aloud/src/client/mount.ts:56-78`；`@ds/dsh-client-ui-conversation/src/client/contract/slots.ts`。
- tools/MCP/systemPrompt/skills/commands：`@ds/dsh-tools/README.md:34-105`、`src/contracts.ts:19-172,252-340`、`src/index.ts:162-592`、`src/agent-tools.ts:16-50`、`src/events.ts:6-65`；`@ds/dsh-tool-web/src/readiness.ts:24-74`；`@ds/dsh-mcp-manager/README.md:28-167`、`src/index.ts:27-55,180-320,450-646`、`src/types.ts:14-34`、`@ds/dsh-mcp-client/README.md:12,58-76,106-114,237-241`；`@ds/dsh-commands/README.md:30-93`；`@ds/dsh-skill/README.md:26-68`、`src/index.ts:55-108,418-488,742-802`；`@ds/dsh-system-prompt/README.md:26-110`、`src/index.ts:36-100,533-600`；`@ds/dsh-attachment/README.md:28-121`、`src/index.ts:116-186`；`@ds/dsh-working-directory/README.md:24-42`、`src/index.ts:204-212`。
- 安装/热重载/headless：`@ds/dsh-plugin-manager/README.md:29-99,123-146`；`@ds/dsh-hmr/README.md:25-49,104-122`；`@ds/dsh-headless/README.md:28-70`、`cordis.patch.yml:39-50`；`@ds/dsh-base/cordis.patch.yml:121-123`；`@ds/dsh-web-app/cordis.patch.yml:174-176`。
- 升级指南（`@ds/dsh/docs/upgrade-guide/`）：`README.md` 索引（v0.4.0-alpha.3 至 v0.1.7-rc.2）；本文重点引用：`v0.4.0-alpha.2/cordis-std-timer`、`v0.4.0-alpha.2/agent-loop-create`、`v0.4.0-alpha.1/cordis-associate-colon`、`v0.4.0-alpha.1/cordis-event-options`、`v0.4.0-alpha.1/auxiliary-models`、`v0.4.0-alpha.3/llm-type-map-declarations`、`v0.3.0-rc.4/agent-request-finish-event`、`v0.2.3-alpha.2/tool-registry-roots`、`v0.2.1-rc.2/conditional-tools`、`v0.2.2-rc.3/settings-section-plugins-page`、`v0.2.3-alpha.3/models-remote`、`v0.2.2-alpha.2/llm-error-builtin-codes`、`v0.2.1-alpha.3/plugin-engines-dsh`、`v0.2.2-alpha.2/llm-request-purpose-declarations`、`v0.2.3-alpha.3/pi-ai-model-catalog`、`v0.2.3-alpha.4/pi-ai-1-9-model-catalog`。
- 旧项目对照：`qwen/dsh-qwen-token-plan-full/{package.json,index.js,cordis.patch.yml,lib/adapter.js,lib/harness.js,lib/media-tools.js,lib/mcp-equity.js,lib/client.js}`；`qwen/dsh-qwen-mcp/{package.json,index.js,client.js,cordis.patch.yml}`；`qwen/dsh-qwen-subscription/{package.json,lib/index.js,lib/adapter.js,lib/rpc.js,lib/client.js,lib/catalog.js}`；`qwen/dsh-qwen-image-generate/{package.json,index.js,src/tools/image.js,src/workspace.js,cordis.patch.yml}`；`qwen/dsh-qwen-media/{package.json,index.js,cordis.patch.yml,SKILL.md}`。
