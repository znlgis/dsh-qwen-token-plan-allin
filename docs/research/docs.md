# 千问 Token Plan 官方文档审计（DSH 一站式插件能力边界）

> 审计对象：https://platform.qianwenai.com/docs/token-plan/ 及其关联官方文档（llms.txt / llms-full.txt 索引，检索日期 2026-12-29）。
> 方法：只读抓取官方文档 `.md` 纯文本（个别页面解析 HTML 表格补全截断内容），不登录控制台、不调用真实 API、不安装依赖。全部原文摘录为官方中文短句。
> 范围说明：`token-plan/playbooks/*` 仅抽样交叉验证，不作为能力依据；所有结论以官方页面为准，推断处已标注“推断/待实测”。

## 0. 一页结论（给插件设计者）

| 维度 | 结论 | 关键证据页 |
| --- | --- | --- |
| 目标用户与使用形态 | 仅限在“编程工具和智能体工具”中**交互式**使用；禁止自动化脚本、应用后端、非交互式批量调用；工作流平台（Dify/n8n/Coze）、Postman/Insomnia、自建应用不支持接入 | [permissions](https://platform.qianwenai.com/docs/token-plan/token-plan-permissions-and-usage)、[other-tools](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/other-tools) |
| 地域 | Token Plan 个人版与团队版**仅支持华北 2（北京）**；套餐专属域名为 `token-plan.maas.qianwenaiapi.com`，按量付费地域地址不适用；切换工作台地域无需改 Token Plan 地址 | [overview](https://platform.qianwenai.com/docs/token-plan/overview)、[regions](https://platform.qianwenai.com/docs/developer-guides/getting-started/regions) |
| 两套 Key / 两套域 | 套餐 Key `sk-sp-` + `token-plan.maas.qianwenaiapi.com` 仅用于模型调用、抵扣 Credits；按量付费 Key `sk-ws-`（早期 `sk-`）+ `cn-beijing.maas.qianwenaiapi.com` 用于 Harness 权益 MCP 及按量计费 | [usage-quota](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota)、[harness-benefits](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-harness-benefits) |
| 模型协议 | 文本/视觉/决策类走 OpenAI 兼容 `…/compatible-mode/v1`、Anthropic 兼容 `…/apps/anthropic`；图像/视频/TTS/ASR/实时语音走 DashScope 风格原生端点或 WebSocket；决策模型走 `…/compatible-mode/v1/systemone` | [integration-overview](https://platform.qianwenai.com/docs/token-plan/best-practices/integration-overview)、[other-tools](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/other-tools) |
| 全模态范围 | 文本、视觉理解、图像生成/编辑、视频生成（含 HappyWan 视频编辑/延长）、TTS（非实时）、ASR（非实时）、实时语音对话、决策模型；**不含** Embedding / Rerank、OCR 专项、音乐生成、3D、世界模型、实时 ASR、实时 TTS、语音克隆/音色设计（均未列入 Token Plan 模型清单） | [personal-overview](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)、[team-overview](https://platform.qianwenai.com/docs/token-plan/team/token-plan-team-overview) |
| 内置工具 | 模型自带内置工具 5 个：`web_search`、`web_search_image`、`image_search`、`web_extractor`、`code_interpreter`；**通过 Responses API 自动触发，按 Credits 抵扣**（非 Harness 权益） | [personal-overview](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)、[faq](https://platform.qianwenai.com/docs/token-plan/token-plan-faq) |
| Harness 权益 | 仅个人版 Standard / Pro 赠送，**团队版与 Lite/Essential 不支持**；走按量付费 Key 的 MCP 服务，独立计量、不占 Credits/加油包；免费额度用尽后 88 折后付费；表格列 8 个自研工具 + 4 个平台服务（合计 12 行），**官方文档没有“7 个 MCP 服务”的表述** | [harness-benefits](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-harness-benefits)、[built-in-tools](https://platform.qianwenai.com/docs/token-plan/best-practices/built-in-tools) |
| 免费额度两层 | ① 平台按量免费额度（模型调用额度，独立于 Token Plan，与套餐额度互不相通）；② 个人版 Standard/Pro 的 Harness 权益免费额度（先抵服务自身免费额度，再抵权益额度）；**Token Plan 套餐本身无试用额度/赠送 Token** | [faq](https://platform.qianwenai.com/docs/token-plan/token-plan-faq)、[harness-benefits](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-harness-benefits) |
| 额度阻断 | 套餐 + 加油包用尽后返回 `429 insufficient_quota`，调用被阻断，**不会自动转按量计费**；重置按订阅月而非自然月 1 日，未用完不结转 | [usage-quota](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota) |
| 最大缺口 | TTS/ASR 的 Token Plan 专属端点仅出现在 Token Plan 接入页，官方按量 API 文档仍写 `cn-beijing.maas.qianwenaiapi.com`；是否实际可用、TTS 音色与模型版本是否对齐，需实测核对（见 §6） | [speech-synthesis](https://platform.qianwenai.com/docs/token-plan/best-practices/speech-synthesis)、[speech-recognition](https://platform.qianwenai.com/docs/token-plan/best-practices/speech-recognition) |

---

## 1. 功能清单与证据矩阵

### 1.1 文本对话 / 多模态理解（Token Plan 套餐内，走 Credits）

| 能力 | 是否属于 Token Plan | Key 类型 | 计费 | 端点/协议 | 地域 | 个人/团队差异 | 官方原文与 URL |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 文本生成 + 推理（含思考模式 `enable_thinking`/`reasoning_effort`/`thinking_budget`） | 是 | `sk-sp-` | Credits（输入/缓存/输出 Token 计价；部分模型夜间或空闲时段折扣） | OpenAI Chat Completions `https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1`；Anthropic Messages `https://token-plan.maas.qianwenaiapi.com/apps/anthropic` | 仅北京 | 模型集合不同（见 §1.6）；团队版人多席位管理 | “兼容 OpenAI 和 Anthropic 协议，任何支持自定义 Base URL 和 API Key 的工具均可接入”（[faq](https://platform.qianwenai.com/docs/token-plan/token-plan-faq)）；Base URL 见 [other-tools](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/other-tools) |
| 视觉理解（图片输入） | 是（部分模型） | `sk-sp-` | Credits | 同上，多模态消息入参 | 仅北京 | 个人版：qwen4-max、qwen4-35b-a3b、qwen3.8-max/flash、qwen3.7-plus、qwen3.6-flash、deepseek-v4.1-flash 系列、glm-5.4；团队版另含 kimi 系列、qwen3.6-plus、MiniMax-M2.5 等 | “qwen4-max、qwen3.7-plus 等模型具备视觉理解能力…可直接处理图片输入”；纯文本模型可用 Skill 代调视觉模型（[add-vision-skill](https://platform.qianwenai.com/docs/token-plan/best-practices/add-vision-skill)） |
| `auto` 智能路由 | 是 | `sk-sp-` | Credits | 同上 | 仅北京 | 两侧均支持 | “平台提供的智能模型，按请求内容自动匹配底层模型”；“`auto` 模型不支持 `tool_choice`、`thinking.budget_tokens`（Anthropic 兼容）和 `thinking_budget`（OpenAI 兼容）参数”（[personal-overview](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)） |
| 视觉理解“代调”方案（给纯文本模型加 Skill/Agent） | 是，依赖 Token Plan 内的视觉模型 | `sk-sp-` | Credits | 由 Agent 切换模型调用 | 仅北京 | 通用（示例用 qwen3.7-plus） | “运行图片理解 Skill 会消耗 Token Plan Credits，无其他收费项”（[add-vision-skill](https://platform.qianwenai.com/docs/token-plan/best-practices/add-vision-skill)） |
| OpenAI Responses API（内置工具触发通道） | 是（Token Plan 的模型内置工具经此触发） | `sk-sp-` | Credits | Responses API（文档仅给协议名，未给 Token Plan 域下完整路径） | 仅北京 | 个人/团队均支持 | “模型内置工具是模型自带能力，通过 Responses API 调用模型时自动触发，按 Credits 抵扣，无需单独接入”（[personal-overview](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)；[team-overview](https://platform.qianwenai.com/docs/token-plan/team/token-plan-team-overview) 同） |

### 1.2 内置工具（Token Plan 套餐内，按 Credits，不占 Harness 权益）

| 工具能力 | 工具名（官方表格） | 是否属于 Token Plan | Key / 计费 | 触发协议 | 限制/备注 | 原文与 URL |
| --- | --- | --- | --- | --- | --- | --- |
| 联网搜索 | `web_search` | 是（个人版、团队版均支持） | `sk-sp-`；Credits | Responses API 自动触发 | 可单独启用；playbook 示例 `tools:[{"type":"web_search"}]` | “模型内置工具是模型自带的扩展能力，包括联网搜索、文搜图、图搜图、网页抓取和代码解释器。通过 Responses API 调用模型时自动触发，按 Credits 抵扣。个人版和团队版均支持”（[faq](https://platform.qianwenai.com/docs/token-plan/token-plan-faq)） |
| 文搜图 | `web_search_image` | 是 | 同上 | 同上 | 文档未给单独参数 | 同上；[personal-overview](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview) 工具表 |
| 图搜图 | `image_search` | 是 | 同上 | 同上 | 文档未给单独参数 | 同上 |
| 网页抓取 | `web_extractor` | 是 | 同上 | 同上 | 必须与 `web_search` 一起启用，两者均按成功调用次数抵扣；抓回正文整体进入输入 | “`web_extractor` 必须与 `web_search` 一起启用，两者都按成功调用次数抵扣，抓回的网页正文会整体进入输入”（[web-extract playbook](https://platform.qianwenai.com/docs/token-plan/playbooks/token-plan-playbook-web-extract)） |
| 代码解释器 | `code_interpreter` | 是 | 同上 | 同上 | 文档未给 Token Plan 专属参数；按量付费文档说明代码解释器仅支持流式（Responses API 无此限制） | [personal-overview](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)；[pricing](https://platform.qianwenai.com/docs/developer-guides/getting-started/pricing#内置工具) |

注意：同名“联网搜索/图像生成/语音合成/语音识别/视频生成/代码解释器”在 Harness 权益中是另一套通过按量付费 Key 调用的 MCP 服务。“Harness 权益中的同名工具通过按量付费 API Key（`sk-ws-` 开头…）调用，计入 Harness 权益额度，不占用 Credits”（[faq](https://platform.qianwenai.com/docs/token-plan/token-plan-faq)）。

### 1.3 决策模型（Token Plan 套餐内，按 Credits）

| 项 | 内容 | 原文/URL |
| --- | --- | --- |
| 模型 ID | `decision-model`（领域模型；个人版和团队版均支持） | “decision-model 已上线 Token Plan，个人版和团队版均支持。模型能力为文本生成、视觉理解，调用消耗 Credits”（[product-updates 2026-12-02](https://platform.qianwenai.com/docs/token-plan/token-plan-product-updates)） |
| 端点 | `POST https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/systemone` | [decision-model](https://platform.qianwenai.com/docs/token-plan/best-practices/decision-model) |
| 鉴权 | `Authorization: Bearer $ANTHROPIC_AUTH_TOKEN`，值为 `sk-sp-` 套餐 Key | 同上 |
| 请求体 | `model`、`state`（文本/对象/数组）、`image`（URL 或 Base64 Data URL）、`images`（多图）、`questions`（key 自定义，type 为 `choice`/`noul`/`score`，含 `instructions`、`criteria`） | 同上 |
| 返回 | `answers`（按问题 key）：`choice`、`noul`（P(yes) 0-1）、`score`（等级加权期望）、`probabilities`、`confidence`、`legend`；`usage.input_tokens`、`request_id`、`latency_ms` | 同上 |
| 图像输入上限 | 每个问题最多 4 张图，每个请求最多 16 张图；本地图转 `data:image/png;base64,...` | 同上 |
| 上下文 | 最大输入/上下文 268,288；最大输出“—”（无自然语言输出） | [decision-model-stable 模型页](https://platform.qianwenai.com/docs/models/decision-model-stable) |
| 错误处理 | `401` 检查 Key；`422` 请求体校验失败；`429`/`529` 退避重试 | [decision-model](https://platform.qianwenai.com/docs/token-plan/best-practices/decision-model) |

### 1.4 图像 / 视频 / 语音 / 实时语音（Token Plan 套餐内，按 Credits，走原生接口）

| 能力 | 模型（Token Plan 清单） | 端点 / 协议 | Key | 计费 | 个人/团队差异 | 原文/URL |
| --- | --- | --- | --- | --- | --- | --- |
| 图像生成/编辑 | `qwen-image-3.0-pro`、`wan2.7-image`、`wan2.7-image-pro`（个人）；团队另含 `qwen-image-2.0`、`qwen-image-2.0-pro` | `POST https://token-plan.maas.qianwenaiapi.com/api/v1/services/aigc/multimodal-generation/generation`；请求体 `model`、`input.messages[0].content[0].text`、`parameters.size`（如 `1024*1024`）；返回 `output.choices[0].message.content[0].image`、`usage.image_count/width/height` | `sk-sp-`（示例用 `Authorization: Bearer $ANTHROPIC_AUTH_TOKEN`） | Credits，“计费按实际输出图片数量计算” | 团队版多 2.0 / 2.0-pro；`qwen-image-2.0-pro`、`qwen-image-2.0` 标注“团队版专属” | [image-generation](https://platform.qianwenai.com/docs/token-plan/best-practices/image-generation) |
| 视频生成（提交/查询） | `happyhorse-1.1-t2v`、`happyhorse-1.1-i2v`、`happyhorse-1.1-r2v`、`wan3.0-video`、`happywan`（个人/团队均有） | 提交 `POST …/api/v1/services/aigc/video-generation/video-synthesis`（需 `X-DashScope-Async: enable`）；查询 `GET …/api/v1/tasks/{task_id}`；返回 `output.task_id`、`output.video_url`；状态 `PENDING/RUNNING/SUCCEEDED/FAILED/CANCELED/UNKNOWN`；`task_id` 有效期 24h | `sk-sp-` | Credits，异步完成后统一结算；“视频生成消耗高于图像和语音合成” | 两侧模型一致 | [video-generation](https://platform.qianwenai.com/docs/token-plan/best-practices/video-generation) |
| 语音合成（TTS，非实时） | `qwen-audio-3.0-tts-plus`（个人/团队均有） | `POST https://token-plan.maas.qianwenaiapi.com/api/v1/services/audio/tts/SpeechSynthesizer`；请求体 `model`、`input.text`、`input.voice`、`input.format`（mp3/pcm/wav/opus，默认 mp3）、`input.sample_rate`（默认 22050）；返回 `output.audio.url`、`output.audio.expires_at`、`usage.characters` | `sk-sp-` | Credits，“计费按有效字符数计算” | 两侧模型一致 | [speech-synthesis](https://platform.qianwenai.com/docs/token-plan/best-practices/speech-synthesis) |
| 语音识别（ASR，非实时） | `qwen-audio-3.0-asr-flash`（个人/团队均有） | `POST https://token-plan.maas.qianwenaiapi.com/api/v1/services/aigc/multimodal-generation/generation`；请求体 `model`、`input.messages[0].content[0].input_audio.data`（URL 或 `data:audio/{format};base64,...`）、`parameters.format`（必填）、`parameters.sample_rate`（可选）、`parameters.language_hints`（最多 4 个）；返回 `output.text`、`output.sentence.text/words`、`usage.duration` | `sk-sp-` | Credits（按音频时长计量，文档未在 TP 页列单价） | 两侧模型一致；仅非实时 | [speech-recognition](https://platform.qianwenai.com/docs/token-plan/best-practices/speech-recognition) |
| 实时语音对话 | `qwen-audio-3.0-realtime-plus`（个人/团队均有） | `wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime?model=qwen-audio-3.0-realtime-plus`；`Authorization: Bearer …`；事件 `session.update`（modalities、voice、instructions、input/output_audio_format、turn_detection）、`input_audio_buffer.append`、`response.audio.delta`、`response.audio_transcript.delta/done`、`conversation.item.input_audio_transcription.completed`；输入 16kHz/输出 24kHz PCM 单声道 | `sk-sp-` | Credits（按输入/输出音频与文本 Token 计量，见 pricing 语音对话规则） | 两侧模型一致；需 Python 3.9+、麦克风/扬声器 | [realtime-voice](https://platform.qianwenai.com/docs/token-plan/best-practices/realtime-voice) |
| 语音合成/语音识别的限制 | 非实时 ASR 单次 ≤5 分钟；支持 wav/mp3/opus 等；TTS 音色需与模型版本匹配 | — | — | — | — | 各页“限制”章节 |

### 1.5 Harness 权益：MCP 服务、免费额度与工具名（仅个人版 Standard/Pro）

| 分类 | 工具/服务名（官方中文） | Standard 每月额度 | Pro 每月额度 | 是否属 Token Plan | Key | 计费 | 官方原文/URL |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 自研工具 | 联网搜索增强版（MCP 示例名 `EnhancedSearch`，URL `…/api/v1/mcps/EnhancedSearch/mcp`） | 100 次 | 500 次 | 个人版 Standard/Pro 附赠权益，非套餐 Credits | `sk-ws-` 按量付费 Key（早期 `sk-`） | 免费额度→超出 88 折后付费；不占 Credits/加油包 | [harness-benefits](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-harness-benefits)；[built-in-tools](https://platform.qianwenai.com/docs/token-plan/best-practices/built-in-tools) |
| 自研工具 | 垂类搜索 | 100 次 | 500 次 | 同上 | 同上 | 同上 | 同上 |
| 自研工具 | 网页解析（MCP 示例名 `WebFetch`，URL `…/api/v1/mcps/WebFetch/mcp`） | 1,000 次 | 5,000 次 | 同上 | 同上 | 同上 | 同上；[external-invocation](https://platform.qianwenai.com/docs/agent-infra/mcp/external-invocation) |
| 自研工具 | 图像生成 | 20 张 | 50 张 | 同上 | 同上 | 同上 | 同上 |
| 自研工具 | 语音合成 | 1 万字符 | 1 万字符 | 同上 | 同上 | 同上 | 同上 |
| 自研工具 | 语音识别 | 5 小时 | 5 小时 | 同上 | 同上 | 同上 | 同上 |
| 自研工具 | 视频生成 | —（无免费额度） | — | 同上 | 同上 | 仅 88 折后付费 | 同上 |
| 自研工具 | 代码解释器（official-services 示例为 MCP 服务，未给 slug；模型内置工具名 `code_interpreter`） | 100 次 | 500 次 | 同上 | 同上 | 同上 | 同上；[official-services](https://platform.qianwenai.com/docs/agent-infra/mcp/official-services) |
| 千问AI平台知识库 | 知识库 RAG | — | — | 同上 | 同上 | 88 折后付费 | 同上 |
| 千问AI平台记忆库 | 记忆库 Memory | — | — | 同上 | 同上 | 88 折后付费 | 同上 |
| 千问AI平台全托管智能体 | 托管智能体 Managed Agent | — | — | 同上 | 同上 | 88 折后付费 | 同上 |
| 千问AI平台沙箱 | 云沙箱 Harness Agent | — | — | 同上 | 同上 | 88 折后付费 | 同上 |

**关于“7 个 MCP Harness 权益服务及工具名”的核对结论：**
- 官方文档**没有任何“7 个 MCP 服务”的计数**；Harness 权益表实际列出 **8 个自研工具 + 4 个平台服务 = 12 行**（[harness-benefits](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-harness-benefits)）。
- 文档明确给出的 MCP 服务标识/地址仅：`EnhancedSearch`（联网搜索增强版）、`WebFetch`（联网抓取/网页解析），以及正文提到的“代码解释器 MCP 服务”；全站 `llms-full.txt` 中出现的 `/api/v1/mcps/<name>` 仅 `EnhancedSearch`、`WebFetch`、`amap-maps`、`mcp-a1b2c3d4e5f6g7h8`（后两者是通用/示例，非 Harness 权益清单）。完整服务名与工具名需登录 MCP 商店卡片查看。
- “这些工具均为千问AI平台 MCP 商店的 One Key MCP 服务，用**按量付费 API Key** 直接鉴权”（[built-in-tools](https://platform.qianwenai.com/docs/token-plan/best-practices/built-in-tools)）；“其他 Harness 权益工具的 MCP 地址同样在 MCP 商店对应服务详情页的外部调用区域获取”。
- 8 个自研工具中，文档**未枚举**图像生成、语音合成、语音识别、垂类搜索、视频生成这些 MCP 服务的 slug 与各自工具名（tool name），仅给了额度。
- 平台服务（知识库/记忆库/Managed Agent/Sandbox）在表中列在 Harness 权益下，但文档未说明其具体 MCP 工具名。

### 1.6 模型清单与个人/团队差异（Token Plan 支持范围）

**个人版支持（[personal-overview](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)，共 29 个 ID）：**
- 千问：`auto`、`qwen4-max`、`qwen4-35b-a3b`、`qwen3.8-max`、`qwen3.8-flash`、`qwen3.7-max`、`qwen3.7-plus`、`qwen3.6-flash`、`qwen-image-3.0-pro`、`qwen-audio-3.0-tts-plus`、`qwen-audio-3.0-realtime-plus`、`qwen-audio-3.0-asr-flash`
- 万相：`wan2.7-image`、`wan2.7-image-pro`、`wan3.0-video`
- DeepSeek：`deepseek-v4.1-flash-1214`、`deepseek-v4.1-flash-1017`、`deepseek-v4.1-flash`、`deepseek-v4-pro`、`deepseek-v4-pro-0813`、`deepseek-v4-flash-0731`
- 智谱：`glm-5.4`、`glm-5.3`、`glm-5.2`
- HappyHorse：`happyhorse-1.1-i2v`、`happyhorse-1.1-t2v`、`happyhorse-1.1-r2v`
- HappyWan：`happywan`
- 领域模型：`decision-model`

**团队版支持（[team-overview](https://platform.qianwenai.com/docs/token-plan/team/token-plan-team-overview)，共 39 个 ID）：** 在个人版基础上**多出**：`qwen3.6-plus`、`qwen-image-2.0`、`qwen-image-2.0-pro`、`kimi-k3.1-pro`、`kimi-k2.7-code`、`kimi-k2.6`、`kimi-k2.5`、`MiniMax-M2.5`、`glm-5.1`、`glm-5`；其余同个人版。

**核对要点与文档不一致：**
- 团队概览正文称支持“文本生成、图像生成、视频生成、语音识别与实时语音对话模型”，但模型表**未列语音合成 `qwen-audio-3.0-tts-plus`**（个人版有）；而 `integration-overview`/`speech-synthesis` 的“更多模型以个人版和团队版支持的模型为准”容易让读者以为团队版也有 TTS。需实测确认团队版 TTS 是否可用（§6）。
- `qwen4-max-preview` 已于 2026-11-25 10:00（UTC+8）下线，原 ID 自动路由至 `qwen4-max`、按 `qwen4-max` 计费（[product-updates](https://platform.qianwenai.com/docs/token-plan/token-plan-product-updates)）。
- 官方未发布“每模型每百万 Token 对应多少 Credits”的公开价目表；`model-prices` 是按量计费（元）价，仅提示“单次请求 Credits 消耗异常高时如何排查（适用于 Token Plan）”。Credits 只能靠控制台用量统计或运行短任务估算（[usage-quota](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota)）。

### 1.7 明确**不属于** Token Plan 的能力（避免误装进“全功能”插件）

| 能力 | 证据 | 说明 |
| --- | --- | --- |
| Embedding / Rerank（text-embedding-v4、qwen3-rerank 等） | Token Plan 个人/团队模型表均无 embedding/rerank；[model-list-embedding-reranking](https://platform.qianwenai.com/docs/models/model-list-embedding-reranking) 为按量模型目录 | 只能在按量计费体系用 `sk-ws-`/`sk-` Key 单独调用，不走 Credits，也不是 Harness 权益 |
| 实时语音识别（streaming / realtime ASR）、实时 TTS | Token Plan 仅列 `qwen-audio-3.0-asr-flash`（非实时）与 `qwen-audio-3.0-tts-plus`（非实时）；`speech-recognition` 明确“当前提供非实时语音识别模型” | 其他 ASR/TTS 型号属按量计费，未列入套餐 |
| 音色克隆、音色设计（voice-enrollment / qwen-voice-enrollment） | Token Plan 未列相关模型；playbook 却建议改 `cosyvoice-v3-flash`（不在 Token Plan 模型表） | 需实测/控制台确认；文档口径混乱（§6） |
| 音乐生成（HappyShrimp）、3D（Tripo）、世界模型（HappyOyster）、OCR 专项、翻译专项、GUI-Plus、通话分析等 | 未出现在 Token Plan 个人/团队模型表 | 仅按量计费模型目录提供 |
| 实时语音对话的“文本+语音混合输出/工具调用”完整能力 | `qwen-audio-3.0-realtime-plus` 模型页支持 Function Calling、联网搜索，但 Token Plan 的客户端示例只用到 `modalities:["audio","text"]`、语音输入输出；“当前方案只处理语音输入和输出” | 插件若要暴露工具调用，需自行扩展 WebSocket 事件，官方未给 Token Plan 侧示例 |
| `qwen-audio-3.0-asr-flash` 说话人分离 | 模型能力表标“说话人分离：不支持” | 只有 `qwen-audio-3.1-asr-flash` 支持，但不在 Token Plan 清单 |
| 批处理 Batch / Batch Chat、模型微调、模型部署、应用开发（RAG/Memory/Managed Agent/Sandbox 自建） | 这些在按量计费体系；Harness 权益只是调用平台托管服务的折扣/额度 | 不走 Token Plan Credits |

### 1.8 使用范围与合规边界（插件必须遵守）

- **允许**：“仅限在编程工具和智能体工具（如 Claude Code、Grok Build、Qwen Code、Qoder、OpenClaw 等）中交互式使用”；“模型通过工具的扩展机制（Skill、Slash Command 或 Agent）接入，工具内交互式发起的调用属于正常使用”（[permissions](https://platform.qianwenai.com/docs/token-plan/token-plan-permissions-and-usage)）。
- **禁止**：“不可用于自动化脚本、自定义应用程序后端或任何非交互式批量调用场景”；“将 Token Plan 套餐 API Key 用于允许范围之外的调用可能被视为违规或滥用，可能会导致订阅被暂停或 API Key 被封禁”（[permissions](https://platform.qianwenai.com/docs/token-plan/token-plan-permissions-and-usage)）。
- **不支持的工具类型**：工作流/自动化平台（Dify、n8n、Coze 等）、API 测试工具（Postman、Insomnia 等）、自定义应用程序（直接在自动化脚本、应用后端代码中调用 API）（[other-tools](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/other-tools)）。
- **Key 共享**：“API Key 仅限订阅人本人使用，不可共享或公开泄露”；个人版同一 Key 可配到本人多台设备（[permissions](https://platform.qianwenai.com/docs/token-plan/token-plan-permissions-and-usage)）。
- **数据政策**：个人版“使用期间，模型输入以及模型生成的内容将用于服务改进与模型优化”；团队版“不会使用对话数据训练模型”（[permissions](https://platform.qianwenai.com/docs/token-plan/token-plan-permissions-and-usage)）。
- **地域**：个人版/团队版“目前仅支持华北 2（北京）”；“如需从海外调用，请确认符合当地法律法规要求”（[team-overview](https://platform.qianwenai.com/docs/token-plan/team/token-plan-team-overview)）。

---

## 2. 官方 DSH 接入说明原文要点与配置样例

**来源：** [DeepSeek Harness 接入页](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/deepseek-harness)

### 2.1 原文要点

1. 定位：`DeepSeek Harness（DSH）`——“开源插件化 Agent 框架，Web UI 与命令行双模式”（[overview](https://platform.qianwenai.com/docs/token-plan/overview)）；DSH 接入页描述为“在 DeepSeek Harness（DSH）中使用千问AI平台模型”。
2. 安装：“安装 Node.js（v22.19.0 或 v24.0.0 及以上版本）”；“在终端中执行 `npx @deepseek-ai/dsh web`”或 `dsh web`，默认 `http://127.0.0.1:3080`。
3. 获取 Key：Token Plan 个人版在 API Keys 页获取专属 Key；团队版由所有者/管理员分配席位并提供 Key；按量计费使用按量付费 Key。
4. **Web UI 配置**：设置 → 模型 → 添加模型提供商。
   - Token Plan：在“第三方模型提供商”中，个人版选 `qwen-token-plan-individual-cn`，团队版选 `qwen-token-plan-cn`；“填写密钥前，请确认提供商的接入域名为 `token-plan.maas.qianwenaiapi.com`。模型列表由内置目录提供。若找不到个人版，请升级 DeepSeek Harness，确保其内置的 pi-ai 版本不低于 1.7.0”。
   - 自定义兜底：Provider ID `qianwen-token-plan`、显示名称 `Qianwen AI Platform`、基础 URL `https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1`、协议 OpenAI Chat Completions、Key 为 Token Plan Key、模型填个人/团队版支持的文本生成模型。
   - 按量计费：Provider ID `qianwen`、基础 URL `https://cn-beijing.maas.qianwenaiapi.com/compatible-mode/v1`、按量 Key、模型如 `qwen3.8-max`、`qwen3.8-flash`。
5. **配置文件路径**：`~/.dsh/profiles/web/cordis.patch.yml`；启动前设置 `DASHSCOPE_API_KEY` 环境变量。
6. **模型参数提示**：“使用 qwen4-max 时，需要显式缓存可添加 `compat.cacheControlFormat: anthropic`；需要更高输出可设置 `maxTokens: 262144`。qwen4-max 的上下文长度为 1M Token；非思考模式最大输出 131,072 Token，思考与最终回答合计最大 262,144 Token；默认 `reasoning_effort=high`、`thinking_budget=131072`。”
7. **关键兼容开关**：`compat.supportsDeveloperRole: false`。原因：“推理模型的系统提示词会以 `developer` 角色发送，千问AI平台 OpenAI 兼容接口的 Chat Completions 协议只接受 `system`、`assistant`、`user`、`tool` 和 `function` 角色，因此请求被拒绝”；“Web UI 的设置表单没有该字段，需要编辑 `cordis.patch.yml`”；“部分旧版本（例如 DSH 0.1）不支持该开关，请升级到最新版本”。
8. **常见问题**：`Fetch available models` 返回 401——“Token Plan 内置提供商直接读取模型目录，无需请求 `GET /models`。自定义提供商在密钥无效或接入地址不支持获取模型列表时可能返回 401 或 404”；`MISSING_CREDENTIAL`——重新输入 Key 或确认 `DASHSCOPE_API_KEY`；配置后找不到模型——重启 DSH，或在模型目录中添加模型 ID。

### 2.2 配置文件样例（官方个人版）

```yaml
- id: llm-pi-ai
  config:
    providers:
      qianwen-token-plan:
        apiKeyEnv: DASHSCOPE_API_KEY
        api: openai-completions
        baseURL: https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1
        compat:
          supportsDeveloperRole: false
        models:
          - id: auto
          - id: qwen4-max
          - id: qwen4-35b-a3b
          - id: qwen3.8-max
          - id: qwen3.8-flash
          - id: qwen3.7-max
          - id: qwen3.7-plus
          - id: qwen3.6-flash
          - id: deepseek-v4.1-flash
          - id: deepseek-v4.1-flash-1017
          - id: deepseek-v4.1-flash-1214
          - id: deepseek-v4-pro
          - id: deepseek-v4-pro-0813
          - id: deepseek-v4-flash-0731
          - id: glm-5.4
          - id: glm-5.3
          - id: glm-5.2
```

团队版样例与个人版差异：模型列表改为 `auto`、`qwen4-max`、`qwen4-35b-a3b`、`qwen3.8-max`、`qwen3.8-flash`、`qwen3.7-max`、`qwen3.7-plus`、`qwen3.6-plus`、`qwen3.6-flash`、`deepseek-v4.1-flash`、`deepseek-v4.1-flash-1017`、`deepseek-v4.1-flash-1214`、`deepseek-v4-pro`、`deepseek-v4-pro-0813`、`deepseek-v4-flash-0731`、`kimi-k2.7-code`、`kimi-k2.6`、`kimi-k2.5`、`glm-5.4`、`glm-5.3`、`glm-5.2`、`glm-5.1`、`glm-5`、`MiniMax-M2.5`。

### 2.3 DSH 接入页的缺口（对照 Token Plan 全能力）

- **只配了文本/视觉模型**：个人版与团队版配置清单均未包含 `qwen-image-*`、`wan2.7-image*`、`wan3.0-video`、`happyhorse-*`、`happywan`、`qwen-audio-3.0-tts-plus`、`qwen-audio-3.0-asr-flash`、`qwen-audio-3.0-realtime-plus`、`decision-model`；这些需按 §1.3–1.5 的扩展机制接入。
- **清单过时/不全**：团队版官方配置漏了模型表里的 `kimi-k3.1-pro`、`qwen-image-2.0`、`qwen-image-2.0-pro`；个人版配置漏了 `qwen-image-3.0-pro` 与语音/视频模型（若按“仅文本”理解则合理，但页面未明说）。
- **未提内置工具**：DSH 接入页没有提 `web_search`/`web_extractor`/`code_interpreter` 等 Responses 内置工具如何启用；若 DSH 走 OpenAI Chat Completions 协议则不会触发内置工具（官方仅说“通过 Responses API 调用模型时自动触发”）。
- **未提 Harness 权益**：DSH 接入页只讲模型调用；Harness 权益 MCP 需用 `sk-ws-` Key 单独按 `built-in-tools` 配置（与 DSH 的模型 Provider 配置是两套凭证）。

---

## 3. 额度与扣减规则

### 3.1 套餐与价格（个人版，[personal-overview](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)）

| 档位 | 定价 | 每月限额 | 建议并发 Agent | 权益 |
| --- | --- | --- | --- | --- |
| Lite | 39 元/月（新用户限时价 19.5 元/月） | 20,000 Credits | 1-2 个 | 文本、视觉等模型；联网搜索等内置工具；适配主流工具 |
| Essential | 79 元/月（新用户限时价 39.5 元/月） | 45,000 Credits | 2-3 个 | Lite 全部权益 |
| Standard | 139 元/月 | 80,000 Credits | 3-4 个 | Lite 全部权益 + 赠送 Harness 权益 |
| Pro | 312 元/月 | 200,000 Credits | 6-8 个 | Standard 全部权益 + 更高的并发上限 + 赠送 Harness 权益 |

- 新用户限时价有效期至 2027-01-01 00:00:00（UTC+8），按“同一用户”判定，不按单个账号；需同一用户下全部账号均未购买过 Token Plan 个人版。
- 个人版加油包：100 元/个/月，含 20,000 Credits；需先有有效套餐，最多同时持有 5 个；不占套餐月额度，有效期 1 个月，到期未用自动作废，不支持退款。
- 2026-11-09 20:00 起四档额度上调：Lite 11,500→20,000；Essential 25,500→45,000；Standard 45,000→80,000；Pro 180,000→200,000，Pro 价格 499→312 元/月（[changelog](https://platform.qianwenai.com/docs/changelog/token-plan-credits-1109)）。
- 个人版**暂不支持退订**、不支持降配；到期后全部 API Key 不可用，重新购买后恢复可用无需重配。

### 3.2 套餐与价格（团队版，[team-overview](https://platform.qianwenai.com/docs/token-plan/team/token-plan-team-overview)）

| 席位类型 | 价格 | 额度 | 适用场景 |
| --- | --- | --- | --- |
| 标准席位 | ¥150/席位/月（FAQ 示例提到原价 ¥198/月） | 25,000 Credits/席位/月 | 轻度使用 |
| 高级席位 | ¥550/席位/月 | 100,000 Credits/席位/月 | 日常高频 |
| 尊享席位 | ¥1,298/席位/月 | 250,000 Credits/席位/月 | 重度核心开发者 |

- 团队版加油包：¥5,000/个，625,000 Credits/个，有效期 1 个月，到期未用清零；跨席位共享；多个包优先抵扣最近到期的；所有者/管理员可为成员设置“加油包可用额度上限”（每 24 小时仅可设置一次）。
- 团队版可购买多个席位，最多 1,000 个席位；按席位退订（已有用量消耗的席位不可退订），退款原路退回预计 1-3 个工作日；不支持降配；续费不增加当前周期额度。
- 团队版**不支持 Harness 权益**，且**不承诺个人版同款夜间/空闲时段折扣**（团队模型表只写空闲时段 DeepSeek 五折，未写 Qwen 夜间 4 折；个人版页两者都写了）。

### 3.3 两层免费额度与抵扣顺序

**第一层：平台按量计费免费额度（与 Token Plan 无关）**
- “免费额度、资源包、节省计划和账户余额：属于千问AI平台按量计费体系，**与 Token Plan 额度相互独立**”（[usage-quota](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota)）。
- “Token Plan 套餐本身不提供试用额度，也不包含免费赠送的 Token 额度。千问AI平台针对部分模型提供独立的免费额度，可以在工作台查询可用免费额度的模型列表”（[faq](https://platform.qianwenai.com/docs/token-plan/token-plan-faq)）。
- 新人免费额度仅适用于华北 2（北京）指定模型，可在“权益 → 模型调用额度”开启“免费额度用尽即停”（[pricing](https://platform.qianwenai.com/docs/developer-guides/getting-started/pricing)）。

**第二层：Harness 权益免费额度（仅个人版 Standard/Pro）**
- “先抵扣对应服务本身的免费额度（如各产品自带的试用/新用户额度），再抵扣 Token Plan 附赠的权益额度；权益额度用尽后，超出部分按对应服务的折扣价继续按量计费”（[harness-benefits](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-harness-benefits)）。
- “后付费 88 折：免费额度用尽后，超出部分按原目录价 88 折继续计费”；“不占用 Credits：Harness 权益消耗独立计量，不从套餐 Credits 或加油包抵扣”。
- “加油包能否抵扣 Harness 服务的费用？不能。加油包仅用于补充 Token Plan 套餐的模型 Credits 额度”。
- 刷新：`harness-benefits` 写“每月免费额度按订阅周期发放，未用完的额度不结转，具体刷新规则以控制台为准”；官方未给出与套餐月完全一致的逐日规则。

**Token Plan 套餐 Credits 抵扣顺序（[usage-quota](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota)）：**
1. 优先抵扣当前订阅月的套餐额度；团队版为当前席位的月度额度。
2. 套餐额度用尽后，个人版自动抵扣加油包额度；团队版从加油包抵扣，多个包优先最近到期的。
3. 可用额度用尽后，消耗 Credits 的调用被阻断，**不会自动转为按量计费**；可等待下一订阅月重置、升级套餐/席位或购买加油包。

### 3.4 重置、升级、续费与换算

- **重置**：按订阅月自动重置，“重置时间取决于订阅日期，不是每月 1 日”；订阅月内未用完不结转（[usage-quota](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota)）。
- **升级公式**：
  - `升级后当前周期总额度 = 升级前实际有效额度 + 升级后当前周期新增额度`
  - `新增额度 = 剩余秒数 ÷ 2,592,000 × (升级后月额度 − 升级前月额度)`，向上取整
  - `升级补差金额 = (新档位价格 − 旧档位价格) × 剩余秒数 ÷ 30 天总秒数`
  - 示例：Lite 20,000 → Essential 45,000，剩 65.4167% 周期，新增 16,355，总额度 36,355；已用 4,200 时已用百分比由 21.0% 降至 11.55%。
- **续费**：仅延长有效期，不增加当前周期额度；“即使本月额度已经用完，也要等到下一个订阅月开始时，套餐月额度才会恢复”。
- **升级不清零**：已用 Credits 持续累计，不重置。
- **Credits 换算**：`Credits ≠ Token`；由输入 Token、缓存 Token、输出 Token 共同决定，按模型单价计；文档以团队版 `qwen3.6-plus` 为例：输入 8,349 → 1.67，缓存 40,794 → 0.82，输出 573 → 0.69，合计约 3.18 Credits（[usage-quota](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota)）。
- **影响消耗因素**：模型单价、上下文长度、思考模式、工具调用（内置工具、MCP、子任务增加模型调用次数）、缓存命中；异步视频任务完成后统一结算，集中提交可能快速触顶。
- **时段折扣**：
  - 个人版 Qwen 夜间折扣：`qwen3.8-max`、`qwen3.8-flash` 每晚 22:00–次日 08:00 享 4 折。
  - DeepSeek 空闲时段：周一至周五 9:00–12:00、14:00–18:00（UTC+8）为高峰，其余时段为空闲（周末含调休补班、法定节假日全天）；`deepseek-v4-pro-0813`、`deepseek-v4-flash-0731`、`deepseek-v4.1-flash-1214`、`deepseek-v4.1-flash-1017`、`deepseek-v4.1-flash` 享 5 折。
  - “具体模型、折扣和活动有效期见”个人/团队模型页，平台可调整。
- **并发与限流**：个人版建议并发 Lite 1-2 / Essential 2-3 / Standard 3-4 / Pro 6-8 个 Agent；团队版存在并发限制、动态调整；“限流阈值会根据整体负载动态调整…套餐限流额度不支持提升”。
- **错误区分**：`429 insufficient_quota`（额度用尽）vs `429 Requests rate limit exceeded`（限流）vs 并发限制 vs `401/403/404` 配置错误；“403 AccessDenied.Unpurchased”=调用了仅团队版支持的模型。

### 3.5 API Key 管理

- `sk-sp-` 开头为 Token Plan 套餐 Key；“每个 API Key 只在创建或重置时完整显示一次”。
- 个人版每账号最多 5 个（1 主 + 最多 4 副）；团队版每席位最多 5 个；同订阅/席位下全部 Key 共享额度；多建 Key 不增加 Credits。
- 主 Key 不可删除；副 Key 可改名、删除（立即失效无法找回）；每个 Key 可单独重置、只影响自身；主副 Key 可调用模型相同。
- 订阅到期/席位退订/收回席位后，全部 Key 暂时不可用；续费/重购/重新分配后原 Key 恢复可用。

---

## 4. 没有公开 API 或仅客户端可用的能力

| 能力 | 文档状态 | 对“一站式插件”的含义 | URL |
| --- | --- | --- | --- |
| Harness 权益工具清单、额度与折后价 | 只在登录后的 Token Plan 控制台“Harness 权益用量”页签可见；对外文档只有额度表，未给完整 MCP 服务名/tool name/单价 | 插件无法静态枚举全部 Harness 工具；只能引导用户去控制台/MCP 商店复制接入地址 | [built-in-tools](https://platform.qianwenai.com/docs/token-plan/best-practices/built-in-tools) |
| MCP 商店服务目录 | `https://www.qianwenai.com/hub/mcp` 为客户端渲染页面，文档未提供静态清单；服务由平台托管、One Key 鉴权 | 可用已知 `EnhancedSearch`、`WebFetch` 模板，其余需用户粘贴 | [official-services](https://platform.qianwenai.com/docs/agent-infra/mcp/official-services) |
| 实时语音对话 | 有 WebSocket 协议与客户端脚本，但无 HTTP 接口；“需要麦克风和扬声器”；“当前方案只处理语音输入和输出”；“Agent 工具的 Bash 调用有超时限制。长时间对话建议将脚本作为独立进程运行，或封装为 MCP server” | 插件需本地音频设备与长连接管理，不能仅靠 HTTP 工具封装 | [realtime-voice](https://platform.qianwenai.com/docs/token-plan/best-practices/realtime-voice) |
| 语音合成/识别 | 仅非实时；ASR 单次 ≤5 分钟；TTS 文档只列 `qwen-audio-3.0-tts-plus`；是否支持说话人分离等高级参数受模型限制 | 长音频需切片；实时流式需走按量计费模型，不属 Token Plan | [speech-recognition](https://platform.qianwenai.com/docs/token-plan/best-practices/speech-recognition) |
| 图像/视频生成参数细节 | Token Plan 页只给 `model`、`input`、`parameters` 基本字段，并说“更多参数见千问图像生成与编辑 API / HappyHorse 文生视频 API”，但那些按量 API 页使用按量域名 | 插件可复用 DashScope 请求体形状，但需以 Token Plan 域实测 | [image-generation](https://platform.qianwenai.com/docs/token-plan/best-practices/image-generation)、[video-generation](https://platform.qianwenai.com/docs/token-plan/best-practices/video-generation) |
| 内置工具（web_search 等）的 Responses 参数、计费次数 | 文档只列工具名、触发协议和“按 Credits 抵扣”；未给 Token Plan 域的 `/responses` 完整路径、工具配置字段、单次 Credits 数 | 插件需自行按 OpenAI Responses 协议构造并实测；不要在 Token Plan 计费之外假设 4 元/千次等按量价 | [faq](https://platform.qianwenai.com/docs/token-plan/token-plan-faq) |
| 逐模型 Credits 单价 | 无公开价目表；只能看控制台或短任务试跑 | 预算估算只能按“输入/缓存/输出 Token × 模型单价”相对比较 | [usage-quota](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota) |
| 团队管理（席位、SSO、加油包上限、成员用量） | 仅 Web 控制台，未提供公开管理 API | 插件不能替代团队管理工作台，最多引导链接 | [team-management](https://platform.qianwenai.com/docs/token-plan/team/team-management) |
| 购买、升级、续费、退订、获取 Key | 仅 Web 控制台/支付页 | 插件只能提示入口与规则 | [overview](https://platform.qianwenai.com/docs/token-plan/overview) |
| 千问 APP “工作助理/千问GO”接入 | 客户端能力（需 APP 7.1.2+；仅 Token Plan，不支持按量计费） | 与插件无关，但属于 Token Plan 生态入口 | [qwen-office-assistant](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/qwen-office-assistant) |

---

## 5. 文档间矛盾、过时或待实测处

| # | 现象 | 文档说法 A | 文档说法 B / 冲突点 | 建议/实测项 |
| --- | --- | --- | --- | --- |
| 1 | TTS 端点与协议 | `speech-synthesis`：`POST …/api/v1/services/audio/tts/SpeechSynthesizer` | `integration-overview` 接口总览表把“语音合成”列为 `…/api/v1/services/aigc/multimodal-generation/generation`（与图像/ASR 同路径） | 以 `speech-synthesis` 专页为准；另一调研员实测 404 情况 |
| 2 | ASR 端点 | `speech-recognition`：`…/api/v1/services/aigc/multimodal-generation/generation`，并称“语音识别使用 DashScope 协议接口” | 官方按量 ASR API 页用 `https://cn-beijing.maas.qianwenaiapi.com/api/v1/services/aigc/multimodal-generation/generation`；Token Plan 域是否承接同一路径未见官方按量文档背书 | 实测 Token Plan 域 ASR 是否可用 |
| 3 | TTS 模型版本 | Token Plan 与 `speech-synthesis` 只列 `qwen-audio-3.0-tts-plus` | 官方 TTS API 与音色列表已主推 `qwen-audio-3.1-tts-plus/flash`；`qwen-audio-3.0-tts-plus` 的示例音色在文档里为 `longanhuan_v3.6`（speech-synthesis 默认值），但音色列表 3.0-tts-plus 段只列 `longanlingxin`、`longanlufeng`，全表搜索无 `longanhuan_v3.6` | 实测 Token Plan 域下 3.0-tts-plus 与 `longanhuan_v3.6` 是否可用 |
| 4 | TTS 是否有系统音色 | `speech-synthesis` 示例默认 `voice=longanhuan_v3.6`，并称“音色需要与模型版本匹配，可用的音色以音色列表为准” | `token-plan-playbook-bedtime-story-tts` 称“`qwen-audio-3.0-tts-plus` 没有内置系统音色，需先用音色克隆或音色设计接口创建音色 ID 再传入；若想直接用系统音色，可改用 `cosyvoice-v3-flash`” | `cosyvoice-v3-flash` 不在 Token Plan 模型表；该 playbook 说法与音色列表冲突，疑为过时或模型混用，需实测 |
| 5 | “7 个 MCP Harness 服务” | 任务口径称 7 个 MCP 服务 | 官方文档无“7”计数；Harness 权益表列 8 个自研工具 + 4 个平台服务；明确 MCP 名仅 `EnhancedSearch`、`WebFetch`（及正文“代码解释器 MCP”） | 需向 lead 确认“7 个”来源；建议插件按“8 工具 + 4 平台服务”建模，MCP 地址从商店获取 |
| 6 | 团队版是否支持 TTS | `team-overview` 开篇称支持“文本生成、图像生成、视频生成、语音识别与实时语音对话模型”，模型表未列 `qwen-audio-3.0-tts-plus` | `integration-overview` 与 `speech-synthesis` 的模型页只说“以个人版和团队版支持的模型为准” | 实测团队版 Key 调 TTS 是否 403/404 |
| 7 | DSH 团队版配置清单 | DSH 接入页给出团队版模型列表 | 团队概览模型表多出 `kimi-k3.1-pro`、`qwen-image-2.0`、`qwen-image-2.0-pro`；DSH 清单无这些（图片模型本就不在文本 Provider 范围，但页面未说明） | 插件如内置 DSH 配置，应合并团队完整文本模型清单并标注非文本模型走扩展 |
| 8 | 团队版标准席位价格 | `team-overview` 表格写 Standard ¥150/席位/月 | `faq` 限时优惠示例写“标准席位原价 ¥198/月，限时价 ¥150/月” | 以购买页/控制台为准；文档未说明活动期 |
| 9 | 内置工具费用口径 | Token Plan 页：“模型内置工具…按 Credits 抵扣”，未列次数/单价 | playbook `web-extract` 称 `web_extractor` 与 `web_search` “都按成功调用次数抵扣”；按量计费 `pricing` 给内置工具按次/按页价（联网搜索 4 元/千次等） | Token Plan 的 Credits 计费是否按成功调用次数还是按 Token 折算，官方未给单价，需实测 |
| 10 | 图像/视频 API 与 Token Plan 模型版本 | Token Plan 图像页列 `qwen-image-3.0-pro`、`wan2.7-image*`；视频页列 HappyHorse 1.1、`wan3.0-video`、`happywan` | 按量模型目录已有 `qwen-image-3.0`、`qwen-image-2.1-*`、`wan3.0-video-prime`、`happywan-prime` 等更新型号，但不在 Token Plan 清单 | 不要用按量模型目录推断 Token Plan 可用性 |
| 11 | 个人/团队模型清单更新滞后 | `product-updates` 2026-12-17 称 `qwen4-35b-a3b` 已上线个人版和团队版；2026-12-08 称 `happywan` 个人和团队均可；2026-12-02 称 `decision-model` 两侧支持 | 已核对当前两张模型表均包含；但 FAQ“支持哪些模型”仍未列 HappyWan/decision-model，团队概览正文未提 TTS | 以模型表 + 更新日志为准，FAQ 文本为概述 |
| 12 | `qwen4-max-preview` | 2026-11-11 上线预览，低至 2 折，个人版夜间再 4 折 | 2026-11-25 已下线，原 ID 自动路由 `qwen4-max`、按标准价计费，折扣不再 | 旧文章/缓存易误导；插件应禁止选 `qwen4-max-preview` |
| 13 | 定价页为客户端渲染 | `https://platform.qianwenai.com/pricing/token-plan` 静态 HTML 只显示“新客 19.5 元起、个人版日常价 39 元/月起、活动期间折上再享 5 折”“Standard / Pro 套餐赠送部分 Harness 工具额度，超出部分按量付费享 8.8 折”；具体档位价格/模型/Harness 权益为异步加载 | 文档页个人版/团队版价格为官方文档价；活动价“以登录后实际结算为准” | 插件展示价格应标注“以购买页为准” |
| 14 | 历史/隐藏 Token Plan 路径 404 | HTML 导航/缓存中仍出现 `token-plan/tools/*`、`token-plan/quickstart`、`token-plan/team-config`、`token-plan/personal/token-plan-harness-tool`、`token-plan/best-practices/mcp-tools`、`token-plan/best-practices/multimodal-generation`、`token-plan/best-practices/web-search-for-coding-plan` 等旧 slug | 这些路径 `.md` 均返回 404；当前有效页为 llms.txt 列出的 15 个 Token Plan 页 + playbooks | 站内旧链接/搜索缓存可能失效，以 llms.txt 为准 |
| 15 | `web_extractor` 与 `web_search` 耦合 | `faq`/个人页只把两者列为独立内置工具名 | playbook 称 `web_extractor` “必须与 `web_search` 一起启用” | 插件启用网页抓取时应同时启用 `web_search` 并实测；这是 playbook 单方说法 |
| 16 | 决策模型图像入参格式 | `decision-model` 字段表：`image` 类型为 Object，`url` 传公网地址或 Base64 Data URL | 同页图像判定示例里 `"image": {"url": "https://..."}` 与 `state` 同级；描述又说 `images` 数组每问题最多 4 张 | 以实际请求校验（422 会指出出错字段）为准；插件应做格式兼容/错误提示 |
| 17 | Token Plan 是否可调 `qwen3.6-plus` 的 Credits 示例 | `usage-quota` 以“团队版 `qwen3.6-plus`”举例 | 该模型仅在团队版模型表，个人版无；示例只用于说明计费逻辑，不代表个人版可用 | 插件按套餐过滤模型 |
| 18 | 决策模型上下文/输出 | `decision-model-stable` 模型页写最大输出“—” | `decision-model` 接入页称“不生成自然语言文本”，返回短结构 | 合理，但插件不要期望 `choices[].message.content` 输出；应走 `answers` 字段解析 |
| 19 | `qwen-audio-3.0-realtime-plus` 原生能力 vs Token Plan 示例 | 模型页支持 Function Calling、联网搜索、语音打断、说话人增强 | `realtime-voice` 客户端示例只实现纯语音对话，未演示工具调用；“当前方案只处理语音输入和输出” | 插件若只做纯语音对话可直接复用；要暴露工具需扩展 WS 事件并实测 |
| 20 | 第三方工具统计口径差异 | 官方明确第三方工具（如 Claude Code）显示的 Token 可能低于工作台；工作台含系统提示词、工具定义、项目约定、多轮历史、工具参数/返回、推理内容等 | 不是文档错误，但插件做用量展示时容易与本地统计不一致 | 插件应注明口径 |

---

## 6. 未解问题与下一步实测建议（交由另一调研员/lead）

1. **Token Plan 专属域下的 TTS/ASR 端点是否真实可用**：`…/api/v1/services/audio/tts/SpeechSynthesizer` 与 `…/api/v1/services/aigc/multimodal-generation/generation` 在 `token-plan.maas.qianwenaiapi.com` 上是否返回 200/404/403；TTS 与 ASR 是否共用 `multimodal-generation/generation`（interface 总览表的口径）。
2. **TTS 可用模型与音色**：`qwen-audio-3.0-tts-plus` 是否真如 `speech-synthesis` 文档默认用 `longanhuan_v3.6`，还是如音色列表仅 `longanlingxin`/`longanlufeng`，或如 playbook 所称没有系统音色；团队版 Key 能否调 TTS。
3. **“7 个 MCP Harness 权益服务”口径**：官方只有 8 个自研工具 + 4 个平台服务；如“7”指 MCP 商店带 One Key 的 Harness 权益服务，需要登录 MCP 商店或抓取动态接口确认具体 7 个服务名与 tool name（本审计无法登录，且商店为客户端渲染）。
4. **内置工具的 Token Plan 请求格式与计费**：Responses API 在 Token Plan 域的完整路径、`web_search`/`web_extractor`/`code_interpreter` 的启用参数、按 Credits 的扣减口径（按次还是按 Token），以及 `web_extractor` 是否必须搭配 `web_search`。
5. **决策模型 `image` 字段实际格式**（对象 vs 字符串 URL）与最大图片数、超时/429 行为。
6. **团队版模型表的 TTS 缺漏**是否文档遗漏还是产品确实未对团队开放。
7. **`qwen-audio-3.0-realtime-plus` 在 Token Plan 域下的 WebSocket 鉴权与事件支持范围**（是否支持 `session.update` 全部字段、工具调用事件、长连接时长限制）。

---

## 7. 附：已抓取并核对的官方页面清单

**Token Plan 核心（有效，均返回 200 `.md`）：**
- [Token Plan 概述](https://platform.qianwenai.com/docs/token-plan/overview)
- [用量与额度](https://platform.qianwenai.com/docs/token-plan/token-plan-usage-quota)
- [权限与使用规范](https://platform.qianwenai.com/docs/token-plan/token-plan-permissions-and-usage)
- [Token Plan 常见问题](https://platform.qianwenai.com/docs/token-plan/token-plan-faq)
- [Token Plan 功能更新](https://platform.qianwenai.com/docs/token-plan/token-plan-product-updates)
- [个人版订阅与权益](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-personal-overview)
- [Harness 权益](https://platform.qianwenai.com/docs/token-plan/personal/token-plan-harness-benefits)
- [团队版订阅与权益](https://platform.qianwenai.com/docs/token-plan/team/token-plan-team-overview)
- [团队管理](https://platform.qianwenai.com/docs/token-plan/team/team-management)
- [接入概览](https://platform.qianwenai.com/docs/token-plan/best-practices/integration-overview)
- [接入 Harness 工具](https://platform.qianwenai.com/docs/token-plan/best-practices/built-in-tools)
- [接入决策模型](https://platform.qianwenai.com/docs/token-plan/best-practices/decision-model)
- [接入图像生成模型](https://platform.qianwenai.com/docs/token-plan/best-practices/image-generation)
- [接入视频生成模型](https://platform.qianwenai.com/docs/token-plan/best-practices/video-generation)
- [接入语音合成模型](https://platform.qianwenai.com/docs/token-plan/best-practices/speech-synthesis)
- [接入语音识别模型](https://platform.qianwenai.com/docs/token-plan/best-practices/speech-recognition)
- [接入实时语音对话模型](https://platform.qianwenai.com/docs/token-plan/best-practices/realtime-voice)
- [添加视觉理解能力](https://platform.qianwenai.com/docs/token-plan/best-practices/add-vision-skill)

**接入工具 / 平台规则：**
- [DeepSeek Harness](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/deepseek-harness)
- [其他 AI 工具](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/other-tools)
- [Claude Code](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/claude-code)、[Qwen Code](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/qwen-code)、[Qoder](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/qoder)、[Codex](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/codex)、[WorkBuddy](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/workbuddy)、[千问工作助理](https://platform.qianwenai.com/docs/developer-guides/clients-and-developer-tools/qwen-office-assistant)
- [地域、服务部署范围与接入地址](https://platform.qianwenai.com/docs/developer-guides/getting-started/regions)
- [计费说明](https://platform.qianwenai.com/docs/developer-guides/getting-started/pricing)
- [模型价格](https://platform.qianwenai.com/docs/developer-guides/getting-started/model-prices)（仅按量计费，无 Token Plan Credits 表）
- [模型列表](https://platform.qianwenai.com/docs/models/model-list)及向量/重排序、语音合成、语音识别、文本、图像、视频各子表
- [qwen-audio-3.0-tts-plus](https://platform.qianwenai.com/docs/models/qwen-audio-3-0-tts-plus)、[qwen-audio-3.0-asr-flash](https://platform.qianwenai.com/docs/models/qwen-audio-3-0-asr-flash)、[qwen-audio-3.0-realtime-plus](https://platform.qianwenai.com/docs/models/qwen-audio-3-0-realtime-plus)、[decision-model-stable](https://platform.qianwenai.com/docs/models/decision-model-stable)、[qwen4-35b-a3b](https://platform.qianwenai.com/docs/models/qwen4-35b-a3b)
- [MCP 商店服务](https://platform.qianwenai.com/docs/agent-infra/mcp/official-services)、[外部调用](https://platform.qianwenai.com/docs/agent-infra/mcp/external-invocation)、[MCP 简介](https://platform.qianwenai.com/docs/agent-infra/mcp/introduction)
- [Token Plan 个人版套餐降价通知](https://platform.qianwenai.com/docs/changelog/token-plan-credits-1109)、[升级与变更公告](https://platform.qianwenai.com/docs/changelog/model-updates)
- [TTS HTTP API](https://platform.qianwenai.com/docs/api-reference/speech-synthesis/qwen-audio-tts/http-api)、[ASR HTTP API](https://platform.qianwenai.com/docs/api-reference/speech-recognition/qwen-audio-asr/http-api)、[Qwen-Audio-TTS 音色列表](https://platform.qianwenai.com/docs/developer-guides/speech/voice-list/qwen-audio-tts)
- Playbooks 抽样：[总览](https://platform.qianwenai.com/docs/token-plan/playbooks/overview)、[睡前故事 TTS](https://platform.qianwenai.com/docs/token-plan/playbooks/token-plan-playbook-bedtime-story-tts)、[网页指定字段提取](https://platform.qianwenai.com/docs/token-plan/playbooks/token-plan-playbook-web-extract)、[截图事实核查](https://platform.qianwenai.com/docs/token-plan/playbooks/token-plan-playbook-auto-screenshot-verify)、[个人知识库 RAG](https://platform.qianwenai.com/docs/token-plan/playbooks/token-plan-playbook-knowledge-rag)

**未采用为事实依据：** 登录后控制台页面（`/home/analytics/token-plan/*`、`/home/api-keys`、`/pricing/token-plan` 动态渲染价）、MCP 商店动态目录、`llms-full.txt` 中与 Token Plan 无关的按量计费章节（仅用于交叉核对协议与模型目录）。
