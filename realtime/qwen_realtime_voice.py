#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""千问 Token Plan 实时语音对话客户端（qwen-audio-3.0-realtime-plus）。

由 @dsh-gis/dsh-qwen-token-plan-allin 插件启动（Host 通过环境变量注入 Token Plan Key），
也可以在本机终端单独运行。协议与事件名对照官方文档《接入实时语音对话模型》：
https://platform.qianwenai.com/docs/token-plan/best-practices/realtime-voice

设计约束：
- Key 只从环境变量 QWEN_TOKEN_PLAN_CN_API_KEY 读取，只存在于进程内存；
  不打印、不落盘、不进 argv；所有来自服务端的错误文本都会先脱敏。
- 依赖 websockets>=15、sounddevice、certifi；缺失时只给出中文提示与安装命令，
  绝不自动 pip 安装。
- 仅交互式手动启动：不自动重连（避免重复产生 Credits）、不后台常驻、不批量调用。
- 输入 16 kHz / 输出 24 kHz 单声道 PCM；session.update 使用 server_vad 服务端断句。
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import importlib.util
import json
import os
import platform
import queue
import re
import ssl
import sys
import threading
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlsplit

SCRIPT_VERSION = "1.0.0"

# 官方 Token Plan 实时语音地址（北京）；模型与地址均以官方文档为准。
MODEL_ID = "qwen-audio-3.0-realtime-plus"
WS_URL = "wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime?model=" + MODEL_ID
# 允许携带 Bearer Key 连接的主机白名单：仅官方 Token Plan 主机与显式回环字面量。
# 不能用任意 wss:// 主机，否则 --url / 环境变量可把 Key 发往第三方。
OFFICIAL_WS_HOST = "token-plan.maas.qianwenaiapi.com"
LOOPBACK_HOSTS = ("127.0.0.1", "::1")

# 凭据引用名固定为 DSH 凭据库的规范名；只从环境变量读取，不接受命令行传入。
API_KEY_ENV = "QWEN_TOKEN_PLAN_CN_API_KEY"
VOICE_ENV = "QWEN_REALTIME_VOICE"
INSTRUCTIONS_ENV = "QWEN_REALTIME_INSTRUCTIONS"
WS_URL_ENV = "QWEN_REALTIME_WS_URL"

DEFAULT_VOICE = "longanqian"
DEFAULT_INSTRUCTIONS = "你是语音助手，回答简洁自然。"

# 音频参数：官方示例为 16 kHz 输入、24 kHz 输出、单声道 int16 PCM。
INPUT_SAMPLE_RATE = 16000
OUTPUT_SAMPLE_RATE = 24000
INPUT_CHANNELS = 1
OUTPUT_CHANNELS = 1
INPUT_BLOCK_SIZE = 1600  # 100 ms @ 16 kHz，与官方示例一致。

# 服务端 VAD 参数（官方示例默认值）。
VAD_THRESHOLD = 0.5
VAD_SILENCE_DURATION_MS = 600

CONNECT_TIMEOUT_SECONDS = 20
SESSION_PRIME_TIMEOUT_SECONDS = 10

MIN_WEBSOCKETS_MAJOR = 15
INSTALL_HINT = 'pip install "websockets>=15" sounddevice certifi'

# 运行期内存中的 Key 副本，仅用于把服务端/异常文本里的 Key 脱敏；绝不输出。
_SECRET = ""
_SECRET_PATTERN = re.compile(r"sk-[A-Za-z0-9._-]{4,}")


class ConfigError(Exception):
    """参数 / Key / 环境配置问题（退出码 2）。"""


class DependencyError(ConfigError):
    """缺少 Python 依赖或音频库（退出码 2）。"""


class RealtimeError(Exception):
    """会话运行期错误（退出码 1）。"""


@dataclass
class Options:
    ws_url: str
    voice: str
    instructions: str
    api_key: str
    verbose: bool = False


@dataclass
class TranscriptState:
    output_parts: List[str] = field(default_factory=list)
    text_parts: List[str] = field(default_factory=list)


def redact(value: Any) -> str:
    """把文本中可能出现的 Key 替换为占位符；用于一切服务端/异常文本输出。"""
    text = str(value)
    if _SECRET:
        text = text.replace(_SECRET, "[已隐藏]")
    return _SECRET_PATTERN.sub("sk-***", text)


def configure_stdio() -> None:
    """统一以 UTF-8 输出中文（Windows 管道/重定向时也不乱码），并开启行缓冲。"""
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is None:
            continue
        try:
            reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
        except (ValueError, OSError):
            pass


def _module_version(module_name: str, module: Any) -> str:
    version = getattr(module, "__version__", None)
    if isinstance(version, str) and version:
        return version
    try:
        from importlib import metadata

        return metadata.version(module_name)
    except Exception:
        return "unknown"


def _websockets_major(version: str) -> int:
    match = re.match(r"\s*(\d+)", version or "")
    return int(match.group(1)) if match else 0


def _import_sounddevice() -> Tuple[Any, Optional[str]]:
    """导入 sounddevice；区分「未安装」与「PortAudio 加载失败」。"""
    try:
        import sounddevice as sd  # type: ignore

        return sd, None
    except Exception as exc:  # ImportError 或 OSError（缺少 PortAudio 动态库）
        return None, redact(exc)


def describe_audio_error(exc: Exception) -> str:
    """把音频设备异常转成可操作的中文提示。"""
    text = redact(exc)
    name = type(exc).__name__
    if isinstance(exc, OSError) or "PortAudio" in name or "PortAudio" in text or "audio" in text.lower():
        return (
            text
            + "。请确认本机有可用的麦克风与扬声器、系统已允许终端/DSH 访问麦克风；"
            "远程主机、无音频设备的环境不支持实时语音。"
        )
    return text


def build_check_report() -> Dict[str, Any]:
    """环境自检（不联网、不打开音频流、不输出 Key 值）。

    `ok` 表示本机依赖与默认音频设备均可用；Key 是否配置单独放在 `key` 字段，
    供宿主 `/status` 诊断复用（deps 的键名与 HOST-API 的 realtime.deps 一致）。
    """
    report: Dict[str, Any] = {
        "ok": False,
        "version": SCRIPT_VERSION,
        "python": platform.python_version(),
        "deps": {"websockets": False, "sounddevice": False, "certifi": False},
        "versions": {},
        "audio": {"input": False, "output": False, "error": None},
        "key": {"ref": API_KEY_ENV, "present": False, "validPrefix": False},
        "installHint": INSTALL_HINT,
        "problems": [],
    }
    problems: List[str] = report["problems"]
    raw_key = (os.environ.get(API_KEY_ENV) or "").strip()
    report["key"]["present"] = bool(raw_key)
    report["key"]["validPrefix"] = raw_key.startswith("sk-sp-")

    # websockets：要求 >=15（additional_headers 等 API 在 15 中稳定）。
    if importlib.util.find_spec("websockets") is None:
        problems.append("未安装 websockets（需要 >=15）")
    else:
        try:
            import websockets

            version = _module_version("websockets", websockets)
            report["versions"]["websockets"] = version
            if _websockets_major(version) >= MIN_WEBSOCKETS_MAJOR:
                report["deps"]["websockets"] = True
            else:
                problems.append(
                    "websockets 版本过低（当前 " + version + "，需要 >= " + str(MIN_WEBSOCKETS_MAJOR) + "）"
                )
        except Exception as exc:
            problems.append("websockets 导入失败：" + redact(exc))

    # certifi：TLS 根证书。
    if importlib.util.find_spec("certifi") is None:
        problems.append("未安装 certifi")
    else:
        try:
            import certifi

            report["deps"]["certifi"] = True
            report["versions"]["certifi"] = _module_version("certifi", certifi)
        except Exception as exc:
            problems.append("certifi 导入失败：" + redact(exc))

    # sounddevice：需要 PortAudio；query_devices 只枚举设备，不打开音频流。
    if importlib.util.find_spec("sounddevice") is None:
        problems.append("未安装 sounddevice")
    else:
        sd, error = _import_sounddevice()
        if sd is None:
            problems.append("sounddevice 加载失败（可能缺少 PortAudio 系统库）：" + (error or "未知错误"))
        else:
            report["deps"]["sounddevice"] = True
            report["versions"]["sounddevice"] = _module_version("sounddevice", sd)
            audio_errors: List[str] = []
            try:
                sd.query_devices(kind="input")
                report["audio"]["input"] = True
            except Exception as exc:
                audio_errors.append("没有可用的输入设备（麦克风）：" + describe_audio_error(exc))
            try:
                sd.query_devices(kind="output")
                report["audio"]["output"] = True
            except Exception as exc:
                audio_errors.append("没有可用的输出设备（扬声器）：" + describe_audio_error(exc))
            if audio_errors:
                report["audio"]["error"] = "；".join(audio_errors)

    report["ok"] = bool(
        all(report["deps"].values())
        and report["audio"]["input"]
        and report["audio"]["output"]
    )
    return report


def load_dependencies() -> Tuple[Any, Any, Any]:
    """导入运行期依赖；任何缺失都汇总成一条中文提示（不自动安装）。"""
    missing: List[str] = []
    ws_module: Any = None
    sd: Any = None
    certifi_module: Any = None

    if importlib.util.find_spec("websockets") is None:
        missing.append("websockets（需要 >=15）")
    else:
        try:
            import websockets as ws_module

            version = _module_version("websockets", ws_module)
            if _websockets_major(version) < MIN_WEBSOCKETS_MAJOR:
                missing.append("websockets（当前 " + version + "，需要 >=15）")
                ws_module = None
        except Exception as exc:
            missing.append("websockets（导入失败：" + redact(exc) + "）")
            ws_module = None

    if importlib.util.find_spec("sounddevice") is None:
        missing.append("sounddevice")
    else:
        sd, error = _import_sounddevice()
        if sd is None:
            missing.append("sounddevice（已安装但加载失败，可能缺少 PortAudio 系统库：" + (error or "未知错误") + "）")

    if importlib.util.find_spec("certifi") is None:
        missing.append("certifi")
    else:
        try:
            import certifi as certifi_module
        except Exception as exc:
            missing.append("certifi（导入失败：" + redact(exc) + "）")
            certifi_module = None

    if missing:
        raise DependencyError(
            "缺少运行实时语音所需的 Python 依赖：\n"
            + "\n".join("  - " + item for item in missing)
            + "\n请手动安装（本客户端不会自动安装任何依赖）：\n"
            + "  \"" + sys.executable + "\" -m " + INSTALL_HINT
            + "\n说明：需要 Python 3.9+ 与可用的麦克风/扬声器；首次使用还需在系统设置中允许终端/DSH 访问麦克风。"
        )

    return ws_module, sd, certifi_module


def _pick(cli_value: Optional[str], env_value: Optional[str], default: str) -> str:
    """优先级：命令行参数 > 环境变量 > 默认值；空白值视为未设置。"""
    for value in (cli_value, env_value):
        if value is not None and value.strip() != "":
            return value.strip()
    return default


def validate_ws_url(url: str) -> None:
    """只允许官方 wss:// 主机（默认端口、无内嵌凭据）；仅显式回环 IP 允许 ws://。

    Key 会以 Authorization: Bearer 发送到该地址，因此不能接受任意 wss:// 主机：
    否则 --url 或 QWEN_REALTIME_WS_URL 可把订阅 Key 发往第三方。"""
    parsed = urlsplit(url)
    hostname = (parsed.hostname or "").lower()
    bare_host = hostname[1:-1] if hostname.startswith("[") and hostname.endswith("]") else hostname
    if parsed.username is not None or parsed.password is not None:
        raise ConfigError(
            "实时语音地址不能包含内嵌用户名或密码；请去掉 URL 中的凭据。"
            "默认请勿设置 --url / " + WS_URL_ENV + "。"
        )
    if parsed.fragment:
        raise ConfigError("实时语音地址不能带 #fragment；请只保留官方 wss:// 地址。")
    if parsed.scheme == "wss" and bare_host == OFFICIAL_WS_HOST:
        port = parsed.port
        if port is not None and port != 443:
            raise ConfigError("实时语音官方端点只允许默认端口 443；请勿改写端口。")
        if not parsed.path.startswith("/api-ws/v1/realtime"):
            raise ConfigError("实时语音官方端点路径必须是 /api-ws/v1/realtime；请勿改写路径。")
        return
    if parsed.scheme in ("ws", "wss") and bare_host in LOOPBACK_HOSTS:
        # 本地调试/测试桩：仅允许显式回环 IP 字面量（不含 localhost 域名）。
        return
    raise ConfigError(
        "实时语音地址仅允许官方 wss://" + OFFICIAL_WS_HOST + "/api-ws/v1/realtime 或本机回环 IP（127.0.0.1/[::1]）；"
        "为避免 Key 被发往非官方主机，已拒绝。默认请勿设置 --url / " + WS_URL_ENV + "。"
    )


def resolve_options(args: argparse.Namespace, environ: Dict[str, str]) -> Options:
    voice = _pick(args.voice, environ.get(VOICE_ENV), DEFAULT_VOICE) or DEFAULT_VOICE
    instructions = _pick(args.instructions, environ.get(INSTRUCTIONS_ENV), DEFAULT_INSTRUCTIONS)
    instructions = instructions or DEFAULT_INSTRUCTIONS
    url = _pick(args.url, environ.get(WS_URL_ENV), WS_URL) or WS_URL
    validate_ws_url(url)
    api_key = (environ.get(API_KEY_ENV) or "").strip()
    return Options(ws_url=url, voice=voice, instructions=instructions, api_key=api_key, verbose=bool(args.verbose))


def validate_api_key(api_key: str) -> None:
    """在导入依赖、发起任何网络连接之前校验 Key 是否存在且为 sk-sp- 订阅 Key。"""
    if not api_key:
        raise ConfigError(
            "未找到环境变量 " + API_KEY_ENV + "，已退出（未发起任何网络连接）。\n"
            "请通过 DSH 插件面板「实时语音」启动（Key 由宿主从凭据库注入环境变量），"
            "或先在 DSH 凭据库配置 Token Plan Key 后重试。\n"
            "注意：不要把 Key 贴在聊天、命令行参数或任何文件里。"
        )
    if not api_key.startswith("sk-sp-"):
        raise ConfigError(
            "环境变量 " + API_KEY_ENV + " 的值不是 sk-sp- 前缀：实时语音属于 Token Plan Credits 能力，"
            "只接受 Token Plan 订阅 Key（sk-sp-）。\n"
            "已拒绝启动（未发起任何网络连接）。请改用 Token Plan 个人版/团队版 Key；"
            "按量付费（sk-）或 Harness 权益 Key（sk-ws-）不能用于实时语音。"
        )
    if any(ch.isspace() or ord(ch) < 0x20 or ord(ch) == 0x7F for ch in api_key):
        raise ConfigError(
            "环境变量 " + API_KEY_ENV + " 的值包含空白或控制字符，已拒绝启动（未发起任何网络连接）。\n"
            "Key 值不会被打印；请从控制台重新复制完整的 sk-sp- 订阅 Key 后再配置。"
        )


class AudioPlayer:
    """24 kHz 单声道 int16 PCM 播放线程：把 response.audio.delta 的字节流写入扬声器。"""

    def __init__(self, sd: Any) -> None:
        self._sd = sd
        self._queue: "queue.Queue[Optional[bytes]]" = queue.Queue()
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        # A delta decoded from base64 may split one int16 sample across chunks;
        # hold the odd trailing byte until the next chunk completes it instead
        # of handing RawOutputStream an odd length (which it rejects).
        self._pending = b""
        self.error: Optional[str] = None

    def start(self) -> None:
        self._thread = threading.Thread(target=self._run, name="qwen-realtime-player", daemon=True)
        self._thread.start()

    def submit(self, chunk: bytes) -> None:
        if not self._stop.is_set():
            self._queue.put(chunk)

    def clear(self) -> None:
        """用户开始说话（server_vad 触发）时丢弃尚未播放的本地缓冲，避免盖住用户。"""
        if self._stop.is_set():
            return
        while True:
            try:
                self._queue.get_nowait()
            except queue.Empty:
                break

    def stop(self) -> None:
        """发送哨兵并等待播放线程退出；不阻塞事件循环。"""
        self._stop.set()
        self._queue.put(None)
        thread = self._thread
        if thread is not None and thread.is_alive():
            thread.join(timeout=3.0)

    def _run(self) -> None:
        try:
            with self._sd.RawOutputStream(
                samplerate=OUTPUT_SAMPLE_RATE, channels=OUTPUT_CHANNELS, dtype="int16"
            ) as stream:
                while True:
                    chunk = self._queue.get()
                    if chunk is None or self._stop.is_set():
                        break
                    if not chunk:
                        continue
                    data = self._pending + chunk if self._pending else chunk
                    usable = len(data) - (len(data) % 2)
                    self._pending = data[usable:]
                    if usable:
                        stream.write(data[:usable])
        except Exception as exc:
            self.error = "无法打开或写入扬声器输出（24 kHz 单声道）：" + describe_audio_error(exc)


def _decode_event(raw: Any, verbose: bool) -> Optional[Dict[str, Any]]:
    """解析一条 WebSocket 文本消息为事件字典；非 JSON 消息在 verbose 下提示一次。"""
    if isinstance(raw, (bytes, bytearray)):
        raw = raw.decode("utf-8", errors="replace")
    if not isinstance(raw, str):
        return None
    try:
        event = json.loads(raw)
    except (ValueError, TypeError):
        if verbose:
            print("[事件] 收到无法解析的非 JSON 消息（长度 " + str(len(raw)) + "）。", flush=True)
        return None
    if not isinstance(event, dict):
        return None
    return event


def handle_event(event: Dict[str, Any], state: TranscriptState, player: AudioPlayer, verbose: bool) -> None:
    """处理单个服务端事件：转写打印、音频入队、错误脱敏、打断清缓冲。"""
    event_type = str(event.get("type") or "")
    if event_type == "conversation.item.input_audio_transcription.completed":
        text = str(event.get("transcript") or "").strip()
        print("\n[你说] " + redact(text), flush=True)
    elif event_type == "conversation.item.input_audio_transcription.failed":
        error = event.get("error")
        message = error.get("message") if isinstance(error, dict) else error
        print("\n[错误] 语音转写失败：" + redact(message or "未知原因"), flush=True)
    elif event_type == "response.audio.delta":
        delta = event.get("delta")
        if isinstance(delta, str) and delta:
            try:
                player.submit(base64.b64decode(delta))
            except Exception as exc:
                print("\n[错误] 无法解析音频数据：" + redact(exc), flush=True)
    elif event_type == "response.audio_transcript.delta":
        delta = event.get("delta")
        if isinstance(delta, str):
            state.output_parts.append(delta)
    elif event_type == "response.audio_transcript.done":
        text = event.get("transcript")
        if not isinstance(text, str) or not text:
            text = "".join(state.output_parts)
        state.output_parts.clear()
        if text.strip():
            print("[AI] " + redact(text.strip()), flush=True)
    elif event_type == "response.text.delta":
        delta = event.get("delta")
        if isinstance(delta, str):
            state.text_parts.append(delta)
    elif event_type == "response.text.done":
        text = event.get("text")
        if not isinstance(text, str) or not text:
            text = "".join(state.text_parts)
        state.text_parts.clear()
        if text.strip():
            print("[AI] " + redact(text.strip()), flush=True)
    elif event_type == "input_audio_buffer.speech_started":
        # 服务端 VAD 判定用户开口：丢弃尚未播放的本地音频，避免模型声音盖住用户。
        player.clear()
        if verbose:
            print("[事件] 检测到说话，已清空本地待播放缓冲。", flush=True)
    elif event_type == "response.done":
        response = event.get("response")
        status = response.get("status") if isinstance(response, dict) else None
        if state.output_parts:
            # 极少数情况下没有单独的 transcript.done：在 response.done 补打已累积的文本。
            text = "".join(state.output_parts)
            state.output_parts.clear()
            if text.strip():
                print("[AI] " + redact(text.strip()), flush=True)
        if state.text_parts:
            # 文本模式的 delta 也可能缺 text.done，同样在 response.done 补打并清空。
            text = "".join(state.text_parts)
            state.text_parts.clear()
            if text.strip():
                print("[AI] " + redact(text.strip()), flush=True)
        if status == "failed":
            details = response.get("status_details") if isinstance(response, dict) else None
            error = details.get("error") if isinstance(details, dict) else None
            code = error.get("code") if isinstance(error, dict) else None
            message = error.get("message") if isinstance(error, dict) else None
            label = (str(code) + "：" if code else "") + str(message or "未知原因")
            print("\n[错误] 本次回复生成失败：" + redact(label), flush=True)
        elif verbose:
            print("[事件] response.done status=" + redact(status or "unknown"), flush=True)
    elif event_type == "error":
        error = event.get("error")
        if not isinstance(error, dict):
            error = event
        code = error.get("code") or error.get("type") or "error"
        message = error.get("message") or ""
        print("\n[错误] " + redact(code) + (("：" + redact(message)) if message else ""), flush=True)
    elif event_type == "session.updated":
        if verbose:
            print("[事件] 会话配置已生效。", flush=True)
    elif event_type in (
        "session.created",
        "input_audio_buffer.speech_stopped",
        "input_audio_buffer.committed",
        "input_audio_buffer.cleared",
        "response.created",
        "response.audio.done",
    ):
        if verbose:
            print("[事件] " + event_type, flush=True)
    elif verbose:
        print("[事件] " + redact(event_type), flush=True)


async def _prime_session(ws: Any, state: TranscriptState, player: AudioPlayer, verbose: bool) -> None:
    """连接建立后等待服务端首条事件（通常为 session.created），再发送 session.update。"""
    try:
        raw = await asyncio.wait_for(ws.recv(), timeout=SESSION_PRIME_TIMEOUT_SECONDS)
    except asyncio.TimeoutError:
        return
    event = _decode_event(raw, verbose)
    if event is None:
        return
    event_type = str(event.get("type") or "")
    if event_type == "error":
        handle_event(event, state, player, verbose)
        error = event.get("error") if isinstance(event.get("error"), dict) else event
        code = error.get("code") or "error"
        raise RealtimeError("会话初始化失败（" + redact(code) + "）。请检查模型名、Key 类型与额度。")
    handle_event(event, state, player, verbose)


async def _receive_loop(ws: Any, state: TranscriptState, player: AudioPlayer, verbose: bool) -> None:
    """持续接收服务端事件直到连接关闭（不自动重连）。"""
    while True:
        raw = await ws.recv()
        event = _decode_event(raw, verbose)
        if event is not None:
            handle_event(event, state, player, verbose)


async def _watch_player(player: AudioPlayer) -> None:
    """监听播放线程错误；扬声器不可用时让整个会话尽快失败并给出中文原因。"""
    while not player.error:
        await asyncio.sleep(0.2)
    raise RealtimeError(player.error or "播放设备不可用")


async def _send_mic(ws: Any, sd: Any, verbose: bool) -> None:
    """采集 16 kHz 单声道 PCM 并逐块以 input_audio_buffer.append 发送。"""
    loop = asyncio.get_running_loop()
    audio_queue: "asyncio.Queue[bytes]" = asyncio.Queue()
    overflow_reported = False

    def report_overflow() -> None:
        print("[提示] 麦克风输入出现溢出，已继续发送；若声音断续可降低系统负载或更换输入设备。", flush=True)

    def callback(indata: Any, frames: int, time_info: Any, status: Any) -> None:
        nonlocal overflow_reported
        try:
            loop.call_soon_threadsafe(audio_queue.put_nowait, bytes(indata))
        except RuntimeError:
            return  # 事件循环已关闭（退出过程中），忽略迟到的音频块。
        if status and not overflow_reported:
            overflow_reported = True
            try:
                loop.call_soon_threadsafe(report_overflow)
            except RuntimeError:
                pass

    try:
        stream = sd.RawInputStream(
            samplerate=INPUT_SAMPLE_RATE,
            channels=INPUT_CHANNELS,
            dtype="int16",
            blocksize=INPUT_BLOCK_SIZE,
            callback=callback,
        )
    except Exception as exc:
        raise RealtimeError("无法打开麦克风输入（16 kHz 单声道）：" + describe_audio_error(exc)) from exc

    with stream:
        if verbose:
            print("[事件] 麦克风已开始采集（16 kHz / 单声道 / 100 ms 分块）。", flush=True)
        while True:
            chunk = await audio_queue.get()
            if not chunk:
                continue
            payload = {
                "type": "input_audio_buffer.append",
                "audio": base64.b64encode(chunk).decode("ascii"),
            }
            await ws.send(json.dumps(payload))


def _close_description(exc: Exception) -> str:
    code = getattr(exc, "code", None)
    reason = getattr(exc, "reason", None)
    if code is None:
        frame = getattr(exc, "rcvd", None) or getattr(exc, "sent", None)
        code = getattr(frame, "code", None)
        reason = getattr(frame, "reason", None)
    parts: List[str] = []
    if code is not None:
        parts.append("code=" + str(code))
    if reason:
        parts.append("reason=" + redact(reason))
    return "，".join(parts) if parts else "连接关闭"


def friendly_connection_error(exc: Exception) -> Optional[str]:
    """把连接期异常翻译为带处置建议的中文；返回 None 表示服务端正常关闭。"""
    name = type(exc).__name__
    status = getattr(getattr(exc, "response", None), "status_code", None)
    if status is None:
        status = getattr(exc, "status_code", None)
    try:
        status_int = int(status) if status is not None else None
    except (TypeError, ValueError):
        status_int = None
    if status_int is not None and 100 <= status_int < 600 and (
        name in ("InvalidStatus", "InvalidStatusCode") or status_int >= 300
    ):
        if status_int == 401:
            return (
                "鉴权失败（HTTP 401）：Token Plan Key 无效、已过期，或与站点不匹配。"
                "请在 DSH 凭据库重新配置 sk-sp- 订阅 Key 后再启动。"
            )
        if status_int == 403:
            return "无权访问（HTTP 403）：当前套餐或账号没有实时语音权限，请检查 Key 类型与套餐。"
        if status_int == 404:
            return (
                "地址或模型不可用（HTTP 404）：请确认使用官方 Token Plan 端点与 " + MODEL_ID + " 模型，"
                "不要使用按量计费域名。"
            )
        if status_int == 429:
            return (
                "请求被限流或额度不足（HTTP 429）：请稍后重试；若为 Credits 用尽，"
                "请等待订阅月重置或升级套餐（Credits 用尽不会自动转按量计费）。"
            )
        if status_int >= 500:
            return "服务端暂时不可用（HTTP " + str(status_int) + "）：请稍后重试。"
        return "连接被拒绝（HTTP " + str(status_int) + "）：" + redact(exc)
    if name == "ConnectionClosedOK":
        return None
    if name in ("ConnectionClosed", "ConnectionClosedError"):
        return (
            "连接已断开（" + _close_description(exc) + "）。本客户端不会自动重连（避免重复产生 Credits），"
            "请重新启动会话。"
        )
    if isinstance(exc, ssl.SSLError):
        return "TLS/证书校验失败：" + redact(exc) + "。请检查系统时间、代理或证书配置。"
    if isinstance(exc, (asyncio.TimeoutError, TimeoutError)):
        return "连接超时：请检查网络、代理或防火墙后重试。"
    if isinstance(exc, OSError):
        return "网络错误：" + redact(exc) + "。请检查网络连接、代理设置与 DNS。"
    # 未知异常也返回可读提示（而非 None）：None 只保留给服务端正常关闭，
    # 否则 run_session 会把连接头校验失败等错误误报成“服务端已关闭会话”。
    return "实时语音会话异常（" + name + "）：" + redact(exc) + "。请检查网络、参数与本机环境后重试。"


async def run_session(options: Options, deps: Tuple[Any, Any, Any]) -> None:
    """建立 WebSocket 会话、配置 session.update，并并行收发音频直到结束。"""
    ws_module, sd, certifi_module = deps
    state = TranscriptState()
    player = AudioPlayer(sd)
    context = ssl.create_default_context(cafile=certifi_module.where())
    connect_kwargs: Dict[str, Any] = {
        "ssl": context,
        "additional_headers": {"Authorization": "Bearer " + options.api_key},
        "max_size": None,
        "open_timeout": CONNECT_TIMEOUT_SECONDS,
        "ping_interval": 20,
        "ping_timeout": 20,
    }
    try:
        async with ws_module.connect(options.ws_url, **connect_kwargs) as ws:
            print("[连接] 已连接 Token Plan 实时语音（模型 " + MODEL_ID + "）。", flush=True)
            # 官方流程：先收一条服务端事件（session.created），再发送 session.update。
            await _prime_session(ws, state, player, options.verbose)
            session_payload: Dict[str, Any] = {
                "type": "session.update",
                "session": {
                    "modalities": ["audio", "text"],
                    "voice": options.voice,
                    "instructions": options.instructions,
                    "input_audio_format": "pcm",
                    "output_audio_format": "pcm",
                    "turn_detection": {
                        "type": "server_vad",
                        "threshold": VAD_THRESHOLD,
                        "silence_duration_ms": VAD_SILENCE_DURATION_MS,
                    },
                },
            }
            await ws.send(json.dumps(session_payload, ensure_ascii=False))
            print(
                "[配置] 音色：" + options.voice + "；输入 16 kHz / 输出 24 kHz PCM；服务端 VAD（server_vad）。",
                flush=True,
            )
            print("开始说话，按 Ctrl+C 结束。", flush=True)
            player.start()
            tasks = [
                asyncio.create_task(_receive_loop(ws, state, player, options.verbose)),
                asyncio.create_task(_send_mic(ws, sd, options.verbose)),
                asyncio.create_task(_watch_player(player)),
            ]
            try:
                await asyncio.wait(set(tasks), return_when=asyncio.FIRST_COMPLETED)
            finally:
                for task in tasks:
                    if not task.done():
                        task.cancel()
            results = await asyncio.gather(*tasks, return_exceptions=True)
            for result in results:
                # 被取消的兄弟任务返回 CancelledError（BaseException），跳过它，
                # 让真正导致会话结束的 RealtimeError 浮出来。
                if isinstance(result, asyncio.CancelledError):
                    continue
                if isinstance(result, BaseException):
                    raise result
    except RealtimeError:
        raise
    except Exception as exc:
        friendly = friendly_connection_error(exc)
        if friendly is None:
            print("[结束] 服务端已关闭会话。", flush=True)
            return
        raise RealtimeError(friendly) from exc
    finally:
        player.stop()


def list_audio_devices() -> int:
    """列出本机输入/输出设备（不联网、不打开音频流、不需要 Key）。"""
    if importlib.util.find_spec("sounddevice") is None:
        print("未安装 sounddevice，无法列出音频设备。请手动安装：\n  \"" + sys.executable + "\" -m " + INSTALL_HINT, file=sys.stderr, flush=True)
        return 2
    sd, error = _import_sounddevice()
    if sd is None:
        print("sounddevice 加载失败（可能缺少 PortAudio 系统库）：" + (error or "未知错误"), file=sys.stderr, flush=True)
        return 2
    try:
        devices = sd.query_devices()
        if isinstance(devices, dict):
            devices = [devices]
        print("可用音频设备：")
        for index, device in enumerate(devices):
            print(
                "  [" + str(index) + "] " + str(device.get("name", "?"))
                + "（输入 " + str(device.get("max_input_channels", 0)) + " 通道 / 输出 "
                + str(device.get("max_output_channels", 0)) + " 通道）"
            )
        for kind, label in (("input", "默认输入"), ("output", "默认输出")):
            try:
                default_device = sd.query_devices(kind=kind)
                print(label + "：" + str(default_device.get("name", "?")))
            except Exception as exc:
                print(label + "：无（" + describe_audio_error(exc) + "）")
    except Exception as exc:
        print("枚举音频设备失败：" + describe_audio_error(exc), file=sys.stderr, flush=True)
        return 2
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="qwen_realtime_voice.py",
        description="千问 Token Plan 实时语音对话客户端（模型 " + MODEL_ID + "）。",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "环境变量：\n"
            "  " + API_KEY_ENV + "  Token Plan 订阅 Key（sk-sp- 开头，必填；只从环境变量读取，绝不打印/落盘）\n"
            "  " + VOICE_ENV + "       音色覆盖，等价于 --voice（默认 " + DEFAULT_VOICE + "）\n"
            "  " + INSTRUCTIONS_ENV + "  指令覆盖，等价于 --instructions\n"
            "  " + WS_URL_ENV + "      地址覆盖（仅官方兼容端点；默认官方 Token Plan 实时语音地址）\n"
            "退出码：0 正常/Ctrl+C；1 连接或运行期错误；2 参数/Key/依赖问题；3 --check 检测到依赖或音频不可用。\n"
            "依赖：Python 3.9+；" + INSTALL_HINT + "（本客户端不会自动安装任何依赖）。\n"
            "示例：\n"
            "  # Key 由 DSH 宿主注入环境变量，或在本机终端预先设置环境变量（不要写进命令行/脚本/仓库）\n"
            "  python qwen_realtime_voice.py --voice longanqian\n"
            "  python qwen_realtime_voice.py --check\n"
            "  python qwen_realtime_voice.py --list-devices\n"
        ),
    )
    parser.add_argument("--voice", metavar="NAME", default=None, help="音色名称，默认 " + DEFAULT_VOICE + "（也可用环境变量 " + VOICE_ENV + "）")
    parser.add_argument("--instructions", metavar="TEXT", default=None, help="系统指令，默认「" + DEFAULT_INSTRUCTIONS + "」（也可用环境变量 " + INSTRUCTIONS_ENV + "）")
    parser.add_argument("--url", metavar="WSS_URL", default=None, help="仅调试/官方兼容端点使用；默认官方 Token Plan 实时语音地址")
    parser.add_argument("--check", action="store_true", help="只做环境自检（不联网、不打开音频设备），输出一行 JSON 并退出")
    parser.add_argument("--list-devices", action="store_true", help="列出本机音频输入/输出设备（不联网、不启动会话）")
    parser.add_argument("--verbose", action="store_true", help="打印连接事件等调试信息（不打印 Key）")
    parser.add_argument("--version", action="version", version="qwen_realtime_voice.py " + SCRIPT_VERSION)
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    global _SECRET
    configure_stdio()
    _SECRET = ""
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.check:
        report = build_check_report()
        print(json.dumps(report, ensure_ascii=False), flush=True)
        return 0 if report["ok"] else 3
    if args.list_devices:
        return list_audio_devices()
    try:
        options = resolve_options(args, dict(os.environ))
        validate_api_key(options.api_key)
        _SECRET = options.api_key
        deps = load_dependencies()
    except ConfigError as exc:
        print("[错误] " + redact(exc), file=sys.stderr, flush=True)
        return 2
    try:
        asyncio.run(run_session(options, deps))
        return 0
    except KeyboardInterrupt:
        print("\n[结束] 已停止实时语音会话。", flush=True)
        return 0
    except RealtimeError as exc:
        print("[错误] " + redact(exc), file=sys.stderr, flush=True)
        return 1
    except Exception as exc:
        print("[错误] 实时语音会话异常：" + redact(exc), file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
