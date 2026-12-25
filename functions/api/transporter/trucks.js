import { getLogisticsDb } from "../_db.js";
import { getSession } from "../_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (value, max = 300) => typeof value === "string" ? value.trim().slice(0, max) : "";
const allowedOrigin = request => {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
};
async function transporterSession(request, env) {
  const session = await getSession(request, env);
  if (!session || String(session.user.account_type).toLowerCase() !== "transporter") return null;
  return session;
}

export async function onRequestGet({ request, env }) {
  const session = await transporterSession(request, env);
  if (!session) return json({ ok: false, error: "Please sign in with a transporter account." }, 401);
  const db = getLogisticsDb(env);
  if (!db) return json({ ok: false, error: "The logistics database is unavailable." }, 503);
  try {
    const result = await db.prepare(`
      SELECT id, registration_number, truck_type, make, model, year, status, data_json, created_at, updated_at
      FROM trucks
      WHERE json_extract(data_json, '$.transporter_user_id') = ?
      ORDER BY created_at DESC
      LIMIT 200
    `).bind(session.user.id).all();
    const trucks = (result.results || []).map(row => {
      let details = {};
      try { details = JSON.parse(row.data_json || "{}"); } catch {}
      return { id: row.id, registration_number: row.registration_number, truck_type: row.truck_type,
        make: row.make, model: row.model, year: row.year, status: row.status,
        created_at: row.created_at, ...details };
    });
    return json({ ok: true, trucks });
  } catch (error) {
    console.error("Transporter truck list failed", { name: error?.name || "Error" });
    return json({ ok: false, error: "Unable to load your registered trucks." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!allowedOrigin(request)) return json({ ok: false, error: "Invalid request origin." }, 403);
  const session = await transporterSession(request, env);
  if (!session) return json({ ok: false, error: "Please sign in with a transporter account." }, 401);
  const db = getLogisticsDb(env);
  if (!db) return json({ ok: false, error: "The logistics database is unavailable." }, 503);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 16000) return json({ ok: false, error: "Truck registration is too large." }, 413);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid registration details." }, 400); }

  const registration = clean(body.registration, 40).toUpperCase().replace(/\s+/g, "");
  const truckType = clean(body.truck_type, 100);
  const company = clean(body.company, 180);
  const contact = clean(body.contact, 160);
  const email = clean(body.email, 254).toLowerCase();
  const phone = clean(body.phone, 60);
  const capacity = Number(body.capacity_tonnes);
  const driverName = clean(body.driver_name, 160);
  const driverPhone = clean(body.driver_phone, 60);
  const licenceNumber = clean(body.licence_number, 80);
  const licenceClass = clean(body.licence_class, 40);
  const origin = clean(body.origin, 120);
  const destination = clean(body.destination, 160);
  const licenceExpiry = clean(body.licence_expiry, 10);
  const passportExpiry = clean(body.passport_expiry, 10);
  const prdpExpiry = clean(body.prdp_expiry, 10);
  const medicalExpiry = clean(body.medical_expiry, 10);
  const dateValid = value => !value || /^\d{4}-\d{2}-\d{2}$/.test(value);
  const today = new Date().toISOString().slice(0, 10);
  if (!registration || !truckType || !company || !contact || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !phone || !Number.isFinite(capacity) || capacity <= 0 || capacity > 200 ||
      !driverName || !driverPhone || !licenceNumber || !licenceClass || !clean(body.driver_nationality,80) || !clean(body.passport_number,80) || !origin || !destination || body.prdp !== true || body.medical_fitness !== true || body.driver_cross_border_permit !== true || body.vehicle_cross_border_permit !== true || body.roadworthy !== true || !licenceExpiry || licenceExpiry < today || !prdpExpiry || prdpExpiry < today || !passportExpiry || passportExpiry < today || !medicalExpiry || medicalExpiry < today || !dateValid(licenceExpiry) || !dateValid(prdpExpiry) || !dateValid(passportExpiry) || !dateValid(medicalExpiry) || body.declaration !== true) {
    return json({ ok: false, error: "Complete all required transporter, truck, driver, route and declaration fields." }, 422);
  }

  const details = {
    transporter_user_id: session.user.id,
    transporter_name: session.user.name,
    company, contact, email, phone,
    trailer_registration: clean(body.trailer_registration, 100),
    capacity_tonnes: capacity,
    body_type: clean(body.body_type, 100),
    loading_capability: clean(body.loading_capability, 180),
    availability: clean(body.availability, 80),
    available_from: clean(body.available_from, 20),
    driver_name: driverName, driver_phone: driverPhone, licence_number: licenceNumber,
    licence_class: licenceClass, passport_number: clean(body.passport_number, 80),
    driver_nationality: clean(body.driver_nationality, 80), passport_expiry: passportExpiry, licence_expiry: licenceExpiry,
    prdp_expiry: prdpExpiry, medical_expiry: medicalExpiry,
    hazchem_expiry: clean(body.hazchem_expiry, 10),
    vehicle_licence_expiry: clean(body.vehicle_licence_expiry, 10),
    roadworthy_expiry: clean(body.roadworthy_expiry, 10),
    vehicle_permit_expiry: clean(body.vehicle_permit_expiry, 10),
    vehicle_insurance_expiry: clean(body.vehicle_insurance_expiry, 10),
    git_expiry: clean(body.git_expiry, 10), tracker_expiry: clean(body.tracker_expiry, 10),
    operator_permit_expiry: clean(body.operator_permit_expiry, 10),
    cross_border_experience: clean(body.cross_border_experience, 180),
    origin, destination, countries: clean(body.countries, 300),
    compliance: {
      driver_cross_border_permit: body.driver_cross_border_permit === true,
      prdp: body.prdp === true, medical_fitness: body.medical_fitness === true,
      yellow_fever: body.yellow_fever === true, vehicle_cross_border_permit: body.vehicle_cross_border_permit === true,
      operator_permit: body.operator_permit === true, roadworthy: body.roadworthy === true,
      vehicle_insurance: body.vehicle_insurance === true, git_insurance: body.git_insurance === true,
      tracker: body.tracker === true, customs_ready: body.customs_ready === true, hazchem: body.hazchem === true
    },
    notes: clean(body.notes, 3000),
    review_status: "pending_review"
  };
  const status = /currently loaded|unavailable/i.test(details.availability) ? "inactive" : "available";
  try {
    const duplicate = await db.prepare("SELECT id FROM trucks WHERE upper(replace(registration_number, ' ', '')) = ? LIMIT 1").bind(registration).first();
    if (duplicate) return json({ ok: false, error: "This truck registration is already recorded. Contact Zuri if you need to update its details." }, 409);
    const id = crypto.randomUUID();
    await db.prepare(`
      INSERT INTO trucks (id, company_id, registration_number, truck_type, status, data_json)
      VALUES (?, NULL, ?, ?, ?, ?)
    `).bind(id, registration, truckType, status, JSON.stringify(details)).run();
    return json({ ok: true, message: "Truck registration saved and submitted for Zuri review.", truck: {
      id, registration_number: registration, truck_type: truckType, status, review_status: "pending_review",
      company, driver_name: driverName, origin, destination, created_at: new Date().toISOString()
    } }, 201);
  } catch (error) {
    console.error("Transporter truck registration failed", { name: error?.name || "Error" });
    return json({ ok: false, error: "We could not save the truck registration. Please try again." }, 500);
  }
}
