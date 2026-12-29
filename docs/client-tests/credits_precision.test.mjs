import assert from "node:assert/strict";
import { setup, baseStatus, findAll, text, tick } from "./harness.mjs";

function assertClean(h, label) { const err = h.mini.getError(); if (err) throw new Error(label + ": render error: " + (err && err.stack || err)); }

// Credits must follow the console gateway precision (two decimals), not integer rounding:
// the overview shows total/used/remaining with two decimals, the badge and popover show
// the two-decimal remaining, and the popover also shows the used amount.
async function testOverviewTwoDecimals() {
  const status = baseStatus({
    tier: { specCode: "pro", label: "个人版 Pro", source: "gateway", credits: { total: 200000, used: 2110.96, remaining: 197889.04, unit: "Credits", percentage: 1.0555 }, resetAt: "2027-01-29T03:19:50.000Z", fetchedAt: "2026-12-29T07:20:00.000Z", error: null },
  });
  const h = await setup({ handler: () => ({ status: 200, body: status }) });
  await tick(8);
  assertClean(h, "overview credits decimals");
  const ui = h.ui();
  assert.ok(ui.includes("2110.96") || ui.includes("2,110.96"), "used credits with two decimals: " + ui.slice(0, 600));
  assert.ok(ui.includes("197,889.04"), "remaining credits with two decimals");
  assert.ok(ui.includes("200,000.00"), "total credits with two decimals");
  assert.ok(!ui.includes("198,000"), "must not show the old integer-rounding remaining");
  h.dispose();
  console.log("ok: overview renders credits with two decimals");
}

async function testBadgeAndPopoverTwoDecimals() {
  const status = baseStatus({
    tier: { specCode: "pro", label: "个人版 Pro", source: "gateway", credits: { total: 200000, used: 2110.962454, remaining: 197889.04, unit: "Credits", percentage: 1.0555 }, resetAt: "2027-01-29T03:19:50.000Z", fetchedAt: "2026-12-29T07:20:00.000Z", error: null },
  });
  const h = await setup({ mount: "badge", handler: () => ({ status: 200, body: status }) });
  await tick(8);
  assertClean(h, "badge credits decimals");
  assert.ok(h.ui().includes("Credits 剩余 197,889.04"), "badge shows two-decimal remaining: " + h.ui().slice(0, 120));
  const badge = findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge"))[0];
  badge.props.onClick({ preventDefault() {} });
  await tick(8);
  const pop = findAll(h.root(), (n) => n.props.role === "dialog")[0];
  assert.ok(pop, "popover opens");
  const popText = text(pop);
  assert.ok(popText.includes("197,889.04"), "popover shows two-decimal remaining: " + popText.slice(0, 200));
  assert.ok(popText.includes("2,110.96"), "popover shows two-decimal used: " + popText.slice(0, 200));
  assertClean(h, "badge popover credits decimals");
  h.dispose();
  // English formatting keeps two decimals too
  const h2 = await setup({ mount: "badge", lang: "en-US", navLang: "en-US", handler: () => ({ status: 200, body: status }) });
  await tick(8);
  assert.ok(h2.ui().includes("197,889.04 Credits left"), "english badge with two decimals: " + h2.ui().slice(0, 120));
  h2.dispose();
  console.log("ok: badge and popover render credits with two decimals");
}

async function main() {
  await testOverviewTwoDecimals();
  await testBadgeAndPopoverTwoDecimals();
  console.log("CREDITS PRECISION TESTS PASSED");
}
main().catch((err) => { console.error(err); process.exit(1); });
