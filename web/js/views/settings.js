import { api } from "../api.js";
import { go } from "../router.js";
import { h, toast } from "../ui.js";
import { voiceInfo, tts, voicePrefs } from "../voice.js";
import { app, setUser, setTheme, render } from "../app.js";

const LANGS = [["auto", "Detect automatically"], ["en", "English"], ["hi", "Hindi"], ["kn", "Kannada"], ["ta", "Tamil"], ["te", "Telugu"], ["ml", "Malayalam"]];
const SAMPLE = { en: "Hello, this is how I will sound.", hi: "नमस्ते, मैं ऐसी सुनाई दूँगी।", kn: "ನಮಸ್ಕಾರ, ನಾನು ಹೀಗೆ ಕೇಳಿಸುತ್ತೇನೆ.", ta: "வணக்கம், நான் இப்படி ஒலிப்பேன்.", te: "నమస్కారం, నేను ఇలా వినిపిస్తాను.", ml: "നമസ്കാരം, ഞാൻ ഇങ്ങനെയാണ് കേൾക്കുക." };

export async function settingsView(view) {
  const u = app.user;
  const put = async (b, msg = "Saved.") => { setUser(await api("/api/account", { method: "PUT", body: b })); toast(msg); };
  const name = h("input", { class: "input", value: u.name || "", maxlength: 60 });
  const lang = h("select", { class: "input", onchange: (e) => put({ language: e.target.value }).then(drawVoices) }, LANGS.map(([v, l]) => h("option", { value: v, selected: v === u.language }, l)));
  const sw = (key, label) => h("label", { class: "switch" }, h("input", { type: "checkbox", checked: !!u[key], onchange: (e) => put({ [key]: e.target.checked }) }), h("span", { class: "small" }, label));
  const cur = h("input", { class: "input", type: "password", autocomplete: "current-password" });
  const nw = h("input", { class: "input", type: "password", autocomplete: "new-password", minlength: 8 });
  const delpw = h("input", { class: "input", type: "password", placeholder: "Your password", autocomplete: "current-password" });
  const s = app.status;

  const voiceSel = h("select", { class: "input", "aria-label": "Voice for spoken replies" });
  const rate = h("input", { type: "range", min: 0.6, max: 1.4, step: 0.1, value: u.voice_rate || 1, "aria-label": "Speaking speed" });
  const rateLabel = h("span", { class: "small muted" }, `${(u.voice_rate || 1).toFixed(1)}x`);
  const code = () => (u.language === "auto" ? "en" : u.language);
  function drawVoices() {
    const vs = tts.voicesFor(code());
    voiceSel.replaceChildren(h("option", { value: "" }, vs.length ? "Default voice for this language" : `No ${code().toUpperCase()} voice installed`), ...vs.map((v) => h("option", { value: v.name, selected: v.name === u.voice_name }, `${v.name} (${v.lang})`)));
  }
  window.speechSynthesis && (window.speechSynthesis.onvoiceschanged = drawVoices);
  drawVoices();
  voiceSel.addEventListener("change", () => { voicePrefs.name = voiceSel.value; put({ voice_name: voiceSel.value }); });
  rate.addEventListener("input", () => { rateLabel.textContent = `${Number(rate.value).toFixed(1)}x`; voicePrefs.rate = Number(rate.value); });
  rate.addEventListener("change", () => put({ voice_rate: Number(rate.value) }));

  const verifyStatus = h("div", { class: "row wrap" },
    u.email_verified
      ? h("span", { class: "tag ok" }, "Email verified")
      : [
          h("span", { class: "tag warn" }, "Email not verified"),
          h("button", {
            class: "btn sm", type: "button",
            onclick: async () => {
              try {
                const r = await api("/api/auth/send-verification", { method: "POST" });
                toast(r.note || "Verification token issued.");
              } catch (e) { toast(e.message); }
            },
          }, "Send verification link"),
          h("a", { class: "small", href: "#/verify-email" }, "Enter token"),
        ]);

  const cards = [
    h("div", { class: "card stack" }, h("h3", {}, "Profile & Verification"),
      h("label", { class: "field" }, "First name", name),
      h("label", { class: "field" }, "Email", h("input", { class: "input", value: u.email, disabled: true })),
      verifyStatus,
      h("label", { class: "field" }, "Language preference", lang),
      h("div", {}, h("button", { class: "btn", type: "button", onclick: () => put({ name: name.value }) }, "Save name"))),
    h("div", { class: "card stack" }, h("h3", {}, "Appearance"),
      h("div", { class: "row" }, ["light", "dark"].map((t) => h("button", { class: "btn", type: "button", onclick: () => { setTheme(t); render(); } }, t === "light" ? "Light theme" : "Dark theme")))),
    h("div", { class: "card stack" }, h("h3", {}, "Voice"),
      sw("read_aloud", "Read companion replies aloud automatically"),
      h("label", { class: "field" }, "Voice", voiceSel),
      h("label", { class: "field" }, "Speaking speed ", rateLabel, rate),
      h("div", { class: "row wrap" }, h("button", { class: "btn", type: "button", onclick: () => tts.speak(SAMPLE[code()] || SAMPLE.en, code()) }, "Hear a sample"), h("button", { class: "btn ghost", type: "button", onclick: () => tts.stop() }, "Stop")),
      h("p", { class: "small" }, voiceInfo.stt ? "Voice input: local speech recognition (faster-whisper) is active." : "Voice input: browser speech service fallback."),
      h("p", { class: "tiny muted" }, "Spoken replies use voices installed on your device.")),
    h("div", { class: "card stack" }, h("h3", {}, "Privacy & Data"),
      h("p", { class: "small muted" }, `Consent version ${u.consent_version}. Your data is stored in SQLite on this server.`),
      sw("save_chats", "Keep companion chat history"),
      sw("save_reports", "Keep assessment reports"),
      h("div", { class: "row wrap" },
        h("a", { class: "btn", href: "/api/account/export", download: "quadraminds-export.json" }, "Download all my data"),
        h("button", { class: "btn danger", type: "button", onclick: async () => { if (confirm("Delete all chats, reports, check-ins, journal entries and self-care history? Your account stays.")) { await api("/api/account/data", { method: "DELETE" }); toast("Content deleted."); } } }, "Delete my content"))),
    h("div", { class: "card stack" }, h("h3", {}, "Password"),
      h("label", { class: "field" }, "Current password", cur),
      h("label", { class: "field" }, "New password ", h("span", { class: "hint" }, "(at least 8 characters)"), nw),
      h("div", {}, h("button", { class: "btn", type: "button", onclick: async () => { try { await api("/api/account/password", { method: "POST", body: { current: cur.value, new: nw.value } }); cur.value = nw.value = ""; toast("Password changed."); } catch (e) { toast(e.message); } } }, "Change password"))),
    h("div", { class: "card stack" }, h("h3", {}, "Knowledge & Companion Engine"),
      h("p", { class: "small" }, s?.knowledge ? `Curated Psychology Knowledge Base active (${s.knowledge.entries} entries, ${s.knowledge.verified} verified across ${s.knowledge.topics} topics).` : "Knowledge Base status unavailable."),
      h("p", { class: "small muted" }, s?.llm?.configured ? "Optional hosted response adapter is configured." : "Running in transparent retrieval-only mode (BM25 + TF-IDF)."),
      u.is_admin ? h("p", { class: "small" }, "Manage knowledge entries and diagnostics on ", h("a", { href: "#/knowledge" }, "Psychology KB"), " and ", h("a", { href: "#/health" }, "System Health"), ".") : null),
    h("div", { class: "card stack" }, h("h3", {}, "Session & Account"),
      h("div", {}, h("button", { class: "btn", type: "button", onclick: async () => { await api("/api/auth/logout", { method: "POST" }); setUser(null); go("/login"); } }, "Sign out")),
      h("details", {}, h("summary", { class: "small", style: { color: "var(--danger)" } }, "Delete my account"),
        h("div", { class: "stack", style: { marginTop: "10px" } },
          h("p", { class: "small muted" }, "This permanently removes your account and all stored data."),
          delpw,
          h("div", {}, h("button", { class: "btn danger", type: "button", onclick: async () => { try { await api("/api/account/delete", { method: "POST", body: { password: delpw.value } }); setUser(null); go("/login"); } catch (e) { toast(e.message); } } }, "Delete account forever"))))),
  ];

  view.append(h("div", { class: "hero" }, h("h1", {}, "Settings")), h("div", { class: "stack lg" }, cards));
}
