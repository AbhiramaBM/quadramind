import { api, events } from "./api.js?v=5.1.0";
import { route, match, go, current, queryParams } from "./router.js?v=5.1.0";
import { h, icon, toast, animatePage, initAmbient } from "./ui.js?v=5.1.0";
import { loadVoiceInfo, tts, voicePrefs } from "./voice.js?v=5.1.0";
import { loginView, registerView, forgotPasswordView, resetPasswordView, verifyEmailView } from "./views/auth.js?v=5.1.0";
import { dashboardView } from "./views/dashboard.js?v=5.1.0";
import { companionView } from "./views/companion.js?v=5.1.0";
import { conversationsView } from "./views/conversations.js?v=5.1.0";
import { knowledgeView } from "./views/knowledge.js?v=5.1.0";
import { assessHome, assessRun, screeningView, scaleView } from "./views/assess.js?v=5.1.0";
import { reportView } from "./views/report.js?v=5.1.0";
import { moodView } from "./views/mood.js?v=5.1.0";
import { journalView } from "./views/journal.js?v=5.1.0";
import { analyticsView } from "./views/analytics.js?v=5.1.0";
import { assessmentsView, reportsView, compareView } from "./views/reports.js?v=5.1.0";
import { selfcareView } from "./views/selfcare.js?v=5.1.0";
import { profileView } from "./views/profile.js?v=5.1.0";
import { settingsView } from "./views/settings.js?v=5.1.0";
import { helpView } from "./views/help.js?v=5.1.0";
import { healthView } from "./views/health.js?v=5.1.0";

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
route("/", dashboardView, { title: "Command Center" });
route("/companion", companionView, { title: "AI Companion" });
route("/companion/:id", companionView, { title: "AI Companion" });
route("/conversations", conversationsView, { title: "Conversation History" });
route("/knowledge", knowledgeView, { title: "Psychology Knowledge Base" });
route("/assess", assessHome, { title: "Psychological Assessment" });
route("/assess/:id", assessRun, { title: "Assessment Session" });
route("/assess/:id/screening", screeningView, { title: "Screening Questionnaires" });
route("/assess/:id/scale/:sid", scaleView, { title: "Screening Scale" });
route("/mood", moodView, { title: "Mood & Wellness Studio" });
route("/journal", journalView, { title: "Personal Journal" });
route("/analytics", analyticsView, { title: "Analytic Dashboard" });
route("/history", assessmentsView, { title: "Assessment History" });
route("/reports", reportsView, { title: "Saved Reports" });
route("/compare/:a/:b", compareView, { title: "Compare Reports" });
route("/report/:id", reportView, { title: "Assessment Report" });
route("/selfcare", selfcareView, { title: "Self-Care Practices" });
route("/profile", profileView, { title: "User Profile" });
route("/settings", settingsView, { title: "Settings" });
route("/help", helpView, { title: "Help & Safety" });
route("/health", healthView, { title: "System Health" });

const NAV = [
  ["/", "home", "Dashboard", true],
  ["/companion", "chat", "Companion", true],
  ["/analytics", "chart", "Analytics", true],
  ["/assess", "clip", "Assessment", true],
  ["/mood", "heart", "Mood Studio", false],
  ["/journal", "book", "Journal", false],
  ["/conversations", "history", "Chat History", false],
  ["/knowledge", "brain", "Psychology KB", false],
  ["/history", "clock", "Assess History", false],
  ["/reports", "list", "Reports", false],
  ["/selfcare", "leaf", "Self-Care", false],
  ["/profile", "user", "Profile", false],
  ["/settings", "gear", "Settings", false],
  ["/help", "shield", "Help & Safety", false],
];

function navItems() {
  const items = [...NAV];
  if (app.user && app.user.is_admin) items.push(["/health", "cpu", "System Health", false]);
  return items;
}

const active = (p, path) => (p === "/" ? path === "/" : path === p || path.startsWith(p + "/"));

function openMore() {
  const sheet = h("div", { class: "sheet", onclick: (e) => { if (e.target === sheet) sheet.remove(); } },
    h("div", {},
      navItems().filter((n) => !n[3]).map(([p, ic, label]) => h("a", { href: "#" + p, onclick: () => sheet.remove() }, icon(ic, 19), label)),
      h("a", { href: "#", onclick: (e) => { e.preventDefault(); sheet.remove(); toggleTheme(); } }, icon("moon", 19), "Switch dark / light theme")));
  document.body.append(sheet);
}

export function toggleTheme() {
  setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  render();
}

function buildHud(pageTitle) {
  const dark = document.documentElement.dataset.theme === "dark";
  const kbCount = app.status?.knowledge?.entries || 40;
  const initials = ((app.user?.name || app.user?.email || "Q")[0] || "Q").toUpperCase();

  const notifPop = h("div", { class: "popover hidden stack", role: "region", "aria-label": "Notifications" },
    h("b", { class: "small" }, "System & Wellness Alerts"),
    !app.user?.email_verified
      ? h("a", { class: "item link", href: "#/settings" }, h("span", { class: "small" }, "Verify your email in Settings or Profile."))
      : null,
    h("a", { class: "item link", href: "#/mood" }, h("span", { class: "small" }, "Log today's mood, sleep, and stress in Mood Studio.")),
    h("a", { class: "item link", href: "#/knowledge" }, h("span", { class: "small" }, `${kbCount} verified psychology entries active.`)));

  const notifBtn = h("button", {
    class: "btn ghost icon", type: "button", "aria-label": "Notifications",
    onclick: () => notifPop.classList.toggle("hidden"),
  }, icon("bell", 18), !app.user?.email_verified ? h("span", { class: "notif-dot" }) : null);

  return h("header", { class: "hud" },
    h("div", { class: "row", style: { gap: "12px" } },
      h("b", { class: "small" }, pageTitle || "QuadraMinds"),
      h("span", { class: "tag ok" }, h("span", { class: "dot ok" }), `KB Engine · ${kbCount} concepts`)),
    h("div", { class: "row" },
      h("button", { class: "btn ghost icon", type: "button", title: "Toggle theme", "aria-label": "Toggle theme", onclick: toggleTheme }, icon(dark ? "sun" : "moon", 18)),
      h("div", { class: "notif-wrap" }, notifBtn, notifPop),
      h("a", { class: "chip", href: "#/profile", style: { textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "7px" } },
        h("span", { style: { width: "22px", height: "22px", borderRadius: "50%", background: "var(--grad)", color: "#fff", display: "grid", placeItems: "center", fontSize: "11px", fontWeight: 700 } }, initials),
        app.user?.name || "Profile")));
}

function shell(content, path, pageTitle) {
  const dark = document.documentElement.dataset.theme === "dark";
  const themeBtn = h("button", { class: "btn ghost sm", type: "button", onclick: toggleTheme }, icon(dark ? "sun" : "moon", 16), dark ? "Light mode" : "Dark mode");
  const nav = h("nav", { class: "nav", "aria-label": "Main" },
    navItems().map(([p, ic, label, bar]) => h("a", { href: "#" + p, class: (active(p, path) ? "on " : "") + (bar ? "" : "extra"), title: label }, icon(ic, 19), label)),
    h("button", { class: "more", type: "button", onclick: openMore, "aria-label": "More pages" }, icon("more", 19), "More"));

  return h("div", { class: "shell" },
    h("aside", { class: "rail" },
      h("div", { class: "brand" }, h("span", { class: "mark" }, icon("logo", 19)), "QuadraMinds"),
      nav,
      h("div", { class: "foot" }, themeBtn, h("span", { class: "tiny muted", style: { padding: "0 10px", wordBreak: "break-all" } }, app.user ? app.user.email : ""))),
    h("div", { class: "workspace" },
      buildHud(pageTitle),
      h("main", { class: "main" }, content)));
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
  root.replaceChildren(m.r.public ? view : shell(view, path, m.r.title));
  try {
    await m.r.handler(view, { ...m.params, query: q });
  } catch (e) {
    if (my === token && e.status !== 401) view.replaceChildren(h("div", { class: "notice", role: "alert" }, e.message || "Something went wrong."));
  }
  if (my === token) {
    animatePage(root);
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
  initAmbient();
  try { setUser(await api("/api/auth/me")); } catch (_) { setUser(null); }
  if (app.user) { loadVoiceInfo(); await refreshStatus(); }
  render();
  setInterval(reminderTick, 60000);
})();
