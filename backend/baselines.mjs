// /api/baselines: cross-device saved range baselines for signed-in visitors.
// Free tier keeps 3 rows; Pro and the practice pass keep unlimited. Audio is
// never accepted here (contract: no route stores audio).
import { json, err, readJson, nowIso, rateLimit } from "./util.mjs";
import { userForRequest, entitlementsForUser } from "./auth.mjs";

const NOTE_RE = /^[A-G]#?(?:[0-9])$/;
const NOTE_BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// "A2" -> semitone number from C0 (same scale the client tool uses).
function noteToSemitone(note) {
  const m = NOTE_RE.exec(note);
  if (!m) return null;
  const sharp = note.includes("#");
  const letter = note[0];
  const octave = Number(note[note.length - 1]);
  return octave * 12 + NOTE_BASE[letter] + (sharp ? 1 : 0);
}

const FREE_LIMIT = 3;

export async function handleBaselines(request, env, path) {
  const user = await userForRequest(request, env);
  if (!user) return err(401, "sign_in_required");
  const ent = await entitlementsForUser(env, user.id);

  if (request.method === "GET" && path === "/api/baselines") {
    if (!rateLimit(`baselines-get:${user.id}`, 60, 60)) return err(429, "too_many_requests");
    const rows = await env.DB.prepare(
      "SELECT id, lowest_note, highest_note, semitones, voice_type, created_at FROM baselines WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100"
    ).bind(String(user.id)).all();
    return json({
      baselines: (rows.results ?? []).map((r) => ({ ...r, id: String(r.id) })),
      tier: ent.tier,
    });
  }

  if (request.method === "POST" && path === "/api/baselines") {
    if (!rateLimit(`baselines-post:${user.id}`, 20, 60)) return err(429, "too_many_requests");
    const body = await readJson(request);
    const lowest = typeof body.lowest_note === "string" ? body.lowest_note.trim().toUpperCase() : "";
    const highest = typeof body.highest_note === "string" ? body.highest_note.trim().toUpperCase() : "";
    const voiceType = typeof body.voice_type === "string" ? body.voice_type.trim().slice(0, 40) : "";
    const lo = noteToSemitone(lowest);
    const hi = noteToSemitone(highest);
    if (lo === null || hi === null || hi <= lo) return err(400, "invalid_notes");
    const semitones = hi - lo; // recomputed server-side; the body's value is not trusted

    if (ent.tier === "free") {
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM baselines WHERE user_id = ?")
        .bind(String(user.id)).first();
      if ((count?.n ?? 0) >= FREE_LIMIT) {
        return err(402, "baseline_limit", { limit: FREE_LIMIT, upgrade: "/pricing/" });
      }
    }

    const ins = await env.DB.prepare(
      "INSERT INTO baselines (user_id, lowest_note, highest_note, semitones, voice_type, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(String(user.id), lowest, highest, semitones, voiceType || "Undetermined", nowIso()).run();
    return json({ id: String(ins.meta.last_row_id), saved: true }, 201);
  }

  const del = /^\/api\/baselines\/([^/]+)$/.exec(path);
  if (request.method === "DELETE" && del) {
    const id = del[1];
    if (!/^\d+$/.test(id)) return err(404, "not_found");
    const res = await env.DB.prepare("DELETE FROM baselines WHERE id = ? AND user_id = ?")
      .bind(id, String(user.id)).run();
    if (!res.meta.changes) return err(404, "not_found");
    return json({ deleted: true });
  }

  return null;
}
