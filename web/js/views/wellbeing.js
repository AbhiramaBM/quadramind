import { api } from "../api.js";
import { go } from "../router.js";
import { h, toast, tinyChart, today, dateText } from "../ui.js";
import { micWidget } from "../voice.js";
import { app } from "../app.js";

const FACES = ["Very low", "Low", "Okay", "Good", "Great"];
const TAGS = ["work", "study", "family", "friends", "health", "sleep", "money", "alone", "tired", "calm"];

export async function wellbeingView(view, params) {
  const tab = params.tab || "checkin";
  const tabs = h("div", { class: "tabs" }, [["checkin", "Check-in"], ["journal", "Journal"], ["progress", "Progress"]].map(([k, l]) =>
    h("button", { type: "button", class: k === tab ? "on" : "", onclick: () => go("/wellbeing/" + k) }, l)));
  const body = h("div", { class: "stack lg" });
  view.append(h("div", { class: "hero" }, h("h1", {}, "Wellbeing")), tabs, body);
  if (tab === "journal") return journal(body);
  if (tab === "progress") return progress(body);
  return checkin(body);
}

async function checkin(body) {
  const moods = await api("/api/mood?days=60");
  const t = moods.find((m) => m.day === today());
  const st = { mood: t ? t.mood : 0, energy: t ? t.energy : 0, sleep: t ? t.sleep : 0, tags: new Set(t ? t.tags : []) };
  const note = h("textarea", { class: "input", rows: 3, maxlength: 500, placeholder: "Anything you want to remember about today? (optional)" }, t ? t.note : "");
  note.value = t ? t.note : "";
  const scale = (label, key) => {
    const row = h("div", { class: "moods", role: "radiogroup", "aria-label": label }, FACES.map((f, i) => h("button", { type: "button", role: "radio", class: st[key] === i + 1 ? "on" : "", title: f,
      onclick: () => { st[key] = i + 1; row.querySelectorAll("button").forEach((b, j) => b.classList.toggle("on", j === i)); } }, String(i + 1))));
    return h("div", { class: "stack", style: { gap: "6px" } }, h("b", {}, label), row, h("div", { class: "row sp tiny muted" }, h("span", {}, "Very low"), h("span", {}, "Great")));
  };
  body.append(h("div", { class: "card stack" }, h("h3", {}, t ? "Today's check-in (you can change it)" : "How are you today?"),
    scale("Mood", "mood"), scale("Energy", "energy"), scale("Sleep last night", "sleep"),
    h("div", { class: "pills" }, TAGS.map((g) => h("button", { type: "button", class: "chip" + (st.tags.has(g) ? " on" : ""), onclick: (e) => { st.tags.has(g) ? st.tags.delete(g) : st.tags.add(g); e.currentTarget.classList.toggle("on"); } }, g))),
    note,
    h("div", {}, h("button", { class: "btn primary", type: "button", onclick: async () => {
      if (!st.mood) return toast("Pick a mood from 1 to 5 first.");
      await api("/api/mood", { method: "PUT", body: { day: today(), mood: st.mood, energy: st.energy || null, sleep: st.sleep || null, tags: [...st.tags], note: note.value } });
      toast("Check-in saved."); go("/wellbeing/progress");
    } }, "Save check-in"))));
}

async function journal(body) {
  const list = await api("/api/journal");
  const title = h("input", { class: "input", placeholder: "Title (optional)", maxlength: 120 });
  const text = h("textarea", { class: "input", rows: 6, placeholder: "Write freely. Only you can see this.", maxlength: 20000 });
  let editing = null;
  const save = h("button", { class: "btn primary", type: "button", onclick: async () => {
    if (!text.value.trim()) return toast("Write something first.");
    const b = { title: title.value, body: text.value };
    if (editing) await api("/api/journal/" + editing, { method: "PUT", body: b }); else await api("/api/journal", { method: "POST", body: b });
    go("/wellbeing/journal");
  } }, "Save entry");
  body.append(h("div", { class: "card stack" }, h("h3", {}, "New entry"), title, text,
    h("div", { class: "row" }, save, micWidget(() => app.user.language, (t) => { text.value = (text.value + " " + t).trim(); }))),
    list.length ? h("div", { class: "list" }, list.map((j) => h("div", { class: "item" },
      h("div", { class: "grow" }, h("b", {}, j.title || "Untitled"), h("p", { class: "small muted" }, dateText(j.created) + " · " + (j.preview || ""))),
      h("button", { class: "btn ghost sm", type: "button", onclick: async () => { const f = await api("/api/journal/" + j.id); editing = j.id; title.value = f.title; text.value = f.body; window.scrollTo(0, 0); save.textContent = "Update entry"; } }, "Edit"),
      h("button", { class: "btn ghost sm danger", type: "button", onclick: async () => { if (confirm("Delete this entry?")) { await api("/api/journal/" + j.id, { method: "DELETE" }); go("/wellbeing/journal"); } } }, "Delete")))) : h("p", { class: "muted" }, "No entries yet."));
}

async function progress(body) {
  const [p, moods] = await Promise.all([api("/api/progress"), api("/api/mood?days=90")]);
  const stat = (n, l) => h("div", { class: "stat" }, h("b", {}, n ?? "–"), h("span", { class: "muted small" }, l));
  body.append(h("div", { class: "stats" }, stat(p.avg_7d, "average mood, last 7 days"), stat(p.checkin_streak, "day check-in streak"), stat(p.checkins_30d, "check-ins, last 30 days"),
    stat(p.journal_entries, "journal entries"), stat(p.reports, "saved reports"), stat(p.chats, "saved chats")),
    h("div", { class: "card stack" }, h("h3", {}, "Mood over the last 90 days"), tinyChart(moods)),
    moods.length ? h("div", { class: "list" }, [...moods].reverse().slice(0, 14).map((m) => h("div", { class: "item" }, h("span", {}, m.day), h("span", {}, `${FACES[m.mood - 1]} (${m.mood}/5)` + (m.tags.length ? " · " + m.tags.join(", ") : "")),
      h("button", { class: "btn ghost sm danger", type: "button", onclick: async () => { await api("/api/mood/" + m.day, { method: "DELETE" }); go("/wellbeing/progress"); } }, "Remove")))) : null);
}
