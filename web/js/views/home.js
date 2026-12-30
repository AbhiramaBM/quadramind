import { api } from "../api.js";
import { h, icon, tinyChart, dateText, today } from "../ui.js";
import { app } from "../app.js";

function aiNotice() {
  const a = app.health && app.health.ai;
  if (a && a.up && a.model_ready) return null;
  const model = (a && a.model) || "gemma3:4b";
  const steps = !a || !a.up
    ? ["Install Ollama from ollama.com and start it.", `Open a terminal and run: ollama pull ${model}`, "Refresh this page."]
    : [`Open a terminal and run: ollama pull ${model}`, "Refresh this page."];
  return h("div", { class: "banner", role: "status" }, h("h3", {}, "The local AI is not ready yet"),
    h("p", { class: "small" }, "The companion and the assessment questions are written by a model running on this computer."),
    h("ol", { class: "small", style: { margin: "8px 0 0", paddingLeft: "20px" } }, steps.map((s) => h("li", {}, s))));
}

export async function homeView(view) {
  const name = app.user.name;
  const hr = new Date().getHours();
  const hello = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const [prog, moods] = await Promise.all([api("/api/progress"), api("/api/mood?days=30")]);
  const todays = moods.find((m) => m.day === today());
  view.append(
    h("div", { class: "hero" }, h("h1", {}, name ? `${hello}, ${name}` : hello), h("p", { class: "muted" }, "What would be most helpful right now?")),
    h("div", { class: "stack lg" },
      aiNotice(),
      h("div", { class: "modules" },
        h("a", { class: "module", href: "#/companion" }, h("div", { class: "badge" }, icon("chat", 24)), h("h2", {}, "Talk to your companion"),
          h("p", { class: "muted" }, "A caring, patient listener. Type or speak, in the language you think in.")),
        h("a", { class: "module b", href: "#/assess" }, h("div", { class: "badge" }, icon("clip", 24)), h("h2", {}, "Reflect with an assessment"),
          h("p", { class: "muted" }, "A guided conversation that adapts to your answers, ending in a personal report."))),
      h("div", { class: "card" },
        h("div", { class: "row sp wrap" },
          h("div", {}, h("h3", {}, todays ? "Today's check-in is saved" : "How are you today?"),
            h("p", { class: "muted small" }, todays ? "You can update it any time today." : "A 20 second check-in helps you notice patterns.")),
          h("a", { class: "btn", href: "#/wellbeing" }, todays ? "Update" : "Check in")),
        moods.length > 1 ? h("div", { style: { marginTop: "14px" } }, tinyChart(moods)) : null),
      prog.reports ? h("p", { class: "muted small" }, `You have ${prog.reports} saved report${prog.reports > 1 ? "s" : ""}. `, h("a", { href: "#/history" }, "View history")) : null));
}
