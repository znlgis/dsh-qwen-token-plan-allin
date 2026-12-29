import assert from "node:assert/strict";
import { setup, baseStatus, findAll, findButtonAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }
function inputByPlaceholder(h, prefix) { return h.inputs().find((n) => String(n.props.placeholder || "").startsWith(prefix)); }
function buttonsWithText(h, label) { return findAll(h.root(), (n) => n.tag === "button").filter((b) => text(b).trim() === label); }
function submitWithButton(h, button) {
  const forms = h.forms();
  const form = forms.find((f) => findAll(f, (n) => n === button).length > 0 || (text(f).includes(text(button)) && findAll(f, (n) => n.tag === "button").includes(button)));
  if (!form) throw new Error("form not found for button: " + text(button));
  if (typeof form.props.onSubmit !== "function") throw new Error("form has no onSubmit");
  form.props.onSubmit({ preventDefault() {}, stopPropagation() {} });
}

async function testKeyValidationAndSave() {
  let current = baseStatus();
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/credentials") {
      const b = req.body;
      const next = JSON.parse(JSON.stringify(current));
      next.credentialResult = { ok: true, id: b.id, message: "credential " + b.action + " ok" };
      if (b.id === "primary") {
        if (b.action === "set") next.credentials.tokenPlan = { ref: "QWEN_TOKEN_PLAN_CN_API_KEY", configured: true, masked: "sk-sp-…3456", source: "credential", validPrefix: true, aliasUsed: null };
        if (b.action === "remove") next.credentials.tokenPlan = { ref: "QWEN_TOKEN_PLAN_CN_API_KEY", configured: false, masked: null, source: "none", validPrefix: true, aliasUsed: null };
      }
      if (b.id === "bailian-mcp") current.credentials.payg = b.action === "set" ? { ref: "BAILIAN_PAYG_API_KEY", configured: true, masked: "sk-ws-…9xyz", source: "credential", validPrefix: true, aliasUsed: null } : { ref: "BAILIAN_PAYG_API_KEY", configured: false, masked: null, source: "none", validPrefix: true, aliasUsed: null };
      if (b.id === "bailian-mcp") next.credentials.payg = current.credentials.payg;
      if (b.id === "primary") current.credentials.tokenPlan = next.credentials.tokenPlan;
      return { status: 200, body: next };
    }
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: current };
    return undefined;
  } });
  await h.click("凭据");
  assertClean(h, "credentials tab");
  let primary = inputByPlaceholder(h, "sk-sp-");
  let payg = inputByPlaceholder(h, "sk-ws-");
  assert.ok(primary && payg, "two key inputs exist");
  assert.equal(primary.props.type, "password");
  // wrong key type for primary
  await h.type(primary, "sk-ws-wrongkey");
  assertClean(h, "primary wrong type");
  let ui = h.ui();
  assert.ok(ui.includes("这是 PAYG Key（sk-ws- / sk- 开头）"), "wrong-type hint shown");
  let saveButtons = buttonsWithText(h, "保存 Key");
  assert.equal(saveButtons.length, 2);
  assert.equal(saveButtons[0].props.disabled, true, "save disabled for invalid primary key");
  // bad chars / bearer prefix
  primary = inputByPlaceholder(h, "sk-sp-");
  await h.type(primary, "sk-sp-abc def");
  assert.ok(h.ui().includes("可见 ASCII 字符"), "bad chars hint");
  // valid key, save
  primary = inputByPlaceholder(h, "sk-sp-");
  await h.type(primary, "  sk-sp-live-abc123456  ");
  ui = h.ui();
  assert.ok(ui.includes("前缀有效"), "valid prefix hint");
  saveButtons = buttonsWithText(h, "保存 Key");
  assert.equal(saveButtons[0].props.disabled, false, "save enabled for valid primary key");
  submitWithButton(h, saveButtons[0]);
  await tick(10);
  assertClean(h, "primary save");
  let calls = h.callsTo("/credentials");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { id: "primary", action: "set", value: "sk-sp-live-abc123456" });
  primary = inputByPlaceholder(h, "sk-sp-");
  assert.equal(primary.props.value, "", "primary input cleared after successful save");
  ui = h.ui();
  assert.ok(ui.includes("sk-sp-…3456"), "new masked value displayed");
  assert.ok(ui.includes("credential set ok"), "credentialResult message displayed");
  assert.ok(!ui.includes("sk-sp-live-abc123456"), "plaintext key not retained in UI");
  // payg validation: sk-sp rejected; sk-ws accepted
  payg = inputByPlaceholder(h, "sk-ws-");
  await h.type(payg, "sk-sp-wrongchannel");
  assert.ok(h.ui().includes("这是 Token Plan 订阅 Key（sk-sp- 开头）"), "payg wrong type hint");
  saveButtons = buttonsWithText(h, "保存 Key");
  assert.equal(saveButtons[1].props.disabled, true, "payg save disabled for sk-sp key");
  payg = inputByPlaceholder(h, "sk-ws-");
  await h.type(payg, "sk-ws-payg-9xyz");
  saveButtons = buttonsWithText(h, "保存 Key");
  assert.equal(saveButtons[1].props.disabled, false);
  submitWithButton(h, saveButtons[1]);
  await tick(10);
  assertClean(h, "payg save");
  calls = h.callsTo("/credentials").filter((c) => c.body.id === "bailian-mcp");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { id: "bailian-mcp", action: "set", value: "sk-ws-payg-9xyz" });
  assert.ok(h.ui().includes("sk-ws-…9xyz"), "payg masked value shown");
  // remove primary via inline confirmation
  await h.click("移除已保存的 Key");
  ui = h.ui();
  assert.ok(ui.includes("确认移除"), "confirm remove shown");
  await h.click("取消");
  assert.ok(!h.ui().includes("确认移除"), "cancel hides confirmation");
  await h.click("移除已保存的 Key");
  await h.click("确认移除");
  assertClean(h, "remove primary");
  calls = h.callsTo("/credentials").filter((c) => c.body.action === "remove");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { id: "primary", action: "remove" });
  assert.ok(h.ui().includes("未配置"), "not configured after removal");
  h.dispose();
  console.log("ok: key validation + set/remove + masked display");
}

async function testNoCredentialServiceAndConsole() {
  let auth = { mode: "none", login: { pending: false, url: null, error: null } };
  let noService = false;
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/credentials") {
      if (noService) return { status: 400, body: { ok: false, error: { code: "NO_CREDENTIAL_SERVICE", message: "no credentials service on this profile" } } };
      return { status: 200, body: Object.assign(baseStatus(), { credentialResult: { ok: true, id: req.body.id, message: "ok" } }) };
    }
    if (req.path === "/qwen-token-plan-allin/login") {
      auth = { mode: "none", login: { pending: true, url: "https://example.test/oauth/authorize", error: null } };
      return { status: 200, body: Object.assign(baseStatus(), { auth, login: { ok: true, url: auth.login.url } }) };
    }
    if (req.path === "/qwen-token-plan-allin/login/cancel") { auth = { mode: "none", login: { pending: false, url: null, error: null } }; return { status: 200, body: Object.assign(baseStatus(), { auth }) }; }
    if (req.path === "/qwen-token-plan-allin/logout") { auth = { mode: "none", login: { pending: false, url: null, error: null } }; return { status: 200, body: Object.assign(baseStatus(), { auth }) }; }
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: Object.assign(baseStatus(), { auth }) };
    return undefined;
  } });
  await h.click("凭据");
  assertClean(h, "console creds");
  // login flow
  assert.equal(h.button("控制台 OAuth 登录").props.disabled, false);
  await h.click("控制台 OAuth 登录");
  assertClean(h, "login click");
  let calls = h.callsTo("/login");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "POST");
  let ui = h.ui();
  assert.ok(ui.includes("等待浏览器中完成授权"), "pending text shown");
  assert.ok(ui.includes("取消登录"), "cancel button shown while pending");
  // cancel
  await h.click("取消登录");
  calls = h.callsTo("/login/cancel");
  assert.equal(calls.length, 1);
  assert.ok(h.ui().includes("已取消登录"), "cancel notice");
  // not-available on login click
  auth = { mode: "none", login: { pending: false, url: null, error: null } };
  h.setHandler((req) => {
    if (req.path === "/qwen-token-plan-allin/login") return { status: 200, body: { ok: true, auth: { mode: "none", login: { pending: false, url: null, error: "not-available" } } } };
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: Object.assign(baseStatus(), { auth }) };
    return undefined;
  });
  await h.click("控制台 OAuth 登录");
  assertClean(h, "login not available");
  ui = h.ui();
  assert.ok(ui.includes("未启用"), "unsupported text shown: " + ui.slice(0, 120));
  assert.equal(h.button("控制台 OAuth 登录").props.disabled, true, "login disabled after not-available");
  // logout visible when signed in (render a fresh harness with oauth mode)
  h.dispose();
  const h2 = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/logout") return { status: 200, body: baseStatus({ auth: { mode: "none", login: { pending: false, url: null, error: null } } }) };
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus({ auth: { mode: "oauth", login: { pending: false, url: null, error: null } }, credentials: { console: { mode: "oauth", configured: true } } }) };
    return undefined;
  } });
  await h2.click("凭据");
  assertClean(h2, "signed in");
  assert.ok(h2.ui().includes("OAuth 已登录"));
  await h2.click("退出登录");
  assert.equal(h2.callsTo("/logout").length, 1);
  assert.ok(h2.ui().includes("已退出控制台授权"), "logout notice");
  h2.dispose();
  console.log("ok: console auth");
}

async function testAksk() {
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/credentials") return { status: 200, body: Object.assign(baseStatus(), { credentialResult: { ok: true, id: req.body.id, message: req.body.action + " " + req.body.id } }) };
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  await h.click("凭据");
  let ak = inputByPlaceholder(h, "LTAI");
  let sk = h.inputs().find((n) => String(n.props.id || "").endsWith("-sk"));
  assert.ok(ak && sk, "ak/sk inputs exist");
  await h.type(ak, "LTAI5tTestAK");
  sk = h.inputs().find((n) => String(n.props.id || "").endsWith("-sk"));
  await h.type(sk, "secretValue123");
  const akskSave = h.button("保存 AK/SK");
  assert.ok(akskSave);
  submitWithButton(h, akskSave);
  await tick(10);
  assertClean(h, "aksk save");
  const credCalls = h.callsTo("/credentials");
  assert.equal(credCalls.length, 2);
  assert.deepEqual(credCalls[0].body, { id: "aliyun-ak", action: "set", value: "LTAI5tTestAK" });
  assert.deepEqual(credCalls[1].body, { id: "aliyun-sk", action: "set", value: "secretValue123" });
  ak = inputByPlaceholder(h, "LTAI");
  assert.equal(ak.props.value, "", "ak cleared after save");
  assert.ok(h.ui().includes("AK/SK 已保存"));
  await h.click("清除 AK/SK");
  assertClean(h, "aksk remove");
  const removes = h.callsTo("/credentials").filter((c) => c.body.action === "remove");
  assert.deepEqual(removes.map((c) => c.body.id).sort(), ["aliyun-ak", "aliyun-sk"]);
  h.dispose();
  console.log("ok: AK/SK save + remove");
}


async function testNoCredentialService() {
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/credentials") return { status: 400, body: { ok: false, error: { code: "NO_CREDENTIAL_SERVICE", message: "no credentials service on this profile" } } };
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  await h.click("凭据");
  const primary = inputByPlaceholder(h, "sk-sp-");
  await h.type(primary, "sk-sp-abcdefgh");
  const saveButtons = buttonsWithText(h, "保存 Key");
  submitWithButton(h, saveButtons[0]);
  await tick(10);
  assertClean(h, "no credential service");
  const ui = h.ui();
  assert.ok(ui.includes("no credentials service on this profile"), "service error shown");
  assert.ok(ui.includes("NO_CREDENTIAL_SERVICE"), "error code shown");
  h.dispose();
  console.log("ok: NO_CREDENTIAL_SERVICE");
}

async function main() {
  await testKeyValidationAndSave();
  await testNoCredentialServiceAndConsole();
  await testAksk();
  await testNoCredentialService();
  console.log("CREDENTIAL ACTION TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
