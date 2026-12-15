const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

export async function onRequestGet({ env }) {
  if (!env.zuri) return json({ ok: false, error: "Database binding zuri is missing." }, 503);
  try {
    const result = await env.zuri.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'enquiries'"
    ).first();
    if (!result) return json({ ok: false, database: "connected", schema: "missing" }, 503);
    return json({ ok: true, database: "connected", schema: "ready" });
  } catch {
    return json({ ok: false, error: "Database check failed." }, 503);
  }
}
