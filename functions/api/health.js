import { getDb } from "./_db.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  }
});

export async function onRequestGet({ env }) {
  const db = getDb(env);
  if (!db) {
    return json({
      ok: false,
      database: "not_configured",
      engine: "cloudflare-d1",
      error: "D1 binding zuri is missing.",
      administrator_email_configured: Boolean(env.ADMIN_EMAIL?.trim()),
      password_recovery_email_configured: Boolean(env.RESEND_API_KEY?.trim())
    }, 503);
  }

  try {
    const result = await db.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('enquiries','users','sessions','password_reset_tokens')"
    ).all();

    const found = new Set((result.results || []).map(row => row.name));
    const required = ["enquiries", "users", "sessions", "password_reset_tokens"];
    const missing = required.filter(name => !found.has(name));

    if (missing.length) {
      return json({
        ok: false,
        database: "connected",
        engine: "cloudflare-d1",
        schema: "incomplete",
        missing,
        administrator_email_configured: Boolean(env.ADMIN_EMAIL?.trim()),
      password_recovery_email_configured: Boolean(env.RESEND_API_KEY?.trim())
      }, 503);
    }

    await db.prepare("SELECT 1 AS ok").first();

    return json({
      ok: true,
      database: "connected",
      engine: "cloudflare-d1",
      schema: "ready",
      tables: required,
      administrator_email_configured: Boolean(env.ADMIN_EMAIL?.trim()),
      password_recovery_email_configured: Boolean(env.RESEND_API_KEY?.trim())
    });
  } catch (error) {
    console.error("Zuri D1 health check failed", {
      name: error?.name || "Error",
      message: error?.message || String(error)
    });
    return json({
      ok: false,
      database: "error",
      engine: "cloudflare-d1",
      error: "D1 database query failed."
    }, 503);
  }
}
