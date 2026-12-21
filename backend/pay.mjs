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
const REASONS = { unavailable: "other", store_not_approved: "other", unknown_plan: "invalid_plan", no_store: "other", catalog: "other", product: "other", create: "other", sign_in_required: "other", network: "timeout_or_network" };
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
      return json({ tier: asked, price: tiers[asked].price, limits: tiers[asked].limits });
    }
    // A signed-out caller gets only what the pricing page already says: the
    // free plan, its limits, and every sold plan's limits (owner-accounts.md
    // "lists every plan's limits under plans, for every caller"). No
    // entitlement-shaped field (grants, renewal, days left), no buyer fact:
    // those come with the verified session below.
    const user = await userForRequest(request, env);
    if (!user) {
      const publicLimits = {};
      for (const id of TIER_IDS) {
        if (tiers[id]) publicLimits[id] = { price: tiers[id].price, limits: tiers[id].limits };
      }
      return json({ paid: false, plan: "free", tier: "free", limits: limits.free, used: {}, renews: null, tiers: publicLimits, plans: publicLimits });
    }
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
    const SETUP_REASONS = new Set(["no_store", "catalog", "product", "store_not_approved"]);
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
      // The provider refusing the session because the store is not approved
      // for production payments is its own step: the pricing URL says so
      // (reason=store_not_approved) instead of the generic unavailable.
      const refused = /not approved|not_approved|store_not_approved|prodEnabled|unapproved/i.test(String(error?.message ?? "")) ||
        JSON.stringify(error?.errors ?? []).match(/not approved|not_approved|unapproved/i);
      if (refused) {
        await checkoutError(env, url, tier, "store_not_approved", error);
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
      // The SDK verifies against Waffo's own public keys (prod and test).
      // A WAFFO_WEBHOOK_PUBLIC_KEY var, when set, replaces them: it exists
      // only so a local Worker can be driven with fixtures signed by a test
      // key; the deployed Workers leave it unset and use Waffo's keys.
      event = verifyWebhook(body, request.headers.get("X-Waffo-Signature"), env.WAFFO_WEBHOOK_PUBLIC_KEY ? { publicKey: env.WAFFO_WEBHOOK_PUBLIC_KEY } : undefined);
    } catch (e) {
      console.warn("pay: webhook signature rejected: " + (e?.message ?? e));
      return err(400, "invalid_signature");
    }
    if (!event) return err(400, "invalid_signature");
    const type = event.eventType ?? event.type ?? event.event_type ?? "";
    const data = event.data ?? {};
    // Provider field names, read defensively: the SDK's camelCase paths and
    // the raw payload's snake_case spellings both resolve.
    const pick = (...keys) => {
      for (const k of keys) if (data[k] !== undefined && data[k] !== null) return data[k];
      return undefined;
    };
    const meta = (m) => { if (typeof m === "string") { try { m = JSON.parse(m); } catch { m = {}; } } return m ?? {}; };
    const orderMeta = meta(pick("orderMetadata", "order_metadata", "metadata"));
    const productMeta = meta(pick("productMetadata", "product_metadata"));
    const project = orderMeta.shipsite_project_id ?? productMeta.shipsite_project_id ?? null;
    const tier = orderMeta.shipsite_tier_id ?? productMeta.shipsite_tier_id ?? null;
    const orderId = pick("orderId", "order_id") ?? null;
    const sessionId = pick("sessionId", "checkoutSessionId", "session_id", "checkout_session_id") ?? null;
    const buyerEmail = String(pick("buyerEmail", "buyer_email", "customerEmail", "customer_email") ?? "").trim().toLowerCase();
    const amount = Number(pick("chargedAmount", "charged_amount", "amount", "amount_usd", "total", "paidAmount", "paid_amount")) || null;
    const isoDate = (v) => {
      if (v === undefined || v === null || v === "") return null;
      const ms = typeof v === "number" ? v * (v < 1e12 ? 1000 : 1) : Date.parse(v);
      return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
    };
    // The project tag on a paid event must be this site's: a provider order
    // of another project is acknowledged without side effects.
    if (project && env.SHIPSITE_PROJECT_ID && project !== env.SHIPSITE_PROJECT_ID) return json({ received: true });
    const isActivation = type === "order.completed" || type === "checkout.completed" || type === "order.paid";
    const isRenewal = type === "subscription.renewed" || type === "subscription.payment_succeeded" || type === "subscription.activated" || type === "subscription.recovered" || type === "order.renewed";
    const isCancel = type === "subscription.canceled" || type === "subscription.cancelled";
    const isExpired = type === "subscription.expired" || type === "subscription.ended" || type === "order.expired";
    const isRefund = type === "refund.succeeded" || type === "refund.completed" || type === "refund.settled" || type === "payment.refunded" || type === "order.refunded";
    const isCheckoutExpired = type === "checkout.expired" || type === "session.expired";
    if (!isActivation && !isRenewal && !isCancel && !isExpired && !isRefund && !isCheckoutExpired) {
      // Unmapped event: named in the log (the type only, never the payload).
      console.log("pay:webhook:unhandled", JSON.stringify({ type }));
      return json({ received: true });
    }
    // A period end from the plans table when the event carries none: the
    // annual plan bills yearly, everything else monthly, the Range Program
    // for its pass_days.
    const planPeriodEnd = async (plan, from = Date.now()) => {
      if (plan === "range-program") {
        const row = await env.DB.prepare("SELECT pass_days FROM plans WHERE tier = ?").bind(plan).first();
        const days = Number(row?.pass_days ?? 30) || 30;
        return new Date(from + days * 86400000).toISOString();
      }
      const row = await env.DB.prepare("SELECT tier, price FROM plans WHERE tier = ?").bind(plan ?? "").first();
      const yearly = plan === "practice-annual" || plan === "pro-annual";
      const months = yearly ? 12 : 1;
      return new Date(from + months * 30 * 86400000).toISOString();
    };
    const closeCheckouts = async (status) => {
      try {
        await env.DB.prepare(
          "UPDATE checkouts SET status = ?, provider_order_id = COALESCE(?, provider_order_id), settled_at = ? WHERE (session_id = ? OR provider_order_id = ?) AND status = 'opened'"
        ).bind(status, orderId, nowIso(), sessionId ?? "", orderId ?? "").run();
      } catch (e) {
        console.error("pay:webhook:checkout-row", e);
      }
    };
    const refundId = pick("refundId", "refund_id") ?? null;
    try {
      if (isActivation && tier && TIER_IDS.includes(tier) && (orderId || sessionId)) {
        // The 30-day pass is a one-time purchase with fixed access; the
        // subscriptions are active until the platform says otherwise.
        const periodEnd = isoDate(pick("currentPeriodEnd", "current_period_end", "periodEnd", "period_end", "accessEndsAt", "access_ends_at")) ?? (await planPeriodEnd(tier));
        // Idempotent activation, keyed by the provider's order id: a retry
        // or replay of a paid order finds the row it already made and
        // neither inserts a second one nor emits a second purchase event.
        const existing = orderId
          ? await env.DB.prepare("SELECT id, status FROM orders WHERE provider_order_id = ? UNION ALL SELECT id, status FROM orders_pending WHERE provider_order_id = ? LIMIT 1").bind(orderId, orderId).first()
          : null;
        let inserted = false;
        if (!existing) {
          const row = buyerEmail ? await env.DB.prepare("SELECT id FROM users WHERE email = ? LIMIT 1").bind(buyerEmail).first() : null;
          if (row?.id) {
            const res = await env.DB.prepare(
              "INSERT INTO orders (user_id, product, status, period_end, provider_order_id, amount_usd, created_at, buyer_email) SELECT ?, ?, 'active', ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM orders WHERE provider_order_id = ?)"
            ).bind(row.id, tier, periodEnd, orderId, amount, nowIso(), buyerEmail || null, orderId).run();
            inserted = Number(res.meta?.changes ?? 0) > 0;
          } else {
            // Unknown buyer: the webhook arrived before the users row exists.
            // The order is kept by buyer email and attaches on sign-in
            // (auth.mjs); with no email at all it cannot be attached, so it
            // is logged and the provider is asked to retry.
            if (!buyerEmail) {
              console.error("pay:webhook:unknown-buyer", new Error(`activation of order digest ${orderId ? await orderIdDigest(orderId) : "none"} carries no buyer email`));
              return err(500, "webhook_error");
            }
            const res = await env.DB.prepare(
              "INSERT INTO orders_pending (buyer_email, user_id, product, status, period_end, provider_order_id, amount_usd, created_at) SELECT ?, NULL, ?, 'active', ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM orders_pending WHERE provider_order_id = ?)"
            ).bind(buyerEmail, tier, periodEnd, orderId, amount, nowIso(), orderId).run();
            inserted = Number(res.meta?.changes ?? 0) > 0;
            console.error("pay:webhook:pending-buyer", `order for ${buyerEmail} waits for sign-in`);
          }
        }
        // The buyer came back and paid: the session closes as paid, and the
        // funnel's own purchase count moves by exactly one per order.
        await closeCheckouts("paid");
        const paidId = orderId ? await orderIdDigest(orderId) : null;
        if (inserted && paidId) {
          await recordWorkerEvent(env, "checkout_completed", "/api/pay/webhook", { plan_id: tier, order_id: paidId }, `evs_c_${paidId.slice(4)}`);
          await recordWorkerEvent(env, "purchase", "/api/pay/webhook", { plan_id: tier, offer_id: tier, amount_usd: amount, order_id: paidId }, await workerEventId(["purchase", orderId]));
        }
      } else if (isRenewal && orderId) {
        // A renewal extends the order's paid period: the event's own period
        // end when it carries one, else one billing period of the order's
        // plan from the end it already had, else from now. Never a second
        // order, and a replay of the same renewal changes nothing.
        const own = isoDate(pick("currentPeriodEnd", "current_period_end", "periodEnd", "period_end"));
        const order = await env.DB.prepare("SELECT product, period_end, status FROM orders WHERE provider_order_id = ?").bind(orderId).first();
        let periodEnd = own;
        if (!periodEnd) {
          const from = order?.period_end ? Math.max(Date.parse(order.period_end) || 0, Date.now()) : Date.now();
          periodEnd = await planPeriodEnd(order?.product ?? tier, from);
        }
        const extended = order?.period_end && !own && Date.parse(order.period_end) >= Date.parse(periodEnd);
        await env.DB.prepare("UPDATE orders SET period_end = ?, status = CASE WHEN status IN ('canceled','canceling','expired') THEN status ELSE 'active' END WHERE provider_order_id = ?")
          .bind(periodEnd, orderId).run();
        await env.DB.prepare("UPDATE orders_pending SET period_end = ? WHERE provider_order_id = ?").bind(periodEnd, orderId).run();
        if (!extended) {
          const paidId = await orderIdDigest(orderId);
          await recordWorkerEvent(env, "purchase", "/api/pay/webhook", { plan_id: order?.product ?? tier ?? "", offer_id: order?.product ?? tier ?? "", amount_usd: amount, order_id: paidId }, await workerEventId(["renewal", orderId, periodEnd]));
        }
      } else if (isCancel && orderId) {
        // Canceling keeps what was paid: the order stays granted until its
        // period_end (entitlementsForUser reads 'canceling' like 'active'),
        // then lapses. The platform's expired/ended event closes it.
        const order = await env.DB.prepare("SELECT product, period_end FROM orders WHERE provider_order_id = ?").bind(orderId).first();
        const periodEnd = isoDate(pick("currentPeriodEnd", "current_period_end", "periodEnd", "period_end")) ?? order?.period_end ?? (await planPeriodEnd(order?.product ?? tier));
        for (const table of ["orders", "orders_pending"]) {
          await env.DB.prepare(`UPDATE ${table} SET status = 'canceling', period_end = ? WHERE provider_order_id = ? AND status IN ('active')`).bind(periodEnd, orderId).run();
        }
      } else if (isExpired && orderId) {
        // The paid period ran out (after a cancellation or a failed
        // renewal): the order closes and the entitlement lapses.
        for (const table of ["orders", "orders_pending"]) {
          await env.DB.prepare(`UPDATE ${table} SET status = 'expired' WHERE provider_order_id = ? AND status IN ('active','canceling')`).bind(orderId).run();
        }
      } else if (isRefund && orderId) {
        // A refund revokes the access it paid for, subscriptions and the
        // one-time Range Program alike (refunds deduplicated by refund id
        // in the event; a replay finds the row already refunded).
        for (const table of ["orders", "orders_pending"]) {
          await env.DB.prepare(`UPDATE ${table} SET status = 'refunded' WHERE provider_order_id = ?`).bind(orderId).run();
        }
        const paidId = await orderIdDigest(orderId);
        await recordWorkerEvent(env, "refund", "/api/pay/webhook", { plan_id: tier ?? "", amount_usd: amount, order_id: paidId, refund_id: refundId ?? undefined }, await workerEventId(["refund", orderId, refundId ?? ""]));
      } else if (isCheckoutExpired) {
        // The provider's own word that the session ended unpaid: the row
        // closes as expired. A row already paid never goes back.
        await closeCheckouts("expired");
      } else {
        console.log("pay:webhook:skipped", JSON.stringify({ type, has_order: Boolean(orderId), has_tier: Boolean(tier) }));
      }
    } catch {
      // Real processing failure: answer 500 JSON so the provider retries,
      // and nothing here is granted on a partial write.
      console.error("pay:webhook:handle", type, orderId ? await orderIdDigest(orderId) : "no-order");
      return err(500, "webhook_error");
    }
    return json({ ok: true });
  }
  return null;
}

