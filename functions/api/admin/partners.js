import { getLogisticsDb } from "../_db.js";
import { isAdmin } from "../_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 1000) => typeof value === "string" ? value.trim().slice(0, max) : "";
const emailOk = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export async function onRequestGet({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const db = getLogisticsDb(env);
  if (!db) return json({ ok: false, error: "Partner database is unavailable." }, 503);
  const partners = await db.prepare(`SELECT p.*,
    (SELECT COUNT(*) FROM partner_outreach o WHERE o.partner_id=p.id) AS outreach_count,
    (SELECT MAX(sent_at) FROM partner_outreach o WHERE o.partner_id=p.id) AS last_contacted
    FROM partner_prospects p ORDER BY datetime(p.created_at) DESC LIMIT 500`).all();
  const outreach = await db.prepare("SELECT id,partner_id,subject,status,sent_at FROM partner_outreach ORDER BY datetime(sent_at) DESC LIMIT 100").all();
  return json({ ok: true, partners: partners.results || [], outreach: outreach.results || [] });
}

export async function onRequestPost({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getLogisticsDb(env);
  if (!db) return json({ ok: false, error: "Partner database is unavailable." }, 503);
  let body; try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  const company = clean(body.company_name,180), country = clean(body.country,100), email = clean(body.email,254).toLowerCase();
  const sourceUrl = clean(body.source_url,500), basis = clean(body.permission_basis,500);
  if (!company || !country || !emailOk(email) || !sourceUrl || !/^https:\/\//i.test(sourceUrl) || !basis || body.contact_permission !== true) {
    return json({ ok: false, error: "Company, country, valid email, HTTPS source URL, documented contact basis and permission confirmation are required." }, 400);
  }
  const existing = await db.prepare("SELECT id FROM partner_prospects WHERE lower(email)=? AND status!='opted_out' LIMIT 1").bind(email).first();
  if (existing) return json({ ok: false, error: "This email address is already in the partner network." }, 409);
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO partner_prospects
    (id,company_name,country,contact_name,email,phone,website,services,routes,capacity,source_type,source_url,permission_basis,contact_permission,public_listing_opt_in,opt_out_token,status)
    VALUES (?,?,?,?,?,?,?,?,?,?,'external',?,?,1,0,?,'approved')`)
    .bind(id,company,country,clean(body.contact_name,160),email,clean(body.phone,60),clean(body.website,300),
      clean(body.services,1000),clean(body.routes,1000),clean(body.capacity,500),sourceUrl,basis,crypto.randomUUID()).run();
  return json({ ok: true, id, message: "External company added. It is eligible for a reviewed invitation." }, 201);
}

export async function onRequestPatch({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getLogisticsDb(env);
  if (!db) return json({ ok: false, error: "Partner database is unavailable." }, 503);
  let body; try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  const id = clean(body.id,80), action = clean(body.action,30);
  if (!id) return json({ ok: false, error: "Partner id is required." }, 400);
  const partner = await db.prepare("SELECT * FROM partner_prospects WHERE id=?").bind(id).first();
  if (!partner) return json({ ok: false, error: "Partner not found." }, 404);
  if (action === "approve") {
    await db.prepare("UPDATE partner_prospects SET status='approved',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status!='opted_out'").bind(id).run();
    return json({ ok: true, message: "Partner approved." });
  }
  if (action !== "send") return json({ ok: false, error: "Unsupported action." }, 400);
  if (!partner.contact_permission || partner.status === "opted_out") return json({ ok: false, error: "This contact has not authorised outreach or has opted out." }, 403);
  if (partner.status !== "approved") return json({ ok: false, error: "Approve this partner record before sending an invitation." }, 409);
  if (partner.source_type === "external" && (!partner.source_url || !partner.permission_basis)) return json({ ok: false, error: "External contact source and permission basis must be recorded." }, 403);
  const recent = await db.prepare("SELECT sent_at FROM partner_outreach WHERE partner_id=? ORDER BY datetime(sent_at) DESC LIMIT 1").bind(id).first();
  if (recent && Date.now() - Date.parse(recent.sent_at + "Z") < 14 * 86400000) return json({ ok: false, error: "A request was sent recently. Wait 14 days before another invitation." }, 429);
  if (!env.RESEND_API_KEY) return json({ ok: false, error: "Email is not configured. Add RESEND_API_KEY in Cloudflare Pages secrets." }, 503);
  const from = clean(env.ZURI_OUTREACH_FROM_EMAIL,254) || "Zuri Logistics Group <sales@zurilogisticsgroup.co.za>";
  const subject = "SADC logistics partnership enquiry | Zuri Logistics Group";
  const textBody = [
    "Hello " + (partner.contact_name || partner.company_name) + ",",
    "",
    "Zuri Logistics Group is building a business-to-business logistics partner network across Southern Africa. We would like to explore whether your company is interested in receiving relevant transport, fleet, mining or logistics coordination enquiries.",
    "",
    "Company: " + partner.company_name,
    "Country: " + partner.country,
    "Services: " + (partner.services || "To be confirmed"),
    "Potential routes: " + (partner.routes || "To be discussed"),
    "",
    "If this is relevant, reply to this email and tell us which routes and services you support. No work is guaranteed; every opportunity is checked for suitability and availability.",
    "",
    "Regards,",
    "Zuri Logistics Group",
    "sales@zurilogisticsgroup.co.za",
    "",
    "To stop further partner outreach, use this link: https://zurilogisticsgroup.co.za/api/partners/opt-out?token=" + partner.opt_out_token
  ].join("\n");
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [partner.email], subject, text: textBody, reply_to: "sales@zurilogisticsgroup.co.za" })
  });
  const result = await sent.json().catch(() => ({}));
  if (!sent.ok) {
    console.error("Partner outreach email failed", { status: sent.status, message: result.message || "Resend error" });
    return json({ ok: false, error: "The email provider rejected the request. Check sender-domain verification and email configuration." }, 502);
  }
  await db.prepare("INSERT INTO partner_outreach (id,partner_id,subject,body,channel,status,provider_id) VALUES (?,?,?,?,'email','sent',?)")
    .bind(crypto.randomUUID(),id,subject,textBody,clean(result.id,180)).run();
  return json({ ok: true, message: "Partner invitation sent.", provider_id: result.id || null });
}
