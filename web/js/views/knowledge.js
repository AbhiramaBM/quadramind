import { api } from "../api.js?v=5.1.0";
import { h, toast, openModal, empty, icon } from "../ui.js?v=5.1.0";
import { app } from "../app.js?v=5.1.0";

const DEFAULT_FORM = {
  knowledge_id: "",
  topic: "Cognitive distortions",
  subtopic: "",
  concept_title: "",
  detailed_explanation: "",
  practical_examples: "",
  psychological_approach: "CBT",
  source_title: "",
  author: "",
  publication_year: "2024",
  source_url: "",
  publication_type: "Peer-reviewed open-access journal / official guidance",
  licence: "CC BY 4.0 / Public Educational Access",
  keywords: "",
  related_concepts: "",
};

export async function knowledgeView(view) {
  const isAdmin = !!app.user?.is_admin;
  const topicRes = await api("/api/knowledge/topics");
  const allTopics = topicRes.all_topics || [];
  let q = "", activeTopic = "", verifiedOnly = false;

  const searchIn = h("input", { class: "input", type: "search", placeholder: "Search concepts, coping skills, CBT/DBT/ACT, authors, keywords..." });
  const topicSel = h("select", { class: "input", style: { width: "auto" } },
    h("option", { value: "" }, "All 20 Topics"),
    ...allTopics.map((t) => h("option", { value: t }, t)));
  const verChip = h("button", { class: "chip", type: "button", "aria-pressed": "false" }, "Verified sources only");
  const statsBox = h("div", { class: "row wrap" });
  const listBox = h("div", { class: "grid2" });

  async function load() {
    const qs = new URLSearchParams({ q, topic: activeTopic, verified_only: String(verifiedOnly), limit: "60" });
    const res = await api(`/api/knowledge?${qs.toString()}`);
    const tData = await api("/api/knowledge/topics");
    const totalEntries = (tData.topics || []).reduce((a, b) => a + b.entries, 0);
    const totalVerified = (tData.topics || []).reduce((a, b) => a + b.verified_entries, 0);
    statsBox.replaceChildren(
      h("span", { class: "tag ok" }, `${totalVerified} Verified`),
      h("span", { class: "tag" }, `${totalEntries} Total Entries`),
      h("span", { class: "tag gen" }, `${(tData.topics || []).length} Active Topics`),
      h("span", { class: "tiny muted" }, `Showing ${res.items.length} matches`));

    if (!res.items.length) {
      listBox.replaceChildren(empty("No psychology knowledge entries matched your filter."));
      return;
    }

    listBox.replaceChildren(...res.items.map((item) => {
      const examples = Array.isArray(item.practical_examples) ? item.practical_examples : [];
      const card = h("article", { class: "glass flat stack" },
        h("div", { class: "row sp wrap" },
          h("div", { class: "row wrap" },
            h("span", { class: "tag" }, item.topic),
            h("span", { class: "tag gen" }, item.psychological_approach),
            item.verified ? h("span", { class: "tag ok" }, "Verified Source") : h("span", { class: "tag warn" }, item.verification_status || "Pending")),
          h("span", { class: "tiny muted" }, item.knowledge_id)),
        h("div", {}, h("h3", {}, item.concept_title), h("p", { class: "tiny muted" }, item.subtopic)),
        h("p", { class: "small" }, item.detailed_explanation),
        examples.length ? h("details", {},
          h("summary", { class: "small" }, `Practical examples (${examples.length})`),
          h("ul", { class: "small", style: { paddingLeft: "18px", marginTop: "6px" } }, examples.map((ex) => h("li", {}, ex)))) : null,
        h("div", { class: "cite" },
          h("b", {}, item.source_title), ` — ${item.author} (${item.publication_year}) · ${item.licence}`),
        isAdmin ? h("div", { class: "row wrap" },
          h("button", { class: "btn sm", type: "button", onclick: () => openEntryModal(item) }, "Edit"),
          h("button", {
            class: "btn ghost sm", type: "button",
            onclick: async () => {
              await api(`/api/knowledge/${encodeURIComponent(item.knowledge_id)}/verify`, { method: "POST", body: { status: "verified", note: "Verified in Admin KB UI" } });
              toast("Source verified.");
              load();
            },
          }, "Verify Source"),
          h("button", {
            class: "btn ghost sm danger", type: "button",
            onclick: async () => {
              if (!confirm(`Delete ${item.concept_title}?`)) return;
              await api(`/api/knowledge/${encodeURIComponent(item.knowledge_id)}`, { method: "DELETE" });
              toast("Entry deleted.");
              load();
            },
          }, "Delete")) : null);
      return card;
    }));
  }

  function openEntryModal(existing = null) {
    const f = existing ? {
      ...existing,
      practical_examples: (existing.practical_examples || []).join("\n"),
      related_concepts: (existing.related_concepts || []).join(", "),
    } : { ...DEFAULT_FORM };
    const mk = (k, label, rows = 0) => {
      const el = rows ? h("textarea", { class: "input", rows }) : h("input", { class: "input" });
      el.value = f[k] || "";
      el.addEventListener("input", () => { f[k] = el.value; });
      return h("label", { class: "field" }, label, el);
    };
    const topicSelect = h("select", { class: "input" }, allTopics.map((t) => h("option", { value: t, selected: t === f.topic }, t)));
    topicSelect.addEventListener("change", () => { f.topic = topicSelect.value; });

    let close = null;
    const form = h("div", { class: "stack" },
      existing ? null : mk("knowledge_id", "Knowledge ID (optional, auto-generated if empty)"),
      h("label", { class: "field" }, "Topic", topicSelect),
      mk("subtopic", "Subtopic"),
      mk("concept_title", "Concept Title"),
      mk("psychological_approach", "Psychological Approach (CBT, DBT, ACT, etc.)"),
      mk("detailed_explanation", "Detailed Explanation", 4),
      mk("practical_examples", "Practical Examples (one per line)", 3),
      mk("source_title", "Source Title"),
      mk("author", "Author / Organisation"),
      mk("publication_year", "Publication Year"),
      mk("source_url", "Verified Source URL (https://...) or Bibliographic DOI/ISBN"),
      mk("publication_type", "Publication Type"),
      mk("licence", "Licence / Copyright Note"),
      mk("keywords", "Keywords (comma-separated)"),
      mk("related_concepts", "Related Concepts (comma-separated)"),
      h("button", {
        class: "btn primary", type: "button",
        onclick: async () => {
          try {
            const payload = {
              ...f,
              knowledge_id: f.knowledge_id.trim() || null,
              practical_examples: f.practical_examples.split("\n").map((s) => s.trim()).filter(Boolean),
              related_concepts: f.related_concepts.split(",").map((s) => s.trim()).filter(Boolean),
            };
            if (existing) await api(`/api/knowledge/${encodeURIComponent(existing.knowledge_id)}`, { method: "PUT", body: payload });
            else await api("/api/knowledge", { method: "POST", body: payload });
            toast(existing ? "Knowledge entry updated." : "Knowledge entry added.");
            if (close) close();
            load();
          } catch (e) { toast(e.message); }
        },
      }, existing ? "Save Changes" : "Create Knowledge Entry"));
    close = openModal(existing ? `Edit ${existing.knowledge_id}` : "Add Psychology Knowledge", form);
  }

  async function openSourcesModal() {
    const res = await api("/api/knowledge/sources");
    openModal("Verified Bibliographic Sources", h("div", { class: "stack" },
      ...(res.items || []).map((s) => h("div", { class: "item", style: { flexDirection: "column", alignItems: "flex-start" } },
        h("div", { class: "row sp", style: { width: "100%" } }, h("b", {}, s.source_title), h("span", { class: "tag ok" }, s.publication_year)),
        h("span", { class: "small muted" }, `${s.author} · ${s.publication_type} · ${s.licence}`),
        h("span", { class: "tiny" }, s.source_url)))));
  }

  searchIn.addEventListener("input", () => { q = searchIn.value.trim(); load(); });
  topicSel.addEventListener("change", () => { activeTopic = topicSel.value; load(); });
  verChip.addEventListener("click", () => {
    verifiedOnly = !verifiedOnly;
    verChip.classList.toggle("on", verifiedOnly);
    verChip.setAttribute("aria-pressed", String(verifiedOnly));
    load();
  });

  view.append(
    h("section", { class: "neural-hero anim-item" },
      h("div", { class: "stack", style: { gap: "8px", maxWidth: "60ch" } },
        h("span", { class: "tag" }, "Retrieval Engine Corpus"),
        h("h1", {}, "Psychology Knowledge Repository"),
        h("p", { class: "muted" }, "Peer-reviewed open-access guidance and attributed summaries powering the QuadraMinds Companion via BM25 + TF-IDF hybrid retrieval.")),
      isAdmin ? h("div", { class: "row wrap" },
        h("button", { class: "btn primary", type: "button", onclick: () => openEntryModal(null) }, icon("plus", 16), "Add Knowledge"),
        h("button", { class: "btn ghost", type: "button", onclick: openSourcesModal }, "Source Registry")) : null),
    h("div", { class: "bento" },
      h("div", { class: "glass span-12 stack anim-item" },
        h("div", { class: "row wrap" },
          h("div", { class: "grow" }, searchIn),
          topicSel,
          verChip),
        statsBox,
        listBox)));

  await load();
}
