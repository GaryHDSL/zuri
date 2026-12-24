import { getUsersDb } from "../_db.js";
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers
  }
});

const clean = (value, maxLength) =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

const hex = bytes =>
  [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");

async function digest(value) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  return hex(await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt: new TextEncoder().encode(salt),
    iterations: 100000
  }, key, 256));
}

export async function onRequestPost({ request, env }) {
  if (!getUsersDb(env) || !env.ADMIN_EMAIL) {
    return json({
      ok: false,
      error: "Administrator setup is not configured. Database or administrator email is missing."
    }, 503);
  }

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

  if (!env.ADMIN_SETUP_TOKEN || clean(body.setup_token, 256) !== env.ADMIN_SETUP_TOKEN) {
    return json({ ok: false, error: "Invalid setup key." }, 403);
  }

  const name = clean(body.name, 120);
  const password = typeof body.password === "string" ? body.password : "";
  const email = env.ADMIN_EMAIL.trim().toLowerCase();

  if (name.length < 2 || password.length < 12 || password.length > 200) {
    return json({
      ok: false,
      error: "Enter your name and a password of at least 12 characters."
    }, 400);
  }

  const requestId = crypto.randomUUID();

  try {
    const existing = await getUsersDb(env)
      .prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE")
      .bind(email)
      .first();

    if (existing) {
      return json({
        ok: false,
        error: "Administrator account already exists. Sign in instead."
      }, 409);
    }

    const userId = crypto.randomUUID();
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const passwordHashValue = await passwordHash(password, salt);
    const sessionToken = hex(crypto.getRandomValues(new Uint8Array(32)));
    const sessionHash = await digest(sessionToken);

    await getUsersDb(env).batch([
      getUsersDb(env).prepare(
        "INSERT INTO users (id, name, email, password_hash, password_salt) VALUES (?, ?, ?, ?, ?)"
      ).bind(userId, name, email, passwordHashValue, salt),
      getUsersDb(env).prepare(
        "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+7 days'))"
      ).bind(sessionHash, userId)
    ]);

    return json({
      ok: true,
      user: { id: userId, name, email, is_admin: true }
    }, 201, {
      "set-cookie": `zuri_session=${sessionToken}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`
    });
  } catch (error) {
    console.error("Zuri admin bootstrap failed", {
      requestId,
      name: error?.name || "Error",
      message: error?.message || String(error)
    });

    return json({
      ok: false,
      error: "Administrator account could not be created.",
      reference: requestId
    }, 500);
  }
}
