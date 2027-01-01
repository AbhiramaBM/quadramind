import { api } from "../api.js";
import { h, toast, today, barChart, lineChart, MOOD_LABELS, empty } from "../ui.js";
import { app, setUser } from "../app.js";

const TAGS = ["work", "study", "family", "friends", "health", "sleep", "money", "alone", "tired", "calm"];
const HABITS = ["exercise", "hydration", "breaks", "sunlight", "reading", "journaling", "breathing", "social"];
const pad = (n) => String(n).padStart(2, "0");
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

export async function moodView(view) {
  const [rows, ins] = await Promise.all([api("/api/mood?days=800"), api("/api/mood/insights")]);
  const byDay = Object.fromEntries(rows.map((r) => [r.day, r]));
  let sel = today();
  let cursor = new Date(); cursor.setDate(1);
  let range = 30;

  const formBox = h("div", { class: "card stack" });
  const calBox = h("div", { class: "card stack" });
  const histBox = h("div", { class: "stack lg" });

  function scale(label, key, st, hint) {
    const row = h("div", { class: "moods", role: "radiogroup", "aria-label": label }, MOOD_LABELS.map((f, i) =>
      h("button", {
        type: "button", role: "radio", "aria-checked": String(st[key] === i + 1), class: st[key] === i + 1 ? "on" : "", title: f,
        onclick: () => {
          st[key] = st[key] === i + 1 && key !== "mood" ? 0 : i + 1;
          row.querySelectorAll("button").forEach((b, j) => { b.classList.toggle("on", st[key] === j + 1); b.setAttribute("aria-checked", String(st[key] === j + 1)); });
        },
      }, h("b", {}, String(i + 1)), h("span", { class: "tiny" }, f))));
    return h("div", { class: "stack", style: { gap: "6px" } }, h("b", {}, label, hint ? h("span", { class: "muted small", style: { fontWeight: 400 } }, " " + hint) : null), row);
  }

  function drawForm() {
    const e = byDay[sel];
    const st = {
      mood: e ? e.mood : 0,
      intensity: e ? e.intensity || 0 : 0,
      energy: e ? e.energy || 0 : 0,
      sleep: e ? e.sleep || 0 : 0,
      stress: e ? e.stress || 0 : 0,
      tags: new Set(e ? e.tags : []),
      habits: new Set(e ? (e.habits || []) : []),
    };
    const sleepHrs = h("input", { class: "input", type: "number", min: 0, max: 24, step: 0.5, placeholder: "e.g. 7.5", value: e && e.sleep_hours != null ? e.sleep_hours : "", style: { width: "130px" } });
    const note = h("textarea", { class: "input", rows: 3, maxlength: 500, placeholder: "Anything you want to remember about this day? (optional)" });
    note.value = e ? e.note : "";
    const label = sel === today() ? "Today" : new Date(sel + "T00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

    formBox.replaceChildren(
      h("h3", {}, e ? `${label}: update check-in` : `${label}: how are you feeling?`),
      scale("Mood", "mood", st),
      scale("Emotional intensity", "intensity", st, "(optional)"),
      scale("Energy", "energy", st, "(optional)"),
      scale("Stress level", "stress", st, "(1 = low, 5 = very high, optional)"),
      h("label", { class: "row wrap small" }, h("b", {}, "Hours slept last night:"), sleepHrs),
      h("div", { class: "stack", style: { gap: "6px" } },
        h("b", { class: "small" }, "Context tags"),
        h("div", { class: "pills" }, TAGS.map((g) => h("button", {
          type: "button", class: "chip" + (st.tags.has(g) ? " on" : ""), "aria-pressed": String(st.tags.has(g)),
          onclick: (ev) => { st.tags.has(g) ? st.tags.delete(g) : st.tags.add(g); ev.currentTarget.classList.toggle("on"); },
        }, g)))),
      h("div", { class: "stack", style: { gap: "6px" } },
        h("b", { class: "small" }, "Daily habits completed"),
        h("div", { class: "pills" }, HABITS.map((g) => h("button", {
          type: "button", class: "chip" + (st.habits.has(g) ? " on" : ""), "aria-pressed": String(st.habits.has(g)),
          onclick: (ev) => { st.habits.has(g) ? st.habits.delete(g) : st.habits.add(g); ev.currentTarget.classList.toggle("on"); },
        }, g)))),
      note,
      h("div", { class: "row wrap" },
        h("button", {
          class: "btn primary", type: "button",
          onclick: async () => {
            if (!st.mood) return toast("Pick a mood from 1 to 5 first.");
            try {
              await api("/api/mood", {
                method: "PUT",
                body: {
                  day: sel, mood: st.mood, intensity: st.intensity || null, energy: st.energy || null,
                  sleep: st.sleep || null, stress: st.stress || null,
                  sleep_hours: sleepHrs.value !== "" ? Number(sleepHrs.value) : null,
                  habits: [...st.habits], tags: [...st.tags], note: note.value,
                },
              });
              toast("Saved.");
              location.reload();
            } catch (x) { toast(x.message); }
          },
        }, "Save check-in"),
        e ? h("button", { class: "btn ghost danger", type: "button", onclick: async () => { if (confirm("Remove this check-in?")) { await api("/api/mood/" + sel, { method: "DELETE" }); location.reload(); } } }, "Remove") : null));
  }

  function drawCal() {
    const y = cursor.getFullYear(), m = cursor.getMonth();
    const first = (new Date(y, m, 1).getDay() + 6) % 7;
    const days = new Date(y, m + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < first; i++) cells.push(h("span", { class: "blank" }));
    for (let d = 1; d <= days; d++) {
      const key = iso(y, m, d), e = byDay[key], future = key > today();
      cells.push(h("button", {
        type: "button", disabled: future, "aria-label": `${key}${e ? ", mood " + e.mood : ""}`,
        class: [e ? "m" + e.mood : "", key === today() ? "today" : "", key === sel ? "sel" : ""].join(" "),
        onclick: () => { sel = key; drawForm(); drawCal(); formBox.scrollIntoView({ behavior: "smooth" }); },
      }, String(d)));
    }
    const monthName = cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    calBox.replaceChildren(
      h("div", { class: "row sp" },
        h("button", { class: "btn ghost sm", type: "button", "aria-label": "Previous month", onclick: () => { cursor.setMonth(cursor.getMonth() - 1); drawCal(); } }, "‹"),
        h("h3", {}, monthName),
        h("button", { class: "btn ghost sm", type: "button", "aria-label": "Next month", onclick: () => { cursor.setMonth(cursor.getMonth() + 1); drawCal(); } }, "›")),
      h("div", { class: "cal" }, ["M", "T", "W", "T", "F", "S", "S"].map((x) => h("div", { class: "dow" }, x)), cells),
      h("div", { class: "legend" }, MOOD_LABELS.map((l, i) => h("span", {}, h("i", { class: "m" + (i + 1), style: { background: ["#f3c7d1", "#f6dcc9", "#efe9c4", "#cfe9d9", "#b4e0cc"][i] } }), l))));
  }

  function drawHistory() {
    const since = new Date(); since.setDate(since.getDate() - range);
    const sub = rows.filter((r) => new Date(r.day + "T00:00") >= since);
    const rangeBtns = h("div", { class: "pills" }, [[7, "Week"], [30, "Month"], [90, "3 months"]].map(([n, l]) => h("button", { type: "button", class: "chip" + (range === n ? " on" : ""), onclick: () => { range = n; drawHistory(); } }, l)));
    const dist = ins.distribution.map((x, i) => ({ label: MOOD_LABELS[i], value: x.count }));
    histBox.replaceChildren(
      h("div", { class: "card stack" }, h("div", { class: "row sp wrap" }, h("h3", {}, "Mood history"), rangeBtns),
        sub.length > 1 ? lineChart(sub.map((r) => r.day.slice(5)), [{ name: "Mood (1 to 5)", color: "#7464e8", values: sub.map((r) => r.mood) }], { title: "Mood history", max: 5 }) : empty("Two or more check-ins in this period will draw a line here.")),
      h("div", { class: "grid2" },
        h("div", { class: "card stack" }, h("h3", {}, "Mood distribution"), ins.count ? barChart(dist, { title: "Mood distribution, last 90 days" }) : empty("Appears after your first check-in."), ins.count ? h("p", { class: "tiny muted" }, `Last 90 days, ${ins.count} check-ins, average ${ins.average} out of 5.`) : null),
        h("div", { class: "card stack" }, h("h3", {}, "Patterns in your check-ins"), patterns(ins))));
  }

  const rem = h("input", { class: "input", type: "time", value: app.user.reminder_time || "", "aria-label": "Daily reminder time", style: { width: "auto" } });
  const reminder = h("div", { class: "card stack" }, h("h3", {}, "Daily reminder"),
    h("p", { class: "small muted" }, "A gentle reminder appears while QuadraMinds is open in your browser."),
    h("div", { class: "row wrap" }, rem,
      h("button", { class: "btn", type: "button", onclick: async () => { try { setUser(await api("/api/account", { method: "PUT", body: { reminder_time: rem.value } })); toast(rem.value ? "Reminder set." : "Reminder turned off."); } catch (x) { toast(x.message); } } }, "Save"),
      "Notification" in window && Notification.permission === "default" ? h("button", { class: "btn ghost", type: "button", onclick: async () => { const r = await Notification.requestPermission(); toast(r === "granted" ? "Browser notifications allowed." : "Browser notifications stay off."); } }, "Allow browser notifications") : null));

  view.append(
    h("div", { class: "hero" }, h("h1", {}, "Mood & Wellness Tracker"), h("p", { class: "muted" }, "Track daily mood, emotional intensity, sleep hours, stress, and positive habits.")),
    h("div", { class: "stack lg" }, h("div", { class: "grid2" }, formBox, calBox), histBox, reminder));
  drawForm(); drawCal(); drawHistory();
}

function patterns(ins) {
  if (!ins.enough_data) return empty(`Patterns need at least ${ins.needed} check-ins in 90 days (you have ${ins.count}).`);
  const out = [];
  if (ins.trend) out.push(h("p", {}, `Average mood: ${ins.trend.this_week} this week, ${ins.trend.last_week} the week before.`));
  const wd = ins.weekday;
  if (wd.length >= 3) {
    const lo = [...wd].sort((a, b) => a.avg - b.avg)[0], hi = [...wd].sort((a, b) => b.avg - a.avg)[0];
    if (hi.avg - lo.avg >= 0.5) out.push(h("p", {}, `${lo.day} tends to be lowest (${lo.avg}) and ${hi.day} highest (${hi.avg}).`));
  }
  const tg = ins.tags;
  if (tg.length >= 2) {
    const lo = tg[0], hi = tg[tg.length - 1];
    if (hi.avg - lo.avg >= 0.5) out.push(h("p", {}, `Days tagged "${lo.tag}" average ${lo.avg}; days tagged "${hi.tag}" average ${hi.avg}.`));
  }
  out.push(h("p", { class: "tiny muted" }, "Averages of your own entries only."));
  return h("div", { class: "stack", style: { gap: "8px" } }, out.length > 1 ? out : [h("p", { class: "muted small" }, "No clear differences between days or tags yet."), ...out]);
}
