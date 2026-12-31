import { api } from "../api.js";
import { h, barChart, lineChart, empty, MOOD_LABELS } from "../ui.js";

export async function analyticsView(view) {
  let days = 30;
  const box = h("div", { class: "stack lg" });
  const tabs = h("div", { class: "pills" });
  async function draw() {
    tabs.replaceChildren(...[[7, "7 days"], [30, "30 days"], [90, "90 days"], [365, "A year"]].map(([n, l]) => h("button", { type: "button", class: "chip" + (days === n ? " on" : ""), onclick: () => { days = n; draw(); } }, l)));
    const a = await api("/api/analytics?days=" + days);
    const s = a.stats, act = a.activity;
    const stat = (n, l) => h("div", { class: "stat card" }, h("b", {}, String(n ?? "–")), h("span", { class: "muted small" }, l));
    box.replaceChildren(
      h("div", { class: "stats" }, stat(a.totals.checkins, "check-ins in total"), stat(a.totals.journal, "journal entries"), stat(a.totals.reports, "assessments completed"), stat(a.totals.chats, "saved chats"), stat(a.totals.selfcare, "self-care activities done"),
        stat(s.average, `average mood, last ${days} days`)),
      h("div", { class: "card stack" }, h("h3", {}, "Mood over time"),
        a.mood.length > 1 ? lineChart(a.mood.map((r) => r.day.slice(5)), [{ name: "Mood (1 to 5)", color: "var(--accent)", values: a.mood.map((r) => r.mood) }, ...(a.mood.some((r) => r.energy) ? [{ name: "Energy", color: "var(--accent-2)", values: a.mood.map((r) => r.energy || 0) }] : [])], { title: "Mood over time" }) : empty("Two or more check-ins in this period will draw a line.")),
      h("div", { class: "grid2" },
        h("div", { class: "card stack" }, h("h3", {}, "Mood distribution"), s.count ? barChart(s.distribution.map((x, i) => ({ label: MOOD_LABELS[i], value: x.count })), { title: "Mood distribution" }) : empty("No check-ins in this period.")),
        h("div", { class: "card stack" }, h("h3", {}, "Average by weekday"), s.weekday.length ? barChart(s.weekday.map((x) => ({ label: x.day, value: x.avg })), { max: 5, title: "Average mood by weekday" }) : empty("Shown once a weekday has at least 2 check-ins."))),
      h("div", { class: "card stack" }, h("h3", {}, "Your weekly activity"), h("p", { class: "small muted" }, "How much you used each part of QuadraMind in the last 8 weeks. It is not a score."),
        lineChart(act.weeks, [
          { name: "Check-ins", color: "var(--accent)", values: act.checkins }, { name: "Journal", color: "var(--accent-2)", values: act.journal },
          { name: "Messages to companion", color: "#d98ab5", values: act.chat_messages }, { name: "Self-care", color: "#4fae8c", values: act.selfcare }, { name: "Assessments", color: "#e0a24f", values: act.assessments }], { title: "Weekly activity" })),
      h("div", { class: "grid2" },
        h("div", { class: "card stack" }, h("h3", {}, "Tags on your check-ins"), s.tags.length ? h("div", { class: "stack", style: { gap: "6px" } }, s.tags.map((t) => h("div", { class: "row sp" }, h("span", {}, t.tag), h("span", { class: "muted small" }, `${t.n} days, average mood ${t.avg}`)))) : empty("A tag appears here once it is on at least 3 check-ins.")),
        h("div", { class: "card stack" }, h("h3", {}, "Feelings in your companion chats"),
          a.chat_emotions.messages_analyzed ? h("div", { class: "stack", style: { gap: "6px" } }, a.chat_emotions.emotions.length ? a.chat_emotions.emotions.map((e) => h("div", { class: "row sp" }, h("span", {}, e.name), h("span", { class: "muted small" }, e.count + " messages"))) : empty("No feeling words were picked up."),
            h("p", { class: "tiny muted" }, "Counted with a simple word list from messages you wrote, English and some romanized Hindi and Kannada only. Rough, not a measure of how you are.")) : empty("Appears after you chat with saved chats on."))),
      h("p", { class: "tiny muted" }, a.note));
  }
  view.append(h("div", { class: "hero" }, h("h1", {}, "Progress Analytics"), h("p", { class: "muted" }, "Everything here is counted from your own records on this computer.")), h("div", { class: "stack lg" }, tabs, box));
  await draw();
}
