import { api } from "../api.js";
import { h, toast, dateText, empty } from "../ui.js";

const size = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + " GB" : n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB");

export async function healthView(view) {
  const d = await api("/api/admin/diagnostics");
  const dot = (ok) => h("span", { class: "dot " + (ok ? "ok" : "bad"), "aria-hidden": "true" });
  const row = (k, v) => [h("dt", {}, k), h("dd", {}, v)];

  view.append(
    h("div", { class: "hero" }, h("h1", {}, "System Health & Administration"), h("p", { class: "muted" }, "Administrator diagnostics only. Never displays anyone's chats, journal, or reports.")),
    h("div", { class: "stack lg" },
      h("div", { class: "grid2" },
        h("div", { class: "card stack" }, h("h3", {}, "Services"), h("dl", { class: "kv" },
          ...row("Backend", h("span", {}, dot(true), `running, version ${d.backend.version}`)),
          ...row("Database", h("span", {}, dot(d.database.ok), d.database.ok ? `healthy, ${size(d.database.size)}` : "problem: " + d.database.detail)),
          ...row("Psychology KB", h("span", {}, dot(d.knowledge_base.entries > 0), `${d.knowledge_base.entries} entries (${d.knowledge_base.verified_entries} verified) across ${d.knowledge_base.topics} topics`)),
          ...row("Response Engine", h("span", {}, dot(true), d.llm.configured ? `Hosted adapter (${d.llm.provider}: ${d.llm.model})` : "Retrieval-only mode (BM25 + TF-IDF)")),
          ...row("Email / Recovery", h("span", {}, dot(d.mail.mode === "dev_outbox" || d.mail.smtp_configured), d.mail.mode === "dev_outbox" ? "Local dev outbox (QM_MAIL_MODE=dev_outbox)" : (d.mail.smtp_configured ? "SMTP configured" : "SMTP missing host"))),
          ...row("Speech to text", h("span", {}, dot(d.speech.local_stt), d.speech.local_stt ? `local faster-whisper (${d.speech.whisper_model})` : "not installed (browser fallback)")))),
        h("div", { class: "card stack" }, h("h3", {}, "Storage & Row Counts"), h("dl", { class: "kv" },
          ...row("Data folder", size(d.storage.data_folder)),
          ...row("Free disk space", size(d.storage.disk_free)),
          ...Object.entries(d.database.rows).flatMap(([k, v]) => row(k, String(v)))),
          h("p", { class: "tiny muted" }, "Row counts only."))),
      h("div", { class: "card stack" },
        h("div", { class: "row sp wrap" },
          h("h3", {}, "Psychology Knowledge Management"),
          h("a", { class: "btn primary sm", href: "#/knowledge" }, "Manage Knowledge Base")),
        h("p", { class: "small muted" }, `${d.knowledge_base.sources} tracked sources in registry. Add, edit, bulk-import, or verify citations from the Psychology KB page.`)),
      h("div", { class: "card stack" },
        h("div", { class: "row sp wrap" },
          h("h3", {}, "Backups"),
          h("button", { class: "btn", type: "button", onclick: async () => { await api("/api/admin/backup", { method: "POST" }); toast("Backup created."); location.reload(); } }, "Back up now")),
        h("p", { class: "small muted" }, "Automatic daily backups keep the last 10 copies in data/backups. Restore via scripts/restore_backup.py."),
        d.backups.length ? h("div", { class: "list" }, d.backups.map((b) => h("div", { class: "item" }, h("span", { class: "grow" }, b.name), h("span", { class: "muted small" }, `${size(b.size)} · ${dateText(b.created)}`)))) : empty("No backups yet.")),
      h("div", { class: "card stack" },
        h("div", { class: "row sp wrap" },
          h("h3", {}, "Recent application errors"),
          d.errors.length ? h("button", { class: "btn ghost sm", type: "button", onclick: async () => { await api("/api/admin/errors", { method: "DELETE" }); location.reload(); } }, "Clear") : null),
        d.errors.length ? h("div", { class: "list" }, d.errors.map((e) => h("div", { class: "item" }, h("span", { class: "tag" }, e.kind), h("span", { class: "grow small" }, e.where_ + (e.note ? ": " + e.note : "")), h("span", { class: "muted small" }, dateText(e.ts))))) : empty("No errors recorded."),
        h("p", { class: "tiny muted" }, "Only the error type and route are stored, never user content."))));
}
