import { api } from "../api.js";
import { go } from "../router.js";
import { h, toast } from "../ui.js";
import { voiceInfo } from "../voice.js";
import { app, setTheme } from "../app.js";

const LANGS = [["auto", "Detect automatically"], ["en", "English"], ["hi", "Hindi"], ["kn", "Kannada"], ["ta", "Tamil"], ["te", "Telugu"], ["ml", "Malayalam"]];

export async function settingsView(view) {
  const u = app.user;
  const put = async (b) => { app.user = await api("/api/account", { method: "PUT", body: b }); toast("Saved."); };
  const name = h("input", { class: "input", value: u.name || "", maxlength: 60 });
  const lang = h("select", { class: "input", onchange: (e) => put({ language: e.target.value }) }, LANGS.map(([v, l]) => h("option", { value: v, selected: v === u.language }, l)));
  const sw = (key, label) => h("label", { class: "switch" }, h("input", { type: "checkbox", checked: !!u[key], onchange: (e) => put({ [key]: e.target.checked }) }), h("span", { class: "small" }, label));
  const cur = h("input", { class: "input", type: "password", autocomplete: "current-password" });
  const nw = h("input", { class: "input", type: "password", autocomplete: "new-password", minlength: 8 });
  const delpw = h("input", { class: "input", type: "password", placeholder: "Your password", autocomplete: "current-password" });
  const ai = app.health && app.health.ai;
  view.append(h("div", { class: "hero" }, h("h1", {}, "Settings")), h("div", { class: "stack lg" },
    h("div", { class: "card stack" }, h("h3", {}, "Profile"), h("label", { class: "field" }, "First name", name),
      h("label", { class: "field" }, "Email", h("input", { class: "input", value: u.email, disabled: true })),
      h("label", { class: "field" }, "Language I talk in", lang),
      h("div", {}, h("button", { class: "btn", type: "button", onclick: () => put({ name: name.value }) }, "Save name"))),
    h("div", { class: "card stack" }, h("h3", {}, "Appearance and voice"),
      h("div", { class: "row" }, ["light", "dark"].map((t) => h("button", { class: "btn", type: "button", onclick: () => { setTheme(t); } }, t === "light" ? "Light theme" : "Dark theme"))),
      sw("read_aloud", "Read companion replies aloud automatically")),
    h("div", { class: "card stack" }, h("h3", {}, "Privacy"),
      h("p", { class: "small muted" }, `Consent recorded for policy version ${u.consent_version}. Everything is stored in a database file on this computer.`),
      sw("save_chats", "Keep companion chat history"), sw("save_reports", "Keep assessment reports"),
      h("div", { class: "row wrap" },
        h("a", { class: "btn", href: "/api/account/export", download: "quadramind-export.json" }, "Download all my data"),
        h("button", { class: "btn danger", type: "button", onclick: async () => { if (confirm("Delete all chats, reports, check-ins and journal entries? Your account stays.")) { await api("/api/account/data", { method: "DELETE" }); toast("Content deleted."); } } }, "Delete my content"))),
    h("div", { class: "card stack" }, h("h3", {}, "Password"), h("label", { class: "field" }, "Current password", cur), h("label", { class: "field" }, "New password", nw),
      h("div", {}, h("button", { class: "btn", type: "button", onclick: async () => { try { await api("/api/account/password", { method: "POST", body: { current: cur.value, new: nw.value } }); cur.value = nw.value = ""; toast("Password changed."); } catch (e) { toast(e.message); } } }, "Change password"))),
    h("div", { class: "card stack" }, h("h3", {}, "System status"),
      h("p", { class: "small" }, ai && ai.up ? (ai.model_ready ? `Local AI is running with model ${ai.model}.` : `Ollama is running but model ${ai.model} is not downloaded. Run: ollama pull ${ai.model}`) : "Ollama is not reachable. Install and start it from ollama.com."),
      h("p", { class: "small" }, voiceInfo.stt ? "Voice input: local speech recognition (faster-whisper) is active." : "Voice input: no local speech recognition installed. The browser's own speech service is used if it has one (it may send audio to the browser vendor).")),
    h("div", { class: "card stack" }, h("h3", {}, "Session and account"),
      h("div", {}, h("button", { class: "btn", type: "button", onclick: async () => { await api("/api/auth/logout", { method: "POST" }); app.user = null; go("/login"); } }, "Sign out")),
      h("details", {}, h("summary", { class: "small danger" }, "Delete my account"), h("div", { class: "stack", style: { marginTop: "10px" } },
        h("p", { class: "small muted" }, "This permanently removes your account and everything stored for it."), delpw,
        h("div", {}, h("button", { class: "btn danger", type: "button", onclick: async () => { try { await api("/api/account/delete", { method: "POST", body: { password: delpw.value } }); app.user = null; go("/login"); } catch (e) { toast(e.message); } } }, "Delete account forever")))))));
}
