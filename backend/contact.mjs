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
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err(400, "invalid_email");
  const payload = JSON.stringify({
    name: String(body.name ?? "").trim(),
    email,
    message,
  });
  // shipsite_contact_messages uses the platform starter schema:
  // (id TEXT PRIMARY KEY, path, payload JSON, created_at)
  const id = "msg_" + crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  await env.DB.prepare(
    "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)"
  ).bind(id, String(body.path ?? "").slice(0, 200) || null, payload, nowIso()).run();
  return json({ ok: true, stored: true, id });
}
