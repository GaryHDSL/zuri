import { getFinanceDb } from "./_db.js";
import { isAdmin } from "./_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 240) => typeof value === "string" ? value.trim().slice(0, max) : "";
const amount = value => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;

export async function onRequestGet({ request, env }) {
  const admin = await isAdmin(request, env);
  if (!admin) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const db = getFinanceDb(env);
  if (!db) return json({ ok: false, error: "Finance database is not configured." }, 503);
  const rows = await db.prepare("SELECT * FROM invoices ORDER BY datetime(created_at) DESC LIMIT 250").all();
  return json({ ok: true, invoices: rows.results || [] });
}

export async function onRequestPost({ request, env }) {
  const admin = await isAdmin(request, env);
  if (!admin) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getFinanceDb(env);
  if (!db) return json({ ok: false, error: "Finance database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const customer = clean(body.customer_name, 180);
  const subtotal = amount(body.subtotal), tax = amount(body.tax ?? 0);
  const currency = clean(body.currency || "ZAR", 3).toUpperCase();
  if (!customer || subtotal === null || tax === null || !/^[A-Z]{3}$/.test(currency)) {
    return json({ ok: false, error: "Provide customer_name, non-negative subtotal and tax, and a valid currency." }, 400);
  }
  const id = crypto.randomUUID();
  const invoiceNumber = clean(body.invoice_number, 80) || "ZURI-" + new Date().toISOString().slice(0,10).replaceAll("-","") + "-" + crypto.randomUUID().slice(0,8).toUpperCase();
  const total = Math.round((subtotal + tax) * 100) / 100;
  const status = ["draft","sent","overdue","paid","cancelled"].includes(body.status) ? body.status : "draft";
  try {
    await db.prepare("INSERT INTO invoices (id,invoice_number,company_id,customer_name,currency,subtotal,tax,total,status,issued_at,due_at,data_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id, invoiceNumber, clean(body.company_id,80) || null, customer, currency, subtotal, tax, total, status,
        clean(body.issued_at,40) || null, clean(body.due_at,40) || null, JSON.stringify(body.data && typeof body.data === "object" ? body.data : {})).run();
    const invoice = await db.prepare("SELECT * FROM invoices WHERE id=?").bind(id).first();
    return json({ ok: true, invoice }, 201);
  } catch (error) {
    if (String(error).toLowerCase().includes("unique")) return json({ ok: false, error: "Invoice number already exists." }, 409);
    console.error("Invoice create failed", error);
    return json({ ok: false, error: "Could not create invoice." }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getFinanceDb(env);
  if (!db) return json({ ok: false, error: "Finance database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const id = clean(body.id, 80);
  const status = clean(body.status, 20);
  if (!id || !["draft", "sent", "overdue", "paid", "cancelled"].includes(status)) {
    return json({ ok: false, error: "Provide a valid invoice id and status." }, 400);
  }
  try {
    const result = await db.prepare("UPDATE invoices SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status, id).run();
    if (!result.meta?.changes) return json({ ok: false, error: "Invoice not found." }, 404);
    const invoice = await db.prepare("SELECT * FROM invoices WHERE id=?").bind(id).first();
    return json({ ok: true, invoice });
  } catch (error) {
    console.error("Invoice status update failed", error);
    return json({ ok: false, error: "Could not update invoice status." }, 500);
  }
}
