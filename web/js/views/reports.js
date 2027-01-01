import { api } from "../api.js?v=5.1.0";
import { go } from "../router.js?v=5.1.0";
import { h, dateText, empty, chartJs, icon, toast } from "../ui.js?v=5.1.0";

const LEVEL = {
  none: ["No acute flags", "ok"],
  crisis: ["Crisis attention", "danger"],
  elevated: ["Elevated flag", "warn"],
  urgent: ["Consider timely support", "warn"],
  soon: ["Consider support soon", "warn"],
  routine: ["Moderate range", "gen"],
  optional: ["Mild / low", "ok"],
};

export async function assessmentsView(view) {
  const list = await api("/api/assess");
  view.append(
    h("section", { class: "neural-hero anim-item" },
      h("div", { class: "stack", style: { gap: "8px", maxWidth: "60ch" } },
        h("span", { class: "tag" }, "Active & Past Sessions"),
        h("h1", {}, "Assessment Sessions"),
        h("p", { class: "muted" }, "Resume paused screenings or inspect completed question flows.")),
      h("div", { class: "row wrap" },
        h("a", { class: "btn primary", href: "#/assess" }, icon("plus", 16), "Start Assessment"),
        h("a", { class: "btn ghost", href: "#/reports" }, "Saved Reports"))),
    h("div", { class: "bento" },
      h("div", { class: "glass span-12 stack anim-item" },
        h("h3", {}, `Your Sessions (${list.length})`),
        list.length ? list.map((a) => {
          const href = a.status === "reported" ? `#/reports` : a.status === "finished" ? `#/assess/${a.id}/screening` : `#/assess/${a.id}`;
          const cta = a.status === "reported" ? "View Reports" : a.status === "finished" ? "Complete Screenings" : "Resume Session";
          return h("div", { class: "glass flat row sp wrap" },
            h("div", { class: "stack", style: { gap: "4px" } },
              h("div", { class: "row wrap" },
                h("b", {}, a.entry?.value || "Psychological Check-in"),
                h("span", { class: `tag ${a.status === "reported" ? "ok" : "gen"}` }, a.status)),
              h("p", { class: "small muted" }, `${dateText(a.created)} · ${a.answered || 0} questions answered`)),
            h("div", { class: "row" },
              h("a", { class: "btn primary sm", href }, cta),
              h("button", {
                class: "btn ghost sm danger", type: "button",
                onclick: async () => {
                  if (!confirm("Discard this assessment session?")) return;
                  await api(`/api/assess/${a.id}`, { method: "DELETE" });
                  toast("Session discarded.");
                  location.reload();
                },
              }, "Discard")));
        }) : empty("No assessment sessions recorded yet."))));
}

export async function reportsView(view) {
  const list = await api("/api/reports");

  const scoreMap = {};
  for (const r of [...list].reverse()) {
    const day = new Date(r.created * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    for (const sc of r.scores || []) {
      scoreMap[sc.id] = scoreMap[sc.id] || { name: sc.name, pts: [] };
      scoreMap[sc.id].pts.push({ day, pct: Math.round((sc.total / Math.max(1, sc.max)) * 100) });
    }
  }
  const palette = ["#8b7cff", "#38bdf8", "#10b981", "#f59e0b"];
  const allDays = [...new Set(Object.values(scoreMap).flatMap((x) => x.pts.map((p) => p.day)))];
  const datasets = Object.values(scoreMap).map((sc, i) => ({
    label: sc.name,
    data: allDays.map((d) => sc.pts.find((p) => p.day === d)?.pct ?? null),
    borderColor: palette[i % palette.length],
    backgroundColor: palette[i % palette.length],
    tension: 0.34,
    spanGaps: true,
    borderWidth: 2.5,
  }));

  let picked = [];
  const compareBtn = h("button", {
    class: "btn ghost sm hidden", type: "button",
    onclick: () => { if (picked.length === 2) go(`/compare/${picked[0]}/${picked[1]}`); },
  }, "Compare Selected (2)");

  const cards = list.length ? list.map((r) => {
    const [hlLabel, hlCls] = LEVEL[r.help] || ["Completed", "gen"];
    const cmpBox = list.length >= 2 ? h("input", {
      type: "checkbox", "aria-label": `Select ${r.title} to compare`,
      onchange: (e) => {
        if (e.target.checked) picked.push(r.id);
        else picked = picked.filter((x) => x !== r.id);
        compareBtn.classList.toggle("hidden", picked.length !== 2);
      },
    }) : null;
    return h("div", { class: "glass flat row sp wrap" },
      h("div", { class: "stack", style: { gap: "6px", flex: "1 1 280px" } },
        h("div", { class: "row wrap" },
          cmpBox,
          h("h3", {}, r.title),
          h("span", { class: `tag ${hlCls}` }, hlLabel)),
        h("p", { class: "small muted" }, `${dateText(r.created)}${r.concern ? " · Focus: " + r.concern : ""}`),
        (r.scores || []).length ? h("div", { class: "row wrap" },
          r.scores.map((s) => h("span", { class: "tag" }, `${s.name}: ${s.total}/${s.max} (${s.band})`))) : null),
      h("div", { class: "row" },
        h("a", { class: "btn primary sm", href: `#/report/${r.id}` }, "Open Report"),
        h("a", { class: "btn ghost sm", href: `/api/reports/${r.id}/download?format=html`, target: "_blank", rel: "noopener" }, icon("download", 14), "HTML"),
        h("button", {
          class: "btn ghost sm danger", type: "button",
          onclick: async () => {
            if (!confirm("Delete this screening report?")) return;
            await api(`/api/reports/${r.id}`, { method: "DELETE" });
            location.reload();
          },
        }, "Delete")));
  }) : [empty("No screening reports saved yet. Complete an assessment to generate one.")];

  view.append(
    h("section", { class: "neural-hero anim-item" },
      h("div", { class: "stack", style: { gap: "8px", maxWidth: "60ch" } },
        h("span", { class: "tag" }, "Assessment Archive"),
        h("h1", {}, "Screening Reports & Score History"),
        h("p", { class: "muted" }, "Compare validated PHQ-9, GAD-7, PSS-10, and ISI trajectories across sessions and export structured self-reflection reports.")),
      h("div", { class: "row wrap" },
        h("div", { class: "stat" }, h("span", { class: "tiny muted" }, "Saved Reports"), h("b", { "data-count": list.length }, String(list.length))),
        compareBtn,
        h("a", { class: "btn primary", href: "#/assess" }, icon("plus", 16), "New Assessment"))),
    h("div", { class: "bento" },
      datasets.length && allDays.length > 1 ? h("div", { class: "glass span-12 stack anim-item" },
        h("div", { class: "row sp wrap" }, h("h3", {}, "Severity Trajectory (% of Max Score)"), h("span", { class: "tiny muted" }, "Lower percentage indicates lighter symptom burden")),
        chartJs({ type: "line", data: { labels: allDays, datasets }, options: { scales: { y: { min: 0, max: 100 } } } }, { tall: true, label: "Assessment history" })) : null,
      h("div", { class: "glass span-12 stack anim-item" },
        h("h3", {}, "Saved Assessment Reports"),
        cards)));
}

export async function compareView(view, { a, b }) {
  const c = await api(`/api/reports/compare?a=${a}&b=${b}`);
  view.append(
    h("section", { class: "neural-hero anim-item" },
      h("div", { class: "stack", style: { gap: "8px" } },
        h("span", { class: "tag" }, "Side-by-Side Comparison"),
        h("h1", {}, `${c.first.title} vs ${c.second.title}`),
        h("p", { class: "muted" }, c.note)),
      h("a", { class: "btn ghost", href: "#/reports" }, "Back to Reports")),
    h("div", { class: "bento" },
      h("div", { class: "glass span-6 stack anim-item" },
        h("span", { class: "tag gen" }, dateText(c.first.created)),
        h("h3", {}, c.first.title),
        h("p", { class: "small muted" }, `Concern: ${c.first.concern || "General"}`),
        c.first.concerns.length ? h("ul", { class: "small", style: { paddingLeft: "18px" } }, c.first.concerns.map((x) => h("li", {}, x))) : null),
      h("div", { class: "glass soft span-6 stack anim-item" },
        h("span", { class: "tag ok" }, dateText(c.second.created)),
        h("h3", {}, c.second.title),
        h("p", { class: "small muted" }, `Concern: ${c.second.concern || "General"}`),
        c.second.concerns.length ? h("ul", { class: "small", style: { paddingLeft: "18px" } }, c.second.concerns.map((x) => h("li", {}, x))) : null),
      h("div", { class: "glass span-12 stack anim-item" },
        h("h3", {}, "Questionnaire Scale Shifts"),
        c.scales.length ? c.scales.map((s) =>
          h("div", { class: "item" },
            h("div", { class: "grow" },
              h("b", {}, `${s.name} (0–${s.max})`),
              h("p", { class: "small muted" }, `First: ${s.a ? `${s.a.total} (${s.a.band})` : "—"} · Second: ${s.b ? `${s.b.total} (${s.b.band})` : "—"}`)),
            s.change != null ? h("span", { class: `tag ${s.change < 0 ? "ok" : s.change > 0 ? "warn" : "gen"}` }, `${s.change > 0 ? "+" : ""}${s.change} pts`) : null))
          : empty("No matching questionnaires between these two reports."))));
}
