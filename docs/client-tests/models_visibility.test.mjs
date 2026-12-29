import assert from "node:assert/strict";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }

const MODELS = [
  { id: "auto", name: "Auto", description: "1M · Responses · 智能路由", enabled: true },
  { id: "qwen4-max", name: "Qwen-4 Max", description: "1M · 视觉 · Responses · 全能", enabled: true },
  { id: "qwen3.8-flash", name: "Qwen-3.8 Flash", description: "1M · Responses · 全能", enabled: true },
  { id: "glm-5.4", name: "GLM-5.4", description: "128K · Chat · 对话", enabled: true },
];
function statusWith(models) {
  const enabled = models.filter((m) => m.enabled).length;
  return baseStatus({
    provider: { models: enabled, modelsAvailable: models.length, modelsHidden: models.length - enabled },
    models,
  });
}

// Model visibility toggles in the Models tab: list every catalog model with a switch,
// POST /models { id, enabled } per toggle, reflect the returned status immediately,
// support enable-all/reset, and surface save errors without crashing.
async function testModelToggles() {
  let models = MODELS.map((m) => ({ ...m }));
  let failNext = false;
  let refreshCalls = 0;
  const h = await setup({ handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: statusWith(models) };
    if (req.path === "/qwen-token-plan-allin/models") {
      if (failNext) { failNext = false; return { status: 500, body: { ok: false, error: { code: "MODEL_VISIBILITY_SAVE_FAILED", message: "disk full" } } }; }
      const body = req.body || {};
      if (body.action === "reset") models = models.map((m) => ({ ...m, enabled: true }));
      else if (Array.isArray(body.disabled)) models = models.map((m) => ({ ...m, enabled: body.disabled.indexOf(m.id) === -1 }));
      else models = models.map((m) => (m.id === body.id ? { ...m, enabled: body.enabled !== false } : m));
      return { status: 200, body: Object.assign(statusWith(models), { modelResult: { ok: true, disabled: models.filter((m) => !m.enabled).map((m) => m.id).sort() } }) };
    }
    if (req.path === "/qwen-token-plan-allin/refresh") { refreshCalls += 1; return { status: 200, body: Object.assign(statusWith(models), { refreshFailed: [], refreshErrors: {} }) }; }
    return undefined;
  } });
  await tick(8);
  // Overview shows visible/total when models are hidden (initial: all visible -> plain count).
  const overviewBefore = h.ui();
  assert.ok(overviewBefore.includes("对话模型数"), "overview shows model count row");
  await h.click("模型目录");
  assertClean(h, "models tab with visibility");
  let ui = h.ui();
  assert.ok(ui.includes("模型选择列表"), "visibility section rendered");
  assert.ok(ui.includes("可见 4 / 4 个模型") || ui.includes("4 / 4"), "visibility count: " + ui.slice(ui.indexOf("模型选择列表"), ui.indexOf("模型选择列表") + 700));
  assert.ok(ui.includes("已关闭 0 个"), "hidden chip initially zero");
  for (const m of MODELS) {
    assert.ok(ui.includes(m.name), "model name listed: " + m.name);
    assert.ok(ui.includes(m.id), "model id listed: " + m.id);
  }
  let switches = findAll(h.root(), (n) => n.props.role === "switch");
  assert.equal(switches.length, MODELS.length, "one switch per catalog model");
  assert.ok(switches.every((s) => s.props["aria-checked"] === "true"), "all switches on initially");
  // Turn off qwen3.8-flash: POST /models { id, enabled:false }, returned status adopted.
  const flash = switches.find((s) => s.props["aria-label"] === "在模型选择列表中显示 qwen3.8-flash");
  assert.ok(flash, "flash switch labelled");
  await h.fire(flash, "onClick");
  await tick(10);
  assertClean(h, "after toggle off");
  let modelCalls = h.callsTo("/models");
  assert.equal(modelCalls.length, 1, "one POST /models call");
  assert.deepEqual(modelCalls[0].body, { id: "qwen3.8-flash", enabled: false });
  ui = h.ui();
  assert.ok(ui.includes("可见 3 / 4 个模型"), "count updated after toggle: " + ui.slice(ui.indexOf("模型选择列表"), ui.indexOf("模型选择列表") + 900));
  assert.ok(ui.includes("已关闭 1 个"), "hidden chip updated");
  assert.ok(ui.includes("已更新模型显示设置"), "success notice shown");
  switches = findAll(h.root(), (n) => n.props.role === "switch");
  assert.equal(switches.length, 4, "all four rows remain listed including the hidden one");
  assert.equal(switches.find((s) => s.props["aria-label"].includes("qwen3.8-flash")).props["aria-checked"], "false", "flash switch is off");
  // Re-enable it: POST { id, enabled:true }.
  const flashAgain = findAll(h.root(), (n) => n.props.role === "switch").find((s) => s.props["aria-label"].includes("qwen3.8-flash"));
  await h.fire(flashAgain, "onClick");
  await tick(10);
  assertClean(h, "after toggle on");
  modelCalls = h.callsTo("/models");
  assert.equal(modelCalls.length, 2);
  assert.deepEqual(modelCalls[1].body, { id: "qwen3.8-flash", enabled: true });
  assert.ok(h.ui().includes("可见 4 / 4 个模型"), "all visible again");
  // Turn off two more, then click "全部启用" -> POST { action: "reset" }.
  for (const id of ["qwen4-max", "glm-5.4"]) {
    const sw = findAll(h.root(), (n) => n.props.role === "switch").find((s) => s.props["aria-label"].includes(id));
    await h.fire(sw, "onClick");
    await tick(10);
  }
  ui = h.ui();
  assert.ok(ui.includes("可见 2 / 4 个模型") && ui.includes("已关闭 2 个"), "two hidden: " + ui.slice(ui.indexOf("模型选择列表"), ui.indexOf("模型选择列表") + 900));
  assertClean(h, "after two toggles");
  const enableAll = findAll(h.root(), (n) => n.tag === "button" && text(n).trim() === "全部启用")[0];
  assert.ok(enableAll, "enable-all button present");
  await h.fire(enableAll, "onClick");
  await tick(10);
  assertClean(h, "after reset");
  const resetCall = h.callsTo("/models").at(-1);
  assert.deepEqual(resetCall.body, { action: "reset" });
  assert.ok(h.ui().includes("可见 4 / 4 个模型"), "reset restores all models");
  // Failure path: show error notice, leave switches as the server last reported.
  failNext = true;
  const sw = findAll(h.root(), (n) => n.props.role === "switch").find((s) => s.props["aria-label"].includes("qwen4-max"));
  await h.fire(sw, "onClick");
  await tick(10);
  assertClean(h, "after failed save");
  assert.ok(h.ui().includes("disk full"), "error notice shown: " + h.ui().slice(0, 300));
  assert.ok(h.ui().includes("可见 4 / 4 个模型"), "failed save leaves previous state");
  // All-disabled warning and bulk disable (全部关闭).
  const autoSw = findAll(h.root(), (n) => n.props.role === "switch").find((s) => s.props["aria-label"].includes(" auto"));
  // Disable the three non-auto models via 全部关闭 (which excludes auto).
  const disableAll = findAll(h.root(), (n) => n.tag === "button" && text(n).trim() === "全部关闭")[0];
  assert.ok(disableAll, "disable-all button present");
  await h.fire(disableAll, "onClick");
  await tick(10);
  assertClean(h, "after disable all");
  const bulkCall = h.callsTo("/models").at(-1);
  assert.deepEqual(bulkCall.body, { disabled: ["qwen4-max", "qwen3.8-flash", "glm-5.4"] });
  ui = h.ui();
  assert.ok(ui.includes("可见 1 / 4 个模型"), "only auto remains visible: " + ui.slice(ui.indexOf("模型选择列表"), ui.indexOf("模型选择列表") + 900));
  // Refreshing the catalog keeps hidden models hidden.
  await h.click("刷新模型目录");
  assertClean(h, "refresh with hidden models");
  assert.ok(refreshCalls === 1);
  assert.ok(h.ui().includes("可见 1 / 4 个模型"), "hidden state survives catalog refresh");
  // Overview shows visible / total once something is hidden.
  await h.click("概览");
  assertClean(h, "overview after hiding");
  assert.ok(h.ui().includes("1 / 4"), "overview shows visible/total: " + h.ui().slice(h.ui().indexOf("模型路由"), h.ui().indexOf("模型路由") + 500));
  h.dispose();
  console.log("ok: model visibility toggles, reset, bulk disable, errors and overview counts");
}

async function testEnglishVisibilityCopy() {
  const models = MODELS.map((m, i) => ({ ...m, enabled: i < 3 }));
  const h = await setup({ lang: "en-US", navLang: "en-US", handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: statusWith(models) };
    return undefined;
  } });
  await tick(8);
  await h.click("Models");
  assertClean(h, "english models tab");
  const ui = h.ui();
  assert.ok(ui.includes("Model picker"), "english visibility section title");
  assert.ok(ui.includes("3 of 4 models visible") && ui.includes("1 hidden"), "english counters: " + ui.slice(ui.indexOf("Model picker"), ui.indexOf("Model picker") + 800));
  const sw = findAll(h.root(), (n) => n.props.role === "switch").find((s) => s.props["aria-label"].includes("glm-5.4"));
  assert.equal(sw.props["aria-checked"], "false", "hidden model switch off in english UI");
  h.dispose();
  console.log("ok: english model visibility copy");
}

async function main() {
  await testModelToggles();
  await testEnglishVisibilityCopy();
  console.log("MODEL VISIBILITY CLIENT TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
