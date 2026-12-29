import assert from "node:assert/strict";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }

async function testVoice() {
  let rt = { supported: true, running: false, python: "3.12.16", deps: { websockets: true, sounddevice: true, certifi: true }, pid: null, startedAt: null, lastError: null };
  let startMode = "fail";
  let statusCount = 0;
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/voice/start") {
      if (startMode === "fail") {
        rt = { supported: false, running: false, python: "3.12.16", deps: { websockets: false, sounddevice: true, certifi: true }, pid: null, startedAt: null, lastError: "missing python module: websockets", hint: "pip install websockets sounddevice certifi" };
        return { status: 200, body: { ok: false, realtime: rt } };
      }
      rt = { supported: true, running: true, python: "3.12.16", deps: { websockets: true, sounddevice: true, certifi: true }, pid: 4321, startedAt: "2026-12-29T03:00:00.000Z", lastError: null };
      return { status: 200, body: { ok: true, realtime: rt } };
    }
    if (req.path === "/qwen-token-plan-allin/voice/stop") {
      rt = { supported: true, running: false, python: "3.12.16", deps: { websockets: true, sounddevice: true, certifi: true }, pid: null, startedAt: null, lastError: null };
      return { status: 200, body: { ok: true, realtime: rt } };
    }
    if (req.path === "/qwen-token-plan-allin/status") { statusCount += 1; return { status: 200, body: baseStatus({ realtime: rt }) }; }
    return undefined;
  } });
  await h.click("实时语音");
  assertClean(h, "voice tab");
  let ui = h.ui();
  assert.ok(ui.includes("Python") && ui.includes("3.12.16") && ui.includes("websockets: 就绪"));
  assert.ok(h.button("开始实时语音").props.disabled === false);
  // failing start shows error + hint without crashing
  await h.click("开始实时语音");
  assertClean(h, "voice start failed");
  ui = h.ui();
  assert.ok(ui.includes("missing python module: websockets"), "start error shown");
  assert.ok(ui.includes("pip install websockets sounddevice certifi"), "hint shown");
  assert.ok(ui.includes("当前环境不支持实时语音"), "unsupported banner from realtime.supported=false");
  assert.equal(h.button("开始实时语音").props.disabled, true, "start disabled when unsupported");
  // advance short poll timers and ensure status is refreshed
  const beforePoll = statusCount;
  h.advance(3000);
  await tick(8);
  assert.ok(statusCount > beforePoll, "short poll reloads status after voice action");
  // make the environment supported again and start successfully
  rt = { supported: true, running: false, python: "3.12.16", deps: { websockets: true, sounddevice: true, certifi: true }, pid: null, startedAt: null, lastError: null };
  startMode = "ok";
  h.advance(20000);
  await tick(10);
  assertClean(h, "voice refreshed");
  ui = h.ui();
  assert.ok(ui.includes("开始实时语音"));
  await h.click("开始实时语音");
  assertClean(h, "voice start ok");
  assert.equal(h.callsTo("/voice/start").length, 2);
  ui = h.ui();
  assert.ok(ui.includes("实时语音已启动"), "started notice");
  await tick(10);
  // status reload after action should show running state with stop button
  h.advance(0);
  await tick(10);
  ui = h.ui();
  assert.ok(ui.includes("运行中") && ui.includes("停止实时语音"), "running state: " + ui.slice(-600));
  await h.click("停止实时语音");
  assertClean(h, "voice stop");
  assert.equal(h.callsTo("/voice/stop").length, 1);
  assert.ok(h.ui().includes("实时语音已停止"), "stopped notice");
  h.dispose();

  // no key disables start and shows hint
  const h2 = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus({ credentials: { tokenPlan: { configured: false, masked: null, source: "none" } }, realtime: { supported: true, running: false, python: "3.12.16", deps: { websockets: false, sounddevice: true, certifi: true } } }) };
    return undefined;
  }, handlerDefault: undefined });
  await h2.click("实时语音");
  assertClean(h2, "voice no key");
  const noKeyUi = h2.ui();
  assert.ok(noKeyUi.includes("需要先配置 Token Plan Key"), "no key hint");
  assert.equal(h2.button("开始实时语音").props.disabled, true, "start disabled without token key");
  assert.ok(noKeyUi.includes("缺少依赖时请在 Host 本机 Python 环境手动安装"), "pip hint when deps missing");
  assert.ok(noKeyUi.includes("websockets: 缺失"));
  h2.dispose();
  console.log("ok: voice start/stop, failure hints, no-key and missing-deps states");
}

async function testDiagnosticsCopy() {
  const secretStatus = baseStatus();
  secretStatus.debugLeak = { value: "sk-sp-SHOULD-NOT-LEAK", secret: "s3cr3t", token: "tok123", headers: { authorization: "Bearer x" }, safe: "keep-me" };
  const h = await setup({ handler: () => ({ status: 200, body: secretStatus }) });
  await h.click("诊断导出");
  assertClean(h, "diagnostics");
  const pre = findAll(h.root(), (n) => n.tag === "pre")[0];
  assert.ok(pre, "pre present");
  const jsonText = text(pre);
  const parsed = JSON.parse(jsonText);
  assert.equal(parsed.debugLeak.value, "[redacted]");
  assert.equal(parsed.debugLeak.secret, "[redacted]");
  assert.equal(parsed.debugLeak.token, "[redacted]");
  assert.equal(parsed.debugLeak.headers, "[redacted]");
  assert.equal(parsed.debugLeak.safe, "keep-me");
  assert.ok(!jsonText.includes("sk-sp-SHOULD-NOT-LEAK"));
  assert.ok(!jsonText.includes("s3cr3t"));
  assert.ok(jsonText.includes("sk-sp-…abcd"), "masked key remains in export");
  await h.click("复制 JSON");
  assertClean(h, "copy");
  assert.ok(h.clipboard().includes("sk-sp-…abcd"), "clipboard populated");
  assert.ok(!h.clipboard().includes("SHOULD-NOT-LEAK"));
  assert.ok(h.ui().includes("已复制到剪贴板"), "copied feedback");
  h.dispose();
  // copy failure path
  const h2 = await setup({ handler: () => ({ status: 200, body: baseStatus() }) });
  h2.nav.clipboard.writeText = async () => { throw new Error("denied"); };
  h2.doc.execCommand = () => false;
  await h2.click("诊断导出");
  await h2.click("复制 JSON");
  assertClean(h2, "copy failed");
  assert.ok(h2.ui().includes("复制失败"), "copy failure feedback");
  h2.dispose();
  console.log("ok: diagnostics redaction + copy success/failure");
}

async function testBadge() {
  let fail = true;
  let statusCount = 0;
  const h = await setup({ mount: "badge", handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/status") { statusCount += 1; if (fail) return { status: 500, body: { ok: false, error: { code: "DOWN", message: "status unavailable" } } }; return { status: 200, body: baseStatus() }; }
    return undefined;
  } });
  assertClean(h, "badge error");
  let ui = h.ui();
  assert.ok(ui.includes("Token Plan !"), "error badge label: " + ui);
  const badge = findAll(h.root(), (n) => n.props.className && String(n.props.className).includes("qtpa-badge") && n.tag === "button")[0];
  assert.ok(badge, "badge button");
  assert.equal(badge.props["aria-haspopup"], "dialog");
  assert.equal(badge.props["aria-expanded"], "false");
  const beforeOpen = statusCount;
  badge.props.onClick({ preventDefault() {} });
  await tick(8);
  assert.ok(statusCount > beforeOpen, "opening popover triggers a refresh");
  ui = h.ui();
  assert.ok(ui.includes("status unavailable") && ui.includes("DOWN"), "popover error shown: " + ui);
  assert.ok(findAll(h.root(), (n) => n.props.role === "dialog").length === 1, "dialog open");
  // retry inside popover
  fail = false;
  await h.click("重试");
  assertClean(h, "badge retry");
  ui = h.ui();
  assert.ok(ui.includes("Credits 剩余 68,000.00"), "badge credits after retry: " + ui.slice(0, 120));
  assert.ok(ui.includes("Standard") && ui.includes("联网搜索增强") && ui.includes("97 / 100 次"), "popover quota rows");
  assert.ok(ui.includes("控制台同步"), "tier source in popover");
  // Escape closes the popover and returns focus to badge
  h.doc.dispatch("keydown", { key: "Escape" });
  await tick(6);
  assert.equal(findAll(h.root(), (n) => n.props.role === "dialog").length, 0, "Escape closes popover");
  // reopen and close by outside click
  let badgeNow = findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0];
  badgeNow.props.onClick({ preventDefault() {} });
  await tick(8);
  assert.equal(findAll(h.root(), (n) => n.props.role === "dialog").length, 1, "reopened");
  h.doc.dispatch("mousedown", { target: { nodeName: "DIV" } });
  await tick(6);
  assert.equal(findAll(h.root(), (n) => n.props.role === "dialog").length, 0, "outside click closes popover");
  assertClean(h, "badge interactions");
  h.dispose();
  // english badge
  const h2 = await setup({ mount: "badge", lang: "en-US", navLang: "en-US", handler: () => ({ status: 200, body: baseStatus() }) });
  await tick(8);
  assert.ok(h2.ui().includes("68,000.00 Credits left"), "english badge: " + h2.ui().slice(0, 100));
  const b2 = findAll(h2.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0];
  assert.equal(b2.props["aria-label"], "Open the Qwen Token Plan quota summary");
  b2.props.onClick({ preventDefault() {} });
  await tick(8);
  const pop = findAll(h2.root(), (n) => n.props.role === "dialog")[0];
  assert.ok(pop, "english popover");
  assert.ok(text(pop).includes("Qwen Token Plan summary") && text(pop).includes("Harness benefits"));
  h2.dispose();
  console.log("ok: badge error/retry, popover, Esc/outside close, i18n");
}

async function main() {
  await testVoice();
  await testDiagnosticsCopy();
  await testBadge();
  console.log("VOICE/DIAG/BADGE TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
