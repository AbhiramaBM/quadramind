import { api } from "../api.js?v=5.1.0";
import { h, icon, dateText, toast } from "../ui.js?v=5.1.0";
import { setUser } from "../app.js?v=5.1.0";

const INTERESTS = [
  ["breathing", "Breathing"],
  ["reflection", "Reflection"],
  ["study_break", "Study Breaks"],
  ["sleep", "Sleep"],
  ["physical", "Movement"],
  ["journaling", "Journaling"],
  ["relaxation", "Relaxation"],
];

export async function profileView(view) {
  const data = await api("/api/account/profile");
  const u = data.user;
  const st = data.stats;
  const chosen = new Set(u.interests || []);
  const initials = ((u.name || u.email || "Q")[0] || "Q").toUpperCase();

  const interestGrid = h("div", { class: "pills" }, INTERESTS.map(([k, lbl]) =>
    h("button", {
      type: "button",
      class: "chip" + (chosen.has(k) ? " on" : ""),
      onclick: async (e) => {
        chosen.has(k) ? chosen.delete(k) : chosen.add(k);
        e.currentTarget.classList.toggle("on");
        setUser(await api("/api/account", { method: "PUT", body: { interests: [...chosen] } }));
        toast("Wellness interests updated.");
      },
    }, lbl)));

  const kpi = (val, lbl) => h("div", { class: "glass soft stat", style: { padding: "16px" } },
    h("b", { "data-count": String(val) }, String(val)),
    h("span", { class: "tiny muted" }, lbl));

  view.append(
    h("div", { class: "bento" },
      h("div", { class: "glass span-12 row wrap sp anim-item" },
        h("div", { class: "row", style: { gap: "18px" } },
          h("div", { style: { width: "68px", height: "68px", borderRadius: "22px", background: "var(--grad)", color: "#fff", display: "grid", placeItems: "center", fontSize: "28px", fontWeight: 700, boxShadow: "0 10px 28px var(--accent-glow)" } }, initials),
          h("div", { class: "stack", style: { gap: "4px" } },
            h("h1", { style: { fontSize: "26px" } }, u.name || "QuadraMinds Member"),
            h("p", { class: "muted small" }, u.email),
            h("div", { class: "row wrap" },
              u.email_verified ? h("span", { class: "tag ok" }, "Verified Email") : h("span", { class: "tag warn" }, "Email Unverified"),
              u.is_admin ? h("span", { class: "tag" }, "Administrator") : null,
              h("span", { class: "tag gen" }, `Joined ${dateText(data.member_since)}`)))),
        h("div", { class: "row wrap" },
          h("a", { class: "btn", href: "#/settings" }, icon("gear", 16), "Account Settings"),
          h("a", { class: "btn primary", href: "/api/account/export", download: "quadraminds-export.json" }, icon("download", 16), "Export My Data"))),

      h("div", { class: "glass span-12 stack anim-item" },
        h("h3", {}, "Lifetime Activity Summary"),
        h("div", { class: "stats" },
          kpi(st.checkins, "Mood Check-ins"),
          kpi(st.journal, "Journal Entries"),
          kpi(st.chats, "Conversations"),
          kpi(st.messages, "Messages Sent"),
          kpi(st.reports, "Assessments"),
          kpi(st.selfcare, "Self-Care Done"))),

      h("div", { class: "glass span-7 stack anim-item" },
        h("h3", {}, "Personal Wellness Interests"),
        h("p", { class: "small muted" }, "Selected categories boost relevant self-care suggestions on your Dashboard and Reports."),
        interestGrid),

      h("div", { class: "glass span-5 stack anim-item" },
        h("h3", {}, "Privacy Preferences"),
        h("p", { class: "small" }, "Save chat history: ", h("b", {}, u.save_chats ? "On" : "Off (temporary memory only)")),
        h("p", { class: "small" }, "Save assessment reports: ", h("b", {}, u.save_reports ? "On" : "Off")),
        h("p", { class: "small" }, "Preferred language: ", h("b", {}, u.language)),
        h("a", { class: "small", href: "#/settings" }, "Change privacy & password settings →"))));
}
