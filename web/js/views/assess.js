import { api } from "../api.js?v=5.1.0";
import { go } from "../router.js?v=5.1.0";
import { h, icon, banner, toast, loading, errorBox, dateText, reducedMotion } from "../ui.js?v=5.1.0";
import { micWidget, speakerButton } from "../voice.js?v=5.1.0";
import { app } from "../app.js?v=5.1.0";

const KINDS = [
  ["feeling", "How I feel"],
  ["problem", "Life challenge"],
  ["self", "Self-exploration"],
  ["category", "Topic area"],
  ["own", "In my own words"],
];

function orbitalProgress(pct, answered) {
  const r = 25, circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.min(100, Math.max(0, pct)) / 100);
  return h("div", { class: "row" },
    h("div", {
      class: "orbit-progress", role: "progressbar", "aria-valuenow": pct, "aria-valuemin": 0, "aria-valuemax": 100,
      html: `<svg width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--line)" stroke-width="5"/><circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--accent-2)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" style="transition:stroke-dashoffset 0.5s ease"/></svg><span>${pct}%</span>`,
    }),
    h("div", { class: "stack", style: { gap: "2px" } },
      h("b", { class: "small" }, "Adaptive Assessment"),
      h("span", { class: "tiny muted" }, `${answered} questions answered`)));
}

export async function assessHome(view) {
  const [opts, list] = await Promise.all([api("/api/assess/options"), api("/api/assess")]);
  let kind = "feeling";
  const body = h("div", { class: "stack" });
  const own = h("textarea", { class: "input", rows: 4, placeholder: "Describe what has been weighing on you, in your own words...", maxlength: 1500 });
  const status = h("div");

  async function begin(value, k) {
    status.replaceChildren(loading("Preparing your first adaptive question..."));
    try { const a = await api("/api/assess", { method: "POST", body: { kind: k, value } }); go("/assess/" + a.id); }
    catch (e) { status.replaceChildren(errorBox(e)); }
  }

  function draw() {
    tabs.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.k === kind));
    if (kind === "own") {
      body.replaceChildren(
        own,
        h("div", { class: "row wrap" },
          micWidget(() => app.user.language, (t) => { own.value = (own.value + " " + t).trim(); }),
          h("button", { class: "btn primary", type: "button", onclick: () => own.value.trim() ? begin(own.value.trim(), "own") : toast("Write a few words first.") }, "Begin Assessment")));
    } else {
      body.replaceChildren(h("div", { class: "pills" }, opts[kind].map((o) => h("button", { class: "chip", type: "button", onclick: () => begin(o, kind) }, o))));
    }
  }

  const tabs = h("div", { class: "tabs", role: "tablist" }, KINDS.map(([k, l]) => h("button", { type: "button", "data-k": k, onclick: () => { kind = k; draw(); } }, l)));
  const open = list.filter((a) => a.status !== "report");

  view.append(
    h("div", { class: "assess-stage stack lg" },
      h("div", { class: "neural-hero tilt-3d anim-item", style: { gridTemplateColumns: "1fr 150px", padding: "24px 28px" } },
        h("div", { class: "stack", style: { gap: "6px" } },
          h("span", { class: "tag" }, "Adaptive Guided Reflection + PHQ-9 / GAD-7 / PSS-10 / ISI"),
          h("h1", { style: { fontSize: "28px" } }, "Psychological Assessment"),
          h("p", { class: "muted small" }, "Questions adapt to your last answer. Followed by optional validated screening scales and a grounded reflection report.")),
        h("div", { class: "neural-orb", style: { width: "120px", height: "120px" }, "aria-hidden": "true" },
          h("div", { class: "orbit" }),
          h("div", { class: "core", style: { width: "60px", height: "60px", borderRadius: "20px" } }, icon("clip", 26)))),
      h("div", { class: "glass stack anim-item" }, h("h3", {}, "Choose a starting point"), tabs, body, status),
      open.length ? h("div", { class: "glass stack anim-item" },
        h("h3", {}, "Continue an unfinished session"),
        h("div", { class: "list" }, open.map((a) => h("a", { class: "item link", href: "#/assess/" + a.id },
          h("span", { class: "grow" }, a.entry.value.slice(0, 70)),
          h("span", { class: "muted small" }, `${a.answered} answered · ${dateText(a.created)}`))))) : null));
  draw();
}

export async function assessRun(view, params) {
  const id = params.id;
  let a = await api("/api/assess/" + id);
  if (a.status === "screening") return go(`/assess/${id}/screening`);
  if (a.status === "report") return go("/report/" + id);
  const root = h("div", { class: "assess-stage stack lg" });
  view.append(root);

  const draw = () => {
    if (a.status !== "active") {
      root.replaceChildren(
        h("div", { class: "glass stack", style: { textAlign: "center", padding: "36px" } },
          h("div", { style: { width: "64px", height: "64px", margin: "0 auto", borderRadius: "20px", background: "var(--ok-soft)", color: "var(--ok)", display: "grid", placeItems: "center" } }, icon("check", 32)),
          h("h2", {}, "Adaptive Questions Complete"),
          h("p", { class: "muted small" }, "Moving to optional validated screening questionnaires...")));
      setTimeout(() => go(`/assess/${id}/screening`), 550);
      return;
    }

    const q = a.question;
    const ans = h("textarea", { class: "input", rows: 3, placeholder: "Type your answer...", maxlength: 2000 });
    const err = h("div");
    let kindUsed = "text";

    const submit = async (text, kind) => {
      err.replaceChildren(loading("Adapting next question..."));
      try { a = await api(`/api/assess/${id}/answer`, { method: "POST", body: { text, kind } }); draw(); }
      catch (e) { err.replaceChildren(errorBox(e)); }
    };

    const qCard = h("div", { class: "glass stack" },
      h("div", { class: "row sp" }, h("span", { class: "tag" }, `Prompt ${a.asked + 1}`), speakerButton(() => q.text, () => a.lang && a.lang.code)),
      h("p", { class: "q" }, q.text),
      q.type === "choice" ? h("div", { class: "options" }, q.options.map((o) => h("button", { class: "option", type: "button", onclick: () => submit(o, "choice") }, o))) : null,
      q.type === "choice" ? h("p", { class: "tiny muted" }, "Or answer in your own words:") : null,
      ans,
      h("div", { class: "row sp wrap" },
        micWidget(() => app.user.language, (t) => { ans.value = (ans.value + " " + t).trim(); kindUsed = "voice"; }),
        h("button", { class: "btn primary", type: "button", onclick: () => ans.value.trim() ? submit(ans.value.trim(), kindUsed) : toast("Write or pick an answer, or skip.") }, "Continue")),
      err);

    root.replaceChildren(
      banner(a.safety),
      h("div", { class: "glass row sp wrap" },
        orbitalProgress(a.progress, a.answered),
        h("div", { class: "row wrap" },
          h("button", { class: "btn ghost sm", type: "button", onclick: () => submit("", "skip") }, "Skip"),
          h("button", { class: "btn sm", type: "button", onclick: async () => { try { a = await api(`/api/assess/${id}/finish`, { method: "POST" }); draw(); } catch (e) { toast(e.message); } } }, "Finish early"),
          h("button", { class: "btn ghost sm danger", type: "button", onclick: async () => { if (confirm("Discard this assessment?")) { await api("/api/assess/" + id, { method: "DELETE" }); go("/assess"); } } }, "Discard"))),
      qCard);

    if (window.gsap && !reducedMotion()) {
      window.gsap.fromTo(qCard, { x: 18, opacity: 0 }, { x: 0, opacity: 1, duration: 0.3, ease: "power2.out" });
    }
  };
  draw();
}

export async function screeningView(view, params) {
  const id = params.id;
  view.append(loading("Selecting relevant validated questionnaires..."));
  const s = await api(`/api/assess/${id}/screening`);
  const card = (x) => h("a", { class: "item link", href: `#/assess/${id}/scale/${x.id}` },
    h("div", { class: "grow" }, h("b", {}, x.name), h("p", { class: "small muted" }, x.reason || x.measures)),
    h("span", { class: "tag " + (x.done ? "ok" : "") }, x.done ? "Completed" : "Open"));
  const status = h("div");

  view.replaceChildren(h("div", { class: "assess-stage stack lg" },
    h("div", { class: "stack", style: { gap: "6px" } },
      h("h1", {}, "Validated Screening Questionnaires"),
      h("p", { class: "muted" }, "Standardized tools (PHQ-9, GAD-7, PSS-10, ISI) with verbatim wording and deterministic arithmetic scoring. You may complete suggested scales or skip to your report.")),
    s.english_note ? h("p", { class: "glass blue small" }, "Note: Standardized questionnaires keep their validated English wording.") : null,
    s.suggested.length ? h("div", { class: "glass stack" }, h("h3", {}, "Suggested for your answers"), h("div", { class: "list" }, s.suggested.map(card))) : null,
    h("details", { class: "glass" }, h("summary", { class: "small", style: { fontWeight: 600, cursor: "pointer" } }, "Other available questionnaires"), h("div", { class: "list", style: { marginTop: "12px" } }, s.others.map(card))),
    h("div", { class: "row wrap" },
      h("button", {
        class: "btn primary", type: "button",
        onclick: async () => {
          status.replaceChildren(loading("Building your verified reflection report..."));
          try { const r = await api(`/api/assess/${id}/report`, { method: "POST" }); app.lastReport = r; go(r.id ? "/report/" + r.id : "/report/new"); }
          catch (e) { status.replaceChildren(errorBox(e)); }
        },
      }, "Generate Reflection Report"),
      h("button", { class: "btn ghost", type: "button", onclick: async () => { await api(`/api/assess/${id}/skip-scales`, { method: "POST" }); toast("Skipped questionnaires."); } }, "Skip questionnaires")),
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

  view.append(h("div", { class: "assess-stage stack lg" },
    h("div", { class: "stack", style: { gap: "6px" } }, h("h1", {}, s.name), h("p", { class: "muted" }, s.stem || ""), h("p", { class: "tiny muted" }, "Standardized verbatim wording; scored deterministically.")),
    h("div", { class: "glass stack" }, items),
    out,
    h("div", { class: "row wrap" },
      h("button", {
        class: "btn primary", type: "button",
        onclick: async () => {
          if (Object.keys(resp).length < s.items.length) return toast("Please answer every item first.");
          try {
            const r = await api(`/api/assess/${id}/scale/${sid}`, { method: "POST", body: { responses: resp } });
            if (r.safety) { out.replaceChildren(banner(r.safety)); toast("Saved. Please review the safety notice."); }
            else go(`/assess/${id}/screening`);
          } catch (e) { out.replaceChildren(errorBox(e)); }
        },
      }, "Save Scale Answers"),
      h("a", { class: "btn ghost", href: `#/assess/${id}/screening` }, "Back"))));
}
