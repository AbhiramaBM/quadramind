import { api } from "../api.js";
import { go } from "../router.js";
import { h, icon, banner, dateText, toast } from "../ui.js";
import { speakerButton } from "../voice.js";
import { app } from "../app.js";

const SECTION_TITLES = [
  ["main_concerns", "Main concerns"], ["emotional_patterns", "Observed emotional patterns"], ["contributing_factors", "Possible contributing factors"],
  ["behavioural_observations", "Behavioural observations"], ["strengths", "Identified strengths"], ["areas_for_attention", "Areas that may need attention"],
];

export function renderReport(r) {
  const sec = (title, kids) => h("section", { class: "stack" }, h("h3", {}, title), kids);
  const nodes = [
    banner(r.safety),
    h("div", { class: "card flat" }, h("dl", { class: "kv" },
      h("dt", {}, "What you came to explore"), h("dd", {}, r.entry.value),
      h("dt", {}, "Category"), h("dd", {}, r.category || "Not classified"),
      h("dt", {}, "Date"), h("dd", {}, dateText(r.created)))),
    r.summary ? h("div", { class: "card soft" }, h("div", { class: "row sp" }, h("h3", {}, "Interpretation (written by the local AI)"), speakerButton(() => r.summary, () => r.language && r.language.code)), h("p", {}, r.summary)) : null,
  ];
  for (const [key, title] of SECTION_TITLES) {
    const items = (r.sections || {})[key];
    if (!items || !items.length) continue;
    nodes.push(sec(title, items.map((it) => h("div", { class: "finding" }, h("p", {}, it.text),
      it.evidence.map((e) => h("div", { class: "quote" }, `“${e.quote}” `, h("span", { class: "tiny muted" }, e.turn === 0 ? "(your starting words)" : `(answer ${e.turn})`)))))));
  }
  if (r.scores && r.scores.length) nodes.push(sec("Questionnaire scores", [h("p", { class: "small muted" }, "Standard questionnaires, scored by fixed rules. The AI did not change the wording or the numbers."),
    ...r.scores.map((s) => h("div", { class: "finding" }, h("div", { class: "score" }, h("b", {}, `${s.name}: ${s.total}/${s.max}`), h("span", {}, s.band)),
      h("p", { class: "small muted" }, s.note), s.source ? h("span", { class: "cite" }, `${s.source.book_title || ""}, ${s.source.section_or_scale || ""} (${s.source.edition_or_year || ""})`) : null))]));
  if (r.coping && r.coping.length) nodes.push(sec("Things that may help", r.coping.map((c) => h("div", { class: "finding" }, h("p", {}, c.text),
    c.why ? h("p", { class: "small muted" }, c.why) : null,
    c.source ? h("span", { class: "tag" }, `${c.source.book_title}, ${c.source.section_or_scale} (${c.source.edition_or_year})`) : h("span", { class: "tag gen" }, "general suggestion, not from the reference library")))));
  if (r.selfcare && r.selfcare.length) nodes.push(sec("Suggested self-care activities", [h("div", { class: "list" }, r.selfcare.map((a) => h("div", { class: "item" }, h("div", { class: "grow" }, h("b", {}, a.title), h("p", { class: "small muted" }, a.why),
    h("p", { class: "tiny muted" }, "Suggested because " + a.reasons.join("; "))), h("span", { class: "tag" }, a.minutes + " min")))),
    h("a", { class: "small noprint", href: "#/selfcare" }, "See the steps in Self-care")]));
  if (r.recommendations && r.recommendations.length) nodes.push(sec("Wellbeing recommendations", r.recommendations.map((x) => h("p", {}, "• " + x.text))));
  nodes.push(sec("Recommended next steps", [...(r.next_steps || []).map((x) => h("p", {}, "• " + x.text)), h("p", {}, "• " + r.professional_help.text)]));
  const c = r.checks;
  if (c.consistency && c.consistency.length) nodes.push(sec("Notes on consistency", [...c.consistency.map((x) => h("p", { class: "small" }, x)), h("p", { class: "tiny muted" }, "These notes compare things you reported using simple rules. They are prompts to think about, not findings.")]));
  if (r.questions && r.questions.length) nodes.push(h("details", { class: "card flat" }, h("summary", {}, `Questions and your answers (${r.questions.length})`),
    h("div", { class: "stack", style: { marginTop: "12px" } }, r.questions.map((q) => h("div", {}, h("b", { class: "small" }, `${q.n}. ${q.question}`), h("p", { class: q.skipped ? "muted small" : "" }, q.skipped ? "(skipped)" : q.answer))))));
  nodes.push(h("p", { class: "small muted" }, `Built from ${c.answered} answered question${c.answered === 1 ? "" : "s"}` + (c.skipped ? `, ${c.skipped} skipped` : "") +
    (c.findings_removed ? `. ${c.findings_removed} statement${c.findings_removed > 1 ? "s were" : " was"} removed because the AI could not tie ${c.findings_removed > 1 ? "them" : "it"} to your words.` : ".") +
    (c.relevance_unchecked ? ` ${c.relevance_unchecked} question${c.relevance_unchecked > 1 ? "s" : ""} could not be checked as clearly linked to your answers.` : "")));
  nodes.push(h("p", { class: "notice small" }, r.disclaimer));
  return h("div", { class: "report stack lg" }, nodes);
}

export function reportShell(r) {
  const tools = h("div", { class: "row wrap noprint" },
    h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print", 16), "Print or save as PDF"),
    r.id ? h("a", { class: "btn", href: `/api/reports/${r.id}/download?format=html`, download: "" }, icon("download", 16), "Download page") : null,
    r.id ? h("a", { class: "btn", href: `/api/reports/${r.id}/download?format=json`, download: "" }, icon("download", 16), "Download data") : null,
    r.id ? h("a", { class: "btn ghost", href: "#/reports" }, icon("scale", 16), "Compare") : null,
    r.id ? h("button", { class: "btn ghost danger", type: "button", onclick: async () => { if (confirm("Delete this report for good?")) { await api("/api/reports/" + r.id, { method: "DELETE" }); toast("Report deleted."); go("/reports"); } } }, icon("trash", 16), "Delete") : null);
  return [
    h("div", { class: "stack noprint", style: { marginBottom: "18px" } }, h("h1", {}, "Your reflection report"),
      !r.saved ? h("p", { class: "notice small" }, "This report is shown once and is not stored, because report saving is off in your privacy settings. Print or download it now if you want to keep it.") : null, tools),
    renderReport(r),
  ];
}

export async function reportView(view, params) {
  let r;
  if (params.id === "new") { r = app.lastReport; if (!r) { view.append(h("p", {}, "That report is no longer here. Start a new assessment.")); return; } }
  else r = await api("/api/reports/" + params.id);
  view.append(...reportShell(r));
}
