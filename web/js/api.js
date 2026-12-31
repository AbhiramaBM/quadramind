export class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const events = new EventTarget();

async function parse(res) {
  let data = null;
  try { data = await res.json(); } catch (_) {}
  if (!res.ok) {
    const msg = data && typeof data.detail === "string" ? data.detail : "Something went wrong. Please try again.";
    if (res.status === 401) events.dispatchEvent(new Event("signed-out"));
    throw new ApiError(res.status, msg, data && data.code);
  }
  return data;
}

export async function api(path, { method = "GET", body, form } = {}) {
  const opts = { method, headers: { "X-QM": "1" }, credentials: "same-origin" };
  if (form) opts.body = form;
  else if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  let res;
  try { res = await fetch(path, opts); }
  catch (_) { throw new ApiError(0, "Cannot reach the QuadraMind server. Is it still running?"); }
  return parse(res);
}

export async function stream(path, body, onEvent, signal) {
  let res;
  try {
    res = await fetch(path, { method: "POST", headers: { "X-QM": "1", "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body || {}), signal });
  } catch (e) { if (e.name === "AbortError") throw e; throw new ApiError(0, "Cannot reach the QuadraMind server. Is it still running?"); }
  if (!res.ok) await parse(res);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (chunk.startsWith("data: ")) onEvent(JSON.parse(chunk.slice(6)));
    }
  }
}
