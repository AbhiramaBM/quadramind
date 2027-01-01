export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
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
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  speaker: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  send: '<path d="M4 12l16-8-6 16-3-7z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  print: '<path d="M7 9V4h10v5M7 17H5v-6h14v6h-2M7 14h10v6H7z"/>',
  book: '<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  leaf: '<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15"/><path d="M5 19c3-4 6-6 10-8"/>',
  shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
  scale: '<path d="M12 4v16M5 20h14M5 8h14M5 8l-2 6a3 3 0 0 0 4 0zM19 8l-2 6a3 3 0 0 0 4 0z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  brain: '<path d="M9.5 4A3.5 3.5 0 0 0 6 7.5c0 .4.1.8.2 1.2A3.5 3.5 0 0 0 4 12a3.5 3.5 0 0 0 2 3.2A3.5 3.5 0 0 0 9.5 20c1.4 0 2.5-.8 2.5-2V6c0-1.2-1.1-2-2.5-2zM14.5 4A3.5 3.5 0 0 1 18 7.5c0 .4-.1.8-.2 1.2A3.5 3.5 0 0 1 20 12a3.5 3.5 0 0 1-2 3.2 3.5 3.5 0 0 1-3.5 4.8c-1.4 0-2.5-.8-2.5-2V6c0-1.2 1.1-2 2.5-2z"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  thumbUp: '<path d="M7 10v10H4V10zM7 10l4-6a2 2 0 0 1 3 1.7V10h4.5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.3 20H7"/>',
  thumbDown: '<path d="M7 14V4H4v10zM7 14l4 6a2 2 0 0 0 3-1.7V14h4.5a2 2 0 0 0 2-2.3l-1.2-6A2 2 0 0 0 17.3 4H7"/>',
  logo: '<path d="M12 3l7 4v10l-7 4-7-4V7z"/><circle cx="12" cy="12" r="3"/>',
};

export function icon(name, size = 19) {
  return h("span", { class: "ico", style: { display: "inline-flex" }, html:
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>` });
}

export function toast(msg) {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = h("div", { class: "toast", role: "status" }, msg);
  document.body.append(t);
  if (window.gsap && !reducedMotion()) window.gsap.fromTo(t, { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25, ease: "power2.out" });
  setTimeout(() => t.remove(), 3600);
}

export function dateText(ts) {
  return new Date(ts * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function timeText(ts) {
  if (!ts) return "";
  return new Date(ts * 1000).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function renderMarkdown(raw) {
  const text = String(raw || "");
  const blocks = text.split(/\n\n+/);
  const html = blocks.map((blk) => {
    const lines = blk.split("\n");
    if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
      const items = lines.map((l) => `<li>${inlineMd(l.replace(/^\s*[-*•]\s+/, ""))}</li>`).join("");
      return `<ul>${items}</ul>`;
    }
    return `<p>${lines.map(inlineMd).join("<br/>")}</p>`;
  }).join("");
  return h("div", { class: "md", html });
}

function inlineMd(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

export function helplineList(b) {
  const row = (x) => h("li", {}, h("b", {}, x.name + ": "), x.number, " ", h("span", { class: "muted" }, x.detail));
  const hl = b.helplines;
  return h("ul", {}, row(hl.emergency), hl.india.map(row), hl.international.map(row),
    h("li", { class: "muted tiny" }, `Numbers verified ${hl.verified_on}. Please re-check if one does not connect.`));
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
  return h("div", { class: "glass flat stack" },
    h("div", { class: "row", role: "status" }, h("span", { class: "dots" }, h("span"), h("span"), h("span")), h("span", { class: "muted" }, text)),
    h("div", { class: "skeleton", style: { width: "78%" } }),
    h("div", { class: "skeleton", style: { width: "56%" } }));
}

export function errorBox(e) {
  return h("div", { class: "notice", role: "alert" }, e.message || String(e));
}

export function empty(text) {
  return h("div", { class: "row", style: { padding: "10px 0", opacity: 0.85 } },
    icon("brain", 18),
    h("p", { class: "muted small" }, text));
}

export function openModal(title, bodyEl) {
  document.querySelectorAll(".modal-backdrop").forEach((m) => m.remove());
  const close = () => back.remove();
  const modal = h("div", { class: "modal stack", role: "dialog", "aria-modal": "true" },
    h("div", { class: "row sp" }, h("h2", {}, title), h("button", { class: "btn ghost sm", type: "button", onclick: close }, "Close")),
    bodyEl);
  const back = h("div", { class: "modal-backdrop", onclick: (e) => { if (e.target === back) close(); } }, modal);
  document.body.append(back);
  if (window.gsap && !reducedMotion()) window.gsap.fromTo(modal, { scale: 0.94, y: 16, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.25, ease: "power2.out" });
  return close;
}

export function reducedMotion() {
  return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function animatePage(root) {
  if (!window.gsap || reducedMotion()) return;
  const items = root.querySelectorAll(".anim-item");
  if (items.length) {
    window.gsap.fromTo(items, { y: 16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.42, stagger: 0.045, ease: "power3.out", clearProps: "transform" });
  }
  root.querySelectorAll("[data-count]").forEach((el) => {
    const target = Number(el.dataset.count);
    if (!Number.isFinite(target) || target === 0) return;
    const obj = { v: 0 };
    window.gsap.to(obj, { v: target, duration: 0.7, ease: "power2.out", onUpdate: () => { el.textContent = String(Math.round(obj.v)); } });
  });
  root.querySelectorAll(".tilt-3d").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width - 0.5;
      const dy = (e.clientY - r.top) / r.height - 0.5;
      window.gsap.to(card, { rotateY: dx * 5, rotateX: -dy * 5, transformPerspective: 900, duration: 0.3, ease: "power2.out" });
    });
    card.addEventListener("pointerleave", () => {
      window.gsap.to(card, { rotateY: 0, rotateX: 0, duration: 0.4, ease: "power2.out" });
    });
  });
}

let ambientStarted = false;
export function initAmbient() {
  if (ambientStarted || reducedMotion()) return;
  ambientStarted = true;
  const aura = document.getElementById("cursor-aura");
  if (aura) {
    window.addEventListener("pointermove", (e) => {
      aura.style.left = e.clientX + "px";
      aura.style.top = e.clientY + "px";
    }, { passive: true });
  }
  const c = document.getElementById("bg-particles");
  if (!c) return;
  const ctx = c.getContext("2d");
  const pts = Array.from({ length: 34 }, () => ({
    x: Math.random(), y: Math.random(), r: 1.4 + Math.random() * 2.2,
    vx: (Math.random() - 0.5) * 0.00028, vy: (Math.random() - 0.5) * 0.00028,
  }));
  const resize = () => { c.width = window.innerWidth; c.height = window.innerHeight; };
  resize();
  window.addEventListener("resize", resize);
  let mx = -1, my = -1;
  window.addEventListener("pointermove", (e) => { mx = e.clientX; my = e.clientY; }, { passive: true });
  function frame() {
    ctx.clearRect(0, 0, c.width, c.height);
    const dark = document.documentElement.dataset.theme === "dark";
    const nodeColor = dark ? "rgba(139, 124, 255, 0.45)" : "rgba(108, 92, 231, 0.28)";
    const lineColor = dark ? "rgba(56, 189, 248, 0.14)" : "rgba(14, 165, 233, 0.12)";
    for (const p of pts) {
      p.x = (p.x + p.vx + 1) % 1;
      p.y = (p.y + p.vy + 1) % 1;
    }
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1;
    for (let i = 0; i < pts.length; i++) {
      const x1 = pts[i].x * c.width, y1 = pts[i].y * c.height;
      for (let j = i + 1; j < pts.length; j++) {
        const x2 = pts[j].x * c.width, y2 = pts[j].y * c.height;
        const d = Math.hypot(x1 - x2, y1 - y2);
        if (d < 130) {
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        }
      }
      if (mx >= 0 && Math.hypot(x1 - mx, y1 - my) < 150) {
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(mx, my); ctx.stroke();
      }
      ctx.fillStyle = nodeColor;
      ctx.beginPath(); ctx.arc(x1, y1, pts[i].r, 0, Math.PI * 2); ctx.fill();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

export function chartJs(cfg, { tall = false, label = "Chart" } = {}) {
  const wrap = h("div", { class: "chart-box" + (tall ? " tall" : "") });
  const canvas = h("canvas", { role: "img", "aria-label": label });
  wrap.append(canvas);
  if (typeof window.Chart === "function") {
    requestAnimationFrame(() => {
      if (!canvas.isConnected) return;
      const styles = getComputedStyle(document.documentElement);
      const ink = styles.getPropertyValue("--muted").trim() || "#949cc4";
      const line = styles.getPropertyValue("--line").trim() || "rgba(139,148,255,0.16)";
      new window.Chart(canvas, {
        ...cfg,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: reducedMotion() ? false : { duration: 600 },
          plugins: { legend: { labels: { color: ink } }, ...(cfg.options?.plugins || {}) },
          scales: (cfg.type === "doughnut" || cfg.type === "pie" || cfg.type === "polarArea") ? undefined : {
            x: { ticks: { color: ink }, grid: { color: line }, ...(cfg.options?.scales?.x || {}) },
            y: { ticks: { color: ink }, grid: { color: line }, ...(cfg.options?.scales?.y || {}) },
          },
          ...(cfg.options || {}),
        },
      });
    });
  }
  return wrap;
}

export function barChart(items, { max, title = "Bar chart" } = {}) {
  if (typeof window.Chart === "function") {
    return chartJs({
      type: "bar",
      data: {
        labels: items.map((i) => i.label),
        datasets: [{ label: title, data: items.map((i) => i.value), backgroundColor: "rgba(139, 124, 255, 0.72)", borderColor: "#8b7cff", borderWidth: 1, borderRadius: 10 }],
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ...(max ? { suggestedMax: max } : {}) } } },
    }, { label: title });
  }
  return empty(title);
}

export function lineChart(labels, series, { title = "Line chart", max } = {}) {
  if (typeof window.Chart === "function") {
    return chartJs({
      type: "line",
      data: {
        labels,
        datasets: series.map((s) => ({
          label: s.name,
          data: s.values,
          borderColor: s.color || "#8b7cff",
          backgroundColor: s.color || "#8b7cff",
          tension: 0.34,
          borderWidth: 2.5,
          pointRadius: 3.5,
        })),
      },
      options: { scales: { y: { beginAtZero: true, ...(max ? { suggestedMax: max } : {}) } } },
    }, { label: title });
  }
  return empty(title);
}

export const MOOD_LABELS = ["Very low", "Low", "Okay", "Good", "Great"];
