import { api } from "../api.js";
import { h, icon, barChart, dateText, toast, today, MOOD_LABELS, empty } from "../ui.js";
import { app, toggleTheme } from "../app.js";

export function aiNotice() {
  const s = app.status;
  if (!s || (s.knowledge && s.knowledge.ready)) return null;
  return h("div", { class: "banner", role: "status" },
    h("h3", {}, "Knowledge base is empty"),
    h("p", { class: "small" }, "Add or import psychology entries in the Knowledge Base to power grounded Companion replies."));
}

export async function dashboardView(view) {
  const [d, rec, kbData, assessList] = await Promise.all([
    api("/api/dashboard"),
    api("/api/selfcare/recommend"),
    api("/api/knowledge?limit=3&verified_only=true"),
    api("/api/assess"),
  ]);

  const name = app.user.name;
  const hr = new Date().getHours();
  const hello = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const todayFormatted = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const rt = app.user.reminder_time;
  const now = new Date();
  const due = rt && !d.today && `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}` >= rt;
  const openAssess = assessList.filter((a) => a.status !== "report").length;

  // Notifications list built strictly from real state
  const notifs = [];
  if (due) notifs.push({ text: `Daily mood reminder (${rt}): you haven't checked in yet today.`, href: "#/mood" });
  if (!app.user.email_verified) notifs.push({ text: "Your email is not verified yet. Verify it in Settings.", href: "#/settings" });
  if (openAssess) notifs.push({ text: `You have ${openAssess} unfinished psychological assessment${openAssess > 1 ? "s" : ""}.`, href: "#/history" });
  if (!d.today) notifs.push({ text: "Log today's mood to keep your streak and analytics accurate.", href: "#/mood" });

  const pop = h("div", { class: "popover hidden stack", role: "region", "aria-label": "Notifications" },
    h("b", { class: "small" }, "Notifications"),
    notifs.length ? notifs.map((n) => h("a", { class: "item link", href: n.href, style: { padding: "10px 12px" } }, h("span", { class: "small" }, n.text))) : empty("You're all caught up."));
  const notifBtn = h("button", {
    class: "btn ghost icon", type: "button", "aria-label": "Notifications",
    onclick: () => pop.classList.toggle("hidden"),
  }, icon("bell", 18), notifs.length ? h("span", { class: "notif-dot" }) : null);

  const dark = document.documentElement.dataset.theme === "dark";
  const topbar = h("div", { class: "topbar" },
    h("div", { class: "stack", style: { gap: "2px" } },
      h("b", {}, name ? `${hello}, ${name}` : hello),
      h("span", { class: "tiny muted" }, todayFormatted)),
    h("div", { class: "row" },
      h("a", { class: "chip", href: "#/settings", style: { textDecoration: "none" } }, app.user.name || app.user.email),
      h("button", { class: "btn ghost icon", type: "button", title: "Toggle theme", "aria-label": "Toggle theme", onclick: toggleTheme }, icon(dark ? "sun" : "moon", 18)),
      h("div", { class: "notif-wrap" }, notifBtn, pop)));

  const s = app.status;
  const kbCount = s?.knowledge?.entries || 40;
  const modeLabel = s?.llm?.configured ? `Hosted Adapter (${s.llm.model})` : `Retrieval Mode (${kbCount} verified concepts)`;

  const hero = h("div", { class: "hero-card reveal" },
    h("div", { class: "stack" },
      h("span", { class: "tag" }, modeLabel),
      h("h1", {}, "Your Psychology & Wellness Companion"),
      h("p", { class: "muted" }, "Talk with QuadraMinds Companion grounded in curated cognitive, behavioural, sleep, and mindfulness psychology—or explore assessments, mood trends, and reflections."),
      h("div", { class: "row wrap" },
        h("a", { class: "btn primary", href: "#/companion" }, icon("chat", 17), "Start Conversation"),
        h("a", { class: "btn", href: "#/knowledge" }, icon("brain", 17), "Explore Psychology"))),
    h("div", { class: "hero-orb", "aria-hidden": "true" },
      h("div", { class: "ring" }),
      h("div", { class: "ring r2" }),
      h("div", { class: "core" }, icon("brain", 34))));

  const quickActions = [
    ["/companion", "chat", "Chat with Companion", "Evidence-grounded guidance"],
    ["/assess", "clip", "Start Assessment", "PHQ-9, GAD-7, PSS-10, ISI"],
    ["/mood", "heart", "Mood Check-in", "Mood, sleep, stress & habits"],
    ["/journal", "book", "Write Journal", "Private reflections & themes"],
    ["/knowledge", "brain", "Explore Psychology", "20 curated topic areas"],
    ["/analytics", "chart", "View Analytics", "Interactive Chart.js graphs"],
  ];

  const quickGrid = h("div", { class: "quick-grid reveal" }, quickActions.map(([href, ic, title, sub]) =>
    h("a", { class: "quick-card", href: "#" + href },
      h("div", { class: "qico" }, icon(ic, 20)),
      h("b", { class: "small" }, title),
      h("span", { class: "tiny muted" }, sub))));

  const quickMood = h("div", { class: "moods", role: "group", "aria-label": "Quick check-in" }, MOOD_LABELS.map((l, i) =>
    h("button", {
      type: "button", class: d.today && d.today.mood === i + 1 ? "on" : "", title: l,
      onclick: async () => {
        await api("/api/mood", { method: "PUT", body: { day: today(), mood: i + 1, tags: d.today ? d.today.tags : [], note: d.today ? d.today.note : "", intensity: d.today ? d.today.intensity : null, energy: d.today ? d.today.energy : null, sleep: d.today ? d.today.sleep : null, stress: d.today ? d.today.stress : null, sleep_hours: d.today ? d.today.sleep_hours : null, habits: d.today ? d.today.habits : [] } });
        toast("Check-in saved.");
        location.reload();
      },
    }, h("b", {}, String(i + 1)), h("span", { class: "tiny" }, l))));

  const weekItems = d.week.map((m) => ({ label: new Date(m.day + "T00:00").toLocaleDateString(undefined, { weekday: "short" }), value: m.mood }));
  const tr = d.trend;

  const learningCards = h("div", { class: "card stack reveal" },
    h("div", { class: "row sp wrap" },
      h("h3", {}, "Psychology Learning Highlights"),
      h("a", { class: "small", href: "#/knowledge" }, "Browse all 20 topics")),
    h("div", { class: "grid3" }, (kbData.items || []).map((k) =>
      h("div", { class: "card flat stack", style: { background: "var(--surface-2)", padding: "16px" } },
        h("span", { class: "tag" }, k.topic),
        h("b", {}, k.concept_title),
        h("p", { class: "small muted" }, k.detailed_explanation.slice(0, 120) + "..."),
        h("span", { class: "tiny muted" }, `${k.source_title} (${k.author}, ${k.publication_year})`)))));

  view.append(
    topbar,
    h("div", { class: "stack lg" },
      aiNotice(),
      due ? h("div", { class: "banner-top", role: "status" }, `Reminder (${rt}): you have not logged a mood check-in today.`) : null,
      hero,
      quickGrid,
      h("div", { class: "grid2 reveal" },
        h("div", { class: "card stack" },
          h("div", { class: "row sp" }, h("h3", {}, d.today ? `Today: ${MOOD_LABELS[d.today.mood - 1]}` : "How are you today?"), h("a", { class: "small", href: "#/mood" }, "Full tracker")),
          quickMood,
          d.week.length ? barChart(weekItems, { max: 5, title: "Mood, last 7 days" }) : empty("Your last 7 days will appear here after your first check-in.")),
        h("div", { class: "card stack" },
          h("h3", {}, "Personal Insight & Weekly Progress"),
          h("div", { class: "stats" }, [
            ["checkins", "check-ins"],
            ["journal", "journal entries"],
            ["chat_messages", "companion messages"],
            ["selfcare", "self-care done"],
          ].map(([k, l]) => h("div", { class: "stat" }, h("b", {}, String(d.this_week[k])), h("span", { class: "muted small" }, l)))),
          tr
            ? h("p", { class: "small" }, `Average mood this week is ${tr.this_week} out of 5 vs. ${tr.last_week} last week (${tr.n_this} and ${tr.n_last} check-ins).`)
            : h("p", { class: "muted small" }, d.streak ? `Current streak: ${d.streak} day${d.streak > 1 ? "s" : ""}. ` : "", "Week-on-week trend unlocks once you have 3+ check-ins in each of two weeks."),
          rec.items.length ? h("div", { class: "stack", style: { gap: "6px" } },
            h("b", { class: "small" }, "Recommended self-care"),
            rec.items.slice(0, 2).map((a) => h("a", { class: "item link", href: "#/selfcare" },
              h("div", { class: "grow" }, h("b", { class: "small" }, a.title), h("p", { class: "tiny muted" }, a.reasons[0])),
              h("span", { class: "tag" }, a.minutes + " min")))) : null)),
      learningCards,
      h("div", { class: "grid3 reveal" },
        recent("Recent journal", "#/journal", d.journal.map((j) => ({ href: "#/journal", a: j.title || "Untitled", b: dateText(j.created) })), "No entries yet."),
        recent("Recent conversations", "#/companion", d.chats.map((c) => ({ href: "#/companion/" + c.id, a: c.title, b: dateText(c.updated) })), "No chats yet."),
        recent("Latest assessments", "#/reports", d.reports.map((r) => ({ href: "#/report/" + r.id, a: r.title, b: dateText(r.created) })), "No reports yet."))));
}

function recent(title, all, rows, none) {
  return h("div", { class: "card stack" },
    h("div", { class: "row sp" }, h("h3", {}, title), h("a", { class: "small", href: all }, "All")),
    rows.length ? h("div", { class: "stack", style: { gap: "10px" } }, rows.map((r) =>
      h("a", { href: r.href, style: { color: "inherit", textDecoration: "none" } },
        h("div", { style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, r.a),
        h("div", { class: "tiny muted" }, r.b)))) : empty(none));
}
