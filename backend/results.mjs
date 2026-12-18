import { limits } from "./limits.mjs";
// Saved test results (signed-in retest tracking) — POST and GET /api/results.
import { json, err, readJson, nowIso, rateLimit, visitorKey, noteToSemitone } from "./util.mjs";
import { userForRequest, entitlementsForUser } from "./auth.mjs";
import { regeneratePlan } from "./plan.mjs";
import { settleTrialTask, accessForEntitlement, allowanceForJob } from "./trial-task.mjs";

const VOICES = new Set(["soprano", "mezzo-soprano", "alto", "tenor", "baritone", "bass"]);

export async function handleResults(request, env) {
  const user = await userForRequest(request, env);
  if (!user) return err(401, "unauthorized");

  const { tier } = await entitlementsForUser(env, user.id);
  const quota = limits[tier];
  if (request.method === "GET") {
    if (!rateLimit(`results-get:${visitorKey(request)}`, 60, 3600)) return err(429, "too_many_requests");
    const rows = await env.DB.prepare(
      "SELECT id, lowest_note, highest_note, semitones, voice_type, source, created_at FROM test_results WHERE user_id = ? ORDER BY created_at DESC LIMIT ?"
    ).bind(user.id, quota.saved_baselines ?? quota.saved_local_baselines).all();
    return json({
      results: (rows.results ?? []).map((r) => ({
        result_id: r.id,
        lowest_note: r.lowest_note,
        highest_note: r.highest_note,
        semitones: r.semitones,
        voice_type: r.voice_type,
        source: r.source,
        created_at: r.created_at,
      })),
    });
  }

  if (request.method === "POST") {
    if (!rateLimit(`results-post:${visitorKey(request)}`, 30, 3600)) return err(429, "too_many_requests");
    const body = await readJson(request);
    const lowest = String(body.lowest_note ?? "").trim();
    const highest = String(body.highest_note ?? "").trim();
    const semitones = Number(body.semitones);
    const voice = String(body.voice_type ?? "").trim();
    const source = String(body.source ?? "").trim();
    const clientId = String(body.client_id ?? "").trim();
    if (!noteToSemitone(lowest) || !noteToSemitone(highest)) return err(400, "invalid note name or range");
    if (!Number.isInteger(semitones) || semitones < 1 || semitones > 60) return err(400, "invalid note name or range");
    if (!VOICES.has(voice)) return err(400, "invalid note name or range");
    if (source !== "mic" && source !== "manual") return err(400, "invalid note name or range");
    if (!clientId || clientId.length > 64) return err(400, "invalid note name or range");
    const dup = await env.DB.prepare("SELECT id FROM test_results WHERE client_id = ?").bind(clientId).first();
    if (dup) return err(409, "duplicate_client_id");
    const now = nowIso();
    const ins = await env.DB.prepare(
      "INSERT INTO test_results (user_id, lowest_note, highest_note, semitones, voice_type, source, client_id, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM test_results WHERE user_id = ? AND created_at >= ?) < ?"
    ).bind(user.id, lowest, highest, semitones, voice, source, clientId, now, user.id, now.slice(0, 7) + "-01", quota.tests_per_month ?? Number.MAX_SAFE_INTEGER).run();
    // access from the entitlement this save reserved (tier incl. packs); the
    // allowance is the free limit per 30 days, the same for every account.
    const settlement = {
      job: "save_result",
      stableJobId: `save_result:${user.id}:${clientId}`,
      access: accessForEntitlement({ tier }),
      allowance: allowanceForJob("save_result", limits.free),
      costMicros: null, // nothing meters a saved result server-side
      windowKey: now.slice(0, 7),
      path: "/api/results",
    };
    if (!ins.meta.changes) {
      await settleTrialTask(env, request, user, { ...settlement, outcome: "error", reachedLimit: true });
      return err(429, "monthly_test_limit");
    }
    try {
      const plan = await regeneratePlan(env, user.id);
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM test_results WHERE user_id = ? AND created_at >= ?").bind(user.id, now.slice(0, 7) + "-01").first();
      await settleTrialTask(env, request, user, { ...settlement, outcome: "ok", reachedLimit: Boolean(settlement.allowance && count?.n >= settlement.allowance) });
      return json({ saved: true, result_id: ins.meta.last_row_id, plan_regenerated: Boolean(plan) });
    } catch (e) {
      await settleTrialTask(env, request, user, { ...settlement, outcome: "error", reachedLimit: false });
      throw e;
    }
  }

  return err(405, "method_not_allowed");
}
