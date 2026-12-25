import { getUsersDb } from "./_db.js";

const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");

export function getSessionTokens(request) {
  const cookie = request.headers.get("Cookie") || "";
  const tokens = cookie.split(";")
    .map(part => part.trim())
    .filter(part => part.startsWith("zuri_session="))
    .map(part => part.slice("zuri_session=".length))
    .filter(token => /^[A-Za-z0-9_-]{32,128}$/.test(token));
  return [...new Set(tokens)];
}

export async function getSession(request, env) {
  const db = getUsersDb(env);
  if (!db) return null;

  for (const token of getSessionTokens(request)) {
    const tokenHash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
    const user = await db.prepare(
      "SELECT u.id,u.name,u.email,u.account_type,u.status FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > datetime('now')"
    ).bind(tokenHash).first();
    if (user) return { user, token, tokenHash };
  }
  return null;
}

export async function getSessionUser(request, env) {
  const session = await getSession(request, env);
  return session?.user || null;
}

export async function isAdmin(request, env) {
  const user = await getSessionUser(request, env);
  return user && env.ADMIN_EMAIL &&
    user.email.trim().toLowerCase() === env.ADMIN_EMAIL.trim().toLowerCase()
    ? user
    : null;
}
