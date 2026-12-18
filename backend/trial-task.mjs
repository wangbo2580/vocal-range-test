// Server-only trial_task settlement (production measurement).
//
// One row per logical job the Worker itself settles, written at the job's
// final settlement into shipsite_events (name='trial_task'), id evs_ + first
// 16 lowercase hex of SHA-256 of the UTF-8 JSON array ["trial_task", projectId,
// stableJobId], INSERT OR IGNORE: a replay or retry of the same job never
// writes a second row and never rewrites the first one.
//
// Every field comes from what the server reserved, charged or delivered:
// access from the entitlement the job actually reserved (a pack such as the
// Range Program counts as paid), outcome ok only for a usable delivery,
// cost_micros the total USD millionths the job cost (retries included) or
// null when nothing meters it, allowance the free limit per 30 days that
// applied (null when none), hit 1 once per account reaching that limit (the
// job that reached it), else 0. Never inferred from the lane, a page claim, a
// price or the plan the account is on now. Unknowns stay null.
//
// Browsers cannot write this event: backend/events.mjs refuses the name, and
// only the Worker's own job handlers call settleTrialTask().
import { createHash } from "node:crypto";

export const TRIAL_TASK_EVENT = "trial_task";
const HIT_EVENT = "trial_limit_hit";

// Measurement under this policy is continuous from the first release that
// carries this module, for the jobs it settles (saved results and guided
// practice sessions). Browser-only device work is not settled here.
export const TRIAL_COVERED_FROM = "2026-12-19T00:00:00.000Z";

const PROJECT_ID = "prj_25083a81-ab6";

export function trialEventId(projectId, stableJobId) {
  const json = JSON.stringify([TRIAL_TASK_EVENT, projectId, stableJobId]);
  return "evs_" + createHash("sha256").update(json, "utf8").digest("hex").slice(0, 16);
}

// access from the entitlement actually reserved for the job, packs included.
export function accessForEntitlement(ent) {
  const tier = String(ent?.tier ?? "");
  if (!tier) return null;
  return tier === "free" ? "free" : "paid";
}

// The free limit per 30 days for a job, from limits.mjs's free tier.
export function allowanceForJob(job, freeLimits) {
  if (job === "save_result") return freeLimits?.tests_per_month ?? null;
  if (job === "practice_session") return freeLimits?.guided_sessions_per_month ?? null;
  return null;
}

// A visitor's own request: not a platform probe, not a QA visit, and the
// visitor has not opted out (Global Privacy Control / Do Not Track).
export function isExcludedRequest(request) {
  if (!request) return true;
  if (request.headers.get("x-shipsite-probe") || request.headers.get("x-shipsite-qa-visit")) return true;
  if (request.headers.get("sec-gpc") === "1" || ["1", "yes"].includes(request.headers.get("dnt") ?? "")) return true;
  return false;
}

// Production only; the owner's accounts are listed in the Worker var
// MEASUREMENT_EXCLUDE_EMAILS (comma separated) and never measured.
export function isExcludedUser(env, user) {
  if (env?.SHIPSITE_ENVIRONMENT !== "production") return true;
  const excluded = String(env?.MEASUREMENT_EXCLUDE_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(user?.email && excluded.includes(String(user.email).toLowerCase()));
}

function propsFor(job, hit) {
  return JSON.stringify({
    project_id: PROJECT_ID,
    job_id: job.stableJobId,
    job: job.job ?? null,
    access: job.access ?? null,
    outcome: job.outcome === "ok" ? "ok" : "error",
    cost_micros: Number.isFinite(job.costMicros) ? Math.max(0, Math.round(job.costMicros)) : null,
    allowance: Number.isFinite(job.allowance) ? Math.trunc(job.allowance) : null,
    hit,
    covered_from: TRIAL_COVERED_FROM,
  });
}

// Settles one job; never throws into the job's own response. Returns the
// event id, or null when nothing was written (excluded, or no job).
// job: { job, stableJobId, access, outcome: "ok"|"error", costMicros,
//        allowance, reachedLimit, windowKey, path }
export async function settleTrialTask(env, request, user, job) {
  try {
    if (!job?.stableJobId || !env?.DB) return null;
    if (!user || isExcludedRequest(request) || isExcludedUser(env, user)) return null;
    let hit = 0;
    if (job.reachedLimit === true) {
      // hit=1 once per account and limit window: the first job reaching it
      // claims a marker row; later ones in the same window record 0.
      const marker = trialEventId(PROJECT_ID, `trial_limit_hit:${job.job}:${user.id}:${job.windowKey ?? ""}`);
      const claimed = await env.DB.prepare("INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, '', '{}', ?, NULL)")
        .bind(marker, HIT_EVENT, new Date().toISOString()).run();
      hit = claimed.meta?.changes ? 1 : 0;
    }
    const id = trialEventId(PROJECT_ID, job.stableJobId);
    await env.DB.prepare("INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, NULL)")
      .bind(id, TRIAL_TASK_EVENT, job.path ?? "/api", propsFor(job, hit), new Date().toISOString()).run();
    return id;
  } catch {
    return null;
  }
}
