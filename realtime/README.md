# 实时语音助手（`qwen-audio-3.0-realtime-plus`）

`realtime/qwen_realtime_voice.py` 是「千问 Token Plan 全能版」插件自带的**本机实时语音客户端**：通过 Token Plan 官方实时语音 WebSocket 协议，把本机麦克风采集的 16 kHz PCM 发给 `qwen-audio-3.0-realtime-plus`，并播放 24 kHz PCM 回复、在终端打印语音转写。

- 协议与事件参照官方文档：[接入实时语音对话模型](https://platform.qianwenai.com/docs/token-plan/best-practices/realtime-voice)。
- 计费：仅走 **Token Plan Credits**（`sk-sp-` 订阅 Key）；不走 Harness 权益，也不会自动转按量计费。
- 形态：**仅交互式手动启动**的本机助手；不后台常驻、不自动重连、不批量调用。

> 未验证声明：本版本**未使用真实 `sk-sp-` Key 做 live 语音会话验证**。协议字段、事件名与官方示例一致；离线流程已用本地桩（伪造 WebSocket / 音频设备）验证。首次真机使用请在安静环境、戴耳机试一次短会话。

## 前置条件

- Python **3.9+**（本机有麦克风与扬声器；远程主机 / 无音频设备环境不可用）。
- Token Plan 个人版或团队版订阅，Key 以 `sk-sp-` 开头；实时语音按 Credits 计费。
- 能访问 `wss://token-plan.maas.qianwenaiapi.com`（支持 `HTTPS_PROXY` 等标准代理环境变量的网络环境）。
- 首次运行时，系统可能会询问是否允许终端 / DSH 访问麦克风，请选择允许。

## 依赖与安装（手动安装，脚本不会自动安装）

```bash
pip install "websockets>=15" sounddevice certifi
```

- `websockets>=15`：WebSocket 客户端（`additional_headers` 等 API 需要 15+）。
- `sounddevice`：麦克风采集与扬声器播放（依赖系统 PortAudio；Windows / macOS 的 wheel 通常自带）。
- `certifi`：TLS 根证书。
- Linux 如加载 `sounddevice` 时报 PortAudio 缺失，请先用系统包管理器安装 PortAudio（如 Debian/Ubuntu：`sudo apt-get install libportaudio2`），本插件不会代你安装系统包。
- 依赖缺失时脚本会以中文列出缺失项并给出上面的 `pip install` 命令，然后以退出码 `2` 退出；**不会自动执行任何安装命令**。

## 如何启动

### 方式一：从 DSH 插件启动（推荐）

在插件面板的「实时语音」区域点击开始（或会话内 `/qwen-voice` 命令，若当前版本注册了该命令）。宿主会：

1. 从 DSH 凭据库读取 `QWEN_TOKEN_PLAN_CN_API_KEY`（`sk-sp-`），通过**子进程环境变量**注入；Key 不进浏览器、不进命令行参数、不落盘。
2. 运行 `python realtime/qwen_realtime_voice.py`（可选 `--voice` / `--instructions`）。
3. 子进程输出打印到 Host 日志并暂存于 `/status` 的 `realtime.output`（已脱敏）；面板只展示运行状态/最近错误，不内嵌转写文本。点击停止（或向子进程发送中断）即可结束会话。

### 方式二：本机终端独立运行

先在本机终端设置环境变量（**不要把 Key 贴进聊天、命令行参数、脚本或仓库**；PowerShell 可用 `$env:QWEN_TOKEN_PLAN_CN_API_KEY = ...`，bash 可用 `export QWEN_TOKEN_PLAN_CN_API_KEY=...`），然后：

```bash
python realtime/qwen_realtime_voice.py
python realtime/qwen_realtime_voice.py --voice longanqian --instructions "你是一个简洁的中文语音助手。"
```

看到 `开始说话，按 Ctrl+C 结束。` 后即可说话；终端会打印 `[你说] …` 与 `[AI] …`，扬声器播放模型语音。按 `Ctrl+C` 干净退出（退出码 `0`）。

## 参数与环境变量

| 参数 | 环境变量 | 默认 | 说明 |
|---|---|---|---|
| `--voice NAME` | `QWEN_REALTIME_VOICE` | `longanqian` | 音色名称。以官方文档/控制台当前可用音色为准，本脚本不内置音色白名单。 |
| `--instructions TEXT` | `QWEN_REALTIME_INSTRUCTIONS` | `你是语音助手，回答简洁自然。` | 系统指令；留空回落到默认值。 |
| `--url WSS_URL` | `QWEN_REALTIME_WS_URL` | 官方 `wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime?model=qwen-audio-3.0-realtime-plus` | 仅允许官方 `wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime`（443 端口、无内嵌凭据）或本机回环 IP（`127.0.0.1`/`[::1]`，可 `ws://`）；其它 `wss://` 主机一律拒绝，避免 Bearer Key 被发往第三方。 |
| `--check` | — | — | 环境自检：不联网、不打开音频流、不需要 Key；输出一行 JSON（见下）。 |
| `--list-devices` | — | — | 列出本机输入/输出音频设备；不联网、不启动会话。 |
| `--verbose` | — | 关 | 打印连接事件、清除缓冲等调试信息（不打印 Key）。 |
| `--version` / `--help` | — | — | 版本与帮助。 |

优先级：**命令行参数 > 环境变量 > 默认值**。

## 会话行为

1. 读取并校验 `QWEN_TOKEN_PLAN_CN_API_KEY`（必须存在且以 `sk-sp-` 开头；缺失、前缀不符时在**发起任何网络连接之前**以退出码 `2` 退出）。
2. 导入依赖并加载 `certifi` 根证书，连接官方 `wss://` 地址，请求头 `Authorization: Bearer <Key>`。
3. 等待服务端首条事件（通常为 `session.created`），然后发送 `session.update`：

```json
{
  "type": "session.update",
  "session": {
    "modalities": ["audio", "text"],
    "voice": "longanqian",
    "instructions": "你是语音助手，回答简洁自然。",
    "input_audio_format": "pcm",
    "output_audio_format": "pcm",
    "turn_detection": { "type": "server_vad", "threshold": 0.5, "silence_duration_ms": 600 }
  }
}
```

4. 采集麦克风：16 kHz、单声道、int16 PCM、每块 1600 字节（100 ms），以 `input_audio_buffer.append` 逐块发送。
5. 接收并处理事件：
   - `conversation.item.input_audio_transcription.completed` → 打印 `[你说] <转写>`；
   - `response.audio.delta` → Base64 解码后写入播放队列（24 kHz 单声道 int16 PCM）；
   - `response.audio_transcript.delta` / `response.audio_transcript.done` → 累积并打印 `[AI] <文本>`；
   - `response.text.delta` / `response.text.done` → 文本输出（如服务端发送）同样打印 `[AI]`；
   - `input_audio_buffer.speech_started` → 清空本地尚未播放的音频缓冲（服务端 VAD 负责断句/打断；本地清缓冲避免模型语音盖住用户）；
   - `response.done`（`status=failed`）、`error`、`conversation.item.input_audio_transcription.failed` → 打印脱敏后的 `[错误]`；
   - `session.updated` 等其余事件仅在 `--verbose` 下打印。
6. `Ctrl+C`：取消收发任务、关闭麦克风/扬声器、关闭 WebSocket、退出码 `0`。**不自动重连**（避免用户不知情时重复消耗 Credits）。

## `--check` 输出与退出码

`python realtime/qwen_realtime_voice.py --check` 输出**一行 JSON**（不联网、不打开音频流、不输出 Key 值）：

```json
{
  "ok": false,
  "version": "1.0.0",
  "python": "3.12.16",
  "deps": { "websockets": false, "sounddevice": false, "certifi": true },
  "versions": { "certifi": "2026.11.20" },
  "audio": { "input": false, "output": false, "error": null },
  "key": { "ref": "QWEN_TOKEN_PLAN_CN_API_KEY", "present": false, "validPrefix": false },
  "installHint": "pip install \"websockets>=15\" sounddevice certifi",
  "problems": ["未安装 websockets（需要 >=15）", "未安装 sounddevice"]
}
```

- `ok`：`deps` 三项均可用（`websockets` 需 15+）**且**默认输入、输出音频设备均存在时为 `true`；`key` 是否配置不影响 `ok`（Key 由宿主注入，单独报告）。
- `deps` 的键名与 `docs/HOST-API.md` 的 `realtime.deps` 一致，宿主可直接复用本 JSON 填充 `/status` 的 `realtime` 字段。
- `--check` 退出码：`0` = `ok` 为真；`3` = 依赖或音频设备不可用。

完整退出码：

| 退出码 | 含义 |
|---|---|
| `0` | 正常结束、`Ctrl+C` 干净退出、`--help` / `--version`、`--check` 通过 |
| `1` | 会话运行期错误（鉴权失败、网络/TLS、连接断开、音频设备打开失败等） |
| `2` | 参数错误、缺少/错误类型的 Key、缺少 Python 依赖、非法的 `--url` |
| `3` | `--check` 检测到依赖或音频设备不可用 |

## 安全与隐私

- **Key 来源唯一**：只从环境变量 `QWEN_TOKEN_PLAN_CN_API_KEY` 读取；不接受命令行参数传入，不写入任何文件、日志或缓存。
- **输出脱敏**：所有服务端错误、异常信息在打印前都会把 Key 与 `sk-…` 形态的令牌替换为 `[已隐藏]` / `sk-***`；`--check` 只输出 `present` / `validPrefix` 布尔值。
- **传输**：默认官方 `wss://` 地址并校验证书（`certifi`）；仅允许官方主机或显式回环 IP，非回环地址拒绝 `ws://` 明文，拒绝任意第三方 `wss://` 主机、内嵌凭据与非默认端口。
- **数据流**：音频在本机与 Token Plan 之间直接传输；终端会打印转写文本与模型回复文本——若宿主捕获子进程输出，这些文本可能进入其日志，请按你的隐私要求使用。
- **不自动重连、不后台常驻、不批量调用**：每次会话由用户手动启动；断线后需重新显式启动。

## 限制（当前版本）

- **未做真实 Key 的 live 验证**：`session.update` 各字段、`response.audio.delta` 音频格式、转写事件、打断行为均按官方示例实现，真机差异以实测为准。
- 官方 Token Plan 实时语音示例**只处理语音输入与输出**；本客户端不实现工具调用、函数调用、联网搜索事件；模型页所述增强能力不在本脚本承诺范围内。
- 无耳机外放时，模型语音可能被麦克风再次采集并触发打断；建议使用耳机。
- 本机助手仅在运行 DSH 的机器且具备麦克风/扬声器时可用；远程执行主机、容器、无音频环境请勿启动。
- Agent 工具的 Bash 调用有超时限制；长时间对话建议把脚本作为独立进程运行（或由插件面板启动），不要依赖一次性命令超时。
- 依赖不会自动安装；Python 版本低于 3.9 或依赖缺失时无法启动。
- 本脚本不保存会话记录、不落盘音频；转写文本仅输出到终端。

## 常见问题

| 现象 | 处理 |
|---|---|
| `缺少运行实时语音所需的 Python 依赖` | 按提示手动执行 `pip install "websockets>=15" sounddevice certifi`；Linux 另装 PortAudio 系统库。 |
| `环境变量 QWEN_TOKEN_PLAN_CN_API_KEY 的值不是 sk-sp- 前缀` | 当前 Key 是按量付费或 Harness 权益 Key；请在 DSH 凭据库改配 `sk-sp-` 的 Token Plan 订阅 Key。 |
| `鉴权失败（HTTP 401/403）` | Key 无效/过期、与站点不匹配或套餐无实时语音权限；重新配置 `sk-sp-` Key 并确认套餐包含实时语音对话。 |
| `请求被限流或额度不足（HTTP 429）` | 稍后重试；若 Credits 用尽，等待订阅月重置或升级套餐（不会自动转按量）。 |
| `无法打开麦克风输入` / `无法打开或写入扬声器输出` | 检查设备是否被其他程序占用、系统麦克风权限、默认输入/输出设备；可先运行 `--list-devices` 与 `--check`。 |
| 收不到声音或识别不到说话 | 确认系统允许终端/DSH 访问麦克风；`--verbose` 查看事件；确认默认输入设备正确。 |
| 一直显示 `[连接]` 后超时 | 检查网络、代理、防火墙是否允许访问 `wss://token-plan.maas.qianwenaiapi.com`。 |
| `TLS/证书校验失败` | 检查系统时间、代理证书设置。 |

## 许可与来源

- 本客户端由本插件（MIT）独立实现，协议字段与事件名参照[官方实时语音文档](https://platform.qianwenai.com/docs/token-plan/best-practices/realtime-voice)。
- 模型选型、提示词与错误路由等技能知识来自 `sh-lsy/dsh-qwen-media@1.2.2`（MIT，Copyright (c) 2026 SH），与本脚本无代码复用关系；详见根目录 `THIRD_PARTY_NOTICES.md`。
