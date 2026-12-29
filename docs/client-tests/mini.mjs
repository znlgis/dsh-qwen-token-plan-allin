// Tiny DOM-free React-hooks-like runtime used only for testing client.js rendering.
export function createMiniReact() {
  const Fragment = "MINI_FRAGMENT";
  let current = null;
  let instances = new Map();
  let effectsQueue = [];
  let livePaths = new Set();
  let roots = [];
  let tree = null;
  let dirty = false;
  let flushing = false;
  let idCounter = 0;
  let renderCount = 0;
  let lastError = null;
  let maxPasses = 80;
  const listeners = new Set();

  function depsEqual(a, b) {
    if (a === undefined && b === undefined) return true;
    if (a === undefined || b === undefined) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) if (!Object.is(a[i], b[i])) return false;
    return true;
  }
  function createElement(type, config) {
    const props = Object.assign({}, config || {});
    const flat = [];
    function push(c) {
      if (Array.isArray(c)) { c.forEach(push); return; }
      if (c === null || c === undefined || typeof c === "boolean") return;
      flat.push(c);
    }
    for (let i = 2; i < arguments.length; i += 1) push(arguments[i]);
    if (flat.length > 0) props.children = flat.length === 1 ? flat[0] : flat;
    else if (config && config.children !== undefined) props.children = config.children;
    return { type, key: config && config.key !== undefined ? config.key : null, props };
  }
  function useState(initial) {
    const inst = current;
    if (!inst) throw new Error("hook outside render");
    const i = inst.cursor; inst.cursor += 1;
    if (!(i in inst.hooks)) inst.hooks[i] = typeof initial === "function" ? initial() : initial;
    const setState = function (next) {
      if (!instances.has(inst.path) || instances.get(inst.path) !== inst) return;
      const prev = inst.hooks[i];
      const value = typeof next === "function" ? next(prev) : next;
      if (Object.is(prev, value)) return;
      inst.hooks[i] = value;
      schedule();
    };
    return [inst.hooks[i], setState];
  }
  function useEffect(fn, deps) {
    const inst = current;
    const i = inst.cursor; inst.cursor += 1;
    effectsQueue.push({ inst, index: i, fn, deps });
  }
  function useRef(initial) {
    const inst = current;
    const i = inst.cursor; inst.cursor += 1;
    if (!(i in inst.hooks)) inst.hooks[i] = { current: initial };
    return inst.hooks[i];
  }
  function useMemo(fn, deps) {
    const inst = current;
    const i = inst.cursor; inst.cursor += 1;
    const rec = inst.hooks[i];
    if (rec && depsEqual(rec.deps, deps)) return rec.value;
    const value = fn();
    inst.hooks[i] = { deps, value };
    return value;
  }
  function useCallback(fn, deps) {
    return useMemo(function () { return fn; }, deps);
  }
  function useId() {
    const inst = current;
    const i = inst.cursor; inst.cursor += 1;
    if (!(i in inst.hooks)) inst.hooks[i] = ":r" + (idCounter++) + ":";
    return inst.hooks[i];
  }
  const React = { Fragment, createElement, useState, useEffect, useRef, useMemo, useCallback, useId };

  function renderChild(child, parentPath, index) {
    if (child === null || child === undefined || typeof child === "boolean") return null;
    if (Array.isArray(child)) return child.map(function (c, i) { return renderChild(c, parentPath + "/a" + index, i); }).filter(Boolean);
    if (typeof child === "string" || typeof child === "number") return { kind: "text", text: String(child) };
    const vnode = child;
    const props = vnode.props || {};
    const keyPart = vnode.key !== null && vnode.key !== undefined ? "k" + String(vnode.key) : (typeof vnode.type === "function" ? (vnode.type.name || "fn") : String(vnode.type));
    const path = parentPath + "/" + index + ":" + keyPart;
    if (vnode.type === Fragment) {
      const kids = Array.isArray(props.children) ? props.children : (props.children === undefined ? [] : [props.children]);
      return { kind: "fragment", children: kids.map(function (c, i) { return renderChild(c, path + "/f", i); }).filter(Boolean) };
    }
    if (typeof vnode.type === "function") {
      let inst = instances.get(path);
      if (!inst) { inst = { hooks: [], effects: [], cursor: 0, path }; instances.set(path, inst); }
      inst.cursor = 0;
      livePaths.add(path);
      const prev = current; current = inst;
      let out;
      try { out = vnode.type(props); } finally { current = prev; }
      return renderChild(out, path + "/o", 0);
    }
    const kids = Array.isArray(props.children) ? props.children : (props.children === undefined ? [] : [props.children]);
    const rendered = [];
    for (let i = 0; i < kids.length; i += 1) {
      const r = renderChild(kids[i], path, i);
      if (Array.isArray(r)) rendered.push(...r); else if (r) rendered.push(r);
    }
    const outProps = {};
    for (const k of Object.keys(props)) { if (k !== "children") outProps[k] = props[k]; }
    const hostNode = { kind: "host", tag: vnode.type, props: outProps, children: rendered, path };
    hostNode.contains = function (target) {
      if (!target) return false;
      if (target === hostNode) return true;
      if (target.path && hostNode.path && String(target.path).startsWith(hostNode.path + "/")) return true;
      return false;
    };
    if (outProps.ref && typeof outProps.ref === "object") { outProps.ref.current = hostNode; }
    return hostNode;
  }
  function renderRootVnode(vnode, rootPath) {
    return renderChild(vnode, rootPath, 0);
  }
  function schedule() {
    dirty = true;
    if (!flushing) flush();
  }
  function flush() {
    if (flushing) { dirty = true; return; }
    flushing = true;
    try {
      let passes = 0;
      do {
        dirty = false;
        effectsQueue = [];
        livePaths = new Set();
        renderCount += 1;
        const renderedRoots = roots.map(function (r) {
          const vnode = createElement(r.component, r.props);
          return { key: r.key, node: renderRootVnode(vnode, "root:" + r.key) };
        });
        tree = renderedRoots;
        // unmount removed instances
        for (const [p, inst] of Array.from(instances.entries())) {
          if (!livePaths.has(p)) {
            for (const eff of inst.effects) { if (eff && typeof eff.cleanup === "function") { try { eff.cleanup(); } catch (e) { lastError = e; } } }
            instances.delete(p);
          }
        }
        // run effects
        for (const item of effectsQueue) {
          const inst = item.inst;
          const prev = inst.effects[item.index];
          const shouldRun = !prev || item.deps === undefined || prev.deps === undefined || !depsEqual(prev.deps, item.deps);
          if (!shouldRun) continue;
          if (prev && typeof prev.cleanup === "function") { try { prev.cleanup(); } catch (e) { lastError = e; } }
          let cleanup = null;
          try { cleanup = item.fn(); } catch (e) { lastError = e; }
          inst.effects[item.index] = { deps: item.deps, cleanup: typeof cleanup === "function" ? cleanup : undefined };
        }
        passes += 1;
      } while (dirty && passes < maxPasses);
      if (dirty) throw new Error("mini react: render loop did not settle (possible infinite effect loop); lastError=" + (lastError && lastError.stack || lastError));
    } finally {
      flushing = false;
    }
    for (const fn of Array.from(listeners)) { try { fn(); } catch (_) {} }
  }
  function mount(key, component, props) {
    const existing = roots.findIndex(function (r) { return r.key === key; });
    const root = { key, component, props: props || {} };
    if (existing === -1) roots.push(root); else roots[existing] = root;
    dirty = true;
    flush();
  }
  function unmountAll() {
    for (const inst of instances.values()) {
      for (const eff of inst.effects) { if (eff && typeof eff.cleanup === "function") { try { eff.cleanup(); } catch (_) {} } }
    }
    instances = new Map();
    roots = [];
    tree = null;
    dirty = false;
  }
  function getTree() { return tree; }
  function getRoot(key) { const r = tree.find(function (x) { return x.key === key; }); return r ? r.node : null; }
  function getError() { return lastError; }
  function getRenderCount() { return renderCount; }
  return { React, mount, unmountAll, getTree, getRoot, getError, getRenderCount, flush };
}

// ── tree query helpers ──────────────────────────────────────────────────────────────────────
export function flatten(node, out) {
  out = out || [];
  if (!node) return out;
  if (Array.isArray(node)) { for (const n of node) flatten(n, out); return out; }
  if (node.kind === "text") { out.push(node); return out; }
  if (node.kind === "fragment") { for (const c of node.children || []) flatten(c, out); return out; }
  if (node.kind === "host") { out.push(node); for (const c of node.children || []) flatten(c, out); }
  return out;
}
export function text(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(text).join("");
  if (node.kind === "text") return node.text;
  if (node.kind === "fragment") return (node.children || []).map(text).join("");
  if (node.kind === "host") {
    const kids = (node.children || []).map(text).join("");
    if (node.tag === "input" || node.tag === "select" || node.tag === "textarea") return kids;
    return kids;
  }
  return "";
}
export function findAll(node, pred) {
  return flatten(node).filter(function (n) { return n.kind === "host" && pred(n); });
}
export function findByTag(node, tag) { return findAll(node, function (n) { return n.tag === tag; }); }
export function findButton(node, label) {
  const buttons = findAll(node, function (n) { return n.tag === "button"; });
  const exact = buttons.find(function (b) { return text(b).trim() === label; });
  if (exact) return exact;
  return buttons.find(function (b) { return text(b).includes(label) || (b.props["aria-label"] || "").includes(label); }) || null;
}
export function findButtonAll(node, label) {
  return findAll(node, function (n) { return n.tag === "button"; }).filter(function (b) { return text(b).trim() === label || text(b).includes(label); });
}
export function findById(node, id) { return findAll(node, function (n) { return n.props.id === id; })[0] || null; }
export function findSwitch(node) { return findAll(node, function (n) { return n.props.role === "switch"; }); }

export async function tick(n = 4) {
  for (let i = 0; i < n; i += 1) await new Promise(function (resolve) { setImmediate(resolve); });
}
