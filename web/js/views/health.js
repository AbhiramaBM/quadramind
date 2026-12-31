import { api } from "../api.js";
import { h, toast, dateText, empty } from "../ui.js";
import { refreshStatus } from "../app.js";

const size = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + " GB" : n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB");

export async function healthView(view) {
  const d = await api("/api/admin/diagnostics");
  const dot = (ok) => h("span", { class: "dot " + (ok ? "ok" : "bad"), "aria-hidden": "true" });
  const row = (k, v) => [h("dt", {}, k), h("dd", {}, v)];
  const models = h("select", { class: "input", style: { width: "auto" }, "aria-label": "Model" }, (d.ai.installed.length ? d.ai.installed : [d.ai.model]).map((m) => h("option", { value: m, selected: m === d.ai.model || m === d.ai.model + ":latest" }, m)));
  const timeout = h("input", { class: "input", type: "number", min: 10, max: 1800, value: d.ai.timeout, style: { width: "110px" }, "aria-label": "Timeout in seconds" });
  view.append(h("div", { class: "hero" }, h("h1", {}, "System Health"), h("p", { class: "muted" }, "Only the person who runs this computer can see this page. It never shows anyone's messages, journal or reports.")),
    h("div", { class: "stack lg" },
      h("div", { class: "grid2" },
        h("div", { class: "card stack" }, h("h3", {}, "Services"), h("dl", { class: "kv" },
          ...row("Backend", h("span", {}, dot(true), `running, version ${d.backend.version}`)),
          ...row("Database", h("span", {}, dot(d.database.ok), d.database.ok ? `healthy, ${size(d.database.size)}` : "problem: " + d.database.detail)),
          ...row("Ollama", h("span", {}, dot(d.ai.up), d.ai.up ? "connected" : "not reachable")),
          ...row("Selected model", h("span", {}, dot(d.ai.model_ready), `${d.ai.model} ${d.ai.model_ready ? "(available)" : "(not downloaded)"}`)),
          ...row("Speech to text", h("span", {}, dot(d.speech.local_stt), d.speech.local_stt ? `local faster-whisper, model ${d.speech.whisper_model}` : "not installed (browser fallback)")))),
        h("div", { class: "card stack" }, h("h3", {}, "Storage"), h("dl", { class: "kv" },
          ...row("Data folder", size(d.storage.data_folder)), ...row("Free disk space", size(d.storage.disk_free)),
          ...Object.entries(d.database.rows).flatMap(([k, v]) => row(k, String(v)))), h("p", { class: "tiny muted" }, "Row counts only."))),
      h("div", { class: "card stack" }, h("h3", {}, "AI model"),
        h("p", { class: "small muted" }, d.ai.up ? "Pick any model you have already downloaded with ollama pull. A smaller model is faster on a low-spec computer." : "Start Ollama to see the installed models."),
        h("div", { class: "row wrap" }, models, h("label", { class: "small" }, "Timeout (s) ", timeout), h("button", { class: "btn primary", type: "button", disabled: !d.ai.up, onclick: async () => {
          try { await api("/api/admin/model", { method: "PUT", body: { model: models.value, timeout: Number(timeout.value) } }); await refreshStatus(); toast("Model saved."); location.reload(); } catch (e) { toast(e.message); } } }, "Use this model"))),
      h("div", { class: "card stack" }, h("div", { class: "row sp wrap" }, h("h3", {}, "Backups"), h("button", { class: "btn", type: "button", onclick: async () => { await api("/api/admin/backup", { method: "POST" }); toast("Backup created."); location.reload(); } }, "Back up now")),
        h("p", { class: "small muted" }, "A copy is also made automatically when the server starts, at most once a day. The last 10 are kept in data/backups. To restore one, stop the server and run scripts/restore_backup.py."),
        d.backups.length ? h("div", { class: "list" }, d.backups.map((b) => h("div", { class: "item" }, h("span", { class: "grow" }, b.name), h("span", { class: "muted small" }, `${size(b.size)} · ${dateText(b.created)}`)))) : empty("No backups yet.")),
      h("div", { class: "card stack" }, h("div", { class: "row sp wrap" }, h("h3", {}, "Recent application errors"), d.errors.length ? h("button", { class: "btn ghost sm", type: "button", onclick: async () => { await api("/api/admin/errors", { method: "DELETE" }); location.reload(); } }, "Clear") : null),
        d.errors.length ? h("div", { class: "list" }, d.errors.map((e) => h("div", { class: "item" }, h("span", { class: "tag" }, e.kind), h("span", { class: "grow small" }, e.where_ + (e.note ? ": " + e.note : "")), h("span", { class: "muted small" }, dateText(e.ts))))) : empty("No errors recorded."),
        h("p", { class: "tiny muted" }, "Only the kind of error and where it happened is stored, never what anyone wrote."))));
}
