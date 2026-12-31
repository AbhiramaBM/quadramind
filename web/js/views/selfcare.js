import { api } from "../api.js";
import { h, toast, dateText, empty } from "../ui.js";
import { app, setUser } from "../app.js";

const CAT = { breathing: "Breathing", reflection: "Reflection", study_break: "Study breaks", sleep: "Sleep", physical: "Movement", journaling: "Journaling", relaxation: "Relaxation" };

export async function selfcareView(view) {
  const [rec, lib, hist] = await Promise.all([api("/api/selfcare/recommend"), api("/api/selfcare/library"), api("/api/selfcare/history?limit=15")]);
  let interests = new Set(app.user.interests);
  let cat = "";
  const recBox = h("div", { class: "list" }), libBox = h("div", { class: "list" }), histBox = h("div", { class: "stack" });

  const card = (a, reasons) => {
    const note = h("input", { class: "input hidden", placeholder: "How was it? (optional)", maxlength: 300 });
    const done = h("button", { class: "btn sm", type: "button", onclick: async () => {
      if (note.classList.contains("hidden")) { note.classList.remove("hidden"); note.focus(); done.textContent = "Save as done"; return; }
      await api("/api/selfcare/log", { method: "POST", body: { activity_id: a.id, note: note.value } }); toast("Marked as done."); location.reload();
    } }, "I did this");
    return h("div", { class: "activity" }, h("div", { class: "row sp wrap" }, h("h3", {}, a.title), h("span", { class: "meta" }, h("span", { class: "tag" }, CAT[a.category]), h("span", { class: "tag gen" }, a.minutes + " min"))),
      reasons ? h("p", { class: "small" }, "Suggested because " + reasons.join("; ") + ".") : null,
      h("p", { class: "small muted" }, a.why),
      h("details", {}, h("summary", { class: "small" }, "Steps"), h("ol", { class: "small", style: { paddingLeft: "20px" } }, a.steps.map((s) => h("li", {}, s))),
        a.source ? h("p", { class: "cite" }, `Based on: ${a.source.book_title}, ${a.source.section_or_scale} (${a.source.edition_or_year})`) : h("p", { class: "cite" }, "A general wellbeing practice, not tied to a specific source.")),
      h("div", { class: "row wrap" }, done, note));
  };

  const prefs = h("div", { class: "pills" }, lib.categories.map((c) => h("button", { type: "button", class: "chip" + (interests.has(c) ? " on" : ""), "aria-pressed": String(interests.has(c)), onclick: async (e) => {
    interests.has(c) ? interests.delete(c) : interests.add(c); e.currentTarget.classList.toggle("on");
    setUser(await api("/api/account", { method: "PUT", body: { interests: [...interests] } })); toast("Saved. Suggestions will use this."); } }, CAT[c])));

  recBox.append(...rec.items.map((a) => card(a, a.reasons)));
  if (!rec.items.length) recBox.append(empty("Nothing to suggest yet."));
  const drawLib = () => { libBox.replaceChildren(...lib.items.filter((a) => !cat || a.category === cat).map((a) => card(a))); };
  const filter = h("div", { class: "pills" }, [["", "All"], ...lib.categories.map((c) => [c, CAT[c]])].map(([c, l]) => h("button", { type: "button", class: "chip" + (c === cat ? " on" : ""), onclick: (e) => { cat = c; filter.querySelectorAll("button").forEach((b) => b.classList.remove("on")); e.currentTarget.classList.add("on"); drawLib(); } }, l)));
  drawLib();
  histBox.append(hist.items.length ? h("div", { class: "list" }, hist.items.map((x) => h("div", { class: "item" }, h("div", { class: "grow" }, h("b", {}, x.title), h("p", { class: "small muted" }, dateText(x.done_at) + (x.note ? " · " + x.note : ""))),
    h("button", { class: "btn ghost sm danger", type: "button", onclick: async () => { await api("/api/selfcare/log/" + x.id, { method: "DELETE" }); location.reload(); } }, "Remove")))) : empty("Activities you mark as done will be listed here."));

  view.append(h("div", { class: "hero" }, h("h1", {}, "Self-care"), h("p", { class: "muted" }, "Small practices picked from a local library. They support everyday wellbeing and do not replace professional care.")),
    h("div", { class: "stack lg" },
      h("div", { class: "card stack" }, h("h3", {}, "Suggested for you"), h("p", { class: "small muted" }, "Based on " + rec.based_on + "."), recBox),
      h("div", { class: "card stack" }, h("h3", {}, "What kinds of activity do you like?"), prefs),
      h("div", { class: "stack" }, h("h3", {}, "Activity library"), filter, libBox),
      h("div", { class: "stack" }, h("h3", {}, `Your activity history (${hist.total})`), histBox)));
}
