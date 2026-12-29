# 千问 Token Plan 一站式 DSH 插件 · 方案（历史存档）

> 状态：**历史设计提案（已实施，以下为实施前存档）**。调研日期：2026-12-29。基线环境：作者本机 DSH `0.4.0-rc.1`（desktop profile）。
> 最终交付的包名为 **`@dsh-gis/dsh-qwen-token-plan-allin`**（旧称 `dsh-qwen-token-plan-all-in`，仅保留在本存档正文中），仓库：<https://github.com/znlgis/dsh-qwen-token-plan-allin>；当前实现与验证状态见 [`README.md`](../README.md) 与 [`IMPLEMENTATION-STATUS.md`](IMPLEMENTATION-STATUS.md)。
> 调研证据：[官方文档审计](research/docs.md) · [五项目源码审计](research/projects.md) · [DSH 0.4 扩展点调研](research/dsh-ext.md)。

## 0. 一页摘要

- **产品形态**：一个 bundle、一个 npm 包、一套凭据与一个控制面板，覆盖 Token Plan 的模型 / 视觉 / 内置工具 / 决策模型 / 图像 / 视频 / TTS / ASR / 实时语音，以及个人版 Standard/Pro 的 Harness 权益 MCP。名字暂定 **千问 Token Plan 全能版**（包名 `dsh-qwen-token-plan-all-in`，provider id `qwen-token-plan-allin`）。
- **技术路线**：以 DSH `0.4.0-rc.1` 原生契约为准重写集成层，**以 `dsh-qwen-image-generate@1.8.0` 为媒体工具基座与质量基线**，**从 `dsh-qwen-token-plan-full@0.7.18` 移植**双协议 provider、动态目录、两层额度/预算、控制台鉴权、MCP 权益路由与安全模块（MIT 许可、注明来源），**吸收 `dsh-qwen-media` 的模型卡与提示词知识**、`dsh-qwen-mcp` 的 One Key MCP 配置与服务清单。**不直接启用旧插件、不整包套壳**。
- **两套 Key、两套账、一条自动路由**：`sk-sp-` → 模型/媒体 Credits；`sk-ws-`（旧 `sk-`）→ Harness 权益 MCP（独立计量、不占 Credits）。默认 **Harness 免费额度优先、用尽即停**；88 折按量超额与无免费额度的平台服务（RAG / Memory / Managed Agent / 沙箱）**默认关闭、显式开启并受预算约束**。Token Plan Credits 本身用尽会被上游阻断、不会自动转按量。
- **明确的非目标**：qwen.ai 消费者 OAuth 订阅（`dsh-qwen-subscription`）是另一套账号与计费，**不并入 Token Plan 的额度与面板**；团队管理后台（席位/SSO/购买/退订）、Embedding/Rerank、OCR 专项、音乐/3D、实时 ASR/TTS、语音克隆，以及任何后台自动化/批量调用，均不在“all-in”范围内。
- **先验证、后承诺**：官方文档存在多处矛盾（TTS/ASR 端点、音色、`7 个 MCP 服务` vs `8+4 权益`、新域 Responses 路径等）。**Phase 0 用零/低成本探针实测**，不通的能力降级为 Chat + 本地工具/MCP 或明确标注不可用，绝不按文档猜测硬写死。
- **执行前提**：本方案确认后再实施；实机联调需要你把 `sk-sp-`（及可选 `sk-ws-`）存入 DSH 凭据库（**不要发在聊天里**）。

## 1. 目标、边界与原则

### 1.1 “Token Plan 全功能”的官方边界

| 属于 Token Plan / Harness 权益 | 说明 | 凭证 | 计费 |
|---|---|---|---|
| 文本 / 推理 / 视觉 / `auto` 模型 | 千问、万相、DeepSeek、智谱、Kimi、MiniMax、HappyHorse 等；个人/团队模型集合不同 | `sk-sp-` | Credits |
| 模型内置工具（Responses API） | `web_search`、`web_search_image`、`image_search`、`web_extractor`、`code_interpreter` | `sk-sp-` | Credits |
| 决策模型 | `decision-model`（原 `decision-model-preview`），`/systemone`，choice/score/noul，支持图片输入 | `sk-sp-` | Credits |
| 图像 | `qwen-image-3.0-pro`、`wan2.7-image(-pro)`；团队版另有 `qwen-image-2.0(-pro)` | `sk-sp-` | Credits / 张 |
| 视频 | `wan3.0-video`、`happyhorse-1.1-t2v/i2v/r2v`、`happywan`（含 HappyWan 编辑/延长） | `sk-sp-` | Credits / 异步结算 |
| 语音 | TTS `qwen-audio-3.0-tts-plus`；ASR `qwen-audio-3.0-asr-flash`（非实时 ≤5 分钟）；实时语音 `qwen-audio-3.0-realtime-plus`（WebSocket） | `sk-sp-` | Credits |
| Harness 权益（仅个人版 Standard/Pro） | 8 个自研工具：联网搜索增强版、垂类搜索、网页解析、代码解释器、图像生成、语音合成、语音识别、视频生成；4 个平台服务：RAG、Memory、Managed Agent、云沙箱 Harness Agent | `sk-ws-`（旧 `sk-`） | 独立计量：先服务自带免费额度，再 TP 权益免费额度，超出 88 折按量；不占 Credits/加油包 |
| 额度与用量 | 套餐 Credits + 加油包、Harness 两层额度、重置日按订阅月；用尽阻断不转按量 | 控制台只读查询（可选） | — |

**不属于 Token Plan、明确不做**：Embedding / Rerank、OCR 专项、音乐生成、3D、世界模型、实时 ASR/TTS、语音克隆/音色设计；按量计费模型（`cn-beijing.maas.qianwenaiapi.com`）；购买/升级/续费/退订、席位与 SSO、团队管理后台；qwen.ai 消费者订阅（另属 `dsh-qwen-subscription`）；非交互式自动化脚本 / 应用后端 / 批量调用（条款禁止，插件不得提供定时批量或后台刷量）。

### 1.2 设计原则

1. **单一入口、单一凭据模型、单一额度中心**：消灭五个项目各自为政的 5 套凭据名、2 套 MCP 挂载、3 套媒体工具、3 处 UI、4 处账本。
2. **按计费边界拆能力，不按项目拆**：Credits 与 Harness 权益分开、可独立开关；两套额度绝不混算。
3. **会话与注册皆可重建**：不往 session 写自定义事件类型；注册全部走 `ctx.effect`/`ctx.on` 可释放；持久状态只放配置、凭据、账本与目录缓存。
4. **弱机制优先、少覆盖别人**：不改写 `llm-pi-ai` 全量 provider 字典、不覆盖 `mcp-manager` 整表、不修改其他插件；冲突只诊断与提示。
5. **可解释的额度**：每个数字标注来源（控制台真实 / 本地估算 / 过期）与时间；拿不到真实余额时明确说“估算”。
6. **安全与合规默认保守**：不自动做付费能力探测、不自动进入按量后付费、不把 Key 带入客户端、日志与 argv。

## 2. 现状：五个项目审计结论与取舍

### 2.1 五个项目定位（均为第三方 MIT 社区项目，非官方）

| 项目 | 能力 | DSH 0.4 现状 | 在本方案中的处置 |
|---|---|---|---|
| `dsh-qwen-token-plan-full@0.7.18`（Fushena） | 模型 provider（Responses+Chat）、动态目录、内置工具、MCP 权益、两层额度面板、媒体/语音工具、控制台 OAuth/AK-SK | **被 `engines.dsh <0.4.0-0` 拒装**；API 多数仍在但 `timer`→`std:timer`、`webServer` 默认鉴权、`{when}`、`ctx.tools.definitions` 等需改 | **拆解移植**：adapter/catalog/gateway/budget/mcp-equity/media-tools/route-guard/proxy/console-auth 作代码与设计来源；入口、UI、生命周期、Conditional tools 按 0.4 重写 |
| `dsh-qwen-image-generate@1.8.0`（znlgis） | `qwen_image_generate` / `qwen_video_generate` / `qwen_image_list`，零依赖、254 测试、覆盖率门槛 90% | **唯一声明并验证 `^0.4.0-rc.1`** | **直接作为媒体工具基座合入主包**：保留工具名与安全实现，补 `sk-sp-` 校验、代理、HappyHorse/HappyWan 参数与统一清单 |
| `dsh-qwen-mcp@1.2.0`（PaysNatal） | 7 个 One Key MCP + `qwen_decide` + 平台 Key 卡片/开关 | 可装但 `settings.plugins.tab` 已删、`tools.register(tool,{when})` 第二参失效、systemPrompt 无 `toolSet`；无测试、无额度护栏 | **只取服务清单/配置与决策工具思路**；面板与决策工具按 0.4 重写；`decision-model-preview` 改为官方 `decision-model` |
| `dsh-qwen-media@1.2.2`（sh-lsy） | Skill + CLI：HappyHorse/wan3.0 全参数、选型引导、提示词公式、错误码 | Skill provider 与 0.4 契约匹配（未实装）；脚本无测试、重试、工作区约束、下载上限 | **只移植知识层**：`SKILL.md`/`model-cards.md`/`prompt-guide.md` 改写成嵌入式 skill；脚本不进入默认链路 |
| `dsh-qwen-subscription@0.3.0`（AppsGanin） | qwen.ai OAuth 设备流 provider、账号池、Settings→Qwen | 源码层最兼容，但属 qwen.ai 订阅，非 Token Plan | **默认不并入**；可与新插件并存或继续单装，名称/额度严格区分（见 §8 决策 1） |

### 2.2 必须收拢的重叠与冲突

- **凭据名至少 5 套指向 Token Plan**（`QWEN_TOKEN_PLAN_CN_API_KEY` / `DASHSCOPE_API_KEY` / `QWEN_TOKEN_PLAN_API_KEY` / `TOKEN_PLAN_API_KEY` 等），3 套指向按量平台 Key（`BAILIAN_PAYG_API_KEY` / `QWEN_MCP_KEY` 等），另有 2 套 OAuth 落盘文件。→ 统一为两个规范引用 + 只读别名回退。
- **媒体工具三处重复**：`qwen_generate_image/video/speech`、`qwen_image_generate/video_generate/image_list`、media skill/CLI；计费通道与落盘目录各异。→ 唯一原生工具面 + 统一清单；skill 只做知识引导。
- **MCP 权益两套挂载**：mcp 插件用 `qwen-search` 等托管项，token-plan-full 用原始服务名动态注册；同时启会出现两套工具与两套额度认知。→ 只留一套动态注册 + 预算 guard。
- **UI 三处入口**：Settings→Qwen（订阅）、Settings→Plugins→千问 MCP、输入栏双徽标 + 插件页凭据区。→ 新插件只在插件详情页放完整面板（`plugins.bundle.config`）+ 输入栏轻量徽标。
- **目录与探测**：token-plan-full 自动探测新模型能力（每个新模型最多约 11 次真实生成请求）并自动改写 `llm-pi-ai` 配置。→ 取消自动付费探测与目录补货写配置，改为官方目录 + `/models` + 用户手动触发的“低成本校验”。
- **额度四处分散**：订阅 OAuth 配额、TP 套餐/两层权益、媒体本地台账互不相通。→ 一个 `UsageService` + 一份账本。

### 2.3 关键事实与文档矛盾（决定方案必须“先探针后定稿”）

- Token Plan 个人/团队版**仅北京**，套餐专属域名 `token-plan.maas.qianwenaiapi.com`；官方 DSH 接入页也写此域。旧插件默认 `token-plan.cn-beijing.maas.aliyuncs.com` / `ap-southeast-1` 属历史路径，不能作为默认值，只能作为兼容选项。
- **旧结论“TTS/ASR 端点 404、仅 websocket 支持”与当前官方文档直接冲突**：官方现给出 `…/api/v1/services/audio/tts/SpeechSynthesizer`（TTS）、`…/api/v1/services/aigc/multimodal-generation/generation`（ASR）。**以实测为准**。
- 官方没有“7 个 MCP 服务”的表述：Harness 权益表是 **8 个自研工具 + 4 个平台服务**；公开文档只给出 `EnhancedSearch`、`WebFetch` 两个 MCP slug。旧插件使用的 7 个 slug（`EnhancedSearch`、`VerticalSearch`、`WebFetch`、`CodeInterpreter`、`TextGenerateImage`、`TextGenerateSpeech`、`SpeechGenerateText`）来自其作者实测，仍需 Phase 0 重新验证；其余服务通过“自定义 MCP 地址”接入。
- 旧插件内置配额快照已过时（个人版现为 Lite 20,000 / Essential 45,000 / Standard 80,000 / Pro 200,000 Credits；团队席位 25,000 / 100,000 / 250,000）。**任何配额都不得只靠写死**：优先控制台查询，其次带日期/来源标注的本地估算。
- 团队版不支持 Harness 权益；团队管理、席位额度与成员用量**无公开 API**，插件不做也无法做，只给入口与说明。
- 官方明确：`web_extractor` 疑似需与 `web_search` 同开（playbook 单方说法）；`auto` 不支持 `tool_choice`/`thinking_budget`；`qwen4-max` 不可同时设 `reasoning_effort` 与 `thinking_budget`；`qwen4-max-preview` 已下线。

## 3. 目标架构

### 3.1 一个 bundle、多条注册线、单一 provider 路由

```text
DSH 0.4 profile
└── dsh-qwen-token-plan-all-in（唯一 npm 包 / 唯一 active Loader 行 / 唯一 dsh.client）
    ├── Host 入口 index.js（组合根，全部注册随 ctx.effect/ctx.on 释放）
    │   ├── qwen-token-plan-allin  provider（自研 LlmAdapter，避免与内置 4 条 pi-ai 路由冲突）
    │   ├── 原生工具：图像 / 视频 / TTS / ASR / 媒体清单 / 决策 / 额度状态
    │   ├── 权益 MCP：ctx.mcpManager.register 动态挂载（qwen-tp-* 命名空间，不覆盖 servers 整表）
    │   ├── 内置工具影子控制 + 条件可见性（AgentToolRegistry + ctx.tools.include）
    │   ├── 自建 HTTPS 路由（仅额度/控制台 OAuth 回调/实时语音状态；默认 auth:required，不用 loopback 自触发）
    │   ├── Skill provider（内置/千问-媒体）与 Slash 命令（/qwen-*）
    │   └── systemPrompt 引导（只做计费/优先级提示，不复制工具清单）
    ├── Web Client client.js（React 从共享表取；只用 --dsw-alias-* 主题 token；无 iframe）
    │   ├── plugins.bundle.config（key=包名）：完整控制面板
    │   ├── conversation.input.right（或 composer.dock）：额度/权益轻量徽标 + 弹层
    │   └── 可选 conversation.session.panel.section：本会话调用摘要
    └── packages: zero runtime deps（Host/Client 均不 import DSH 私有客户端包）
```

- **不替换官方内置的 4 条 pi-ai Token Plan 路由**（`qwen-token-plan`、`-cn`、`-individual`、`-individual-cn`），它们继续可用；用户可选内置路由（仅 Chat Completions）或本插件的 `qwen-token-plan-allin`（全功能）。选本插件路由才具备 Responses 服务端内置工具与动态目录。
- 提供 `registerProvider: false`（观察模式）：只启用面板/工具/MCP/额度，方便用户把对话固定在别的路由，且插件热重载不中断对话。
- **不自动改写** `llm-pi-ai.providers`、不写 `mcp-manager.config.servers`；所有自有状态独立命名空间。

### 3.2 模块划分（建议目录）

```text
dsh-qwen-token-plan-all-in/
  package.json            # engines.dsh ^0.4.0-rc.1；dsh.bundle.patch；dsh.client；exports(./, ./client, ./locale/*.json, ./icon, ./package.json)
  cordis.patch.yml        # 仅插入自有入口行；默认配置见 Config
  index.js                # Host 组合根（可选服务用 ctx.inject / ctx.get 守卫）
  client.js               # Web Client（模块化文件由构建/手写组织；零外部依赖）
  lib/
    config.js             # Schemastery Config（credential-ref、volatile 开关、代理、超时、预算）
    credentials.js        # 规范引用 + 别名回退 + sk-sp-/sk-ws- 校验 + 错误分类；不打印值
    transport.js          # fetch 封装：代理、超时、Retry-After、归属头、错误脱敏、幂等重试策略
    site.js               # 官方端点默认值、可配置兼容端点、站点/套餐判定
    catalog.js            # 官方快照 + /models 合并 + 缓存(0600) + 模型能力/协议/档位；手动实测入口
    llm-adapter.js        # LlmAdapter：stream/prepareCall/listModels/resolveModel/providerRetryPolicy；双协议分流
    responses-sse.js / chat.js / content.js / harness.js
    media-tools.js        # 工具注册与参数校验（从 image-generate 移植）
    media-*.js            # 图像/视频/TTS/ASR 执行器、下载、清单、任务断点、预算预检
    decision-tool.js      # qwen_decide → /systemone（decision-model）
    mcp-equity.js         # 7 个已知服务 + 自定义服务；注册/状态/guard/结果记账
    usage.js              # 统一额度中心：控制台查询 + 本地台账 + 周期锚点 + 来源/新鲜度
    console-auth.js       # 可选：控制台只读 OAuth PKCE / AK-SK（token 存 DSH credential record 或 0600）
    routing.js            # 计费路由：Credits / Harness / 本地回退；影子工具与条件可见性
    realtime/             # 实时语音本机助手脚本（Python 官方协议兼容）+ 进程管理
    commands.js           # /qwen-* 命令
  skill/                  # SKILL.md、model-cards、prompt-guide（改写自 media，去重/更新）
  locale/ zh.json en.json # 含 meta.title/description/detail；客户端文案
  docs/ DETAIL.md         # 详情页 + 使用/计费边界
  docs/PROPOSAL.md        # 本方案
  test/                   # 离线单测 + 契约测试 + 可选 live e2e
  scripts/                # 测试/校验/探针（probe 需显式确认，不在 CI 运行）
```

### 3.3 主要模块职责

| 模块 | 职责 | 关键约束 |
|---|---|---|
| Config | `providerId`、`apiKeyEnv`(默认 `QWEN_TOKEN_PLAN_CN_API_KEY`)、`bailianApiKeyEnv`(默认 `BAILIAN_PAYG_API_KEY`)、`endpoint`(默认官方域名)、`plan`(个人档位/团队/auto)、`harness`、`mcpEquity`、`mcpToolLoading`、`harnessPolicy`、预算项、`proxy`、超时/重试、`registerProvider`、`mediaTools`、`legacyAliases` 等 | 凭据引用字段 `.role('credential-ref')`；UI 可改的开关 `.volatile()`；不在配置里出现密钥 |
| credentials | 解析规范引用；仅当前缀合法时回退旧别名；`sk-sp-` 与 `sk-ws-`/`sk-` 混用即报错并指导；所有写操作走 `ctx.credentials.set` / `modifyRecord` | 不缓存密钥值；不写自有 .env；日志/错误只含引用名与掩码 |
| transport | Node `fetch` + 可选 HTTP(S) 代理（`HTTPS_PROXY`/`HTTP_PROXY`，绕过回环与 `NO_PROXY`）；空闲/总超时；带 `attributionHeaders()`；429 `Retry-After`；错误统一 `LlmError`/工具错误码 | 付费 POST 不做自动重试（除非明确幂等）；下载限大小/魔数/超时；结果 URL 仅 https 官方/CDN 域 |
| llm-adapter | 对外实现 0.4 `LlmAdapter`；`listModels/resolveModel` 返回 0.4 形态（`reasoning.efforts`、context、modalities）；`stream` 按模型协议走 Responses 或 Chat；`prepareCall` 绑定当次路由与密钥 | 不依赖 0.4 私有接口（如 `emitAdaptersUpdated`）；目录更新用 `ctx.emit('llm/models-updated', provider)`；`developer`→`system` 兼容；只暴露支持的思考档位 |
| catalog | 冷启动内置“官方文档快照”（标注抓取日期）；`/models` 周期合并（仅文本/视觉/决策模型入对话目录）；按 `plan` 过滤/标注；模型参数表（尺寸/时长/参考/协议/内置工具能力） | 不做自动付费能力探测；不解析第三方文档站；刷新失败保留旧快照；目录变更事件通知 |
| media-tools | 图像 / 视频 / TTS / ASR 四个生成工具 + 清单 + 任务续查；统一 `channel`；工作区落盘、附件展示、提示词敏感信息开关 | 默认只写入会话目录；下载上限；`output_dir` 防 symlink 越界；失败可恢复（pending tasks）；写前预算预检 |
| decision-tool | `qwen_decide`：`state`、`questions`（choice/score/noul）、可选 `image/images`；返回结构化 `answers` | 走 `sk-sp-` Credits；不做自然语言兜底解析；条件可见性由 `AgentToolRegistry` 控制 |
| mcp-equity | 注册经 Phase 0 验证的 Harness 权益 MCP（搜索/网页/代码/垂类/图像/TTS/ASR/视频）+ 自定义 URL 服务；状态订阅；按工具结果/预检记账；按额度与开关动态挂摘 | 不覆盖 `mcp-manager.servers`；服务名统一 `qwen-tp-*`；`on-demand` 默认省 schema；同名冲突诊断 |
| usage | `Credits` 与 `Harness` 两套余额视图；控制台真实数据（可选）+ 本地增量；周期锚点；阈值通知；`qwen_plan_status` 只读输出 | 数字带来源/时间/置信度；不伪造精确 Credits；原子写 + 文件锁；支持多实例/热重载合并 |
| routing | 生成 Harness 与 Credits 通道选择；内置工具与 MCP 影子互斥；条件工具集合更新；本地 web_search 最后回退 | 默认不动用 88 折；平台 4 服务默认关闭；变更事件驱动重算可见性，不依赖 `toolSet` |

## 4. 关键设计

### 4.1 三套认证与密钥纪律

| 凭据 | 默认引用名 | 用途 | UI 校验与提示 |
|---|---|---|---|
| Token Plan 订阅 Key | `QWEN_TOKEN_PLAN_CN_API_KEY` | 模型/视觉/内置工具/决策/图像/视频/TTS/ASR/实时语音，全部 Credits | 仅接受 `sk-sp-` 前缀；误填 `sk-`/`sk-ws-` 报错并说明会走按量计费；只显示掩码 |
| 按量付费 Key（个人版 Harness 权益） | `BAILIAN_PAYG_API_KEY` | 仅 Harness 权益 MCP（One Key），独立计量 | 接受 `sk-ws-`（或早期 `sk-`）；与 `sk-sp-` 互换时给出对应提示；可选不配置 |
| 阿里云控制台只读授权（可选增强） | `ALIBABA_CLOUD_ACCESS_KEY_ID/SECRET` 或 OAuth PKCE record | 查询真实套餐 Credits / Harness 权益 / 服务免费额度 | 默认不启用；仅走官方控制台域名；token 存 DSH credential record（`qwen-token-plan-allin/console-oauth`）或 `$DSH_HOME` 0600 文件；支持退出登录/清除 |

- **兼容别名**（只读回退，顺序固定，仅前缀匹配时生效）：`DASHSCOPE_API_KEY`（若为 `sk-sp-`）、`QWEN_TOKEN_PLAN_API_KEY`、`TOKEN_PLAN_API_KEY`；Harness 侧 `QWEN_MCP_KEY`。UI 显式提示“当前生效来源是旧引用 X”，不自动复制或覆盖任何凭据。
- 不保存明文密钥到配置、缓存、目录、账本、会话日志、错误信息、HTTP 错误回显；上游错误只保留状态码、request_id 与脱敏短句。
- 密钥写入一律走 DSH 凭据 Remote；浏览器拿不到值（只拿到 masked 与 configured）；OAuth/多字段记录走 credential record 锁。

### 4.2 凭据之外的计费路由策略

| 能力 | Credits 通道（`sk-sp-`） | Harness 通道（`sk-ws-`，个人版 Standard/Pro） | 默认策略与护栏 |
|---|---|---|---|
| 对话/推理/视觉 + 内置工具 | Responses/Chat，按 Credits | 本地 `dsh-tool-web` 等（非权益） | 对话始终 Credits；内置工具在 Harness MCP 可用且免费额度未耗尽时从请求中摘除同名内置工具声明，转由 MCP 承担，避免同任务重复扣 Credits |
| `web_search` / `web_search_image` / `image_search` / `web_extractor` / `code_interpreter` | 服务端内置工具（Credits） | 对应 MCP：`EnhancedSearch`、`VerticalSearch`、`WebFetch`、`CodeInterpreter` | **harness-first**：有 PAYG Key 且对应权益免费额度>0 → MCP；否则内置工具；都不可用 → DSH 本地搜索/抓取（仅搜索/抓取）；额度耗尽自动摘除并回落 |
| 图像生成 | 原生生图 API（Credits） | `TextGenerateImage` MCP（免费额度：Standard 20 张/Pro 50 张） | `channel=auto` 时先 Harness 免费额度，再 Credits；**不自动用 88 折** |
| 语音合成 TTS | 原生 TTS API（Credits） | `TextGenerateSpeech` MCP（Standard/Pro 均为 1 万字符/月） | 同上，按字符预算预检 |
| 语音识别 ASR | 原生 ASR API（Credits，本地文件/URL） | `SpeechGenerateText` MCP（Standard/Pro 5 小时/月，仅公网 URL） | 本地文件只能 Credits；URL 可按 auto 路由，按秒预检 |
| 视频生成 | 原生视频 API（Credits） | `VideoGenerate` MCP（无免费额度） | **默认 Credits**；Harness 通道（88 折按量）只有在用户显式开启“允许超额按量”并选择该通道时可用 |
| 决策模型 | `/systemone`（Credits） | 无 | 仅 Credits |
| 实时语音 | WebSocket（Credits） | 无 | 仅 Credits；用户手动启动 |
| 平台服务：RAG / Memory / Managed Agent / 沙箱 | — | 无免费额度，仅 88 折按量 | **默认关闭**；用户从面板/配置添加 MCP URL 并显式设为按量付费、设置预算后才注册 |

**为什么默认“免费额度优先、耗尽即停、超额按量须显式开启”**：Credits 用尽时平台直接阻断 `429 insufficient_quota`、不会自动转按量，风险可控；而 Harness 权益一旦免费额度用尽就会按目录价 88 折进入按量账单，若插件自动回落，用户可能在不知情时产生现金账单。

### 4.3 模型 provider 与目录

- **路由 id** `qwen-token-plan-allin`（显示名“千问 Token Plan 全能版”），与内置 `qwen-token-plan*` 四条 pi-ai 路由不冲突；不覆盖、不删除它们。
- **端点**：默认 `https://token-plan.maas.qianwenaiapi.com`；Responses 推测为 `/compatible-mode/v1/responses`、Chat 为 `/compatible-mode/v1/chat/completions`、目录为 `/compatible-mode/v1/models`、决策为 `/compatible-mode/v1/systemone`、图像 `/api/v1/services/aigc/multimodal-generation/generation`、视频 `/api/v1/services/aigc/video-generation/video-synthesis` + `/api/v1/tasks/{id}`、TTS `/api/v1/services/audio/tts/SpeechSynthesizer`、ASR `/api/v1/services/aigc/multimodal-generation/generation`、实时 `wss://…/api-ws/v1/realtime`（均以官方文档/Phase 0 实测为准）。
- **兼容旧端点**：`endpoint` 可显式设为旧 CN/国际站，仅当用户配置时启用并显示“兼容端点，可能不在当前官方套餐范围”；不做静默跨域探测与切换。
- **协议分流**：千问/DeepSeek 等可走 Responses（以启用服务端内置工具与 `prompt_cache_key`）；GLM 等走 Chat Completions（支持 `reasoning_effort`/`enable_thinking`）；按模型表中 `transport` 与 `harnessTools` 能力决定，可被 `models[]` 覆盖。Phase 0 若确认新域 Responses 不可用：降级为 Chat，并让内置工具通过 Harness MCP 或 DSH 本地工具承担，UI 明示“Responses 内置工具不可用”。
- **模型目录**：内置当前官方个人版 + 团队版模型快照（含模型能力、上下文、输出、视觉、思考档位、协议、内置工具支持）→ 定期 `GET /models` 合并（默认 30 分钟，可关）→ `plan` 过滤（个人 Lite/Essential/Standard/Pro 与团队标准/高级/尊享；auto 仅按官方模型表能力，不猜）。默认只把对话/视觉模型放进选择器；媒体模型只进工具模型清单。
- **不做自动付费探测**：新模型默认按“文本 + 保守参数”露出，模型能力可由用户点“校验能力（消耗少量 Credits）”后写入本地覆盖；官方文档/目录已有字段优先。
- **思考档位**：以 0.4 `LlmResolvedModelInfo.reasoning = {efforts:[{id,name}], defaultEffort}` 暴露；只在模型声明的档位内请求；`auto` 不发送 `tool_choice`/`thinking_budget`；`qwen4-max` 不同时发送 `reasoning_effort` 与 `thinking_budget`；`qwen4-max-preview` 不进入目录。
- **图片输入**：按模型 `inputModalities` 发图；复用 0.4 attachment/offloaded 规范与像素预算，不绕过宿主压缩链路。
- **重试**：交由 DSH `llm-retry`（`providerRetryPolicy` 给出可配置策略，含 `STREAM_CLOSED`）；适配器自身不重复重试付费请求，只做超时与错误归一。

### 4.4 工具面（唯一一套，模型可见）

| 工具 | 能力 | 通道 | 备注 |
|---|---|---|---|
| `qwen_image_generate` | 文生图、参考图/编辑、组图/批量、尺寸/种子/负面提示词、区域提示 | Credits 或 Harness（auto/credits/harness） | 继承 image-generate 的参数与安全校验；新增 `channel`、`billing` 输出 |
| `qwen_video_generate` | 文生/首尾帧/参考素材/音频/文件/链接、HappyHorse/HappyWan、续查 | 默认 Credits；显式 Harness | 继承异步任务、`task_id` 续查、`.pending-tasks.json`、下载上限 |
| `qwen_tts_synthesize` | 文本→音频，`voice`/`format`/`sample_rate`；落盘并返回路径/时长/字符数 | Credits 或 Harness（auto 时 Harness 免费优先） | 音色表以官方最新为准，Phase 0 校验默认音色 |
| `qwen_asr_transcribe` | 本地文件（工作区内 base64）或 https URL → 文本/句级时间戳；≤5 分钟 | 本地=Credits；URL=auto 可走 Harness | 超时长本地预检拒绝并提示切分 |
| `qwen_media_list` | 统一读取图像/视频/音频清单（保留 `qwen_image_list` 一个版本的弃用别名） | — | 兼容读取旧 `qwen-images`/`qwen-videos`/`qwen-media-output` 只读索引 |
| `qwen_decide` | 结构化判定（choice/score/noul）、批量问题、图片输入；`model=decision-model` | Credits | 替代旧 `decision-model-preview`；结果直接返回 `answers` 等 |
| `qwen_plan_status` | 读取当前套餐/额度/预算/通道状态（只读，无付费） | — | 供模型在长视频/组图前自查余额与策略 |
| MCP 工具（`mcp__qwen-tp-*__*`） | Harness 权益服务原始工具 | Harness | 与 unified 媒体工具重叠的原始图像/TTS/ASR 工具默认隐藏，设置可“显示原始 MCP 工具”；搜索/网页/代码/垂类始终以原始 MCP 工具出现 |

- **条件可见性**：用 `AgentToolRegistry` + `ctx.tools.include` 按 agent/会话/凭据/开关/额度更新工具集合；不再使用已失效的 `tools.register(tool,{when})`。
- **MCP 媒体直调**：Phase 0 枚举 Harness MCP 的 `tools/list` schema；若 `bailian_image_*`、`bailian_tts`、`bailian_speech_to_text` 入参可稳定映射到统一工具，则由统一工具经轻量 Streamable-HTTP JSON-RPC 客户端直调并记账；若 schema 不可映射，降级为“统一工具只走 Credits + 原始 MCP 媒体工具可见 + 提示引导”，不强行封装。

### 4.5 Harness 权益 MCP 接入

- 已知服务（来自旧插件实测，待 Phase 0 复核）：`EnhancedSearch`、`VerticalSearch`、`WebFetch`、`CodeInterpreter`、`TextGenerateImage`、`TextGenerateSpeech`、`SpeechGenerateText`、`VideoGenerate`；可配置主机，默认以官方文档给出的北京按量域名（`cn-beijing.maas.qianwenaiapi.com`）与 One Key 域名之一经实测后固定，另一个作备选。
- 用 `ctx.mcpManager.register('qwen-tp-<alias>', { transport:'streamable-http', url, headers:{Authorization:'Bearer ${credential:BAILIAN_PAYG_API_KEY}'}, startupTimeoutMs, toolLoading:'on-demand' })` 动态注册；凭据缺失时自动不注册并在面板显示“等待 Pay-as-you-go Key”，**不产生一排 401 服务**。
- 面板实时显示每个服务 `waiting-credentials / connecting / ready / failed` 状态（`mcp-manager/status` + `watch` 流），支持重启、总开关、逐项开关、加载模式（默认 `on-demand` 省 schema Token）。
- “自定义 One Key MCP 服务”列表：粘贴 MCP 商店的 streamable-HTTP URL 与服务名即可纳入统一开关与预算体系（覆盖 RAG/Memory/Managed Agent/沙箱以及未来新服务）；必须显式勾选“会产生按量费用”。
- **自动挂摘**：按 `auto` 策略与额度状态决定是否注册对应服务；额度刷新/耗尽/恢复、凭据变更、套餐变化时重算；失败或耗尽的通道回落到 Credits/内置/本地工具。

### 4.6 额度、预算与用量中心

**三层计量与权威顺序**：
1. **Harness 第一层：服务自带免费额度**（账号级试用，不随订阅月清零，有到期时间）；
2. **Harness 第二层：Token Plan 权益免费额度**（个人版 Standard/Pro，按月发放，不结转）；
3. **超出后 88 折按量**（不由 Credits 抵扣）；平台 4 服务的按量费用也在此层。

**数据来源**：
- **控制台真实数据（可选、增强）**：沿用 token-plan-full 的无 Cookie 控制台网关查询（OAuth 2.0 PKCE 或只读 AK/SK），拉取套餐 Credits、权益行、服务免费额度行；这是非公开接口，可能变更，**失败只降级、不影响任何核心功能**，并在 UI 标注“非官方接口，仅供参考”。
- **本地台账（始终可用）**：按能力记录单位数（调用次数 / 图片张数 / TTS 字符 / ASR 秒 / 视频秒×分辨率）与媒体调用结果；不计算“精确 Credits”，只记调用数与可核算单位。
- **上游回执**：每次调用返回的 `usage` 写入台账；`429 insufficient_quota` 用于校准并暂停对应 Credits 通道。

**余额计算与周期**：控制台快照 − 快照后本机新增单位（按周期/服务分桶）；无控制台时用“官方配置快照（带快照日期与用户所选套餐） − 本机计数”，或仅显示“本机本周期已用 N（无法得知其他设备用量）”。周期锚点优先取网关重置时间，其次用户填写的订阅日，再次首次使用 +30 天；**一律标注来源**，不假设自然月 1 日。

**预算与拦截**：
- 每个 Harness 权益可设月度上限（以配额为上限，默认=免费额度）；达到阈值 80%/100% 提示；临界值预检按本次估算单位（如 TTS 字符数、图片张数、ASR 秒数/未知按 1 秒占位后按结果回填）在派发前拦截。
- 默认 `harnessPolicy = free-only`：权益免费额度耗尽 → 停止该 Harness 通道并回落 Credits（若可用），**不产生 88 折费用**；`allow-overage` 必须用户显式切换，且可配置现金预算（按单位估算上限，实际以账单为准）。
- Credits 不做精确本地硬上限（无逐模型单价）；可设“本周期最多调用 N 次”的软/硬计数上限；耗尽由上游阻断，不会转按量。
- 多实例/热重载：账本文件原子写 + 锁 + 合并策略（沿用 token-plan-full budget.js 的成熟设计），按能力分开 byEquity/byService。

### 4.7 实时语音

- 官方协议：`wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime?model=qwen-audio-3.0-realtime-plus`，Bearer `sk-sp-`，输入 16kHz PCM 单声道、输出 24kHz PCM；事件含 `session.update`、`input_audio_buffer.append`、`response.audio.delta`、转写事件等。
- **V1 形态**：本机助手。用户通过 `/qwen-voice` 或面板“开始实时语音”显式启动；Host 从凭据库取 Key 后通过环境变量注入子进程（不进 argv、不落盘），运行内置的、与官方示例同协议的 Python 客户端（校验 Python ≥3.9；缺失 `websockets`、`sounddevice`、`certifi` 时只提示并给出安装命令，**不自动 pip 安装**）；终端/面板可查看状态与转写，支持停止；Key 不暴露给浏览器。
- 限制：只支持运行 DSH 的本机且具备麦克风/扬声器；远程执行主机/无音频环境不可用（明确报错）；仅交互式手动启动，不后台常驻、不自动重连刷 Credits。
- 后续可选（V2）：Web/Desktop 页内音频通路的 Host WebSocket 中继（Key 始终留在 Host），或增加无音频的文本+事件调试模式；不列入首版承诺。

### 4.8 控制面板、命令与 Skill

**主面板（`plugins.bundle.config`，key=包名；0.4 仍支持，替代已删除的 `settings.plugins.tab`）**：
- **概览**：当前套餐/站点、凭据配置状态（掩码）、通道健康、今日/本周期调用、一键只读诊断、快捷动作。
- **凭据与套餐**：Token Plan Key、PAYG Key、控制台 OAuth/只读 AK（可清除）；套餐档位选择；测试凭据（默认零成本 `/models`，付费探测需二次确认）。
- **模型与目录**：模型清单与能力/协议标签、`/models` 刷新、手动覆盖、是否注册 provider、常用偏好。
- **额度与预算**：Credits（真实/估算+时间）、两层 Harness 权益行、服务免费额度行、各能力预算与 `free-only / allow-overage` 开关、按量服务白名单。
- **媒体与语音**：默认模型、尺寸/时长确认门槛（默认对 >10s 视频、1080P、4K、n>1 提醒确认）、输出目录、清单入口、实时语音启动/自检。
- **Harness 权益**：各 MCP 开关、状态、重启、工具加载模式、自定义 MCP 服务、原始媒体工具显示开关。
- **诊断**：凭据/端点/协议/额度/冲突（检测到旧插件服务名/工具名/provider 占用时给出明确提示，不自动停用别人）；导出脱敏诊断包。

**会话内入口**：输入栏轻量徽标（Credits 余量/权益层状态；点击弹层显示来源与时间）；可选 `conversation.session.panel.section` 展示本会话调用计数。全部使用 DSH 主题 token、自绘控件，不 import 私有客户端包。

**Slash 命令**：`/qwen-status`、`/qwen-doctor`、`/qwen-models`、`/qwen-usage`（无密钥）、`/qwen-image`、`/qwen-video`、`/qwen-tts`、`/qwen-asr`、`/qwen-voice`（启动实时语音）、`/qwen-media`（技能触发保留兼容名）。

**Skill**：把 `dsh-qwen-media` 的模型选型表、提示词公式、参考保真、错误路由改写为内置 skill（去重、更新到当前官方模型与音色、标注 Credits 成本与确认门槛）；只作知识层，不直接执行未经验证的旧脚本。

### 4.9 安全、隐私与合规

- **密钥**：只存在 DSH 凭据库/受控 credential record；不进配置、不进日志、不进 argv、不进客户端；写操作走 DSH Remote；遮罩展示；错误只含 request_id。
- **出站**：默认只访问官方 `token-plan.maas.qianwenaiapi.com` 与必要按量/控制台域名；代理只支持 HTTP(S) 并遵循 `NO_PROXY`；结果 URL 仅 https 且不跟随任意重定向到内网；下载限字节与魔数校验；参考图只读会话工作区并解析 symlink/junction 越界。
- **本地产物**：默认写入会话目录（`qwen-images/`、`qwen-videos/`、`qwen-audio/` 或统一目录）；清单记录 prompt 可按配置关闭（默认记录，与 image-generate 一致；文档明示共享工作区的隐私面）；待办任务账本原子写、损坏留证。
- **合规**：所有媒体/实时语音只由用户交互或模型在会话回合中触发；不提供定时任务、后台轮询、批量脚本或 API 服务；不做自动付费探测；不把 Token Plan Key 用于 Harness MCP、也不把 PAYG Key 用于模型路由（发现即拒绝）。

### 4.10 配置草案（`Config` 关键字段）

| 字段 | 默认 | 说明 |
|---|---|---|
| `providerId` | `qwen-token-plan-allin` | 不与内置 4 路由冲突 |
| `apiKeyEnv` / `bailianApiKeyEnv` | `QWEN_TOKEN_PLAN_CN_API_KEY` / `BAILIAN_PAYG_API_KEY` | 凭据引用，不是密钥值 |
| `endpoint` | 官方 `https://token-plan.maas.qianwenaiapi.com` | 可填旧兼容端点/自定义 |
| `plan` | `auto` | `personal-lite/essential/standard/pro`、`team-standard/advanced/premium`、`auto`；只用于目录过滤与估算提示 |
| `harness` | `auto` | 内置工具声明模式：auto/none/列表 |
| `harnessPolicy` | `free-only` | `free-only` / `allow-overage`（后者需配预算） |
| `mcpEquity` | `auto` | 已知权益服务开关，可列服务名或 `off` |
| `mcpToolLoading` | `on-demand` | 省 schema Token |
| `extraMcpServers` | `[]` | 自定义 MCP `{name, url, keyRef, paid, budget}` |
| `registerProvider` | `true` | `false`=观察模式 |
| `mediaTools` / `decisionTool` | `true` | 独立开关 |
| `catalogRefreshMinutes` | `30` | `/models` 刷新 |
| `billingDay` | 空 | 无控制台时的订阅日锚点（1-31） |
| `budgets` | 按免费额度 | 各权益月度上限、现金预算（估算） |
| `mediaCostConfirm` | 开启 | >10s/1080P/4K/n>1 先确认 |
| `retryPolicy` / `requestTimeoutMs` | 2 次 / 120s 空闲 | 交给 DSH llm-retry |
| `proxy` | 空（读环境） | `none`/off 强制直连 |
| `consoleAuth` | `off` | 控制台只读授权开关，需用户主动授权 |
| `recordPrompts` | `true` | 清单是否记录提示词 |

## 5. 功能覆盖矩阵（官方能力 → 插件落点）

| # | 官方能力 | 插件实现 | 凭证/计费 | 阶段 |
|---|---|---|---|---|
| 1 | 文本、推理、`auto`、思考档位 | `qwen-token-plan-allin` provider（Responses/Chat） | `sk-sp-` / Credits | P1 |
| 2 | 视觉理解（图片输入） | 按模型 modalities 发图；项目附件链路 | Credits | P1 |
| 3 | 内置工具 5 个 | Responses 声明 + Harness MCP 影子互斥 + 本地搜索回退 | Credits 或 Harness | P1/P3 |
| 4 | 决策模型 | `qwen_decide`（`/systemone`） | Credits | P4 |
| 5 | 图像生成/编辑 | `qwen_image_generate`（参数/参考/组图/清单） | Credits 或 Harness | P2/P3 |
| 6 | 视频生成（含 HappyHorse/HappyWan） | `qwen_video_generate`（异步/续查/媒体参数） | Credits（可选 Harness） | P2 |
| 7 | TTS（非实时） | `qwen_tts_synthesize` | Credits 或 Harness | P2/P3 |
| 8 | ASR（非实时 ≤5 分钟） | `qwen_asr_transcribe` | Credits 或 Harness（URL） | P2/P3 |
| 9 | 实时语音 | `/qwen-voice` + 本机助手（WebSocket） | Credits | P4 |
| 10 | Harness 8 自研工具 + 4 平台服务 | MCP 动态注册 + 自定义 URL | `sk-ws-` / 独立计量 | P3 |
| 11 | 套餐额度/重置/加油包展示 | 面板 + `qwen_plan_status` + 控制台可选查询 + 本地台账 | 只读 | P3 |
| 12 | 预算/确认/防超额 | 预算中心 + 预检 + `free-only` 默认 | — | P3 |
| 13 | 凭据/诊断/代理/模型目录 | 面板 + `/qwen-doctor` + 自动刷新 | — | P1/P4 |
| 14 | 选型/提示词/错误处理知识 | 内置 Skill（来自 media 知识资产） | — | P4 |
| 15 | 团队版模型与媒体（无 Harness） | 按 plan 过滤；不提供团队管理/API 余额查询 | Credits | P1/P2 |
| — | qwen.ai 订阅 OAuth（不在 Token Plan） | 不并入；可另行安装 `dsh-qwen-subscription` | 独立 | — |

## 6. 实施计划与验收

### Phase 0 — 验证探针与决策锁定（先做，不写产品代码）
- 在**隔离测试 profile**（不改你的 desktop profile）里验证 DSH 0.4 装载/槽位/Remote；准备 `scripts/probe/`：零成本项（`/models`、`/models` 前缀/套餐、MCP `tools/list` 鉴权、旧端点连通性）与少量付费项（各 1 次最小请求：Responses 内置工具、图像、视频短低清、TTS 短句、ASR 短音频、决策、控制台额度接口）。
- 输出《实测结论表》：每个端点/模型/工具名是否可用、请求体形状、返回结构、实际单位/计费口径；对官方文档 20 处矛盾逐条给出结论。
- 只有需要实测的能力才消耗 Credits；预计极小，但会先列清单再执行。**需要你先把 Key 存入 DSH 凭据库**。
- 退出标准：文档矛盾清零或明确降级路径；MCP 媒体工具映射方案定稿；provider 协议与端点定稿。

### Phase 1 — 骨架 + provider + 面板基础 + 诊断
- 建立单 bundle 结构、`engines.dsh ^0.4.0-rc.1`、Config、凭据解析与校验、transport/代理/超时/错误、目录与缓存、`LlmAdapter` 双协议、`plugins.bundle.config` 面板骨架（概览/凭据/模型/诊断）、输入栏徽标、`/qwen-status`、`/qwen-doctor`。
- 验收：隔离 profile 中可安装启用；模型选择器出现 all-in provider 及其个人版模型；真实对话、视觉、思考档位、工具调用（function tools）与图片输入均通过 live e2e；`registerProvider:false`、凭据切换、重载/卸载清理无残留；不覆盖内置 pi-ai 路由与现有配置。

### Phase 2 — 唯一媒体工具面（图像/视频/TTS/ASR）
- 以 image-generate 为基座合入工具与 254 个测试；扩展 HappyHorse/HappyWan、TTS、ASR、统一清单与统一目录；加 `sk-sp-` 校验、代理、统一错误码；所有输出经工作区与下载安全测试。
- 验收：四类媒体任务（含图生图、首尾帧、参考素材、组图、续查、长音频拒绝、TTS 落盘）离线测试 + 最小 live e2e；旧 `qwen_image_generate`/`qwen_video_generate` 行为兼容；`qwen_image_list` → `qwen_media_list` 迁移；无越界写入/超限下载/密钥泄漏测试通过。

### Phase 3 — Harness 权益 MCP + 统一路由 + 额度/预算中心
- 动态注册与状态流、自定义 MCP、预算 guard、两层额度与本地台账、控制台可选授权、free-only 默认、超额显式开启、工具影子互斥与自动回落、`qwen_plan_status`、`/qwen-usage`、面板额度页。
- 验收：用测试桩验证两层扣减、周期切换、耗尽自动摘除/恢复、多实例账本合并；live 验证（有 PAYG Key 时）权益余额变化、免费额度路径不扣 Credits；无 PAYG Key / Lite/Essential / 团队版时行为正确且不产生无效服务；默认配置下任何路径都不会进入 88 折账单（除非显式开启并二次确认）。

### Phase 4 — 决策模型、实时语音、技能与收尾
- `qwen_decide`（`decision-model` + 图片）、`/qwen-voice` 本机助手、内置 Skill、全部 Slash 命令、完整面板（媒体/语音/权益/高级）、迁移与共存诊断、README/DETAIL/图标/双语、CI 与打包。
- 验收：全矩阵逐项演示；旧五插件卸载/共存检查；隔离 profile 一键安装与回滚；无密钥/无付费网络下全部离线测试通过；live e2e 记录（不含密钥）。

### 测试与发布
- **离线**：`node:test` 单测 + DSH 0.4 契约测试 + 安全用例；继承 image-generate 的 254 用例并扩充核心模块；目标行/分支覆盖率 ≥90%。CI 不触网、不调真实 API、不需 Key。
- **Live e2e**：显式开关（本地环境变量/凭据引用），默认最小规格、最少次数；CI 不跑付费；输出脱敏。
- **发布**：`npm pack` 内容白名单校验；只声明 `engines.dsh`（`^0.4.0-rc.1`）；本地隔离 profile 安装验证后才考虑发布 npm/GitHub Release；不写用户的 desktop profile 除非你要求。

### 迁移与共存
- 建议停用/卸载旧五个 Qwen 插件中与本插件功能重叠的 4 个（token-plan-full、mcp、media、image-generate）；订阅插件按需保留。插件启动时检测旧 service/工具名/provider 冲突，在诊断页列出并给处理建议，不自动禁用别人。
- 凭据：规范名优先 + 旧别名只读回退；不自动复制/删除旧 Key；若旧 Key 前缀不对则明确报错并提示正确位置。
- 产物：保留旧目录可读（`qwen-images/`、`qwen-videos/`、`qwen-media-output/`）；新清单统一，旧清单只读并入。
- 工具名迁移：保留 `qwen_image_generate`、`qwen_video_generate`、`qwen_decide`；`qwen_image_list` 作为 `qwen_media_list` 的弃用别名保留一个版本；不保留 `qwen_generate_*` 旧名（文档给出映射）。

## 7. 风险与待实测清单

| 风险/未知 | 影响 | 应对 |
|---|---|---|
| TTS/ASR 新域端点、TTS 音色/模型版本矛盾 | 语音功能可能不可用或默认值错误 | Phase 0 实测；失败则明示不可用并给出端点/音色覆盖配置；不做假成功 |
| 新域 Responses 路径未在文档给出 | 服务端内置工具与 Responses 路由无法保证 | Phase 0 实测；失败则切 Chat + Harness MCP/本地工具，UI 说明 |
| Harness MCP slug/tool name 仅部分公开 | 部分服务无法自动注册 | 已知 7 个复核 + 自定义 URL 列表；媒体直调映射在 P0 定案，失败走降级方案 |
| 控制台额度网关非公开接口 | 真实额度查询可能失效 | 可选增强、失败自动降级本地估算并标注来源；核心功能不依赖 |
| Credits 无逐模型单价 | 本地无法精确计算余额/成本 | 不展示假精确数；只记调用单位；依赖上游阻断 + 预算提示 |
| Harness 88 折超额产生现金账单 | 用户意外付费 | 默认 free-only；超额与平台服务显式开启 + 预算 + 二次确认 |
| 旧插件冲突/迁移 | 双工具、双服务、误计费 | 诊断列出冲突；迁移文档；停止建议；不自动改别人配置 |
| 实时语音依赖本机音频与 Python | 远程/无音频环境不可用 | 明确环境限制与自检；本机助手 V1；Web 中继留 V2 |
| 团队版差异（无 Harness、无管理 API、模型表差异） | 团队用户预期落空 | plan 过滤；UI/文档明确说明；团队管理只给控制台入口 |
| 官方目录/接口变动、DSH 0.5 升级 | 插件回归 | 目录缓存与覆盖配置；`engines.dsh` 限定 0.4.x；契约测试与升级指南 |
| 安全：密钥/下载/路径/提示词隐私/OAuth 令牌 | 泄露或越权写入 | 统一 transport 与 credentials 层、安全测试、默认最小权限；OAuth 用 DSH credential record |
| 合规（非交互批量/自动探测） | 账号风险 | 去掉自动付费能力探测与定时批量；所有付费调用由交互触发；文档写明条款 |

## 8. 需要你确认的决策（推荐项已标 ★）

| # | 决策点 | 选项 | 推荐 |
|---|---|---|---|
| 1 | 是否把 `dsh-qwen-subscription`（qwen.ai OAuth 订阅）并入本插件 | A. 不并入，保持独立并存；B. 作为默认关闭模块纳入 | **A ★**：与 Token Plan 是两套账号/计费，合并会混淆额度且增加 OAuth 维护面 |
| 2 | 套餐范围 | 个人版 + 团队版（模型/媒体走 Credits）；Harness 仅个人版 Standard/Pro；团队管理/席位/SSO 不做 | **默认 ★** |
| 3 | DSH 兼容基线 | A. 只做 `^0.4.0-rc.1`；B. 同时兼容 0.2/0.3 | **A ★**：旧版本可继续用 token-plan-full；双版本会显著拖慢并增加回归面 |
| 4 | 包名与 provider id | 包 `dsh-qwen-token-plan-all-in`（或 `@dsh-gis/...`）；provider `qwen-token-plan-allin`；不覆盖内置 pi-ai 4 路由 | **默认 ★**（如需 scope 请指定） |
| 5 | Provider 路线 | A. 自研适配器承载 Responses 内置工具 + Chat，P0 失败则降级；B. 只用内置 pi-ai（放弃服务端内置工具） | **A ★**（B 作为 `registerProvider:false` 下的官方替代） |
| 6 | Harness 计费护栏 | A. 默认 `free-only`，88 折超额与 4 个无免费额度平台服务需显式开启 + 预算；B. 默认允许自动按量 88 折 | **A ★** |
| 7 | 实机验证 | A. 你在 DSH 凭据库存入 `sk-sp-`（与可选 `sk-ws-`）后，我用极小额度跑 Phase 0 探针与最小 live e2e；B. 完全不联网实测，按文档与 mock 实现并标“未验证” | **A ★**（Key 不要贴在对话里；只用 DSH 凭据库/环境变量） |
| 8 | 实时语音形态 | A. V1 本机助手（Host 启动子进程，本机麦克风/扬声器，Key 不进浏览器）；B. Web 页内音频（需 Host WS 中继，工量大） | **A ★**，B 留作后续可选 |
| 9 | 交付方式 | 先本地隔离 profile 安装验收，再决定是否发 npm / GitHub Release；还是直接发布 | **先本地验收再发布 ★** |
| 10 | 旧插件处理 | 你手动停用/卸载旧 4 个；插件只检测提示，不自动禁用 | **默认 ★** |

**确认方式**：回复“按推荐方案执行”（可附带修改项，如“把 1 改成 B”“scope 用 @dsh-gis”）。确认后我按 Phase 0 → 4 实施，每阶段给出可验证结果与风险变更。

---

## 附录：主要依据

- 官方：[Token Plan 概述](https://platform.qianwenai.com/docs/token-plan/overview)、[用量与额度](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota)、[权限与使用规范](https://platform.qianwenai.com/docs/token-plan/token-plan-permissions-and-usage)、[个人版](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)、[Harness 权益](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-harness-benefits)、[接入 Harness 工具](https://platform.qianwenai.com/docs/token-plan/best-practices/built-in-tools)、[团队版](https://platform.qianwenai.com/docs/token-plan/team/token-plan-team-overview)、[接入概览](https://platform.qianwenai.com/docs/token-plan/best-practices/integration-overview)、决策/图像/视频/语音/实时语音各页、[DSH 接入](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/deepseek-harness)。逐条原文与矛盾见 [research/docs.md](research/docs.md)。
- 源码事实、测试与安全审计见 [research/projects.md](research/projects.md)；DSH 0.4 API、slot、不兼容点与未验证清单见 [research/dsh-ext.md](research/dsh-ext.md)。
- 本轮仅调研与方案，未修改任何源项目、未安装插件、未改 profile、未发送真实 API 请求。
