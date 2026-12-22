// Contact form storage: POST /api/_site/contact → shipsite_contact_messages.
import { err, readJson, nowIso, rateLimit, visitorKey } from "./util.mjs";
import { json } from "./util.mjs";

export async function handleContact(request, env) {
  if (request.method !== "POST") return err(405, "method_not_allowed");
  const ip = visitorKey(request);
  if (!rateLimit(`contact:${ip}`, 5, 3600)) return err(429, "too_many_requests");
  const type = request.headers.get("Content-Type") ?? "";
  let body;
  if (type.includes("multipart/form-data") || type.includes("application/x-www-form-urlencoded")) {
    const form = await request.formData();
    body = Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));
  } else {
    body = await readJson(request);
  }
  const message = String(body.message ?? "").trim();
  const email = String(body.email ?? "").trim();
  if (!message) return err(400, "message_required");
  if (message.length > 5000) return err(400, "message_too_long");
  if (email.length>254 || String(body.name??"").length>160) return err(400,"contact_too_long");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err(400, "invalid_email");
  await env.DB.prepare(
    "INSERT INTO shipsite_contact_messages (created_at, email, name, message, path, user_agent) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(nowIso(), email || null, String(body.name ?? "").trim() || null, message,
    String(body.path ?? "").slice(0, 200) || null, (request.headers.get("User-Agent") ?? "").slice(0, 300)).run();
  return json({ ok: true, stored: true });
}
