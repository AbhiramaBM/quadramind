import { api } from "../api.js?v=5.1.0";
import { h, toast, dateText, empty, icon } from "../ui.js?v=5.1.0";
import { app, setUser } from "../app.js?v=5.1.0";

const CAT = { breathing: "Breathing", reflection: "Reflection", study_break: "Study breaks", sleep: "Sleep", physical: "Movement", journaling: "Journaling", relaxation: "Relaxation" };

export async function selfcareView(view) {
  const [rec, lib, hist] = await Promise.all([api("/api/selfcare/recommend"), api("/api/selfcare/library"), api("/api/selfcare/history?limit=15")]);
  let interests = new Set(app.user.interests || []);
  let cat = "";
  const recBox = h("div", { class: "stack" }), libBox = h("div", { class: "grid2" }), histBox = h("div", { class: "stack" });

  const card = (a, reasons) => {
    const note = h("input", { class: "input hidden", placeholder: "How did it feel afterward? (optional)", maxlength: 300 });
    const done = h("button", {
      class: "btn sm", type: "button",
      onclick: async () => {
        if (note.classList.contains("hidden")) { note.classList.remove("hidden"); note.focus(); done.textContent = "Confirm Done"; return; }
        await api("/api/selfcare/log", { method: "POST", body: { activity_id: a.id, note: note.value } });
        toast("Activity logged.");
        location.reload();
      },
    }, "Log Practice");
    return h("div", { class: "activity" },
      h("div", { class: "row sp wrap" }, h("h3", {}, a.title), h("div", { class: "row" }, h("span", { class: "tag" }, CAT[a.category]), h("span", { class: "tag gen" }, `${a.minutes} min`))),
      reasons ? h("p", { class: "small" }, "Recommended because " + reasons.join("; ") + ".") : null,
      h("p", { class: "small muted" }, a.why),
      h("details", {},
        h("summary", { class: "small" }, "View guided steps"),
        h("ol", { class: "small", style: { paddingLeft: "20px", marginTop: "6px" } }, a.steps.map((s) => h("li", {}, s))),
        a.source ? h("p", { class: "cite" }, `Reference: ${a.source.book_title}, ${a.source.section_or_scale} (${a.source.edition_or_year})`) : h("p", { class: "cite" }, "General evidence-informed wellbeing practice.")),
      h("div", { class: "row wrap" }, done, note));
  };

  const prefs = h("div", { class: "pills" }, lib.categories.map((c) => h("button", {
    type: "button", class: "chip" + (interests.has(c) ? " on" : ""), "aria-pressed": String(interests.has(c)),
    onclick: async (e) => {
      interests.has(c) ? interests.delete(c) : interests.add(c);
      e.currentTarget.classList.toggle("on");
      setUser(await api("/api/account", { method: "PUT", body: { interests: [...interests] } }));
      toast("Preferences saved.");
    },
  }, CAT[c])));

  recBox.append(...(rec.items.length ? rec.items.map((a) => card(a, a.reasons)) : [empty("Log a check-in or pick interests to personalize recommendations.")]));
  const drawLib = () => { libBox.replaceChildren(...lib.items.filter((a) => !cat || a.category === cat).map((a) => card(a))); };
  const filter = h("div", { class: "pills" }, [["", "All"], ...lib.categories.map((c) => [c, CAT[c]])].map(([c, l]) =>
    h("button", {
      type: "button", class: "chip" + (c === cat ? " on" : ""),
      onclick: (e) => { cat = c; filter.querySelectorAll("button").forEach((b) => b.classList.remove("on")); e.currentTarget.classList.add("on"); drawLib(); },
    }, l)));
  drawLib();

  histBox.append(hist.items.length ? h("div", { class: "list" }, hist.items.map((x) =>
    h("div", { class: "item" },
      h("div", { class: "grow" }, h("b", {}, x.title), h("p", { class: "small muted" }, dateText(x.done_at) + (x.note ? " · " + x.note : ""))),
      h("button", { class: "btn ghost sm danger", type: "button", onclick: async () => { await api("/api/selfcare/log/" + x.id, { method: "DELETE" }); location.reload(); } }, "Remove"))))
    : empty("Completed practices appear here."));

  view.append(
    h("section", { class: "neural-hero anim-item" },
      h("div", { class: "stack", style: { gap: "8px", maxWidth: "60ch" } },
        h("span", { class: "tag" }, "Restorative Protocols"),
        h("h1", {}, "Self-Care Studio"),
        h("p", { class: "muted" }, "Structured breathing, grounding, movement, and sleep hygiene practices drawn from evidence-informed behavioral frameworks.")),
      h("div", { class: "stat" }, h("span", { class: "tiny muted" }, "Completed"), h("b", { "data-count": hist.total || 0 }, String(hist.total || 0)))),
    h("div", { class: "bento" },
      h("div", { class: "glass span-8 stack anim-item" },
        h("div", { class: "row sp wrap" }, h("div", { class: "row" }, icon("leaf", 18), h("h3", {}, "Recommended Right Now")), h("span", { class: "tiny muted" }, `Based on ${rec.based_on}`)),
        recBox),
      h("div", { class: "glass soft span-4 stack anim-item" },
        h("h3", {}, "Preferred Focus Areas"),
        h("p", { class: "small muted" }, "Toggle categories you respond best to:"),
        prefs,
        h("h3", { style: { marginTop: "10px" } }, `Recent Activity (${hist.total})`),
        histBox),
      h("div", { class: "glass span-12 stack anim-item" },
        h("div", { class: "row sp wrap" }, h("h3", {}, "Full Practice Library"), filter),
        libBox)));
}
