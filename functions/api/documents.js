import { getDocumentsDb } from "./_db.js";
import { getSessionUser, isAdmin } from "./_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 240) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function onRequestGet({ request, env }) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ ok: false, error: "Sign-in required." }, 401);
  const db = getDocumentsDb(env);
  if (!db) return json({ ok: false, error: "Documents database is not configured." }, 503);
  const admin = await isAdmin(request, env);
  const result = admin
    ? await db.prepare("SELECT * FROM documents ORDER BY datetime(created_at) DESC LIMIT 250").all()
    : await db.prepare("SELECT * FROM documents WHERE user_id=? ORDER BY datetime(created_at) DESC LIMIT 250").bind(user.id).all();
  return json({ ok: true, documents: result.results || [], storage: "metadata_only" });
}

export async function onRequestPost({ request, env }) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ ok: false, error: "Sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getDocumentsDb(env);
  if (!db) return json({ ok: false, error: "Documents database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const fileName = clean(body.file_name, 255);
  const size = Number(body.size_bytes);
  if (!fileName || !Number.isSafeInteger(size) || size < 0) {
    return json({ ok: false, error: "Provide file_name and a non-negative size_bytes value." }, 400);
  }
  const id = crypto.randomUUID();
  await db.prepare("INSERT INTO documents (id,owner_type,owner_id,user_id,document_type,file_name,storage_key,mime_type,size_bytes,status,data_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, clean(body.owner_type,40) || null, clean(body.owner_id,80) || null, user.id,
      clean(body.document_type,80) || null, fileName, null, clean(body.mime_type,120) || null, size,
      "pending_upload", JSON.stringify(body.data && typeof body.data === "object" ? body.data : {})).run();
  const document = await db.prepare("SELECT * FROM documents WHERE id=?").bind(id).first();
  return json({ ok: true, document, storage: "metadata_only", message: "Metadata saved. File-byte upload requires an R2 storage binding, which is not currently configured." }, 201);
}
