import assert from "node:assert/strict";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }

// The console shows "剩余量 191,556.86 (95.8%) + progress bar + 重置时间".
// The plugin adopts the same remaining-percentage convention: remaining / total,
// fixed to one decimal, shown next to the remaining Credits on the overview, the
// composer badge, and the summary popover, with a progress bar in overview/popover.
const OFFICIAL_LIKE = {
  tier: {
    specCode: "pro", label: "个人版 Pro", source: "gateway",
    credits: { total: 200000, used: 2110.96, remaining: 197889.04, unit: "Credits", percentage: 1.0555 },
    resetAt: "2027-01-29T03:19:50.000Z", fetchedAt: "2026-12-29T07:20:00.000Z", error: null,
  },
};

async function testOverviewPercentAndMeter() {
  const h = await setup({ handler: () => ({ status: 200, body: baseStatus(OFFICIAL_LIKE) }) });
  await tick(8);
  assertClean(h, "overview percentage");
  const ui = h.ui();
  // 197,889.04 / 200,000 = 98.94452% -> 98.9% remaining
  const match = ui.match(/剩余\s*197,889\.04 \(98\.9%\)/);
  assert.ok(match, "overview shows remaining with (98.9%): " + ui.slice(0, 800));
  assert.ok(ui.includes("98.9%"), "percentage visible");
  // Progress bar matches the official UI and exposes accessible semantics.
  const meters = findAll(h.root(), (n) => n.props.role === "progressbar");
  assert.equal(meters.length, 1, "one quota progress bar on overview");
  const meter = meters[0];
  assert.equal(meter.props["aria-valuemin"], 0);
  assert.equal(meter.props["aria-valuemax"], 100);
  assert.equal(meter.props["aria-valuenow"], 98.9);
  assert.equal(meter.props["aria-valuetext"], "98.9%");
  assert.ok(String(meter.props.className).includes("qtpa-quota-meter"));
  assert.equal(String(meter.props.className).includes("qtpa-quota-meter-warn"), false, "healthy quota is not warning colored");
  const fill = findAll(meter, (n) => String(n.props.className || "").includes("qtpa-quota-meter-fill"))[0];
  assert.ok(fill, "progress bar fill exists");
  assert.equal(fill.props.style.width, "98.9%");
  h.dispose();
  console.log("ok: overview shows remaining percentage and a 98.9% progress bar");
}

async function testBadgeAndPopoverPercent() {
  const h = await setup({ mount: "badge", handler: () => ({ status: 200, body: baseStatus(OFFICIAL_LIKE) }) });
  await tick(8);
  assertClean(h, "badge percentage");
  assert.ok(h.ui().includes("Credits 剩余 197,889.04 (98.9%)"), "badge shows remaining percentage: " + h.ui().slice(0, 160));
  const badge = findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0];
  badge.props.onClick({ preventDefault() {} });
  await tick(8);
  const dialog = findAll(h.root(), (n) => n.props.role === "dialog")[0];
  assert.ok(dialog, "popover opens");
  const popText = text(dialog);
  assert.ok(popText.includes("197,889.04 Credits (98.9%)"), "popover remaining row includes percentage: " + popText.slice(0, 260));
  const popMeters = findAll(dialog, (n) => n.props.role === "progressbar");
  assert.equal(popMeters.length, 1, "popover has a compact progress bar");
  assert.equal(popMeters[0].props["aria-valuenow"], 98.9);
  assert.ok(String(popMeters[0].props.className).includes("qtpa-quota-meter-compact"));
  assertClean(h, "badge popover percentage");
  h.dispose();
  // English formatting uses the same one-decimal percentage.
  const h2 = await setup({ mount: "badge", lang: "en-US", navLang: "en-US", handler: () => ({ status: 200, body: baseStatus(OFFICIAL_LIKE) }) });
  await tick(8);
  assert.ok(h2.ui().includes("197,889.04 Credits left (98.9%)"), "english badge percentage: " + h2.ui().slice(0, 160));
  h2.dispose();
  console.log("ok: badge and popover show remaining percentage and meter");
}

async function testLowAndExhaustedQuotaTones() {
  // 10% remaining -> warning tone; 0% remaining -> danger tone; no NaN/undefined text.
  for (const [total, remaining, expectedPct, tone] of [
    [200000, 20000, "10.0%", "qtpa-quota-meter-warn"],
    [200000, 0, "0.0%", "qtpa-quota-meter-danger"],
    [200000, 100, "0.1%", "qtpa-quota-meter-danger"],
    [200000, 200000, "100.0%", ""],
  ]) {
    const status = baseStatus({ tier: { credits: { total, used: total - remaining, remaining, unit: "Credits" } } });
    const h = await setup({ handler: () => ({ status: 200, body: status }) });
    await tick(8);
    assertClean(h, "tone " + expectedPct);
    const meters = findAll(h.root(), (n) => n.props.role === "progressbar");
    assert.equal(meters.length, 1, "meter rendered for " + expectedPct);
    assert.ok(String(meters[0].props.className).includes(tone), "expected tone " + tone + " for " + expectedPct + ", got " + meters[0].props.className);
    assert.ok(h.ui().includes("(" + expectedPct + ")"), "percentage text " + expectedPct + " shown");
    h.dispose();
  }
  console.log("ok: low/exhausted/full quota percentages and tones");
}

async function testInvalidOrMissingQuotaData() {
  // No Credits data at all: overview shows the hint and no progress bar; badge shows tier label only.
  const h = await setup({ handler: () => ({ status: 200, body: baseStatus({ tier: { credits: null } }) }) });
  await tick(8);
  assertClean(h, "no credits data");
  assert.equal(findAll(h.root(), (n) => n.props.role === "progressbar").length, 0, "no meter without credits");
  assert.ok(h.ui().includes("暂未取得 Credits 数据"), "credits hint shown");
  assert.ok(!h.ui().includes("NaN%") && !h.ui().includes("undefined%"), "no NaN/undefined percent");
  h.dispose();
  // total <= 0 or non-finite values must not render a percent/meter.
  for (const credits of [
    { total: 0, used: 0, remaining: 0, unit: "Credits" },
    { total: -5, used: 0, remaining: 0, unit: "Credits" },
    { total: 200000, remaining: null, used: 100, unit: "Credits" },
    { total: "200000", remaining: "100000", used: 100, unit: "Credits" },
  ]) {
    const status = baseStatus({ tier: { credits } });
    const h2 = await setup({ handler: () => ({ status: 200, body: status }) });
    await tick(8);
    assertClean(h2, "invalid credits " + JSON.stringify(credits));
    assert.equal(findAll(h2.root(), (n) => n.props.role === "progressbar").length, 0, "no meter for invalid credits " + JSON.stringify(credits));
    const ui = h2.ui();
    assert.ok(!/\(\d+\.\d%\)/.test(ui), "no bogus percent suffix for " + JSON.stringify(credits) + ": " + ui.slice(0, 400));
    h2.dispose();
  }
  // remaining > total is clamped to 100% rather than overflowing the meter.
  const over = baseStatus({ tier: { credits: { total: 100, used: 0, remaining: 150, unit: "Credits" } } });
  const h3 = await setup({ handler: () => ({ status: 200, body: over }) });
  await tick(8);
  assertClean(h3, "over 100%");
  const meter = findAll(h3.root(), (n) => n.props.role === "progressbar")[0];
  assert.ok(meter, "meter present");
  assert.equal(meter.props["aria-valuenow"], 100);
  assert.ok(h3.ui().includes("(100.0%)"), "clamped to 100.0%");
  h3.dispose();
  // Badge with missing total keeps the plain remaining label and no percentage.
  const noTotalStatus = baseStatus({ tier: { credits: { remaining: 123.45, unit: "Credits" } } });
  delete noTotalStatus.tier.credits.total;
  delete noTotalStatus.tier.credits.used;
  const h4 = await setup({ mount: "badge", handler: () => ({ status: 200, body: noTotalStatus }) });
  await tick(8);
  assert.ok(h4.ui().includes("Credits 剩余 123.45"), "plain remaining label: " + h4.ui().slice(0, 120));
  assert.ok(!/\(\d+\.\d%\)/.test(h4.ui()), "no percentage when total is missing: " + h4.ui().slice(0, 120));
  h4.dispose();
  console.log("ok: missing/invalid quota data degrades gracefully without bogus percentages");
}

async function main() {
  await testOverviewPercentAndMeter();
  await testBadgeAndPopoverPercent();
  await testLowAndExhaustedQuotaTones();
  await testInvalidOrMissingQuotaData();
  console.log("QUOTA PERCENTAGE TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
