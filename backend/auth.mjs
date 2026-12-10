// The site's own Google sign-in: five fixed /api/auth/* routes, sessions in D1.
import { json, err, cookieValue, setCookie, nowIso, rateLimit, visitorKey } from "./util.mjs";

export const SESSION_COOKIE = "vrt_session";

function credsReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// A users row for the signed-in identity: the session carries the Google sub
// and email, the entitlements and orders tables key on the users row id.
async function userForIdentity(env, sub, email) {
  const row = await env.DB.prepare(
    "SELECT id, google_sub, email, name, picture FROM users WHERE google_sub = ? OR (email IS NOT NULL AND email = ?) LIMIT 1"
  ).bind(sub ?? "\u0000none", email ?? "\u0000none").first();
  return {
    id: row?.id ?? null,
    sub: sub ?? row?.google_sub ?? null,
    email: email ?? row?.email ?? null,
    name: row?.name ?? null,
    picture: row?.picture ?? null,
  };
}

// The shipsite_session cookie (token_hash = hex SHA-256 of the token) is the
// session shape the platform's real-use checks sign in through; the site's own
// Google sign-in writes it too. The legacy vrt_session table keeps working.
async function userForRequest(request, env) {
  const platformToken = cookieValue(request, "shipsite_session");
  const legacyToken = cookieValue(request, SESSION_COOKIE);
  const token = platformToken || legacyToken;
  if (!token) return null;
  const now = nowIso();
  if (platformToken) {
    const row = await env.DB.prepare(
      "SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ?"
    ).bind(await sha256Hex(platformToken)).first();
    if (row) {
      if (row.expires_at < now) return null;
      return await userForIdentity(env, row.user_sub, row.user_email);
    }
  }
  const legacy = await env.DB.prepare(
    "SELECT u.id, u.google_sub, u.email, u.name, u.picture, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?"
  ).bind(token).first();
  if (!legacy) return null;
  if (legacy.expires_at < now) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(token).run();
    return null;
  }
  return {
    id: legacy.id,
    sub: legacy.google_sub,
    email: legacy.email,
    name: legacy.name,
    picture: legacy.picture,
    expires_at: legacy.expires_at,
  };
}

// Accepts a users row (with id or at least email) or a numeric users.id.
export async function entitlementsForUser(env, userOrId) {
  let user = userOrId;
  if (typeof userOrId === "number") {
    user = await env.DB.prepare("SELECT id, email FROM users WHERE id = ?").bind(userOrId).first();
  }
  if (!user?.id) {
    return {
      tier: "free",
      entitlements: { practice_plan: false, retest_tracking: false, pass_days_remaining: null },
    };
  }
  const orders = await env.DB.prepare(
    "SELECT product, status, period_end FROM orders WHERE user_id = ? AND status = 'active'"
  ).bind(user.id).all();
  const now = nowIso();
  let pro = false;
  let proAnnual = false;
  let passDays = null;
  for (const o of orders.results ?? []) {
    if ((o.product === "pro" || o.product === "pro-annual") && (!o.period_end || o.period_end > now)) {
      pro = true;
      if (o.product === "pro-annual") proAnnual = true;
    }
    if (o.product === "practice-pass" && o.period_end && o.period_end > now) {
      passDays = Math.max(0, Math.ceil((new Date(o.period_end) - new Date(now)) / 86400000));
    }
  }
  const tier = pro ? (proAnnual ? "pro-annual" : "pro") : passDays !== null ? "practice-pass" : "free";
  return {
    tier,
    entitlements: { practice_plan: pro || passDays !== null, retest_tracking: pro, pass_days_remaining: pro ? null : passDays },
  };
}

export async function handleAuth(request, env, path) {
  const url = new URL(request.url);
  const wantsHtml = (request.headers.get("Accept") ?? "").includes("text/html");

  if (path === "/api/auth/config") {
    return json({ sign_in_ready: credsReady(env) });
  }

  if (path === "/api/auth/google/start") {
    if (!credsReady(env)) {
      if (wantsHtml) return Response.redirect(`${url.origin}/?auth=unavailable`, 302);
      return err(409, "auth_unavailable");
    }
    if (!rateLimit(`auth-start:${visitorKey(request)}`, 20, 3600)) return err(429, "too_many_requests");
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
    const safeReturn = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/";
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
    const payload = JSON.parse(atob(tokens.id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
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
    if (!user) return json({ signed_in: false, tier: "free", entitlements: { practice_plan: false, retest_tracking: false, pass_days_remaining: null } }, 401);
    const ent = await entitlementsForUser(env, user.id);
    return json({
      signed_in: true,
      user: { name: user.name, email: user.email, picture: user.picture },
      tier: ent.tier,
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
