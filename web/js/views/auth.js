import { api } from "../api.js";
import { go } from "../router.js";
import { h, icon, toast } from "../ui.js";
import { setUser, refreshStatus } from "../app.js";
import { loadVoiceInfo } from "../voice.js";

function frame(title, sub, ...kids) {
  return h("div", { class: "auth" }, h("div", { class: "card stack lg" },
    h("div", { class: "stack", style: { gap: "8px" } },
      h("div", { class: "brand", style: { padding: 0 } }, h("span", { class: "mark" }, icon("logo", 18)), "QuadraMinds"),
      h("h1", {}, title), h("p", { class: "muted" }, sub)), ...kids));
}

async function done(user) {
  setUser(user);
  loadVoiceInfo();
  await refreshStatus();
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
    h("label", { class: "field" }, "Email", email),
    h("label", { class: "field" }, "Password", pw),
    h("div", { class: "row sp" }, h("a", { class: "small", href: "#/forgot-password" }, "Forgot password?")),
    err,
    h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Sign in"));
  view.replaceWith(frame("Welcome back", "Sign in to your psychology & wellness workspace.", form,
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
      h("b", {}, "Privacy & Knowledge Engine"),
      h("p", {}, "Your account, mood check-ins, journal, and reports are stored in SQLite on this server. Responses come from our curated psychology knowledge database (or an optional configured hosted adapter). You can export or delete your data anytime in Settings.")),
    h("label", { class: "switch" }, consent, h("span", { class: "small" }, "I understand how my personal information is stored and agree to use QuadraMinds as a self-reflection aid, not a clinical service.")),
    h("label", { class: "switch" }, chats, h("span", { class: "small" }, "Keep my companion chat history (optional). If off, chats remain in memory only until restart.")),
    h("label", { class: "switch" }, reports, h("span", { class: "small" }, "Keep my assessment reports (optional). If off, reports are shown once and not stored.")),
    err, h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Create account"));
  view.replaceWith(frame("Create your space", "A private psychology-informed wellness platform.", form,
    h("p", { class: "small muted" }, "Already have an account? ", h("a", { href: "#/login" }, "Sign in"))));
}

export function forgotPasswordView(view) {
  const err = h("p", { class: "small", style: { color: "var(--danger)" }, role: "alert" });
  const msg = h("div", { class: "stack" });
  const email = h("input", { class: "input", type: "email", autocomplete: "email", required: true });
  const devBox = h("div", { class: "stack" });

  async function loadDevMailbox() {
    try {
      const mb = await api("/api/auth/dev-mailbox");
      devBox.replaceChildren(
        h("div", { class: "card soft stack small" },
          h("b", {}, "Local Development Mailbox (QM_MAIL_MODE=dev_outbox)"),
          mb.items.length ? mb.items.slice(0, 3).map((m) => {
            const match = m.body.match(/Reset token:\s*(\S+)/);
            const tok = match ? match[1] : "";
            return h("div", { class: "item", style: { flexDirection: "column", alignItems: "flex-start" } },
              h("b", { class: "small" }, `${m.subject} → ${m.to}`),
              h("pre", { class: "tiny muted", style: { whiteSpace: "pre-wrap", margin: 0 } }, m.body),
              tok ? h("a", { class: "btn sm primary", href: `#/reset-password?token=${encodeURIComponent(tok)}` }, "Use this reset token") : null);
          }) : h("p", { class: "muted" }, "No dev emails queued yet.")));
    } catch (_) {
      devBox.replaceChildren();
    }
  }

  const form = h("form", { class: "stack", onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = "";
    try {
      const r = await api("/api/auth/forgot-password", { method: "POST", body: { email: email.value } });
      msg.replaceChildren(h("div", { class: "card blue small" }, r.message));
      if (r.mail_mode === "dev_outbox") await loadDevMailbox();
    } catch (x) { err.textContent = x.message; }
  } },
    h("label", { class: "field" }, "Account email", email),
    err,
    h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Send reset link"));

  view.replaceWith(frame("Reset your password", "Request a time-limited password reset token.", form, msg, devBox,
    h("p", { class: "small muted" }, h("a", { href: "#/reset-password" }, "Already have a reset token?"), " · ", h("a", { href: "#/login" }, "Back to sign in"))));
}

export function resetPasswordView(view, params) {
  const err = h("p", { class: "small", style: { color: "var(--danger)" }, role: "alert" });
  const tok = h("input", { class: "input", required: true, value: (params && params.query && params.query.token) || "", placeholder: "Paste reset token" });
  const pw = h("input", { class: "input", type: "password", minlength: 8, required: true, autocomplete: "new-password" });
  const form = h("form", { class: "stack", onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = "";
    try {
      await api("/api/auth/reset-password", { method: "POST", body: { token: tok.value.trim(), password: pw.value } });
      toast("Password updated. Please sign in.");
      go("/login");
    } catch (x) { err.textContent = x.message; }
  } },
    h("label", { class: "field" }, "Reset token", tok),
    h("label", { class: "field" }, "New password ", h("span", { class: "hint" }, "(at least 8 characters)"), pw),
    err,
    h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Update password"));
  view.replaceWith(frame("Choose a new password", "Reset tokens expire automatically and can only be used once.", form,
    h("p", { class: "small muted" }, h("a", { href: "#/login" }, "Back to sign in"))));
}

export function verifyEmailView(view, params) {
  const err = h("p", { class: "small", style: { color: "var(--danger)" }, role: "alert" });
  const tok = h("input", { class: "input", required: true, value: (params && params.query && params.query.token) || "", placeholder: "Paste verification token" });
  const box = h("div", { class: "stack" });
  async function runVerify(val) {
    err.textContent = "";
    try {
      await api("/api/auth/verify-email", { method: "POST", body: { token: val.trim() } });
      box.replaceChildren(h("div", { class: "card soft" }, h("b", {}, "Email verified."), h("p", { class: "small muted" }, "You can return to your dashboard or settings.")));
      try { setUser(await api("/api/auth/me")); } catch (_) {}
    } catch (x) { err.textContent = x.message; }
  }
  const form = h("form", { class: "stack", onsubmit: (e) => { e.preventDefault(); runVerify(tok.value); } },
    h("label", { class: "field" }, "Verification token", tok),
    err,
    h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Verify email"));
  view.replaceWith(frame("Verify your email", "Confirm ownership of your email address.", form, box,
    h("p", { class: "small muted" }, h("a", { href: "#/" }, "Go to Dashboard"))));
  if (tok.value) runVerify(tok.value);
}
