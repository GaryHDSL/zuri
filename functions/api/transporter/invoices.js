import { getSessionUser } from "../_auth.js";
import { getLogisticsDb, getFinanceDb } from "../_db.js";

export const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
export const clean = (value, max = 240) => typeof value === "string" ? value.trim().slice(0, max) : "";
export function originIsValid(request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}
export async function transporterFor(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return { response: json({ ok: false, error: "Sign in required." }, 401) };
  if (user.account_type !== "transporter" || user.status === "suspended") {
    return { response: json({ ok: false, error: "An active transporter account is required." }, 403) };
  }
  return { user };
}
export async function readPayload(request) {
  try { return await request.json(); }
  catch { return null; }
}
export function calculate(payload) {
  const clientName = clean(payload.client_name, 160);
  const clientEmail = clean(payload.client_email, 254).toLowerCase();
  const currency = clean(payload.currency || "ZAR", 3).toUpperCase();
  const tax = Number(payload.tax ?? 0);
  if (clientName.length < 2 || (clientEmail && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(clientEmail)) ||
      !/^(ZAR|USD|EUR|GBP)$/.test(currency) || !Number.isFinite(tax) || tax < 0 || tax > 1000000000 ||
      !Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 100) return null;
  const items = [];
  let subtotal = 0;
  for (const raw of payload.items) {
    const description = clean(raw?.description, 500);
    const quantity = Number(raw?.quantity);
    const unitPrice = Number(raw?.unit_price);
    if (!description || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1000000 ||
        !Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 100000000) return null;
    const lineTotal = Math.round(quantity * unitPrice * 100) / 100;
    subtotal += lineTotal;
    items.push({ description, quantity, unit_price: Math.round(unitPrice * 100) / 100, line_total: lineTotal });
  }
  subtotal = Math.round(subtotal * 100) / 100;
  return { client_name: clientName, client_email: clientEmail || null, currency, tax: Math.round(tax * 100) / 100,
    subtotal, total: Math.round((subtotal + tax) * 100) / 100, items, notes: clean(payload.notes, 5000) || null };
}
export function number(prefix) {
  return prefix + "-" + new Date().toISOString().slice(0,10).replaceAll("-","") + "-" + crypto.randomUUID().slice(0,8).toUpperCase();
}
export { getLogisticsDb, getFinanceDb };

export async function onRequestGet({ request, env }) {
  const auth = await transporterFor(request, env);
  if (auth.response) return auth.response;
  const db = getFinanceDb(env);
  if (!db) return json({ ok: false, error: "Finance database is not configured." }, 503);
  try {
    const result = await db.prepare("SELECT id,invoice_number,currency,subtotal,tax,total,status,due_at,created_at,data_json FROM invoices WHERE json_extract(data_json,'$.transporter_id')=? ORDER BY datetime(created_at) DESC LIMIT 200")
      .bind(auth.user.id).all();
    const invoices = (result.results || []).map(row => {
      let data = {}; try { data = JSON.parse(row.data_json || "{}"); } catch {}
      return { id: row.id, invoice_number: row.invoice_number, currency: row.currency, subtotal: row.subtotal,
        tax: row.tax, total: row.total, status: row.status, due_date: row.due_at,
        client_name: data.client_name || "", client_email: data.client_email || null,
        items: data.items || [], created_at: row.created_at, notes: data.notes || null };
    });
    return json({ ok: true, invoices });
  } catch (error) {
    console.error("Transporter invoices list failed", error);
    return json({ ok: false, error: "Could not load invoices. Please check the finance database schema." }, 500);
  }
}
export async function onRequestPost({ request, env }) {
  if (!originIsValid(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  const auth = await transporterFor(request, env);
  if (auth.response) return auth.response;
  const db = getFinanceDb(env);
  if (!db) return json({ ok: false, error: "Finance database is not configured." }, 503);
  const payload = await readPayload(request);
  if (!payload) return json({ ok: false, error: "Invalid JSON body." }, 400);
  const document = calculate(payload);
  if (!document) return json({ ok: false, error: "Enter a valid client, currency, tax amount and at least one valid line item." }, 422);
  const dueDate = clean(payload.due_date, 10);
  if (dueDate && !/^\\d{4}-\\d{2}-\\d{2}$/.test(dueDate)) return json({ ok: false, error: "Enter a valid invoice due date." }, 422);
  const id = crypto.randomUUID(), invoiceNumber = number("INV");
  const metadata = { ...document, transporter_id: auth.user.id };
  try {
    await db.prepare("INSERT INTO invoices (id,invoice_number,company_id,customer_name,currency,subtotal,tax,total,status,issued_at,due_at,data_json) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)")
      .bind(id, invoiceNumber, document.client_name, document.currency, document.subtotal, document.tax,
        document.total, new Date().toISOString(), dueDate || null, JSON.stringify(metadata)).run();
    return json({ ok: true, invoice: { id, invoice_number: invoiceNumber, ...document, due_date: dueDate || null, status: "draft" } }, 201);
  } catch (error) {
    console.error("Transporter invoice create failed", error);
    return json({ ok: false, error: "Could not create invoice. Please try again." }, 500);
  }
}
