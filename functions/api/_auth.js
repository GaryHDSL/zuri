import { getUsersDb } from "./_db.js";

const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");

export async function getSessionUser(request, env) {
  const db = getUsersDb(env);
  if (!db) return null;
  const cookie = request.headers.get("Cookie") || "";
  const token = cookie.split(";").map(part => part.trim()).find(part => part.startsWith("zuri_session="))?.slice(13);
  if (!token) return null;
  const tokenHash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return db.prepare(
    "SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > datetime('now')"
  ).bind(tokenHash).first();
}

export async function isAdmin(request, env) {
  const user = await getSessionUser(request, env);
  return user && env.ADMIN_EMAIL && user.email.toLowerCase() === env.ADMIN_EMAIL.trim().toLowerCase() ? user : null;
}
