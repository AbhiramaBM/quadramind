const routes = [];

export function route(pattern, handler, opts = {}) {
  const keys = [];
  const rx = new RegExp("^" + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$");
  routes.push({ rx, keys, handler, ...opts });
}

export function go(path) {
  if (location.hash === "#" + path) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = path;
}

export function current() {
  const raw = location.hash.slice(1) || "/";
  return raw.split("?")[0] || "/";
}

export function queryParams() {
  const raw = location.hash.slice(1) || "";
  const idx = raw.indexOf("?");
  return idx >= 0 ? Object.fromEntries(new URLSearchParams(raw.slice(idx + 1))) : {};
}

export function match(path) {
  for (const r of routes) {
    const m = r.rx.exec(path);
    if (m) return { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}
