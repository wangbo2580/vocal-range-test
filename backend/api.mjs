// Dispatcher: worker.mjs calls handleApi for every /api/… request before it
// touches the static assets. Each module owns its own path family and answers
// its own 404.
import { handleAuth } from "./auth.mjs";
import { handleContact } from "./contact.mjs";
import { handleEvents } from "./events.mjs";
import { handlePay } from "./pay.mjs";
import { handlePlan } from "./plan.mjs";
import { handlePractice } from "./practice.mjs";
import { handleResults } from "./results.mjs";
import { handleStats } from "./stats.mjs";
import { err, json } from "./util.mjs";

export async function handleApi(request, env) {
  let path = "";
  try {
    path = new URL(request.url).pathname;
  } catch {
    return err(400, "bad_request");
  }
  if (path === "/api/health") return json({ ok: true, service: "vocal-range-test" });
  if (path === "/api/_site/contact") return handleContact(request, env);
  if (path === "/api/_site/events") return handleEvents(request, env);
  if (path === "/api/_site/stats") return handleStats(request, env);
  if (path.startsWith("/api/auth/")) return handleAuth(request, env, path);
  if (path.startsWith("/api/pay/")) return handlePay(request, env, path);
  if (path === "/api/results") return handleResults(request, env);
  if (path === "/api/practice/session") return handlePractice(request, env, path);
  if (path.startsWith("/api/plan")) return handlePlan(request, env, path);
  return err(404, "not_found");
}
