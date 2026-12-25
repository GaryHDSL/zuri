import { getUsersDb, getLogisticsDb, getFinanceDb, getDocumentsDb, getNotificationsDb } from "./_db.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

const modules = [
  ["users", getUsersDb, ["users", "sessions", "password_reset_tokens"]],
  ["logistics", getLogisticsDb, ["enquiries", "companies", "trucks", "drivers", "loads", "bookings", "quotations", "partner_prospects", "partner_outreach"]],
  ["finance", getFinanceDb, ["invoices", "payments"]],
  ["documents", getDocumentsDb, ["documents"]],
  ["notifications", getNotificationsDb, ["messages", "notifications"]]
];

export async function onRequestGet({ env }) {
  const results = {};
  let healthy = true;

  for (const [name, getter, required] of modules) {
    const db = getter(env);
    if (!db) {
      healthy = false;
      results[name] = { connected: false, schema: "missing_binding" };
      continue;
    }
    try {
      const rows = await db.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
      ).all();
      const found = new Set((rows.results || []).map(row => row.name));
      const missing = required.filter(table => !found.has(table));
      await db.prepare("SELECT 1 AS ok").first();
      results[name] = {
        connected: true,
        schema: missing.length ? "incomplete" : "ready",
        tables: required,
        ...(missing.length ? { missing } : {})
      };
      if (missing.length) healthy = false;
    } catch (error) {
      healthy = false;
      console.error("Zuri module health check failed", {
        module: name, name: error?.name || "Error", message: error?.message || String(error)
      });
      results[name] = { connected: false, schema: "query_error" };
    }
  }

  return json({
    ok: healthy,
    database: healthy ? "connected" : "degraded",
    engine: "cloudflare-d1",
    modules: results,
    administrator_email_configured: Boolean(env.ADMIN_EMAIL?.trim()),
    password_recovery_email_configured: Boolean(env.RESEND_API_KEY?.trim())
  }, healthy ? 200 : 503);
}
