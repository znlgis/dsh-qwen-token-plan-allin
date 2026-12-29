import assert from "node:assert/strict";
import { setup, baseStatus, findAll } from "./harness.mjs";

function hasBadge(h) { return findAll(h.root(), (n) => n.tag === "button" && String(n.props.className || "").includes("qtpa-badge")).length > 0; }
function makeDirectory(initial) {
  let snap = { current: initial ? { provider: initial, model: "m", reasoningEffort: "high" } : null, routable: true, groups: [], failures: [], status: "ready", pending: null, error: null };
  const subs = new Set();
  return {
    set(provider) { snap = { ...snap, current: provider ? { provider, model: "m" } : null }; for (const fn of [...subs]) fn(); },
    store: {
      getSnapshot() { return snap; },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
      set(next) { snap = next; for (const fn of [...subs]) fn(); },
    },
  };
}
function makeModelDirectories(dir) { return { directoryFor(id) { return id === "sess-1" ? dir : undefined; } }; }

// 1) Selected model belongs to this plugin -> badge visible.
{
  const dir = makeDirectory("qwen-token-plan-allin");
  const h = await setup({ mount: "badge", badgeProps: { sessionId: "sess-1" }, modelDirectories: makeModelDirectories(dir) });
  assert.equal(hasBadge(h), true, "badge must show when qwen-token-plan-allin is selected");
  h.dispose();
}
// 2) Another provider selected -> badge hidden; then switching to this plugin shows it.
{
  const dir = makeDirectory("deepseek-official");
  const h = await setup({ mount: "badge", badgeProps: { sessionId: "sess-1" }, modelDirectories: makeModelDirectories(dir) });
  assert.equal(hasBadge(h), false, "badge must hide while another provider is selected");
  dir.set("qwen-token-plan-allin");
  await h.tick(8);
  assert.equal(hasBadge(h), true, "badge must appear after switching to qwen-token-plan-allin");
  dir.set("glm-provider");
  await h.tick(8);
  assert.equal(hasBadge(h), false, "badge must hide again after switching away");
  h.dispose();
}
// 3) No selected model yet -> hidden.
{
  const dir = makeDirectory(null);
  const h = await setup({ mount: "badge", badgeProps: { sessionId: "sess-1" }, modelDirectories: makeModelDirectories(dir) });
  assert.equal(hasBadge(h), false, "badge must hide when no model is selected");
  h.dispose();
}
// 4) Durable projection fallback when modelDirectories is unavailable -> hidden for other providers.
{
  const h = await setup({ mount: "badge", badgeProps: { sessionId: "sess-2", useProjection(key, selector) { if (key === "modelSelection") return selector({ next: { provider: "qwen-token-plan-allin", model: "qwen4-max" } }); return undefined; } } });
  assert.equal(hasBadge(h), true, "projection fallback should show the badge for this provider");
  h.dispose();
}
console.log("ok: badge is gated on the selected provider (visible only for qwen-token-plan-allin)");
