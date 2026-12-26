import { getDocumentsDb } from "./_db.js";
import { getSessionUser, isAdmin } from "./_auth.js";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/csv"
]);
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 240) => typeof value === "string" ? value.trim().slice(0, max) : "";
const safeDispositionName = value => encodeURIComponent(value).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());

async function requireContext(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return { response: json({ ok: false, error: "Sign-in required." }, 401) };
  const db = getDocumentsDb(env);
  if (!db) return { response: json({ ok: false, error: "Documents database is not configured." }, 503) };
  if (!env.DOCUMENTS_BUCKET) return { response: json({ ok: false, error: "Secure document storage is not configured." }, 503) };
  const admin = await isAdmin(request, env);
  return { user, admin: Boolean(admin), db, bucket: env.DOCUMENTS_BUCKET };
}

export async function onRequestGet({ request, env }) {
  const context = await requireContext(request, env);
  if (context.response) return context.response;
  const { user, admin, db, bucket } = context;
  const url = new URL(request.url);
  const downloadId = clean(url.searchParams.get("download"), 80);

  if (downloadId) {
    const document = await db.prepare("SELECT id,user_id,file_name,storage_key,mime_type,size_bytes,status FROM documents WHERE id=?").bind(downloadId).first();
    if (!document) return json({ ok: false, error: "Document not found." }, 404);
    if (!admin && document.user_id !== user.id) return json({ ok: false, error: "You are not allowed to access this document." }, 403);
    if (!document.storage_key) return json({ ok: false, error: "This record has no stored file." }, 404);
    const object = await bucket.get(document.storage_key);
    if (!object) return json({ ok: false, error: "The stored file could not be found." }, 404);
    return new Response(object.body, {
      headers: {
        "content-type": document.mime_type || "application/octet-stream",
        "content-length": String(object.size),
        "content-disposition": "attachment; filename*=UTF-8''" + safeDispositionName(document.file_name),
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff"
      }
    });
  }

  const result = admin
    ? await db.prepare("SELECT id,owner_type,owner_id,user_id,document_type,file_name,mime_type,size_bytes,status,created_at FROM documents ORDER BY datetime(created_at) DESC LIMIT 250").all()
    : await db.prepare("SELECT id,owner_type,owner_id,user_id,document_type,file_name,mime_type,size_bytes,status,created_at FROM documents WHERE user_id=? ORDER BY datetime(created_at) DESC LIMIT 250").bind(user.id).all();
  return json({ ok: true, documents: result.results || [], storage: "r2" });
}

export async function onRequestPost({ request, env }) {
  const context = await requireContext(request, env);
  if (context.response) return context.response;
  const { user, db, bucket } = context;
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("multipart/form-data")) {
    return json({ ok: false, error: "Upload the document using a multipart form." }, 415);
  }

  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: "Could not read the uploaded file." }, 400); }
  const file = form.get("file");
  if (!file || typeof file.stream !== "function" || typeof file.size !== "number") {
    return json({ ok: false, error: "Choose a document to upload." }, 400);
  }
  if (file.size < 1 || file.size > MAX_FILE_BYTES) {
    return json({ ok: false, error: "Files must be between 1 byte and 20 MB." }, 413);
  }
  const mimeType = clean(file.type, 120).toLowerCase();
  if (!ALLOWED_TYPES.has(mimeType)) {
    return json({ ok: false, error: "Allowed files: PDF, JPG, PNG, WebP, Word, Excel, CSV and TXT." }, 415);
  }

  const fileName = clean(file.name, 255).replace(/[\\/\u0000-\u001f]/g, "_");
  if (!fileName) return json({ ok: false, error: "The file name is invalid." }, 400);
  const id = crypto.randomUUID();
  const key = "private/" + user.id + "/" + id;
  const documentType = clean(form.get("document_type"), 80) || "general";
  const ownerType = clean(form.get("owner_type"), 40) || null;
  const ownerId = clean(form.get("owner_id"), 80) || null;
  let data = {};
  try {
    const raw = form.get("data_json");
    if (typeof raw === "string" && raw) data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) data = {};
  } catch { return json({ ok: false, error: "Additional document details must be valid JSON." }, 400); }

  try {
    await bucket.put(key, file.stream(), {
      httpMetadata: { contentType: mimeType },
      customMetadata: { documentId: id, userId: user.id }
    });
    await db.prepare("INSERT INTO documents (id,owner_type,owner_id,user_id,document_type,file_name,storage_key,mime_type,size_bytes,status,data_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id, ownerType, ownerId, user.id, documentType, fileName, key, mimeType, file.size, "uploaded", JSON.stringify(data)).run();
    const document = await db.prepare("SELECT id,owner_type,owner_id,user_id,document_type,file_name,mime_type,size_bytes,status,created_at FROM documents WHERE id=?").bind(id).first();
    return json({ ok: true, document, storage: "r2", message: "Document uploaded securely." }, 201);
  } catch (error) {
    try { await bucket.delete(key); } catch {}
    console.error("Document upload failed", error);
    return json({ ok: false, error: "The document could not be saved. Please try again." }, 500);
  }
}
