import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }

// Diagnostics must redact secret-shaped URL query parameters and more secret key names,
// while keeping harmless fields and non-sensitive query parameters intact.
async function testDiagnosticsUrlAndKeyRedaction() {
  const status = baseStatus();
  status.debugLeak = {
    value: "sk-sp-SHOULD-NOT-LEAK",
    accessToken: "access-token-SECRET",
    refresh_token: "refresh-token-SECRET",
    clientSecret: "client-SECRET",
    privateKey: "-----BEGIN PRIVATE KEY-----",
    cookie: "session=SECRETCOOKIE",
    safe: "keep-me",
    headers: { authorization: "Bearer x" },
    mcpUrl: "https://example.test/mcp?api_key=QUERY-SECRET-1&token=QUERY-SECRET-2&mode=read",
    mcpCamel: "https://example.test/mcp?apiKey=QUERY-SECRET-3&accessKeySecret=QUERY-SECRET-4&accessKeyId=QUERY-SECRET-5",
    otherUrl: "https://example.test/page?tab=models&lang=en",
    nested: [{ endpoint: "https://example.test/sse?access_token=QUERY-SECRET-6&state=ok", name: "keep" }],
    errorText: "request failed for https://example.test/x?key=QUERY-SECRET-7 and more",
  };
  const h = await setup({ handler: () => ({ status: 200, body: status }) });
  await h.click("诊断导出");
  assertClean(h, "diagnostics redaction");
  const pre = findAll(h.root(), (n) => n.tag === "pre")[0];
  assert.ok(pre, "diagnostics pre present");
  const raw = text(pre);
  const parsed = JSON.parse(raw);
  for (const secret of ["SHOULD-NOT-LEAK", "access-token-SECRET", "refresh-token-SECRET", "client-SECRET", "PRIVATE KEY", "SECRETCOOKIE", "QUERY-SECRET-1", "QUERY-SECRET-2", "QUERY-SECRET-3", "QUERY-SECRET-4", "QUERY-SECRET-5", "QUERY-SECRET-6", "QUERY-SECRET-7"]) {
    assert.ok(!raw.includes(secret), "secret leaked into diagnostics export: " + secret);
  }
  assert.equal(parsed.debugLeak.value, "[redacted]");
  assert.equal(parsed.debugLeak.accessToken, "[redacted]");
  assert.equal(parsed.debugLeak.refresh_token, "[redacted]");
  assert.equal(parsed.debugLeak.clientSecret, "[redacted]");
  assert.equal(parsed.debugLeak.privateKey, "[redacted]");
  assert.equal(parsed.debugLeak.cookie, "[redacted]");
  assert.equal(parsed.debugLeak.safe, "keep-me");
  assert.equal(parsed.debugLeak.headers, "[redacted]");
  assert.equal(parsed.debugLeak.mcpUrl, "https://example.test/mcp?api_key=[redacted]&token=[redacted]&mode=read");
  assert.equal(parsed.debugLeak.mcpCamel, "https://example.test/mcp?apiKey=[redacted]&accessKeySecret=[redacted]&accessKeyId=[redacted]");
  assert.equal(parsed.debugLeak.otherUrl, "https://example.test/page?tab=models&lang=en", "non-sensitive query params are preserved");
  assert.equal(parsed.debugLeak.nested[0].endpoint, "https://example.test/sse?access_token=[redacted]&state=ok");
  assert.equal(parsed.debugLeak.nested[0].name, "keep");
  assert.ok(!raw.includes("QUERY-SECRET-7"), "error text URLs are scrubbed too");
  assert.ok(raw.includes("sk-sp-…abcd"), "masked credential still visible");
  // Clipboard copy uses the same redacted text.
  await h.click("复制 JSON");
  assertClean(h, "copy redacted JSON");
  assert.ok(h.clipboard().includes("[redacted]"));
  assert.ok(!h.clipboard().includes("QUERY-SECRET"));
  h.dispose();
  console.log("ok: diagnostics redacts URL query secrets and secret-shaped keys");
}

// Custom MCP servers (read-only list) must scrub sensitive URL query values.
async function testHarnessCustomServerUrlRedaction() {
  const status = baseStatus({ mcp: {
    enabled: true, reason: "mounted", keyPresent: true, toolLoading: "on-demand", servers: [],
    customServers: [
      { name: "RAG", url: "https://rag.example.test/mcp?api_key=RAG-SECRET-1&token=RAG-SECRET-2&region=cn", paid: true, enabled: true },
      { name: "Memory", url: "https://memory.example.test/sse?access_token=RAG-SECRET-3&x=1", enabled: false },
    ],
  } });
  const h = await setup({ handler: () => ({ status: 200, body: status }) });
  await h.click("Harness 权益");
  assertClean(h, "harness custom servers");
  const ui = h.ui();
  assert.ok(ui.includes("RAG") && ui.includes("Memory"), "custom server names listed");
  assert.ok(ui.includes("api_key=[redacted]") && ui.includes("token=[redacted]"), "sensitive query params scrubbed in UI: " + ui.slice(ui.indexOf("自定义 MCP"), ui.indexOf("自定义 MCP") + 500));
  assert.ok(ui.includes("access_token=[redacted]"), "access_token scrubbed in UI");
  assert.ok(ui.includes("region=cn") && ui.includes("x=1"), "harmless query params preserved");
  assert.ok(!ui.includes("RAG-SECRET-1") && !ui.includes("RAG-SECRET-2") && !ui.includes("RAG-SECRET-3"), "no query secret in the rendered panel");
  // The same status in the diagnostics export must be scrubbed as well.
  await h.click("诊断导出");
  const pre = findAll(h.root(), (n) => n.tag === "pre")[0];
  assert.ok(pre, "pre present");
  assert.ok(!text(pre).includes("RAG-SECRET"), "diagnostics export scrubs extraMcpServers URLs");
  assert.ok(text(pre).includes("api_key=[redacted]"));
  h.dispose();
  console.log("ok: custom MCP URL query secrets are redacted in the panel and diagnostics");
}

// Tabs expose proper tablist/tab/tabpanel semantics with roving tabindex and keyboard
// navigation; switches expose role=switch + aria-checked; inputs/selects have labels.
async function testTabsAndFormA11y() {
  const h = await setup({ handler: () => ({ status: 200, body: baseStatus() }) });
  const tablist = findAll(h.root(), (n) => n.props.role === "tablist")[0];
  assert.ok(tablist, "tablist present");
  assert.equal(tablist.props["aria-label"], "千问 Token Plan 面板分类");
  const tabs = findAll(h.root(), (n) => n.props.role === "tab");
  assert.equal(tabs.length, 8, "eight tabs");
  for (const tab of tabs) {
    assert.equal(tab.tag, "button");
    assert.equal(tab.props.type, "button", "tabs are type=button so they never submit a surrounding form");
    assert.equal(tab.props["aria-controls"], "qtpa-tabpanel");
    assert.ok(["true", "false"].includes(tab.props["aria-selected"]));
    assert.ok(tab.props.id && tab.props.id.startsWith("qtpa-tab-"));
  }
  assert.equal(tabs.filter((t) => t.props.tabIndex === 0).length, 1, "exactly one tab is in the tab order");
  assert.equal(tabs[0].props["aria-selected"], "true");
  const panel = findAll(h.root(), (n) => n.props.role === "tabpanel")[0];
  assert.ok(panel, "tabpanel present");
  assert.equal(panel.props["aria-labelledby"], tabs[0].props.id);
  assert.equal(panel.props.tabIndex, -1, "tabpanel is programmatically focusable");
  // ArrowRight / End / Home update selection and the tabpanel label.
  const press = async (key) => { await h.fire(tabs[0], "onKeyDown", { key, preventDefault() {}, stopPropagation() {} }); };
  await press("ArrowRight");
  let current = findAll(h.root(), (n) => n.props.role === "tab" && n.props["aria-selected"] === "true");
  assert.equal(current.length, 1);
  assert.equal(current[0].props.id, "qtpa-tab-credentials", "ArrowRight moves to the next tab");
  assert.equal(findAll(h.root(), (n) => n.props.role === "tabpanel")[0].props["aria-labelledby"], "qtpa-tab-credentials");
  await h.fire(findAll(h.root(), (n) => n.props.role === "tab")[0], "onKeyDown", { key: "End", preventDefault() {}, stopPropagation() {} });
  current = findAll(h.root(), (n) => n.props.role === "tab" && n.props["aria-selected"] === "true");
  assert.equal(current[0].props.id, "qtpa-tab-diagnostics", "End moves to the last tab");
  await h.fire(findAll(h.root(), (n) => n.props.role === "tab")[7], "onKeyDown", { key: "Home", preventDefault() {}, stopPropagation() {} });
  current = findAll(h.root(), (n) => n.props.role === "tab" && n.props["aria-selected"] === "true");
  assert.equal(current[0].props.id, "qtpa-tab-overview", "Home moves to the first tab");
  await h.fire(findAll(h.root(), (n) => n.props.role === "tab")[0], "onKeyDown", { key: "ArrowLeft", preventDefault() {}, stopPropagation() {} });
  current = findAll(h.root(), (n) => n.props.role === "tab" && n.props["aria-selected"] === "true");
  assert.equal(current[0].props.id, "qtpa-tab-diagnostics", "ArrowLeft wraps around to the last tab");

  // Every input/select/textarea in every tab has an id and a matching <label for=...> or
  // an aria-label, so screen readers announce its purpose.
  const tabLabels = tabs.map((t) => text(t).trim());
  for (const label of tabLabels) {
    await h.click(label);
    assertClean(h, "a11y tab " + label);
    const controls = findAll(h.root(), (n) => ["input", "select", "textarea"].includes(n.tag));
    for (const control of controls) {
      const id = control.props.id;
      const labelled = findAll(h.root(), (n) => n.tag === "label" && n.props.htmlFor === id);
      const hasAria = typeof control.props["aria-label"] === "string" && control.props["aria-label"].length > 0;
      assert.ok(id, "control without id in tab " + label);
      assert.ok(labelled.length > 0 || hasAria, "control " + id + " in tab " + label + " has no label");
      if (control.props.type !== "hidden") assert.ok(!control.props.disabled || control.props.disabled === true);
    }
    for (const btn of findAll(h.root(), (n) => n.tag === "button")) {
      assert.ok(btn.props.type === "button" || btn.props.type === "submit", "button without explicit type in tab " + label + ": " + text(btn).slice(0, 30));
    }
  }
  // Switches: role=switch, aria-checked as a string, accessible label.
  await h.click("预算与策略");
  const switches = findAll(h.root(), (n) => n.props.role === "switch");
  assert.equal(switches.length, 3);
  for (const sw of switches) {
    assert.equal(sw.tag, "button");
    assert.equal(sw.props.type, "button");
    assert.ok(["true", "false"].includes(sw.props["aria-checked"]));
    assert.ok(typeof sw.props["aria-label"] === "string" && sw.props["aria-label"].length > 0, "switch has aria-label");
  }
  h.dispose();
  console.log("ok: tabs, form controls and switches expose accessible labels/roles");
}

// Badge popover semantics: aria-haspopup/expanded/controls + dialog id, Escape closes,
// and the badge button is a real type=button control.
async function testBadgePopoverA11y() {
  const h = await setup({ mount: "badge", handler: () => ({ status: 200, body: baseStatus() }) });
  const badgeBtn = () => findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0];
  let btn = badgeBtn();
  assert.equal(btn.props.type, "button");
  assert.equal(btn.props["aria-haspopup"], "dialog");
  assert.equal(btn.props["aria-expanded"], "false");
  assert.equal(btn.props["aria-controls"], undefined, "aria-controls only while the popover exists");
  btn.props.onClick({ preventDefault() {} });
  await tick(8);
  btn = badgeBtn();
  assert.equal(btn.props["aria-expanded"], "true");
  const dialog = findAll(h.root(), (n) => n.props.role === "dialog")[0];
  assert.ok(dialog, "dialog present");
  assert.ok(dialog.props.id, "dialog has an id");
  assert.equal(btn.props["aria-controls"], dialog.props.id, "aria-controls points at the dialog id");
  assert.equal(dialog.props["aria-label"], "千问 Token Plan 摘要");
  // Popover controls are keyboard-reachable buttons.
  const popButtons = findAll(dialog, (n) => n.tag === "button");
  assert.ok(popButtons.length >= 1);
  for (const b of popButtons) assert.equal(b.props.type, "button");
  // Escape closes and resets aria-expanded.
  h.doc.dispatch("keydown", { key: "Escape" });
  await tick(6);
  assert.equal(findAll(h.root(), (n) => n.props.role === "dialog").length, 0);
  assert.equal(badgeBtn().props["aria-expanded"], "false");
  h.dispose();
  console.log("ok: badge popover exposes dialog semantics and resets on Escape");
}

// XSS: hostile model names/errors/labels are rendered as escaped text nodes, never as
// markup; the client contains no raw HTML sinks.
async function testReactEscapingAndNoHtmlSinks() {
  const src = fs.readFileSync(path.join(ROOT, "client.js"), "utf8");
  assert.ok(!/dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(src), "client.js contains no raw HTML/JS sink");
  const hostile = "<img src=x onerror=alert(1)><script>alert(2)</script>";
  const status = baseStatus({
    tier: { label: hostile, error: hostile },
    provider: { displayName: hostile, catalogError: hostile },
    models: [{ id: "m1", name: hostile, description: hostile, enabled: true }],
    diagnostics: { checks: [{ id: "c", label: hostile, detail: hostile, ok: false }], warnings: [hostile], conflicts: [hostile] },
  });
  const h = await setup({ handler: () => ({ status: 200, body: status }) });
  assertClean(h, "hostile overview");
  await h.click("模型目录");
  assertClean(h, "hostile models");
  await h.click("诊断导出");
  assertClean(h, "hostile diagnostics");
  const ui = h.ui();
  // The hostile text appears escaped in the text tree; no injected element nodes exist.
  assert.ok(ui.includes("<img src=x onerror=alert(1)>"), "hostile string kept as text");
  assert.equal(findAll(h.root(), (n) => n.tag === "script" || n.tag === "img").length, 0, "no script/img elements were created");
  assert.ok(!findAll(h.root(), (n) => typeof n.props.onerror === "function").length, "no injected event handler");
  h.dispose();
  // Credential input is a password field that never echoes the plaintext into the tree.
  const h2 = await setup({ handler: () => ({ status: 200, body: baseStatus() }) });
  await h2.click("凭据");
  const primary = h2.inputs().find((n) => String(n.props.placeholder || "").startsWith("sk-sp-"));
  assert.equal(primary.props.type, "password");
  assert.equal(primary.props.autoComplete, "off");
  assert.equal(primary.props.spellCheck, false);
  await h2.type(primary, "sk-sp-super-secret-value-123456");
  const ui2 = h2.ui();
  h2.doc.dispatch("mousedown", { target: { nodeName: "DIV" } });
  await h2.click("诊断导出");
  assert.ok(!h2.ui().includes("sk-sp-super-secret-value-123456"), "plaintext draft key never appears in the panel text");
  assert.ok(!text(findAll(h2.root(), (n) => n.tag === "pre")[0]).includes("sk-sp-super-secret-value-123456"), "plaintext draft key never appears in the diagnostics export");
  h2.dispose();
  console.log("ok: React escaping/no HTML sinks + password input never echoes plaintext");
}

async function main() {
  await testDiagnosticsUrlAndKeyRedaction();
  await testHarnessCustomServerUrlRedaction();
  await testTabsAndFormA11y();
  await testBadgePopoverA11y();
  await testReactEscapingAndNoHtmlSinks();
  console.log("A11Y/REDACTION TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
