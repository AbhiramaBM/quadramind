import { api } from "../api.js?v=5.1.0";
import { h, icon, toast, dateText, empty, loading, errorBox } from "../ui.js?v=5.1.0";
import { micWidget } from "../voice.js?v=5.1.0";
import { app } from "../app.js?v=5.1.0";

const EMOTIONS = ["sad", "anxious", "stressed", "angry", "lonely", "tired", "calm", "hopeful", "happy", "grateful", "confused", "proud"];

export async function journalView(view) {
  const promptsRes = await api("/api/journal/prompts").catch(() => ({ prompts: [] }));
  const prompts = promptsRes.prompts || [];
  const f = { q: "", tag: "", start: "", end: "" };
  let editing = null, offset = 0;
  const PAGE = 15;

  const listBox = h("div", { class: "stack" });
  const editor = h("div", { class: "glass stack anim-item" });
  const aiBox = h("div", { class: "glass stack anim-item" });

  function drawEditor(entry) {
    editing = entry ? entry.id : null;
    const st = { tags: new Set(entry ? entry.tags : []), mood: entry ? entry.mood : null };
    const title = h("input", { class: "input", placeholder: "Entry title (optional)", maxlength: 120, value: entry ? entry.title : "" });
    const body = h("textarea", { class: "input", rows: 8, placeholder: "Write freely in your private reflection space...", maxlength: 20000 });
    body.value = entry ? entry.body : "";
    const priv = h("input", { type: "checkbox", checked: entry ? entry.private : false });

    const promptPills = prompts.length ? h("div", { class: "stack", style: { gap: "6px" } },
      h("span", { class: "tiny muted" }, "Guided reflection prompts:"),
      h("div", { class: "followups" }, prompts.map((pText) => h("button", {
        type: "button", class: "followup-btn",
        onclick: () => { body.value = (body.value ? body.value + "\n\n" : "") + pText + "\n"; body.focus(); },
      }, pText)))) : null;

    editor.replaceChildren(
      h("h3", {}, entry ? "Edit Journal Entry" : "New Reflection Entry"),
      promptPills,
      title,
      body,
      h("div", { class: "pills" }, EMOTIONS.map((g) => h("button", {
        type: "button", class: "chip" + (st.tags.has(g) ? " on" : ""), "aria-pressed": String(st.tags.has(g)),
        onclick: (e) => { st.tags.has(g) ? st.tags.delete(g) : st.tags.add(g); e.currentTarget.classList.toggle("on"); },
      }, g))),
      h("label", { class: "switch" }, priv, h("span", { class: "small" }, "Private lock (excluded from theme analysis and preview snippets)")),
      h("div", { class: "row wrap" },
        micWidget(() => app.user.language, (t) => { body.value = (body.value + " " + t).trim(); }),
        h("button", {
          class: "btn primary", type: "button",
          onclick: async () => {
            if (!body.value.trim()) return toast("Write something first.");
            const b = { title: title.value, body: body.value, tags: [...st.tags], private: priv.checked, mood: st.mood };
            try {
              editing ? await api("/api/journal/" + editing, { method: "PUT", body: b }) : await api("/api/journal", { method: "POST", body: b });
              toast("Journal entry saved."); drawEditor(null); offset = 0; await load(true);
            } catch (x) { toast(x.message); }
          },
        }, entry ? "Update Entry" : "Save Entry"),
        entry ? h("button", { class: "btn ghost", type: "button", onclick: () => drawEditor(null) }, "Cancel") : null));
  }

  async function load(reset) {
    if (reset) offset = 0;
    const p = new URLSearchParams({ limit: PAGE, offset, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
    const r = await api("/api/journal?" + p);
    const rows = r.items.map((j) => h("div", { class: "item" },
      h("div", { class: "grow" },
        h("div", { class: "row wrap", style: { gap: "6px" } }, h("b", {}, j.title || "Untitled"), j.private ? h("span", { class: "tag gen" }, "private") : null, j.tags.map((t) => h("span", { class: "tag" }, t))),
        h("p", { class: "small muted" }, dateText(j.created) + (j.preview ? " · " + j.preview : ""))),
      h("button", { class: "btn ghost sm", type: "button", "aria-label": "Edit entry", onclick: async () => { drawEditor(await api("/api/journal/" + j.id)); editor.scrollIntoView({ behavior: "smooth" }); } }, icon("edit", 16)),
      h("button", { class: "btn ghost sm danger", type: "button", "aria-label": "Delete entry", onclick: async () => { if (confirm("Delete this entry?")) { await api("/api/journal/" + j.id, { method: "DELETE" }); load(true); } } }, icon("trash", 16))));
    const prev = reset ? [] : [...listBox.querySelectorAll(".item")];
    listBox.replaceChildren(...prev, ...rows, rows.length === 0 && reset ? empty(f.q || f.tag || f.start || f.end ? "No entries match your filters." : "No journal entries yet.") : null,
      offset + r.items.length < r.total ? h("button", { class: "btn", type: "button", onclick: () => { offset += PAGE; load(false); } }, `Load more (${r.total - offset - r.items.length} left)`) : null);
  }

  const q = h("input", { class: "input", type: "search", placeholder: "Search entries...", "aria-label": "Search entries" });
  const tag = h("select", { class: "input", "aria-label": "Filter by feeling", style: { width: "auto" } }, h("option", { value: "" }, "Any feeling"), EMOTIONS.map((t) => h("option", { value: t }, t)));
  const from = h("input", { class: "input", type: "date", "aria-label": "From date", style: { width: "auto" } });
  const to = h("input", { class: "input", type: "date", "aria-label": "To date", style: { width: "auto" } });
  const apply = () => { f.q = q.value.trim(); f.tag = tag.value; f.start = from.value; f.end = to.value; load(true); };
  q.addEventListener("keydown", (e) => e.key === "Enter" && apply());
  [tag, from, to].forEach((el) => el.addEventListener("change", apply));

  const days = h("select", { class: "input", style: { width: "auto" }, "aria-label": "Period" }, [[7, "7 days"], [30, "30 days"], [90, "90 days"]].map(([v, l]) => h("option", { value: v, selected: v === 30 }, l)));
  const out = h("div");
  aiBox.append(
    h("h3", {}, "Theme & Pattern Reflection"),
    h("p", { class: "small muted" }, "Runs only when clicked. Excludes private entries and quotes your exact words."),
    h("div", { class: "row wrap" }, days, h("button", {
      class: "btn primary sm", type: "button",
      onclick: async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true; out.replaceChildren(loading("Extracting themes from non-private entries..."));
        try { out.replaceChildren(renderAnalysis(await api("/api/journal/analyze", { method: "POST", body: { days: Number(days.value) } }))); } catch (x) { out.replaceChildren(errorBox(x)); }
        btn.disabled = false;
      },
    }, "Analyze Themes")),
    out);

  view.append(
    h("div", { class: "stack", style: { marginBottom: "18px" } },
      h("h1", {}, "Personal Journal"),
      h("p", { class: "muted" }, "Split reflective writing canvas with search, date filters, private lock, and KB-linked theme insights.")),
    h("div", { class: "bento" },
      h("div", { class: "span-7 stack" }, editor, aiBox),
      h("div", { class: "glass span-5 stack anim-item" },
        h("h3", {}, "Journal Archive"),
        h("div", { class: "row wrap" }, q, tag, from, to, h("button", { class: "btn sm", type: "button", onclick: apply }, icon("search", 15), "Filter")),
        listBox)));

  drawEditor(null);
  await load(true);
}

function renderAnalysis(r) {
  const list = (t, items) => items.length ? h("div", { class: "stack", style: { gap: "8px" } }, h("b", { class: "small" }, t), items.map((i) => h("div", { class: "finding" }, h("p", { class: "small" }, i.text), h("div", { class: "quote" }, `“${i.quote}” `, h("span", { class: "tiny muted" }, i.date))))) : null;
  return h("div", { class: "stack" },
    h("p", { class: "tiny muted" }, `Looked at ${r.entries_used} entries.`),
    r.summary ? h("div", { class: "glass soft" }, h("p", { class: "small" }, r.summary)) : null,
    list("Recurring themes", r.themes),
    list("Emotional patterns", r.patterns),
    r.kb_references && r.kb_references.length ? h("div", { class: "row wrap" }, h("span", { class: "tiny muted" }, "Related KB:"), r.kb_references.map((k) => h("a", { class: "chip", href: `#/knowledge?topic=${encodeURIComponent(k.topic)}`, style: { fontSize: "12px", textDecoration: "none" } }, `${k.concept_title}`))) : null,
    r.questions.length ? h("div", { class: "stack", style: { gap: "4px" } }, h("b", { class: "small" }, "Questions to reflect on"), r.questions.map((q) => h("p", { class: "small" }, "• " + q))) : null);
}
