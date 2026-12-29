import assert from "node:assert/strict";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }
const panelComponent = (h) => h.registrations.find((r) => r.options.name === "plugins.bundle.config").component;

// Re-rendering the same mounted root through the store: a status store that was
// stopped (in-flight request aborted) and immediately restarted in the same tick
// must issue a fresh GET /status instead of reusing the aborted promise.
async function testStopStartSameTickRefetches() {
  let resolveFirst;
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  let calls = 0;
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/status") {
      calls += 1;
      if (calls === 1) return first;
      return { status: 200, body: baseStatus({ tier: { label: "Pro", credits: { total: 200000, used: 1, remaining: 199999, unit: "Credits" } } }) };
    }
    return undefined;
  } });
  assert.equal(h.callsTo("/status").length, 1, "initial request is in flight");
  const comp = panelComponent(h);
  // Unmounting only the React root runs the hook cleanup: unsubscribe + store.stop()
  // (aborts the in-flight request). The plugin-level store stays alive, as in a real
  // panel close followed by a quick reopen.
  h.mini.unmountAll();
  h.mini.mount("main", comp, { view: "page" });
  await tick(10);
  assertClean(h, "after same-tick remount");
  assert.equal(h.callsTo("/status").length, 2, "remount issues a fresh status request instead of reusing the aborted one");
  assert.ok(h.ui().includes("199,999.00"), "fresh snapshot rendered after remount: " + h.ui().slice(0, 300));
  // A late resolution of the aborted request must not clobber the fresh snapshot.
  resolveFirst({ status: 200, body: baseStatus({ tier: { label: "Stale", credits: { total: 1, used: 0, remaining: 1, unit: "Credits" } } }) });
  await tick(10);
  assertClean(h, "after late stale response");
  assert.ok(h.ui().includes("199,999.00") && !h.ui().includes("Stale"), "late aborted response ignored");
  h.dispose();
  console.log("ok: stop()+start() in the same tick refetches and ignores the late aborted response");
}

// Two clicks in the same tick (before React re-renders the disabled button) must not
// issue two POSTs for action buttons.
async function testDoubleClickSendsOneRequest() {
  let starts = 0;
  let refreshes = 0;
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/voice/start") { starts += 1; return { status: 200, body: { ok: true, realtime: { supported: true, running: true, python: "3.12.16", deps: { websockets: true, sounddevice: true, certifi: true }, pid: 1, startedAt: "2026-12-29T03:00:00.000Z", lastError: null } } }; }
    if (req.path === "/qwen-token-plan-allin/refresh") { refreshes += 1; return { status: 200, body: Object.assign(baseStatus(), { refreshFailed: [], refreshErrors: {} }) }; }
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  await h.click("实时语音");
  const startBtn = h.button("开始实时语音");
  assert.ok(startBtn, "start button present");
  // Invoke onClick twice synchronously, without letting React flush or the first
  // request settle in between (the captured node is the pre-render one, exactly like
  // the second click of an OS double click landing before React re-renders).
  const evt = () => ({ preventDefault() {}, stopPropagation() {} });
  startBtn.props.onClick(evt());
  startBtn.props.onClick(evt());
  await tick(10);
  assertClean(h, "voice double click");
  assert.equal(starts, 1, "double click starts voice once");
  assert.equal(h.callsTo("/voice/start").length, 1);
  // Panel refresh button: same guard.
  await h.click("概览");
  const refreshBtn = h.button("立即刷新");
  refreshBtn.props.onClick(evt());
  refreshBtn.props.onClick(evt());
  await tick(10);
  assertClean(h, "refresh double click");
  assert.equal(refreshes, 1, "double click on refresh sends one POST /refresh");
  h.dispose();
  console.log("ok: same-tick double clicks do not duplicate actions");
}

// Media defaults: selecting another model and switching back clears the dirty marker
// (previously it stayed dirty forever and Save silently did nothing).
async function testMediaDirtyClearsOnRevert() {
  let configs = 0;
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/config") { configs += 1; return { status: 200, body: { ok: true, saved: true, reloading: false } }; }
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  await h.click("媒体");
  const imageSelect = () => h.selects().find((s) => String(s.props.id || "").endsWith("-image"));
  await h.select(imageSelect(), "qwen-image-3.0-pro");
  assert.ok(h.ui().includes("有未保存的修改"), "dirty marker after change");
  await h.select(imageSelect(), "wan2.7-image-pro");
  assert.ok(!h.ui().includes("有未保存的修改"), "dirty marker cleared after reverting to the server default");
  const saveBtn = h.button("保存默认模型");
  assert.equal(saveBtn.props.disabled, true, "save disabled when nothing changed");
  await h.fire(h.forms()[0], "onSubmit");
  await tick(6);
  assert.equal(configs, 0, "no config POST when nothing changed");
  // Real change still saves.
  await h.select(imageSelect(), "qwen-image-3.0-pro");
  await h.fire(h.forms()[0], "onSubmit");
  await tick(10);
  assert.equal(configs, 1, "changed default is saved");
  h.dispose();
  console.log("ok: media dirty marker follows the actual diff and reverts cleanly");
}

// Real Host status shape: consoleAuth=false is reported as credentials.console.enabled=false
// and policy.consoleEnabled=false. The login button must start disabled and show the
// "not enabled" hint, without waiting for a failed POST /login.
async function testConsoleAuthDisabledFromStatus() {
  const status = baseStatus({ credentials: { console: { mode: "none", configured: false, enabled: false } }, policy: { consoleEnabled: false } });
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/login") throw new Error("login must not be called when consoleAuth is disabled");
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: status };
    return undefined;
  } });
  await h.click("凭据");
  assertClean(h, "console disabled status");
  assert.equal(h.button("控制台 OAuth 登录").props.disabled, true, "login button disabled from status");
  assert.ok(h.ui().includes("未启用"), "not-enabled hint shown");
  assert.equal(h.callsTo("/login").length, 0, "no login request fired");
  h.dispose();
  // consoleAuth=true keeps the button enabled.
  const statusOn = baseStatus({ credentials: { console: { mode: "none", configured: false, enabled: true } }, policy: { consoleEnabled: true } });
  const h2 = await setup({ handler: () => ({ status: 200, body: statusOn }) });
  await h2.click("凭据");
  assert.equal(h2.button("控制台 OAuth 登录").props.disabled, false, "login enabled when consoleAuth is on");
  h2.dispose();
  console.log("ok: consoleAuth=false status disables OAuth login up front");
}

// Security: a non-http(s) login URL must never become a clickable anchor.
async function testLoginUrlSchemeGuard() {
  const auth = { mode: "none", login: { pending: true, url: "javascript:alert(1)", error: null } };
  const h = await setup({ handler: () => ({ status: 200, body: baseStatus({ auth }) }) });
  await h.click("凭据");
  assertClean(h, "javascript login url");
  assert.equal(findAll(h.root(), (n) => n.tag === "a").length, 0, "javascript: URL is not rendered as a link");
  assert.ok(h.ui().includes("javascript:alert(1)"), "raw URL is shown as inert text");
  h.dispose();
  const authOk = { mode: "none", login: { pending: true, url: "https://example.test/oauth/authorize?state=x", error: null } };
  const h2 = await setup({ handler: () => ({ status: 200, body: baseStatus({ auth: authOk }) }) });
  await h2.click("凭据");
  const link = findAll(h2.root(), (n) => n.tag === "a")[0];
  assert.ok(link, "https login URL renders an anchor");
  assert.equal(link.props.href, "https://example.test/oauth/authorize?state=x");
  assert.equal(link.props.rel, "noreferrer noopener");
  h2.dispose();
  console.log("ok: only http(s) login URLs become anchors");
}

// Real Host mcp.reason values (mounted / missing-key / none-mounted / plan-ineligible /
// team-unsupported / init-failed) must be localized instead of leaking raw tokens.
async function testHarnessReasonLocalization() {
  const cases = [
    [{ enabled: true, reason: "mounted", keyPresent: true }, "已就绪", "Ready"],
    [{ enabled: true, reason: "missing-key", keyPresent: false }, "等待 PAYG Key", "Waiting for the PAYG key"],
    [{ enabled: true, reason: "none-mounted", keyPresent: true }, "未挂载任何权益服务", "No benefit servers mounted"],
    [{ enabled: false, reason: "plan-ineligible", keyPresent: false }, "当前套餐不支持 Harness 权益", "Current plan is not eligible for Harness benefits"],
    [{ enabled: false, reason: "team-unsupported", keyPresent: false }, "团队版不支持 Harness 权益 MCP", "Harness benefit MCP is not available on team plans"],
    [{ enabled: false, reason: "init-failed", keyPresent: false }, "MCP 初始化失败", "MCP initialization failed"],
  ];
  for (const [mcp, zhText, enText] of cases) {
    const h = await setup({ handler: () => ({ status: 200, body: baseStatus({ mcp }) }) });
    await h.click("Harness 权益");
    assertClean(h, "harness reason " + mcp.reason);
    assert.ok(h.ui().includes(zhText), "zh label for " + mcp.reason + ": " + h.ui().slice(0, 500));
    h.dispose();
    const h2 = await setup({ lang: "en-US", navLang: "en-US", handler: () => ({ status: 200, body: baseStatus({ mcp }) }) });
    await h2.click("Harness benefits");
    assertClean(h2, "harness reason en " + mcp.reason);
    assert.ok(h2.ui().includes(enText), "en label for " + mcp.reason + ": " + h2.ui().slice(0, 500));
    h2.dispose();
  }
  // Legacy/unknown reasons: known legacy "ok" still works, unknown stays raw without crashing.
  const h3 = await setup({ handler: () => ({ status: 200, body: baseStatus({ mcp: { enabled: true, reason: "ok", keyPresent: false, servers: [] } }) }) });
  await h3.click("Harness 权益");
  assert.ok(h3.ui().includes("已就绪"), "legacy ok reason still localized");
  h3.dispose();
  const h4 = await setup({ handler: () => ({ status: 200, body: baseStatus({ mcp: { enabled: false, reason: "some-future-reason", keyPresent: false, servers: [] } }) }) });
  await h4.click("Harness 权益");
  assertClean(h4, "unknown harness reason");
  assert.ok(h4.ui().includes("some-future-reason"), "unknown reason falls back to the raw value");
  h4.dispose();
  console.log("ok: real Host mcp.reason values are localized (zh/en)");
}

// The Host no longer sends dev.liveVerified / dev.testedLive and the client no longer
// renders the "not live-verified" chips. Legacy payloads that still carry those flags (or
// legacy usage.serviceQuotas / service charge sources) must render cleanly without ever
// showing the verification prompts or a service free-quota section.
function assertNoLiveOrServiceQuota(ui, label) {
  for (const phrase of ["联调验证", "尚未使用真实 Key", "已做真实 Key", "服务免费额度", "第一层", "第二层", "两层 Harness"]) {
    assert.ok(!ui.includes(phrase), label + ": unexpected legacy text " + phrase + " in: " + ui.slice(0, 400));
  }
}
async function testLiveVerifiedFlagCompat() {
  // Legacy payload: both old flags present, serviceQuotas + service charge source + byService.
  const legacy = baseStatus({ dev: { noKey: false, liveVerified: false, testedLive: false } });
  legacy.usage.serviceQuotas = [{ key: "image_generation", label: "图像生成", unit: "张", total: 20, remaining: 18, expiresAt: "2027-03-01T00:00:00.000Z", source: "gateway", fetchedAt: "2026-12-29T01:00:00.000Z" }];
  legacy.usage.chargeSources = { search_pro: "equity", image_generation: "service", tts: "paid" };
  legacy.usage.byService = { image_generation: 2 };
  const h = await setup({ handler: () => ({ status: 200, body: legacy }) });
  assertClean(h, "legacy liveVerified=false");
  const overviewUi = h.ui();
  assertNoLiveOrServiceQuota(overviewUi, "legacy overview");
  assert.ok(overviewUi.includes("联网搜索增强") && overviewUi.includes("Token Plan 权益"), "benefit equities still render");
  assert.ok(!overviewUi.includes("图像生成"), "serviceQuotas rows are not rendered");
  assert.ok(!overviewUi.includes("计费来源未知"), "legacy service charge source is ignored, not shown as unknown");
  await h.click("诊断导出");
  assertClean(h, "legacy diagnostics");
  const diagUi = h.ui();
  assertNoLiveOrServiceQuota(diagUi, "legacy diagnostics");
  assert.ok(!diagUi.includes("开发/验证标记"), "no empty dev section when dev.noKey is not true");
  h.dispose();
  // Legacy payload with testedLive=true and liveVerified=true.
  const liveTrue = baseStatus({ dev: { noKey: false, liveVerified: true, testedLive: true } });
  const h2 = await setup({ handler: () => ({ status: 200, body: liveTrue }) });
  assertClean(h2, "legacy liveVerified=true");
  assertNoLiveOrServiceQuota(h2.ui(), "legacy liveVerify=true overview");
  await h2.click("诊断导出");
  assertNoLiveOrServiceQuota(h2.ui(), "legacy liveVerify=true diagnostics");
  h2.dispose();
  // New payload: only dev.noKey. True shows the no-key chip in the panel header and the
  // dev section in diagnostics; false omits both (and hides the empty dev section).
  const noKey = baseStatus({ dev: { noKey: true } });
  delete noKey.dev.liveVerified;
  delete noKey.dev.testedLive;
  const h3 = await setup({ handler: () => ({ status: 200, body: noKey }) });
  assertClean(h3, "noKey true overview");
  assertNoLiveOrServiceQuota(h3.ui(), "noKey true overview");
  assert.ok(h3.ui().includes("无 Key"), "panel header shows common.noKey chip");
  await h3.click("诊断导出");
  const noKeyDiag = h3.ui();
  assertNoLiveOrServiceQuota(noKeyDiag, "noKey true diagnostics");
  assert.ok(noKeyDiag.includes("开发/验证标记") && noKeyDiag.includes("当前环境未配置 Token Plan Key"), "dev section shows only the noKey hint: " + noKeyDiag.slice(0, 600));
  h3.dispose();
  const withKey = baseStatus({ dev: { noKey: false } });
  const h4 = await setup({ handler: () => ({ status: 200, body: withKey }) });
  assertClean(h4, "noKey false overview");
  assertNoLiveOrServiceQuota(h4.ui(), "noKey false overview");
  await h4.click("诊断导出");
  const withKeyDiag = h4.ui();
  assertNoLiveOrServiceQuota(withKeyDiag, "noKey false diagnostics");
  assert.ok(!withKeyDiag.includes("开发/验证标记"), "empty dev section is not rendered when dev.noKey is false");
  h4.dispose();
  // English strings must also be free of verification prompts.
  const h5 = await setup({ lang: "en-US", navLang: "en-US", handler: () => ({ status: 200, body: legacy }) });
  assertClean(h5, "english legacy");
  const enUi = h5.ui();
  assert.ok(!/live-verified|verified live with a real key/i.test(enUi), "english panel must not show verification prompts: " + enUi.slice(0, 400));
  await h5.click("Diagnostics");
  assert.ok(!/live-verified|verified live with a real key/i.test(h5.ui()), "english diagnostics must not show verification prompts");
  h5.dispose();
  console.log("ok: legacy liveVerified/testedLive flags and serviceQuotas are silently ignored; only dev.noKey remains");
}

// Badge refresh notice is transient: closing the popover clears it, so reopening never
// shows a stale "quota refreshed" / error line. Partial failures are localized (no raw
// scope tokens, no hard-coded Chinese in the English UI).
async function testBadgeNoticeResetAndLocalizedPartial() {
  let mode = "ok";
  const h = await setup({ mount: "badge", handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/refresh") {
      if (mode === "partial") return { status: 200, body: Object.assign(baseStatus(), { refreshFailed: ["plan", "models"], refreshErrors: { plan: "gateway down", models: "models 503" } }) };
      return { status: 200, body: Object.assign(baseStatus(), { refreshFailed: [], refreshErrors: {} }) };
    }
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  const badgeBtn = () => findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0];
  badgeBtn().props.onClick({ preventDefault() {} });
  await tick(8);
  const refreshBtn = findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge-refresh"))[0];
  await h.fire(refreshBtn, "onClick");
  await tick(10);
  assert.ok(h.ui().includes("额度已刷新"), "success notice shown");
  const statusNote = findAll(h.root(), (n) => n.props.role === "status" && String(n.props.className || "").includes("qtpa-help"))[0];
  assert.ok(statusNote, "refresh notice exposes role=status for screen readers");
  // Close via Escape and reopen: stale notice must be gone.
  h.doc.dispatch("keydown", { key: "Escape" });
  await tick(6);
  badgeBtn().props.onClick({ preventDefault() {} });
  await tick(8);
  assert.ok(!h.ui().includes("额度已刷新"), "refresh notice cleared after closing the popover");
  // Partial failure in English: localized scope names + detail, no raw "plan/models" tokens.
  mode = "partial";
  const h2 = await setup({ mount: "badge", lang: "en-US", navLang: "en-US", handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/refresh") return { status: 200, body: Object.assign(baseStatus(), { refreshFailed: ["plan", "models"], refreshErrors: { plan: "gateway down", models: "models 503" } }) };
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  const b2 = findAll(h2.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0];
  b2.props.onClick({ preventDefault() {} });
  await tick(8);
  const r2 = findAll(h2.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge-refresh"))[0];
  await h2.fire(r2, "onClick");
  await tick(10);
  const ui2 = h2.ui();
  assert.ok(ui2.includes("plan quota") && ui2.includes("model catalog"), "english scope names: " + ui2.slice(0, 400));
  assert.ok(ui2.includes("gateway down") && ui2.includes("models 503"), "error details shown");
  const noticeNode = findAll(h2.root(), (n) => n.props.role === "status" && String(n.props.className || "").includes("qtpa-help"))[0];
  assert.ok(noticeNode, "partial refresh notice node present");
  assert.ok(!/[\u4e00-\u9fff]/.test(text(noticeNode)), "no hard-coded Chinese in the English badge partial-refresh notice: " + text(noticeNode));
  h2.dispose();
  h.dispose();
  console.log("ok: badge notice resets on close and partial refresh is localized");
}

// Panel "Refresh now" partial failure also uses localized scope names. The Host only
// reports plan / equities / models; legacy or unknown scopes must not crash and must fall
// back to the raw token instead of rendering a removed service-quota label.
async function testPanelPartialRefreshLocalized() {
  const h = await setup({ lang: "en-US", navLang: "en-US", handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/refresh") return { status: 200, body: Object.assign(baseStatus(), { refreshFailed: ["plan", "equities", "models"], refreshErrors: { plan: "gateway down", equities: "equities down", models: "models 503" } }) };
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  await h.click("Refresh now");
  assertClean(h, "panel partial refresh");
  const ui = h.ui();
  assert.ok(ui.includes("plan quota") && ui.includes("Harness benefits") && ui.includes("model catalog"), "all three known scopes localized in panel notice: " + ui.slice(0, 500));
  assert.ok(!ui.includes("service free quotas"), "removed serviceQuotas scope must not be localized: " + ui.slice(0, 500));
  assert.ok(!ui.includes("equities,"), "raw keys are not shown in the English panel notice");
  const noticeNode = findAll(h.root(), (n) => n.props.role === "status" && String(n.props.className || "").includes("qtpa-notice"))[0];
  assert.ok(noticeNode, "panel refresh notice present");
  assert.ok(!/[\u4e00-\u9fff]/.test(text(noticeNode)), "no hard-coded Chinese in the English panel partial notice: " + text(noticeNode));
  h.dispose();
  // Legacy Host payload naming the removed scope (plus an unknown future scope): no crash,
  // no removed label, raw token fallback.
  const h2 = await setup({ lang: "en-US", navLang: "en-US", handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/refresh") return { status: 200, body: Object.assign(baseStatus(), { refreshFailed: ["equities", "serviceQuotas", "futureScope"], refreshErrors: { equities: "equities down" } }) };
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  await h2.click("Refresh now");
  assertClean(h2, "panel legacy refresh scope");
  const ui2 = h2.ui();
  assert.ok(ui2.includes("Harness benefits") && ui2.includes("serviceQuotas") && ui2.includes("futureScope"), "known scope localized, removed/unknown scopes fall back to raw token: " + ui2.slice(0, 600));
  assert.ok(!ui2.includes("service free quotas"), "removed serviceQuotas label is gone");
  h2.dispose();
  // Chinese panel: the three known scopes localize; removed scope label never appears.
  const h3 = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/refresh") return { status: 200, body: Object.assign(baseStatus(), { refreshFailed: ["plan", "equities", "models"], refreshErrors: {} }) };
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  await h3.click("立即刷新");
  assertClean(h3, "panel zh partial refresh");
  const ui3 = h3.ui();
  assert.ok(ui3.includes("套餐额度") && ui3.includes("Harness 权益") && ui3.includes("模型目录"), "zh known scopes localized: " + ui3.slice(0, 500));
  assert.ok(!ui3.includes("服务免费额度"), "removed zh serviceQuotas label is gone");
  h3.dispose();
  console.log("ok: panel partial refresh notice is localized (plan/equities/models only; legacy scopes fall back)");
}

// SourceChip title for credential/environment/alias/none must name the actual source
// (previously these fell through to "unknown source").
async function testSourceChipTitles() {
  const h = await setup({ handler: () => ({ status: 200, body: baseStatus({ credentials: { tokenPlan: { ref: "QWEN_TOKEN_PLAN_CN_API_KEY", configured: true, masked: "sk-sp-…abcd", source: "environment", validPrefix: true, aliasUsed: null } } }) }) });
  await h.click("凭据");
  const chips = findAll(h.root(), (n) => n.props.className && String(n.props.className).includes("qtpa-chip") && n.props.title);
  const envChip = chips.find((c) => c.props.title === "环境变量");
  assert.ok(envChip, "environment chip title is localized, not 'unknown source': " + JSON.stringify(chips.map((c) => c.props.title)));
  assert.ok(!chips.some((c) => c.props.title === "未知来源" && text(c).includes("环境变量")), "no wrong title on the environment chip");
  h.dispose();
  console.log("ok: SourceChip titles name the real source");
}

async function main() {
  await testStopStartSameTickRefetches();
  await testDoubleClickSendsOneRequest();
  await testMediaDirtyClearsOnRevert();
  await testConsoleAuthDisabledFromStatus();
  await testLoginUrlSchemeGuard();
  await testHarnessReasonLocalization();
  await testLiveVerifiedFlagCompat();
  await testBadgeNoticeResetAndLocalizedPartial();
  await testPanelPartialRefreshLocalized();
  await testSourceChipTitles();
  console.log("ROBUSTNESS/STATE TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
