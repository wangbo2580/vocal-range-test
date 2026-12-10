// GET /api/_site/stats — the trust number beside the pricing offer: how many
// real vocal-range results were completed on this site in the last 7 days
// (owner's conversion check, step 6: show this week's real results). Counted
// from the site's own event record (shipsite_events, name='task_complete'):
// only tests that actually ran to a rendered result, with QA's flagged visits
// excluded (backend/events.mjs marks them), so the number never counts
// automation and is never estimated.
import { err, json, rateLimit } from "./util.mjs";

export async function handleStats(request, env) {
  if (request.method !== "GET") return err(405, "method_not_allowed");
  if (!env.DB) return err(503, "db_missing");
  const visitor =
    request.headers.get("x-shipsite-qa-visit") ?? request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!rateLimit(`stats:${visitor}`, 30, 60)) return err(429, "rate_limited");
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  try {
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM shipsite_events WHERE name = 'task_complete' AND occurred_at >= ? AND props NOT LIKE ?"
    )
      .bind(since, '%"qa":%')
      .first();
    return json({ results7d: row ? Number(row.n) : 0 });
  } catch {
    return err(500, "stats_unavailable");
  }
}
