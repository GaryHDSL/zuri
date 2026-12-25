import { getUsersDb } from "../_db.js";

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers
  }
});
const clean = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "";
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
const cookie = (token, maxAge, request) => {
  const host = new URL(request.url).hostname;
  const domain = host === "zurilogisticsgroup.co.za" || host.endsWith(".zurilogisticsgroup.co.za")
    ? "; Domain=.zurilogisticsgroup.co.za" : "";
  return `zuri_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}${domain}`;
};

async function digest(token) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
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
  let requestId = "unavailable";
  let stage = "initialization";

  try {
    requestId = crypto.randomUUID();

    stage = "database_binding";
    const db = getUsersDb(env);
    if (!db) return json({ ok: false, error: "Database is not configured.", reference: requestId }, 503);

    stage = "request_origin";
    const origin = request.headers.get("Origin");
    if (origin && origin !== new URL(request.url).origin) {
      return json({ ok: false, error: "Invalid request origin.", reference: requestId }, 403);
    }

    stage = "request_body";
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "Invalid request.", reference: requestId }, 400);
    }

    const name = clean(body.name, 120);
    const email = clean(body.email, 254).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    const accountType = ["client", "transporter"].includes(body.account_type) ? body.account_type : "";
    const accountStatus = accountType === "transporter" ? "pending_review" : "active";

    stage = "input_validation";
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !accountType || password.length < 12 || password.length > 200) {
      return json({
        ok: false,
        error: "Choose Client or Transporter, enter your name and a valid email, and use a password of at least 12 characters.",
        reference: requestId
      }, 400);
    }

    if (env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase()) {
      return json({ ok: false, error: "This email is reserved for administrator setup.", reference: requestId }, 403);
    }

    stage = "password_hash";
    const id = crypto.randomUUID();
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await passwordHash(password, salt);

    stage = "session_token";
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const tokenHash = await digest(token);

    stage = "database_insert";
    try {
      await db.batch([
        db.prepare("INSERT INTO users (id,name,email,password_hash,password_salt,account_type,status) VALUES (?,?,?,?,?,?,?)")
          .bind(id, name, email, hash, salt, accountType, accountStatus),
        db.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,datetime('now','+7 days'))")
          .bind(tokenHash, id)
      ]);
    } catch (error) {
      const message = String(error || "");
      if (message.toLowerCase().includes("unique")) {
        return json({
          ok: false,
          error: "An account with this email already exists. Please sign in.",
          reference: requestId
        }, 409);
      }
      throw error;
    }

    stage = "response";
    const response = json({
      ok: true,
      user: {
        id,
        name,
        email,
        account_type: accountType,
        status: accountStatus,
        dashboard_url: accountType === "transporter" ? "/public/transporter-documents.html" : "/dashboard.html",
        is_admin: !!env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase()
      }
    }, 201);
    response.headers.append("set-cookie", "zuri_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
    response.headers.append("set-cookie", cookie(token, 604800, request));
    return response;
  } catch (error) {
    console.error("Zuri account registration failed", {
      requestId,
      stage,
      name: error?.name || "Error",
      message: error?.message || String(error)
    });
    return json({
      ok: false,
      error: "Account service error. Please try again.",
      reference: requestId,
      stage
    }, 500);
  }
}
