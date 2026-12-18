import { json, err, readJson, nowIso, rateLimit } from "./util.mjs";
import { userForRequest, entitlementsForUser } from "./auth.mjs";
import { limits } from "./limits.mjs";
import { settleTrialTask, accessForEntitlement, allowanceForJob } from "./trial-task.mjs";

// POST /api/practice/session (backend contract): meters one guided practice
// session for a signed-in singer whose plan includes guided practice. The
// free test is complete without it, so no session is metered for free:
//   401 not_signed_in · 400 invalid_kind · 403 no_entitlement
//   429 quota_exhausted (per calendar month, per tier's
//   guided_sessions_per_month) · rate limit 30/min/user.
const KINDS = new Set(["glide", "scale", "sustain"]);

export async function handlePractice(request, env, path) {
  if (path !== "/api/practice/session") return err(404, "not_found");
  if (request.method !== "POST") return err(405, "method_not_allowed");
  const user = await userForRequest(request, env);
  if (!user) return err(401, "not_signed_in");
  const body = await readJson(request);
  if (!KINDS.has(body?.kind)) return err(400, "invalid_kind", { detail: "kind is glide, scale or sustain" });
  const ent = await entitlementsForUser(env, user.id);
  if (!ent.entitlements.guided_practice) {
    return err(403, "no_entitlement", { detail: "guided practice needs the Practice plan or the Range Program" });
  }
  if (!rateLimit(`practice:${user.id}`, 30, 60)) return err(429, "too_many_requests");
  const limit = limits[ent.tier]?.guided_sessions_per_month ?? 0;
  const month = nowIso().slice(0, 7);
  const row = await env.DB
    .prepare(
      "INSERT INTO practice_usage (user_ref, month, count) VALUES (?, ?, 1) " +
        "ON CONFLICT(user_ref, month) DO UPDATE SET count = count + 1 WHERE practice_usage.count < ? RETURNING count"
    )
    .bind(String(user.id), month, limit)
    .first();
  // Settlement of this one logical job: its usage row (account, month, count)
  // is the stable id, so a replay never writes twice. Reaching the tier's
  // limit is hit=1 on the job that used it, once per account per month.
  const settlement = {
    job: "practice_session",
    stableJobId: `practice_session:${user.id}:${month}:${row?.count ?? 0}`,
    access: accessForEntitlement(ent),
    allowance: allowanceForJob("practice_session", limits.free),
    costMicros: null, // a session is covered by the plan; nothing meters it
    windowKey: month,
    path: "/api/practice/session",
  };
  if (!row) {
    await settleTrialTask(env, request, user, { ...settlement, outcome: "error", reachedLimit: false });
    return err(429, "quota_exhausted", { remaining: 0, limit });
  }
  // the tier's paid quota is not the free limit: hit stays 0 here.
  await settleTrialTask(env, request, user, { ...settlement, outcome: "ok", reachedLimit: false });
  return json({ ok: true, remaining: Math.max(0, limit - row.count), limit });
}
