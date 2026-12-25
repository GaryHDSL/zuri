import { getUsersDb } from "../_db.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, no-cache, must-revalidate",
    "pragma": "no-cache"
  }
});
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");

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
    iterations: 210000
  }, key, 256));
}

export async function onRequestPost({ request, env }) {
  const db = getUsersDb(env);
  if (!db) return json({ ok: false, error: "Account database is unavailable." }, 503);

  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return json({ ok: false, error: "Invalid request origin." }, 403);
  }

  const cookieHeader = request.headers.get("Cookie") || "";
  const token = cookieHeader.split(";").map(part => part.trim())
    .find(part => part.startsWith("zuri_session="))?.slice("zuri_session=".length);
  if (!token) return json({ ok: false, error: "Please sign in before changing your password." }, 401);

  const tokenHash = await digest(token);
  const user = await db.prepare(
    "SELECT u.id,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > datetime('now')"
  ).bind(tokenHash).first();
  if (!user) return json({ ok: false, error: "Your sign-in session has expired. Sign in again." }, 401);

  let body;
  try { body = await request.json(); } catch {
    return json({ ok: false, error: "Invalid request." }, 400);
  }
  const password = typeof body?.password === "string" ? body.password : "";
  const confirmation = typeof body?.confirmation === "string" ? body.confirmation : "";
  if (password.length < 12 || password.length > 200) {
    return json({ ok: false, error: "Choose a password between 12 and 200 characters." }, 400);
  }
  if (password !== confirmation) {
    return json({ ok: false, error: "The passwords do not match." }, 400);
  }

  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await passwordHash(password, salt);
  await db.prepare("UPDATE users SET password_hash=?,password_salt=? WHERE id=?")
    .bind(hash, salt, user.id).run();

  // Keep this verified session active, and revoke other sessions for the same account.
  await db.prepare("DELETE FROM sessions WHERE user_id=? AND token_hash<>?")
    .bind(user.id, tokenHash).run();

  return json({
    ok: true,
    message: "Your password has been updated. You can now use it for email sign-in."
  });
}
