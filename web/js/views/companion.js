import { api, stream } from "../api.js?v=5.1.0";
import { go } from "../router.js?v=5.1.0";
import { h, icon, banner, toast, timeText, renderMarkdown } from "../ui.js?v=5.1.0";
import { micWidget, speakerButton, tts } from "../voice.js?v=5.1.0";
import { app, setUser } from "../app.js?v=5.1.0";

const MODES = [
  ["general", "General Support"],
  ["stress", "Stress Management"],
  ["anxiety", "Anxiety Education"],
  ["relationship", "Relationships"],
  ["motivation", "Motivation"],
  ["academic", "Academic Pressure"],
  ["reflection", "Personal Reflection"],
];

const LANGS = [
  ["auto", "Auto"],
  ["en", "English"],
  ["hi", "Hindi"],
  ["kn", "Kannada"],
  ["ta", "Tamil"],
  ["te", "Telugu"],
  ["ml", "Malayalam"],
];

const EMO_LABELS = {
  supportive: "Attentive & Supportive",
  calming: "Calming & Grounding",
  empathetic: "Warm & Empathetic",
  encouraging: "Encouraging",
  grounding: "Steady Care",
  crisis: "Immediate Safety Focus",
};

function refCard(r) {
  return h("details", { class: "ref-card" },
    h("summary", {},
      h("span", {}, icon("book", 15), " ", r.concept_title, " ", h("span", { class: "tag" }, r.topic)),
      h("span", { class: "tiny muted" }, `${r.author} (${r.publication_year}) ▾`)),
    h("div", { class: "ref-body" },
      h("p", { class: "small" }, r.explanation),
      r.example ? h("p", { class: "small muted" }, h("b", {}, "Example: "), r.example) : null,
      r.exercise && r.exercise !== r.example ? h("p", { class: "small muted" }, h("b", {}, "Practice: "), r.exercise) : null,
      h("div", { class: "row wrap small muted" },
        h("span", {}, h("b", {}, "Approach: "), r.psychological_approach),
        h("span", {}, h("b", {}, "Source: "), r.source_title),
        r.verified ? h("span", { class: "tag ok" }, "Verified source") : h("span", { class: "tag warn" }, "Unverified")),
      r.source_url ? h("p", { class: "tiny muted" },
        r.source_url.startsWith("http") ? h("a", { href: r.source_url, target: "_blank", rel: "noopener noreferrer" }, r.source_url) : r.source_url) : null));
}

export async function companionView(view, params) {
  const id = params.id ? Number(params.id) : null;
  const threadsBox = h("div", { class: "threads" });
  const pane = h("div", { class: "chat-main" });
  let q = "";

  async function loadThreads() {
    const rawList = await api("/api/companion/threads?limit=60" + (q ? "&q=" + encodeURIComponent(q) : ""));
    const list = Array.isArray(rawList) ? rawList : (rawList?.items || []);
    const search = h("input", { class: "input", type: "search", placeholder: "Search chats...", value: q, "aria-label": "Search chats", style: { padding: "8px 10px" } });
    search.addEventListener("keydown", (e) => { if (e.key === "Enter") { q = search.value.trim(); loadThreads(); } });
    threadsBox.replaceChildren(
      h("button", { class: "btn primary sm", type: "button", onclick: () => newChat("general"), style: { justifyContent: "center" } }, icon("plus", 15), "New Chat"),
      search,
      ...list.map((t) => h("div", { class: "trow" },
        h("button", { type: "button", class: "tbtn" + (t.id === id ? " on" : ""), title: t.title, onclick: () => go("/companion/" + t.id) },
          t.title + (t.temporary ? " (unsaved)" : "")),
        h("button", {
          class: "btn ghost icon sm", type: "button", title: "Delete chat", "aria-label": "Delete chat",
          onclick: async () => { if (confirm("Delete this conversation?")) { await api(`/api/companion/threads/${t.id}`, { method: "DELETE" }); if (t.id === id) go("/companion"); else loadThreads(); } },
        }, icon("trash", 14)))),
      !list.length ? h("p", { class: "tiny muted", style: { padding: "6px 8px" } }, q ? "No chats match." : "No conversations yet.") : null);
  }

  async function newChat(mode = "general") {
    const t = await api("/api/companion/threads", { method: "POST", body: { mode: typeof mode === "string" ? mode : "general" } });
    go("/companion/" + t.id);
  }

  view.append(h("div", { class: "chat-studio anim-item" }, h("div", { class: "chat-rail" }, threadsBox), pane));
  await loadThreads();

  if (id === null) {
    const modeSel = h("select", { class: "input", style: { width: "auto" }, "aria-label": "Conversation focus" },
      MODES.map(([v, l]) => h("option", { value: v }, l)));
    const starters = [
      "I keep overthinking everything.",
      "Work pressure and exams are keeping me awake at night.",
      "I feel lonely and disconnected from people lately.",
      "I keep procrastinating and feeling guilty about it.",
    ];
    pane.append(h("div", { class: "log", style: { justifyContent: "center", alignItems: "center", textAlign: "center" } },
      h("div", { class: "neural-orb", style: { width: "130px", height: "130px", marginBottom: "10px" }, "aria-hidden": "true" },
        h("div", { class: "orbit" }),
        h("div", { class: "orbit o2" }),
        h("div", { class: "core", style: { width: "66px", height: "66px", borderRadius: "22px" } }, icon("brain", 30))),
      h("span", { class: "tag ok" }, "Knowledge-Grounded Companion"),
      h("h1", { style: { fontSize: "28px" } }, "QuadraMinds Companion"),
      h("p", { class: "muted", style: { maxWidth: "540px" } }, "Calm, supportive, psychology-informed conversation backed by our 20-topic curated knowledge base. Educational reflection only—never diagnoses."),
      h("div", { class: "row wrap", style: { justifyContent: "center" } },
        modeSel,
        h("button", { class: "btn primary", type: "button", onclick: () => newChat(modeSel.value) }, "Start Conversation")),
      h("div", { class: "stack", style: { maxWidth: "600px", marginTop: "10px" } },
        h("span", { class: "tiny muted" }, "Suggested starters"),
        h("div", { class: "followups", style: { justifyContent: "center" } }, starters.map((s) =>
          h("button", {
            type: "button", class: "followup-btn",
            onclick: async () => {
              const t = await api("/api/companion/threads", { method: "POST", body: { mode: modeSel.value } });
              sessionStorage.setItem("qm_pending_prompt", s);
              go("/companion/" + t.id);
            },
          }, s))))));
    return;
  }

  const page = await api(`/api/companion/threads/${id}/messages?limit=40`);
  const pageMessages = Array.isArray(page) ? page : (page?.messages || []);
  const log = h("div", { class: "log", "aria-live": "polite" });
  const lang = () => app.user.language;

  const orb = h("div", { class: "avatar-orb state-supportive" }, icon("brain", 19));
  const emoPill = h("span", { class: "tag" }, EMO_LABELS.supportive);

  function setCompanionMood(state) {
    const st = state || "supportive";
    orb.className = "avatar-orb state-" + st;
    emoPill.textContent = EMO_LABELS[st] || EMO_LABELS.supportive;
  }

  function renderAttachments(wrap, meta) {
    wrap.querySelectorAll(".attach").forEach((x) => x.remove());
    const refs = meta.references || [];
    const fups = meta.followups || [];
    const relTopics = meta.related_topics || [];
    if (!refs.length && !fups.length && !relTopics.length) return;
    const attach = h("div", { class: "attach stack", style: { width: "100%", gap: "8px" } });
    if (refs.length) attach.append(h("div", { class: "ref-list" }, refs.map(refCard)));
    if (relTopics.length) {
      attach.append(h("div", { class: "row wrap" },
        h("span", { class: "tiny muted" }, "Related topics:"),
        relTopics.map((tp) => h("a", { class: "chip", href: `#/knowledge?topic=${encodeURIComponent(tp)}`, style: { fontSize: "12px", padding: "3px 10px", textDecoration: "none" } }, tp))));
    }
    if (fups.length) {
      attach.append(h("div", { class: "followups" }, fups.map((qText) =>
        h("button", { type: "button", class: "followup-btn", onclick: () => { if (!busy) run("send", qText); } }, qText))));
    }
    wrap.append(attach);
  }

  function addMsg(role, text, meta = {}) {
    const contentEl = role === "assistant" ? renderMarkdown(text) : h("div", {}, text);
    const tsEl = h("span", {}, timeText(meta.created || Date.now() / 1000) + (role === "assistant" && meta.topic ? ` · ${meta.topic}` : ""));
    const tools = h("div", { class: "tools" });
    const msgBox = h("div", { class: "msg " + role }, contentEl, h("div", { class: "meta-row" }, tsEl, tools));
    const wrap = h("div", { class: "msg-wrap " + role }, msgBox);
    if (role === "assistant") {
      const upBtn = h("button", {
        class: "btn ghost sm fb-btn" + (meta.feedback === 1 ? " active" : ""), type: "button", "aria-label": "Helpful",
        onclick: () => sendFeedback(meta.id, 1, upBtn, downBtn),
      }, icon("thumbUp", 13));
      const downBtn = h("button", {
        class: "btn ghost sm fb-btn" + (meta.feedback === -1 ? " active" : ""), type: "button", "aria-label": "Not helpful",
        onclick: () => sendFeedback(meta.id, -1, upBtn, downBtn),
      }, icon("thumbDown", 13));

      tools.append(
        speakerButton(() => contentEl.textContent, lang),
        h("button", {
          class: "btn ghost sm", type: "button", "aria-label": "Copy reply",
          onclick: async () => { try { await navigator.clipboard.writeText(contentEl.textContent); toast("Copied."); } catch (_) { toast("Copy blocked."); } },
        }, icon("copy", 13), "Copy"),
        upBtn,
        downBtn);
      wrap._msgId = meta.id;
      renderAttachments(wrap, meta);
      if (meta.emotion_state) setCompanionMood(meta.emotion_state);
    }
    log.append(wrap);
    log.scrollTop = log.scrollHeight;
    return { wrap, msgBox, contentEl, tsEl, tools };
  }

  async function sendFeedback(mid, val, upBtn, downBtn) {
    const targetId = mid || upBtn.closest(".msg-wrap")?._msgId;
    if (!targetId) return;
    const isSame = (val === 1 && upBtn.classList.contains("active")) || (val === -1 && downBtn.classList.contains("active"));
    const nextVal = isSame ? 0 : val;
    await api(`/api/companion/messages/${targetId}/feedback`, { method: "POST", body: { feedback: nextVal } });
    upBtn.classList.toggle("active", nextVal === 1);
    downBtn.classList.toggle("active", nextVal === -1);
    toast(nextVal === 1 ? "Thanks for the feedback." : nextVal === -1 ? "Feedback noted." : "Feedback cleared.");
  }

  function markLast() {
    log.querySelectorAll(".regen").forEach((b) => b.remove());
    const last = [...log.querySelectorAll(".msg-wrap.assistant")].pop();
    if (last) {
      last.querySelector(".tools").append(
        h("button", { class: "btn ghost sm regen", type: "button", onclick: () => run("regenerate"), "aria-label": "Regenerate reply" }, icon("refresh", 13), "Regenerate"));
    }
  }

  if (page?.has_more) {
    log.append(h("button", {
      class: "btn sm", type: "button",
      onclick: async (e) => {
        const older = await api(`/api/companion/threads/${id}/messages?limit=40&before=${pageMessages[0].id}`);
        const olderMsgs = Array.isArray(older) ? older : (older?.messages || []);
        const anchor = e.currentTarget.nextSibling;
        olderMsgs.forEach((m) => log.insertBefore(addMsg(m.role, m.content, m).wrap, anchor));
        pageMessages.unshift(...olderMsgs);
        e.currentTarget.remove();
      },
    }, "Load earlier messages"));
  }
  pageMessages.forEach((m) => addMsg(m.role, m.content, m));
  if (!pageMessages.length) {
    log.append(h("p", { class: "muted small empty", style: { textAlign: "center" } }, "Say hello or describe what's on your mind—I'm listening."));
  }
  markLast();

  const box = h("textarea", { class: "input", rows: 1, placeholder: "Share your thoughts or ask a question...", "aria-label": "Your message" });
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
      const last = [...log.querySelectorAll(".msg-wrap.assistant")].pop();
      const body = last.querySelector(".msg > div");
      bot = { wrap: last, contentEl: body, tsEl: last.querySelector(".meta-row > span") };
      bot.contentEl.replaceChildren();
    } else {
      addMsg("user", text, { created: Date.now() / 1000 });
      bot = addMsg("assistant", "", { created: Date.now() / 1000 });
    }
    bot.contentEl.append(h("span", { class: "dots" }, h("span"), h("span"), h("span")));
    let got = "", failed = false, doneMeta = null;
    ctl = new AbortController();
    try {
      await stream(
        kind === "regenerate" ? `/api/companion/threads/${id}/regenerate` : `/api/companion/threads/${id}/messages`,
        kind === "regenerate" ? {} : { content: text },
        (ev) => {
          if (ev.type === "token") {
            got += ev.t;
            bot.contentEl.replaceChildren(renderMarkdown(got));
            log.scrollTop = log.scrollHeight;
          } else if (ev.type === "risk") {
            bannerSlot.replaceChildren(banner(ev.banner));
          } else if (ev.type === "done") {
            doneMeta = ev;
          } else if (ev.type === "error") {
            failed = true;
            toast(ev.message);
          }
        },
        ctl.signal,
      );
    } catch (x) {
      if (x.name !== "AbortError") { failed = true; toast(x.message); }
    }
    busy = false; send.disabled = false; stop.classList.add("hidden"); ctl = null; box.focus();
    if (failed && !got) {
      if (kind === "regenerate") { await go("/companion/" + id); location.reload(); return; }
      bot.wrap.previousSibling?.remove();
      bot.wrap.remove();
      box.value = text;
    } else if (!got) {
      bot.contentEl.textContent = "(stopped)";
    } else if (doneMeta) {
      bot.wrap._msgId = doneMeta.id;
      bot.tsEl.textContent = `${timeText(doneMeta.created)} · ${doneMeta.topic || ""}`;
      setCompanionMood(doneMeta.emotion_state);
      renderAttachments(bot.wrap, doneMeta);
      if (app.user.read_aloud) tts.speak(got, lang());
    }
    markLast();
    loadThreads();
  }

  const submit = (e) => { e && e.preventDefault(); const t = box.value.trim(); if (!t || busy) return; box.value = ""; run("send", t); };
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(e); } });

  const modeSel = h("select", {
    class: "input", style: { width: "auto", padding: "6px 10px" }, "aria-label": "Conversation focus",
    onchange: async (e) => { await api("/api/companion/threads/" + id, { method: "PATCH", body: { mode: e.target.value } }); toast("Focus mode updated."); },
  }, MODES.map(([v, l]) => h("option", { value: v, selected: v === page.thread.mode }, l)));

  const langSel = h("select", {
    class: "input", style: { width: "auto", padding: "6px 10px" }, "aria-label": "Companion language",
    onchange: async (e) => { setUser(await api("/api/account", { method: "PUT", body: { language: e.target.value } })); toast("Language updated."); },
  }, LANGS.map(([v, l]) => h("option", { value: v, selected: v === app.user.language }, l)));

  const readAloud = h("input", {
    type: "checkbox", checked: !!app.user.read_aloud,
    onchange: async (e) => { setUser(await api("/api/account", { method: "PUT", body: { read_aloud: e.target.checked } })); if (!e.target.checked) tts.stop(); },
  });

  pane.append(
    h("div", { class: "companion-hud" },
      h("div", { class: "row" },
        orb,
        h("div", { class: "stack", style: { gap: "2px" } },
          h("b", { class: "small", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "240px" } }, page.thread.title),
          emoPill)),
      h("div", { class: "row wrap" },
        modeSel,
        langSel,
        h("button", {
          class: "btn ghost sm", type: "button",
          onclick: async () => { const n = prompt("Rename conversation", page.thread.title); if (n && n.trim()) { await api("/api/companion/threads/" + id, { method: "PATCH", body: { title: n.trim() } }); location.reload(); } },
        }, icon("edit", 14), "Rename"),
        h("button", {
          class: "btn ghost sm", type: "button",
          onclick: async () => { if (confirm("Clear all messages in this chat?")) { await api(`/api/companion/threads/${id}/clear`, { method: "POST" }); location.reload(); } },
        }, "Clear"),
        h("label", { class: "row tiny" }, readAloud, "Voice"))),
    bannerSlot,
    log,
    h("form", { class: "composer", onsubmit: submit }, mic, box, stop, send));

  const pending = sessionStorage.getItem("qm_pending_prompt");
  if (pending) {
    sessionStorage.removeItem("qm_pending_prompt");
    run("send", pending);
  }
}
