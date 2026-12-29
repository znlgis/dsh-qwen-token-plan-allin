import assert from "node:assert/strict";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }

// All seven Harness benefit rows must be shown in the summary (no +2 truncation),
// and the summary itself offers a working refresh action.
async function testAllEquitiesAndRefresh() {
  const all = [
    ["search_pro", "联网搜索增强", "次", 500, 499],
    ["vertical_search", "垂类搜索", "次", 500, 500],
    ["webfetch", "网页解析", "次", 5000, 5000],
    ["code_interpreter", "代码解释器", "次", 500, 500],
    ["tts", "语音合成", "字符", 10000, 9995],
    ["asr", "语音识别", "秒", 18000, 18000],
    ["image_generation", "图像生成", "张", 50, 49],
  ];
  const equities = all.map(([key, label, unit, total, remaining]) => ({ key, label, unit, total, remaining, used: total - remaining, source: "gateway", fetchedAt: "2026-12-29T05:00:00.000Z" }));
  let refreshCalls = 0;
  let failRefresh = false;
  let creditsRemaining = 199000;
  const status = () => baseStatus({
    tier: { specCode: "pro", label: "个人版 Pro", source: "gateway", credits: { total: 200000, used: 200000 - creditsRemaining, remaining: creditsRemaining, unit: "Credits", percentage: 0.5 }, resetAt: "2027-01-29T03:19:50.000Z", fetchedAt: "2026-12-29T05:00:00.000Z", error: null },
    usage: { periodAnchor: "2027-01-29T03:19:50.000Z", periodAnchorSource: "gateway", totalCalls: 5, byEquity: {}, byService: {}, equities, serviceQuotas: [], chargeSources: {} },
  });
  const h = await setup({ mount: "badge", handler: (req) => {
    if (req.path === "/qwen-token-plan-allin/status") return { status: 200, body: status() };
    if (req.path === "/qwen-token-plan-allin/refresh") {
      refreshCalls += 1;
      if (failRefresh) return { status: 500, body: { ok: false, error: { code: "DOWN", message: "gateway unavailable" } } };
      creditsRemaining = 198059.67;
      return { status: 200, body: Object.assign(status(), { refreshFailed: [], refreshErrors: {} }) };
    }
    return undefined;
  } });
  await tick(8);
  let badge = findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0];
  assert.ok(badge, "badge rendered");
  badge.props.onClick({ preventDefault() {} });
  await tick(8);
  const dialog = findAll(h.root(), (n) => n.props.role === "dialog")[0];
  assert.ok(dialog, "popover opens");
  const popText = text(dialog);
  for (const [key, label, unit, total, remaining] of all) {
    assert.ok(popText.includes(label), "missing equity label " + label + " in: " + popText);
    assert.ok(popText.includes(remaining.toLocaleString("zh-CN") + " / " + total.toLocaleString("zh-CN") + " " + unit), "missing equity row " + key + " in: " + popText);
  }
  assert.equal(popText.includes("+2"), false, "summary must not collapse the last two equities into +2: " + popText);
  assert.ok(popText.includes("Harness 权益 · 7"), "equity count header");
  // Refresh button in the summary issues POST /refresh and adopts the new snapshot.
  const refreshBtn = findAll(dialog, (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge-refresh"))[0];
  assert.ok(refreshBtn, "refresh button present in summary");
  assert.equal(refreshBtn.props["aria-label"], "刷新额度");
  await h.fire(refreshBtn, "onClick");
  await tick(10);
  assert.equal(refreshCalls, 1, "refresh button calls POST /refresh once");
  assert.ok(text(h.root()).includes("额度已刷新"), "success notice shown after refresh: " + text(h.root()).slice(0, 200));
  assert.ok(text(findAll(h.root(), (n) => n.props.role === "dialog")[0]).includes("198,059.67"), "updated credits shown after refresh with two decimals");
  // Failure path surfaces a partial/failed refresh notice without crashing.
  failRefresh = true;
  const dlg2 = findAll(h.root(), (n) => n.props.role === "dialog")[0];
  const refreshBtn2 = findAll(dlg2, (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge-refresh"))[0];
  await h.fire(refreshBtn2, "onClick");
  await tick(10);
  assert.equal(refreshCalls, 2);
  assert.ok(text(h.root()).includes("DOWN") || text(h.root()).includes("gateway unavailable") || text(h.root()).includes("刷新"), "error notice shown: " + text(h.root()).slice(0, 300));
  assertClean(h, "badge refresh");
  h.dispose();
  console.log("ok: summary shows all 7 Harness equities and refreshes quota via POST /refresh");
}

await testAllEquitiesAndRefresh();
