import { h, helplineList, icon } from "../ui.js?v=5.1.0";

const DEFAULT_HELPLINES = {
  verified_on: "April 2026",
  emergency: { name: "Emergency Services", number: "112 / 911 / 999", detail: "24/7 local emergency response" },
  india: [
    { name: "Tele MANAS", number: "14416 or 1800-891-4416", detail: "India 24/7 free national mental health line" },
    { name: "Kiran", number: "1800-599-0019", detail: "24/7 toll-free mental health rehabilitation support" },
  ],
  international: [
    { name: "988 Suicide & Crisis Lifeline", number: "Call or text 988", detail: "US & Canada, 24/7" },
    { name: "Befrienders Worldwide", number: "befrienders.org", detail: "International confidential crisis directory" },
  ],
};

export function helpView(view) {
  view.append(
    h("section", { class: "neural-hero anim-item" },
      h("div", { class: "stack", style: { gap: "8px", maxWidth: "60ch" } },
        h("span", { class: "tag ok" }, "Safety & Transparency"),
        h("h1", {}, "Crisis Resources & Platform Scope"),
        h("p", { class: "muted" }, "If you are in distress or worried about someone's safety, connect with live human support right away."))),
    h("div", { class: "bento" },
      h("div", { class: "glass span-12 stack anim-item" },
        h("div", { class: "row" }, icon("shield", 18), h("h3", {}, "Immediate Human Helplines")),
        helplineList({ helplines: DEFAULT_HELPLINES })),
      h("div", { class: "glass span-6 stack anim-item" },
        h("h3", {}, "How QuadraMinds Companion Works"),
        h("p", { class: "small" }, "QuadraMinds runs a transparent, local Psychology Knowledge Engine powered by BM25 + TF-IDF hybrid retrieval over curated open-access mental health references, NLP emotion detection, and structured cognitive-behavioral skills."),
        h("p", { class: "small muted" }, "It never sends conversations to third-party paid AI APIs and never runs local generative LLMs that hallucinate clinical claims.")),
      h("div", { class: "glass soft span-6 stack anim-item" },
        h("h3", {}, "Clinical Boundaries"),
        h("p", { class: "small" }, "Screenings (PHQ-9, GAD-7, PSS-10, ISI) are structured self-reflection instruments—not medical diagnoses or prescriptions."),
        h("p", { class: "small muted" }, "When high-distress signals or self-harm language appear, the safety guard immediately interrupts normal flow and surfaces emergency numbers."))));
}
