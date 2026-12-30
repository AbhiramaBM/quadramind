export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v; // only ever fed our own static svg strings
    else if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const P = {
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
  chat: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-5 4v-4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
  clip: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9zM9 11h6M9 15h4"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.600-7 10-7 10z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  speaker: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>',
  send: '<path d="M4 12l16-8-6 16-3-7z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M5.600 18.400L7 17M17 7l1.400-1.400"/>',
  moon: '<path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  print: '<path d="M7 9V4h10v5M7 17H5v-6h14v6h-2M7 14h10v6H7z"/>',
  book: '<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10"/>',
  logo: '<path d="M12 4c-4 0-7 3-7 7 0 5 7 9 7 9s7-4 7-9c0-4-3-7-7-7z"/><path d="M9 11c1 1.500 2 2 3 2s2-.5 3-2"/>',
};

export function icon(name, size = 20) {
  return h("span", { class: "ico", style: { display: "inline-flex" }, html:
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>` });
}

export function toast(msg) {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = h("div", { class: "toast", role: "status" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 3800);
}

export function dateText(ts) {
  return new Date(ts * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function helplineList(b) {
  const row = (x) => h("li", {}, h("b", {}, x.name + ": "), x.number, " ", h("span", { class: "muted" }, x.detail));
  const hl = b.helplines;
  return h("ul", {}, row(hl.emergency), hl.india.map(row), hl.international.map(row),
    h("li", { class: "muted tiny" }, `Numbers last checked ${hl.verified_on}. Please re-check if one does not connect.`));
}

export function banner(b) {
  if (!b || b.level === "none") return null;
  return h("div", { class: `banner ${b.level}`, role: "alert" },
    h("h3", {}, b.headline),
    h("p", {}, b.message),
    b.reasons && b.reasons.length ? h("p", { class: "small muted", style: { marginTop: "8px" } }, b.reasons.join(" · ")) : null,
    helplineList(b));
}

export function loading(text) {
  return h("div", { class: "card flat row", role: "status" }, h("span", { class: "dots" }, h("span"), h("span"), h("span")), h("span", { class: "muted" }, text));
}

export function errorBox(e) {
  return h("div", { class: "notice", role: "alert" }, e.message || String(e));
}

export function tinyChart(series) {
  // series: [{day, mood}] -> small svg line chart, mood 1..5
  const W = 600, H = 140, pad = 18;
  if (!series.length) return h("p", { class: "muted small" }, "No check-ins yet.");
  const days = series.map((s) => new Date(s.day).getTime());
  const lo = Math.min(...days), hi = Math.max(...days, lo + 86400000);
  const x = (t) => pad + ((t - lo) / (hi - lo)) * (W - 2 * pad);
  const y = (m) => H - pad - ((m - 1) / 4) * (H - 2 * pad);
  const pts = series.map((s) => `${x(new Date(s.day).getTime()).toFixed(1)},${y(s.mood).toFixed(1)}`);
  const grid = [1, 2, 3, 4, 5].map((m) => `<line x1="${pad}" x2="${W - pad}" y1="${y(m)}" y2="${y(m)}" stroke="var(--line)" stroke-width="1"/>`).join("");
  const dots = pts.map((p) => `<circle cx="${p.split(",")[0]}" cy="${p.split(",")[1]}" r="4" fill="var(--accent)"/>`).join("");
  return h("div", { html: `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Mood over time">${grid}<polyline fill="none" stroke="var(--accent-2)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pts.join(" ")}"/>${dots}</svg>` });
}
