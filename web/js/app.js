import { api, events } from "./api.js";
import { route, match, go, current } from "./router.js";
import { h, icon } from "./ui.js";
import { loadVoiceInfo, tts } from "./voice.js";
import { loginView, registerView } from "./views/auth.js";
import { homeView } from "./views/home.js";
import { companionView } from "./views/companion.js";
import { assessHome, assessRun, screeningView, scaleView } from "./views/assess.js";
import { reportView } from "./views/report.js";
import { wellbeingView } from "./views/wellbeing.js";
import { historyView } from "./views/history.js";
import { settingsView } from "./views/settings.js";

export const app = { user: null, health: null, lastReport: null };
const root = document.getElementById("app");

export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("qm_theme", t); } catch (_) {}
}

route("/login", loginView, { public: true });
route("/register", registerView, { public: true });
route("/", homeView);
route("/companion", companionView);
route("/companion/:id", companionView);
route("/assess", assessHome);
route("/assess/:id", assessRun);
route("/assess/:id/screening", screeningView);
route("/assess/:id/scale/:sid", scaleView);
route("/report/:id", reportView);
route("/wellbeing", wellbeingView);
route("/wellbeing/:tab", wellbeingView);
route("/history", historyView);
route("/settings", settingsView);

const NAV = [
  ["/", "home", "Home"], ["/companion", "chat", "Companion"], ["/assess", "clip", "Assessment"],
  ["/wellbeing", "heart", "Wellbeing"], ["/history", "clock", "History"], ["/settings", "gear", "Settings"],
];

function shell(content, path) {
  const dark = document.documentElement.dataset.theme === "dark";
  const themeBtn = h("button", { class: "btn ghost sm", type: "button", onclick: () => { setTheme(dark ? "light" : "dark"); render(); } },
    icon(dark ? "sun" : "moon", 16), dark ? "Light mode" : "Dark mode");
  const nav = h("nav", { class: "nav", "aria-label": "Main" },
    NAV.map(([p, ic, label]) => h("a", { href: "#" + p, class: (p === "/" ? path === "/" : path.startsWith(p)) ? "on" : "" }, icon(ic, 20), label)));
  return h("div", { class: "shell" },
    h("aside", { class: "side" }, h("div", { class: "brand" }, h("span", { class: "mark" }, icon("logo", 18)), "QuadraMind"), nav,
      h("div", { class: "foot" }, themeBtn, h("span", { class: "tiny muted", style: { padding: "0 10px" } }, app.user ? app.user.email : ""))),
    h("main", { class: "main" }, content));
}

let token = 0;
export async function render() {
  const my = ++token;
  const path = current();
  const m = match(path) || match("/");
  tts.stop();
  if (!app.user && !m.r.public) return go("/login");
  if (app.user && m.r.public) return go("/");
  const view = h("div", { class: "view" });
  const page = m.r.public ? view : shell(view, path);
  root.replaceChildren(page);
  try {
    await m.r.handler(view, m.params);
  } catch (e) {
    if (my === token && e.status !== 401) view.replaceChildren(h("div", { class: "notice" }, e.message || "Something went wrong."));
  }
  if (my === token) window.scrollTo(0, 0);
}

events.addEventListener("signed-out", () => { app.user = null; go("/login"); });
window.addEventListener("hashchange", render);

(async function boot() {
  try { app.user = await api("/api/auth/me"); } catch (_) { app.user = null; }
  if (app.user) { loadVoiceInfo(); }
  try { app.health = await api("/api/health"); } catch (_) { app.health = null; }
  render();
})();
