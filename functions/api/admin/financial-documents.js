import { getLogisticsDb, getFinanceDb } from "../_db.js";
import { isAdmin } from "../_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

export async function onRequestGet({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const logistics = getLogisticsDb(env);
  const finance = getFinanceDb(env);
  if (!logistics || !finance) return json({
    ok: false,
    error: "The logistics or finance database binding is not configured.",
    available: { logistics: Boolean(logistics), finance: Boolean(finance) }
  }, 503);

  try {
    const [quotationRows, invoiceRows] = await Promise.all([
      logistics.prepare("SELECT id,company_id,reference,status,currency,total_amount,data_json,created_at,updated_at FROM quotations ORDER BY datetime(created_at) DESC LIMIT 250").all(),
      finance.prepare("SELECT id,invoice_number,company_id,customer_name,currency,subtotal,tax,total,status,issued_at,due_at,created_at,updated_at FROM invoices ORDER BY datetime(created_at) DESC LIMIT 250").all()
    ]);
    return json({
      ok: true,
      quotations: quotationRows.results || [],
      invoices: invoiceRows.results || []
    });
  } catch (error) {
    console.error("Admin financial documents query failed", error);
    return json({ ok: false, error: "Could not load quotations and invoices. Check that the logistics quotations and finance invoices tables are installed." }, 500);
  }
}
