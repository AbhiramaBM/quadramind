import { api } from "../api.js";
import { go } from "../router.js";
import { h, dateText } from "../ui.js";

export async function historyView(view) {
  const [reports, assess, chats] = await Promise.all([api("/api/reports"), api("/api/assess"), api("/api/companion/threads")]);
  const open = assess.filter((a) => a.status !== "report");
  const sect = (t, rows, empty) => h("section", { class: "stack" }, h("h3", {}, t), rows.length ? h("div", { class: "list" }, rows) : h("p", { class: "muted small" }, empty));
  view.append(h("div", { class: "hero" }, h("h1", {}, "History")), h("div", { class: "stack lg" },
    sect("Saved reports", reports.map((r) => h("div", { class: "item" }, h("a", { class: "grow", href: "#/report/" + r.id }, h("b", {}, r.title), h("p", { class: "small muted" }, dateText(r.created))),
      h("button", { class: "btn ghost sm danger", type: "button", onclick: async () => { if (confirm("Delete this report?")) { await api("/api/reports/" + r.id, { method: "DELETE" }); go("/history"); } } }, "Delete"))), "No reports yet."),
    sect("Assessments in progress", open.map((a) => h("a", { class: "item link", href: "#/assess/" + a.id }, h("span", {}, a.entry.value.slice(0, 60)), h("span", { class: "muted small" }, `${a.answered} answered · ${dateText(a.created)}`))), "Nothing waiting."),
    sect("Companion chats", chats.map((c) => h("a", { class: "item link", href: "#/companion/" + c.id }, h("span", {}, c.title), h("span", { class: "muted small" }, dateText(c.updated) + (c.temporary ? " · not saved" : "")))), "No chats yet.")));
}
