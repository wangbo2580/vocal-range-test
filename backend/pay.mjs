// Payment-platform routes. This site launches free first: the owner's Waffo
// credentials are not connected yet, so no page links here. When the keys go
// on the Worker these routes turn on; until then every selling route answers
// 503 payments_not_ready (the platform's canonical owner-setup code), and
// /api/pay/plan answers the tier limits from
// the plans table (the contract's public tier facts).
import { json, err, readJson, nowIso } from "./util.mjs";
import { userForRequest, entitlementsForUser } from "./auth.mjs";

const TIER_IDS = ["free", "pro", "pro-annual", "practice-pass"];

// A browser navigation (a link the visitor clicked, a bookmark) must never
// land on a raw JSON error: it is redirected to the page the visitor goes to
// next. The pages' own fetch calls keep the JSON answers.
function wantsPage(request) {
  const accept = request.headers.get("Accept") ?? "";
  const mode = request.headers.get("Sec-Fetch-Mode") ?? "";
  return accept.includes("text/html") || mode === "navigate";
}

function pageRedirect(request, target) {
  return Response.redirect(new URL(target, new URL(request.url).origin).toString(), 302);
}

// An upstream (Waffo) call that fails is reported with a stable error code and
// the upstream status, never a throw (a throw reads to the visitor as 500).
function upstreamError(error, code) {
  const status = typeof error?.status === "number" ? error.status : 502;
  return json({ error: code, upstream_status: status }, { status: 502 });
}

// Event metadata may arrive as an object or as a JSON string.
function eventMeta(data) {
  let meta = data?.metadata;
  if (typeof meta === "string") { try { meta = JSON.parse(meta); } catch { meta = {}; } }
  return meta ?? {};
}

// The site's own measurement record (owner-accounts.md, "Events"): aggregate
// only, no visitor identifier, id = "evs_" + 16 lowercase hex characters.
async function writeEvent(env, name, path, props) {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const id = "evs_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.prepare(
    "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, '')"
  ).bind(id, name, path, JSON.stringify(props ?? {}), nowIso()).run();
}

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
  const plans = {};
  for (const r of rows.results ?? []) {
    plans[r.tier] = {
      price: r.price,
      limits: {
        practice_plan: Boolean(r.practice_plan),
        retest_tracking: Boolean(r.retest_tracking),
        pass_days: r.pass_days ?? null,
      },
    };
  }
  return plans;
}

export async function handlePay(request, env, path) {
  if (path === "/api/pay/status") {
    return json({ keysBound: credsReady(env), mode: credsReady(env) ? (env.PAYMENT_MODE === "live" ? "live" : "test") : "unconnected", project: env.SHIPSITE_PROJECT_ID ?? null });
  }

  if (path === "/api/pay/plan" && request.method === "GET") {
    const url = new URL(request.url);
    const asked = url.searchParams.get("tier");
    const plans = await tiersFromDb(env);
    if (asked) {
      if (!TIER_IDS.includes(asked)) return err(404, "unknown_tier");
      return json({ tier: asked, ...plans[asked] });
    }
    const user = await userForRequest(request, env);
    if (!user) return json({ tier: "free", plans });
    const ent = await entitlementsForUser(env, user.id);
    return json({ tier: ent.tier, entitlements: ent.entitlements, plans });
  }

  // Selling routes: the Waffo checkout, return landing, portal and webhook.
  // Without the owner's credentials nothing is sold and nothing is charged;
  // a navigation is sent to the pricing page (a page, never raw JSON).
  if (!credsReady(env)) {
    if (wantsPage(request)) return pageRedirect(request, "/pricing/?payments=coming-soon");
    return err(503, "payments_not_ready");
  }

  const { WaffoPancake, verifyWebhook } = await import("@waffo/pancake-ts");
  const { merchantId, privateKey } = payCreds(env);
  const client = new WaffoPancake({ merchantId, privateKey });

  if (path === "/api/pay/checkout" && request.method === "GET") {
    const url = new URL(request.url);
    const tier = url.searchParams.get("plan");
    if (!TIER_IDS.includes(tier) || tier === "free") return err(400, "unknown_tier");
    const user = await userForRequest(request, env);
    if (!user?.email) {
      // Signed out: a navigation goes to Google sign-in first and comes back
      // to this same checkout for the same plan; a fetch keeps its JSON.
      if (wantsPage(request)) {
        return pageRedirect(request, `/api/auth/google/start?return=${encodeURIComponent(url.pathname + url.search)}`);
      }
      return err(409, "sign_in_required");
    }
    // Resolve this site's product ids at run time from the store's catalog by
    // metadata (ids are assigned by the platform, never literals here).
    const store = env.WAFFO_STORE_ID;
    if (!store) return err(503, "payments_not_ready");
    let product;
    let result;
    try {
      const catalog = await client.graphql.query({
        query: `query($s:String){ subscriptionProducts(storeId:$s){ id billingPeriod metadata } onetimeProducts(storeId:$s){ id metadata } }`,
        variables: { s: store },
      });
      const all = [...(catalog.data?.subscriptionProducts ?? []), ...(catalog.data?.onetimeProducts ?? [])];
      product = all.find((p) => {
        const meta = eventMeta(p);
        return meta?.shipsite_project_id === env.SHIPSITE_PROJECT_ID && meta?.shipsite_tier_id === tier;
      });
      if (!product) return err(503, "payments_not_ready");
      // Measurement only (owner-accounts.md): the buy press is recorded even
      // when the upstream call below fails, never blocks the sale itself.
      try {
        await writeEvent(env, "checkout_started", url.pathname, { plan: tier });
      } catch {}
      result = await client.checkout.authenticated.create({
        productId: product.id,
        currency: "USD",
        buyerIdentity: user.email,
      });
    } catch (e) {
      return upstreamError(e, "checkout_upstream_failed");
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
      if (wantsPage(request)) {
        return pageRedirect(request, `/api/auth/google/start?return=${encodeURIComponent(url.pathname)}`);
      }
      return err(409, "sign_in_required");
    }
    // Waffo's own portal link for this buyer (the SDK's auth resource).
    let link;
    try {
      link = await client.auth.createCustomerPortalLink({ storeId: env.WAFFO_STORE_ID, buyerIdentity: user.email });
    } catch (e) {
      return upstreamError(e, "portal_upstream_failed");
    }
    return Response.redirect(link.portalUrl, 302);
  }

  if (path === "/api/pay/webhook" && request.method === "POST") {
    const body = await request.text();
    // The signature is checked first: a mismatch is the caller's refusal
    // (400), never a throw — a 500 would make the provider retry forever.
    let event;
    try {
      event = verifyWebhook(body, request.headers.get("X-Waffo-Signature"));
    } catch {
      return json({ error: "bad_signature" }, { status: 400 });
    }
    const type = event?.type ?? "";
    const data = event?.data ?? {};
    const meta = eventMeta(data);
    const tier = meta?.shipsite_tier_id ?? null;
    const isTest = env.SHIPSITE_ENVIRONMENT !== "production";
    const PURCHASES = new Set(["order.completed", "subscription.activated", "subscription.renewed", "subscription.recovered"]);
    // One provider delivery is handled once: a retried event never grants a
    // plan twice or writes a measurement event twice.
    const providerEventId = event?.id ?? data?.id ?? null;
    if (providerEventId) {
      const seen = await env.DB.prepare("SELECT provider_event_id FROM webhook_events WHERE provider_event_id = ?").bind(String(providerEventId)).first();
      if (seen) return json({ received: true, duplicate: true });
      try {
        await env.DB.prepare("INSERT INTO webhook_events (provider_event_id, handled_at) VALUES (?, ?)").bind(String(providerEventId), nowIso()).run();
      } catch (e) {
        return json({ error: "webhook_store_failed" }, { status: 500 });
      }
    }
    try {
      if (PURCHASES.has(type) && TIER_IDS.includes(tier)) {
        const email = data.customerEmail ?? "";
        const amount = Number(data.amountUsd ?? 0) || null;
        // Revenue is read from these (owner-accounts.md): the checkout is
        // complete once the webhook passes, the purchase when the plan lands.
        await writeEvent(env, "checkout_completed", "/api/pay/webhook", { plan: tier, amount_usd: amount, test: isTest });
        const userRow = await env.DB.prepare("SELECT id FROM users WHERE email = ? LIMIT 1").bind(email).first();
        if (userRow?.id) {
          const periodEnd = data.periodEnd ?? data.currentPeriodEnd ?? null;
          await env.DB.prepare(
            "INSERT INTO orders (user_id, product, status, period_end, provider_order_id, amount_usd, created_at) VALUES (?, ?, 'active', ?, ?, ?, ?)"
          ).bind(userRow.id, tier, periodEnd, data.orderId ?? null, amount, nowIso()).run();
          await writeEvent(env, "purchase", "/api/pay/webhook", { plan: tier, amount_usd: amount });
        }
      } else if ((type === "subscription.canceled" || type === "subscription.canceling" || type === "refund.succeeded") && data.orderId) {
        const status = type === "refund.succeeded" ? "refunded" : "canceled";
        await env.DB.prepare("UPDATE orders SET status = ? WHERE provider_order_id = ?").bind(status, data.orderId).run();
        if (type === "refund.succeeded") {
          const order = await env.DB.prepare("SELECT product, amount_usd FROM orders WHERE provider_order_id = ?").bind(data.orderId).first();
          await writeEvent(env, "refund", "/api/pay/webhook", { plan: order?.product ?? tier, amount_usd: Number(data.amountUsd ?? order?.amount_usd ?? 0) || null });
        }
      }
    } catch (e) {
      // A store failure is this route's own fault (the provider retries);
      // answer with the site's stable handler code, not an unhandled throw.
      return json({ error: "webhook_store_failed" }, { status: 500 });
    }
    return json({ received: true });
  }

  return err(404, "not_found");
}

export { readJson };
