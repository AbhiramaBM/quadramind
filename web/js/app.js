import { api, events } from "./api.js";
import { route, match, go, current, queryParams } from "./router.js";
import { h, icon, toast, observeReveals, initParticles } from "./ui.js";
import { loadVoiceInfo, tts, voicePrefs } from "./voice.js";
import { loginView, registerView, forgotPasswordView, resetPasswordView, verifyEmailView } from "./views/auth.js";
import { dashboardView } from "./views/dashboard.js";
import { companionView } from "./views/companion.js";
import { knowledgeView } from "./views/knowledge.js";
import { assessHome, assessRun, screeningView, scaleView } from "./views/assess.js";
import { reportView } from "./views/report.js";
import { moodView } from "./views/mood.js";
import { journalView } from "./views/journal.js";
import { analyticsView } from "./views/analytics.js";
import { assessmentsView, reportsView, compareView } from "./views/reports.js";
import { selfcareView } from "./views/selfcare.js";
import { settingsView } from "./views/settings.js";
import { helpView } from "./views/help.js";
import { healthView } from "./views/health.js";

export const app = { user: null, status: null };
const root = document.getElementById("app");

export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("qm_theme", t); } catch (_) {}
}

export function setUser(u) {
  app.user = u;
  if (u) { voicePrefs.rate = u.voice_rate || 1; voicePrefs.name = u.voice_name || ""; }
}

route("/login", loginView, { public: true });
route("/register", registerView, { public: true });
route("/forgot-password", forgotPasswordView, { public: true });
route("/reset-password", resetPasswordView, { public: true });
route("/verify-email", verifyEmailView, { public: true });
route("/", dashboardView);
route("/companion", companionView);
route("/companion/:id", companionView);
route("/knowledge", knowledgeView);
route("/assess", assessHome);
route("/assess/:id", assessRun);
route("/assess/:id/screening", screeningView);
route("/assess/:id/scale/:sid", scaleView);
route("/mood", moodView);
route("/journal", journalView);
route("/analytics", analyticsView);
route("/history", assessmentsView);
route("/reports", reportsView);
route("/compare/:a/:b", compareView);
route("/report/:id", reportView);
route("/selfcare", selfcareView);
route("/settings", settingsView);
route("/help", helpView);
route("/health", healthView);

const NAV = [
  ["/", "home", "Dashboard", true],
  ["/companion", "chat", "Companion", true],
  ["/knowledge", "brain", "Psychology KB", false],
  ["/assess", "clip", "Assessment", true],
  ["/mood", "heart", "Mood Tracker", true],
  ["/journal", "book", "Personal Journal", false],
  ["/analytics", "chart", "Analytics", false],
  ["/history", "clock", "Assessment History", false],
  ["/reports", "list", "Saved Reports", false],
  ["/selfcare", "leaf", "Self-care", false],
  ["/settings", "gear", "Settings", false],
  ["/help", "shield", "Help & Safety", false],
];

function navItems() {
  const items = [...NAV];
  if (app.user && app.user.is_admin) items.push(["/health", "cpu", "System Health", false]);
  return items;
}

const active = (p, path) => (p === "/" ? path === "/" : path === p || path.startsWith(p + "/"));

function openMore(path) {
  const sheet = h("div", { class: "sheet", onclick: (e) => { if (e.target === sheet) sheet.remove(); } },
    h("div", {}, navItems().filter((n) => !n[3]).map(([p, ic, label]) => h("a", { href: "#" + p, onclick: () => sheet.remove() }, icon(ic, 20), label)),
      h("a", { href: "#", onclick: (e) => { e.preventDefault(); sheet.remove(); toggleTheme(); } }, icon("moon", 20), "Switch light or dark theme")));
  document.body.append(sheet);
}

export function toggleTheme() {
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  render();
}

function shell(content, path) {
  const dark = document.documentElement.dataset.theme === "dark";
  const themeBtn = h("button", { class: "btn ghost sm", type: "button", onclick: toggleTheme }, icon(dark ? "sun" : "moon", 16), dark ? "Light mode" : "Dark mode");
  const nav = h("nav", { class: "nav", "aria-label": "Main" },
    navItems().map(([p, ic, label, bar]) => h("a", { href: "#" + p, class: (active(p, path) ? "on " : "") + (bar ? "" : "extra"), title: label }, icon(ic, 20), label)),
    h("button", { class: "more", type: "button", onclick: () => openMore(path), "aria-label": "More pages" }, icon("more", 20), "More"));
  return h("div", { class: "shell" },
    h("aside", { class: "side" },
      h("div", { class: "brand" }, h("span", { class: "mark" }, icon("logo", 18)), "QuadraMinds"),
      nav,
      h("div", { class: "foot" }, themeBtn, h("span", { class: "tiny muted", style: { padding: "0 10px", wordBreak: "break-all" } }, app.user ? app.user.email : ""))),
    h("main", { class: "main" }, content));
}

let token = 0;
export async function render() {
  const my = ++token;
  const path = current();
  const q = queryParams();
  const m = match(path) || match("/");
  tts.stop();
  if (!app.user && !m.r.public) return go("/login");
  if (app.user && m.r.public && path !== "/verify-email") return go("/");
  const view = h("div", { class: "view" });
  root.replaceChildren(m.r.public ? view : shell(view, path));
  try {
    await m.r.handler(view, { ...m.params, query: q });
  } catch (e) {
    if (my === token && e.status !== 401) view.replaceChildren(h("div", { class: "notice", role: "alert" }, e.message || "Something went wrong."));
  }
  if (my === token) {
    observeReveals(root);
    window.scrollTo(0, 0);
  }
}

export async function refreshStatus() {
  try { app.status = await api("/api/status"); } catch (_) { app.status = null; }
  return app.status;
}

let lastReminder = "";
async function reminderTick() {
  const u = app.user;
  if (!u || !u.reminder_time) return;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const day = now.toDateString();
  if (hhmm < u.reminder_time || lastReminder === day) return;
  lastReminder = day;
  try {
    const todayRow = (await api("/api/dashboard")).today;
    if (todayRow) return;
  } catch (_) { return; }
  toast("A gentle reminder: you have not checked in today.");
  if ("Notification" in window && Notification.permission === "granted") new Notification("QuadraMinds", { body: "How are you feeling today?" });
}

events.addEventListener("signed-out", () => { setUser(null); go("/login"); });
window.addEventListener("hashchange", render);

(async function boot() {
  initParticles();
  try { setUser(await api("/api/auth/me")); } catch (_) { setUser(null); }
  if (app.user) { loadVoiceInfo(); await refreshStatus(); }
  render();
  setInterval(reminderTick, 60000);
})();
