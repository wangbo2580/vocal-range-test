// POST /api/_site/events — the site's browser event record (owner-accounts.md,
// "Events"). The helper in lib/telemetry.ts posts page_view, task_start,
// task_complete and export here at the moment each happens. This site runs in
// aggregate mode (runtimePrivacy.analytics = "aggregate"): no sid is sent or
// stored, and nothing is kept in the visitor's browser.
import { err, json, nowIso, rateLimit, readJson } from "./util.mjs";

const NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
// Only the Worker's own code writes commerce events (the payment webhook);
// the browser route refuses them, so a page can never fake a payment.
// trial_task is written only by the Worker's own job settlement
// (backend/trial-task.mjs): a browser's POST with the name is refused.
const RESERVED = new Set(["purchase", "refund", "checkout_started", "checkout_completed", "checkout_error", "trial_task"]);

const HEX = "0123456789abcdef";

function eventId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = "evt_";
  for (const byte of bytes) out += HEX[byte >> 4] + HEX[byte & 15];
  return out;
}

// Flat, short props only: a mode, a format, a duration — never anything the
// visitor typed or a long object. Everything else is dropped before the row
// is written.
function cleanProps(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  let count = 0;
  for (const [key, value] of Object.entries(raw)) {
    if (count >= 12) break;
    if (value === null || typeof value === "object") continue;
    if (!/^[a-zA-Z0-9_]{1,40}$/.test(key)) continue;
    out[key] = typeof value === "number" ? value : String(value).slice(0, 120);
    count += 1;
  }
  return out;
}

// Worker-only event id: evs_ + the first 16 hex characters of the SHA-256 of
// a JSON array naming the event and what makes it one happening (a checkout
// session, a provider order). The same happening written twice gets the same
// id, so a duplicate webhook delivery inserts nothing (INSERT OR IGNORE).
export async function workerEventId(parts) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts)));
  return "evs_" + [...new Uint8Array(digest)].map((b) => HEX[b >> 4] + HEX[b & 15]).join("").slice(0, 16);
}

// One commerce event row (checkout_started, checkout_error,
// checkout_completed, purchase). Never allowed to break the payment it
// measures: a failed write is logged and forgotten. Props are the contract's
// short codes only — never a key, an email or a raw provider id.
export async function recordWorkerEvent(env, name, path, props, id) {
  if (!env.DB) return;
  try {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(id, name, path, JSON.stringify(cleanProps(props)), nowIso(), null)
      .run();
  } catch (error) {
    console.error(`events:${name}`, error?.message ?? error);
  }
}

export async function handleEvents(request, env) {
  if (request.method !== "POST") return err(405, "method_not_allowed");
  if (!env.DB) return err(503, "db_missing");
  const body = await readJson(request);
  const name = typeof body.name === "string" ? body.name : "";
  if (!NAME_RE.test(name)) return err(400, "bad_name");
  if (RESERVED.has(name)) return err(400, "reserved_name");
  // QA identifies its visits with x-shipsite-qa-visit; visitors rate-limit by IP.
  const visitor = request.headers.get("x-shipsite-qa-visit") ?? request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!rateLimit(`events:${visitor}`, 60, 60)) return err(429, "rate_limited");
  const path = typeof body.path === "string" && body.path.length <= 300 ? body.path : "/";
  const propsJson = cleanProps(body.props);
  // QA identifies its visits with x-shipsite-qa-visit (above); flag the row
  // itself so aggregate counts (GET /api/_site/stats) can exclude automation.
  if (request.headers.has("x-shipsite-qa-visit")) propsJson.qa = 1;
  const props = JSON.stringify(propsJson);
  const id = eventId();
  const occurredAt = nowIso();
  await env.DB.prepare(
    "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(id, name, path, props, occurredAt, null).run();
  // Housekeeping: rows older than 90 days leave the table (best effort).
  if (Math.random() < 0.02) {
    try {
      // Trial task rows are the production measurement and never expire.
      await env.DB.prepare("DELETE FROM shipsite_events WHERE occurred_at < ? AND name NOT IN ('trial_task', 'trial_limit_hit')")
        .bind(new Date(Date.now() - 90 * 86400000).toISOString())
        .run();
    } catch {
      // A failed cleanup never fails the insert it rode along on.
    }
  }
  return json({ ok: true, id });
}
