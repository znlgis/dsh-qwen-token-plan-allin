import assert from "node:assert/strict";
import { setup, baseStatus, findAll, findButton, text, tick } from "./harness.mjs";

function assertClean(h, label) {
  const err = h.mini.getError();
  if (err) throw new Error(label + ": render error: " + (err && err.stack || err));
}

async function testLoadingAndOverview() {
  let resolveFirst;
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  const h = await setup({ handler: () => first });
  assertClean(h, "loading");
  assert.ok(h.ui().includes("正在读取插件状态"), "loading text: " + h.ui().slice(0, 200));
  resolveFirst({ status: 200, body: baseStatus() });
  await tick(10);
  assertClean(h, "overview");
  const ui = h.ui();
  assert.ok(ui.includes("千问 Token Plan 全能版"));
  assert.ok(ui.includes("Standard"), "tier label");
  assert.ok(ui.includes("68,000.00"), "remaining credits with two decimals");
  assert.ok(ui.includes("80,000.00"), "total credits with two decimals");
  assert.ok(ui.includes("控制台同步"), "source gateway chip");
  assert.ok(ui.includes("联网搜索增强"), "equity label");
  assert.ok(ui.includes("Token Plan 权益"), "charge source equity");
  assert.ok(!ui.includes("服务免费额度"), "service free quota layer must not render");
  assert.ok(!ui.includes("按服务"), "legacy byService breakdown must not render");
  assert.ok(ui.includes("88 折按量"), "charge source paid");
  assert.ok(ui.includes("PAYG Key 未配置"), "warning text");
  assert.ok(!ui.includes("联调验证"), "live-verification chip must not render");
  assert.ok(ui.includes("版本 0.3.3"));
  assert.ok(ui.includes("sk-sp-…abcd"), "masked key shown");
  assert.ok(!ui.includes("sk-sp-abcdef"), "no plaintext key");
  assert.equal(h.callsTo("/status").length, 1);
  // 20s polling and hidden pause
  h.doc.visibilityState = "visible";
  h.advance(20000);
  await tick(8);
  assert.equal(h.callsTo("/status").length, 2, "poll after 20s");
  h.doc.visibilityState = "hidden";
  h.advance(20000);
  await tick(8);
  assert.equal(h.callsTo("/status").length, 2, "no poll while hidden");
  h.doc.visibilityState = "visible";
  h.advance(20000);
  await tick(8);
  assert.equal(h.callsTo("/status").length, 3, "poll resumes when visible");
  h.dispose();
  assert.equal(h.styles.length, 0, "style cleaned on dispose");
  console.log("ok: loading + overview + polling");
}

async function testFailureRetryAndStale() {
  let mode = "fail";
  const h = await setup({ handler: () => {
    if (mode === "fail") return { status: 500, body: { ok: false, error: { code: "BOOM", message: "status exploded" } } };
    if (mode === "garbage") return { status: 200, body: "not-json" };
    return { status: 200, body: baseStatus({ tier: { label: "Pro", credits: { total: 200000, used: 1, remaining: 199999, unit: "Credits" } } }) };
  } });
  assertClean(h, "failure");
  let ui = h.ui();
  assert.ok(ui.includes("无法读取插件状态"), "error banner: " + ui.slice(0, 300));
  assert.ok(ui.includes("status exploded") && ui.includes("BOOM"), "error detail exposed");
  assert.ok(ui.includes("重试"), "retry button");
  assert.ok(!ui.includes("正在读取插件状态"), "loading cleared");
  mode = "ok";
  await h.click("重试");
  assertClean(h, "retry ok");
  ui = h.ui();
  assert.ok(ui.includes("Pro") && ui.includes("199,999.00"), "data after retry");
  assert.ok(!ui.includes("无法读取插件状态"), "error banner cleared");
  // garbage response yields a readable error, no crash
  mode = "garbage";
  h.advance(20000);
  await tick(10);
  assertClean(h, "garbage");
  ui = h.ui();
  assert.ok(ui.includes("刷新失败，当前保留上次数据"), "stale banner: " + ui.slice(0, 400));
  assert.ok(ui.includes("无法解析"), "bad response message");
  assert.ok(ui.includes("199,999.00"), "old data still shown");
  h.dispose();
  console.log("ok: failure + retry + stale data");
}

async function testAllTabsRender() {
  const h = await setup({ handler: () => ({ status: 200, body: baseStatus() }) });
  assertClean(h, "tabs initial");
  const tabs = [
    ["概览", ["概览", "套餐与 Credits", "Token Plan 权益额度"]],
    ["凭据", ["Token Plan Key（sk-sp-）", "PAYG Key（sk-ws- / 旧 sk-）", "控制台只读授权（可选增强）", "阿里云 AK/SK（只读控制台查询，可选）", "当前状态", "前缀有效"]],
    ["模型目录", ["模型目录与 Provider", "刷新模型目录", "Provider ID"]],
    ["预算与策略", ["预算与策略", "Harness 计费策略", "各权益月度预算", "保存策略"]],
    ["Harness 权益", ["Harness 权益（MCP）", "EnhancedSearch", "WebFetch", "等待凭据", "自定义 MCP 服务（只读）"]],
    ["媒体", ["媒体默认模型", "默认图像模型", "qwen-image-3.5", "wan2.7-image-pro", "qwen-audio-3.0-tts-plus"]],
    ["实时语音", ["实时语音（本机助手）", "Python", "3.12.16", "websockets: 就绪", "开始实时语音"]],
    ["诊断导出", ["诊断与导出", "Node.js", "PAYG key", "PAYG Key 未配置", "sk-sp-…abcd", "复制 JSON"]],
  ];
  for (const [label, expects] of tabs) {
    const btn = h.button(label);
    assert.ok(btn, "tab button exists: " + label);
    assert.equal(btn.props.role, "tab");
    await h.click(label);
    assertClean(h, "tab " + label);
    assert.equal(h.button(label).props["aria-selected"], "true", "selected tab: " + label);
    const ui = h.ui();
    for (const expected of expects) assert.ok(ui.includes(expected), "tab " + label + " should include: " + expected);
  }
  // diagnostics JSON must not contain plaintext keys and exposes masked values
  await h.click("诊断导出");
  const pre = findAll(h.root(), (n) => n.tag === "pre")[0];
  assert.ok(pre, "json pre present");
  const jsonText = text(pre);
  const parsed = JSON.parse(jsonText);
  assert.equal(parsed.credentials.tokenPlan.masked, "sk-sp-…abcd");
  assert.equal(parsed.ok, true);
  assert.ok(!/sk-[a-z0-9]{20,}/i.test(jsonText), "no long key-like strings in export");
  h.dispose();
  console.log("ok: all tabs render");
}

async function testEnglish() {
  const h = await setup({ handler: () => ({ status: 200, body: baseStatus() }), lang: "en-US", navLang: "en-US" });
  assertClean(h, "english");
  const ui = h.ui();
  assert.ok(ui.includes("Qwen Token Plan All-in-One"), "english title");
  assert.ok(ui.includes("Overview") && ui.includes("Credentials") && ui.includes("Budget & policy"), "english tabs");
  assert.ok(ui.includes("Plan & Credits") && ui.includes("Standard"), "english overview");
  await h.click("Credentials");
  assertClean(h, "english credentials");
  const credUi = h.ui();
  assert.ok(credUi.includes("Token Plan key (sk-sp-)") && credUi.includes("PAYG key (sk-ws- / legacy sk-)"), "english credentials content");
  // switch to Chinese via the locale/change event + <html lang>
  h.doc.documentElement.lang = "zh-CN";
  h.win.dispatch("locale/change", {});
  await tick(8);
  assertClean(h, "language switch");
  const zhUi = h.ui();
  assert.ok(zhUi.includes("凭据与控制台授权") || zhUi.includes("Token Plan Key（sk-sp-）"), "switched to chinese: " + zhUi.slice(0, 160));
  h.dispose();
  console.log("ok: english + language switch");
}

async function main() {
  await testLoadingAndOverview();
  await testFailureRetryAndStale();
  await testAllTabsRender();
  await testEnglish();
  console.log("RENDER BASIC TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
