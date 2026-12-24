import { getUsersDb } from "../_db.js";
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
export async function onRequestGet({ request, env }) {
  if (!getUsersDb(env)) return json({ ok: false, error: "Database is not configured." }, 503);
  const raw = request.headers.get("Cookie") || "", token = raw.split(";").map(x => x.trim()).find(x => x.startsWith("zuri_session="))?.slice(13);
  if (!token) return json({ ok: false, user: null }, 401);
  const hash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  const user = await getUsersDb(env).prepare("SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > datetime('now')").bind(hash).first();
  if (!user) return json({ ok: false, user: null }, 401);
  return json({ ok: true, user: { ...user, is_admin: !!env.ADMIN_EMAIL && user.email === env.ADMIN_EMAIL.trim().toLowerCase() } });
}
