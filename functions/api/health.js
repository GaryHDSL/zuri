const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

export async function onRequestGet({ env }) {
  if (!env.zuri) return json({ ok: false, error: "Database binding zuri is missing.", administrator_email_configured: Boolean(env.ADMIN_EMAIL?.trim()) }, 503);
  try {
    const result = await env.zuri.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('enquiries','users','sessions','password_reset_tokens')"
    ).all();
    const found = new Set((result.results || []).map(row => row.name));
    const required = ["enquiries","users","sessions","password_reset_tokens"];
    const missing = required.filter(name => !found.has(name));
    if (missing.length) return json({ ok: false, database: "connected", schema: "incomplete", missing }, 503);
    const migration = await env.zuri.prepare(
      "SELECT name FROM d1_migrations WHERE name = '0003_password_recovery.sql'"
    ).first();
    if (!migration) return json({ ok: false, database: "connected", schema: "migration-history-incomplete" }, 503);
    return json({ ok: true, database: "connected", schema: "ready", administrator_email_configured: Boolean(env.ADMIN_EMAIL?.trim()) });
  } catch (error) {
    console.error("Zuri health check failed", error);
    return json({ ok: false, error: "Database schema check failed." }, 503);
  }
}

// Trigger production redeployment after administrator environment correction.
