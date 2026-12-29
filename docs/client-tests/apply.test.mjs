import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve(process.argv[2] || path.resolve("."));
const src = fs.readFileSync(path.join(root, "client.js"), "utf8");
const PACKAGE = "@dsh-gis/dsh-qwen-token-plan-allin";

function makeSandbox() {
  const styles = [];
  const doc = {
    documentElement: { lang: "zh-CN" },
    head: { appendChild(node) { styles.push(node); node.parentNode = this; }, removeChild(node) { const i = styles.indexOf(node); if (i >= 0) styles.splice(i, 1); } },
    createElement(tag) { return { tagName: String(tag).toUpperCase(), dataset: {}, style: {}, children: [], parentNode: null }; },
    querySelector() { return null; },
    addEventListener() {}, removeEventListener() {},
  };
  let loaded = null;
  const win = { __ModuleLoader__: { load(entry) { loaded = entry; } } };
  return { doc, win, styles, getLoaded: () => loaded };
}

const reactCalls = [];
const fakeReact = {
  Fragment: "FRAGMENT",
  createElement(type, props, ...children) { return { type, props: props || {}, children }; },
  useState(v) { return [typeof v === "function" ? v() : v, () => {}]; },
  useEffect() {}, useRef(v) { return { current: v }; }, useMemo(fn) { return fn(); }, useCallback(fn) { return fn; },
};
function fakeRequire(name) { reactCalls.push(name); if (name === "react") return fakeReact; throw new Error("unexpected require " + name); }

function makeSlots() {
  const seatWaiters = new Map();
  const registrations = [];
  const slotDeclared = new Set(["plugins.bundle.config"]);
  function runInjectors(name) {
    for (const w of seatWaiters.get(name) || []) {
      if (w.active || w.disposed) continue;
      w.active = true;
      try { w.dispose = w.cb(); } catch (e) { w.error = e; w.active = false; }
    }
  }
  const slots = {
    inject(name, cb) {
      const w = { name, cb, active: false, dispose: null, disposed: false };
      if (!seatWaiters.has(name)) seatWaiters.set(name, []);
      seatWaiters.get(name).push(w);
      if (slotDeclared.has(name)) runInjectors(name);
      return () => { w.disposed = true; w.active = false; if (typeof w.dispose === "function") w.dispose(); };
    },
    register(options, component) {
      const reg = { options, component, live: true };
      registrations.push(reg);
      return () => { if (reg.live) { reg.live = false; } };
    },
  };
  function declare(name) {
    slotDeclared.add(name);
    runInjectors(name);
  }
  function collapse(name) {
    slotDeclared.delete(name);
    for (const w of seatWaiters.get(name) || []) { if (w.disposed) continue; if (typeof w.dispose === "function") { try { w.dispose(); } catch (_) {} } w.active = false; w.dispose = null; }
  }
  return { slots, registrations, declare, collapse, seatWaiters };
}

function makeCtx(slots, { withSlots = true } = {}) {
  const effects = [];
  const warnings = [];
  const ctx = {
    effect(fn, label) { const cleanup = fn(); effects.push({ cleanup, label }); return () => { if (typeof cleanup === "function") cleanup(); }; },
    get(name) { if (name === "slots") { if (!withSlots) return undefined; return slots; } return undefined; },
    logger: { warn(err) { warnings.push(String(err && err.message || err)); } },
  };
  return { ctx, effects, warnings, disposeAll() { for (const e of effects) { if (typeof e.cleanup === "function") { try { e.cleanup(); } catch (_) {} } } } };
}

const sb = makeSandbox();
const run = new Function("window", "document", "navigator", "fetch", "AbortController", "setTimeout", "clearTimeout", src);
run(sb.win, sb.doc, { language: "zh-CN" }, async () => ({ ok: true, status: 200, text: async () => "{}" }), AbortController, setTimeout, clearTimeout);
const entry = sb.getLoaded();
assert.ok(entry, "module registered");
assert.equal(entry.id, PACKAGE);
assert.equal(typeof entry.factory, "function");
const mod = entry.factory(fakeRequire);
assert.deepEqual(mod.inject, ["slots"]);
assert.equal(typeof mod.apply, "function");
assert.ok(reactCalls.every(n => n === "react"), "only react is required: " + reactCalls.join(","));

// 1) full apply with slot declaration order dock -> left -> right
const { slots, registrations, declare, collapse } = makeSlots();
const c = makeCtx(slots);
mod.apply(c.ctx);
assert.equal(sb.styles.length, 1, "style injected");
assert.equal(sb.styles[0].dataset.plugin, PACKAGE);
assert.equal(sb.styles[0].dataset.pluginCss, "dsh-qwen-token-plan-allin.css");
assert.ok(sb.styles[0].textContent.includes(".qtpa-panel"));
assert.ok(sb.styles[0].textContent.includes("var(--dsw-alias-"));
assert.ok(c.effects.length >= 5, "all registrations are inside ctx.effect: " + c.effects.length);
const bundleReg = registrations.find(r => r.options.name === "plugins.bundle.config");
assert.ok(bundleReg, "bundle config registered");
assert.equal(bundleReg.options.key, PACKAGE);
assert.equal(typeof bundleReg.component, "function");
assert.equal(registrations.filter(r => r.options.name === "plugins.bundle.config").length, 1);
declare("conversation.input.dock");
let badge = registrations.filter(r => r.options.id === "qwen-token-plan-allin");
assert.equal(badge.length, 1);
assert.equal(badge[0].options.name, "conversation.input.dock");
assert.equal(badge[0].options.order, 42);
assert.equal(badge[0].live, true);
declare("conversation.input.left");
assert.equal(badge[0].live, false, "dock released when left arrives");
badge = registrations.filter(r => r.options.id === "qwen-token-plan-allin" && r.live);
assert.equal(badge.length, 1);
assert.equal(badge[0].options.name, "conversation.input.left");
assert.equal(badge[0].options.order, 42);
declare("conversation.input.right");
assert.equal(badge[0].live, false, "left released when right arrives");
badge = registrations.filter(r => r.options.id === "qwen-token-plan-allin" && r.live);
assert.equal(badge.length, 1);
assert.equal(badge[0].options.name, "conversation.input.right");
assert.equal(badge[0].options.order, 41);
assert.equal(registrations.filter(r => r.options.id === "qwen-token-plan-allin").length, 3, "one registration per seat attempt");
collapse("conversation.input.right");
assert.equal(registrations.filter(r => r.options.id === "qwen-token-plan-allin" && r.live).length, 0);
collapse("conversation.input.left");
declare("conversation.input.left");
badge = registrations.filter(r => r.options.id === "qwen-token-plan-allin" && r.live);
assert.equal(badge.length, 1);
assert.equal(badge[0].options.name, "conversation.input.left");
c.disposeAll();
assert.equal(sb.styles.length, 0, "style removed by ctx.effect cleanup");

// 2) no slots service
const c2 = makeCtx(null, { withSlots: false });
mod.apply(c2.ctx);
assert.ok(c2.warnings.some(w => w.includes("slots service unavailable")));
assert.equal(sb.styles.length, 1);
c2.disposeAll();
assert.equal(sb.styles.length, 0);

// 3) eager registration failure on the preferred seat must not break the panel or fallback seats
const { slots: slots3, registrations: regs3, declare: declare3 } = makeSlots();
const origRegister = slots3.register;
let failRight = true;
slots3.register = (opts, comp) => { if (opts.name === "conversation.input.right" && failRight) { failRight = false; throw new Error("boom"); } return origRegister(opts, comp); };
const c3 = makeCtx(slots3);
declare3("conversation.input.right");
mod.apply(c3.ctx);
assert.ok(c3.warnings.some(w => w.includes("seat conversation.input.right mount failed")), "warning: " + JSON.stringify(c3.warnings));
assert.ok(regs3.some(r => r.options.key === PACKAGE), "panel still registered after a seat failure");
assert.equal(regs3.filter(r => r.options.id === "qwen-token-plan-allin" && r.live).length, 0, "failed seat has no live badge");
c3.disposeAll();

// 4) summary view + language detection (document lang wins over navigator.language)
function textOf(node) { if (node === null || node === undefined) return ""; if (typeof node === "string" || typeof node === "number") return String(node); if (Array.isArray(node)) return node.map(textOf).join(""); if (typeof node === "object" && typeof node.type === "function") { return textOf(node.type(Object.assign({}, node.props, { children: node.children }))); } if (node.props) { const ch = node.props.children !== undefined ? node.props.children : node.children; return textOf(ch); } return ""; }
function makeMod(docLang, navLang) {
  const sbx = makeSandbox();
  sbx.doc.documentElement.lang = docLang;
  const loaded = [];
  sbx.win.__ModuleLoader__.load = (e) => loaded.push(e);
  const r = new Function("window", "document", "navigator", "fetch", "AbortController", "setTimeout", "clearTimeout", src);
  r(sbx.win, sbx.doc, { language: navLang }, async () => ({ ok: true, status: 200, text: async () => "{}" }), AbortController, setTimeout, clearTimeout);
  return loaded[0].factory(fakeRequire);
}
const modEn = makeMod("en", "zh-CN");
const { slots: s4, registrations: r4 } = makeSlots();
const c4 = makeCtx(s4);
modEn.apply(c4.ctx);
const summaryEn = textOf(r4.find(r => r.options.name === "plugins.bundle.config").component({ view: "summary" }));
assert.ok(summaryEn.includes("Manage Qwen Token Plan"), "english summary: " + summaryEn);
const modZh = makeMod("zh-CN", "en-US");
const { slots: s5, registrations: r5 } = makeSlots();
const c5 = makeCtx(s5);
modZh.apply(c5.ctx);
const summaryZh = textOf(r5.find(r => r.options.name === "plugins.bundle.config").component({ view: "summary" }));
assert.ok(summaryZh.includes("管理千问 Token Plan"), "chinese summary: " + summaryZh);
// ctx.locale.getLocale().active takes precedence over DOM lang
const sb6 = makeSandbox();
const loaded6 = [];
sb6.win.__ModuleLoader__.load = (e) => loaded6.push(e);
const r6 = new Function("window", "document", "navigator", "fetch", "AbortController", "setTimeout", "clearTimeout", src);
r6(sb6.win, sb6.doc, { language: "zh-CN" }, async () => ({ ok: true, status: 200, text: async () => "{}" }), AbortController, setTimeout, clearTimeout);
const mod6 = loaded6[0].factory(fakeRequire);
const { slots: s6, registrations: r6regs } = makeSlots();
const c6 = makeCtx(s6);
c6.ctx.locale = { getLocale() { return { active: "en" }; } };
mod6.apply(c6.ctx);
const summary6 = textOf(r6regs.find(r => r.options.name === "plugins.bundle.config").component({ view: "summary" }));
assert.ok(summary6.includes("Manage Qwen Token Plan"), "ctx.locale should override DOM lang: " + summary6);
console.log("APPLY TESTS PASSED");
