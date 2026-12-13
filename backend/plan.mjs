import { limits } from "./limits.mjs";
// The practice plan: deterministic generation from in-house exercise content,
// calibrated to the caller's latest saved range. No external provider.
import { json, err, readJson, nowIso, noteToSemitone, semitoneToNote, rateLimit, visitorKey } from "./util.mjs";
import { userForRequest, entitlementsForUser } from "./auth.mjs";

// Seven-day rotation of in-house exercises; each item's targets are derived
// from the singer's own range at generation time.
const TEMPLATES = [
  { title: "Low range slides", description: "Sustain and slide down from your lowest comfortable note, 5 minutes.", from: 0, to: 4 },
  { title: "Lip trills through the middle", description: "Gentle lip trills from mid-range upward, staying relaxed, 5 minutes.", from: 8, to: 14 },
  { title: "Top-end sirens", description: "Light sirens up to your highest comfortable note, never pushing, 5 minutes.", from: 16, to: 0 },
  { title: "Two-note steps", description: "Step up and back in whole tones across your middle range, 6 minutes.", from: 6, to: 12 },
  { title: "Sustained middle tones", description: "Hold three mid-range notes for five counts each, steady breath, 6 minutes.", from: 10, to: 15 },
  { title: "Descending five-note run", description: "Sing a five-note run downward from upper-middle range, 5 minutes.", from: 15, to: 9 },
  { title: "Full-range glide", description: "One slow glide from lowest to highest comfortable note and back, 7 minutes.", from: 0, to: 0 },
];

const DAY_COUNT = 7;

export async function regeneratePlan(env, userId) {
  const latest = await env.DB.prepare(
    "SELECT lowest_note, highest_note FROM test_results WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 1"
  ).bind(userId).first();
  if (!latest) return false;
  const lo = noteToSemitone(latest.lowest_note);
  const hi = noteToSemitone(latest.highest_note);
  if (lo === null || hi === null || hi <= lo) return false;
  const generatedAt = nowIso();
  await env.DB.prepare("DELETE FROM practice_progress WHERE user_id = ?").bind(userId).run();
  await env.DB.prepare("DELETE FROM practice_plan_items WHERE user_id = ?").bind(userId).run();
  const stmt = env.DB.prepare(
    "INSERT INTO practice_plan_items (user_id, day_index, title, description, target_low, target_high, generated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  );
  for (let day = 0; day < DAY_COUNT; day++) {
    for (let i = 0; i < 3; i++) {
      const t = TEMPLATES[(day + i * 2) % TEMPLATES.length];
      const base = t.from === 0 && t.to === 0 ? lo : lo + t.from;
      const top = t.from === 0 && t.to === 0 ? hi : Math.min(hi, lo + t.to);
      await stmt.bind(userId, day, t.title, t.description, semitoneToNote(base), semitoneToNote(Math.max(top, base + 1)), generatedAt).run();
    }
  }
  return true;
}

async function streakFor(env, userId) {
  const rows = await env.DB.prepare(
    "SELECT DISTINCT day_index FROM practice_progress WHERE user_id = ? ORDER BY day_index"
  ).bind(userId).all();
  const days = (rows.results ?? []).map((r) => r.day_index);
  let streak = 0;
  for (let i = 0; i < days.length; i++) {
    if (i === 0 || days[i] === days[i - 1] + 1) streak += 1;
    else break;
  }
  return streak;
}

export async function handlePlan(request, env, path) {
  const user = await userForRequest(request, env);
  if (!user) return err(401, "unauthorized");
  const ent = await entitlementsForUser(env, user.id);

  if (path === "/api/plan" && request.method === "GET") {
    if (!rateLimit(`plan-get:${visitorKey(request)}`, 60, 3600)) return err(429, "too_many_requests");
    if (!ent.entitlements.guided_practice) return err(403, "not_entitled", { detail: "no active Practice or Range Program plan" });
    const latest = await env.DB.prepare(
      "SELECT lowest_note, highest_note FROM test_results WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 1"
    ).bind(user.id).first();
    if (!latest) {
      return json({ entitled: true, plan: { day_index: 0, items: [] }, calibrated_to: { lowest_note: "", highest_note: "" } });
    }
    const gen = await env.DB.prepare(
      "SELECT generated_at FROM practice_plan_items WHERE user_id = ? LIMIT 1"
    ).bind(user.id).first();
    if (!gen) return json({ entitled: true, plan: { day_index: 0, items: [] }, calibrated_to: { lowest_note: latest.lowest_note, highest_note: latest.highest_note } });
    const url = new URL(request.url);
    const requested = Number(url.searchParams.get("day"));
    const elapsed = Math.floor((Date.now() - new Date(gen.generated_at).getTime()) / 86400000);
    const day = Number.isInteger(requested) && requested >= 0 && requested < DAY_COUNT ? requested : elapsed % DAY_COUNT;
    const items = await env.DB.prepare(
      "SELECT id, title, description, target_low, target_high FROM practice_plan_items WHERE user_id = ? AND day_index = ? ORDER BY id"
    ).bind(user.id, day).all();
    return json({
      entitled: true,
      plan: { day_index: day, items: items.results ?? [] },
      calibrated_to: { lowest_note: latest.lowest_note, highest_note: latest.highest_note },
      streak_days: await streakFor(env, user.id),
    });
  }

  if (path === "/api/plan/progress" && request.method === "POST") {
    if (!rateLimit(`plan-progress:${visitorKey(request)}`, 120, 3600)) return err(429, "too_many_requests");
    if (!ent.entitlements.guided_practice) return err(403, "not_entitled");
    const body = await readJson(request);
    const itemId = Number(body.plan_item_id);
    const dayIndex = Number(body.day_index);
    if (!Number.isInteger(itemId) || !Number.isInteger(dayIndex)) return err(400, "unknown plan_item_id");
    const item = await env.DB.prepare("SELECT id FROM practice_plan_items WHERE id = ? AND user_id = ?").bind(itemId, user.id).first();
    if (!item) return err(400, "unknown plan_item_id");
    if (body.done === false) {
      await env.DB.prepare("DELETE FROM practice_progress WHERE plan_item_id = ? AND day_index = ?").bind(itemId, dayIndex).run();
      return json({ recorded: false, streak_days: await streakFor(env, user.id) });
    }
    const now = nowIso();
    // The Range Program's 30 days meter from its start, not the month's;
    // the subscriptions meter per calendar month. Legacy pass ids keep
    // their old 30-day window too, so a carried buyer loses nothing.
    const start = ent.tier === "range-program" || ent.tier === "pass-30" || ent.tier === "practice-pass"
      ? new Date(Date.now() - 30 * 86400000).toISOString()
      : now.slice(0, 7) + "-01";
    const saved = await env.DB.prepare(
      "INSERT OR IGNORE INTO practice_progress (user_id, plan_item_id, day_index, completed_at) SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM practice_progress WHERE user_id = ? AND completed_at >= ?) < ?"
    ).bind(user.id, itemId, dayIndex, now, user.id, start, limits[ent.tier]?.guided_sessions_per_month ?? 90).run();
    if (!saved.meta.changes && !await env.DB.prepare("SELECT 1 FROM practice_progress WHERE user_id = ? AND plan_item_id = ? AND day_index = ?").bind(user.id, itemId, dayIndex).first()) return err(429, "practice_session_limit");
    return json({ recorded: true, streak_days: await streakFor(env, user.id) });
  }

  return err(405, "method_not_allowed");
}
