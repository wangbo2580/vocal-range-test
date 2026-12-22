// Shared helpers for the site's Worker API routes.

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export function err(status, code, extra = {}) {
  return json({ error: code, ...extra }, status);
}

export async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

const rateBuckets = new Map();

// In-Worker rate limit per visitor (contact form, auth, result saves).
// Best effort per isolate; D1-backed persistence is not needed for abuse
// damping, and the contract calls for Worker-local coverage.
export function rateLimit(key, limit, windowSeconds) {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.until) {
    rateBuckets.set(key, { count: 1, until: now + windowSeconds * 1000 });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

export function visitorKey(request) {
  return request.headers.get("CF-Connecting-IP") ?? "unknown";
}

// A visitor's click on a link or button arrives as a top-level navigation
// (Sec-Fetch-Mode: navigate, or Accept: text/html). Every other caller — a
// page's fetch(), a script, an uptime or smoke probe — cannot follow
// redirects, so the redirecting routes (sign-in, checkout, portal, return)
// answer it with JSON instead of a 302: the contract's signed-out caller gets
// its 401 there, and a caller that probes the API never chases a redirect.
export function isNavigation(request) {
  const mode = request.headers.get("Sec-Fetch-Mode");
  if (mode) return mode === "navigate";
  const accepts = request.headers.get("Accept") ?? "";
  // A GET or HEAD with no fetch metadata comes from a link probe or a plain
  // HTTP client, which follows redirects: answer it as a browser's visit (a
  // page or a redirect), never raw JSON. Only a script's explicit non-browser
  // Accept (JSON only) is read as a script caller.
  if (request.method === "GET" || request.method === "HEAD") return !accepts.includes("application/json") || accepts.includes("text/html");
  return accepts.includes("text/html");
}

export function cookieValue(request, name) {
  const header = request.headers.get("Cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) { try { return decodeURIComponent(rest.join("=")); } catch { return null; } }
  }
  return null;
}

export function setCookie(name, value, maxAgeSeconds, extra = "") {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "Secure", "SameSite=Lax", `Max-Age=${maxAgeSeconds}`];
  if (extra) parts.push(extra);
  return parts.join("; ");
}

export function nowIso() {
  return new Date().toISOString();
}

// Scientific pitch notation: A2, C#4, Fb3 …
const NOTE_RE = /^([A-G])(#|b)?(-?\d)$/;

export function noteToSemitone(note) {
  const m = NOTE_RE.exec(String(note ?? "").trim());
  if (!m) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
  const alter = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + base + alter;
}

export function semitoneToNote(semi) {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const octave = Math.floor(semi / 12) - 1;
  return `${names[semi % 12]}${octave}`;
}
