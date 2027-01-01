import { api } from "../api.js";
import { h, helplineList } from "../ui.js";

export async function helpView(view) {
  const { helplines } = await api("/api/safety");
  view.append(
    h("div", { class: "hero" }, h("h1", {}, "Help and Safety"), h("p", { class: "muted" }, "If you are in danger or thinking about ending your life, please reach out now.")),
    h("div", { class: "stack lg" },
      h("div", { class: "banner crisis" },
        h("h3", {}, "Need to talk to someone right now?"),
        h("p", {}, "In an emergency call 112 (India) or your local emergency service. You can also tell someone near you."),
        helplineList({ helplines })),
      h("div", { class: "card stack" }, h("h3", {}, "What QuadraMinds is, and is not"),
        h("p", {}, "QuadraMinds is a psychology knowledge and personal wellness reflection platform. Its Companion retrieves verified educational concepts from curated psychology books and open-access health resources."),
        h("p", {}, "It is not a doctor, therapist, or emergency service. It does not diagnose disorders, and screening scores (PHQ-9, GAD-7, PSS-10, ISI) are self-reflection tools rather than clinical diagnoses.")),
      h("div", { class: "card stack" }, h("h3", {}, "When to seek professional support"),
        h("ul", { style: { margin: 0, paddingLeft: "20px", display: "grid", gap: "6px" } }, [
          "Low mood, anxiety, or stress lasting weeks and interfering with sleep, study, work, or relationships.",
          "Thoughts of self-harm or feeling that life is not worth living.",
          "Using alcohol or other substances to cope.",
          "Panic attacks or feeling detached from surroundings.",
          "Concern from friends or family who care about you.",
        ].map((x) => h("li", {}, x)))),
      h("div", { class: "card stack" }, h("h3", {}, "A grounding exercise you can try now"),
        h("ol", { style: { margin: 0, paddingLeft: "20px", display: "grid", gap: "4px" } }, [
          "Put both feet on the floor and notice the solid surface under you.",
          "Name 5 things you see, 4 you feel, 3 you hear, 2 you smell, and 1 you taste.",
          "Breathe in gently for 4 seconds and exhale slowly for 6 seconds.",
        ].map((x) => h("li", {}, x))),
        h("p", { class: "tiny muted" }, "Explore more practices in ", h("a", { href: "#/selfcare" }, "Self-care"), " or ", h("a", { href: "#/knowledge" }, "Psychology KB"), ".")),
      h("div", { class: "card stack" }, h("h3", {}, "Privacy & Transparency"),
        h("p", {}, "Your chats, mood check-ins, journal, and reports are stored in your SQLite database. When no external hosted adapter is configured, all retrieval and analysis runs without sending your words to external AI providers."))));
}
