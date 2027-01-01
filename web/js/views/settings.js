import { api } from "../api.js?v=5.1.0";
import { go } from "../router.js?v=5.1.0";
import { h, toast, icon } from "../ui.js?v=5.1.0";
import { voiceInfo, tts, voicePrefs } from "../voice.js?v=5.1.0";
import { app, setUser, setTheme, render } from "../app.js?v=5.1.0";

const LANGS = [["auto", "Detect automatically"], ["en", "English"], ["hi", "Hindi (हिन्दी)"], ["kn", "Kannada (ಕನ್ನಡ)"], ["ta", "Tamil (தமிழ்)"], ["te", "Telugu (తెలుగు)"], ["ml", "Malayalam (മലയാളം)"]];
const SAMPLE = { en: "Hello, this is how I will sound.", hi: "नमस्ते, मैं ऐसी सुनाई दूँगी।", kn: "ನಮಸ್ಕಾರ, ನಾನು ಹೀಗೆ ಕೇಳಿಸುತ್ತೇನೆ.", ta: "வணக்கம், நான் இப்படி ஒலிப்பேன்.", te: "నమస్కారం, నేను ఇలా వినిపిస్తాను.", ml: "നമസ്കാരം, ഞാൻ ഇങ്ങനെയാണ് കേൾക്കുക." };

export async function settingsView(view) {
  const u = app.user;
  const s = app.status;
  const put = async (b, msg = "Saved.") => { setUser(await api("/api/account", { method: "PUT", body: b })); toast(msg); };
  const name = h("input", { class: "input", value: u.name || "", maxlength: 60 });
  const lang = h("select", { class: "input", onchange: (e) => put({ language: e.target.value }).then(drawVoices) }, LANGS.map(([v, l]) => h("option", { value: v, selected: v === u.language }, l)));
  const sw = (key, label) => h("label", { class: "switch" }, h("input", { type: "checkbox", checked: !!u[key], onchange: (e) => put({ [key]: e.target.checked }) }), h("span", { class: "small" }, label));
  const cur = h("input", { class: "input", type: "password", autocomplete: "current-password" });
  const nw = h("input", { class: "input", type: "password", autocomplete: "new-password", minlength: 8 });
  const delpw = h("input", { class: "input", type: "password", placeholder: "Your password", autocomplete: "current-password" });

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

  const currentTheme = document.documentElement.dataset.theme || "dark";

  view.append(
    h("section", { class: "neural-hero anim-item" },
      h("div", { class: "stack", style: { gap: "8px", maxWidth: "60ch" } },
        h("span", { class: "tag" }, "System Preferences"),
        h("h1", {}, "Workspace & Account Settings"),
        h("p", { class: "muted" }, "Configure language, speech synthesis, privacy controls, theme mode, password security, and data portability.")),
      h("a", { class: "btn ghost", href: "#/profile" }, icon("user", 16), "View Profile")),
    h("div", { class: "bento" },
      h("div", { class: "glass span-6 stack anim-item" },
        h("h3", {}, "Identity & Language"),
        h("label", { class: "field" }, "First name", name),
        h("label", { class: "field" }, "Email", h("input", { class: "input", value: u.email, disabled: true })),
        verifyStatus,
        h("label", { class: "field" }, "Companion language", lang),
        h("div", {}, h("button", { class: "btn primary", type: "button", onclick: () => put({ name: name.value }) }, "Save Name"))),

      h("div", { class: "glass soft span-6 stack anim-item" },
        h("h3", {}, "Theme & Motion"),
        h("p", { class: "small muted" }, "Switch seamlessly between deep neural dark mode and luminous light surfaces."),
        h("div", { class: "row wrap" },
          h("button", { class: "btn" + (currentTheme === "dark" ? " primary" : ""), type: "button", onclick: () => { setTheme("dark"); render(); } }, icon("moon", 15), "Dark Neural Mode"),
          h("button", { class: "btn" + (currentTheme === "light" ? " primary" : ""), type: "button", onclick: () => { setTheme("light"); render(); } }, icon("sun", 15), "Light Daylight Mode")),
        h("h3", { style: { marginTop: "8px" } }, "Voice & Speech"),
        sw("read_aloud", "Read companion replies aloud automatically"),
        h("label", { class: "field" }, "System voice", voiceSel),
        h("label", { class: "field" }, "Speaking speed ", rateLabel, rate),
        h("div", { class: "row wrap" },
          h("button", { class: "btn sm", type: "button", onclick: () => tts.speak(SAMPLE[code()] || SAMPLE.en, code()) }, "Hear Sample"),
          h("button", { class: "btn ghost sm", type: "button", onclick: () => tts.stop() }, "Stop")),
        h("p", { class: "tiny muted" }, voiceInfo.stt ? "Voice input: local faster-whisper speech engine active." : "Voice input: browser SpeechRecognition fallback.")),

      h("div", { class: "glass span-6 stack anim-item" },
        h("h3", {}, "Privacy & Data Control"),
        h("p", { class: "small muted" }, `Consent v${u.consent_version}. All conversations, assessments, and moods are isolated in local SQLite.`),
        sw("save_chats", "Persist companion chat history"),
        sw("save_reports", "Persist screening assessment reports"),
        h("div", { class: "row wrap" },
          h("a", { class: "btn sm", href: "/api/account/export", download: "quadraminds-export.json" }, icon("download", 14), "Export JSON"),
          h("button", {
            class: "btn sm danger", type: "button",
            onclick: async () => {
              if (confirm("Delete all chats, reports, check-ins, journal entries and self-care logs? Your account remains.")) {
                await api("/api/account/data", { method: "DELETE" });
                toast("All personal content erased.");
              }
            },
          }, "Clear My Data"))),

      h("div", { class: "glass span-6 stack anim-item" },
        h("h3", {}, "Security & Password"),
        h("label", { class: "field" }, "Current password", cur),
        h("label", { class: "field" }, "New password ", h("span", { class: "hint" }, "(minimum 8 characters)"), nw),
        h("div", {}, h("button", {
          class: "btn", type: "button",
          onclick: async () => {
            try {
              await api("/api/account/password", { method: "POST", body: { current: cur.value, new: nw.value } });
              cur.value = nw.value = "";
              toast("Password updated.");
            } catch (e) { toast(e.message); }
          },
        }, "Update Password"))),

      h("div", { class: "glass span-6 stack anim-item" },
        h("h3", {}, "Knowledge Engine Architecture"),
        h("p", { class: "small" }, s?.knowledge ? `Curated Psychology Knowledge Base active (${s.knowledge.entries} entries, ${s.knowledge.verified} verified across ${s.knowledge.topics} topics).` : "Knowledge Base status unavailable."),
        h("p", { class: "small muted" }, "Pure local BM25 + TF-IDF retrieval engine (`knowledge_engine`). Zero external AI APIs or local LLM weights."),
        u.is_admin ? h("div", { class: "row wrap" },
          h("a", { class: "btn sm", href: "#/knowledge" }, "Psychology KB"),
          h("a", { class: "btn ghost sm", href: "#/health" }, "System Health")) : null),

      h("div", { class: "glass soft span-6 stack anim-item" },
        h("h3", {}, "Session & Account Termination"),
        h("div", {}, h("button", { class: "btn", type: "button", onclick: async () => { await api("/api/auth/logout", { method: "POST" }); setUser(null); go("/login"); } }, "Sign Out")),
        h("details", {},
          h("summary", { class: "small", style: { color: "var(--danger)" } }, "Permanently delete account"),
          h("div", { class: "stack", style: { marginTop: "10px" } },
            h("p", { class: "small muted" }, "Removes your credentials and every associated record irreversibly."),
            delpw,
            h("div", {}, h("button", {
              class: "btn danger sm", type: "button",
              onclick: async () => {
                try {
                  await api("/api/account/delete", { method: "POST", body: { password: delpw.value } });
                  setUser(null);
                  go("/login");
                } catch (e) { toast(e.message); }
              },
            }, "Delete Account Forever")))))));
}
