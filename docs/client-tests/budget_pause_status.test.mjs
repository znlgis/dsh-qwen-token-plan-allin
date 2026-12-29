import assert from "node:assert/strict";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }

// New status fields from the budget/pause work: per-benefit budget usage in the
// policy tab, budget/paused charge labels in the overview, and harness paused reason.
async function testPolicyBudgetUsage() {
  const status = baseStatus({
    policy: { budgets: { image_generation: 50, tts: 10000, asr: 18000, search_pro: 500, vertical_search: 500, webfetch: 5000, code_interpreter: 500 }, searchExceeded: false },
    usage: { budgets: [
      { key: "search_pro", label: "联网搜索增强", unit: "次", limit: 500, used: 123, remaining: 377, exceeded: false, source: "config" },
      { key: "tts", label: "语音合成", unit: "字符", limit: 10000, used: 10000, remaining: 0, exceeded: true, source: "config" },
    ] },
  });
  const h = await setup({ handler: () => ({ status: 200, body: status }) });
  await tick(8);
  await h.click("预算与策略");
  assertClean(h, "policy budget usage");
  const ui = h.ui();
  assert.ok(ui.includes("本周期已用 123 / 500 次"), "usage for search_pro shown: " + ui.slice(ui.indexOf("各权益月度预算"), ui.indexOf("各权益月度预算") + 1400));
  assert.ok(ui.includes("已用尽（10,000 / 10,000 字符）"), "exhausted budget notice shown: " + ui.slice(ui.indexOf("各权益月度预算"), ui.indexOf("各权益月度预算") + 1600));
  assert.ok(ui.includes("已停止该通道"), "exhausted copy mentions the channel is stopped");
  // Budget inputs still present and editable
  const inputs = h.inputs().filter((n) => String(n.props.id || "").startsWith("qtpa-budget-"));
  assert.equal(inputs.length, 7, "seven budget inputs remain");
  assert.equal(inputs.find((n) => String(n.props.id).endsWith("-search_pro")).props.value, "500");
  h.dispose();
  console.log("ok: policy tab shows per-benefit budget usage and exhausted state");
}

async function testOverviewBudgetAndPausedChargeSources() {
  const status = baseStatus({
    usage: { chargeSources: { search_pro: "budget", tts: "paused", webfetch: "equity", image_generation: "paid", code_interpreter: "credits" } },
  });
  const h = await setup({ handler: () => ({ status: 200, body: status }) });
  await tick(8);
  assertClean(h, "overview charge sources");
  const ui = h.ui();
  assert.ok(ui.includes("月度预算已用尽"), "budget charge label rendered");
  assert.ok(ui.includes("通道已暂停"), "paused charge label rendered");
  assert.ok(!ui.includes("计费来源未知"), "known charge sources do not fall back to unknown label");
  h.dispose();
  console.log("ok: overview renders budget and paused charge labels");
}

async function testHarnessPausedReasonAndEnglish() {
  const status = baseStatus({ mcp: { enabled: false, reason: "paused", keyPresent: false, toolLoading: "on-demand", servers: [] } });
  const h = await setup({ handler: () => ({ status: 200, body: status }) });
  await tick(8);
  await h.click("Harness 权益");
  assertClean(h, "harness paused reason");
  let ui = h.ui();
  assert.ok(ui.includes("已暂停（pauseHarness）"), "paused MCP reason shown: " + ui.slice(ui.indexOf("当前判定"), ui.indexOf("当前判定") + 260));
  assert.ok(ui.includes("未启用") || ui.includes("已关闭") || ui.includes("paused"), "disabled status shown");
  h.dispose();
  // English copy for the new labels
  const h2 = await setup({ handler: () => ({ status: 200, body: baseStatus({ usage: { chargeSources: { search_pro: "budget", tts: "paused" }, budgets: [{ key: "tts", label: "tts", unit: "字符", limit: 10, used: 10, remaining: 0, exceeded: true }] } }) }), lang: "en-US", navLang: "en-US" });
  await h2.click("Budget & policy");
  assertClean(h2, "english policy budget usage");
  const ui2 = h2.ui();
  assert.ok(ui2.includes("Exhausted (10 / 10 字符)") && ui2.includes("channel stopped"), "english exhausted copy: " + ui2.slice(ui2.indexOf("Monthly budgets per benefit"), ui2.indexOf("Monthly budgets per benefit") + 900));
  h2.dispose();
  console.log("ok: harness paused reason + english budget copy");
}

async function main() {
  await testPolicyBudgetUsage();
  await testOverviewBudgetAndPausedChargeSources();
  await testHarnessPausedReasonAndEnglish();
  console.log("BUDGET/PAUSE STATUS TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
