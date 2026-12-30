import { api } from "../api.js";
import { h, icon, banner, dateText } from "../ui.js";
import { speakerButton } from "../voice.js";
import { app } from "../app.js";

const SECTION_TITLES = [
  ["main_concerns", "Main concerns"], ["emotional_patterns", "Emotional patterns"], ["contributing_factors", "Possible contributing factors"],
  ["behavioural_observations", "Behavioural observations"], ["strengths", "Personal strengths"],
];

export function renderReport(r) {
  const sec = (title, kids) => h("section", { class: "stack" }, h("h3", {}, title), kids);
  const nodes = [
    banner(r.safety),
    h("div", { class: "card soft" }, h("div", { class: "row sp" }, h("h3", {}, "Overview"), speakerButton(() => r.summary, () => r.language && r.language.code)), h("p", {}, r.summary)),
  ];
  for (const [key, title] of SECTION_TITLES) {
    const items = (r.sections || {})[key];
    if (!items || !items.length) continue;
    nodes.push(sec(title, items.map((it) => h("div", { class: "finding" }, h("p", {}, it.text),
      it.evidence.map((e) => h("div", { class: "quote" }, `“${e.quote}” `, h("span", { class: "tiny muted" }, e.turn === 0 ? "(your starting words)" : `(answer ${e.turn})`)))))));
  }
  if (r.coping && r.coping.length) nodes.push(sec("Things that may help", r.coping.map((c) => h("div", { class: "finding" }, h("p", {}, c.text),
    c.why ? h("p", { class: "small muted" }, c.why) : null,
    c.source ? h("span", { class: "tag" }, `${c.source.book_title || c.source.title || "source"}${c.source.section_or_scale ? ", " + c.source.section_or_scale : ""}${c.source.edition_or_year ? " (" + c.source.edition_or_year + ")" : ""}`) : h("span", { class: "tag gen" }, "general suggestion, not from the reference library")))));
  if (r.recommendations && r.recommendations.length) nodes.push(sec("Wellbeing recommendations", r.recommendations.map((x) => h("p", {}, "• " + x.text))));
  if (r.scores && r.scores.length) nodes.push(sec("Questionnaire scores", r.scores.map((s) => h("div", { class: "score" }, h("b", {}, `${s.name}: ${s.total}/${s.max}`), h("span", {}, " " + s.band),
    h("p", { class: "small muted" }, s.note),
    s.source ? h("span", { class: "cite" }, `${s.source.book_title || s.source.title || ""} ${s.source.section_or_scale || ""} ${s.source.edition_or_year || ""}`.trim()) : null))));
  nodes.push(sec("When to talk to a professional", [h("p", {}, r.professional_help.text), h("p", { class: "small muted" }, "Level: " + r.professional_help.level)]));
  const c = r.checks;
  nodes.push(h("p", { class: "small muted" }, `Built from ${c.answered} answered question${c.answered === 1 ? "" : "s"}` +
    (c.skipped ? `, ${c.skipped} skipped` : "") + (c.findings_removed ? `. ${c.findings_removed} statement${c.findings_removed > 1 ? "s were" : " was"} removed because the AI could not tie ${c.findings_removed > 1 ? "them" : "it"} to your words.` : ".")));
  nodes.push(h("p", { class: "notice small" }, r.disclaimer));
  return h("div", { class: "report stack lg" }, nodes);
}

export function reportShell(r) {
  return [
    h("div", { class: "row sp wrap noprint" },
      h("div", {}, h("h1", {}, "Your reflection report"), h("p", { class: "muted small" }, dateText(r.created) + (r.saved ? "" : " · not saved (you turned report saving off)"))),
      h("button", { class: "btn", type: "button", onclick: () => window.print() }, icon("print", 16), "Print or save as PDF")),
    renderReport(r),
  ];
}

export async function reportView(view, params) {
  let r;
  if (params.id === "new") { r = app.lastReport; if (!r) { view.append(h("p", {}, "That report is no longer here. Start a new assessment.")); return; } }
  else r = await api("/api/reports/" + params.id);
  view.append(...reportShell(r));
}
