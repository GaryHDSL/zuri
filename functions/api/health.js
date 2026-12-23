import { getDb } from "./_db.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

export async function onRequestGet({ env }) {
  if (!env?.HYPERDRIVE?.connectionString) {
    return json({ ok: false, database: "not_configured", engine: "postgresql", error: "Hyperdrive binding HYPERDRIVE is missing." }, 503);
  }
  const started = Date.now();
  try {
    const db = getDb(env);
    const [identity] = await db.query("SELECT current_database() AS database, current_user AS role, version() AS version, now() AS checked_at");
    const tableResult = await db.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'"
    );
    const found = new Set(tableResult.map(row => row.table_name));
    const required = ["users", "sessions", "password_reset_tokens", "enquiries"];
    const missing = required.filter(name => !found.has(name));
    const result = {
      ok: missing.length === 0,
      database: identity.database,
      engine: "postgresql",
      schema: missing.length ? "incomplete" : "ready",
      ...(missing.length ? { missing } : { tables: required }),
      role: identity.role,
      latency_ms: Date.now() - started,
      administrator_email_configured: Boolean(env.ADMIN_EMAIL?.trim()),
      admin_setup_token_configured: Boolean(env.ADMIN_SETUP_TOKEN?.trim()),
      password_recovery_email_configured: Boolean(env.RESEND_API_KEY?.trim())
    };
    return json(result, missing.length ? 503 : 200);
  } catch (error) {
    console.error("Zuri PostgreSQL health check failed", { name: error?.name || "Error", message: error?.message || String(error) });
    return json({ ok: false, database: "error", engine: "postgresql", latency_ms: Date.now() - started, error: "Hyperdrive could not query the PostgreSQL database." }, 503);
  }
}
