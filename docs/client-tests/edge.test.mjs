import assert from "node:assert/strict";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }
function buttonsWithText(h, label) { return findAll(h.root(), (n) => n.tag === "button").filter((b) => text(b).trim() === label); }
function submitWithButton(h, button) {
  const forms = h.forms();
  const form = forms.find((f) => findAll(f, (n) => n === button).length > 0);
  if (!form) throw new Error("form not found for button: " + text(button));
  form.props.onSubmit({ preventDefault() {}, stopPropagation() {} });
}

async function testConfigReloadTimeout() {
  let allowReload = false;
  let configAttempted = false;
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/config") { configAttempted = true; return { status: 200, body: { ok: true, saved: true, reloading: true } }; }
    if (req.path === "/qwen-token-plan-allin/refresh") return { status: 200, body: Object.assign(baseStatus({ policy: { pauseCredits: configAttempted } }), { refreshFailed: [], refreshErrors: {} }) };
    if (req.path === "/qwen-token-plan-allin/status") {
      if (configAttempted && !allowReload) return { status: 503, body: { ok: false, error: { code: "RELOADING", message: "still reloading" } } };
      return { status: 200, body: baseStatus({ policy: { pauseCredits: configAttempted } }) };
    }
    return undefined;
  } });
  await h.click("预算与策略");
  await h.switchAt(1);
  submitWithButton(h, buttonsWithText(h, "保存策略")[0]);
  await tick(8);
  assertClean(h, "save");
  assert.ok(h.ui().includes("已保存。插件可能正在重载"), "reloading notice");
  for (let i = 0; i < 20; i += 1) { h.advance(1500); await tick(4); }
  assertClean(h, "after 20 polls");
  const ui = h.ui();
  assert.ok(ui.includes("已保存，但插件尚未恢复响应"), "timeout notice: " + ui.slice(0, 500));
  assert.ok(!ui.includes("已保存。插件可能正在重载"), "reloading state cleared");
  assert.ok(!ui.includes("插件正在重载"), "header reload chip cleared");
  assert.equal(buttonsWithText(h, "保存策略")[0].props.disabled, false, "save enabled after timeout");
  const afterTimeout = h.callsTo("/status").length;
  // the reload poll stopped after giving up: +1500ms adds no further status call
  h.advance(1500); await tick(6);
  assert.equal(h.callsTo("/status").length, afterTimeout, "reload polling stopped after giving up");
  // the regular 20s background poll may add at most one call
  h.advance(5000); await tick(6);
  assert.ok(h.callsTo("/status").length <= afterTimeout + 1, "at most one regular poll");
  // manual refresh recovers
  allowReload = true;
  await h.click("立即刷新");
  assertClean(h, "manual refresh after timeout");
  assert.ok(h.ui().includes("状态已刷新"));
  h.dispose();
  console.log("ok: config reload timeout + manual recovery");
}

async function testCredentialWithoutFullStatus() {
  let current = baseStatus();
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/credentials") {
      current.credentials.tokenPlan = { ref: "QWEN_TOKEN_PLAN_CN_API_KEY", configured: true, masked: "sk-sp-…9999", source: "credential", validPrefix: true, aliasUsed: null };
      return { status: 200, body: { ok: true, credentialResult: { ok: true, id: req.body.id, message: "stored" } } };
    }
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: current };
    return undefined;
  } });
  await h.click("凭据");
  const primary = h.inputs().find((n) => String(n.props.placeholder || "").startsWith("sk-sp-"));
  await h.type(primary, "sk-sp-newkey1234");
  const before = h.callsTo("/status").length;
  submitWithButton(h, buttonsWithText(h, "保存 Key")[0]);
  await tick(12);
  assertClean(h, "credential partial response");
  assert.equal(h.callsTo("/status").length, before + 1, "status reloaded when response has no status fields");
  assert.ok(h.ui().includes("sk-sp-…9999"), "new mask shown after reload");
  assert.ok(h.ui().includes("stored"), "credentialResult message shown");
  h.dispose();
  console.log("ok: credential response without full status falls back to status reload");
}

async function testLoginErrorAndVoiceNetworkError() {
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/login") return { status: 200, body: { ok: true, auth: { mode: "none", login: { pending: false, url: null, error: "oauth-disabled" } } } };
    if (req.path === "/qwen-token-plan-allin/voice/start") return { status: 500, body: { ok: false, error: { code: "SPAWN_FAILED", message: "cannot spawn python helper" } } };
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  await h.click("凭据");
  await h.click("控制台 OAuth 登录");
  assertClean(h, "login error");
  assert.ok(h.ui().includes("oauth-disabled"), "login error displayed");
  await h.click("实时语音");
  await h.click("开始实时语音");
  assertClean(h, "voice network error");
  assert.ok(h.ui().includes("cannot spawn python helper") && h.ui().includes("SPAWN_FAILED"), "voice http error displayed");
  h.advance(3000); await tick(8);
  assertClean(h, "voice poll after error");
  h.dispose();
  console.log("ok: login error + voice HTTP error");
}

async function testBadgeLeftSeatAndFocus() {
  const h = await setup({ mount: "badge", badgeSeat: "conversation.input.left", handler: () => ({ status: 200, body: baseStatus() }) });
  await tick(8);
  assertClean(h, "badge left seat");
  const badge = findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0];
  assert.ok(badge, "badge button");
  badge.props.onClick({ preventDefault() {} });
  await tick(8);
  const dialog = findAll(h.root(), (n) => n.props.role === "dialog")[0];
  assert.ok(dialog, "popover open");
  assert.ok(String(dialog.props.className).includes("qtpa-popover-left"), "left seat uses left-aligned popover: " + dialog.props.className);
  assert.equal(findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0].props["aria-expanded"], "true");
  h.doc.dispatch("keydown", { key: "Escape" });
  await tick(6);
  assert.equal(findAll(h.root(), (n) => n.props.role === "dialog").length, 0, "Esc closes");
  assert.equal(findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0].props["aria-expanded"], "false");
  h.dispose();
  console.log("ok: badge left-seat popover alignment + aria-expanded");
}

async function main() {
  await testConfigReloadTimeout();
  await testCredentialWithoutFullStatus();
  await testLoginErrorAndVoiceNetworkError();
  await testBadgeLeftSeatAndFocus();
  console.log("EDGE TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
