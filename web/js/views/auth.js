import { api } from "../api.js";
import { go } from "../router.js";
import { h, icon } from "../ui.js";
import { app } from "../app.js";
import { loadVoiceInfo } from "../voice.js";

function frame(title, sub, ...kids) {
  return h("div", { class: "auth" }, h("div", { class: "card stack lg" },
    h("div", { class: "stack", style: { gap: "8px" } },
      h("div", { class: "brand", style: { padding: 0 } }, h("span", { class: "mark" }, icon("logo", 18)), "QuadraMind"),
      h("h1", {}, title), h("p", { class: "muted" }, sub)), ...kids));
}

async function done(user) {
  app.user = user;
  loadVoiceInfo();
  try { app.health = await api("/api/health"); } catch (_) {}
  go("/");
}

export function loginView(view) {
  const err = h("p", { class: "small", style: { color: "var(--danger)" }, role: "alert" });
  const email = h("input", { class: "input", type: "email", autocomplete: "email", required: true });
  const pw = h("input", { class: "input", type: "password", autocomplete: "current-password", required: true });
  const form = h("form", { class: "stack", onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = "";
    try { await done(await api("/api/auth/login", { method: "POST", body: { email: email.value, password: pw.value } })); }
    catch (x) { err.textContent = x.message; }
  } },
    h("label", { class: "field" }, "Email", email), h("label", { class: "field" }, "Password", pw), err,
    h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Sign in"));
  view.replaceWith(frame("Welcome back", "Sign in to continue.", form,
    h("p", { class: "small muted" }, "New here? ", h("a", { href: "#/register" }, "Create an account"))));
}

export function registerView(view) {
  const err = h("p", { class: "small", style: { color: "var(--danger)" }, role: "alert" });
  const name = h("input", { class: "input", autocomplete: "given-name", maxlength: 60 });
  const email = h("input", { class: "input", type: "email", autocomplete: "email", required: true });
  const pw = h("input", { class: "input", type: "password", autocomplete: "new-password", minlength: 8, required: true });
  const consent = h("input", { type: "checkbox", required: true });
  const chats = h("input", { type: "checkbox", checked: true });
  const reports = h("input", { type: "checkbox", checked: true });
  const form = h("form", { class: "stack", onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = "";
    try {
      await done(await api("/api/auth/register", { method: "POST", body: {
        email: email.value, password: pw.value, name: name.value, consent: consent.checked,
        save_chats: chats.checked, save_reports: reports.checked } }));
    } catch (x) { err.textContent = x.message; }
  } },
    h("label", { class: "field" }, "First name ", h("span", { class: "hint" }, "(optional)"), name),
    h("label", { class: "field" }, "Email", email),
    h("label", { class: "field" }, "Password ", h("span", { class: "hint" }, "(at least 8 characters)"), pw),
    h("div", { class: "card soft stack small", style: { gap: "4px" } },
      h("b", {}, "What gets stored, and where"),
      h("p", {}, "Everything stays in a database file on this computer. The AI runs here too, so your words are not sent to any online AI service. You choose below what is kept, and you can export or delete it all in Settings.")),
    h("label", { class: "switch" }, consent, h("span", { class: "small" }, "I understand how my sensitive information is handled and agree to store my account and wellbeing data on this computer. This tool is not a clinical service.")),
    h("label", { class: "switch" }, chats, h("span", { class: "small" }, "Keep my companion chat history (optional). If off, chats vanish when the server restarts.")),
    h("label", { class: "switch" }, reports, h("span", { class: "small" }, "Keep my assessment reports (optional). If off, a report is shown once and not saved.")),
    err, h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Create account"));
  view.replaceWith(frame("Create your space", "A private place to talk things through.", form,
    h("p", { class: "small muted" }, "Already have an account? ", h("a", { href: "#/login" }, "Sign in"))));
}
