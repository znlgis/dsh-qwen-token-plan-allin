/**
 * Offline regression checks for the realtime voice helper
 * (realtime/qwen_realtime_voice.py). No network, no audio device, no third-party
 * Python package: the harness loads the module by path and drives its pure
 * helpers plus run_session() through a fake websockets module and fake
 * sounddevice streams. Python is optional; the suite skips cleanly without it.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PY_FILE = join(ROOT, 'realtime', 'qwen_realtime_voice.py')

function findPython() {
  const candidates = []
  if (process.env.QWEN_VOICE_TEST_PYTHON) candidates.push({ cmd: process.env.QWEN_VOICE_TEST_PYTHON, prefix: [] })
  candidates.push({ cmd: 'python', prefix: [] }, { cmd: 'python3', prefix: [] }, { cmd: 'py', prefix: ['-3'] })
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' }
  for (const name of ['QWEN_TOKEN_PLAN_CN_API_KEY', 'QWEN_REALTIME_VOICE', 'QWEN_REALTIME_INSTRUCTIONS', 'QWEN_REALTIME_WS_URL', 'PYTHONPATH']) delete env[name]
  for (const candidate of candidates) {
    const probe = spawnSync(candidate.cmd, [...candidate.prefix, '--version'], { encoding: 'utf8', timeout: 10000, env, windowsHide: true })
    const text = ((probe.stdout ?? '') + (probe.stderr ?? '')).trim()
    const match = /Python\s+(3)\.(\d+)/.exec(text)
    if (probe.status === 0 && match !== null) return { ...candidate, env, minor: Number(match[2]) }
  }
  return null
}

const PYTHON_BODY = String.raw`import asyncio
import base64
import contextlib
import importlib.util
import io
import json
import sys
import threading

PYFILE = __PYFILE__
OUT = sys.argv[1]

spec = importlib.util.spec_from_file_location("voice", PYFILE)
m = importlib.util.module_from_spec(spec)
sys.modules["voice"] = m
spec.loader.exec_module(m)

SECRET = "sk-sp-supersecret1234567890"
OTHER = "sk-abcdef1234567890"
m._SECRET = SECRET

results = {}


def check(name, fn):
    try:
        fn()
        results[name] = {"ok": True}
    except Exception as exc:
        results[name] = {"ok": False, "error": type(exc).__name__ + ": " + str(exc)}


def expect(cond, msg=""):
    if not cond:
        raise AssertionError(msg)


def run_async(coro):
    return asyncio.run(coro)


def _redact():
    text = m.redact("key=" + SECRET + " other=" + OTHER + " tail")
    expect(SECRET not in text, "the active key leaked")
    expect(OTHER not in text, "an sk- token leaked")
    expect("[已隐藏]" in text, "exact-key placeholder missing")
    expect("sk-***" in text, "pattern placeholder missing")
    expect(m.redact("plain text") == "plain text", "plain text was modified")


check("redact() hides the active key and any sk- token", _redact)


def _key():
    m.validate_api_key("sk-sp-valid123")
    for bad in ["sk-sp-bad\nheader", "sk-sp-bad value", "sk-sp-bad\tvalue", "sk-sp-bad\x00"]:
        try:
            m.validate_api_key(bad)
            raise AssertionError("accepted invalid key: " + repr(bad))
        except m.ConfigError as exc:
            text = str(exc)
            expect(SECRET not in text and "bad" not in text, "key material echoed")
            expect(m.API_KEY_ENV in text, "env name missing")
            expect("未发起任何网络连接" in text, "no-network note missing")
    for bad in ["", "sk-abc"]:
        try:
            m.validate_api_key(bad)
            raise AssertionError("accepted " + repr(bad))
        except m.ConfigError:
            pass


check("validate_api_key rejects blank, control and whitespace keys without echoing them", _key)


class ConnectionClosedOK(Exception):
    pass


class ConnectionClosedError(Exception):
    def __init__(self):
        self.code = 1006
        self.reason = "leak " + SECRET


class InvalidStatus(Exception):
    def __init__(self):
        self.response = type("R", (), {"status_code": 401})()


def _friendly():
    expect(m.friendly_connection_error(ConnectionClosedOK()) is None, "a normal close must read as clean")
    msg = m.friendly_connection_error(ConnectionClosedError())
    expect(msg is not None and "1006" in msg, "close code lost")
    expect(SECRET not in msg and "[已隐藏]" in msg, "close reason not redacted: " + str(msg))
    msg = m.friendly_connection_error(InvalidStatus())
    expect(msg is not None and "401" in msg, "401 advice lost")
    msg = m.friendly_connection_error(RuntimeError("vendor boom " + SECRET))
    expect(msg is not None, "an unknown exception must not look like a normal close")
    expect("RuntimeError" in msg and SECRET not in msg, "unknown exception not redacted: " + str(msg))


check("friendly_connection_error redacts text and only treats a normal close as clean", _friendly)


def _url():
    m.validate_ws_url("ws://[::1]:8765/realtime")
    m.validate_ws_url("wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime?model=qwen-audio-3.0-realtime-plus")
    m.validate_ws_url("ws://127.0.0.1:8765/realtime")
    # Any other wss:// host would receive the Bearer key: all of these must be refused.
    for bad in [
        "ws://example.com/realtime",
        "wss://example.com/realtime",
        "wss://evil.example/api-ws/v1/realtime",
        "wss://token-plan.maas.qianwenaiapi.com.evil.example/api-ws/v1/realtime",
        "wss://user:pass@token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime",
        "wss://token-plan.maas.qianwenaiapi.com:8443/api-ws/v1/realtime",
        "wss://token-plan.maas.qianwenaiapi.com/other-path",
        "ws://localhost:8765/realtime",
        "wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime#frag",
        "https://example.com",
        "wss://",
    ]:
        try:
            m.validate_ws_url(bad)
            raise AssertionError("accepted " + bad)
        except m.ConfigError:
            pass


check("validate_ws_url allows wss and loopback ws only", _url)


def _url_env():
    base = {"QWEN_REALTIME_WS_URL": "wss://evil.example/api-ws/v1/realtime", m.API_KEY_ENV: "sk-sp-valid123"}
    args = type("Args", (), {"voice": None, "instructions": None, "url": None, "verbose": False})()
    try:
        m.resolve_options(args, base)
        raise AssertionError("QWEN_REALTIME_WS_URL accepted a non-official host")
    except m.ConfigError:
        pass
    ok = m.resolve_options(args, {m.API_KEY_ENV: "sk-sp-valid123"})
    expect(ok.ws_url.startswith("wss://token-plan.maas.qianwenaiapi.com/"), "default official URL lost")


check("QWEN_REALTIME_WS_URL cannot redirect the key to another host", _url_env)


class FakeStream:
    def __init__(self):
        self.written = []
        self.total = 0
        self.done = threading.Event()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def write(self, data):
        if len(data) % 2 != 0:
            raise ValueError("len(data) not divisible by samplesize")
        self.written.append(bytes(data))
        self.total += len(data)
        if self.total >= 6:
            self.done.set()


class FakeSD:
    def __init__(self):
        self.stream = FakeStream()

    def RawOutputStream(self, **kwargs):
        return self.stream


def _player():
    sd = FakeSD()
    p = m.AudioPlayer(sd)
    p.start()
    p.submit(b"\x01\x02\x03")
    p.submit(b"\x04\x05\x06")
    expect(sd.stream.done.wait(3.0), "player never wrote the expected samples")
    p.stop()
    expect(p.error is None, "player error: " + str(p.error))
    expect(b"".join(sd.stream.written) == b"\x01\x02\x03\x04\x05\x06", "odd split lost bytes: " + repr(sd.stream.written))
    sd2 = FakeSD()
    p2 = m.AudioPlayer(sd2)
    p2.submit(b"\x01\x02")
    p2.clear()
    p2.start()
    p2.submit(b"\x07\x08")
    for _ in range(100):
        if sd2.stream.total >= 2:
            break
        threading.Event().wait(0.02)
    p2.stop()
    expect(p2.error is None, "clear player error: " + str(p2.error))
    expect(b"".join(sd2.stream.written) == b"\x07\x08", "clear did not drop the buffered audio: " + repr(sd2.stream.written))


check("AudioPlayer reassembles an odd split and clear() drops buffered audio", _player)


class RecordingPlayer:
    def __init__(self):
        self.chunks = []
        self.cleared = 0

    def submit(self, chunk):
        self.chunks.append(chunk)

    def clear(self):
        self.cleared += 1


def _events():
    state = m.TranscriptState()
    player = RecordingPlayer()
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        m.handle_event({"type": "conversation.item.input_audio_transcription.completed", "transcript": "hi " + SECRET}, state, player, False)
        m.handle_event({"type": "response.audio.delta", "delta": base64.b64encode(b"\x01\x02\x03\x04").decode("ascii")}, state, player, False)
        m.handle_event({"type": "response.audio.delta", "delta": "a"}, state, player, False)
        m.handle_event({"type": "response.audio_transcript.delta", "delta": "hello "}, state, player, False)
        m.handle_event({"type": "response.text.delta", "delta": "plain "}, state, player, False)
        m.handle_event({"type": "response.done", "response": {"status": "completed"}}, state, player, False)
        m.handle_event({"type": "input_audio_buffer.speech_started"}, state, player, False)
        m.handle_event({"type": "error", "error": {"code": "boom", "message": "bad " + SECRET}}, state, player, False)
    text = out.getvalue()
    expect("[你说]" in text and SECRET not in text, "transcript printed unredacted: " + text)
    expect(player.chunks and player.chunks[0] == b"\x01\x02\x03\x04", "audio delta not decoded")
    expect("[AI] hello" in text and "[AI] plain" in text, "response.done did not flush both transcripts: " + text)
    expect(state.output_parts == [] and state.text_parts == [], "transcript state not cleared")
    expect(player.cleared == 1, "speech_started did not clear the player")
    expect("[错误]" in text and SECRET not in text, "error event printed unredacted: " + text)


check("handle_event redacts output, decodes audio and flushes both transcripts at response.done", _events)


def event(obj):
    return json.dumps(obj, ensure_ascii=False)


class FakeWS:
    def __init__(self, incoming):
        self.incoming = list(incoming)
        self.sent = []

    async def recv(self):
        await asyncio.sleep(0)
        item = self.incoming.pop(0)
        if isinstance(item, BaseException):
            await asyncio.sleep(0.15)
            raise item
        return item

    async def send(self, text):
        self.sent.append(json.loads(text))
        await asyncio.sleep(0)


class FakeConnect:
    def __init__(self, ws, error):
        self.ws = ws
        self.error = error

    async def __aenter__(self):
        if self.error is not None:
            raise self.error
        return self.ws

    async def __aexit__(self, *args):
        return False


class FakeWSModule:
    def __init__(self, ws, error=None):
        self.ws = ws
        self.error = error
        self.url = None
        self.kwargs = None

    def connect(self, url, **kwargs):
        self.url = url
        self.kwargs = kwargs
        return FakeConnect(self.ws, self.error)


class FakeSD2:
    def __init__(self, mic_chunk=b"\x11\x22" * 1600):
        self.mic_chunk = mic_chunk
        self.out = FakeStream()
        self.out.done = threading.Event()

    def RawOutputStream(self, **kwargs):
        return self.out

    def RawInputStream(self, **kwargs):
        outer = self

        class Input:
            def __enter__(self_inner):
                kwargs["callback"](outer.mic_chunk, 1600, None, None)
                return self_inner

            def __exit__(self_inner, *args):
                return False

        return Input()


class FakeCertifi:
    @staticmethod
    def where():
        return "fake-ca.pem"


m.ssl.create_default_context = lambda **kwargs: object()
OPTIONS = m.Options(ws_url="wss://example.test/realtime", voice="longanqian", instructions="be brief", api_key=SECRET, verbose=False)


def capture(coro):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        try:
            run_async(coro)
            return {"error": None, "out": out.getvalue()}
        except m.RealtimeError as exc:
            return {"error": exc, "out": out.getvalue()}


def _session_clean():
    ws = FakeWS([
        event({"type": "session.created"}),
        event({"type": "response.audio.delta", "delta": base64.b64encode(b"\x01\x02" * 8).decode("ascii")}),
        event({"type": "response.audio_transcript.delta", "delta": "你好"}),
        event({"type": "response.audio_transcript.done", "transcript": "你好"}),
        ConnectionClosedOK(),
    ])
    module = FakeWSModule(ws)
    sd = FakeSD2()
    outcome = capture(m.run_session(OPTIONS, (module, sd, FakeCertifi)))
    expect(outcome["error"] is None, "a normal remote close must not fail: " + str(outcome["error"]))
    expect(module.url == OPTIONS.ws_url, "connect URL changed")
    expect(module.kwargs["additional_headers"]["Authorization"] == "Bearer " + SECRET, "bearer header missing")
    expect(module.kwargs["max_size"] is None and module.kwargs["open_timeout"] == 20, "connect options changed")
    kinds = [payload.get("type") for payload in ws.sent]
    expect(kinds[0] == "session.update", "session.update must be sent first: " + repr(kinds))
    update = ws.sent[0]["session"]
    expect(update["modalities"] == ["audio", "text"], "modalities changed")
    expect(update["voice"] == "longanqian" and update["instructions"] == "be brief", "voice/instructions changed")
    expect(update["input_audio_format"] == "pcm" and update["output_audio_format"] == "pcm", "audio formats changed")
    expect(update["turn_detection"]["type"] == "server_vad" and update["turn_detection"]["silence_duration_ms"] == 600, "VAD config changed")
    appends = [payload for payload in ws.sent if payload.get("type") == "input_audio_buffer.append"]
    expect(len(appends) >= 1, "no microphone chunks were sent: " + repr(kinds))
    expect(base64.b64decode(appends[0]["audio"]) == sd.mic_chunk, "microphone payload changed")
    expect(b"".join(sd.out.written) == b"\x01\x02" * 8, "played audio differs: " + repr(sd.out.written))
    expect("[连接]" in outcome["out"] and "[AI] 你好" in outcome["out"], "session output missing: " + outcome["out"])
    expect("[结束] 服务端已关闭会话。" in outcome["out"], "normal close note missing: " + outcome["out"])


check("run_session wires session.update, mic appends, audio playback and a clean close offline", _session_clean)


def _session_connect_401():
    module = FakeWSModule(FakeWS([]), error=InvalidStatus())
    outcome = capture(m.run_session(OPTIONS, (module, FakeSD2(), FakeCertifi)))
    expect(outcome["error"] is not None and "401" in str(outcome["error"]), "401 advice missing: " + str(outcome["error"]))


check("run_session turns an HTTP 401 handshake into a RealtimeError with 401 advice", _session_connect_401)


def _session_prime_error():
    ws = FakeWS([event({"type": "error", "error": {"code": "invalid_api_key", "message": "bad " + SECRET}})])
    outcome = capture(m.run_session(OPTIONS, (FakeWSModule(ws), FakeSD2(), FakeCertifi)))
    msg = str(outcome["error"])
    expect(outcome["error"] is not None and "invalid_api_key" in msg, "prime error code lost: " + msg)
    expect(SECRET not in msg and SECRET not in outcome["out"], "prime error leaked the key")
    expect(not any(payload.get("type") == "session.update" for payload in ws.sent), "session.update sent after a prime error")


check("run_session aborts before session.update when the first event is an error, redacted", _session_prime_error)


def _session_unknown_error():
    ws = FakeWS([event({"type": "session.created"}), RuntimeError("vendor " + SECRET)])
    outcome = capture(m.run_session(OPTIONS, (FakeWSModule(ws), FakeSD2(), FakeCertifi)))
    msg = str(outcome["error"])
    expect(outcome["error"] is not None, "an unknown exception must not be reported as a clean close")
    expect("RuntimeError" in msg and SECRET not in msg, "unknown exception not redacted: " + msg)


check("run_session reports an unknown runtime exception instead of a fake normal close", _session_unknown_error)


def _session_closed_error():
    ws = FakeWS([ConnectionClosedError()])
    outcome = capture(m.run_session(OPTIONS, (FakeWSModule(ws), FakeSD2(), FakeCertifi)))
    msg = str(outcome["error"])
    expect(outcome["error"] is not None and "1006" in msg, "abnormal close code lost: " + msg)
    expect(SECRET not in msg and "[已隐藏]" in msg, "abnormal close leaked the key: " + msg)


check("run_session reports an abnormal close with a redacted reason", _session_closed_error)


with open(OUT, "w", encoding="utf-8") as handle:
    json.dump(results, handle, ensure_ascii=False)
`

const python = findPython()
if (!existsSync(PY_FILE)) {
  test('realtime helper exists', () => { assert.fail('missing realtime/qwen_realtime_voice.py') })
} else if (python === null) {
  test('realtime helper offline checks (no Python 3 interpreter found)', { skip: 'set QWEN_VOICE_TEST_PYTHON to run these checks' }, () => {})
} else if (python.minor < 9) {
  test('realtime helper offline checks (Python < 3.9)', { skip: 'the helper needs Python 3.9+' }, () => {})
} else {
  const work = mkdtempSync(join(tmpdir(), 'qwen-realtime-hardening-'))
  try {
    const harness = join(work, 'harness.py')
    const resultsFile = join(work, 'results.json')
    writeFileSync(harness, PYTHON_BODY.replace('__PYFILE__', JSON.stringify(PY_FILE)), 'utf8')
    let stderr = ''
    try {
      execFileSync(python.cmd, [...python.prefix, '-B', harness, resultsFile], { encoding: 'utf8', timeout: 60000, env: python.env, windowsHide: true })
    } catch (error) {
      stderr = String(error?.stderr ?? error?.message ?? error)
    }
    let results = null
    try { results = JSON.parse(readFileSync(resultsFile, 'utf8')) } catch { /* reported below */ }
    if (results === null) {
      test('the Python harness ran to completion', () => { assert.fail('harness produced no results: ' + stderr.slice(0, 1200)) })
    } else {
      for (const [name, result] of Object.entries(results)) {
        test(name, () => { assert.equal(result.ok, true, result.error ?? 'check failed') })
      }
    }
  } finally {
    try { rmSync(work, { recursive: true, force: true }) } catch { /* temp cleanup is best effort */ }
  }
}
