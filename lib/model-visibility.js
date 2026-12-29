/**
 * Per-model visibility preferences: models switched off here are hidden from the
 * DSH model picker (adapter.listModels) while remaining in the catalog. Stored in
 * the plugin data directory (same place as budget.json / catalog-cache.json) so
 * toggling takes effect immediately without reloading the plugin row.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const MAX_ID_LENGTH = 128;
const MAX_DISABLED = 512;

function sanitizeIds(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const value of raw) {
    if (typeof value !== "string") continue;
    const id = value.trim();
    if (!id || id.length > MAX_ID_LENGTH || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_DISABLED) break;
  }
  return out;
}

export class ModelVisibilityStore {
  #filePath;
  #logger;
  #disabled = new Set();

  constructor({ filePath, logger } = {}) {
    this.#filePath = filePath;
    this.#logger = logger;
    this.#load();
  }

  #load() {
    if (!this.#filePath) return;
    try {
      const raw = fs.readFileSync(this.#filePath, "utf8");
      const parsed = JSON.parse(raw);
      this.#disabled = new Set(sanitizeIds(parsed?.disabled));
    } catch (error) {
      if (error?.code !== "ENOENT") {
        this.#logger?.warn?.(`qwen-token-plan-allin: 模型可见性状态读取失败（按全部启用处理）：${error instanceof Error ? error.message : String(error)}`);
      }
      this.#disabled = new Set();
    }
  }

  #save() {
    if (!this.#filePath) return true;
    const tmp = `${this.#filePath}.tmp-${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
    try {
      fs.mkdirSync(path.dirname(this.#filePath), { recursive: true, mode: 0o700 });
      const payload = JSON.stringify({ version: 1, disabled: [...this.#disabled].sort() }, null, 2) + "\n";
      const fd = fs.openSync(tmp, "wx", 0o600);
      try { fs.writeFileSync(fd, payload, "utf8"); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, this.#filePath);
      try { fs.chmodSync(this.#filePath, 0o600); } catch { /* 平台不支持时忽略 */ }
      return true;
    } catch (error) {
      this.#logger?.warn?.(`qwen-token-plan-allin: 模型可见性状态写入失败：${error instanceof Error ? error.message : String(error)}`);
      try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ }
      return false;
    }
  }

  /** 当前被关闭的模型 id 列表（排序后稳定输出）。 */
  get disabled() { return [...this.#disabled].sort(); }

  isEnabled(id) { return !this.#disabled.has(String(id)); }

  /** 启用/停用一个模型；返回 { ok, id, enabled, disabled }。id 非法时 ok=false。 */
  setEnabled(id, enabled) {
    const key = typeof id === "string" ? id.trim() : "";
    if (!key || key.length > MAX_ID_LENGTH) return { ok: false, reason: "invalid-id", disabled: this.disabled };
    const previous = this.#disabled;
    const next = enabled === true;
    const updated = new Set(previous);
    if (next) updated.delete(key);
    else updated.add(key);
    this.#disabled = updated;
    const saved = this.#save();
    // A failed persist must not leave the in-memory switch flipped: the picker and
    // /status would show the model hidden until process restart even though the
    // caller was told the write failed (and disk still says enabled).
    if (!saved) this.#disabled = previous;
    return { ok: saved, id: key, enabled: this.isEnabled(key), disabled: this.disabled };
  }

  reset() {
    const previous = this.#disabled;
    this.#disabled = new Set();
    if (!this.#save()) { this.#disabled = previous; return { ok: false, disabled: this.disabled }; }
    return { ok: true, disabled: [] };
  }

  /** 批量设置（例如「全部关闭」）：只接受给出的 id 列表，去重并做长度校验。 */
  setDisabled(ids) {
    const previous = this.#disabled;
    this.#disabled = new Set(sanitizeIds(ids));
    const ok = this.#save();
    if (!ok) this.#disabled = previous;
    return { ok, disabled: this.disabled };
  }
}
