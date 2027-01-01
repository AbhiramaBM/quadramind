import { api } from "../api.js?v=5.1.0";
import { go } from "../router.js?v=5.1.0";
import { h, icon, banner, chartJs, dateText, toast } from "../ui.js?v=5.1.0";
import { speakerButton } from "../voice.js?v=5.1.0";
import { app } from "../app.js?v=5.1.0";

const SECTION_TITLES = [
  ["main_concerns", "Main concerns"],
  ["emotional_patterns", "Observed emotional patterns"],
  ["contributing_factors", "Possible contributing factors"],
  ["behavioural_observations", "Behavioural observations"],
  ["strengths", "Identified strengths"],
  ["areas_for_attention", "Areas that may need attention"],
];

export function renderReport(r) {
  const sec = (title, kids) => h("section", { class: "glass stack anim-item" }, h("h3", {}, title), kids);
  const scoreChart = r.scores && r.scores.length
    ? chartJs({
        type: "bar",
        data: {
          labels: r.scores.map((s) => `${s.name} (max ${s.max})`),
          datasets: [{
            label: "Your Score",
            data: r.scores.map((s) => s.total),
            backgroundColor: "rgba(56, 189, 248, 0.72)",
            borderColor: "#38bdf8",
            borderWidth: 1,
            borderRadius: 10,
          }],
        },
        options: { indexAxis: "y", plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true } } },
      }, { label: "Assessment screening scores" })
    : null;

  const nodes = [
    banner(r.safety),
    h("div", { class: "glass flat anim-item" }, h("dl", { class: "kv" },
      h("dt", {}, "Explored"), h("dd", {}, r.entry.value),
      h("dt", {}, "Category"), h("dd", {}, r.category || "Not classified"),
      h("dt", {}, "Date"), h("dd", {}, dateText(r.created)))),
    r.summary ? h("div", { class: "glass soft stack anim-item" },
      h("div", { class: "row sp" }, h("h3", {}, "Reflection Summary"), speakerButton(() => r.summary, () => r.language && r.language.code)),
      h("p", {}, r.summary)) : null,
  ];

  for (const [key, title] of SECTION_TITLES) {
    const items = (r.sections || {})[key];
    if (!items || !items.length) continue;
    nodes.push(sec(title, items.map((it) => h("div", { class: "finding" },
      h("p", {}, it.text),
      it.evidence.map((e) => h("div", { class: "quote" }, `“${e.quote}” `, h("span", { class: "tiny muted" }, e.turn === 0 ? "(starting words)" : `(answer ${e.turn})`)))))));
  }

  if (r.scores && r.scores.length) {
    nodes.push(sec("Questionnaire Scores", [
      h("p", { class: "small muted" }, "Standardized screening instruments scored strictly by validated arithmetic rules."),
      scoreChart,
      ...r.scores.map((s) => h("div", { class: "finding" },
        h("div", { class: "score" }, h("b", {}, `${s.name}: ${s.total}/${s.max}`), h("span", { class: "tag" }, s.band)),
        h("p", { class: "small muted" }, s.note),
        s.source ? h("span", { class: "cite" }, `${s.source.book_title || ""}, ${s.source.section_or_scale || ""} (${s.source.edition_or_year || ""})`) : null)),
    ]));
  }

  if (r.coping && r.coping.length) {
    nodes.push(sec("Evidence-Grounded Coping Strategies", r.coping.map((c) => h("div", { class: "finding" },
      h("p", {}, c.text),
      c.why ? h("p", { class: "small muted" }, c.why) : null,
      c.source ? h("span", { class: "tag" }, `${c.source.book_title}, ${c.source.section_or_scale} (${c.source.edition_or_year})`) : h("span", { class: "tag gen" }, "General wellbeing suggestion")))));
  }

  if (r.selfcare && r.selfcare.length) {
    nodes.push(sec("Suggested Self-Care Practices", [
      h("div", { class: "list" }, r.selfcare.map((a) => h("div", { class: "item" },
        h("div", { class: "grow" }, h("b", {}, a.title), h("p", { class: "small muted" }, a.why), h("p", { class: "tiny muted" }, "Matched: " + a.reasons.join("; "))),
        h("span", { class: "tag ok" }, a.minutes + " min")))),
      h("a", { class: "small noprint", href: "#/selfcare" }, "Open Self-Care Library →"),
    ]));
  }

  if (r.recommendations && r.recommendations.length) {
    nodes.push(sec("Wellbeing Recommendations", r.recommendations.map((x) => h("p", {}, "• " + x.text))));
  }

  nodes.push(sec("Recommended Next Steps", [
    ...(r.next_steps || []).map((x) => h("p", {}, "• " + x.text)),
    r.professional_help?.text ? h("p", {}, "• " + r.professional_help.text) : null,
  ]));

  const c = r.checks;
  if (c.consistency && c.consistency.length) {
    nodes.push(sec("Notes on Consistency", [
      ...c.consistency.map((x) => h("p", { class: "small" }, x)),
      h("p", { class: "tiny muted" }, "Prompts to reflect on; never overrides your scores."),
    ]));
  }

  if (r.questions && r.questions.length) {
    nodes.push(h("details", { class: "glass flat" },
      h("summary", { style: { cursor: "pointer", fontWeight: 600 } }, `Questions and your answers (${r.questions.length})`),
      h("div", { class: "stack", style: { marginTop: "12px" } }, r.questions.map((q) => h("div", {}, h("b", { class: "small" }, `${q.n}. ${q.question}`), h("p", { class: q.skipped ? "muted small" : "" }, q.skipped ? "(skipped)" : q.answer))))));
  }

  nodes.push(h("p", { class: "small muted" }, `Built from ${c.answered} answered prompt${c.answered === 1 ? "" : "s"}` + (c.skipped ? `, ${c.skipped} skipped` : "") + (c.findings_removed ? ` · ${c.findings_removed} ungrounded statement(s) filtered out.` : ".")));
  nodes.push(h("p", { class: "glass blue small" }, r.disclaimer));
  return h("div", { class: "report stack lg" }, nodes);
}

export function reportShell(r) {
  const tools = h("div", { class: "row wrap noprint" },
    h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print", 16), "Print / PDF"),
    r.id ? h("a", { class: "btn", href: `/api/reports/${r.id}/download?format=html`, download: "" }, icon("download", 16), "HTML") : null,
    r.id ? h("a", { class: "btn", href: `/api/reports/${r.id}/download?format=json`, download: "" }, icon("download", 16), "JSON") : null,
    r.id ? h("a", { class: "btn ghost", href: "#/reports" }, icon("scale", 16), "Compare") : null,
    r.id ? h("button", { class: "btn ghost danger", type: "button", onclick: async () => { if (confirm("Delete this report?")) { await api("/api/reports/" + r.id, { method: "DELETE" }); toast("Report deleted."); go("/reports"); } } }, icon("trash", 16), "Delete") : null);

  return [
    h("div", { class: "row sp wrap noprint", style: { marginBottom: "18px" } },
      h("h1", {}, "Reflection Report"),
      tools),
    !r.saved ? h("p", { class: "notice small noprint" }, "Report saving is off in privacy settings—download or print now if you want a copy.") : null,
    renderReport(r),
  ];
}

export async function reportView(view, params) {
  let r;
  if (params.id === "new") {
    r = app.lastReport;
    if (!r) { view.append(h("p", {}, "That report is no longer in memory. Start a new assessment.")); return; }
  } else {
    r = await api("/api/reports/" + params.id);
  }
  view.append(...reportShell(r));
}
