import { api } from "../api.js?v=5.1.0";
import { h, icon, lineChart, dateText, toast, today, MOOD_LABELS, empty } from "../ui.js?v=5.1.0";
import { app } from "../app.js?v=5.1.0";

export function aiNotice() {
  const s = app.status;
  if (!s || (s.knowledge && s.knowledge.ready)) return null;
  return h("div", { class: "banner", role: "status" },
    h("h3", {}, "Knowledge base empty"),
    h("p", { class: "small" }, "Add or import psychology concepts in Psychology KB to power Companion replies."));
}

export async function dashboardView(view) {
  const [d, rec, kbData, assessList] = await Promise.all([
    api("/api/dashboard"),
    api("/api/selfcare/recommend"),
    api("/api/knowledge?limit=4&verified_only=true"),
    api("/api/assess"),
  ]);

  const name = app.user.name;
  const hr = new Date().getHours();
  const hello = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const todayStr = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const rt = app.user.reminder_time;
  const now = new Date();
  const due = rt && !d.today && `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}` >= rt;
  const openAssess = assessList.filter((a) => a.status !== "report").length;

  const hero = h("div", { class: "neural-hero span-12 tilt-3d anim-item" },
    h("div", { class: "stack" },
      h("div", { class: "row wrap" },
        h("span", { class: "tag" }, todayStr),
        d.streak ? h("span", { class: "tag ok" }, `${d.streak}-day check-in streak`) : null,
        openAssess ? h("a", { class: "tag warn", href: "#/history", style: { textDecoration: "none" } }, `${openAssess} assessment in progress`) : null),
      h("h1", {}, name ? `${hello}, ${name}` : hello),
      h("p", { class: "muted", style: { maxWidth: "580px" } }, "Welcome to your neural psychology & wellness command center. Talk with QuadraMinds Companion, run adaptive screenings, or inspect live mood & emotional analytics."),
      h("div", { class: "row wrap" },
        h("a", { class: "btn primary", href: "#/companion" }, icon("chat", 17), "Talk to Companion"),
        h("a", { class: "btn", href: "#/analytics" }, icon("chart", 17), "Analytic Dashboard"),
        h("a", { class: "btn", href: "#/assess" }, icon("clip", 17), "Start Assessment"))),
    h("div", { class: "neural-orb", "aria-hidden": "true" },
      h("div", { class: "orbit" }),
      h("div", { class: "orbit o2" }),
      h("div", { class: "core" }, icon("brain", 40))));

  const quickMood = h("div", { class: "moods", role: "group", "aria-label": "Quick daily mood check-in" }, MOOD_LABELS.map((l, i) =>
    h("button", {
      type: "button", class: d.today && d.today.mood === i + 1 ? "on" : "", title: l,
      onclick: async () => {
        await api("/api/mood", {
          method: "PUT",
          body: {
            day: today(), mood: i + 1,
            tags: d.today ? d.today.tags : [], note: d.today ? d.today.note : "",
            intensity: d.today ? d.today.intensity : null, energy: d.today ? d.today.energy : null,
            sleep: d.today ? d.today.sleep : null, stress: d.today ? d.today.stress : null,
            sleep_hours: d.today ? d.today.sleep_hours : null, habits: d.today ? d.today.habits : [],
          },
        });
        toast("Mood pulse logged.");
        location.reload();
      },
    }, h("b", {}, String(i + 1)), h("span", { class: "tiny" }, l))));

  const moodLabels = d.week.map((m) => m.day.slice(5));
  const moodVals = d.week.map((m) => m.mood);
  const moodPanel = h("div", { class: "glass span-7 stack anim-item" },
    h("div", { class: "row sp wrap" },
      h("h3", {}, d.today ? `Today's Pulse: ${MOOD_LABELS[d.today.mood - 1]}` : "Daily Mood Pulse"),
      h("a", { class: "small", href: "#/mood" }, "Open Mood Studio →")),
    quickMood,
    d.week.length > 1
      ? lineChart(moodLabels, [{ name: "7-Day Mood (1–5)", color: "#8b7cff", values: moodVals }], { title: "7-day mood curve", max: 5 })
      : empty("Log check-ins on 2+ days to plot your live emotional curve."));

  const tr = d.trend;
  const statsPanel = h("div", { class: "glass span-5 stack anim-item" },
    h("h3", {}, "Weekly Activity & Progress"),
    h("div", { class: "stats" }, [
      ["checkins", "Check-ins"],
      ["journal", "Journal"],
      ["chat_messages", "Chats"],
      ["selfcare", "Self-Care"],
    ].map(([k, lbl]) => h("div", { class: "glass soft stat", style: { padding: "14px" } },
      h("b", { "data-count": String(d.this_week[k] || 0) }, String(d.this_week[k] || 0)),
      h("span", { class: "tiny muted" }, lbl)))),
    tr
      ? h("div", { class: "glass blue small", style: { padding: "12px 14px" } },
          h("b", {}, "7-Day Trend: "), `${tr.this_week}/5 this week vs ${tr.last_week}/5 last week (${tr.n_this} vs ${tr.n_last} entries).`)
      : h("p", { class: "small muted" }, "Weekly mood comparisons unlock once you record 3+ check-ins in each of two weeks."),
    rec.items.length ? h("a", { class: "item link", href: "#/selfcare" },
      h("div", { class: "grow" }, h("b", { class: "small" }, "Daily Suggestion: " + rec.items[0].title), h("p", { class: "tiny muted" }, rec.items[0].reasons[0])),
      h("span", { class: "tag ok" }, rec.items[0].minutes + "m")) : null);

  const dockTiles = [
    ["/companion", "chat", "Companion Studio", "Context-aware psychology dialogue"],
    ["/analytics", "chart", "Analytic Dashboard", "Multi-chart wellness intelligence"],
    ["/assess", "clip", "Assessment Wizard", "Adaptive check + PHQ-9/GAD-7/PSS-10/ISI"],
    ["/mood", "heart", "Mood & Sleep Studio", "Check-ins, habits, calendar heatmap"],
    ["/journal", "book", "Reflective Journal", "Prompts, privacy lock, theme extraction"],
    ["/knowledge", "brain", "Psychology Library", "20 verified educational domains"],
  ];

  const quickDock = h("div", { class: "dock-grid span-12 anim-item" }, dockTiles.map(([href, ic, title, sub]) =>
    h("a", { class: "dock-tile tilt-3d", href: "#" + href },
      h("div", { class: "ico-pill" }, icon(ic, 20)),
      h("b", { class: "small" }, title),
      h("span", { class: "tiny muted" }, sub))));

  const kbSpotlight = h("div", { class: "glass span-7 stack anim-item" },
    h("div", { class: "row sp wrap" },
      h("h3", {}, "Curated Psychology Spotlight"),
      h("a", { class: "small", href: "#/knowledge" }, "Explore 20 topics →")),
    h("div", { class: "grid2" }, (kbData.items || []).map((k) =>
      h("details", { class: "ref-card" },
        h("summary", {}, h("span", {}, k.concept_title), h("span", { class: "tag" }, k.topic)),
        h("div", { class: "ref-body" },
          h("p", { class: "small" }, k.detailed_explanation),
          h("span", { class: "tiny muted" }, `${k.source_title} · ${k.author} (${k.publication_year})`))))));

  const activityPanel = h("div", { class: "glass span-5 stack anim-item" },
    h("h3", {}, "Recent Activity"),
    recentGroup("Conversations", "#/conversations", d.chats.map((c) => ({ href: "#/companion/" + c.id, a: c.title, b: dateText(c.updated) })), "No conversations yet."),
    recentGroup("Assessments", "#/reports", d.reports.map((r) => ({ href: "#/report/" + r.id, a: r.title, b: dateText(r.created) })), "No completed reports yet."),
    recentGroup("Journal", "#/journal", d.journal.map((j) => ({ href: "#/journal", a: j.title || "Untitled entry", b: dateText(j.created) })), "No journal entries yet."));

  view.append(
    h("div", { class: "stack lg" },
      aiNotice(),
      due ? h("div", { class: "banner", role: "status" }, `Reminder (${rt}): You haven't checked in today yet.`) : null,
      h("div", { class: "bento" }, hero, moodPanel, statsPanel, quickDock, kbSpotlight, activityPanel)));
}

function recentGroup(title, all, rows, none) {
  return h("div", { class: "stack", style: { gap: "6px", paddingTop: "6px", borderTop: "1px solid var(--line)" } },
    h("div", { class: "row sp" }, h("b", { class: "small" }, title), h("a", { class: "tiny", href: all }, "View all")),
    rows.length
      ? rows.slice(0, 2).map((r) => h("a", { class: "item link", href: r.href, style: { padding: "9px 12px" } },
          h("span", { class: "grow small", style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, r.a),
          h("span", { class: "tiny muted" }, r.b)))
      : empty(none));
}
