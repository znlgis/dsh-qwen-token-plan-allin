# 模型能力卡（选型必读）

> 改写自 `sh-lsy/dsh-qwen-media@1.2.2` 的 `references/model-cards.md`（MIT，Copyright (c) 2026 SH），并更新到当前 Token Plan 官方模型与插件工具面。
> 参数能力以工具实际 schema 与官方文档为准；未在官方 API 页确认的参数不承诺、不暴露。

## 横竖屏映射

| 类别 | 比例 |
|---|---|
| 横屏 | 16:9、4:3、21:9 |
| 竖屏 | 9:16、3:4、9:21 |
| 方形/近方 | 1:1、4:5、5:4 |

- 图像画幅由工具在模型像素/比例约束内求解（`size` 用 `宽*高`，如 `1024*1024`、`1536*1024`、`720*1280`）；视频画幅用 `ratio` 指定。
- **传入首帧时，wan / happyhorse-i2v 的 `ratio` 被忽略，输出跟随首帧比例**。
- 视频输出像素参考（wan 系官方）：

| 档位 | 16:9 | 9:16 | 1:1 | 4:3 | 3:4 |
|---|---|---|---|---|---|
| 720P | 1280*720 | 720*1280 | 960*960 | 1104*832 | 832*1104 |
| 1080P | 1920*1080 | 1080*1920 | 1440*1440 | 1648*1248 | 1248*1648 |

（480P 仅 wan3.0；HappyHorse / HappyWan 的像素以控制台/模型页或工具返回为准。）

## 图像模型

### qwen-image-3.5（千问图像 3.5，默认最便宜）
- 定位：生成+编辑一体，速度与一致性更好；**当前插件默认图像模型**（官方个人版最便宜）。
- 价格（官方原价，2026-12-30）：1K 输出 **0.08 元/张**、2K 输出 0.16 元/张；参考图输入另计 0.05 元/张。
- 参数：`size` 总像素 512\*512–2048\*2048、比例 1:8–8:1；`prompt_extend`、`watermark`；**不支持 `negative_prompt`**（3.5/2.1 官方明确不支持，传入会被折入提示词并告警）；参考图 1–10 张（本插件工具层当前 1–3 张）。
- 部署：华北 2（北京）为中国弹性区；若 Token Plan 未开放会返回 403/404，可改回 `wan2.7-image` 或 `qwen-image-3.0-pro`。
- 适合：日常出图、快速迭代、低成本批量。

### qwen-image-3.0-pro（千问图像 Pro）
- 定位：生产力型——文字渲染/海报/图表/UI/信息密集排版 + 精确编辑。
- 输出：总像素 512*512–2048*2048（**最高 2K，无 4K**）；比例 1:8–8:1 自由（横竖屏皆可）；PNG。
- 参考图：**1–3 张**（工作区 `image_paths` 或公网 `image_urls`）；I2I 编辑/多图融合。
- 参数：`count` 1–6（单次调用总张数 ≤6）、`negative_prompt`（仅 qwen-image-3.0 系列，≤500 字符）、`seed`、`prompt_extend`、`watermark`、`edit_region`（框选提示）、`size`、`output_dir`。
- 强项：小字号文字准确、超长 prompt、多参考结构控制。限制：无 4K、无组图模式（批量用 `prompts` 多 prompt 一次调用，每 prompt 各自生成）。
- 成本：按张×档位（1K < 2K）。速度：中。
- 适合：海报/封面/带文字图、按参考图精确编辑。

### wan2.7-image-pro（万相图像 Pro）
- 定位：画质型——摄影级细节/光影/高分辨率。
- 输出：档位 1K / 2K（默认）/ **4K（仅纯文生图、非组图）**；或像素 768²–4096²、比例 1:8–8:1；**档位输出为方形**，有参考图时跟随最后一张比例；PNG。
- 参考图：多张（URL / 工作区路径）；编辑/多图融合/框选编辑/连贯组图。
- 参数：`count`、`prompt_extend`、`watermark`、`seed`、`edit_region`；**无 `negative_prompt`**（不要传；传入会被忽略或在提示词中降级处理，以工具返回的 warnings 为准）。
- 强项：4K 商业摄影/海报底图、四季/分镜组图、交互式局部编辑。限制：4K 仅限纯文生图；文本 ≤5000 字符。
- 成本：按张×档位（4K 最贵）。速度：中。
- 适合：摄影级单图、4K、组图、框选精修。

### wan2.7-image（万相图像 标准）
- 与 pro 同系列但**更快**；保守按 ≤2K 处理（官方未单列 4K）。
- 适合：快速出图/迭代草稿；成本低于 pro。

### qwen-image-2.0-pro / qwen-image-2.0（团队版）
- 定位：团队版 Token Plan 可用的千问图像 2.0 系列（个人版不可用；调用会返回 403 AccessDenied.Unpurchased 一类错误）。
- 个人版替代：`qwen-image-3.0-pro`（更强文字/编辑，最高 2K）或 `wan2.7-image*`。
- 参数以工具 schema 为准；不要因为“团队版有”就默认选用——先确认用户套餐。

## 视频模型

### wan3.0-video（万相旗舰）
- 输出：**480P / 720P / 1080P**；`ratio` 16:9（默认）/ 9:16 / 1:1 / 4:3 / 3:4 等（`adaptive` 跟随输入媒体）；**2–30s** 整数（默认 5；`-1` 由模型决定）；30fps（usage 实测确认）。
- 音频：**原生音频默认开**（`audio` 参数可控制，模型支持时）；`media` 中 `reference_audio` 可做口型同步/驱动（wav/mp3、2–30s、≤15MB、仅公网 URL）。
- 参考：`media` 中 `reference_image` + `reference_video` 合计 ≤5；`first_frame` ≤1；**有首帧时 ratio 忽略**；**首帧仅可与 `last_frame` 组合，不可与参考图/视频/file/link 同用**（官方 InvalidParameter 约束）；`file`（docx/ppt/pdf）与 `link`（网页）互斥。
- 保真用法：`reference_image` 立绘（参考锁，可多张，ratio 生效）或单独 `first_frame` 立绘（构图锁，比例随首帧）；二者不可叠加。
- 参数：`negative_prompt`（≤500 字符）、`seed`、`prompt_extend`、`watermark`、`duration`、`resolution`、`ratio`、`media`、`task_id`、`wait_seconds`、`output_dir`。
- 强项：电影级长视频、多镜头时间戳分镜、复杂物理/表演、原生音频。限制：参考 ≤5；file/link 互斥。
- 成本：按成功输出秒数×分辨率（1080P ≈ 720P×2.25；480P ≈ ×0.44）；失败不计费。
- 适合：>15 秒、多镜头、口型/配音、文件/网页转视频、参考锁保真（`reference_image` 立绘）。

### wan3.0-video-prime
- 与 wan3.0-video 同属万相 3.0 视频系列的高阶档位；**是否可用取决于套餐与官方当前开放情况**，未在本地验证。
- 不要默认选择；仅当用户明确要求或工具返回可用时使用，参数同 wan 系列（以工具 schema 为准）。

### happyhorse-1.1-t2v（纯文本短视频）
- 输出：480P / 720P / 1080P（默认 1080）；9 种 ratio（默认 16:9，含 9:21/21:9）；**3–15s**（默认 5）。
- 音频：原生音频（系列主打人物对话/唇形；语言数第三方称 7 种，官方 API 页未载明，不作承诺）。
- 参考：无（纯文本）。参数：`seed`、`watermark`（服务默认 true，工具按配置处理）；**无 `negative_prompt`**。
- 强项：带对话/表演的人物短视频、提示词理解与运动平滑。限制：≤15 秒、无参考图。
- 适合：从零创作对话短视频。

### happyhorse-1.1-i2v（首帧图生视频）
- 输出：480P / 720P / 1080P（默认 1080）；**比例跟随首帧**（ratio 忽略）；3–15s（默认 5）。
- 参考：`first_frame` **恰 1 张**（公网 URL 或工作区/Base64；≥300px、比例 1:2.5–2.5:1、≤20MB）。
- 强项：让单张静图动起来、运动质量好。限制：仅首帧、无多参考。
- 适合：已有满意静帧 → 动画化（两步法第二步）。

### happyhorse-1.1-r2v（多参考生视频）
- 输出：480P / 720P / 1080P（默认 1080）；9 种 ratio；3–15s（默认 5）。
- 参考：`media` 中 `reference_image` **1–9 张**（短边 ≥400px、≤20MB；URL/Base64）；prompt 用 `[Image 1]…[Image 9]` 按序指代。
- 强项：**角色/服装/道具跨镜头高一致性**。限制：≤9 参考、无 `negative_prompt`、≤15 秒。
- 适合：已有角色资产（设定表/立绘）→ 保持形象生成视频。

### happywan（HappyWan All-in-One）
- 官方定位：All-in-One 视频模型——文生视频、首帧与首尾帧控制、图片/视频/音频参考、视频编辑与延长；单次最长 **45 秒**（官方指南口径；以工具 schema/额度和上游返回为准）；480P / 720P / 1080P（Prime 版另有 4K/HDR，是否在 Token Plan 开放未确认）；输出 **24 fps**；可生成对白、背景音乐和音效。
- 官方另有 HappyWan 玩法：45 秒四季短片、按时间窗参考视频换画风并保留运镜（“style-edit”）。
- **本插件当前工具面（已核对）**：`qwen_video_generate` 的 `model` 枚举包含 `happywan`；参数校验与其他视频模型共用：`duration` 为 `-1` 或 **2–30 秒**（本版尚未开放官方指南所述的 45 秒上限），`resolution` 为 480P/720P/1080P，`ratio` 支持 adaptive 等 10 档，`media` 槽位为 `first_frame`/`last_frame`/`reference_image`/`reference_video`/`reference_audio`/`file`/`link`。官方指南中的 45 秒、24 fps、视频编辑/延长专有模式（如按时间窗改画风）**在本版未作为独立参数暴露**，是否被上游按通用参数接受需实测；**不要臆造参数名**（例如“源视频编辑模式”“延长段数”）。若用户需要 45 秒或明确编辑/延长能力，先说明本版工具未承诺该能力、建议以实测/官方文档为准，或用通用参数做最小验证后再继续。
- 成本：按成功输出秒数×分辨率；45 秒长视频成本显著高于 5–15 秒短片，调用前必须按 §2 确认模型/分辨率/秒数。

## 语音与决策模型

### qwen-audio-3.0-tts-plus（非实时语音合成）
- 工具：`qwen_tts_synthesize`；端点 `POST https://token-plan.maas.qianwenaiapi.com/api/v1/services/audio/tts/SpeechSynthesizer`。
- 用途：文本 → 音频（mp3/wav/pcm/opus，默认 mp3、22050 Hz，具体以工具 schema 为准）；支持音色选择（音色名以官方音色表与工具 schema 为准，不要编造音色）。实测服务要求显式 voice（省略会 400 `Request voice is invalid!`）；工具默认 `longanlingxin`，`longanhuan_v3.6` 亦可用。
- 产物落盘到工作区 `qwen-audio/`（可 `output_dir` 覆盖），返回 path / bytes / format / usage；按字符计费，长文本先确认。
- 限制：非实时；不支持声音克隆/音色设计（不在 Token Plan 范围）。

### qwen-audio-3.0-asr-flash（非实时语音识别）
- 工具：`qwen_asr_transcribe`；端点 `POST https://token-plan.maas.qianwenaiapi.com/api/v1/services/aigc/multimodal-generation/generation`。
- 输入：本地工作区音频（插件编码为 data URL，≤约 20MiB）或公网 https URL；`format` 必填（按扩展名或参数）；音频时长 **≤5 分钟**（超长先切分；工具无法本地判断时长时由上游拒绝）。
- 输出：转写文本、句级信息（如返回）与 usage；公网 https URL 在 `channel=auto` 下优先走 Harness 权益 MCP（`SpeechGenerateText`），本地文件或带 `sample_rate`/`language_hints`/`model` 时回落 Credits；显式 `harness` 不可用时报错。
- 限制：非实时；不支持实时流式 ASR。

### decision-model（决策模型）
- 工具：`qwen_decide`；端点 `POST https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/systemone`（原 `decision-model-preview` 已弃用，统一用 `decision-model`）。
- 输入：`state`（文本/对象/数组）+ `questions`（按 id 键控；类型 `choice` / `score` / `noul`，附 instructions 与 criteria/scale）+ 可选 `image` / `images`（最多 16 张图，每题最多 4 张）。
- 输出：结构化 `answers`（choice/score/noul、probabilities、confidence，无生成式散文）；批量问题一次并行判定。
- 仅 Credits；不做自然语言兜底解析。

### qwen-audio-3.0-realtime-plus（实时语音，非模型工具）
- 形态：本机 Python 助手 `realtime/qwen_realtime_voice.py`；官方 WebSocket `wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime?model=qwen-audio-3.0-realtime-plus`。
- 需要本机 Python 3.9+、麦克风、扬声器与手动安装的 `websockets>=15`、`sounddevice`、`certifi`；输入 16 kHz / 输出 24 kHz PCM；`server_vad` 断句；终端打印 `[你说]` / `[AI]`。
- 入口：插件面板「实时语音」或 `/qwen-voice`（start/stop/status）；仅交互式手动启动、不自动重连、不后台常驻；走 Credits。
- 当前版本只做纯语音对话（不做工具调用）；详见 `realtime/README.md`。

## 成本与速度相对

- 图像：按张×档位，4K > 2K > 1K；`wan2.7-image` 比 pro 快/便宜。
- 视频：按成功输出秒数×分辨率；1080P ≈ 720P×2.25、480P ≈ ×0.44；秒数线性；**失败不计费**。
- TTS 按字符、ASR 按音频时长、决策按调用/输入量；具体以官方控制台为准。
- 模型间单价以千问/百炼控制台为准；Credits 用尽停止、不转按量。

## 来源与许可

本文件改写自 [`sh-lsy/dsh-qwen-media@1.2.2`](https://github.com/sh-lsy/dsh-qwen-media) 的 `references/model-cards.md`（MIT，Copyright (c) 2026 SH），并依据当前 Token Plan 官方模型页更新；官方链接见 `docs/DETAIL.md` 附录。
