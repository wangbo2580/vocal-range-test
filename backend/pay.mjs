import { limits } from "./limits.mjs";
// Payment-platform routes (Waffo): the Practice subscription ($6.99/mo) and
// its annual billing ($69/yr) and the one-time Range Program ($19, 30 days)
// sell here; the test itself is free and complete. Without the owner's
// credentials every selling route answers 503 payments_not_ready (the
// platform's canonical owner-setup code), and /api/pay/plan answers the
// tiers' public facts from the plans table (the contract's tier facts).
import { json, err, readJson, nowIso } from "./util.mjs";
import { userForRequest, entitlementsForUser } from "./auth.mjs";

const TIER_IDS = ["free", "practice", "practice-annual", "range-program"];
// Checkout plan spellings: the tier ids and the backend contract's
// spellings resolve to the same tiers (practice_monthly → practice,
// practice_annual → practice-annual, range_program → range-program).
const PLAN_ALIASES = {
  practice: "practice",
  practice_monthly: "practice",
  "practice-annual": "practice-annual",
  practice_annual: "practice-annual",
  "range-program": "range-program",
  range_program: "range-program",
};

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

// A browser navigation (link click, address bar) must never meet a raw JSON
// error: it is redirected to the next step instead. The pages' own fetch
// calls keep the JSON answers.
function isBrowserNav(request) {
  return (
    (request.headers.get("Accept") ?? "").includes("text/html") ||
    request.headers.get("Sec-Fetch-Mode") === "navigate"
  );
}

// An upstream (Waffo) failure is reported with its own status and a stable
// error code, never as a thrown handler error.
function upstreamStatus(e) {
  const s = e?.status ?? e?.response?.status ?? e?.statusCode;
  return typeof s === "number" && s >= 400 && s < 600 ? s : 502;
}

async function tiersFromDb(env) {
  const rows = await env.DB.prepare("SELECT tier, price, practice_plan, retest_tracking, pass_days FROM plans ORDER BY rowid").all();
  const out = {};
  for (const r of rows.results ?? []) {
    const tierLimits = limits[r.tier] ?? { guided_sessions_per_month: null, saved_history_entries: 20 };
    out[r.tier] = {
      price: r.price,
      limits: tierLimits,
      guided_practice_per_month: tierLimits.guided_sessions_per_month ?? null,
      renews: r.tier === "range-program" ? false : r.tier === "free" ? null : true,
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
    if (!user) return json({ tier: "free", limits: limits.free, tiers });
    const ent = await entitlementsForUser(env, user.id);
    return json({ tier: ent.tier, limits: limits[ent.tier], entitlements: ent.entitlements, tiers });
  }

  // Selling routes: the Waffo checkout, return landing, portal and webhook.
  // Without the owner's credentials nothing is sold and nothing is charged.
  if (!credsReady(env)) {
    if (isBrowserNav(request)) return Response.redirect(`${new URL(request.url).origin}/pricing/`, 302);
    return err(503, "payments_not_ready");
  }

  const { WaffoPancake, verifyWebhook } = await import("@waffo/pancake-ts");
  const { merchantId, privateKey } = payCreds(env);
  const client = new WaffoPancake({ merchantId, privateKey });

  if (path === "/api/pay/checkout" && request.method === "GET") {
    const url = new URL(request.url);
    const tier = PLAN_ALIASES[url.searchParams.get("plan") ?? ""] ?? null;
    if (!tier) return err(400, "unknown_plan", { detail: "plan is practice, practice-annual or range-program" });
    // A signed-out visitor who presses buy signs in first, then lands back on
    // this same checkout for the same plan (auth.mjs carries ?return=).
    const user = await userForRequest(request, env);
    if (!user?.email) {
      if (isBrowserNav(request)) {
        return Response.redirect(
          `${url.origin}/api/auth/google/start?return=${encodeURIComponent(`/api/pay/checkout?plan=${tier}`)}`,
          302,
        );
      }
      return err(401, "auth_unavailable");
    }
    // Resolve this site's product ids at run time from the store's catalog by
    // metadata (ids are assigned by the platform, never literals here).
    const store = env.WAFFO_STORE_ID;
    if (!store) return err(503, "payments_not_ready");
    let product;
    try {
      const catalog = await client.graphql.query({
        query: `query($s:String){ subscriptionProducts(storeId:$s){ id billingPeriod metadata } onetimeProducts(storeId:$s){ id metadata } }`,
        variables: { s: store },
      });
      const all = [...(catalog.data?.subscriptionProducts ?? []), ...(catalog.data?.onetimeProducts ?? [])];
      product = all.find((p) => {
        let meta = p.metadata;
        if (typeof meta === "string") { try { meta = JSON.parse(meta); } catch { meta = {}; } }
        return meta?.shipsite_project_id === env.SHIPSITE_PROJECT_ID && meta?.shipsite_tier_id === tier;
      });
    } catch (e) {
      return err(upstreamStatus(e), "payment_upstream_error", { detail: "catalog_lookup_failed" });
    }
    if (!product) return err(503, "payments_not_ready");
    let result;
    try {
      result = await client.checkout.authenticated.create({
        productId: product.id,
        currency: "USD",
        buyerIdentity: user.email,
        buyerEmail: user.email,
        metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID ?? "", shipsite_tier_id: tier },
        successUrl: `${url.origin}/api/pay/return`,
      });
    } catch (e) {
      return err(upstreamStatus(e), "payment_upstream_error", { detail: "checkout_session_failed" });
    }
    return Response.redirect(result.checkoutUrl, 302);
  }

  if (path === "/api/pay/return" && request.method === "GET") {
    return Response.redirect(`${new URL(request.url).origin}/?paid=return`, 302);
  }

  if (path === "/api/pay/portal" && request.method === "GET") {
    const url = new URL(request.url);
    const user = await userForRequest(request, env);
    if (!user?.email) {
      if (isBrowserNav(request)) {
        return Response.redirect(
          `${url.origin}/api/auth/google/start?return=${encodeURIComponent("/api/pay/portal")}`,
          302,
        );
      }
      return err(401, "auth_unavailable");
    }
    let link;
    try {
      const { portalUrl } = await client.auth.createCustomerPortalLink({
        storeId: env.WAFFO_STORE_ID,
        buyerIdentity: user.email,
      });
      link = portalUrl;
    } catch (e) {
      return err(upstreamStatus(e), "payment_upstream_error", { detail: "portal_link_failed" });
    }
    return new Response(null, {
      status: 302,
      headers: { Location: link, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });
  }

  if (path === "/api/pay/webhook" && request.method === "POST") {
    // The signature is checked before anything else: a wrong signature is a
    // refusal (400 JSON, no retry storm), never a thrown handler error.
    const body = await request.text();
    let event;
    try {
      event = verifyWebhook(body, request.headers.get("X-Waffo-Signature"));
    } catch {
      return err(400, "invalid_signature");
    }
    if (!event) return err(400, "invalid_signature");
    const type = event.eventType ?? event.type;
    const data = event.data ?? {};
    const tier = data.orderMetadata?.shipsite_tier_id ?? data.productMetadata?.shipsite_tier_id ?? null;
    try {
      if ((type === "order.completed" || type === "checkout.completed") && tier && TIER_IDS.includes(tier)) {
        // The 30-day pass is a one-time purchase with fixed access; the
        // subscriptions are active until the platform says otherwise.
        let periodEnd = null;
        // The Range Program is a one-time purchase with fixed 30-day access;
        // the subscriptions are active until the platform says otherwise.
        if (tier === "range-program") {
          const row = await env.DB.prepare("SELECT pass_days FROM plans WHERE tier = ?").bind(tier).first();
          const days = Number(row?.pass_days ?? 30) || 30;
          periodEnd = new Date(Date.now() + days * 86400000).toISOString();
        }
        await env.DB.prepare(
          "INSERT INTO orders (user_id, product, status, period_end, provider_order_id, amount_usd, created_at) VALUES ((SELECT id FROM users WHERE email = ? LIMIT 1), ?, 'active', ?, ?, ?, ?)"
        ).bind(data.buyerEmail ?? "", tier, periodEnd, data.orderId ?? null, Number(data.chargedAmount ?? data.amount ?? 0) || null, nowIso()).run();
      } else if (type === "subscription.canceled" && data.orderId) {
        await env.DB.prepare("UPDATE orders SET status = 'canceled', period_end = ? WHERE provider_order_id = ?")
          .bind(nowIso(), data.orderId).run();
      } else if (type === "refund.succeeded" && data.orderId) {
        await env.DB.prepare("UPDATE orders SET status = 'refunded' WHERE provider_order_id = ?")
          .bind(data.orderId).run();
      }
    } catch {
      // Real processing failure: answer 500 JSON so the provider retries,
      // instead of dying on a bare throw.
      return err(500, "webhook_error");
    }
    return json({ received: true });
  }

  return err(404, "not_found");
}

export { readJson };
