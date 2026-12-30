import { api, stream } from "../api.js";
import { go } from "../router.js";
import { h, icon, banner, toast, loading } from "../ui.js";
import { micWidget, speakerButton, tts } from "../voice.js";
import { app } from "../app.js";

export async function companionView(view, params) {
  const list = await api("/api/companion/threads");
  const id = params.id ? Number(params.id) : null;
  const threads = h("div", { class: "threads" },
    h("button", { type: "button", onclick: async () => { const t = await api("/api/companion/threads", { method: "POST" }); go("/companion/" + t.id); } }, icon("plus", 16), " New chat"),
    list.map((t) => h("button", { type: "button", class: t.id === id ? "on" : "", onclick: () => go("/companion/" + t.id) }, t.title + (t.temporary ? " (not saved)" : ""))));
  const pane = h("div", { class: "pane" });
  view.append(h("div", { class: "chat" }, threads, pane));

  if (id === null) {
    pane.append(h("div", { class: "hero" }, h("h1", {}, "I'm here. What's on your mind?"),
      h("p", { class: "muted" }, "Write or speak in whatever language feels natural. I'm an AI running on this computer, not a therapist.")),
      h("button", { class: "btn primary", type: "button", onclick: async () => { const t = await api("/api/companion/threads", { method: "POST" }); go("/companion/" + t.id); } }, "Start talking"));
    return;
  }

  const msgs = await api(`/api/companion/threads/${id}/messages`);
  const log = h("div", { class: "log", "aria-live": "polite" });
  const addMsg = (role, text) => {
    const body = h("div", {}, text);
    const el = h("div", { class: "msg " + role }, body);
    if (role === "assistant") el.append(h("div", { class: "tools" }, speakerButton(() => body.textContent, () => app.user.language)));
    log.append(el);
    log.scrollTop = log.scrollHeight;
    return { el, body };
  };
  msgs.forEach((m) => addMsg(m.role, m.content));
  if (!msgs.length) log.append(h("p", { class: "muted small", style: { textAlign: "center" } }, "Say hello, or tell me what's been weighing on you."));

  const box = h("textarea", { class: "input", rows: 1, placeholder: "Type here, or use the microphone", "aria-label": "Your message" });
  const send = h("button", { class: "btn primary icon", type: "submit", "aria-label": "Send" }, icon("send", 18));
  const mic = micWidget(() => app.user.language, (t) => { box.value = (box.value + " " + t).trim(); box.focus(); });
  const bannerSlot = h("div");
  let busy = false;

  async function submit(e) {
    e && e.preventDefault();
    const text = box.value.trim();
    if (!text || busy) return;
    busy = true; send.disabled = true; box.value = "";
    log.querySelector("p.muted")?.remove();
    addMsg("user", text);
    const bot = addMsg("assistant", "");
    bot.body.append(h("span", { class: "dots" }, h("span"), h("span"), h("span")));
    let got = "", failed = false;
    try {
      await stream(`/api/companion/threads/${id}/messages`, { content: text }, (ev) => {
        if (ev.type === "token") {
          if (!got) bot.body.textContent = "";
          got += ev.t; bot.body.textContent = got; log.scrollTop = log.scrollHeight;
        } else if (ev.type === "risk") {
          bannerSlot.replaceChildren(banner(ev.banner));
        } else if (ev.type === "error") {
          failed = true; bot.el.remove(); toast(ev.message);
        }
      });
    } catch (x) { failed = true; bot.el.remove(); toast(x.message); }
    busy = false; send.disabled = false; box.focus();
    if (!failed && got && app.user.read_aloud) tts.speak(got, app.user.language);
    if (failed) box.value = text;
  }
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) submit(e); });
  const readAloud = h("input", { type: "checkbox", checked: !!app.user.read_aloud, onchange: async (e) => {
    app.user = await api("/api/account", { method: "PUT", body: { read_aloud: e.target.checked } });
    if (!e.target.checked) tts.stop();
  } });
  pane.append(bannerSlot, log,
    h("form", { class: "composer", onsubmit: submit }, box, mic, send),
    h("div", { class: "row sp wrap" },
      h("label", { class: "switch small muted" }, readAloud, "Read replies aloud"),
      h("button", { class: "btn ghost sm danger", type: "button", onclick: async () => {
        if (!confirm("Delete this chat?")) return;
        await api("/api/companion/threads/" + id, { method: "DELETE" }); go("/companion");
      } }, icon("trash", 16), "Delete chat")));
}
