import { api } from "../api.js?v=5.1.0";
import { h, toast, dateText, empty, icon } from "../ui.js?v=5.1.0";

const mb = (b) => b == null ? "—" : (b / (1024 * 1024)).toFixed(1) + " MB";
const gb = (b) => b == null ? "—" : (b / (1024 * 1024 * 1024)).toFixed(1) + " GB";

export async function healthView(view) {
  const d = await api("/api/admin/diagnostics");
  const rows = d.database?.rows || {};
  const eng = d.engine || { mode: "knowledge_engine", external_ai: false, local_llm: false };
  const backups = d.backups || [];
  const errs = d.errors || [];

  view.append(
    h("section", { class: "neural-hero anim-item" },
      h("div", { class: "stack", style: { gap: "8px", maxWidth: "60ch" } },
        h("span", { class: "tag ok" }, `Backend v${d.backend?.version || "5.0"} · Operational`),
        h("h1", {}, "System Diagnostics & Telemetry"),
        h("p", { class: "muted" }, "Real-time inspection of SQLite integrity, Knowledge Engine corpus, speech pipeline, mailer configuration, and error logs.")),
      h("div", { class: "row wrap" },
        h("button", {
          class: "btn primary", type: "button",
          onclick: async () => { const r = await api("/api/admin/backup", { method: "POST" }); toast(`Backup created: ${r.name}`); location.reload(); },
        }, icon("download", 16), "Create SQLite Backup"))),
    h("div", { class: "bento" },
      h("div", { class: "glass span-6 stack anim-item" },
        h("div", { class: "row sp" }, h("h3", {}, "Knowledge Engine"), h("span", { class: "tag ok" }, eng.mode)),
        h("div", { class: "kv" },
          h("span", {}, "External Paid AI"), h("b", {}, eng.external_ai ? "Enabled" : "Disabled (0 external keys)"),
          h("span", {}, "Local LLM Models"), h("b", {}, eng.local_llm ? "Enabled" : "Removed cleanly"),
          h("span", {}, "Knowledge Entries"), h("b", {}, `${d.knowledge_base.entries} (${d.knowledge_base.verified_entries} verified)`),
          h("span", {}, "Covered Topics"), h("b", {}, `${d.knowledge_base.topics} topics · ${d.knowledge_base.sources} sources`))),

      h("div", { class: "glass soft span-6 stack anim-item" },
        h("div", { class: "row sp" }, h("h3", {}, "SQLite & Storage"), h("span", { class: `tag ${d.database.ok ? "ok" : "danger"}` }, d.database.ok ? "Integrity OK" : "Check Failed")),
        h("div", { class: "kv" },
          h("span", {}, "DB Size / Free Disk"), h("b", {}, `${mb(d.database.size)} · ${gb(d.storage?.disk_free)} free`),
          h("span", {}, "Users / Reports"), h("b", {}, `${rows.users || 0} users · ${rows.reports || 0} reports`),
          h("span", {}, "Chats / Messages"), h("b", {}, `${rows.chats || 0} chats · ${rows.messages || 0} messages`),
          h("span", {}, "Moods / Journal"), h("b", {}, `${rows.moods || 0} check-ins · ${rows.journal || 0} entries`))),

      h("div", { class: "glass span-6 stack anim-item" },
        h("h3", {}, "Subsystems & Speech"),
        h("div", { class: "kv" },
          h("span", {}, "Speech-to-Text"), h("b", {}, d.speech?.local_stt ? `faster-whisper (${d.speech.whisper_model})` : "Browser Speech API fallback"),
          h("span", {}, "Password Recovery Mail"), h("b", {}, `${d.mail?.mode || "dev_outbox"} (configured: ${d.mail?.configured ? "yes" : "local dev"})`),
          h("span", {}, "Data Folder Footprint"), h("b", {}, mb(d.storage?.data_folder)))),

      h("div", { class: "glass span-6 stack anim-item" },
        h("h3", {}, "Database Backups"),
        backups.length ? h("div", { class: "list" }, backups.map((b) =>
          h("div", { class: "item" }, h("b", {}, b.name), h("span", { class: "small muted" }, `${mb(b.size)} · ${dateText(b.modified)}`))))
          : empty("No backups created yet.")),

      h("div", { class: "glass span-12 stack anim-item" },
        h("div", { class: "row sp" },
          h("h3", {}, `Recorded Server Errors (${errs.length})`),
          errs.length ? h("button", { class: "btn ghost sm danger", type: "button", onclick: async () => { await api("/api/admin/errors", { method: "DELETE" }); toast("Cleared error log."); location.reload(); } }, "Clear Errors") : null),
        errs.length ? h("div", { class: "log" }, errs.map((e) =>
          h("div", {}, `${dateText(e.ts)} [${e.where_}] ${e.kind}: ${e.note}`)))
          : empty("Zero recorded errors."))));
}
