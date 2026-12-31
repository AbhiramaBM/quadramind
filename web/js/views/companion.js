import { api, stream } from "../api.js";
import { go } from "../router.js";
import { h, icon, banner, toast, dateText } from "../ui.js";
import { micWidget, speakerButton, tts } from "../voice.js";
import { app, setUser } from "../app.js";
import { aiNotice } from "./dashboard.js";

const MODES = [["general", "General support"], ["stress", "Stress management"], ["anxiety", "Anxiety-related"], ["relationship", "Relationships"], ["motivation", "Motivation and confidence"], ["academic", "Academic pressure"], ["reflection", "Personal reflection"]];

export async function companionView(view, params) {
  const id = params.id ? Number(params.id) : null;
  const threadsBox = h("div", { class: "threads" });
  const pane = h("div", { class: "pane" });
  let q = "";
  async function loadThreads() {
    const list = await api("/api/companion/threads?limit=60" + (q ? "&q=" + encodeURIComponent(q) : ""));
    const search = h("input", { class: "input", type: "search", placeholder: "Search chats", value: q, "aria-label": "Search chats", style: { padding: "8px 10px" } });
    search.addEventListener("keydown", (e) => { if (e.key === "Enter") { q = search.value.trim(); loadThreads(); } });
    threadsBox.replaceChildren(
      h("button", { type: "button", onclick: newChat }, icon("plus", 16), " New chat"), search,
      ...list.map((t) => h("button", { type: "button", class: t.id === id ? "on" : "", title: t.title, onclick: () => go("/companion/" + t.id) }, t.title + (t.temporary ? " (not saved)" : ""))),
      !list.length ? h("p", { class: "tiny muted", style: { padding: "6px 10px" } }, q ? "No chats match." : "No chats yet.") : null);
  }
  async function newChat(mode = "general") {
    const t = await api("/api/companion/threads", { method: "POST", body: { mode: typeof mode === "string" ? mode : "general" } });
    go("/companion/" + t.id);
  }
  view.append(aiNotice(), h("div", { class: "chat" }, threadsBox, pane));
  await loadThreads();

  if (id === null) {
    const modeSel = h("select", { class: "input", style: { width: "auto" }, "aria-label": "Conversation focus" }, MODES.map(([v, l]) => h("option", { value: v }, l)));
    pane.append(h("div", { class: "log" }, h("div", { class: "hero" }, h("h1", {}, "I'm here. What's on your mind?"),
      h("p", { class: "muted" }, "Write or speak in whatever language feels natural. I'm an AI running on this computer, not a therapist.")),
      h("label", { class: "field", style: { maxWidth: "320px" } }, "What would you like to focus on?", modeSel),
      h("div", {}, h("button", { class: "btn primary", type: "button", onclick: () => newChat(modeSel.value) }, "Start talking"))));
    return;
  }

  const page = await api(`/api/companion/threads/${id}/messages?limit=40`);
  const log = h("div", { class: "log", "aria-live": "polite" });
  const lang = () => app.user.language;
  let lastBot = null;

  function addMsg(role, text, mid) {
    const body = h("div", {}, text);
    const tools = h("div", { class: "tools" });
    const el = h("div", { class: "msg " + role }, body, tools);
    if (role === "assistant") {
      tools.append(speakerButton(() => body.textContent, lang),
        h("button", { class: "btn ghost sm", type: "button", "aria-label": "Copy reply", onclick: async () => { try { await navigator.clipboard.writeText(body.textContent); toast("Copied."); } catch (_) { toast("Your browser did not allow copying."); } } }, icon("copy", 14), "Copy"));
    }
    log.append(el);
    log.scrollTop = log.scrollHeight;
    return { el, body, tools };
  }
  function markLast() {
    log.querySelectorAll(".regen").forEach((b) => b.remove());
    const last = [...log.querySelectorAll(".msg.assistant")].pop();
    if (last) last.querySelector(".tools").append(h("button", { class: "btn ghost sm regen", type: "button", onclick: () => run("regenerate"), "aria-label": "Write a new reply" }, icon("refresh", 14), "Redo"));
  }

  if (page.has_more) log.append(h("button", { class: "btn sm", type: "button", onclick: async (e) => {
    const first = log.querySelector(".msg");
    const older = await api(`/api/companion/threads/${id}/messages?limit=40&before=${page.messages[0].id}`);
    older.messages.reverse().forEach((m) => { const el = addMsg(m.role, m.content).el; log.insertBefore(el, e.currentTarget.nextSibling); });
    page.messages = older.messages.concat(page.messages); e.currentTarget.remove();
  } }, "Load earlier messages"));
  page.messages.forEach((m) => addMsg(m.role, m.content));
  if (!page.messages.length) log.append(h("p", { class: "muted small empty", style: { textAlign: "center" } }, "Say hello, or tell me what has been weighing on you."));
  markLast();

  const box = h("textarea", { class: "input", rows: 1, placeholder: "Type here, or use the microphone", "aria-label": "Your message" });
  const send = h("button", { class: "btn primary icon", type: "submit", "aria-label": "Send" }, icon("send", 18));
  const stop = h("button", { class: "btn hidden", type: "button" }, "Stop");
  const mic = micWidget(lang, (t) => { box.value = (box.value + " " + t).trim(); box.focus(); });
  const bannerSlot = h("div");
  let busy = false, ctl = null;
  stop.addEventListener("click", () => ctl && ctl.abort());

  async function run(kind, text) {
    if (busy) return;
    busy = true; send.disabled = true; stop.classList.remove("hidden");
    log.querySelector(".empty")?.remove();
    log.querySelectorAll(".regen").forEach((b) => b.remove());
    let bot;
    if (kind === "regenerate") {
      const last = [...log.querySelectorAll(".msg.assistant")].pop();
      bot = { el: last, body: last.querySelector("div") };
      bot.body.textContent = "";
    } else { addMsg("user", text); bot = addMsg("assistant", ""); }
    bot.body.append(h("span", { class: "dots" }, h("span"), h("span"), h("span")));
    let got = "", failed = false;
    ctl = new AbortController();
    try {
      await stream(kind === "regenerate" ? `/api/companion/threads/${id}/regenerate` : `/api/companion/threads/${id}/messages`, kind === "regenerate" ? {} : { content: text }, (ev) => {
        if (ev.type === "token") { if (!got) bot.body.textContent = ""; got += ev.t; bot.body.textContent = got; log.scrollTop = log.scrollHeight; }
        else if (ev.type === "risk") bannerSlot.replaceChildren(banner(ev.banner));
        else if (ev.type === "error") { failed = true; toast(ev.message); }
      }, ctl.signal);
    } catch (x) { if (x.name !== "AbortError") { failed = true; toast(x.message); } }
    busy = false; send.disabled = false; stop.classList.add("hidden"); ctl = null; box.focus();
    if (failed && !got) {
      if (kind === "regenerate") { await go("/companion/" + id); location.reload(); return; }
      bot.el.previousSibling?.remove(); bot.el.remove(); box.value = text;
    } else if (!got) { bot.body.textContent = "(stopped)"; }
    else if (app.user.read_aloud && !ctl) tts.speak(got, lang());
    markLast();
    loadThreads();
  }
  const submit = (e) => { e && e.preventDefault(); const t = box.value.trim(); if (!t || busy) return; box.value = ""; run("send", t); };
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) submit(e); });

  const mode = h("select", { class: "input", "aria-label": "Conversation focus", onchange: async (e) => { await api("/api/companion/threads/" + id, { method: "PATCH", body: { mode: e.target.value } }); toast("Focus changed for the next replies."); } },
    MODES.map(([v, l]) => h("option", { value: v, selected: v === page.thread.mode }, l)));
  const readAloud = h("input", { type: "checkbox", checked: !!app.user.read_aloud, onchange: async (e) => { setUser(await api("/api/account", { method: "PUT", body: { read_aloud: e.target.checked } })); if (!e.target.checked) tts.stop(); } });
  pane.append(
    h("div", { class: "modebar" }, h("b", { class: "small", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "40%" } }, page.thread.title), mode,
      h("button", { class: "btn ghost sm", type: "button", onclick: async () => { const n = prompt("Rename this chat", page.thread.title); if (n && n.trim()) { await api("/api/companion/threads/" + id, { method: "PATCH", body: { title: n.trim() } }); location.reload(); } } }, icon("edit", 14), "Rename"),
      h("button", { class: "btn ghost sm", type: "button", onclick: async () => { if (confirm("Clear all messages in this chat? The chat itself stays.")) { await api(`/api/companion/threads/${id}/clear`, { method: "POST" }); location.reload(); } } }, "Clear"),
      h("button", { class: "btn ghost sm danger", type: "button", onclick: async () => { if (confirm("Delete this chat?")) { await api("/api/companion/threads/" + id, { method: "DELETE" }); go("/companion"); } } }, icon("trash", 14), "Delete")),
    bannerSlot, log,
    h("form", { class: "composer", onsubmit: submit }, box, mic, stop, send),
    h("div", { class: "row sp wrap", style: { padding: "0 14px 12px" } }, h("label", { class: "switch small muted", style: { padding: 0 } }, readAloud, "Read replies aloud"),
      h("span", { class: "tiny muted" }, page.thread.temporary ? "This chat is not being saved." : "AI companion, not a therapist.")));
}
