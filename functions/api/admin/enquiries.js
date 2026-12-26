import { getLogisticsDb } from "../_db.js";
import { isAdmin } from "../_auth.js";
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export async function onRequestGet({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const logisticsDb = getLogisticsDb(env);
  if (!logisticsDb) return json({ ok: false, error: "Logistics database is not configured." }, 503);
  const rows = await logisticsDb.prepare("SELECT id,form_type,name,email,phone,company,service,details,source_page,status,created_at FROM enquiries ORDER BY datetime(created_at) DESC LIMIT 250").all();
  return json({ ok: true, enquiries: rows.results || [] });
}
export async function onRequestPatch({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  let body; try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  const id = typeof body.id === "string" ? body.id.slice(0, 80) : "";
  const status = typeof body.status === "string" ? body.status : "";
  if (!id || !["new","in_progress","completed","archived"].includes(status)) return json({ ok: false, error: "Invalid enquiry update." }, 400);
  const logisticsDb = getLogisticsDb(env);
  if (!logisticsDb) return json({ ok: false, error: "Logistics database is not configured." }, 503);
  try {
    const result = await logisticsDb.prepare("UPDATE enquiries SET status=? WHERE id=?").bind(status,id).run();
    if (!result.meta?.changes) return json({ ok: false, error: "Enquiry not found or status unchanged." }, 404);
    return json({ ok: true, id, status });
  } catch {
    return json({ ok: false, error: "The enquiry status could not be saved. Please refresh and try again." }, 500);
  }
}
