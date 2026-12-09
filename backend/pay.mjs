// Payment-platform routes. This site launches free first: the owner's Waffo
// credentials are not connected yet, so no page links here. When the keys go
// on the Worker these routes turn on; until then every selling route answers
// 503 payments_not_ready (the platform's canonical owner-setup code), and
// /api/pay/plan answers the tier limits from
// the plans table (the contract's public tier facts).
import { json, err, readJson, nowIso } from "./util.mjs";
import { userForRequest, entitlementsForUser } from "./auth.mjs";

const TIER_IDS = ["free", "pro", "pro-annual", "practice-pass"];

// Waffo: one MERCHANT_ID for both modes, one PRIVATE_KEY per mode. The
// environment decides which set the Worker charges with, never the keys it
// happens to find: preview charges with the test keys, production with the
// live ones.
function payCreds(env) {
  const test = env.SHIPSITE_ENVIRONMENT === "preview";
  return test
    ? { merchantId: env.PAYMENT_TEST_MERCHANT_ID, privateKey: env.PAYMENT_TEST_PRIVATE_KEY }
    : { merchantId: env.PAYMENT_MERCHANT_ID, privateKey: env.PAYMENT_PRIVATE_KEY };
}

function credsReady(env) {
  const { merchantId, privateKey } = payCreds(env);
  return Boolean(merchantId && privateKey);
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
  const { merchantId, privateKey } = payCreds(env);
  const client = new WaffoPancake({ merchantId, privateKey });

  if (path === "/api/pay/checkout" && request.method === "GET") {
    const url = new URL(request.url);
    const tier = url.searchParams.get("plan");
    if (!TIER_IDS.includes(tier) || tier === "free") return err(400, "unknown_tier");
    const user = await userForRequest(request, env);
    if (!user?.email) return err(401, "auth_unavailable");
    // Resolve this site's product ids at run time from the store's catalog by
    // metadata (ids are assigned by the platform, never literals here).
    const store = env.WAFFO_STORE_ID;
    if (!store) return err(503, "payments_not_ready");
    const catalog = await client.graphql.query({
      query: `query($s:String){ subscriptionProducts(storeId:$s){ id billingPeriod metadata } onetimeProducts(storeId:$s){ id metadata } }`,
      variables: { s: store },
    });
    const all = [...(catalog.data?.subscriptionProducts ?? []), ...(catalog.data?.onetimeProducts ?? [])];
    const product = all.find((p) => {
      let meta = p.metadata;
      if (typeof meta === "string") { try { meta = JSON.parse(meta); } catch { meta = {}; } }
      return meta?.shipsite_project_id === env.SHIPSITE_PROJECT_ID && meta?.shipsite_tier_id === tier;
    });
    if (!product) return err(503, "payments_not_ready");
    const result = await client.checkout.authenticated.create({
      productId: product.id,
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
