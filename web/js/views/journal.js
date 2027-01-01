import { api } from "../api.js";
import { h, icon, toast, dateText, empty, loading, errorBox } from "../ui.js";
import { micWidget } from "../voice.js";
import { app } from "../app.js";

const EMOTIONS = ["sad", "anxious", "stressed", "angry", "lonely", "tired", "calm", "hopeful", "happy", "grateful", "confused", "proud"];

export async function journalView(view) {
  const promptsRes = await api("/api/journal/prompts").catch(() => ({ prompts: [] }));
  const prompts = promptsRes.prompts || [];
  const f = { q: "", tag: "", start: "", end: "" };
  let editing = null, offset = 0;
  const PAGE = 15;

  const listBox = h("div", { class: "stack" });
  const editor = h("div", { class: "card stack" });
  const aiBox = h("div", { class: "card stack" });

  function drawEditor(entry) {
    editing = entry ? entry.id : null;
    const st = { tags: new Set(entry ? entry.tags : []), mood: entry ? entry.mood : null };
    const title = h("input", { class: "input", placeholder: "Title (optional)", maxlength: 120, value: entry ? entry.title : "" });
    const body = h("textarea", { class: "input", rows: 7, placeholder: "Write freely. Your journal persists locally in your database.", maxlength: 20000 });
    body.value = entry ? entry.body : "";
    const priv = h("input", { type: "checkbox", checked: entry ? entry.private : false });

    const promptPills = prompts.length ? h("div", { class: "stack", style: { gap: "6px" } },
      h("span", { class: "tiny muted" }, "Reflection prompts (click to use):"),
      h("div", { class: "followups" }, prompts.map((pText) => h("button", {
        type: "button", class: "followup-btn",
        onclick: () => { body.value = (body.value ? body.value + "\n\n" : "") + pText + "\n"; body.focus(); },
      }, pText)))) : null;

    editor.replaceChildren(
      h("h3", {}, entry ? "Edit entry" : "New entry"),
      promptPills,
      title,
      body,
      h("div", { class: "pills" }, EMOTIONS.map((g) => h("button", {
        type: "button", class: "chip" + (st.tags.has(g) ? " on" : ""), "aria-pressed": String(st.tags.has(g)),
        onclick: (e) => { st.tags.has(g) ? st.tags.delete(g) : st.tags.add(g); e.currentTarget.classList.toggle("on"); },
      }, g))),
      h("label", { class: "switch" }, priv, h("span", { class: "small" }, "Private entry. Excluded from theme reflection and previews.")),
      h("div", { class: "row wrap" },
        micWidget(() => app.user.language, (t) => { body.value = (body.value + " " + t).trim(); }),
        h("button", {
          class: "btn primary", type: "button",
          onclick: async () => {
            if (!body.value.trim()) return toast("Write something first.");
            const b = { title: title.value, body: body.value, tags: [...st.tags], private: priv.checked, mood: st.mood };
            try {
              editing ? await api("/api/journal/" + editing, { method: "PUT", body: b }) : await api("/api/journal", { method: "POST", body: b });
              toast("Saved."); drawEditor(null); offset = 0; await load(true);
            } catch (x) { toast(x.message); }
          },
        }, entry ? "Update entry" : "Save entry"),
        entry ? h("button", { class: "btn ghost", type: "button", onclick: () => drawEditor(null) }, "Cancel") : null));
  }

  async function load(reset) {
    if (reset) offset = 0;
    const p = new URLSearchParams({ limit: PAGE, offset, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
    const r = await api("/api/journal?" + p);
    const rows = r.items.map((j) => h("div", { class: "item" },
      h("div", { class: "grow" }, h("div", { class: "row wrap", style: { gap: "8px" } }, h("b", {}, j.title || "Untitled"), j.private ? h("span", { class: "tag gen" }, "private") : null, j.tags.map((t) => h("span", { class: "tag" }, t))),
        h("p", { class: "small muted" }, dateText(j.created) + (j.preview ? " · " + j.preview : ""))),
      h("button", { class: "btn ghost sm", type: "button", "aria-label": "Edit entry", onclick: async () => { drawEditor(await api("/api/journal/" + j.id)); editor.scrollIntoView({ behavior: "smooth" }); } }, icon("edit", 16)),
      h("button", { class: "btn ghost sm danger", type: "button", "aria-label": "Delete entry", onclick: async () => { if (confirm("Delete this entry?")) { await api("/api/journal/" + j.id, { method: "DELETE" }); load(true); } } }, icon("trash", 16))));
    const prev = reset ? [] : [...listBox.querySelectorAll(".item")];
    listBox.replaceChildren(...prev, ...rows, rows.length === 0 && reset ? empty(f.q || f.tag || f.start || f.end ? "Nothing matches these filters." : "No entries yet.") : null,
      offset + r.items.length < r.total ? h("button", { class: "btn", type: "button", onclick: () => { offset += PAGE; load(false); } }, `Show more (${r.total - offset - r.items.length} left)`) : null);
  }

  const q = h("input", { class: "input", type: "search", placeholder: "Search your entries", "aria-label": "Search entries" });
  const tag = h("select", { class: "input", "aria-label": "Filter by feeling", style: { width: "auto" } }, h("option", { value: "" }, "Any feeling"), EMOTIONS.map((t) => h("option", { value: t }, t)));
  const from = h("input", { class: "input", type: "date", "aria-label": "From date", style: { width: "auto" } });
  const to = h("input", { class: "input", type: "date", "aria-label": "To date", style: { width: "auto" } });
  const apply = () => { f.q = q.value.trim(); f.tag = tag.value; f.start = from.value; f.end = to.value; load(true); };
  q.addEventListener("keydown", (e) => e.key === "Enter" && apply());
  [tag, from, to].forEach((el) => el.addEventListener("change", apply));

  const days = h("select", { class: "input", style: { width: "auto" }, "aria-label": "Period" }, [[7, "last 7 days"], [30, "last 30 days"], [90, "last 90 days"]].map(([v, l]) => h("option", { value: v, selected: v === 30 }, l)));
  const out = h("div");
  aiBox.append(
    h("h3", {}, "Reflect on recurring themes"),
    h("p", { class: "small muted" }, "Runs only when requested. Private entries are never included, and every theme cites your exact words."),
    h("div", { class: "row wrap" }, days, h("button", {
      class: "btn", type: "button",
      onclick: async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true; out.replaceChildren(loading("Reviewing non-private entries..."));
        try { out.replaceChildren(renderAnalysis(await api("/api/journal/analyze", { method: "POST", body: { days: Number(days.value) } }))); } catch (x) { out.replaceChildren(errorBox(x)); }
        btn.disabled = false;
      },
    }, "Find themes and patterns")),
    out);

  view.append(
    h("div", { class: "hero" }, h("h1", {}, "Personal Journal"), h("p", { class: "muted" }, "Write, search, filter by date or feeling, and reflect with guided prompts.")),
    h("div", { class: "stack lg" }, editor, h("div", { class: "stack" }, h("h3", {}, "Your entries"), h("div", { class: "row wrap" }, q, tag, from, to, h("button", { class: "btn", type: "button", onclick: apply }, icon("search", 16), "Search")), listBox), aiBox));
  drawEditor(null);
  await load(true);
}

function renderAnalysis(r) {
  const list = (t, items) => items.length ? h("div", { class: "stack", style: { gap: "8px" } }, h("h3", {}, t), items.map((i) => h("div", { class: "finding" }, h("p", {}, i.text), h("div", { class: "quote" }, `“${i.quote}” `, h("span", { class: "tiny muted" }, i.date))))) : null;
  return h("div", { class: "stack" },
    h("p", { class: "tiny muted" }, `Looked at ${r.entries_used} entries. ${r.note}`),
    r.summary ? h("div", { class: "card soft" }, h("h3", {}, "Summary"), h("p", {}, r.summary)) : null,
    list("Recurring themes", r.themes),
    list("Emotional patterns", r.patterns),
    r.kb_references && r.kb_references.length ? h("div", { class: "row wrap" }, h("span", { class: "tiny muted" }, "Related knowledge:"), r.kb_references.map((k) => h("a", { class: "chip", href: `#/knowledge?topic=${encodeURIComponent(k.topic)}`, style: { fontSize: "12px", textDecoration: "none" } }, `${k.concept_title} (${k.topic})`))) : null,
    r.questions.length ? h("div", { class: "stack", style: { gap: "6px" } }, h("h3", {}, "Questions to reflect on"), r.questions.map((q) => h("p", {}, "• " + q))) : null);
}
