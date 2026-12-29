#!/usr/bin/env node
// Runs every DOM-free client self-test for @dsh-gis/dsh-qwen-token-plan-allin.
// Usage: node docs/client-tests/run.mjs   (from the package root)
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const suites = ["apply.test.mjs", "render_basic.test.mjs", "actions_cred.test.mjs", "actions_misc.test.mjs", "actions_voice_diag_badge.test.mjs", "badge_provider.test.mjs", "badge_summary_equities.test.mjs", "edge.test.mjs", "budget_pause_status.test.mjs", "credits_precision.test.mjs", "models_visibility.test.mjs", "i18n_parity.test.mjs", "a11y_redaction.test.mjs", "robustness_state.test.mjs"];
let failed = 0;
for (const suite of suites) {
  process.stdout.write("── " + suite + " ... ");
  const res = spawnSync(process.execPath, [path.join(here, suite), root], { cwd: root, encoding: "utf8" });
  if (res.status === 0) { process.stdout.write("PASS\n"); if (res.stdout.trim()) process.stdout.write(res.stdout.replace(/^/gm, "   ")); }
  else { failed += 1; process.stdout.write("FAIL\n"); process.stdout.write(res.stdout || ""); process.stderr.write(res.stderr || ""); process.stderr.write(res.error ? String(res.error) + "\n" : ""); }
}
if (failed) { console.error("\n" + failed + " client test suite(s) failed"); process.exit(1); }
console.log("\nAll " + suites.length + " client test suites passed.");
