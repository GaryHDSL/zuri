import { getLogisticsDb } from "../_db.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  if (!(request.headers.get("content-type") || "").includes("application/json")) return json({ ok: false, error: "Send JSON." }, 415);
  const db = getLogisticsDb(env);
  if (!db) return json({ ok: false, error: "Partner network is temporarily unavailable." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  if (clean(body.website_trap, 200)) return json({ ok: true, message: "Registration received." }, 201);
  const company = clean(body.company_name, 180);
  const country = clean(body.country, 100);
  const email = clean(body.email, 254).toLowerCase();
  const permission = body.contact_permission === true;
  if (!company || !country || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !permission) {
    return json({ ok: false, error: "Company, country, valid email and contact permission are required." }, 400);
  }
  const duplicate = await db.prepare("SELECT id FROM partner_prospects WHERE lower(email)=? AND source_type='registered' LIMIT 1").bind(email).first();
  if (duplicate) return json({ ok: true, message: "Your company is already registered for review." }, 200);
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO partner_prospects
    (id,company_name,country,contact_name,email,phone,website,services,routes,capacity,source_type,permission_basis,contact_permission,public_listing_opt_in,opt_out_token,status)
    VALUES (?,?,?,?,?,?,?,?,?,?,'registered','Submitted partner registration with contact permission',1,?,?, 'pending')`)
    .bind(id,company,country,clean(body.contact_name,160),email,clean(body.phone,60),clean(body.company_website,300),
      clean(body.services,1000),clean(body.routes,1000),clean(body.capacity,500),body.public_listing_opt_in === true ? 1 : 0,crypto.randomUUID())
    .run();
  return json({ ok: true, message: "Thank you. Your company profile has been submitted for review." }, 201);
}
