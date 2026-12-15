import { limits } from "./limits.mjs";
// Payment-platform routes (Waffo): the Practice subscription ($6.99/mo) and
// its annual billing ($69/yr) and the one-time Range Program ($19, 30 days)
// sell here; the test itself is free and complete. Without the owner's
// credentials every selling route answers 503 payments_not_ready (the
// platform's canonical owner-setup code), and /api/pay/plan answers the
// tiers' public facts from the plans table (the contract's tier facts).
import { json, err, readJson, nowIso, isNavigation } from "./util.mjs";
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

// The checkout and portal links are a visitor's clicks: every outcome that
// cannot open their destination answers a redirect to a human page (the
// pricing page), with or without credentials configured. A script caller
// (a page's fetch, a smoke or uptime probe) cannot follow redirects, so the
// same routes answer it with JSON instead — see the checkout handler below.
function credsReady(env) {
  const { merchantId, privateKey } = payCreds(env);
  return Boolean(merchantId && privateKey);
}

function googleReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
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
    // The checkout GET answers a browser with redirects (see its handler);
    // the webhook POST keeps JSON so the provider can read refusals.
    if (path === "/api/pay/checkout" && (request.method === "GET" || request.method === "HEAD")) {
    // Two callers, two answers. A visitor's click (navigation) gets the
    // redirect flow — sign-in first when signed out, then back to this
    // checkout; the pricing page when the checkout cannot open. A script
    // caller (a page's fetch, a smoke or uptime probe) cannot follow
    // redirects, so it gets JSON by the signed-out-caller rule: 401
    // unauthorized when signed out, 404 unknown_tier, or 503
    // payments_not_ready while the owner's payment keys are not bound. No
    // outcome on this route is ever a 5xx on its own contract sample.
    try {
    const url = new URL(request.url);
    const origin = url.origin;
    const nav = isNavigation(request);
    const toPricing = (reason) =>
      nav
        ? Response.redirect(`${origin}/pricing/?checkout=${reason}`, 302)
        : reason === "unknown_plan"
          ? err(404, "unknown_tier")
          : reason === "sign_in_required"
            ? err(401, "unauthorized")
            : err(503, "payments_not_ready");
    if (!credsReady(env)) return toPricing("unavailable");
    const tier = PLAN_ALIASES[url.searchParams.get("plan") ?? ""] ?? null;
    if (!tier) return toPricing("unknown_plan");
    // A signed-out visitor who presses buy signs in first, then lands back on
    // this same checkout for the same plan (auth.mjs carries ?return=).
    const user = await userForRequest(request, env);
    if (!user?.email) {
      if (!googleReady(env)) return toPricing("sign_in_required");
      if (!nav) return err(401, "unauthorized");
      return Response.redirect(
        `${origin}/api/auth/google/start?return=${encodeURIComponent(`/api/pay/checkout?plan=${tier}`)}`,
        302,
      );
    }
    if (!env.WAFFO_STORE_ID) return toPricing("unavailable");
    // Resolve this site's product ids at run time from the store's catalog by
    // metadata (ids are assigned by the platform, never literals here).
    const { WaffoPancake } = await import("@waffo/pancake-ts");
    const { merchantId, privateKey } = payCreds(env);
    const client = new WaffoPancake({ merchantId, privateKey });
    let product;
    try {
      const catalog = await client.graphql.query({
        query: `query($s:String){ subscriptionProducts(storeId:$s){ id billingPeriod metadata } onetimeProducts(storeId:$s){ id metadata } }`,
        variables: { s: env.WAFFO_STORE_ID },
      });
      const all = [...(catalog.data?.subscriptionProducts ?? []), ...(catalog.data?.onetimeProducts ?? [])];
      product = all.find((p) => {
        let meta = p.metadata;
        if (typeof meta === "string") { try { meta = JSON.parse(meta); } catch { meta = {}; } }
        return meta?.shipsite_project_id === env.SHIPSITE_PROJECT_ID && meta?.shipsite_tier_id === tier;
      });
    } catch {
      return toPricing("unavailable");
    }
    if (!product) return toPricing("unavailable");
    let result;
    try {
      result = await client.checkout.authenticated.create({
        productId: product.id,
        currency: "USD",
        buyerIdentity: user.email,
        buyerEmail: user.email,
        metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID ?? "", shipsite_tier_id: tier },
        successUrl: `${origin}/api/pay/return`,
      });
    } catch {
      return toPricing("unavailable");
    }
    // A script caller reads the checkout URL from the JSON; the visitor's
    // browser takes the redirect to the provider's hosted checkout.
    if (!nav) return json({ checkoutUrl: result.checkoutUrl });
    return Response.redirect(result.checkoutUrl, 302);
    } catch {
      // A thrown error (a failure outside the caught calls) is "cannot open
      // the destination": the pricing redirect for a browser, 503 JSON for a
      // script — never a bare 5xx.
      return isNavigation(request)
        ? Response.redirect(`${new URL(request.url).origin}/pricing/?checkout=unavailable`, 302)
        : err(503, "payments_not_ready");
    }
  }

  if (path === "/api/pay/return" && (request.method === "GET" || request.method === "HEAD")) {
    // Script callers get JSON; the buyer's browser takes the redirect home.
    if (!isNavigation(request)) return json({ ok: true, handled: "browser_redirect" });
    return Response.redirect(`${new URL(request.url).origin}/?paid=return`, 302);
  }

  if (path === "/api/pay/portal" && (request.method === "GET" || request.method === "HEAD")) {
    // The portal is a signed-in buyer's click: like checkout, every outcome
    // that cannot open it answers a redirect, never raw JSON.
    const url = new URL(request.url);
    const origin = url.origin;
    const toPricing = (reason) => Response.redirect(`${origin}/pricing/?portal=${reason}`, 302);
    if (!isNavigation(request)) return err(401, "unauthorized");
    if (!credsReady(env)) return toPricing("unavailable");
    const user = await userForRequest(request, env);
    if (!user?.email) {
      if (!googleReady(env)) return toPricing("sign_in_required");
      return Response.redirect(
        `${origin}/api/auth/google/start?return=${encodeURIComponent("/api/pay/portal")}`,
        302,
      );
    }
    const { WaffoPancake } = await import("@waffo/pancake-ts");
    const { merchantId, privateKey } = payCreds(env);
    const client = new WaffoPancake({ merchantId, privateKey });
    let link;
    try {
      const { portalUrl } = await client.auth.createCustomerPortalLink({
        storeId: env.WAFFO_STORE_ID,
        buyerIdentity: user.email,
      });
      link = portalUrl;
    } catch {
      return toPricing("unavailable");
    }
    return new Response(null, {
      status: 302,
      headers: { Location: link, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });
  }

  if (path === "/api/pay/webhook" && request.method === "POST") {
    // The provider's own call, never a visitor click: with no credentials
    // configured nothing can be verified yet, so the route refuses.
    if (!credsReady(env)) return err(503, "payments_not_ready");
    // The signature is checked before anything else: a wrong signature is a
    // refusal (400 JSON, no retry storm), never a thrown handler error.
    const body = await request.text();
    let event;
    try {
      const { verifyWebhook } = await import("@waffo/pancake-ts");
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
