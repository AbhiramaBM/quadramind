import { api } from "../api.js?v=5.1.0";
import { go } from "../router.js?v=5.1.0";
import { h, icon, toast } from "../ui.js?v=5.1.0";
import { setUser, refreshStatus } from "../app.js?v=5.1.0";
import { loadVoiceInfo } from "../voice.js?v=5.1.0";

function portal(title, sub, activeTab, ...kids) {
  const tabs = h("div", { class: "pills", style: { marginBottom: "6px" } }, [
    ["#/login", "login", "Sign in"],
    ["#/register", "register", "Create account"],
    ["#/forgot-password", "forgot", "Recover"],
  ].map(([href, key, lbl]) => h("a", {
    class: "chip" + (activeTab === key ? " on" : ""),
    href,
    style: { textDecoration: "none" },
  }, lbl)));

  const showcase = h("div", { class: "auth-showcase tilt-3d anim-item" },
    h("div", { class: "row sp" },
      h("div", { class: "brand", style: { padding: 0 } }, h("span", { class: "mark" }, icon("logo", 19)), "QuadraMinds"),
      h("span", { class: "tag ok" }, "Privacy-First Platform")),
    h("div", { class: "neural-orb", style: { width: "170px", height: "170px" }, "aria-hidden": "true" },
      h("div", { class: "orbit" }),
      h("div", { class: "orbit o2" }),
      h("div", { class: "core" }, icon("brain", 36))),
    h("div", { class: "stack", style: { gap: "8px" } },
      h("h2", {}, "Psychology Intelligence, Grounded in Evidence"),
      h("p", { class: "muted small" }, "Built on 20 curated psychology domains, hybrid BM25 + TF-IDF retrieval, validated screening scales (PHQ-9, GAD-7, PSS-10, ISI), mood analytics, and private reflection—with zero external AI leaks.")),
    h("div", { class: "stats" }, [
      ["20", "Psychology Topics"],
      ["4", "Validated Scales"],
      ["100%", "Local SQLite"],
    ].map(([n, l]) => h("div", { class: "glass soft stat", style: { padding: "12px" } }, h("b", { style: { fontSize: "22px" } }, n), h("span", { class: "tiny muted" }, l)))));

  const stage = h("div", { class: "auth-stage stack lg anim-item" },
    tabs,
    h("div", { class: "stack", style: { gap: "6px" } }, h("h1", { style: { fontSize: "28px" } }, title), h("p", { class: "muted small" }, sub)),
    ...kids);

  return h("div", { class: "auth-portal" }, showcase, stage);
}

async function done(user) {
  setUser(user);
  loadVoiceInfo();
  await refreshStatus();
  go("/");
}

export function loginView(view) {
  const err = h("p", { class: "small", style: { color: "var(--danger)" }, role: "alert" });
  const email = h("input", { class: "input", type: "email", autocomplete: "email", required: true, placeholder: "you@example.com" });
  const pw = h("input", { class: "input", type: "password", autocomplete: "current-password", required: true, placeholder: "••••••••" });
  const form = h("form", {
    class: "stack",
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      try { await done(await api("/api/auth/login", { method: "POST", body: { email: email.value, password: pw.value } })); }
      catch (x) { err.textContent = x.message; }
    },
  },
  h("label", { class: "field" }, "Email", email),
  h("label", { class: "field" }, "Password", pw),
  h("div", { class: "row sp" }, h("a", { class: "small", href: "#/forgot-password" }, "Forgot password?")),
  err,
  h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Enter Workspace"));
  view.replaceWith(portal("Welcome back", "Sign in to continue your reflection & wellness tracking.", "login", form));
}

export function registerView(view) {
  const err = h("p", { class: "small", style: { color: "var(--danger)" }, role: "alert" });
  const name = h("input", { class: "input", autocomplete: "given-name", maxlength: 60, placeholder: "Asha" });
  const email = h("input", { class: "input", type: "email", autocomplete: "email", required: true, placeholder: "you@example.com" });
  const pw = h("input", { class: "input", type: "password", autocomplete: "new-password", minlength: 8, required: true, placeholder: "At least 8 characters" });
  const consent = h("input", { type: "checkbox", required: true });
  const chats = h("input", { type: "checkbox", checked: true });
  const reports = h("input", { type: "checkbox", checked: true });
  const form = h("form", {
    class: "stack",
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      try {
        await done(await api("/api/auth/register", {
          method: "POST",
          body: { email: email.value, password: pw.value, name: name.value, consent: consent.checked, save_chats: chats.checked, save_reports: reports.checked },
        }));
      } catch (x) { err.textContent = x.message; }
    },
  },
  h("label", { class: "field" }, "First name ", h("span", { class: "hint" }, "(optional)"), name),
  h("label", { class: "field" }, "Email", email),
  h("label", { class: "field" }, "Password", pw),
  h("label", { class: "switch" }, consent, h("span", { class: "small" }, "I agree to store my account and wellness entries locally in SQLite and understand this is a self-reflection tool, not a clinical service.")),
  h("label", { class: "switch" }, chats, h("span", { class: "small" }, "Save companion conversation history.")),
  h("label", { class: "switch" }, reports, h("span", { class: "small" }, "Save assessment reports.")),
  err,
  h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Create Account"));
  view.replaceWith(portal("Create your space", "Set up your private QuadraMinds wellness account.", "register", form));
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
        h("div", { class: "glass soft stack small" },
          h("b", {}, "Local Development Mailbox (QM_MAIL_MODE=dev_outbox)"),
          mb.items.length ? mb.items.slice(0, 3).map((m) => {
            const match = m.body.match(/Reset token:\s*(\S+)/);
            const tok = match ? match[1] : "";
            return h("div", { class: "item", style: { flexDirection: "column", alignItems: "flex-start" } },
              h("b", { class: "small" }, `${m.subject} → ${m.to}`),
              h("pre", { class: "tiny muted", style: { whiteSpace: "pre-wrap", margin: 0 } }, m.body),
              tok ? h("a", { class: "btn sm primary", href: `#/reset-password?token=${encodeURIComponent(tok)}` }, "Use Reset Token") : null);
          }) : h("p", { class: "muted" }, "No dev emails queued yet.")));
    } catch (_) { devBox.replaceChildren(); }
  }

  const form = h("form", {
    class: "stack",
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      try {
        const r = await api("/api/auth/forgot-password", { method: "POST", body: { email: email.value } });
        msg.replaceChildren(h("div", { class: "glass blue small" }, r.message));
        if (r.mail_mode === "dev_outbox") await loadDevMailbox();
      } catch (x) { err.textContent = x.message; }
    },
  },
  h("label", { class: "field" }, "Account email", email),
  err,
  h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Request Reset Link"));

  view.replaceWith(portal("Recover access", "Generate a time-limited single-use password reset token.", "forgot", form, msg, devBox,
    h("p", { class: "small muted" }, h("a", { href: "#/reset-password" }, "Enter a reset token directly"))));
}

export function resetPasswordView(view, params) {
  const err = h("p", { class: "small", style: { color: "var(--danger)" }, role: "alert" });
  const tok = h("input", { class: "input", required: true, value: (params && params.query && params.query.token) || "", placeholder: "Paste reset token" });
  const pw = h("input", { class: "input", type: "password", minlength: 8, required: true, autocomplete: "new-password" });
  const form = h("form", {
    class: "stack",
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      try {
        await api("/api/auth/reset-password", { method: "POST", body: { token: tok.value.trim(), password: pw.value } });
        toast("Password updated. Please sign in.");
        go("/login");
      } catch (x) { err.textContent = x.message; }
    },
  },
  h("label", { class: "field" }, "Reset token", tok),
  h("label", { class: "field" }, "New password ", h("span", { class: "hint" }, "(at least 8 characters)"), pw),
  err,
  h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Update Password"));
  view.replaceWith(portal("Set new password", "Single-use reset tokens automatically invalidate prior sessions.", "forgot", form));
}

export function verifyEmailView(view, params) {
  const err = h("p", { class: "small", style: { color: "var(--danger)" }, role: "alert" });
  const tok = h("input", { class: "input", required: true, value: (params && params.query && params.query.token) || "", placeholder: "Paste verification token" });
  const box = h("div", { class: "stack" });
  async function runVerify(val) {
    err.textContent = "";
    try {
      await api("/api/auth/verify-email", { method: "POST", body: { token: val.trim() } });
      box.replaceChildren(h("div", { class: "glass soft" }, h("b", {}, "Email verified."), h("p", { class: "small muted" }, "You can return to your workspace.")));
      try { setUser(await api("/api/auth/me")); } catch (_) {}
    } catch (x) { err.textContent = x.message; }
  }
  const form = h("form", { class: "stack", onsubmit: (e) => { e.preventDefault(); runVerify(tok.value); } },
    h("label", { class: "field" }, "Verification token", tok),
    err,
    h("button", { class: "btn primary", type: "submit", style: { justifyContent: "center" } }, "Verify Email"));
  view.replaceWith(portal("Email verification", "Confirm ownership of your email address.", "login", form, box,
    h("p", { class: "small muted" }, h("a", { href: "#/" }, "Return to Dashboard"))));
  if (tok.value) runVerify(tok.value);
}
