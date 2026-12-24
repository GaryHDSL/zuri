import { getNotificationsDb, getUsersDb } from "./_db.js";
import { getSessionUser } from "./_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 2000) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function onRequestGet({ request, env }) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ ok: false, error: "Sign-in required." }, 401);
  const db = getNotificationsDb(env);
  if (!db) return json({ ok: false, error: "Messaging database is not configured." }, 503);
  const rows = await db.prepare("SELECT * FROM messages WHERE sender_user_id=? OR recipient_user_id=? ORDER BY datetime(created_at) DESC LIMIT 100")
    .bind(user.id,user.id).all();
  return json({ ok: true, messages: rows.results || [] });
}

export async function onRequestPost({ request, env }) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ ok: false, error: "Sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getNotificationsDb(env), users = getUsersDb(env);
  if (!db || !users) return json({ ok: false, error: "Messaging database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const recipient = clean(body.recipient_user_id,80), message = clean(body.body,4000);
  if (!recipient || !message) return json({ ok: false, error: "recipient_user_id and body are required." }, 400);
  if (recipient === user.id) return json({ ok: false, error: "You cannot message yourself." }, 400);
  if (!await users.prepare("SELECT id FROM users WHERE id=?").bind(recipient).first()) return json({ ok: false, error: "Recipient not found." }, 404);
  const id = crypto.randomUUID();
  await db.prepare("INSERT INTO messages (id,sender_user_id,recipient_user_id,subject,body,status,data_json) VALUES (?,?,?,?,?,?,?)")
    .bind(id,user.id,recipient,clean(body.subject,180) || null,message,"unread",JSON.stringify(body.data && typeof body.data === "object" ? body.data : {})).run();
  return json({ ok: true, message: await db.prepare("SELECT * FROM messages WHERE id=?").bind(id).first() }, 201);
}
