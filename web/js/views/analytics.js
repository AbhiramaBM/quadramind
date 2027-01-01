import { api } from "../api.js";
import { h, icon, chartJs, barChart, lineChart, empty, MOOD_LABELS } from "../ui.js";

const COLORS = ["#7464e8", "#4c84f0", "#4fae8c", "#e0a24f", "#d98ab5", "#6bc5d2", "#9b8df5", "#f08099"];

export async function analyticsView(view) {
  let days = 30;
  const box = h("div", { class: "stack lg" });
  const tabs = h("div", { class: "pills" });

  async function draw() {
    tabs.replaceChildren(
      ...[
        [7, "7 days"],
        [30, "30 days"],
        [90, "90 days"],
        [365, "A year"],
      ].map(([n, l]) => h("button", { type: "button", class: "chip" + (days === n ? " on" : ""), onclick: () => { days = n; draw(); } }, l)),
      h("a", { class: "btn sm", href: `/api/analytics/export?days=${days}`, download: "", style: { marginLeft: "auto" } }, icon("download", 14), "Export JSON"),
    );

    const a = await api("/api/analytics?days=" + days);
    const s = a.stats, act = a.activity, js = a.journal_stats || { count: 0, tags: [], topics: [] }, sh = a.scale_history || {};
    const stat = (n, l) => h("div", { class: "stat card" }, h("b", {}, String(n ?? "–")), h("span", { class: "muted small" }, l));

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
              tension: 0.28,
              borderWidth: 2.5,
            })),
          },
          options: { scales: { y: { beginAtZero: true } } },
        }, { label: "Historical assessment screening scores" })
      : empty("Complete an assessment with PHQ-9, GAD-7, PSS-10, or ISI to plot score history here.");

    const moodSleepChart = a.mood.length > 1
      ? lineChart(
          a.mood.map((r) => r.day.slice(5)),
          [
            { name: "Mood (1-5)", color: "#7464e8", values: a.mood.map((r) => r.mood) },
            ...(a.mood.some((r) => r.stress) ? [{ name: "Stress (1-5)", color: "#e0a24f", values: a.mood.map((r) => r.stress || 0) }] : []),
            ...(a.mood.some((r) => r.sleep_hours != null) ? [{ name: "Sleep (hrs)", color: "#4c84f0", values: a.mood.map((r) => r.sleep_hours || 0) }] : []),
          ],
          { title: "Mood, stress, and sleep over time" },
        )
      : empty("Two or more check-ins in this period will plot your daily mood, stress, and sleep trend.");

    const distChart = s.count
      ? chartJs({
          type: "doughnut",
          data: {
            labels: MOOD_LABELS,
            datasets: [{ data: s.distribution.map((x) => x.count), backgroundColor: ["#f08099", "#e0a24f", "#d7c97a", "#6bc5a3", "#4fae8c"], borderWidth: 0 }],
          },
          options: { plugins: { legend: { position: "bottom" } } },
        }, { label: "Mood distribution" })
      : empty("No check-ins in this period.");

    const journalTopicsChart = js.topics.length
      ? barChart(js.topics.map((x) => ({ label: x.topic.slice(0, 16), value: x.count })), { title: "Journal psychology topics" })
      : empty("Write journal entries to see recorded topic distribution.");

    const habitsChart = s.habits && s.habits.length
      ? barChart(s.habits.map((x) => ({ label: x.habit, value: x.count })), { title: "Tracked habits" })
      : empty("Select daily habits during mood check-ins to track habit frequency.");

    box.replaceChildren(
      a.demo ? h("div", { class: "banner" }, h("b", {}, "DEMO DATA"), " Sample metrics are shown for preview only.") : null,
      h("div", { class: "stats" },
        stat(a.totals.checkins, "check-ins total"),
        stat(a.totals.journal, "journal entries"),
        stat(a.totals.reports, "assessments finished"),
        stat(a.totals.chats, "saved chats"),
        stat(a.totals.selfcare, "self-care done"),
        stat(s.average, `avg mood (${days}d)`),
        stat(s.avg_sleep_hours != null ? `${s.avg_sleep_hours}h` : "–", "avg sleep"),
        stat(s.avg_stress != null ? `${s.avg_stress}/5` : "–", "avg stress")),
      h("div", { class: "card stack" },
        h("h3", {}, "Mood, Sleep & Stress Trends"),
        moodSleepChart),
      h("div", { class: "grid2" },
        h("div", { class: "card stack" }, h("h3", {}, "Emotion / Mood Distribution"), distChart),
        h("div", { class: "card stack" }, h("h3", {}, "Average Mood by Weekday"), s.weekday.length ? barChart(s.weekday.map((x) => ({ label: x.day, value: x.avg })), { max: 5, title: "Average by weekday" }) : empty("Shown once a weekday has at least 2 check-ins."))),
      h("div", { class: "grid2" },
        h("div", { class: "card stack" }, h("h3", {}, "Assessment Screening History"), assessmentChart),
        h("div", { class: "card stack" }, h("h3", {}, "Journal Topic Distribution"), journalTopicsChart)),
      h("div", { class: "card stack" },
        h("h3", {}, "Personal Wellness — 8-Week Activity"),
        h("p", { class: "small muted" }, "Recorded database counts across check-ins, journal, companion, self-care, and assessments."),
        lineChart(act.weeks, [
          { name: "Check-ins", color: "#7464e8", values: act.checkins },
          { name: "Journal", color: "#4c84f0", values: act.journal },
          { name: "Companion messages", color: "#d98ab5", values: act.chat_messages },
          { name: "Self-care", color: "#4fae8c", values: act.selfcare },
          { name: "Assessments", color: "#e0a24f", values: act.assessments },
        ], { title: "Weekly wellness activity" })),
      h("div", { class: "grid2" },
        h("div", { class: "card stack" }, h("h3", {}, "Habit Tracking"), habitsChart),
        h("div", { class: "card stack" },
          h("h3", {}, "Feelings in Companion Chats"),
          a.chat_emotions.messages_analyzed
            ? h("div", { class: "stack", style: { gap: "6px" } },
                a.chat_emotions.emotions.length
                  ? a.chat_emotions.emotions.map((e) => h("div", { class: "row sp" }, h("span", {}, e.name), h("span", { class: "muted small" }, e.count + " messages")))
                  : empty("No emotion words detected."),
                h("p", { class: "tiny muted" }, "Word-list counts from your saved messages."))
            : empty("Appears after chatting with saved chats enabled."))),
      h("p", { class: "tiny muted" }, a.note));
  }

  view.append(
    h("div", { class: "hero" },
      h("h1", {}, "Wellness & Psychology Analytics"),
      h("p", { class: "muted" }, "Interactive Chart.js visualizations computed strictly from your real database records.")),
    h("div", { class: "stack lg" }, tabs, box));
  await draw();
}
