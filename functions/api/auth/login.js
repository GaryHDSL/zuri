import { getUsersDb } from "../_db.js";
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const clean = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "";
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
async function digest(token) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
}
async function passwordHash(password, salt, iterations = 210000) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt: new TextEncoder().encode(salt),
    iterations
  }, key, 256));
}

export async function onRequestPost({ request, env }) {
  const requestId = crypto.randomUUID();

  try {
    if (!getUsersDb(env)) return json({ ok: false, error: "Database is not configured." }, 503);

    const origin = request.headers.get("Origin");
    if (origin && origin !== new URL(request.url).origin) {
      return json({ ok: false, error: "Invalid request origin." }, 403);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "Invalid request." }, 400);
    }

    const email = clean(body.email, 254).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) {
      return json({ ok: false, error: "Email and password are required." }, 400);
    }

    const user = await getUsersDb(env)
      .prepare("SELECT id,name,email,password_hash,password_salt,account_type,status FROM users WHERE email = ? COLLATE NOCASE")
      .bind(email)
      .first();

    if (!user || !user.password_salt || !user.password_hash) {
      return json({ ok: false, error: "Email or password is incorrect." }, 401);
    }

    // Existing Zuri accounts were created by two versions of the auth service:
    // Pages used 100,000 iterations, while the earlier Worker used 210,000.
    // Accept both so valid existing passwords continue to work.
    const hash100k = await passwordHash(password, user.password_salt, 100000);
    let verifiedIterations = hash100k === user.password_hash ? 100000 : 0;
    if (!verifiedIterations) {
      const hash210k = await passwordHash(password, user.password_salt, 210000);
      if (hash210k === user.password_hash) verifiedIterations = 210000;
    }
    if (!verifiedIterations) {
      return json({ ok: false, error: "Email or password is incorrect." }, 401);
    }

    // Upgrade 100k hashes to the preferred 210k format after a successful
    // verification. This never changes the user's password.
    if (verifiedIterations !== 210000) {
      const upgradedSalt = hex(crypto.getRandomValues(new Uint8Array(16)));
      const upgradedHash = await passwordHash(password, upgradedSalt, 210000);
      await getUsersDb(env)
        .prepare("UPDATE users SET password_hash=?, password_salt=? WHERE id=?")
        .bind(upgradedHash, upgradedSalt, user.id)
        .run();
    }

    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const tokenHash = await digest(token);

    await getUsersDb(env)
      .prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,datetime('now','+7 days'))")
      .bind(tokenHash, user.id)
      .run();

    const host = new URL(request.url).hostname;
    const cookieDomain = host === "zurilogisticsgroup.co.za" || host.endsWith(".zurilogisticsgroup.co.za") ? "; Domain=.zurilogisticsgroup.co.za" : "";

    const response = json({
      ok: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        account_type: user.account_type || "client",
        status: user.status || "active",
        dashboard_url: user.account_type === "transporter" ? "/transporter-documents.html" : "/marketplace.html",
        is_admin: !!env.ADMIN_EMAIL && user.email.trim().toLowerCase() === env.ADMIN_EMAIL.trim().toLowerCase()
      }
    });
    // Remove any legacy host-only cookie, then issue one shared-domain cookie.
    response.headers.append("set-cookie", "zuri_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
    response.headers.append("set-cookie", `zuri_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800${cookieDomain}`);
    return response;
  } catch (error) {
    console.error("Zuri login failed", {
      requestId,
      name: error?.name || "Error",
      message: error?.message || String(error)
    });
    return json({
      ok: false,
      error: "Login service error. Please try again.",
      reference: requestId
    }, 500);
  }
}
