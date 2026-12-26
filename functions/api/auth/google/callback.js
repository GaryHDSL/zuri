import { getUsersDb } from "../../_db.js";
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
async function digest(value) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 210000 }, key, 256));
}
function redirect(request, error) {
  const url = new URL("/account", request.url);
  if (error) url.searchParams.set("google_error", error);
  return new Response(null, { status: 302, headers: { location: url.toString(), "cache-control": "no-store" } });
}
function cookieValue(request, name) {
  return (request.headers.get("Cookie") || "").split(";").map(v => v.trim()).find(v => v.startsWith(name + "="))?.slice(name.length + 1) || "";
}
export async function onRequestGet({ request, env }) {
  const clearOAuth = "zuri_google_oauth=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth/google; Max-Age=0";
  const fail = code => {
    const response = redirect(request, code);
    response.headers.append("set-cookie", "zuri_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
    response.headers.append("set-cookie", clearOAuth);
    return response;
  };
  if (!getUsersDb(env)) {
    console.error("Zuri Google OAuth callback unavailable: zuri_users binding is missing");
    return fail("google_database_binding_missing");
  }
  if (!env.GOOGLE_CLIENT_ID) return fail("google_client_id_missing");
  if (!env.GOOGLE_CLIENT_SECRET) return fail("google_client_secret_missing");

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const saved = cookieValue(request, "zuri_google_oauth");
  const [savedState, verifier] = saved.split(".");
  if (url.searchParams.has("error")) return fail("google_denied");
  if (!code || !returnedState || !savedState || !verifier) return fail("callback_parameters_missing");
  if (returnedState !== savedState) return fail("state_mismatch");

  const redirectUri = new URL("/api/auth/google/callback", url.origin).toString();
  let stage = "token_exchange";
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "accept": "application/json" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: verifier
      })
    });
    if (!tokenResponse.ok) {
      const providerError = await tokenResponse.json().catch(() => ({}));
      console.error("Zuri Google OAuth token exchange rejected", { status: tokenResponse.status, error: providerError.error || "unknown" });
      return fail("token_exchange_failed");
    }
    const tokenData = await tokenResponse.json();
    if (!tokenData.access_token) return fail("token_missing");

    stage = "google_profile";
    const profileResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { authorization: "Bearer " + tokenData.access_token, accept: "application/json" }
    });
    if (!profileResponse.ok) {
      console.error("Zuri Google profile request rejected", { status: profileResponse.status });
      return fail("google_profile_failed");
    }
    const profile = await profileResponse.json();
    const email = typeof profile.email === "string" ? profile.email.trim().toLowerCase() : "";
    const name = typeof profile.name === "string" ? profile.name.trim().slice(0, 120) : "";
    const googleId = typeof profile.sub === "string" ? profile.sub : "";
    if (profile.email_verified !== true || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !googleId || name.length < 2) return fail("unverified");

    const db = getUsersDb(env);
    stage = "database_google_id_lookup";
    let user = await db.prepare("SELECT id,name,email,google_id,account_type,status FROM users WHERE google_id=?").bind(googleId).first();
    if (!user) {
      stage = "database_email_lookup";
      // The users.email column is declared COLLATE NOCASE and has a unique index.
      // Use the same direct indexed lookup as the password-login endpoint.
      user = await db.prepare(
        "SELECT id,name,email,google_id,account_type,status FROM users WHERE email = ? LIMIT 1"
      ).bind(email).first();
      if (user && user.google_id && user.google_id !== googleId) return fail("account_exists");
    }

    const sessionToken = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const sessionHash = await digest(sessionToken);
    if (user) {
      stage = "database_link_existing_account";
      await db.batch([
        db.prepare("UPDATE users SET google_id=COALESCE(google_id,?) WHERE id=?").bind(googleId, user.id),
        db.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,datetime('now','+7 days'))").bind(sessionHash, user.id)
      ]);
    } else {
      const id = crypto.randomUUID();
      const salt = b64url(crypto.getRandomValues(new Uint8Array(24)));
      const randomPassword = b64url(crypto.getRandomValues(new Uint8Array(48)));
      stage = "password_hash";
      const hash = await passwordHash(randomPassword, salt);
      stage = "database_create_account_and_session";
      await db.batch([
        db.prepare("INSERT INTO users (id,name,email,password_hash,password_salt,google_id) VALUES (?,?,?,?,?,?)").bind(id,name,email,hash,salt,googleId),
        db.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,datetime('now','+7 days'))").bind(sessionHash,id)
      ]);
    }

    const host = url.hostname;
    const cookieDomain = host === "zurilogisticsgroup.co.za" || host.endsWith(".zurilogisticsgroup.co.za") ? "; Domain=.zurilogisticsgroup.co.za" : "";
    const response = new Response(null, {
      status: 302,
      headers: {
        location: new URL(env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase()
          ? "/admin.html"
          : user?.account_type === "transporter" ? "/transporter-documents.html" : "/marketplace.html", url.origin).toString(),
        "cache-control": "no-store",
        "set-cookie": `zuri_session=${sessionToken}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800${cookieDomain}`
      }
    });
    response.headers.append("set-cookie", clearOAuth);
    return response;
  } catch (error) {
    console.error("Zuri Google sign-in failed", {
      stage,
      name: error?.name || "Error",
      message: error?.message || String(error)
    });
    return fail(stage.startsWith("database_") ? stage + "_failed" : "oauth_processing_failed");
  }
}
