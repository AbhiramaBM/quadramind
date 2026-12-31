import { api } from "../api.js";
import { go } from "../router.js";
import { h, icon, dateText, empty, lineChart, toast } from "../ui.js";

const HELP = { not_indicated: "", consider: "Consider talking to someone", recommended: "Professional support recommended" };

export async function assessmentsView(view) {
  const [reports, open] = await Promise.all([api("/api/reports?limit=100"), api("/api/assess")]);
  const pending = open.filter((a) => a.status !== "report");
  const ids = [...new Set(reports.flatMap((r) => r.scores.map((s) => s.id)))];
  const series = ids.map((id, i) => {
    const pts = [...reports].reverse().filter((r) => r.scores.some((s) => s.id === id));
    return { id, pts, name: pts[0].scores.find((s) => s.id === id).name };
  }).filter((s) => s.pts.length >= 2);
  view.append(h("div", { class: "hero" }, h("h1", {}, "Assessment History"), h("p", { class: "muted" }, "Everything you have started or finished, newest first.")),
    h("div", { class: "stack lg" },
      pending.length ? h("div", { class: "stack" }, h("h3", {}, "Not finished yet"), h("div", { class: "list" }, pending.map((a) => h("div", { class: "item" },
        h("a", { class: "grow", href: "#/assess/" + a.id, style: { color: "inherit", textDecoration: "none" } }, h("b", {}, a.entry.value.slice(0, 70)), h("p", { class: "small muted" }, `${a.answered} answered · started ${dateText(a.created)}`)),
        h("a", { class: "btn sm", href: "#/assess/" + a.id }, "Continue"),
        h("button", { class: "btn ghost sm danger", type: "button", "aria-label": "Discard", onclick: async () => { if (confirm("Discard this unfinished assessment?")) { await api("/api/assess/" + a.id, { method: "DELETE" }); location.reload(); } } }, icon("trash", 16)))))) : null,
      series.map((s) => h("div", { class: "card stack" }, h("h3", {}, `${s.name} over time`), lineChart(s.pts.map((r) => dateText(r.created)), [{ name: `${s.name} total`, color: "var(--accent)", values: s.pts.map((r) => r.scores.find((x) => x.id === s.id).total) }], { title: s.name }),
        h("p", { class: "tiny muted" }, "Each point is a score you gave on that day. Differences between them are not a measure of clinical change."))),
      h("div", { class: "stack" }, h("h3", {}, "Completed"), reports.length ? h("div", { class: "list" }, reports.map((r) => h("a", { class: "item link", href: "#/report/" + r.id },
        h("div", { class: "grow" }, h("b", {}, r.concern.slice(0, 70)), h("p", { class: "small muted" }, `${dateText(r.created)}${r.category ? " · " + r.category : ""}${r.scores.length ? " · " + r.scores.map((s) => `${s.name} ${s.total}/${s.max}`).join(", ") : ""}`)),
        HELP[r.help] ? h("span", { class: "tag" }, HELP[r.help]) : null))) : empty("No completed assessments yet. They appear here once you finish one with report saving on.")),
      h("div", {}, h("a", { class: "btn primary", href: "#/assess" }, "Start a new assessment"))));
}

export async function reportsView(view) {
  const reports = await api("/api/reports?limit=100");
  const picked = new Set();
  const cmp = h("button", { class: "btn", type: "button", disabled: true, onclick: () => { const [a, b] = [...picked]; go(`/compare/${a}/${b}`); } }, icon("scale", 16), "Compare the two selected");
  view.append(h("div", { class: "hero" }, h("h1", {}, "Saved Reports"), h("p", { class: "muted" }, "Open, print, download, compare or delete your reports. Tick two to compare them.")),
    h("div", { class: "stack lg" }, reports.length ? [h("div", { class: "row wrap" }, cmp), h("div", { class: "list" }, reports.map((r) => {
      const box = h("input", { type: "checkbox", "aria-label": "Select for comparison", onchange: (e) => { e.target.checked ? picked.add(r.id) : picked.delete(r.id); if (picked.size > 2) { const first = [...picked][0]; picked.delete(first); document.querySelector(`[data-rid="${first}"]`).checked = false; } cmp.disabled = picked.size !== 2; }, "data-rid": r.id, style: { width: "18px", height: "18px" } });
      return h("div", { class: "item" }, box, h("a", { class: "grow", href: "#/report/" + r.id, style: { color: "inherit", textDecoration: "none" } }, h("b", {}, r.title), h("p", { class: "small muted" }, `${dateText(r.created)}${r.category ? " · " + r.category : ""}`)),
        h("a", { class: "btn ghost sm", href: `/api/reports/${r.id}/download?format=html`, download: "", title: "Download as a web page" }, icon("download", 16)),
        h("button", { class: "btn ghost sm danger", type: "button", "aria-label": "Delete report", onclick: async () => { if (confirm("Delete this report for good?")) { await api("/api/reports/" + r.id, { method: "DELETE" }); location.reload(); } } }, icon("trash", 16)));
    }))] : [empty("No saved reports yet."), h("div", {}, h("a", { class: "btn primary", href: "#/assess" }, "Start an assessment"))]));
}

export async function compareView(view, params) {
  const c = await api(`/api/reports/compare?a=${params.a}&b=${params.b}`);
  const col = (r, label) => h("div", { class: "card stack" }, h("span", { class: "tag" }, label), h("h3", {}, r.title), h("p", { class: "small muted" }, `${dateText(r.created)}${r.category ? " · " + r.category : ""}`),
    h("p", { class: "small" }, h("b", {}, "You came to explore: "), r.concern),
    ...[["Main concerns", r.concerns], ["Emotional patterns", r.patterns], ["Strengths", r.strengths]].map(([t, items]) => h("div", {}, h("b", { class: "small" }, t), items.length ? h("ul", { class: "small", style: { margin: "4px 0 0", paddingLeft: "18px" } }, items.map((x) => h("li", {}, x))) : h("p", { class: "small muted" }, "Nothing listed."))),
    HELP[r.help] ? h("span", { class: "tag" }, HELP[r.help]) : null);
  view.append(h("div", { class: "row sp wrap noprint" }, h("div", { class: "hero", style: { margin: 0 } }, h("h1", {}, "Compare assessments")), h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print", 16), "Print")),
    h("div", { class: "stack lg", style: { marginTop: "20px" } },
      c.scales.length ? h("div", { class: "card stack" }, h("h3", {}, "Questionnaire scores"), h("div", { class: "list" }, c.scales.map((s) => h("div", { class: "item" }, h("b", { class: "grow" }, s.name),
        h("span", {}, s.a ? `${s.a.total}/${s.max} (${s.a.band})` : "not taken"), h("span", { class: "muted" }, "→"), h("span", {}, s.b ? `${s.b.total}/${s.max} (${s.b.band})` : "not taken"),
        s.change !== null ? h("span", { class: "tag" }, (s.change > 0 ? "+" : "") + s.change + " points") : null)))) : empty("These two reports have no questionnaire in common, so there are no scores to compare."),
      h("div", { class: "grid2" }, col(c.first, "Earlier"), col(c.second, "Later")),
      h("p", { class: "tiny muted" }, c.note)));
}
