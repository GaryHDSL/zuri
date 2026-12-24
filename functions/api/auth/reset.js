import { getUsersDb } from "../_db.js";
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
async function digest(value) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256));
}
export async function onRequestPost({ request, env }) {
  if (!getUsersDb(env)) return json({ ok: false, error: "Password reset is temporarily unavailable." }, 503);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  let body; try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  const token = typeof body.token === "string" ? body.token.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^[a-f0-9]{64}$/i.test(token)) return json({ ok: false, error: "This reset link is invalid or has expired. Request a new one." }, 400);
  if (password.length < 12 || password.length > 200) return json({ ok: false, error: "Choose a password between 12 and 200 characters." }, 400);
  const tokenHash = await digest(token);
  const record = await getUsersDb(env).prepare("SELECT id,user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')").bind(tokenHash).first();
  if (!record) return json({ ok: false, error: "This reset link is invalid or has expired. Request a new one." }, 400);
  const claimed = await getUsersDb(env).prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL AND expires_at > datetime('now')").bind(record.id).run();
  if (!claimed.meta || claimed.meta.changes !== 1) return json({ ok: false, error: "This reset link has already been used or has expired. Request a new one." }, 400);
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await passwordHash(password, salt);
  await getUsersDb(env).prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?").bind(hash,salt,record.user_id).run();
  await getUsersDb(env).prepare("DELETE FROM sessions WHERE user_id = ?").bind(record.user_id).run();
  return json({ ok: true, message: "Your password has been reset. Please sign in again." }, 200, { "set-cookie": "zuri_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" });
}
