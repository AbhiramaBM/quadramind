import { api, stream } from "../api.js";
import { go } from "../router.js";
import { h, icon, banner, toast, timeText, renderMarkdown } from "../ui.js";
import { micWidget, speakerButton, tts } from "../voice.js";
import { app, setUser } from "../app.js";

const MODES = [
  ["general", "General support"],
  ["stress", "Stress management"],
  ["anxiety", "Anxiety education"],
  ["relationship", "Relationships"],
  ["motivation", "Motivation & confidence"],
  ["academic", "Academic pressure"],
  ["reflection", "Personal reflection"],
];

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
        r.source_url.startsWith("http")
          ? h("a", { href: r.source_url, target: "_blank", rel: "noopener noreferrer" }, r.source_url)
          : r.source_url) : null,
      r.related_concepts && r.related_concepts.length
        ? h("div", { class: "row wrap" }, h("span", { class: "tiny muted" }, "Related:"),
            h("a", { class: "chip", href: `#/knowledge?topic=${encodeURIComponent(r.topic)}`, style: { fontSize: "12px", padding: "3px 10px", textDecoration: "none" } }, `More in ${r.topic}`))
        : null));
}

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
      h("button", { class: "btn primary sm", type: "button", onclick: () => newChat("general"), style: { justifyContent: "center", marginBottom: "6px" } }, icon("plus", 15), "New conversation"),
      search,
      ...list.map((t) => h("div", { class: "trow" },
        h("button", { type: "button", class: "tbtn" + (t.id === id ? " on" : ""), title: t.title, onclick: () => go("/companion/" + t.id) },
          t.title + (t.temporary ? " (unsaved)" : "")),
        h("button", {
          class: "btn ghost icon sm", type: "button", title: "Delete chat", "aria-label": "Delete chat",
          onclick: async () => { if (confirm("Delete this conversation?")) { await api(`/api/companion/threads/${t.id}`, { method: "DELETE" }); if (t.id === id) go("/companion"); else loadThreads(); } },
        }, icon("trash", 14)))),
      !list.length ? h("p", { class: "tiny muted", style: { padding: "6px 10px" } }, q ? "No chats match." : "No chats yet.") : null);
  }

  async function newChat(mode = "general") {
    const t = await api("/api/companion/threads", { method: "POST", body: { mode: typeof mode === "string" ? mode : "general" } });
    go("/companion/" + t.id);
  }

  view.append(h("div", { class: "chat" }, threadsBox, pane));
  await loadThreads();

  if (id === null) {
    const modeSel = h("select", { class: "input", style: { width: "auto" }, "aria-label": "Conversation focus" },
      MODES.map(([v, l]) => h("option", { value: v }, l)));
    const samples = [
      "I keep overthinking everything.",
      "I'm stressed about deadlines and can't sleep.",
      "I keep putting off important work and feel guilty.",
      "I feel anxious around social situations.",
    ];
    const modeTag = app.status?.llm?.configured ? `Grounded Hosted Adapter (${app.status.llm.model})` : "Retrieval Mode (Curated Psychology Knowledge Base)";
    pane.append(h("div", { class: "log" },
      h("div", { class: "hero", style: { marginBottom: "10px" } },
        h("span", { class: "tag", style: { width: "fit-content" } }, modeTag),
        h("h1", {}, "QuadraMinds Companion"),
        h("p", { class: "muted" }, "A calm, psychology-informed companion grounded in curated cognitive, behavioural, sleep, and mindfulness knowledge. I do not diagnose disorders.")),
      h("label", { class: "field", style: { maxWidth: "320px" } }, "Conversation focus", modeSel),
      h("div", { class: "row wrap" },
        h("button", { class: "btn primary", type: "button", onclick: () => newChat(modeSel.value) }, "Start talking")),
      h("div", { class: "stack", style: { marginTop: "14px" } },
        h("span", { class: "small muted" }, "Or start directly with a topic:"),
        h("div", { class: "followups" }, samples.map((s) => h("button", {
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
  const log = h("div", { class: "log", "aria-live": "polite" });
  const lang = () => app.user.language;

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
      tools.append(
        speakerButton(() => contentEl.textContent, lang),
        h("button", {
          class: "btn ghost sm", type: "button", "aria-label": "Copy reply",
          onclick: async () => { try { await navigator.clipboard.writeText(contentEl.textContent); toast("Copied."); } catch (_) { toast("Copy blocked by browser."); } },
        }, icon("copy", 14), "Copy"));
      renderAttachments(wrap, meta);
    }
    log.append(wrap);
    log.scrollTop = log.scrollHeight;
    return { wrap, msgBox, contentEl, tsEl, tools };
  }

  function markLast() {
    log.querySelectorAll(".regen").forEach((b) => b.remove());
    const wraps = [...log.querySelectorAll(".msg-wrap.assistant")];
    const last = wraps.pop();
    if (last) {
      last.querySelector(".tools").append(
        h("button", { class: "btn ghost sm regen", type: "button", onclick: () => run("regenerate"), "aria-label": "Regenerate reply" }, icon("refresh", 14), "Regenerate"));
    }
  }

  if (page.has_more) {
    log.append(h("button", {
      class: "btn sm", type: "button",
      onclick: async (e) => {
        const older = await api(`/api/companion/threads/${id}/messages?limit=40&before=${page.messages[0].id}`);
        const anchor = e.currentTarget.nextSibling;
        older.messages.forEach((m) => {
          const item = addMsg(m.role, m.content, m);
          log.insertBefore(item.wrap, anchor);
        });
        page.messages = older.messages.concat(page.messages);
        e.currentTarget.remove();
      },
    }, "Load earlier messages"));
  }
  page.messages.forEach((m) => addMsg(m.role, m.content, m));
  if (!page.messages.length) {
    log.append(h("p", { class: "muted small empty", style: { textAlign: "center" } }, "Share what's on your mind—I'll draw from our psychology knowledge base to explore it together."));
  }
  markLast();

  const box = h("textarea", { class: "input", rows: 1, placeholder: "Type here, or use the microphone...", "aria-label": "Your message" });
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
    } else {
      if (doneMeta) {
        bot.tsEl.textContent = `${timeText(doneMeta.created)} · ${doneMeta.topic || ""}`;
        renderAttachments(bot.wrap, doneMeta);
      }
      if (app.user.read_aloud) tts.speak(got, lang());
    }
    markLast();
    loadThreads();
  }

  const submit = (e) => { e && e.preventDefault(); const t = box.value.trim(); if (!t || busy) return; box.value = ""; run("send", t); };
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(e); } });

  const mode = h("select", {
    class: "input", "aria-label": "Conversation focus",
    onchange: async (e) => { await api("/api/companion/threads/" + id, { method: "PATCH", body: { mode: e.target.value } }); toast("Focus updated."); },
  }, MODES.map(([v, l]) => h("option", { value: v, selected: v === page.thread.mode }, l)));

  const readAloud = h("input", {
    type: "checkbox", checked: !!app.user.read_aloud,
    onchange: async (e) => { setUser(await api("/api/account", { method: "PUT", body: { read_aloud: e.target.checked } })); if (!e.target.checked) tts.stop(); },
  });

  pane.append(
    h("div", { class: "modebar" },
      h("b", { class: "small", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "35%" } }, page.thread.title),
      mode,
      h("button", {
        class: "btn ghost sm", type: "button",
        onclick: async () => { const n = prompt("Rename this chat", page.thread.title); if (n && n.trim()) { await api("/api/companion/threads/" + id, { method: "PATCH", body: { title: n.trim() } }); location.reload(); } },
      }, icon("edit", 14), "Rename"),
      h("button", {
        class: "btn ghost sm", type: "button",
        onclick: async () => { if (confirm("Clear all messages in this chat?")) { await api(`/api/companion/threads/${id}/clear`, { method: "POST" }); location.reload(); } },
      }, "Clear"),
      h("button", {
        class: "btn ghost sm danger", type: "button",
        onclick: async () => { if (confirm("Delete this chat?")) { await api(`/api/companion/threads/${id}`, { method: "DELETE" }); go("/companion"); } },
      }, icon("trash", 14), "Delete"),
      h("label", { class: "row small", style: { marginLeft: "auto" } }, readAloud, "Read aloud")),
    bannerSlot,
    log,
    h("form", { class: "composer", onsubmit: submit }, mic, box, stop, send));

  const pending = sessionStorage.getItem("qm_pending_prompt");
  if (pending) {
    sessionStorage.removeItem("qm_pending_prompt");
    run("send", pending);
  }
}
