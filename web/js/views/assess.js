import { api } from "../api.js";
import { go } from "../router.js";
import { h, icon, banner, toast, loading, errorBox, dateText } from "../ui.js";
import { micWidget, speakerButton } from "../voice.js";
import { app } from "../app.js";

const KINDS = [["feeling", "How I feel"], ["problem", "A problem I face"], ["self", "Getting to know myself"], ["category", "Topic area"], ["own", "In my own words"]];

export async function assessHome(view) {
  const [opts, list] = await Promise.all([api("/api/assess/options"), api("/api/assess")]);
  let kind = "feeling";
  const body = h("div", { class: "stack" });
  const own = h("textarea", { class: "input", rows: 4, placeholder: "Describe what's going on, in any language", maxlength: 1500 });
  const status = h("div");
  async function begin(value, k) {
    status.replaceChildren(loading("Reading what you shared and preparing a first question…"));
    try { const a = await api("/api/assess", { method: "POST", body: { kind: k, value } }); go("/assess/" + a.id); }
    catch (e) { status.replaceChildren(errorBox(e)); }
  }
  function draw() {
    tabs.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.k === kind));
    if (kind === "own") {
      body.replaceChildren(own, h("div", { class: "row" }, micWidget(() => app.user.language, (t) => { own.value = (own.value + " " + t).trim(); }),
        h("button", { class: "btn primary", type: "button", onclick: () => own.value.trim() ? begin(own.value.trim(), "own") : toast("Write a few words first.") }, "Begin")));
    } else body.replaceChildren(h("div", { class: "pills" }, opts[kind].map((o) => h("button", { class: "chip", type: "button", onclick: () => begin(o, kind) }, o))));
  }
  const tabs = h("div", { class: "tabs", role: "tablist" }, KINDS.map(([k, l]) => h("button", { type: "button", "data-k": k, onclick: () => { kind = k; draw(); } }, l)));
  const open = list.filter((a) => a.status !== "report");
  view.append(h("div", { class: "hero" }, h("h1", {}, "Reflect with an assessment"),
    h("p", { class: "muted" }, "I'll ask one question at a time. Each one follows from your last answer. You can skip any question or stop whenever you like.")),
    h("div", { class: "card stack" }, h("h3", {}, "Where would you like to start?"), tabs, body, status),
    open.length ? h("div", { class: "stack", style: { marginTop: "24px" } }, h("h3", {}, "Pick up where you left off"),
      h("div", { class: "list" }, open.map((a) => h("a", { class: "item link", href: "#/assess/" + a.id }, h("span", {}, a.entry.value.slice(0, 60)), h("span", { class: "muted small" }, `${a.answered} answered · ${dateText(a.created)}`))))) : null);
  draw();
}

function progressBar(a) {
  return h("div", { class: "stack", style: { gap: "6px" } },
    h("div", { class: "progress", role: "progressbar", "aria-valuenow": a.progress, "aria-valuemin": 0, "aria-valuemax": 100 }, h("i", { style: { width: a.progress + "%" } })),
    h("p", { class: "tiny muted" }, `Question ${a.asked + (a.question ? 1 : 0)} · ${a.answered} answered · progress is an estimate of how much I understand so far`));
}

export async function assessRun(view, params) {
  const id = params.id;
  let a = await api("/api/assess/" + id);
  if (a.status === "screening") return go(`/assess/${id}/screening`);
  if (a.status === "report") return go("/report/" + id);
  const root = h("div", { class: "stack lg" });
  view.append(root);

  const draw = () => {
    if (a.status !== "active") return go(`/assess/${id}/screening`);
    const q = a.question;
    const ans = h("textarea", { class: "input", rows: 3, placeholder: "Your answer, in any language", maxlength: 2000 });
    const err = h("div");
    let kindUsed = "text";
    const submit = async (text, kind) => {
      err.replaceChildren(loading("Thinking about your answer and choosing the next question…"));
      try { a = await api(`/api/assess/${id}/answer`, { method: "POST", body: { text, kind } }); draw(); }
      catch (e) { err.replaceChildren(errorBox(e)); }
    };
    root.replaceChildren(
      banner(a.safety), progressBar(a),
      h("div", { class: "card q stack" },
        h("div", { class: "row sp" }, h("h2", { style: { fontSize: "1.3rem" } }, q.text), speakerButton(() => q.text, () => a.lang && a.lang.code)),
        q.type === "choice" ? h("div", { class: "options" }, q.options.map((o) => h("button", { class: "option", type: "button", onclick: () => submit(o, "choice") }, o))) : null,
        q.type === "choice" ? h("p", { class: "small muted" }, "Or say it in your own words:") : null,
        ans,
        h("div", { class: "row sp wrap" }, micWidget(() => app.user.language, (t) => { ans.value = (ans.value + " " + t).trim(); kindUsed = "voice"; }),
          h("button", { class: "btn primary", type: "button", onclick: () => ans.value.trim() ? submit(ans.value.trim(), kindUsed) : toast("Write or pick an answer, or skip.") }, "Next")),
        err),
      h("div", { class: "row sp wrap" },
        h("button", { class: "btn ghost", type: "button", onclick: () => submit("", "skip") }, "Skip this question"),
        h("div", { class: "row" },
          h("button", { class: "btn", type: "button", onclick: async () => {
            try { a = await api(`/api/assess/${id}/finish`, { method: "POST" }); draw(); } catch (e) { toast(e.message); }
          } }, "Stop and see my results"),
          h("button", { class: "btn ghost danger", type: "button", onclick: async () => { if (confirm("Discard this conversation?")) { await api("/api/assess/" + id, { method: "DELETE" }); go("/assess"); } } }, "Discard"))));
  };
  draw();
}

export async function screeningView(view, params) {
  const id = params.id;
  view.append(loading("Choosing which short questionnaires might be useful…"));
  const s = await api(`/api/assess/${id}/screening`);
  const card = (x) => h("a", { class: "item link", href: `#/assess/${id}/scale/${x.id}` }, h("div", {}, h("b", {}, x.name), h("p", { class: "small muted" }, x.reason || x.measures)), h("span", { class: "tag" }, x.done ? "done" : "open"));
  const status = h("div");
  view.replaceChildren(h("div", { class: "stack lg" },
    h("div", { class: "hero" }, h("h1", {}, "Optional short questionnaires"),
      h("p", { class: "muted" }, "These are standard screening tools with fixed wording and scoring. They are not written or scored by the AI. They give your report more to stand on, but you can skip them.")),
    s.english_note ? h("p", { class: "notice small" }, "The questionnaires are only available in their validated English wording.") : null,
    s.suggested.length ? h("div", { class: "stack" }, h("h3", {}, "Suggested for you"), h("div", { class: "list" }, s.suggested.map(card))) : null,
    h("details", {}, h("summary", { class: "small" }, "Other questionnaires"), h("div", { class: "list" }, s.others.map(card))),
    h("div", { class: "row wrap" },
      h("button", { class: "btn primary", type: "button", onclick: async () => {
        status.replaceChildren(loading("Writing your report from your own words. This can take a minute on a small computer…"));
        try { const r = await api(`/api/assess/${id}/report`, { method: "POST" }); app.lastReport = r; go(r.id ? "/report/" + r.id : "/report/new"); }
        catch (e) { status.replaceChildren(errorBox(e)); }
      } }, "Create my report"),
      h("button", { class: "btn ghost", type: "button", onclick: async () => { await api(`/api/assess/${id}/skip-scales`, { method: "POST" }); toast("Questionnaires skipped. You can still create the report."); } }, "Skip questionnaires")),
    status));
}

export async function scaleView(view, params) {
  const { id, sid } = params;
  const s = await api(`/api/assess/${id}/scale/${sid}`);
  const resp = { ...(s.saved || {}) };
  const out = h("div");
  const items = s.items.map((it, i) => {
    const key = String(it.id ?? i + 1);
    const grp = h("div", { class: "pills" }, (it.options || s.options).map((o) => h("label", { class: "chip" + (resp[key] === o.value ? " on" : "") },
      h("input", { type: "radio", name: "q" + key, value: o.value, class: "hidden", checked: resp[key] === o.value, onchange: (e) => { resp[key] = o.value; grp.querySelectorAll("label").forEach((l) => l.classList.toggle("on", l.contains(e.target))); } }), o.label)));
    return h("div", { class: "scale-item stack", style: { gap: "8px" } }, h("p", {}, `${i + 1}. ${it.text}`), grp);
  });
  view.append(h("div", { class: "stack lg" },
    h("div", { class: "hero" }, h("h1", {}, s.name), h("p", { class: "muted" }, s.stem || ""), h("p", { class: "tiny muted" }, "Standard wording, not changed by the AI.")),
    items, out,
    h("div", { class: "row" },
      h("button", { class: "btn primary", type: "button", onclick: async () => {
        if (Object.keys(resp).length < s.items.length) return toast("Please answer every item, or go back and skip this questionnaire.");
        try {
          const r = await api(`/api/assess/${id}/scale/${sid}`, { method: "POST", body: { responses: resp } });
          if (r.safety) { out.replaceChildren(banner(r.safety)); toast("Saved. Please read the message above."); }
          else go(`/assess/${id}/screening`);
        } catch (e) { out.replaceChildren(errorBox(e)); }
      } }, "Save answers"),
      h("a", { class: "btn ghost", href: `#/assess/${id}/screening` }, "Back"))));
}
