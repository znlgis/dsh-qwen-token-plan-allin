---
name: qwen-token-plan-media
description: 在 DeepSeek Harness 会话中调用千问 Token Plan 的图像、视频、语音合成、语音识别与决策模型：文生图/参考图编辑/框选/组图、文生视频/首尾帧/多参考/音频口型/HappyWan 编辑与延长、TTS 配音、ASR 转写、结构化判定。用户说“生成图片/画一张/改图/换背景/组图/生成视频/让图动起来/参考生视频/配音/朗读/转写/识别语音/判断/分类/打分”或要选模型、估算成本时使用；也可用 /qwen-media 或 /qwen-image、/qwen-video、/qwen-tts、/qwen-asr 触发对应能力的知识提示。
whenToUse: 会话中需要千问/万相/HappyHorse/HappyWan 图像、视频、TTS、ASR、决策模型能力，或需要先做模型选型与成本确认时；未指定模型先给能力对比，再让用户知情选择输出规格；先用 qwen_plan_status 查额度/策略。
metadata:
  version: 1.0.0
  homepage: https://github.com/znlgis/dsh-qwen-token-plan-allin
  upstream: https://github.com/sh-lsy/dsh-qwen-media
---

# 千问 Token Plan 媒体与决策技能（qwen-token-plan-media）

> 知识层改写自 `sh-lsy/dsh-qwen-media@1.2.2`（MIT，Copyright (c) 2026 SH），已更新到当前官方模型与插件工具名。
> **只做知识引导，不直接执行旧脚本**；所有生成/识别/判定都通过本插件注册的模型工具完成。
> 本技能不替代官方文档与工具参数校验：参数名、枚举值和限制**以工具实际 schema 与报错为准**，不要编造未公开参数。

## 0. 计费与安全底线（每次先记牢）

- **Credits 通道**：所有媒体（图像/视频/TTS/ASR）、决策模型、实时语音与对话都使用 **Token Plan 订阅 Key（`sk-sp-`）**，按 Credits 计量；`sk-`（按量）或 `sk-ws-`（Harness 权益）Key **不能**用于 Credits 调用，混用会被拒绝。
- **Harness 权益通道**（仅个人版 Standard/Pro，`sk-ws-`）：由宿主路由并按 `channel` 决定；**默认 `free-only`**——免费额度用尽即停止该通道（可回落 Credits，若可用），**不会自动进入 88 折按量**。只有用户显式开启 `allow-overage` 并配置预算，才可能产生按量账单。平台 4 服务（RAG / Memory / Managed Agent / 云沙箱）无免费额度，默认关闭。
- **先自查**：大任务（长视频、多张图、长文本 TTS、批量判定）开始前，先调用只读的 **`qwen_plan_status`** 查看当前套餐、策略、预算与通道状态（不消耗 Credits）。
- **成本确认门槛**（选中即视为确认，不再重复问）：
  - 视频：**时长 > 10 秒**、**1080P 及以上**、或一次多个任务时，须先向用户确认「模型 / 分辨率 / 秒数」并给出相对成本（1080P ≈ 720P 的 2.25 倍像素秒；480P ≈ 0.44 倍；失败不计费）。
  - 图像：**4K**、**n>1 / 组图**、多 prompt 批量时，须先确认张数与档位。
  - TTS：按字符计费——长文本先报字符数；ASR：只支持 ≤5 分钟非实时音频，超长先提示切分。
  - 未显式确认前，不要用“多试几次看看效果”的方式反复调用；失败重试只做一次并说明原因。
- **不伪造参数**：不要为了“看起来能行”编造模型不存在的字段（例如给 wan2.7-image 传 `negative_prompt`、给 HappyHorse 传 `fps`/`shot_type`、给 wan3.0 同时传首帧与参考图）。工具 schema 不支持就明说限制并给可行替代。
- **不后台批量、不自动免费探测**：所有付费调用必须由用户交互或当前会话回合明确触发；不得创建定时任务、后台循环、批量脚本，也不要用重复调用去“探测”免费额度或能力（能力/额度用 `qwen_plan_status`、模型目录与官方文档）。
- **Key 纪律**：不要在聊天、提示词、工具参数或产物中索要/粘贴 Key；Key 只在 DSH 凭据库与宿主进程内。

## 1. 可用工具（唯一工具面；不要调用旧脚本/旧工具名）

| 工具 | 用途 | 通道 / 计费 |
|---|---|---|
| `qwen_image_generate` | 文生图、参考图编辑/多图融合、框选编辑、批量 prompt / 组图；保存到工作区并登记清单 | `channel=auto`（默认）：Harness 权益 MCP 已连通且图像权益余额足够时，纯文生图优先走 MCP（`TextGenerateImage`，扣权益不花 Credits，`model=mcp:<tool>`）；参考图/编辑、seed/watermark/非默认模型、余额耗尽或 MCP 未连通时回落 Credits 并在 `billing.reason` 说明；显式 `credits` 强制 Credits，显式 `harness` 不可用时报错；不自动 88 折 |
| `qwen_video_generate` | 文生/首帧/首尾帧/参考图/参考视频/参考音频/文件/链接视频；异步提交、`task_id` 续查与补下载；wan3.0 / HappyHorse / HappyWan | 无独立 Harness 权益实例，`auto` 仍走 Credits；显式 `harness` 报不可用 |
| `qwen_tts_synthesize` | 文本→音频（TTS），返回落盘路径、字节数、格式与 usage | `channel=auto`：输出 WAV 且音色为默认/MCP 音色表内时优先走 Harness MCP（`TextGenerateSpeech`，扣权益按字符）；显式非 WAV 格式（mp3/pcm/opus）/非 MCP 音色/模型/采样率或余额耗尽回落 Credits；显式 `harness` 不可用时报错 |
| `qwen_asr_transcribe` | 本地工作区音频或 https URL → 转写文本/句级信息（非实时，≤5 分钟） | 本地文件=Credits；公网 https URL 在 `channel=auto` 下优先 Harness MCP（`SpeechGenerateText`，扣权益）；带 `sample_rate`/`language_hints`/`model` 或余额耗尽回落 Credits；显式 `harness` 不可用时报错 |
| `qwen_media_list` | 统一读取图像/视频/音频产物清单（兼容旧 `qwen_image_list`/旧 manifest） | 只读本地，不消耗 Credits |
| `qwen_image_list` | `qwen_media_list` 的**弃用别名**（保留一个版本兼容）；新调用用 `qwen_media_list` | 只读本地 |
| `qwen_decide` | 决策模型 `decision-model`：choice / score / noul 结构化判定，支持图片输入与多个问题 | 仅 Credits（`sk-sp-`） |
| `qwen_plan_status` | 只读查看套餐/额度/预算/通道/策略（无付费） | 无 |

实时语音（`qwen-audio-3.0-realtime-plus`）不是模型工具：由用户显式从 **插件面板「实时语音」** 或 **`/qwen-voice`** 启动本机 Python 助手；需要本机 Python 3.9+、麦克风、扬声器与手动安装的 `websockets>=15`、`sounddevice`、`certifi`；不要尝试用模型工具“调用”实时语音，也不要自动启动或自动重连。

工具通用约定：

- 通道参数 `channel`（`auto`/`credits`/`harness`）：`auto`（默认）优先走 Harness 权益 MCP——前提是 MCP 已连通、对应权益仍有余额（按本次张数/字符数预检，扣除在途预留）且本次参数能被 MCP 工具承载；否则自动回落 Credits，结果里 `billing.channel` / `billing.fallback` / `billing.reason` 标明实际计费通道与回落原因（`harness-unavailable` 或 `harness-unsupported`）。显式 `channel=harness` 不可用时明确报错（不会静默改走 Credits 或按量）；已进入 Harness 的调用失败不自动重试 Credits。要强制走 Credits 就显式传 `channel=credits`。以 `qwen_plan_status` 与返回的 `billing` 为准；权益耗尽时按 `free-only` 不会自动进入 88 折按量。
- 每次调用结果会给出保存路径与 `usage`；交付时用 `present` 展示图片/视频/音频文件；图像可在会话内联展示。
- 默认输出目录在工作区下（图像 `qwen-images/`、视频 `qwen-videos/`、音频 `qwen-audio/`，可用工具 `output_dir` 覆盖；相对路径相对会话目录）。清单会记录提示词（遵循 `recordPrompts` 配置）；共享工作区请提醒隐私面。
- 异步视频：`qwen_video_generate` 可能返回「pending」状态 + `task_id`；**不要 sleep 轮询**，用同一 `task_id` 再次调用续查/补下载（提交记录在输出目录 `.pending-tasks.json`，24 小时内有效）。
- 终局错误不要原地重试：`429 insufficient_quota` → 停止并告知额度用尽（不转按量）；`401/403` → 提示检查 Key/套餐；`404` → 模型不在套餐；参数错误 → 按报错修正；审核类 → 按 §4 改写后最多重试一次。
- 不要重复生成同一张/同一段来“确认是否成功扣费”；以工具返回的 `usage`、`task_id` 与清单为准，计费真源是控制台。

## 2. 模型选型（未指定模型时先做两段式知情提问）

先读 `references/model-cards.md` 获取完整能力卡（分辨率/比例/时长/音频/参考/限制/成本）。**不要一次把所有模型塞给用户**：给一张能力对比表，再问规格。

### Q1：模型选择（`ask_user_question`）

问题文本内嵌能力对比表（模型｜输出规格｜横竖屏｜时长｜音频｜参考｜强项/限制）；每个 option 描述必须包含「规格 + 强项 + 限制」完整一句，推荐项在前并标注 `(Recommended)`。用户已指定模型 → 直接对照能力卡校验（团队版专属模型需说明并给个人版替代）；原话已含规格 → 跳过 Q2 对应项。

意图捷径：

  - 默认/低成本日常出图 → `qwen-image-3.5`（默认；1K 0.08 元/张、2K 0.16 元/张；**无 `negative_prompt`**）；或 `wan2.7-image`（0.20 元/张，≤2K）。
  - 文字密集/海报/图表/UI/精确编辑 → `qwen-image-3.0-pro`（最高 2K，1–3 参考图，`negative_prompt` 支持 3.0/2.0 系列）。
  - 4K/摄影级画质/组图/框选精修 → `wan2.7-image-pro`（0.50 元/张；4K 仅纯文生图、非组图；无 `negative_prompt`）。
- 团队版可用 `qwen-image-2.0-pro` / `qwen-image-2.0`（个人版不可用；个人版用 `qwen-image-3.0-pro` / `wan2.7-image*` 替代）。
- >15 秒、多镜头、口型/原生音频、参考视频/文件/网页 → `wan3.0-video`（2–30 秒、480P/720P/1080P、30fps、原生音频默认开）。
- 角色/服装/道具跨镜头一致 → `happyhorse-1.1-r2v`（1–9 参考图，`[Image n]` 指代）；单图动画化 → `happyhorse-1.1-i2v`（恰 1 首帧）；纯文本对话表演短视频 → `happyhorse-1.1-t2v`（≤15 秒）。
- 多模态参考/长视频（HappyWan）→ `happywan`：官方指南称最长 45 秒、24 fps、支持编辑/延长，但**本版工具 `duration` 仅接受 -1 或 2–30 秒，且未暴露编辑/延长专有参数**；需要 45 秒或专有编辑能力时先说明限制、不要臆造参数，按通用参数做最小验证或以官方文档为准。
- 朗读/配音/多音色 TTS → `qwen-audio-3.0-tts-plus`；本地/URL 音频转写（≤5 分钟）→ `qwen-audio-3.0-asr-flash`；结构化判定/审核/路由 → `qwen_decide`（`decision-model`）。
- 设定表/多面板参考图 → **先立绘再视频**（见 §3）：`qwen_image_generate` 重绘单主体立绘，再作为 r2v/i2v 参考。

### Q2：规格与成本确认（Q1 回答后，按所选模型给出可选项）

- **视频**：① 画幅 + 分辨率（横屏 720P 推荐 / 横屏 1080P / 竖屏 720P / 竖屏 1080P / 方形 1:1·720P 等，按模型实际支持列出；1080P ≈ 720P 的 2.25 倍成本）；② 时长（5 秒推荐 / 10 秒 / 15 秒 / 30 秒仅 wan3.0；HappyHorse 3–15 秒；工具层校验为 -1 或 2–30 秒，HappyWan 45 秒本版未开放；具体范围看能力卡）。**选中 >10 秒或 1080P 即视为确认，不再重复问**。有首帧时说明“画幅跟随首帧”。
- **图像**：① 档位/尺寸（1K / 2K 推荐 / 4K 仅 `wan2.7-image-pro` 纯文生图）；② 画幅（1:1 / 16:9 / 9:16 / 3:4 / 4:3 等）；③ 张数（1 推荐 / 2 / 4 / 6；4K 或 n>1 选中即确认）。
- **TTS**：确认音色（以工具 schema/官方音色表为准）、格式（mp3/wav/pcm/opus）、是否长文本；报字符数。
- **ASR**：确认音频来源（本地工作区路径或公网 https URL）、格式与时长（≤5 分钟）。
- **决策**：确认问题类型（choice/score/noul）、选项/评分标准与是否含图片；一次请求可并行多个问题。
- **兜底门槛**：即使用户说“直接做”，视频 >10 秒 / 1080P+、图像 4K / n>1 / 组图仍必须显式确认；未确认时先给推荐规格并说明成本。

## 3. 提示词与参考保真

复杂提示词先读 `references/prompt-guide.md`（公式 + 参考保真模板 + 审核改写）。要点：

- **图像**：主体 + 场景 + 风格 + 构图/光影；文字用引号逐字写出并说明层级与位置；编辑说清“改什么、保留什么”；多图按顺序指代。反向提示词**仅 qwen-image-3.0 系列**支持（`negative_prompt` ≤500 字符）；其他模型忽略/会报错，仅 `wan3.0-video` 有自己的 `negative_prompt`。
- **视频**：主体 + 场景 + 运动；多镜头用「总体描述 + 镜头序号 + 时间戳 + 分镜」；声音写成「台词 + 情绪/语调/语速/音色 + 音效 + BGM」。首帧生视频只描述“动起来之后”的运动与声音，不复述静帧。
- **参考保真默认规则**（有参考图/首帧/编辑图时）：
  1. **特征锁**：逐条枚举判别特征（品种、瞳色、斑纹位置、毛色分布、尾巴渐变、鼻色、毛量等）+「保持与参考图完全一致，不得改变品种/瞳色/斑纹位置」。
  2. **画风锁**：识别参考图画风并显式锁定（插画/写实/3D），除非用户另指定。
  3. **关闭智能改写**：参考任务用 `prompt_extend=false`（工具通常在有参考输入时自动关闭；需要时显式传 `false`）。
  4. **反向提示词**（仅 `wan3.0-video`）：「毛色改变、斑纹位置错误、瞳色改变、画风突变、多余肢体」。
  5. **干净单主体参考**：设定表/多面板先经 `qwen_image_generate` 做单主体立绘（正面全身、纯色背景、保持特征与画风、无文字无面板），再喂视频模型；多面板直接参考会被平均化/误读。
  6. **高保真组合**：wan3.0 用 `reference_image`（参考锁，ratio 生效）或单独 `first_frame`（构图锁，比例随首帧）；**首帧不可与参考图/视频/文件/链接同用**（仅可配 `last_frame`）；HappyHorse 保真用 r2v 多参考或 i2v 首帧。
  7. **指代规范**：HappyHorse r2v 用 `[Image 1]…[Image 9]`（顺序 = `media` 中 `reference_image` 的顺序）；wan 用 `图 1 / 视频 1` 或 `Image 1 / Video 1`，并补充主体说明。
- **输入形态**：图像参考可传工作区内本地路径（`image_paths`，自动编码）或公网 URL（`image_urls`）；视频/音频/文件/网页素材按各工具 schema 传公网 URL 或 data URL（本地音频用 `qwen_asr_transcribe` 可直接读工作区文件；本地文档/网页视频无法直接传时，先上传为公网 URL，不要伪造 `file` 参数）。
- **长度与截断**：qwen 图像提示词建议 ≤4500 token；wan 文本 ≤5000 字符；HappyHorse ≤2500 中文字符（超长会截断）；`wan3.0-video` `negative_prompt` ≤500 字符。把特征锁/画风锁写最前面，避免关键约束被截断。

## 4. 错误路由

| 现象/错误 | 含义 | 处置 |
|---|---|---|
| 401 / InvalidApiKey | Key 错误、过期、按量/订阅混用或与站点不匹配 | 停止并提示到 DSH 凭据库重配 `sk-sp-` Token Plan Key；不要回显 Key |
| 403 / AccessDenied | 模型仅团队版或套餐不含 | 说明限制，给个人版替代模型（qwen-image-3.0-pro / wan2.7-image* / wan3.0-video / happyhorse-1.1-*） |
| 404 / model_not_found | 模型 ID 拼错或不在当前套餐 | 对照能力卡与模型列表修正；不要换到按量域名 |
| 400 参数类 | 尺寸/时长/媒体组合/模型不支持该参数 | 按报错与 schema 修正；如 `negative_prompt` 传给了 wan2.7-image、首帧与参考图混用、素材尺寸不足 |
| 400 审核类（DataInspectionFailed 等） | 内容审核拦截 | 去真实人名/品牌/暴力/敏感意象，改泛化描述，**最多重试一次**；仍失败如实报告并建议换主题 |
| 429 insufficient_quota | Credits/用量包用尽 | **立即停止**；不转按量、不重试；等待订阅月重置/买用量包/升级套餐，并告知用户 |
| 429 限流（非额度） | 并发/频率限制 | 等约 60 秒最多重试一次，降低并发 |
| 5xx / 超时 / 下载失败 | 服务端偶发或网络 | 只读/查询类可稍后重试一次；视频用 `task_id` 续查补下载（不重新提交）；不要重复提交付费任务 |
| Harness 权益额度用尽 / 未达资格 | `free-only` 下 Harness 通道停用，或未配置/无资质 | 回落 Credits（若可用）；不要自动改走 88 折按量；提示用户可在面板显式开启超额并设预算 |
| 视觉/音频素材不可读或越界 | 路径不在会话工作区、文件过大、格式不支持 | 说明限制；把素材转成工作区内合规格式/大小，或改为公网 URL；不要绕过工作区与大小校验 |

## 5. 交付与汇报

- 用 `present` 交付最终产物（png/mp4/mp3/wav 等）；图像可在会话内联展示；多产物给清单。
- 汇报时给出：实际使用的模型/规格、保存路径、`usage`（张数/秒数/字符数等）与必要的限制说明；计费以控制台为准，本地清单与 `usage` 仅作核对。
- 失败时如实说明失败阶段与已产生的任务（若有 `task_id` 一并给出续查方式），不夸大结果；未验证/未确认的能力明确标注“以实测为准”。

## 6. 参考文件

- `references/model-cards.md`：逐模型能力卡（输出规格、参考输入、限制、成本相对）。
- `references/prompt-guide.md`：提示词公式、参考保真模板与审核改写。

## 7. 来源与许可

- 知识层改写自 [`sh-lsy/dsh-qwen-media@1.2.2`](https://github.com/sh-lsy/dsh-qwen-media)（MIT，Copyright (c) 2026 SH）；已按当前官方模型与插件工具名更新，旧脚本不随本技能分发。
- 官方文档入口：Token Plan 概览/接入概览、图像/视频/TTS/ASR/决策/实时语音接入页（见 `docs/DETAIL.md` 附录链接）。

---

**本技能不是官方 Qwen 文档的替代品**；模型、参数、配额与接口可能变化，一切以工具实际 schema、返回与官方控制台为准。本版本未使用真实 Key 做 live 验证（详见 `docs/DETAIL.md`）。
