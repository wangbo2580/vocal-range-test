// Payment-platform routes. This site launches free first: the owner's Waffo
// credentials are not connected yet, so no page links here. When the keys go
// on the Worker these routes turn on; until then every selling route answers
// 503 payments_not_ready (the platform's canonical owner-setup code), and
// /api/pay/plan answers the tier limits from
// the plans table (the contract's public tier facts).
import { json, err, readJson, nowIso } from "./util.mjs";
import { userForRequest, entitlementsForUser } from "./auth.mjs";

const TIER_IDS = ["free", "pro", "pro-annual", "practice-pass"];

// The environment picks the key set: [env.preview.vars] PAYMENT_MODE="test"
// reads the PAYMENT_TEST_* pair, [env.production.vars] PAYMENT_MODE="live"
// reads the live PAYMENT_* pair — never by which keys happen to be present.
function creds(env) {
  const live = env.PAYMENT_MODE === "live";
  const merchantId = live ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID;
  const privateKey = live ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY;
  return { merchantId, privateKey, live, ready: Boolean(merchantId && privateKey) };
}

function credsReady(env) {
  return creds(env).ready;
}

async function tiersFromDb(env) {
  const rows = await env.DB.prepare("SELECT tier, price, practice_plan, retest_tracking, pass_days FROM plans ORDER BY rowid").all();
  const out = {};
  for (const r of rows.results ?? []) {
    out[r.tier] = {
      price: r.price,
      practice_plan: Boolean(r.practice_plan),
      retest_tracking: Boolean(r.retest_tracking),
      pass_days: r.pass_days ?? null,
    };
  }
  return out;
}

export async function handlePay(request, env, path) {
  if (path === "/api/pay/status") {
    return json({ keysBound: credsReady(env), mode: credsReady(env) ? (env.PAYMENT_MODE === "live" ? "live" : "test") : "unconnected", project: env.SHIPSITE_PROJECT_ID ?? null });
  }

  if (path === "/api/pay/plan" && request.method === "GET") {
    const url = new URL(request.url);
    const asked = url.searchParams.get("tier");
    const tiers = await tiersFromDb(env);
    if (asked) {
      if (!TIER_IDS.includes(asked)) return err(404, "unknown_tier");
      return json({ tier: asked, ...tiers[asked] });
    }
    const user = await userForRequest(request, env);
    if (!user) return json({ tier: "free", tiers });
    const ent = await entitlementsForUser(env, user.id);
    return json({ tier: ent.tier, entitlements: ent.entitlements, tiers });
  }

  // Selling routes: the Waffo checkout, return landing, portal and webhook.
  // Without the owner's credentials nothing is sold and nothing is charged.
  if (!credsReady(env)) return err(503, "payments_not_ready");

  const { WaffoPancake, verifyWebhook } = await import("@waffo/pancake-ts");
  const { merchantId, privateKey } = creds(env);
  const client = new WaffoPancake({ merchantId, privateKey });

  if (path === "/api/pay/checkout" && request.method === "GET") {
    const url = new URL(request.url);
    const tier = url.searchParams.get("plan");
    const product = { pro: "PRO_VRT_PRO", "pro-annual": "PRO_VRT_PRO_ANNUAL", "practice-pass": "PRO_VRT_PASS" }[tier];
    if (!product) return err(400, "unknown_tier");
    const user = await userForRequest(request, env);
    if (!user?.email) return err(401, "auth_unavailable");
    const result = await client.checkout.authenticated.create({
      productId: product,
      currency: "USD",
      buyerIdentity: user.email,
    });
    return Response.redirect(result.checkoutUrl, 302);
  }

  if (path === "/api/pay/return" && request.method === "GET") {
    return Response.redirect(`${new URL(request.url).origin}/?paid=return`, 302);
  }

  if (path === "/api/pay/portal" && request.method === "GET") {
    const user = await userForRequest(request, env);
    if (!user?.email) return err(401, "auth_unavailable");
    const token = await client.sessions.create({ buyerIdentity: user.email });
    const link = await client.customerPortalLink({ sessionToken: token.sessionToken });
    return Response.redirect(link.url, 302);
  }

  if (path === "/api/pay/webhook" && request.method === "POST") {
    const body = await request.text();
    const event = verifyWebhook(body, request.headers.get("X-Waffo-Signature"));
    if (event?.type === "checkout.completed") {
      const data = event.data ?? {};
      const tier = data.metadata?.shipsite_tier_id;
      if (TIER_IDS.includes(tier)) {
        const periodEnd = data.periodEnd ?? null;
        await env.DB.prepare(
          "INSERT INTO orders (user_id, product, status, period_end, provider_order_id, amount_usd, created_at) VALUES ((SELECT id FROM users WHERE email = ? LIMIT 1), ?, 'active', ?, ?, ?, ?)"
        ).bind(data.customerEmail ?? "", tier, periodEnd, data.orderId ?? null, Number(data.amountUsd ?? 0) || null, nowIso()).run();
      }
    }
    return json({ received: true });
  }

  return err(404, "not_found");
}

export { readJson };
