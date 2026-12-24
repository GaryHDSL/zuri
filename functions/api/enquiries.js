import { getLogisticsDb } from "./_db.js";
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

const clean = (value, max = 2000) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function onRequestPost({ request, env }) {
  if (!getLogisticsDb(env)) return json({ ok: false, error: "Database is not configured." }, 503);

  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return json({ ok: false, error: "Invalid request origin." }, 403);
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json({ ok: false, error: "Send the enquiry as JSON." }, 415);
  }

  const length = Number(request.headers.get("content-length") || 0);
  if (length > 12000) return json({ ok: false, error: "Enquiry is too large." }, 413);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  if (clean(body.website, 200)) {
    return json({ ok: true, message: "Enquiry received." }, 201);
  }

  const formType = clean(body.form_type, 20);
  if (!["contact", "sourcing"].includes(formType)) {
    return json({ ok: false, error: "Unsupported enquiry type." }, 400);
  }

  const name = clean(body.name, 160);
  const email = clean(body.email, 254).toLowerCase();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ ok: false, error: "Please provide your name and a valid email address." }, 400);
  }

  const phone = clean(body.phone, 60);
  const company = clean(body.company, 180);
  const service = clean(body.service || body.mineral, 180);
  const details = clean(body.details || body.message, 5000);
  const sourcePage = clean(body.source_page, 180);
  const payload = {};
  for (const key of ["role", "mineral", "quantity", "origin", "destination", "grade", "subject", "location"]) {
    const value = clean(body[key], 500);
    if (value) payload[key] = value;
  }

  try {
    await getLogisticsDb(env).prepare(
      "INSERT INTO enquiries (id, form_type, name, email, phone, company, service, details, payload_json, source_page) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(
      crypto.randomUUID(), formType, name, email, phone, company, service,
      details, JSON.stringify(payload), sourcePage
    ).run();

    return json({ ok: true, message: "Your enquiry has been saved securely." }, 201);
  } catch {
    return json({ ok: false, error: "We could not save your enquiry. Please try again." }, 500);
  }
}
