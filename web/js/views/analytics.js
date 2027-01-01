import { api } from "../api.js?v=5.1.0";
import { h, icon, chartJs, barChart, lineChart, empty, MOOD_LABELS } from "../ui.js?v=5.1.0";

const COLORS = ["#8b7cff", "#38bdf8", "#2dd4bf", "#fbbf24", "#f472b6", "#60a5fa", "#a78bfa", "#fb7185"];

export async function analyticsView(view) {
  let days = 30;
  const box = h("div", { class: "stack lg" });
  const tabs = h("div", { class: "row wrap sp" });

  async function draw() {
    const pills = h("div", { class: "pills" },
      [[7, "7D"], [30, "30D"], [90, "90D"], [365, "1Y"]].map(([n, l]) =>
        h("button", { type: "button", class: "chip" + (days === n ? " on" : ""), onclick: () => { days = n; draw(); } }, l)));
    tabs.replaceChildren(
      pills,
      h("div", { class: "row wrap" },
        h("span", { class: "tag ok" }, "Live SQLite Records"),
        h("a", { class: "btn sm", href: `/api/analytics/export?days=${days}`, download: "" }, icon("download", 14), "Export JSON")));

    const a = await api("/api/analytics?days=" + days);
    const s = a.stats, act = a.activity, js = a.journal_stats || { count: 0, tags: [], topics: [] }, sh = a.scale_history || {};
    const stat = (val, label) => h("div", { class: "glass stat anim-item", style: { padding: "16px" } },
      h("b", typeof val === "number" ? { "data-count": String(val) } : {}, String(val ?? "–")),
      h("span", { class: "tiny muted" }, label));

    const scaleKeys = Object.keys(sh);
    const assessmentChart = scaleKeys.length
      ? chartJs({
          type: "line",
          data: {
            labels: sh[scaleKeys[0]].map((x) => x.date),
            datasets: scaleKeys.map((k, idx) => ({
              label: sh[k][0].name,
              data: sh[k].map((x) => x.total),
              borderColor: COLORS[idx % COLORS.length],
              backgroundColor: COLORS[idx % COLORS.length],
              tension: 0.3,
              borderWidth: 2.5,
            })),
          },
          options: { scales: { y: { beginAtZero: true } } },
        }, { label: "Assessment score trajectories" })
      : empty("Finish an assessment with PHQ-9, GAD-7, PSS-10, or ISI to graph screening trajectories.");

    const moodSleepChart = a.mood.length > 1
      ? lineChart(
          a.mood.map((r) => r.day.slice(5)),
          [
            { name: "Mood (1–5)", color: "#8b7cff", values: a.mood.map((r) => r.mood) },
            ...(a.mood.some((r) => r.stress) ? [{ name: "Stress (1–5)", color: "#fbbf24", values: a.mood.map((r) => r.stress || 0) }] : []),
            ...(a.mood.some((r) => r.sleep_hours != null) ? [{ name: "Sleep (hrs)", color: "#38bdf8", values: a.mood.map((r) => r.sleep_hours || 0) }] : []),
          ],
          { title: "Daily mood, stress, and sleep" },
        )
      : empty("Log 2+ check-ins in this timeframe to plot your daily mood, sleep, and stress curves.");

    const distChart = s.count
      ? chartJs({
          type: "doughnut",
          data: {
            labels: MOOD_LABELS,
            datasets: [{ data: s.distribution.map((x) => x.count), backgroundColor: ["#fb7185", "#fbbf24", "#eab308", "#2dd4bf", "#38bdf8"], borderWidth: 0 }],
          },
          options: { plugins: { legend: { position: "bottom" } } },
        }, { label: "Mood distribution" })
      : empty("No mood check-ins recorded in this window.");

    const journalTopicsChart = js.topics.length
      ? chartJs({
          type: "polarArea",
          data: {
            labels: js.topics.map((x) => x.topic),
            datasets: [{ data: js.topics.map((x) => x.count), backgroundColor: COLORS.map((c) => c + "b0"), borderWidth: 0 }],
          },
          options: { plugins: { legend: { position: "bottom" } } },
        }, { label: "Journal psychology topic distribution" })
      : empty("Write journal entries to visualize psychology topic distribution.");

    const habitsChart = s.habits && s.habits.length
      ? barChart(s.habits.map((x) => ({ label: x.habit, value: x.count })), { title: "Habit tracking frequency" })
      : empty("Check off habits in Mood Studio to track habit streaks.");

    box.replaceChildren(
      a.demo ? h("div", { class: "banner" }, h("b", {}, "DEMO DATA"), " Sample metrics shown.") : null,
      h("div", { class: "stats" },
        stat(a.totals.checkins, "Total Check-ins"),
        stat(a.totals.journal, "Journal Entries"),
        stat(a.totals.reports, "Assessments"),
        stat(a.totals.chats, "Conversations"),
        stat(a.totals.selfcare, "Self-Care"),
        stat(s.average, `Avg Mood (${days}d)`),
        stat(s.avg_sleep_hours != null ? `${s.avg_sleep_hours}h` : "–", "Avg Sleep"),
        stat(s.avg_stress != null ? `${s.avg_stress}/5` : "–", "Avg Stress")),
      h("div", { class: "bento" },
        h("div", { class: "glass span-12 stack anim-item" },
          h("h3", {}, "Mood, Stress & Sleep Intelligence"),
          moodSleepChart),
        h("div", { class: "glass span-6 stack anim-item" }, h("h3", {}, "Emotion / Mood Distribution"), distChart),
        h("div", { class: "glass span-6 stack anim-item" }, h("h3", {}, "Weekday Mood Averages"),
          s.weekday.length ? barChart(s.weekday.map((x) => ({ label: x.day, value: x.avg })), { max: 5, title: "Weekday averages" }) : empty("Needs 2+ check-ins on a weekday.")),
        h("div", { class: "glass span-6 stack anim-item" }, h("h3", {}, "Assessment Screening Trajectories"), assessmentChart),
        h("div", { class: "glass span-6 stack anim-item" }, h("h3", {}, "Journal Topic Distribution"), journalTopicsChart),
        h("div", { class: "glass span-12 stack anim-item" },
          h("h3", {}, "8-Week Personal Wellness Momentum"),
          lineChart(act.weeks, [
            { name: "Check-ins", color: "#8b7cff", values: act.checkins },
            { name: "Journal", color: "#38bdf8", values: act.journal },
            { name: "Companion", color: "#f472b6", values: act.chat_messages },
            { name: "Self-care", color: "#2dd4bf", values: act.selfcare },
            { name: "Assessments", color: "#fbbf24", values: act.assessments },
          ], { title: "Weekly wellness momentum" })),
        h("div", { class: "glass span-6 stack anim-item" }, h("h3", {}, "Habit Tracking"), habitsChart),
        h("div", { class: "glass span-6 stack anim-item" },
          h("h3", {}, "Companion Emotion Signals"),
          a.chat_emotions.messages_analyzed
            ? h("div", { class: "stack", style: { gap: "6px" } },
                a.chat_emotions.emotions.length
                  ? a.chat_emotions.emotions.map((e) => h("div", { class: "row sp" }, h("span", {}, e.name), h("span", { class: "tag" }, e.count + " msgs")))
                  : empty("No emotion signals counted yet."),
                h("p", { class: "tiny muted" }, "Computed from your own saved companion messages."))
            : empty("Start a saved companion chat to see detected emotion frequencies."))),
      h("p", { class: "tiny muted" }, a.note));
  }

  view.append(
    h("div", { class: "stack", style: { marginBottom: "18px" } },
      h("h1", {}, "Analytic Dashboard"),
      h("p", { class: "muted" }, "Interactive Chart.js insights computed strictly from your real SQLite records.")),
    h("div", { class: "stack lg" }, tabs, box));
  await draw();
}
