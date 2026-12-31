import { api } from "../api.js";
import { h, icon, barChart, dateText, toast, today, MOOD_LABELS, empty } from "../ui.js";
import { app } from "../app.js";

export function aiNotice() {
  const s = app.status;
  if (s && s.ai.up && s.ai.model_ready) return null;
  const admin = app.user.is_admin;
  const model = s && s.ai.model;
  let msg, steps = [];
  if (!s || !s.ai.up) { msg = "The local AI (Ollama) is not running."; steps = ["Install Ollama from ollama.com and start it.", model ? `In a terminal run: ollama pull ${model}` : "Make sure a model is downloaded (see Help and Safety).", "Reload this page."]; }
  else { msg = "Ollama is running, but the chosen model is not downloaded."; steps = admin ? [`In a terminal run: ollama pull ${model}`, "Or choose another installed model in System Health.", "Reload this page."] : ["Ask whoever runs this computer to download the model.", "Reload this page."]; }
  return h("div", { class: "banner", role: "status" }, h("h3", {}, "The local AI is not ready"), h("p", { class: "small" }, msg + " Chat, questions and reports need it. Mood, journal and self-care still work."),
    h("ol", { class: "small", style: { margin: "8px 0 0", paddingLeft: "20px" } }, steps.map((x) => h("li", {}, x))));
}

export async function dashboardView(view) {
  const [d, rec] = await Promise.all([api("/api/dashboard"), api("/api/selfcare/recommend")]);
  const name = app.user.name;
  const hr = new Date().getHours();
  const hello = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const rt = app.user.reminder_time;
  const now = new Date();
  const due = rt && !d.today && `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}` >= rt;

  const quick = h("div", { class: "moods", role: "group", "aria-label": "Quick check-in" }, MOOD_LABELS.map((l, i) => h("button", { type: "button", class: d.today && d.today.mood === i + 1 ? "on" : "", title: l,
    onclick: async () => { await api("/api/mood", { method: "PUT", body: { day: today(), mood: i + 1, tags: d.today ? d.today.tags : [], note: d.today ? d.today.note : "", intensity: d.today ? d.today.intensity : null, energy: d.today ? d.today.energy : null, sleep: d.today ? d.today.sleep : null } }); toast("Check-in saved."); location.reload(); } }, h("b", {}, String(i + 1)), h("span", { class: "tiny" }, l))));

  const weekItems = d.week.map((m) => ({ label: new Date(m.day + "T00:00").toLocaleDateString(undefined, { weekday: "short" }), value: m.mood }));
  const tr = d.trend;
  view.append(
    h("div", { class: "hero" }, h("h1", {}, name ? `${hello}, ${name}` : hello), h("p", { class: "muted" }, "What would be most helpful right now?")),
    h("div", { class: "stack lg" },
      aiNotice(),
      due ? h("div", { class: "banner-top", role: "status" }, "You set a reminder for ", rt, ". You have not checked in today yet.") : null,
      h("div", { class: "modules" },
        h("a", { class: "module", href: "#/companion" }, h("div", { class: "badge" }, icon("chat", 24)), h("h2", {}, "AI Psychology Companion"),
          h("p", { class: "muted" }, "A caring, patient listener. Type or speak, in the language you think in.")),
        h("a", { class: "module b", href: "#/assess" }, h("div", { class: "badge" }, icon("clip", 24)), h("h2", {}, "Psychological Assessment"),
          h("p", { class: "muted" }, "A guided conversation that adapts to your answers, ending in a personal report."))),
      h("div", { class: "grid2" },
        h("div", { class: "card stack" }, h("div", { class: "row sp" }, h("h3", {}, d.today ? `Today: ${MOOD_LABELS[d.today.mood - 1]}` : "How are you today?"), h("a", { class: "small", href: "#/mood" }, "Open tracker")), quick,
          d.week.length ? barChart(weekItems, { max: 5, title: "Mood, last 7 days" }) : empty("Your last 7 days will appear here after your first check-in.")),
        h("div", { class: "card stack" }, h("h3", {}, "This week"),
          h("div", { class: "stats" }, [["checkins", "check-ins"], ["journal", "journal entries"], ["chat_messages", "messages to companion"], ["selfcare", "self-care activities"]].map(([k, l]) =>
            h("div", { class: "stat" }, h("b", {}, String(d.this_week[k])), h("span", { class: "muted small" }, l)))),
          tr ? h("p", { class: "small" }, `Average mood this week is ${tr.this_week} out of 5, compared with ${tr.last_week} last week (from ${tr.n_this} and ${tr.n_last} check-ins).`,
            h("span", { class: "muted" }, " This is only a comparison of your own check-ins, not a measure of progress or health."))
            : h("p", { class: "muted small" }, d.streak ? `You have checked in ${d.streak} day${d.streak > 1 ? "s" : ""} in a row. ` : "", "A week-on-week comparison appears once you have at least 3 check-ins in each of two weeks."))),
      rec.items.length ? h("div", { class: "card stack" }, h("div", { class: "row sp" }, h("h3", {}, "Ideas for today"), h("a", { class: "small", href: "#/selfcare" }, "See all")),
        h("div", { class: "list" }, rec.items.slice(0, 3).map((a) => h("a", { class: "item link", href: "#/selfcare" }, h("div", { class: "grow" }, h("b", {}, a.title), h("p", { class: "small muted" }, "Suggested because " + a.reasons[0])), h("span", { class: "tag" }, a.minutes + " min"))))) : null,
      h("div", { class: "grid3" },
        recent("Recent journal", "#/journal", d.journal.map((j) => ({ href: "#/journal", a: j.title || "Untitled", b: dateText(j.created) })), "No entries yet."),
        recent("Recent conversations", "#/companion", d.chats.map((c) => ({ href: "#/companion/" + c.id, a: c.title, b: dateText(c.updated) })), "No chats yet."),
        recent("Completed assessments", "#/reports", d.reports.map((r) => ({ href: "#/report/" + r.id, a: r.title, b: dateText(r.created) })), "No reports yet."))));
}

function recent(title, all, rows, none) {
  return h("div", { class: "card stack" }, h("div", { class: "row sp" }, h("h3", {}, title), h("a", { class: "small", href: all }, "All")),
    rows.length ? h("div", { class: "stack", style: { gap: "10px" } }, rows.map((r) => h("a", { href: r.href, style: { color: "inherit", textDecoration: "none" } }, h("div", { style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, r.a), h("div", { class: "tiny muted" }, r.b)))) : empty(none));
}
