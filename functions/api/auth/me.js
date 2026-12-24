import { getUsersDb } from "../_db.js";

const AUTH_VERSION = "2026-12-24-admin-session-check-v2";
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");

function json(data, status = 200) {
  return new Response(JSON.stringify({ auth_version: AUTH_VERSION, ...data }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, no-cache, must-revalidate",
      "pragma": "no-cache",
      "x-zuri-auth-check": AUTH_VERSION
    }
  });
}

export async function onRequestGet({ request, env }) {
  const db = getUsersDb(env);
  if (!db) return json({ ok: false, user: null, reason: "database_unavailable", cookie_present: false }, 503);

  const raw = request.headers.get("Cookie") || "";
  const token = raw.split(";")
    .map(value => value.trim())
    .find(value => value.startsWith("zuri_session="))
    ?.slice("zuri_session=".length);

  if (!token) {
    return json({ ok: false, user: null, reason: "session_cookie_missing", cookie_present: false }, 401);
  }

  const hash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  const user = await db.prepare(
    "SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > datetime('now')"
  ).bind(hash).first();

  if (!user) {
    return json({ ok: false, user: null, reason: "session_not_found_or_expired", cookie_present: true }, 401);
  }

  const adminEmail = typeof env.ADMIN_EMAIL === "string" ? env.ADMIN_EMAIL.trim().toLowerCase() : "";
  const isAdmin = !!adminEmail && user.email.trim().toLowerCase() === adminEmail;

  return json({
    ok: true,
    user: { ...user, is_admin: isAdmin },
    cookie_present: true
  });
}
