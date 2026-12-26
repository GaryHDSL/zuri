import { getLogisticsDb } from "./_db.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=60, stale-while-revalidate=120"
  }
});

export async function onRequestGet({ env }) {
  const db = getLogisticsDb(env);
  if (!db) return json({ ok: false, error: "Marketplace is temporarily unavailable." }, 503);
  try {
    const [truckRows, loadRows] = await Promise.all([
      db.prepare("SELECT id, truck_type, make, model, year, status, data_json, created_at FROM trucks WHERE status='available' ORDER BY datetime(created_at) DESC LIMIT 200").all(),
      db.prepare("SELECT id, reference, origin, destination, cargo_description, status, pickup_at, delivery_at, data_json, created_at FROM loads WHERE status='available' ORDER BY datetime(created_at) DESC LIMIT 200").all()
    ]);
    const trucks = (truckRows.results || []).flatMap(row => {
      let d = {};
      try { d = JSON.parse(row.data_json || "{}"); } catch {}
      if (d.review_status !== "approved" || d.public_listing !== true || /currently loaded|unavailable/i.test(d.availability || "")) return [];
      return [{
        id: row.id,
        type: row.truck_type || "",
        make: row.make || "",
        model: row.model || "",
        year: row.year || null,
        capacity_tonnes: Number(d.capacity_tonnes) || null,
        body_type: d.body_type || "",
        loading_capability: d.loading_capability || "",
        availability: d.availability || "Available",
        available_from: d.available_from || "",
        origin: d.origin || "",
        destination: d.destination || "",
        countries: d.countries || "",
        created_at: row.created_at
      }];
    });
    const loads = (loadRows.results || []).flatMap(row => {
      let d = {};
      try { d = JSON.parse(row.data_json || "{}"); } catch {}
      if (d.review_status !== "approved" || d.public_listing !== true) return [];
      return [{
        id: row.id,
        reference: row.reference || "",
        origin: row.origin || "",
        destination: row.destination || "",
        cargo_type: d.cargo_type || "",
        cargo_description: row.cargo_description || "",
        quantity: d.quantity || "",
        weight_tonnes: Number(d.weight_tonnes) || null,
        truck_type: d.truck_type || "",
        pickup_at: row.pickup_at || "",
        delivery_at: row.delivery_at || "",
        countries: d.countries || "",
        created_at: row.created_at
      }];
    });
    return json({ ok: true, trucks, loads, updated_at: new Date().toISOString() });
  } catch (error) {
    console.error("Public marketplace load failed", { name: error?.name || "Error" });
    return json({ ok: false, error: "Unable to load marketplace listings right now." }, 500);
  }
}
