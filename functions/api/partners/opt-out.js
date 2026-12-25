import { getLogisticsDb } from "../_db.js";
export async function onRequestGet({ request, env }) {
  const token = new URL(request.url).searchParams.get("token") || "";
  if (!/^[0-9a-f-]{36}$/i.test(token)) return new Response("Invalid opt-out link.", { status: 400 });
  const db = getLogisticsDb(env);
  if (!db) return new Response("Service unavailable.", { status: 503 });
  const result = await db.prepare("UPDATE partner_prospects SET contact_permission=0,status='opted_out',updated_at=CURRENT_TIMESTAMP WHERE opt_out_token=?")
    .bind(token).run();
  if (!result.meta?.changes) return new Response("This opt-out link is invalid or has already been used.", { status: 404 });
  return new Response("<!doctype html><html><meta charset=utf-8><title>Preferences updated</title><body style='font:16px Arial;max-width:620px;margin:60px auto;padding:20px'><h1>You're opted out</h1><p>Zuri Logistics Group will not send further partner outreach to this address.</p></body></html>", {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
  });
}
