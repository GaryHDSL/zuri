import { getLogisticsDb } from "../_db.js";

const countries = {
  Angola: ["angola", "luanda"],
  Botswana: ["botswana", "gaborone", "francistown"],
  Comoros: ["comoros", "moroni"],
  "Democratic Republic of the Congo": ["democratic republic of the congo", "drc", "dr congo", "congo-kinshasa", "kinshasa", "lubumbashi", "kolwezi", "goma"],
  Eswatini: ["eswatini", "swaziland", "mbabane", "manzini"],
  Lesotho: ["lesotho", "maseru"],
  Madagascar: ["madagascar", "antananarivo", "toamasina"],
  Malawi: ["malawi", "lilongwe", "blantyre"],
  Mauritius: ["mauritius", "port louis"],
  Mozambique: ["mozambique", "maputo", "beira", "nacala"],
  Namibia: ["namibia", "windhoek", "walvis bay"],
  Seychelles: ["seychelles", "victoria"],
  "South Africa": ["south africa", "rsa", "johannesburg", "durban", "cape town", "pretoria", "gqeberha", "richards bay", "east london", "polokwane", "bloemfontein"],
  Tanzania: ["tanzania", "united republic of tanzania", "dar es salaam", "dodoma"],
  Zambia: ["zambia", "lusaka", "kitwe", "ndola", "solwezi"],
  Zimbabwe: ["zimbabwe", "harare", "bulawayo", "mutare"]
};

const minerals = new Set(["copper", "cobalt", "lithium", "gold", "nickel", "tin", "zinc", "tantalum", "tungsten", "other"]);
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "public, max-age=45, stale-while-revalidate=90"
  }
});

function matchCountry(destination) {
  const text = String(destination || "").toLowerCase();
  for (const [country, aliases] of Object.entries(countries)) {
    if (aliases.some(alias => text.includes(alias))) return country;
  }
  return null;
}

export async function onRequestGet({ request, env }) {
  const db = getLogisticsDb(env);
  if (!db) return json({ ok: false, error: "SADC buyer demand is temporarily unavailable." }, 503);

  const url = new URL(request.url);
  const selectedCountry = url.searchParams.get("country") || "";
  const selectedMineral = (url.searchParams.get("mineral") || "").toLowerCase();
  if (selectedCountry && !Object.hasOwn(countries, selectedCountry)) {
    return json({ ok: false, error: "Choose a valid SADC country." }, 422);
  }
  if (selectedMineral && !minerals.has(selectedMineral)) {
    return json({ ok: false, error: "Choose a valid product or mineral." }, 422);
  }

  try {
    const result = await db.prepare(
      "SELECT id, payload_json, created_at FROM enquiries WHERE form_type = 'sourcing' AND status IN ('new', 'in_progress') ORDER BY created_at DESC LIMIT 250"
    ).all();

    const demands = (result.results || []).flatMap(row => {
      let payload = {};
      try { payload = JSON.parse(row.payload_json || "{}"); } catch { return []; }
      if (payload.public_demand_opt_in !== true) return [];
      if (String(payload.role || "").toLowerCase() !== "buyer") return [];

      const mineral = String(payload.mineral || "").trim();
      const mineralKey = mineral.toLowerCase();
      if (!mineral || (selectedMineral && mineralKey !== selectedMineral)) return [];
      const country = matchCountry(payload.destination);
      if (!country || (selectedCountry && country !== selectedCountry)) return [];

      return [{
        id: row.id,
        title: mineral + " required",
        mineral,
        quantity: String(payload.quantity || "Quantity to be confirmed").slice(0, 100),
        destination_country: country,
        destination: String(payload.destination || country).slice(0, 160),
        origin: String(payload.origin || "").slice(0, 120),
        grade: String(payload.grade || "").slice(0, 180),
        posted_at: row.created_at
      }];
    });

    return json({
      ok: true,
      count: demands.length,
      countries: Object.keys(countries),
      minerals: [...minerals],
      demands,
      updated_at: new Date().toISOString()
    });
  } catch (error) {
    console.error("SADC public demand query failed", { name: error?.name || "Error" });
    return json({ ok: false, error: "Unable to load public buyer demand right now." }, 500);
  }
}
