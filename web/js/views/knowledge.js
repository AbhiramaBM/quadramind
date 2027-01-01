import { api } from "../api.js";
import { h, icon, toast, empty, openModal } from "../ui.js";
import { app } from "../app.js";

export async function knowledgeView(view, params) {
  const topicData = await api("/api/knowledge/topics");
  const allTopics = topicData.all_topics || [];
  let q = (params?.query?.q) || "";
  let selectedTopic = (params?.query?.topic) || "";
  let verifiedOnly = false;

  const listBox = h("div", { class: "stack" });
  const topicBar = h("div", { class: "pills" });

  function renderEntryCard(e) {
    const adminBtns = app.user.is_admin ? h("div", { class: "row wrap", style: { marginTop: "6px" } },
      h("button", { class: "btn sm", type: "button", onclick: () => openEditor(e) }, icon("edit", 14), "Edit"),
      h("button", { class: "btn sm", type: "button", onclick: async () => {
        const res = await api(`/api/knowledge/${e.knowledge_id}/verify`, { method: "POST", body: { status: e.verified ? "rejected" : "verified" } });
        toast(res.verified ? "Marked verified." : "Marked unverified.");
        await loadEntries();
      } }, icon("check", 14), e.verified ? "Re-verify / Unverify" : "Verify source"),
      h("button", { class: "btn sm danger", type: "button", onclick: async () => {
        if (confirm(`Delete "${e.concept_title}"?`)) {
          await api(`/api/knowledge/${e.knowledge_id}`, { method: "DELETE" });
          toast("Deleted.");
          await loadEntries();
        }
      } }, icon("trash", 14), "Delete")) : null;

    return h("details", { class: "ref-card" },
      h("summary", {},
        h("div", { class: "row wrap", style: { gap: "8px" } },
          h("span", {}, e.concept_title),
          h("span", { class: "tag" }, e.topic),
          e.verified ? h("span", { class: "tag ok" }, "Verified") : h("span", { class: "tag warn" }, "Unverified")),
        h("span", { class: "tiny muted" }, `${e.author} (${e.publication_year}) ▾`)),
      h("div", { class: "ref-body" },
        h("p", { class: "small muted" }, h("b", {}, "Subtopic: "), e.subtopic, " · ", h("b", {}, "Approach: "), e.psychological_approach),
        h("p", {}, e.detailed_explanation),
        e.practical_examples.length ? h("div", { class: "stack", style: { gap: "4px" } },
          h("b", { class: "small" }, "Practical examples & exercises"),
          h("ul", { class: "small", style: { margin: 0, paddingLeft: "18px" } }, e.practical_examples.map((ex) => h("li", {}, ex)))) : null,
        h("div", { class: "card soft stack", style: { padding: "12px", gap: "4px" } },
          h("span", { class: "small" }, h("b", {}, "Source: "), `${e.source_title} — ${e.author} (${e.publication_year})`),
          h("span", { class: "tiny muted" }, `${e.publication_type} · Licence: ${e.licence}`),
          e.source_url ? h("span", { class: "tiny" }, e.source_url.startsWith("http")
            ? h("a", { href: e.source_url, target: "_blank", rel: "noopener noreferrer" }, e.source_url)
            : e.source_url) : null,
          e.verification_note ? h("span", { class: "tiny muted" }, "Verification: " + e.verification_note) : null),
        e.keywords ? h("p", { class: "tiny muted" }, h("b", {}, "Keywords: "), e.keywords) : null,
        adminBtns));
  }

  function openEditor(existing = null) {
    const f = (label, key, val = "", kind = "input") => {
      const el = kind === "textarea"
        ? h("textarea", { class: "input", rows: 3 })
        : kind === "select"
          ? h("select", { class: "input" }, allTopics.map((t) => h("option", { value: t, selected: t === val }, t)))
          : h("input", { class: "input", value: val });
      if (kind === "textarea") el.value = val;
      return { el, wrap: h("label", { class: "field" }, label, el) };
    };
    const kid = f("Knowledge ID (optional for new)", "knowledge_id", existing?.knowledge_id || "");
    if (existing) kid.el.disabled = true;
    const topic = f("Topic", "topic", existing?.topic || allTopics[0], "select");
    const subtopic = f("Subtopic", "subtopic", existing?.subtopic || "");
    const title = f("Concept title", "concept_title", existing?.concept_title || "");
    const exp = f("Detailed explanation", "detailed_explanation", existing?.detailed_explanation || "", "textarea");
    const ex = f("Practical examples (one per line)", "practical_examples", (existing?.practical_examples || []).join("\n"), "textarea");
    const appField = f("Psychological approach", "psychological_approach", existing?.psychological_approach || "CBT");
    const stitle = f("Source title", "source_title", existing?.source_title || "");
    const author = f("Author", "author", existing?.author || "");
    const year = f("Publication year (4 digits)", "publication_year", existing?.publication_year || "2024");
    const surl = f("Source URL or 'Bibliographic reference: ...'", "source_url", existing?.source_url || "");
    const ptype = f("Publication type", "publication_type", existing?.publication_type || "Open-Access Educational Resource");
    const lic = f("Licence information", "licence", existing?.licence || "Open-access educational summary with attribution.");
    const kws = f("Keywords (space/comma separated)", "keywords", existing?.keywords || "");
    const rel = f("Related concept IDs (comma separated)", "related_concepts", (existing?.related_concepts || []).join(", "));

    let closeModal;
    const form = h("form", {
      class: "stack",
      onsubmit: async (ev) => {
        ev.preventDefault();
        const body = {
          knowledge_id: kid.el.value.trim() || null,
          topic: topic.el.value,
          subtopic: subtopic.el.value,
          concept_title: title.el.value,
          detailed_explanation: exp.el.value,
          practical_examples: ex.el.value,
          psychological_approach: appField.el.value,
          source_title: stitle.el.value,
          author: author.el.value,
          publication_year: year.el.value,
          source_url: surl.el.value,
          publication_type: ptype.el.value,
          licence: lic.el.value,
          keywords: kws.el.value,
          related_concepts: rel.el.value,
        };
        try {
          if (existing) await api(`/api/knowledge/${existing.knowledge_id}`, { method: "PUT", body });
          else await api("/api/knowledge", { method: "POST", body });
          toast(existing ? "Knowledge entry updated." : "Knowledge entry added.");
          closeModal();
          await loadEntries();
        } catch (err) { toast(err.message); }
      },
    },
    kid.wrap, topic.wrap, subtopic.wrap, title.wrap, exp.wrap, ex.wrap, appField.wrap,
    stitle.wrap, author.wrap, year.wrap, surl.wrap, ptype.wrap, lic.wrap, kws.wrap, rel.wrap,
    h("button", { class: "btn primary", type: "submit" }, existing ? "Save changes" : "Create & verify entry"));

    closeModal = openModal(existing ? "Edit Knowledge Entry" : "Add Psychology Knowledge Entry", form);
  }

  function openImportModal() {
    const area = h("textarea", { class: "input", rows: 8, placeholder: 'Paste JSON array of entries, or {"entries": [...]}' });
    let closeModal;
    const form = h("form", {
      class: "stack",
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          const parsed = JSON.parse(area.value);
          const entries = Array.isArray(parsed) ? parsed : parsed.entries;
          const r = await api("/api/knowledge/import", { method: "POST", body: { entries } });
          toast(`Imported: ${r.created} created, ${r.updated} updated.`);
          closeModal();
          await loadEntries();
        } catch (err) { toast(err.message || "Invalid JSON."); }
      },
    }, area, h("button", { class: "btn primary", type: "submit" }, "Import JSON"));
    closeModal = openModal("Bulk Import Knowledge Entries", form);
  }

  async function loadEntries() {
    const p = new URLSearchParams({ limit: "60" });
    if (q) p.set("q", q);
    if (selectedTopic) p.set("topic", selectedTopic);
    if (verifiedOnly) p.set("verified_only", "true");
    const res = await api("/api/knowledge?" + p.toString());

    topicBar.replaceChildren(
      h("button", { type: "button", class: "chip" + (!selectedTopic ? " on" : ""), onclick: () => { selectedTopic = ""; loadEntries(); } }, "All topics"),
      ...allTopics.map((t) => h("button", {
        type: "button", class: "chip" + (selectedTopic === t ? " on" : ""),
        onclick: () => { selectedTopic = selectedTopic === t ? "" : t; loadEntries(); },
      }, t)));

    listBox.replaceChildren(
      res.items.length ? res.items.map(renderEntryCard) : empty("No knowledge entries match your search."));
  }

  const searchIn = h("input", { class: "input", type: "search", value: q, placeholder: "Search psychology concepts, CBT, overthinking, sleep, Beck...", "aria-label": "Search psychology knowledge" });
  searchIn.addEventListener("keydown", (e) => { if (e.key === "Enter") { q = searchIn.value.trim(); loadEntries(); } });
  const verToggle = h("input", { type: "checkbox", checked: verifiedOnly, onchange: (e) => { verifiedOnly = e.target.checked; loadEntries(); } });

  const adminBar = app.user.is_admin ? h("div", { class: "card soft row wrap sp" },
    h("div", {}, h("b", {}, "Knowledge Administration"), h("p", { class: "tiny muted" }, "Add, edit, bulk-import, or verify citations in the psychology database.")),
    h("div", { class: "row wrap" },
      h("button", { class: "btn primary sm", type: "button", onclick: () => openEditor(null) }, icon("plus", 15), "Add entry"),
      h("button", { class: "btn sm", type: "button", onclick: openImportModal }, "Bulk import JSON"))) : null;

  view.append(
    h("div", { class: "hero" },
      h("h1", {}, "Psychology Knowledge Base"),
      h("p", { class: "muted" }, "Curated, source-verified educational entries across 20 psychology topics powered by hybrid BM25 + TF-IDF retrieval.")),
    h("div", { class: "stack lg" },
      adminBar,
      h("div", { class: "card stack" },
        h("div", { class: "row wrap" },
          h("div", { class: "grow" }, searchIn),
          h("button", { class: "btn primary", type: "button", onclick: () => { q = searchIn.value.trim(); loadEntries(); } }, icon("search", 16), "Search")),
        h("label", { class: "row small" }, verToggle, "Show verified sources only"),
        topicBar),
      listBox));

  await loadEntries();
}
