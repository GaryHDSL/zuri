import { getNotificationsDb, getUsersDb } from "./_db.js";
import { getSessionUser, isAdmin } from "./_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 2000) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function onRequestGet({ request, env }) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ ok: false, error: "Sign-in required." }, 401);
  const db = getNotificationsDb(env);
  if (!db) return json({ ok: false, error: "Notifications database is not configured." }, 503);
  const rows = await db.prepare("SELECT * FROM notifications WHERE user_id=? ORDER BY datetime(created_at) DESC LIMIT 100").bind(user.id).all();
  return json({ ok: true, notifications: rows.results || [] });
}

export async function onRequestPost({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getNotificationsDb(env);
  if (!db) return json({ ok: false, error: "Notifications database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const userId = clean(body.user_id,80), title = clean(body.title,180), message = clean(body.body,2000);
  if (!userId || !title || !message) return json({ ok: false, error: "user_id, title and body are required." }, 400);
  const usersDb = getUsersDb(env);
  if (!usersDb) return json({ ok: false, error: "Users database is not configured." }, 503);
  const exists = await usersDb.prepare("SELECT id FROM users WHERE id=?").bind(userId).first();
  if (!exists) return json({ ok: false, error: "User not found." }, 404);
  const id = crypto.randomUUID();
  await db.prepare("INSERT INTO notifications (id,user_id,type,title,body,data_json) VALUES (?,?,?,?,?,?)")
    .bind(id,userId,clean(body.type,80) || "general",title,message,JSON.stringify(body.data && typeof body.data === "object" ? body.data : {})).run();
  return json({ ok: true, notification: await db.prepare("SELECT * FROM notifications WHERE id=?").bind(id).first() }, 201);
}

export async function onRequestPatch({ request, env }) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ ok: false, error: "Sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getNotificationsDb(env);
  if (!db) return json({ ok: false, error: "Notifications database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const id = clean(body.id,80);
  if (!id) return json({ ok: false, error: "Notification id is required." }, 400);
  const result = await db.prepare("UPDATE notifications SET read_at=datetime('now') WHERE id=? AND user_id=?").bind(id,user.id).run();
  if (!result.meta?.changes) return json({ ok: false, error: "Notification not found." }, 404);
  return json({ ok: true });
}
