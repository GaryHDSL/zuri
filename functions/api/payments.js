import { getFinanceDb } from "./_db.js";
import { isAdmin } from "./_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 240) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function onRequestGet({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const db = getFinanceDb(env);
  if (!db) return json({ ok: false, error: "Finance database is not configured." }, 503);
  const rows = await db.prepare("SELECT * FROM payments ORDER BY datetime(created_at) DESC LIMIT 250").all();
  return json({ ok: true, payments: rows.results || [] });
}

export async function onRequestPost({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getFinanceDb(env);
  if (!db) return json({ ok: false, error: "Finance database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid JSON body." }, 400); }
  const amount = Number(body.amount);
  const currency = clean(body.currency || "ZAR", 3).toUpperCase();
  if (!Number.isFinite(amount) || amount <= 0 || !/^[A-Z]{3}$/.test(currency)) {
    return json({ ok: false, error: "Provide a positive amount and valid currency." }, 400);
  }
  const invoiceId = clean(body.invoice_id, 80);
  if (invoiceId && !await db.prepare("SELECT id FROM invoices WHERE id=?").bind(invoiceId).first()) {
    return json({ ok: false, error: "Invoice not found." }, 404);
  }
  const id = crypto.randomUUID();
  await db.prepare("INSERT INTO payments (id,invoice_id,amount,currency,payment_method,reference,status,paid_at,data_json) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(id, invoiceId || null, amount, currency, clean(body.payment_method,80) || null,
      clean(body.reference,160) || null, ["pending","completed","failed","refunded"].includes(body.status) ? body.status : "pending",
      clean(body.paid_at,40) || null, JSON.stringify(body.data && typeof body.data === "object" ? body.data : {})).run();
  const payment = await db.prepare("SELECT * FROM payments WHERE id=?").bind(id).first();
  return json({ ok: true, payment }, 201);
}
