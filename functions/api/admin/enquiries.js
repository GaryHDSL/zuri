import { getUsersDb, getLogisticsDb } from "../_db.js";
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
async function adminUser(request, env) {
  if (!getUsersDb(env) || !env.ADMIN_EMAIL) return null;
  const raw = request.headers.get("Cookie") || "", token = raw.split(";").map(x => x.trim()).find(x => x.startsWith("zuri_session="))?.slice(13);
  if (!token) return null;
  const hash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  const user = await getUsersDb(env).prepare("SELECT u.id,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > datetime('now')").bind(hash).first();
  return user && user.email.toLowerCase() === env.ADMIN_EMAIL.trim().toLowerCase() ? user : null;
}
export async function onRequestGet({ request, env }) {
  if (!await adminUser(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const logisticsDb = getLogisticsDb(env);
  if (!logisticsDb) return json({ ok: false, error: "Logistics database is not configured." }, 503);
  const rows = await logisticsDb.prepare("SELECT id,form_type,name,email,phone,company,service,details,source_page,status,created_at FROM enquiries ORDER BY datetime(created_at) DESC LIMIT 250").all();
  return json({ ok: true, enquiries: rows.results || [] });
}
export async function onRequestPatch({ request, env }) {
  if (!await adminUser(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  let body; try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  const id = typeof body.id === "string" ? body.id.slice(0, 80) : "";
  const status = typeof body.status === "string" ? body.status : "";
  if (!id || !["new","in_progress","completed","archived"].includes(status)) return json({ ok: false, error: "Invalid enquiry update." }, 400);
  const logisticsDb = getLogisticsDb(env);
  if (!logisticsDb) return json({ ok: false, error: "Logistics database is not configured." }, 503);
  const result = await logisticsDb.prepare("UPDATE enquiries SET status=? WHERE id=?").bind(status,id).run();
  if (!result.meta?.changes) return json({ ok: false, error: "Enquiry not found." }, 404);
  return json({ ok: true });
}
