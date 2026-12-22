import { purchases } from "./windows.mjs";
// The site's own Google sign-in: five fixed /api/auth/* routes, sessions in D1.
import { json, err, cookieValue, setCookie, nowIso, rateLimit, visitorKey, isNavigation } from "./util.mjs";

export const SESSION_COOKIE = "vrt_session";

function credsReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

async function userForRequest(request, env) {
  const sid = cookieValue(request, SESSION_COOKIE);
  if (!sid) return null;
  const row = await env.DB.prepare(
    "SELECT u.id, u.google_sub, u.email, u.name, u.picture, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?"
  ).bind(sid).first();
  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sid).run();
    return null;
  }
  return row;
}

export async function entitlementsForUser(env, userId) {
  const [plan] = await purchases(env,userId,Date.now());
  return {tier:plan?.tier ?? "free", renews:plan?.renews ?? null,
    entitlements:{guided_practice:!!plan,progress_tracking:!!plan,days_remaining:plan?.days_remaining??null}};
}

export async function handleAuth(request, env, path) {
  const url = new URL(request.url);
  // A browser navigation keeps the human flow (302 to the OAuth host or to a
  // human page when credentials are missing); every other caller — fetch(),
  // a script, a probe — cannot follow redirects and gets JSON instead (the
  // contract's signed-out rule answers 401 there).
  const nav = isNavigation(request);

  if (path === "/api/auth/config") {
    // The contract's response_schema key: { sign_in_ready } only (the header's
    // AccountArea reads it; extra keys fail the backend response_schema probe).
    return json({ sign_in_ready: credsReady(env) });
  }

  if (path === "/api/auth/google/start") {
    // Script caller without a session: 401 JSON (auth-token-required).
    if (!nav && !(await userForRequest(request, env))) {
      return json({ error: "unauthorized" }, 401);
    }
    // A sign-in click is a navigation: without credentials it redirects to a
    // human page (never raw JSON), with credentials it starts the OAuth flow.
    if (!credsReady(env)) return Response.redirect(`${url.origin}/?auth=unavailable`, 302);
    if (!rateLimit(`auth-start:${visitorKey(request)}`, 10, 60)) {
      return Response.redirect(`${url.origin}/?auth=slow_down`, 302);
    }
    const state = crypto.randomUUID() + crypto.randomUUID().slice(0, 8);
    const returnTo = url.searchParams.get("return") || "/";
    const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    redirect.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    redirect.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
    redirect.searchParams.set("response_type", "code");
    redirect.searchParams.set("scope", "openid email profile");
    redirect.searchParams.set("state", state);
    const headers = new Headers({ Location: redirect.toString(), "Cache-Control": "no-store" });
    headers.append("Set-Cookie", setCookie("vrt_oauth", state, 600));
    headers.append("Set-Cookie", setCookie("vrt_return", returnTo, 600));
    return new Response(null, { status: 302, headers });
  }

  if (path === "/api/auth/google/callback") {
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const expected = cookieValue(request, "vrt_oauth");
    const returnTo = cookieValue(request, "vrt_return") || "/";
    const safeReturn = returnTo.startsWith("/") && !returnTo.startsWith("//") && !returnTo.includes("\\") ? returnTo : "/";
    if (!nav && !code) return json({ error: "unauthorized" }, 401);
    if (!credsReady(env)) return Response.redirect(`${url.origin}/?auth=unavailable`, 302);
    if (!code || !state || state !== expected) return Response.redirect(`${url.origin}/?auth=failed`, 302);
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return Response.redirect(`${url.origin}/?auth=failed`, 302);
    const tokens = await tokenRes.json();
    if (!tokens.access_token) return Response.redirect(`${url.origin}/?auth=failed`,302);
    const info=await fetch("https://openidconnect.googleapis.com/v1/userinfo",{
      headers:{Authorization:"Bearer "+tokens.access_token}
    });
    const payload=info.ok ? await info.json() : {};
    if(!payload.sub || !payload.email || payload.email_verified!==true)
      return Response.redirect(`${url.origin}/?auth=failed`,302);
    payload.email=payload.email.trim().toLowerCase();
    const googleSub = payload.sub;
    const existing = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(googleSub).first();
    let userId;
    if (existing) {
      userId = existing.id;
      await env.DB.prepare("UPDATE users SET email = ?, name = ?, picture = ? WHERE id = ?")
        .bind(payload.email ?? null, payload.name ?? null, payload.picture ?? null, userId).run();
    } else {
      const ins = await env.DB.prepare(
        "INSERT INTO users (google_sub, email, name, picture, created_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(googleSub, payload.email ?? null, payload.name ?? null, payload.picture ?? null, nowIso()).run();
      userId = ins.meta.last_row_id;
    }
    // A paid order that reached the webhook before this user row existed waits
    // in orders_pending under the buyer's email: attach it to the account now.
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO orders(user_id,product,status,period_end,provider_order_id,buyer_email,amount_usd,created_at) SELECT ?,product,status,period_end,provider_order_id,buyer_email,amount_usd,created_at FROM orders_pending WHERE lower(buyer_email)=? AND provider_order_id IS NOT NULL").bind(userId,payload.email),
      env.DB.prepare("DELETE FROM orders_pending WHERE lower(buyer_email)=? AND EXISTS (SELECT 1 FROM orders WHERE orders.user_id=? AND orders.provider_order_id=orders_pending.provider_order_id)").bind(payload.email,userId)
    ]);
    const sid = crypto.randomUUID();
    const expires = new Date(Date.now() + 30 * 86400000).toISOString();
    await env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)").bind(sid, userId, expires).run();
    const headers = new Headers({ Location: `${url.origin}${safeReturn}`, "Cache-Control": "no-store" });
    headers.append("Set-Cookie", setCookie(SESSION_COOKIE, sid, 30 * 86400));
    headers.append("Set-Cookie", setCookie("vrt_oauth", "", 0));
    headers.append("Set-Cookie", setCookie("vrt_return", "", 0));
    return new Response(null, { status: 302, headers });
  }

  if (path === "/api/auth/me") {
    const user = await userForRequest(request, env);
    // 401 without a session (auth-token-required): the page client only asks
    // /api/auth/me while the session-hint cookie says a session may exist, so
    // a logged-out visit never sees this answer in its console.
    if (!user) {
      return json({ signed_in: false, tier: "free", entitlements: { guided_practice: false, progress_tracking: false, days_remaining: null } }, 401);
    }
    const ent = await entitlementsForUser(env, user.id);
    // plan + subscription are what the header's account area reads; signed_in
    // keeps the older snake_case shape the owner's login fix verified.
    return json({
      signed_in: true,
      signedIn: true,
      user: { name: user.name, email: user.email, picture: user.picture },
      tier: ent.tier,
      plan: ent.tier,
      subscription: ent.renews === true,
      entitlements: ent.entitlements,
    });
  }

  if (path === "/api/auth/logout") {
    const sid = cookieValue(request, SESSION_COOKIE);
    if (sid) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sid).run();
    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    headers.append("Set-Cookie", setCookie(SESSION_COOKIE, "", 0));
    return new Response(JSON.stringify({ signed_in: false }), { status: 200, headers });
  }

  return null;
}

export { userForRequest };
