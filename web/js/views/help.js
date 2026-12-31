import { api } from "../api.js";
import { h, helplineList } from "../ui.js";

export async function helpView(view) {
  const { helplines } = await api("/api/safety");
  const fake = { helplines };
  view.append(h("div", { class: "hero" }, h("h1", {}, "Help and Safety"), h("p", { class: "muted" }, "If you are in danger or thinking about ending your life, please reach out now.")),
    h("div", { class: "stack lg" },
      h("div", { class: "banner crisis" }, h("h3", {}, "Need to talk to someone right now?"), h("p", {}, "In an emergency call 112 (India). You do not have to be sure it is serious to call. You can tell someone near you, too."), helplineList(fake)),
      h("div", { class: "card stack" }, h("h3", {}, "What QuadraMind is, and is not"),
        h("p", {}, "QuadraMind is a private reflection tool with an AI companion that runs on this computer. It can listen, ask questions and offer ideas."),
        h("p", {}, "It is not a doctor, a therapist or an emergency service. It cannot diagnose anything, and its reports are not clinical assessments. A language model can also be wrong, so please trust your own judgement and the people who know you.")),
      h("div", { class: "card stack" }, h("h3", {}, "When it is a good idea to see a professional"),
        h("ul", { style: { margin: 0, paddingLeft: "20px", display: "grid", gap: "6px" } }, ["Low mood, worry or stress that lasts for weeks and gets in the way of work, study, sleep or relationships.",
          "Thoughts of harming yourself, or feeling that life is not worth living.", "Using alcohol or other substances to cope.", "Panic attacks, or feeling cut off from things around you.", "Anyone close to you has said they are worried about you."].map((x) => h("li", {}, x)))),
      h("div", { class: "card stack" }, h("h3", {}, "A grounding exercise you can try now"),
        h("ol", { style: { margin: 0, paddingLeft: "20px", display: "grid", gap: "4px" } }, ["Put both feet on the floor and notice the ground under you.", "Name 5 things you can see, 4 you can touch, 3 you can hear, 2 you can smell, 1 you can taste.",
          "Breathe in for 4 counts and out for 6. Repeat for a few minutes."].map((x) => h("li", {}, x))),
        h("p", { class: "tiny muted" }, "More practices are in ", h("a", { href: "#/selfcare" }, "Self-care"), ".")),
      h("div", { class: "card stack" }, h("h3", {}, "Your privacy"),
        h("p", {}, "Your chats, journal, check-ins and reports are stored in a database file on this computer. The AI model runs here too, so your words are not sent to an online AI service. You can export or delete everything in Settings."),
        h("p", { class: "small muted" }, "If speech recognition falls back to your browser's own service, the browser vendor may receive the audio. Settings shows which one is in use.")),
      h("div", { class: "card stack" }, h("h3", {}, "If something is not working"),
        h("ul", { style: { margin: 0, paddingLeft: "20px", display: "grid", gap: "6px" } }, [
          "The AI says it is not ready: start Ollama, and make sure the model is downloaded with ollama pull.", "Replies are very slow: choose a smaller model or close other heavy programs.",
          "The microphone does not work: allow microphone access in the browser address bar, and use Chrome or Edge.", "No spoken replies in your language: add a speech voice for it in your system language settings.",
          "Anything else: see the Troubleshooting section of the README."].map((x) => h("li", {}, x))))));
}
