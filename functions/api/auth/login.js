import { getUsersDb } from "../_db.js";
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const clean = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "";
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
async function digest(token) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
}
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt: new TextEncoder().encode(salt),
    iterations: 100000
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
      .prepare("SELECT id,name,email,password_hash,password_salt FROM users WHERE email = ? COLLATE NOCASE")
      .bind(email)
      .first();

    if (!user || !user.password_salt || !user.password_hash ||
        await passwordHash(password, user.password_salt) !== user.password_hash) {
      return json({ ok: false, error: "Email or password is incorrect." }, 401);
    }

    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const tokenHash = await digest(token);

    await getUsersDb(env)
      .prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,datetime('now','+7 days'))")
      .bind(tokenHash, user.id)
      .run();

    const host = new URL(request.url).hostname;
    const cookieDomain = host === "zurilogisticsgroup.co.za" || host.endsWith(".zurilogisticsgroup.co.za") ? "; Domain=.zurilogisticsgroup.co.za" : "";

    return json({
      ok: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        is_admin: !!env.ADMIN_EMAIL && user.email === env.ADMIN_EMAIL.trim().toLowerCase()
      }
    }, 200, {
      "set-cookie": `zuri_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800${cookieDomain}`
    });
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
