import { limits } from "./limits.mjs";
// Payment-platform routes (Waffo): the Practice subscription ($6.99/mo) and
// its annual billing ($69/yr) and the one-time Range Program ($19, 30 days)
// sell here; the test itself is free and complete. Without the owner's
// credentials every selling route answers 503 payments_not_ready (the
// platform's canonical owner-setup code), and /api/pay/plan answers the
// tiers' public facts from the plans table (the contract's tier facts).
import { json, err, readJson, nowIso, isNavigation } from "./util.mjs";
import { userForRequest, entitlementsForUser } from "./auth.mjs";
import { recordWorkerEvent, workerEventId } from "./events.mjs";

// Unpadded base64url of the SHA-256 of the provider's opaque checkout/order
// id: the contract's order_id (the raw id never reaches an event row).
async function orderIdDigest(raw) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(raw))));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// The checkout funnel's shared attribution props (contract "Checkout
// events"): the plan, the offer it was sold as, the variant and ref the
// buy link carried, and the moment the click came from.
const EVENT_PATH = "/api/pay/checkout";
function checkoutProps(url, tier) {
  const short = (k) => (url.searchParams.get(k) ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120);
  return { plan_id: tier ?? "", offer_id: tier ?? "", variant: short("variant"), moment: "page", ref: short("ref"), provider: "waffo" };
}
const REASONS = { unavailable: "other", unknown_plan: "invalid_plan", no_store: "other", catalog: "other", product: "other", create: "other", sign_in_required: "other", network: "timeout_or_network" };
async function checkoutError(env, url, tier, code, error) {
  await recordWorkerEvent(
    env,
    "checkout_error",
    EVENT_PATH,
    { ...checkoutProps(url, tier), code, reason: REASONS[code] ?? "other" },
    await workerEventId(["checkout_error", code, tier ?? "", url.searchParams.get("ref") ?? "", Date.now().toString(36)]),
  );
}

// Abandoned checkouts (owner's conversion check, step 8): rows the provider
// confirmed expired without payment. Nobody is contacted on a timeout alone
// (an "opened" row past expires_at is only a candidate, reported as
// unverified); a reminder needs the buyer's recorded consent and a mail
// channel, neither of which this site has, so reminders_sent stays 0 and
// the numbers say why.
async function recoverySummary(env) {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const q = async (sql, ...b) => Number((await env.DB.prepare(sql).bind(...b).first())?.n ?? 0);
  const [opened, paid, expired, unverified, consented, reminded] = await Promise.all([
    q("SELECT COUNT(*) AS n FROM checkouts WHERE opened_at >= ?", since),
    q("SELECT COUNT(*) AS n FROM checkouts WHERE opened_at >= ? AND status = 'paid'", since),
    q("SELECT COUNT(*) AS n FROM checkouts WHERE opened_at >= ? AND status = 'expired'", since),
    q("SELECT COUNT(*) AS n FROM checkouts WHERE opened_at >= ? AND status = 'opened' AND expires_at < ?", since, nowIso()),
    q("SELECT COUNT(*) AS n FROM checkouts WHERE opened_at >= ? AND status = 'expired' AND remind_consent = 1 AND reminded_at IS NULL", since),
    q("SELECT COUNT(*) AS n FROM checkouts WHERE opened_at >= ? AND reminded_at IS NOT NULL", since),
  ]);
  return { window_days: 30, opened, paid, expired_unpaid: expired, expired_unverified: unverified, reminders_sendable: consented, reminders_sent: reminded, reminder_channel: env.RECOVERY_EMAIL_PROVIDER ?? "none" };
}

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
  // Earlier names of the same plans: links saved or indexed before the ids
  // were renamed resolve to the plan they always meant.
  pro: "practice",
  "pro-annual": "practice-annual",
  pass_30: "range-program",
  "pass-30": "range-program",
  "practice-pass": "range-program",
  practice_pass: "range-program",
};
// Tags the store's products were made under before the plan ids were
// renamed: the same plans under their earlier names (the entitlements in
// auth.mjs read these ids as these plans too).
const LEGACY_PRODUCT_TAGS = {
  practice: ["pro"],
  "practice-annual": ["pro-annual"],
  "range-program": ["pass-30", "practice-pass"],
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

// The store's products, with their metadata parsed, resolved by the catalog
// lookup checkout uses (shared with the webhook so a tier can be recovered
// from a product id when an event carries no order/product metadata).
async function catalogProducts(env, client) {
  const catalog = await client.graphql.query({
    query: `query($s:String){ subscriptionProducts(storeId:$s){ id billingPeriod metadata } onetimeProducts(storeId:$s){ id metadata } }`,
    variables: { s: env.WAFFO_STORE_ID },
  });
  return [...(catalog.data?.subscriptionProducts ?? []), ...(catalog.data?.onetimeProducts ?? [])].map((p) => {
    let meta = p.metadata;
    if (typeof meta === "string") { try { meta = JSON.parse(meta); } catch { meta = {}; } }
    return { p, meta };
  });
}
function parseMeta(raw) {
  let meta = raw;
  if (typeof meta === "string") { try { meta = JSON.parse(meta); } catch { meta = {}; } }
  return meta ?? {};
}
// The current plan id for a metadata tag, including the earlier names the
// store's products were made under (auth.mjs reads both as the same plans).
function tierForTag(tag) {
  for (const [tier, legacy] of Object.entries(LEGACY_PRODUCT_TAGS)) if (legacy.includes(tag)) return tier;
  return TIER_IDS.includes(tag) ? tag : null;
}
// A webhook event without order/product metadata names the product only by
// its id: the catalog's metadata tags say which plan that is.
async function tierForProduct(env, productId) {
  const { WaffoPancake } = await import("@waffo/pancake-ts");
  const { merchantId, privateKey } = payCreds(env);
  const hit = (await catalogProducts(env, new WaffoPancake({ merchantId, privateKey }))).find(
    ({ p, meta }) => String(p.id) === String(productId) && meta?.shipsite_project_id === env.SHIPSITE_PROJECT_ID,
  );
  return hit ? tierForTag(hit.meta.shipsite_tier_id) : null;
}

// Which order row an event is about: the provider's order id or its
// subscription id, either column (renewals and cancellations of a
// subscription may carry only one of them).
const ORDER_MATCH = "(provider_order_id = ? OR provider_order_id = ? OR provider_subscription_id = ? OR provider_subscription_id = ?)";

export async function handlePay(request, env, path) {
  // Abandoned-checkout counts live on their own route; /api/pay/status keeps
  // its contract shape (keysBound, mode, project).
  if (path === "/api/pay/recovery") {
    if (!env.DB) return err(503, "no_database");
    return json(await recoverySummary(env));
  }

  if (path === "/api/pay/status") {
    let recovery = null;
    if (env.DB) {
      try {
        recovery = await recoverySummary(env);
      } catch {
        recovery = null; // the readiness facts still answer
      }
    }
    // The contract's response_schema keys only (keysBound, mode, project):
    // an extra key fails the backend response_schema probe. The product ids
    // checkout charges with are the store's products tagged shipsite_tier_id
    // per plan (see the checkout handler).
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
    // A new failure gets its own reason code, so the owner can tell from the
    // pricing URL which step of the checkout broke. The visitor's copy is
    // unchanged (the existing "unavailable" notice), with &reason=<code> naming
    // the step; a script caller gets the same JSON as "unavailable" (the
    // owner's payments are not ready), except the contract codes kept below.
    const SETUP_REASONS = new Set(["no_store", "catalog", "product"]);
    const toPricing = async (reason, alreadyCounted = false) => {
      const tierId = PLAN_ALIASES[url.searchParams.get("plan") ?? ""] ?? null;
      if (!alreadyCounted) await checkoutError(env, url, tierId, reason);
      if (nav) {
        const code = SETUP_REASONS.has(reason) ? `unavailable&reason=${reason}` : reason;
        return Response.redirect(`${origin}/pricing/?checkout=${code}`, 302);
      }
      if (reason === "unknown_plan") return err(404, "unknown_tier");
      if (reason === "sign_in_required") return err(401, "unauthorized");
      return err(503, "payments_not_ready");
    };
    // The order of the checks is fixed: everything that does not depend on
    // who is asking runs first (credentials → plan → store id → catalog →
    // product match), then sign-in, then the checkout creation. So a broken
    // store or catalog is reported as such whoever presses buy.
    if (!credsReady(env)) return toPricing("unavailable");
    const tier = PLAN_ALIASES[url.searchParams.get("plan") ?? ""] ?? null;
    if (!tier) return toPricing("unknown_plan");
    if (!env.WAFFO_STORE_ID) return toPricing("no_store");
    // Resolve this site's product ids at run time from the store's catalog by
    // metadata (ids are assigned by the platform, never literals here).
    let client;
    try {
      const { WaffoPancake } = await import("@waffo/pancake-ts");
      const { merchantId, privateKey } = payCreds(env);
      client = new WaffoPancake({ merchantId, privateKey });
    } catch (error) {
      console.error("pay:checkout:catalog", error);
      return toPricing("catalog");
    }
    let product;
    let all = [];
    try {
      const catalog = await client.graphql.query({
        query: `query($s:String){ subscriptionProducts(storeId:$s){ id billingPeriod metadata } onetimeProducts(storeId:$s){ id metadata } }`,
        variables: { s: env.WAFFO_STORE_ID },
      });
      all = [...(catalog.data?.subscriptionProducts ?? []), ...(catalog.data?.onetimeProducts ?? [])];
      // The plan's own tag first; else an earlier name the store's product
      // still carries for the same plan (the plan ids were renamed after the
      // products were made), so buy reaches sign-in and the checkout instead
      // of a "product" notice on the pricing page.
      const tagsFor = [tier, ...(LEGACY_PRODUCT_TAGS[tier] ?? [])];
      const tagged = all.map((p) => {
        let meta = p.metadata;
        if (typeof meta === "string") { try { meta = JSON.parse(meta); } catch { meta = {}; } }
        return { p, meta };
      }).filter(({ meta }) => meta?.shipsite_project_id === env.SHIPSITE_PROJECT_ID && tagsFor.includes(meta?.shipsite_tier_id));
      tagged.sort((a, b) => tagsFor.indexOf(a.meta.shipsite_tier_id) - tagsFor.indexOf(b.meta.shipsite_tier_id) || String(a.p.id).localeCompare(String(b.p.id)));
      product = tagged[0]?.p;
    } catch (error) {
      console.error("pay:checkout:catalog", error);
      return toPricing("catalog");
    }
    if (!product) {
      // Which tiers the store's catalog carries, so a mismatch is readable
      // from the logs (product ids and metadata tags only, never a key).
      console.error(
        "pay:checkout:product",
        new Error(
          `no product tagged shipsite_project_id=${env.SHIPSITE_PROJECT_ID} shipsite_tier_id=${tier}; catalog: ${all
            .map((p) => {
              let meta = p.metadata;
              if (typeof meta === "string") { try { meta = JSON.parse(meta); } catch { meta = {}; } }
              return `${p.id}:${meta?.shipsite_tier_id ?? "-"}:${meta?.shipsite_project_id ?? "-"}`;
            })
            .join(", ") || "(empty)"}`,
        ),
      );
      return toPricing("product");
    }
    // A signed-out visitor who presses buy signs in first, then lands back on
    // this same checkout for the same plan (auth.mjs carries ?return=).
    const user = await userForRequest(request, env);
    if (!user?.email) {
      if (!googleReady(env)) return toPricing("sign_in_required");
      if (!nav) {
        await checkoutError(env, url, tier, "sign_in_required");
        return err(401, "unauthorized");
      }
      // The buy press asked for sign-in: counted, then straight on to payment.
      await checkoutError(env, url, tier, "sign_in_required");
      return Response.redirect(
        `${origin}/api/auth/google/start?return=${encodeURIComponent(`/api/pay/checkout?plan=${tier}`)}`,
        302,
      );
    }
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
    } catch (error) {
      console.error("pay:checkout:create", error);
      // A store the provider has not approved for live payments is refused
      // every time until the approval arrives: say so plainly (reason
      // store_not_approved), never a "try again later".
      const message = String(error?.message ?? error?.error?.message ?? error ?? "");
      if (/not approved for production/i.test(message) || error?.code === "store_not_approved") {
        await checkoutError(env, url, tier, "create", error);
        return toPricing("store_not_approved", true);
      }
      await checkoutError(env, url, tier, "network", error);
      return toPricing("unavailable", true);
    }
    // Opened: one checkout_started per session (same id on a replay), the
    // provider's session id kept only as a digest in the event record, and
    // the row an abandoned checkout is later read back from.
    const orderId = await orderIdDigest(result.sessionId);
    try {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO checkouts (session_id, user_id, tier, status, expires_at, opened_at) VALUES (?, (SELECT id FROM users WHERE email = ? LIMIT 1), ?, 'opened', ?, ?)"
      ).bind(result.sessionId, user.email, tier, result.expiresAt ?? null, nowIso()).run();
    } catch (e) {
      console.error("pay:checkout:row", e);
    }
    // Idempotent: the same session opened again writes the same event id.
    await recordWorkerEvent(env, "checkout_started", EVENT_PATH, { ...checkoutProps(url, tier), order_id: orderId }, await workerEventId(["checkout_started", result.sessionId]));
    // A script caller reads the checkout URL from the JSON; the visitor's
    // browser takes the redirect to the provider's hosted checkout.
    if (!nav) return json({ checkoutUrl: result.checkoutUrl });
    return Response.redirect(result.checkoutUrl, 302);
    } catch (error) {
      console.error("pay:checkout:outer", error);
      await checkoutError(env, new URL(request.url), PLAN_ALIASES[new URL(request.url).searchParams.get("plan") ?? ""] ?? null, "network", error);
      // A thrown error (a failure outside the caught calls) is "cannot open
      // the destination": the pricing redirect for a browser, 503 JSON for a
      // script — never a bare 5xx.
      return isNavigation(request)
        ? Response.redirect(`${new URL(request.url).origin}/pricing/?checkout=unavailable&reason=network`, 302)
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
    // A paid order (first payment or a renewal) grants or extends; the
    // subscription's end and cancellation close it; a refund closes it too.
    const PAID = new Set(["order.completed", "order.paid", "checkout.completed", "subscription.active", "subscription.renewed"]);
    const ENDED = new Set(["subscription.canceled", "subscription.expired", "subscription.canceling"]);
    const paidStatus = data.status == null || ["completed", "active", "paid", "succeeded"].includes(String(data.status).toLowerCase());
    try {
      // The plan: from the event's metadata when it carries one, else from
      // the product the event names, via the store's catalog tags.
      const rawTier = parseMeta(data.orderMetadata).shipsite_tier_id ?? parseMeta(data.productMetadata).shipsite_tier_id ?? null;
      const productId = data.productId ?? data.product?.id ?? data.subscription?.productId ?? null;
      const orderId = data.orderId ?? data.order?.id ?? null;
      const subscriptionId = data.subscriptionId ?? data.subscription?.id ?? null;
      let tier = tierForTag(rawTier ?? "");
      if (!tier && productId) tier = await tierForProduct(env, productId);
      const orderMatch = [orderId, subscriptionId, orderId, subscriptionId];
      if (PAID.has(type) && paidStatus) {
        if (!orderId || !tier) {
          // Unverifiable: nothing is granted on an event that names neither
          // an order nor a plan this site sells (a retry would not change it).
          console.error("pay:webhook:unverifiable", new Error(`type=${type} order=${orderId ? "yes" : "no"} tier=${tier ?? "-"}`));
          return json({ received: true, granted: false });
        }
        let periodEnd = data.currentPeriodEnd ?? data.currentPeriodEndAt ?? data.periodEnd ?? null;
        // The Range Program is a one-time purchase with fixed 30-day access;
        // a subscription without a stated end stays active until the
        // platform says otherwise.
        if (!periodEnd && tier === "range-program") {
          const row = await env.DB.prepare("SELECT pass_days FROM plans WHERE tier = ?").bind(tier).first();
          const days = Number(row?.pass_days ?? 30) || 30;
          periodEnd = new Date(Date.now() + days * 86400000).toISOString();
        }
        const amount = Number(data.chargedAmount ?? data.amount ?? 0) || null;
        const buyer = await env.DB.prepare("SELECT id FROM users WHERE email = ? LIMIT 1").bind(data.buyerEmail ?? "").first();
        if (!buyer?.id) {
          // No account to grant to: the order cannot be bound to a buyer.
          console.error("pay:webhook:no-buyer", new Error(`order=${orderId ? "yes" : "no"}`));
          return json({ received: true, granted: false });
        }
        // Idempotent: a replay (or a renewal) of a known order updates its
        // one row and extends the period; only a new order inserts, so the
        // purchase count moves by exactly one per order.
        const existing = await env.DB.prepare(`SELECT id FROM orders WHERE ${ORDER_MATCH}`).bind(...orderMatch).first();
        if (existing?.id) {
          await env.DB.prepare("UPDATE orders SET status = 'active', period_end = COALESCE(?, period_end), product_id = COALESCE(?, product_id), provider_order_id = COALESCE(?, provider_order_id), provider_subscription_id = COALESCE(?, provider_subscription_id) WHERE id = ?")
            .bind(periodEnd, productId, orderId, subscriptionId, existing.id).run();
          try {
            await env.DB.prepare("UPDATE checkouts SET status = 'paid', provider_order_id = COALESCE(?, provider_order_id), settled_at = COALESCE(settled_at, ?) WHERE session_id = ? OR provider_order_id = ?")
              .bind(orderId, nowIso(), data.sessionId ?? "", orderId).run();
          } catch (e) {
            console.error("pay:webhook:checkout-row", e);
          }
          return json({ received: true, renewed: true });
        }
        await env.DB.prepare(
          "INSERT INTO orders (user_id, product, product_id, status, period_end, provider_order_id, provider_subscription_id, amount_usd, created_at) VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?)"
        ).bind(buyer.id, tier, productId, periodEnd, orderId, subscriptionId, amount, nowIso()).run();
        // The buyer came back and paid: the session closes as paid, and the
        // funnel's own purchase count moves by exactly one per order.
        try {
          await env.DB.prepare(
            "UPDATE checkouts SET status = 'paid', provider_order_id = COALESCE(?, provider_order_id), settled_at = ? WHERE session_id = ? OR provider_order_id = ?"
          ).bind(data.orderId ?? null, nowIso(), data.sessionId ?? "", data.orderId ?? "").run();
        } catch (e) {
          console.error("pay:webhook:checkout-row", e);
        }
        const paidId = data.orderId ? await workerEventId(["order", data.orderId]) : null;
        if (paidId) {
          await recordWorkerEvent(env, "checkout_completed", "/api/pay/webhook", { plan_id: tier, order_id: paidId }, `evs_c_${paidId.slice(4)}`);
          await recordWorkerEvent(env, "purchase", "/api/pay/webhook", { plan_id: tier, offer_id: tier, amount_usd: Number(data.chargedAmount ?? data.amount ?? 0) || null, order_id: paidId }, await workerEventId(["purchase", data.orderId]));
        }
      } else if (type === "checkout.expired" || type === "session.expired") {
        // The provider's own word that the session ended unpaid: verified
        // abandoned. A row already paid never goes back.
        try {
          await env.DB.prepare(
            "UPDATE checkouts SET status = 'expired', provider_order_id = COALESCE(provider_order_id, ?), settled_at = ? WHERE session_id = ? AND status = 'opened'"
          ).bind(data.orderId ?? null, nowIso(), data.sessionId ?? "").run();
        } catch (e) {
          console.error("pay:webhook:checkout-expired", e);
        }
      } else if (ENDED.has(type) && (orderId || subscriptionId)) {
        // Canceled and expired subscriptions keep the access already paid
        // for until the period the provider states ends, then close.
        const status = type === "subscription.canceled" ? "canceled" : "expired";
        const until = data.currentPeriodEnd ?? data.periodEnd ?? null;
        await env.DB.prepare(`UPDATE orders SET status = ?, period_end = COALESCE(?, period_end) WHERE ${ORDER_MATCH}`)
          .bind(status, until, ...orderMatch).run();
      } else if (type === "refund.succeeded" && (orderId || subscriptionId)) {
        await env.DB.prepare(`UPDATE orders SET status = 'refunded' WHERE ${ORDER_MATCH}`)
          .bind(...orderMatch).run();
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
