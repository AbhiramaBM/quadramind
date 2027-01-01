import { api } from "../api.js?v=5.1.0";
import { go } from "../router.js?v=5.1.0";
import { h, icon, dateText, empty, toast } from "../ui.js?v=5.1.0";

const MODES = [
  ["", "All modes"],
  ["general", "General"],
  ["stress", "Stress"],
  ["anxiety", "Anxiety"],
  ["relationship", "Relationships"],
  ["motivation", "Motivation"],
  ["academic", "Academic"],
  ["reflection", "Reflection"],
];

export async function conversationsView(view) {
  let q = "";
  let mode = "";
  const listBox = h("div", { class: "stack" });

  async function load() {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (mode) p.set("mode", mode);
    const res = await api("/api/companion/history?" + p.toString());
    const items = res.items || [];
    listBox.replaceChildren(
      items.length
        ? items.map((c) => h("div", { class: "glass row wrap sp anim-item" },
            h("div", { class: "grow stack", style: { gap: "4px" } },
              h("div", { class: "row wrap" },
                h("b", {}, c.title),
                h("span", { class: "tag" }, c.mode),
                c.last_topic ? h("span", { class: "tag gen" }, c.last_topic) : null,
                c.temporary ? h("span", { class: "tag warn" }, "Unsaved") : null),
              c.preview ? h("p", { class: "small muted" }, c.preview + "...") : null,
              h("span", { class: "tiny muted" }, `${c.message_count} messages · Updated ${dateText(c.updated)}`)),
            h("div", { class: "row" },
              h("a", { class: "btn primary sm", href: "#/companion/" + c.id }, "Open"),
              h("button", {
                class: "btn ghost sm danger", type: "button", "aria-label": "Delete",
                onclick: async () => {
                  if (confirm("Delete this conversation?")) {
                    await api(`/api/companion/threads/${c.id}`, { method: "DELETE" });
                    toast("Deleted.");
                    load();
                  }
                },
              }, icon("trash", 15)))))
        : empty(q || mode ? "No conversations match that filter." : "No conversations yet. Start a dialogue with QuadraMinds Companion."));
  }

  const search = h("input", { class: "input", type: "search", placeholder: "Search across titles and message content...", "aria-label": "Search conversation history" });
  search.addEventListener("keydown", (e) => { if (e.key === "Enter") { q = search.value.trim(); load(); } });
  const modeSel = h("select", { class: "input", style: { width: "auto" }, onchange: (e) => { mode = e.target.value; load(); } },
    MODES.map(([v, l]) => h("option", { value: v }, l)));

  view.append(
    h("div", { class: "row sp wrap", style: { marginBottom: "18px" } },
      h("div", { class: "stack", style: { gap: "4px" } },
        h("h1", {}, "Conversation History"),
        h("p", { class: "muted" }, "Browse, search, and resume past sessions with QuadraMinds Companion.")),
      h("button", {
        class: "btn primary", type: "button",
        onclick: async () => { const t = await api("/api/companion/threads", { method: "POST", body: { mode: "general" } }); go("/companion/" + t.id); },
      }, icon("plus", 16), "New Conversation")),
    h("div", { class: "glass row wrap", style: { marginBottom: "18px" } },
      h("div", { class: "grow" }, search),
      modeSel,
      h("button", { class: "btn", type: "button", onclick: () => { q = search.value.trim(); load(); } }, icon("search", 16), "Search")),
    listBox);
  await load();
}
