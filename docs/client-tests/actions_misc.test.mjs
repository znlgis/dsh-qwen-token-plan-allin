import assert from "node:assert/strict";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }
function buttonsWithText(h, label) { return findAll(h.root(), (n) => n.tag === "button").filter((b) => text(b).trim() === label); }
function submitWithButton(h, button) {
  const forms = h.forms();
  const form = forms.find((f) => findAll(f, (n) => n === button).length > 0);
  if (!form) throw new Error("form not found for button: " + text(button) + " | buttons: " + buttonsWithText(h, text(button).trim()).length);
  if (typeof form.props.onSubmit !== "function") throw new Error("form has no onSubmit");
  form.props.onSubmit({ preventDefault() {}, stopPropagation() {} });
}

async function testModelsRefresh() {
  let failModels = false;
  let refreshCalls = 0;
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/refresh") {
      refreshCalls += 1;
      if (failModels) return { status: 200, body: Object.assign(baseStatus(), { refreshFailed: ["models"], refreshErrors: { models: "timeout contacting /models" } }) };
      return { status: 200, body: baseStatus({ provider: { models: 21, catalogSource: "live", catalogSyncedAt: "2026-12-29T02:00:00.000Z" }, refreshFailed: [], refreshErrors: {} }) };
    }
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus() };
    return undefined;
  } });
  await h.click("模型目录");
  assertClean(h, "models tab");
  let ui = h.ui();
  assert.ok(ui.includes("内置快照") && ui.includes("20"), "initial provider data");
  await h.click("刷新模型目录");
  assertClean(h, "models refresh ok");
  let calls = h.callsTo("/refresh");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { scope: "models" });
  ui = h.ui();
  assert.ok(ui.includes("模型目录已刷新"), "success notice");
  assert.ok(ui.includes("实时目录") && ui.includes("21"), "updated provider after refresh");
  // failure path uses error notice
  failModels = true;
  await h.click("刷新模型目录");
  assertClean(h, "models refresh failed");
  ui = h.ui();
  assert.ok(ui.includes("模型目录刷新失败") && ui.includes("timeout contacting /models"), "failure notice: " + ui.slice(0, 600));
  assert.equal(refreshCalls, 2);
  h.dispose();
  console.log("ok: models refresh");
}

async function testPolicyFormAndReload() {
  let policy = baseStatus().policy;
  let configMode = "reload";
  let reloadStatusFailures = 0;
  let statusCount = 0;
  let configAttempted = false;
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/config") {
      if (configMode === "reject") return { status: 400, body: { ok: false, error: { code: "CONFIG_REJECTED", message: "bad harnessPolicy value" } } };
      if (configMode === "unavailable") return { status: 400, body: { ok: false, error: { code: "CONFIG_UNAVAILABLE", message: "config editor unavailable" } } };
      const patch = req.body.patch || {};
      policy = Object.assign({}, policy, patch);
      if (configMode === "no-reload") return { status: 200, body: { ok: true, saved: true, reloading: false } };
      return { status: 200, body: { ok: true, saved: true, reloading: true } };
    }
    if (req.path === "/qwen-token-plan-allin/status") {
      statusCount += 1;
      if (configMode === "reload" && configAttempted && reloadStatusFailures < 2) { reloadStatusFailures += 1; return { status: 503, body: { ok: false, error: { code: "RELOADING", message: "plugin is reloading" } } }; }
      return { status: 200, body: baseStatus({ policy }) };
    }
    return undefined;
  } });
  await h.click("预算与策略");
  assertClean(h, "policy tab");
  let ui = h.ui();
  assert.ok(ui.includes("Harness 计费策略") && ui.includes("各权益月度预算"));
  assert.ok(ui.includes("当前 harnessPolicy：free-only"));
  // switches: 0 overage, 1 pauseCredits, 2 pauseHarness
  const switches = findAll(h.root(), (n) => n.props.role === "switch");
  assert.equal(switches.length, 3, "three switches");
  assert.equal(switches[0].props["aria-checked"], "false");
  // invalid budget blocks submit
  const budgetInputs = () => h.inputs().filter((n) => String(n.props.id || "").startsWith("qtpa-budget-"));
  assert.equal(budgetInputs().length, 7, "seven budget inputs");
  const ttsInput = budgetInputs().find((n) => String(n.props.id).endsWith("-tts"));
  await h.type(ttsInput, "-5");
  let saveBtn = buttonsWithText(h, "保存策略")[0];
  assert.equal(saveBtn.props.disabled, false);
  submitWithButton(h, saveBtn);
  await tick(8);
  assertClean(h, "invalid budget");
  ui = h.ui();
  assert.ok(ui.includes("预算必须是大于等于 0 的数字") && ui.includes("tts"), "invalid budget error");
  assert.equal(h.callsTo("/config").length, 0, "no config request for invalid budgets");
  // fix budget, toggle switches, and save with reload polling (2 failures then success)
  const tts2 = budgetInputs().find((n) => String(n.props.id).endsWith("-tts"));
  await h.type(tts2, "12000");
  await h.switchAt(0);
  assert.ok(h.ui().includes("开启后会生成真实按量费用"), "overage warning");
  await h.switchAt(1);
  await h.switchAt(2);
  ui = h.ui();
  assert.ok(ui.includes("有未保存的修改"), "dirty chip");
  assert.equal(findAll(h.root(), (n) => n.props.role === "switch")[0].props["aria-checked"], "true");
  configAttempted = true;
  const configCallsBefore = h.callsTo("/config").length;
  saveBtn = buttonsWithText(h, "保存策略")[0];
  submitWithButton(h, saveBtn);
  await tick(8);
  assertClean(h, "policy save");
  let calls = h.callsTo("/config");
  assert.equal(calls.length, configCallsBefore + 1);
  const patch = calls[calls.length - 1].body.patch;
  assert.equal(patch.harnessPolicy, "allow-overage");
  assert.equal(patch.allowOverage, true);
  assert.equal(patch.pauseCredits, true);
  assert.equal(patch.pauseHarness, true);
  assert.equal(patch.budgets.tts, 12000);
  assert.equal(patch.budgets.image_generation, 20);
  ui = h.ui();
  assert.ok(ui.includes("已保存。插件可能正在重载"), "reloading notice");
  assert.ok(ui.includes("已保存，插件正在等待 Status") || ui.includes("插件可能正在重载"), "reload pending state");
  // first poll at +1500ms fails, second at +3000ms fails, third at +4500ms succeeds
  h.advance(1500); await tick(6);
  assert.ok(h.ui().includes("插件可能正在重载"), "still waiting after first failed poll");
  h.advance(1500); await tick(6);
  h.advance(1500); await tick(8);
  assertClean(h, "policy reloaded");
  ui = h.ui();
  assert.ok(ui.includes("已保存，插件已恢复连接"), "reloaded notice: " + ui.slice(0, 500));
  assert.equal(reloadStatusFailures, 2, "two failed polls before recovery");
  assert.ok(h.ui().includes("当前 harnessPolicy：allow-overage"), "updated policy shown after reload");
  assert.ok(!h.ui().includes("有未保存的修改"), "dirty cleared after save");
  assert.equal(policy.harnessPolicy, "allow-overage");
  assert.equal(policy.pauseCredits, true);
  // config rejection shows an error notice
  configMode = "reject";
  const sw = findAll(h.root(), (n) => n.props.role === "switch")[2];
  sw.props.onClick({ preventDefault() {}, stopPropagation() {} });
  await tick(8);
  submitWithButton(h, buttonsWithText(h, "保存策略")[0]);
  await tick(8);
  assertClean(h, "config rejected");
  ui = h.ui();
  assert.ok(ui.includes("bad harnessPolicy value") && ui.includes("CONFIG_REJECTED"), "rejected error shown: " + ui.slice(0, 500));
  // unavailable error path
  configMode = "unavailable";
  submitWithButton(h, buttonsWithText(h, "保存策略")[0]);
  await tick(8);
  ui = h.ui();
  assert.ok(ui.includes("config editor unavailable") && ui.includes("CONFIG_UNAVAILABLE"), "unavailable error shown");
  h.dispose();
  console.log("ok: policy form, validation, reload polling, config errors");
}

async function testHarnessAndMedia() {
  let configs = [];
  let media = baseStatus().media;
  let serverToolLoading = "on-demand";
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/config") {
      configs.push(req.body.patch);
      if (req.body.patch.mcpToolLoading) { serverToolLoading = req.body.patch.mcpToolLoading; return { status: 200, body: { ok: true, saved: true, reloading: true } }; }
      if (req.body.patch.defaultImageModel) { media = Object.assign({}, media, { defaultImageModel: req.body.patch.defaultImageModel }); return { status: 200, body: { ok: true, saved: true, reloading: false } }; }
      return { status: 200, body: { ok: true, saved: true, reloading: false } };
    }
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: baseStatus({ media, mcp: { toolLoading: serverToolLoading } }) };
    return undefined;
  } });
  // harness tab
  await h.click("Harness 权益");
  assertClean(h, "harness tab");
  let ui = h.ui();
  assert.ok(ui.includes("EnhancedSearch") && ui.includes("就绪") && ui.includes("等待凭据"));
  assert.ok(ui.includes("PAYG Key 状态") && ui.includes("未配置 PAYG Key") && ui.includes("请先在“凭据”页配置"), "harness hints: " + ui.slice(0, 500));
  let select = h.selects().find((s) => s.props.id === "qtpa-mcp-loading-mode");
  assert.ok(select, "loading mode select");
  assert.equal(select.props.value, "on-demand");
  await h.select(select, "eager");
  await h.click("保存加载模式");
  assertClean(h, "harness save");
  assert.equal(configs.length, 1);
  assert.deepEqual(configs[0], { mcpToolLoading: "eager" });
  assert.ok(h.ui().includes("已保存。插件可能正在重载"), "reloading notice from harness save");
  h.advance(1500); await tick(10);
  assertClean(h, "harness reloaded");
  assert.ok(h.ui().includes("已保存，插件已恢复连接"));
  assert.ok(h.ui().includes("eager（预加载全部工具）"), "updated mode after reload");
  // media tab
  await h.click("媒体");
  assertClean(h, "media tab");
  ui = h.ui();
  assert.ok(ui.includes("默认图像模型") && ui.includes("默认视频模型"));
  const imageSelect = h.selects().find((s) => String(s.props.id || "").endsWith("-image"));
  assert.ok(imageSelect, "image select");
  await h.select(imageSelect, "qwen-image-3.0-pro");
  assert.ok(h.ui().includes("有未保存的修改"), "media dirty marker");
  submitWithButton(h, h.button("保存默认模型"));
  await tick(10);
  assertClean(h, "media save");
  assert.equal(configs.length, 2);
  assert.deepEqual(configs[1], { defaultImageModel: "qwen-image-3.0-pro" });
  assert.ok(h.ui().includes("已保存"), "media saved notice");
  assert.ok(h.ui().includes("qwen-image-3.0-pro"), "new default shown");
  h.dispose();
  console.log("ok: harness + media config saves");
}

async function main() {
  await testModelsRefresh();
  await testPolicyFormAndReload();
  await testHarnessAndMedia();
  console.log("MISC ACTION TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
