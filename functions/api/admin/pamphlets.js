import { getDb } from "../_db.js";
import { isAdmin } from "../_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const clean = (v, max = 12000) => String(v ?? "").trim().slice(0, max);
const makeId = () => crypto.randomUUID();

async function guard(request, env) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  const db = getDb(env);
  return db || json({ ok: false, error: "Marketing database is not configured." }, 503);
}

async function ensureTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS marketing_pamphlets (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Corporate profile',
    audience TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  const count = await db.prepare("SELECT COUNT(*) AS total FROM marketing_pamphlets").first();
  if (!Number(count?.total || 0)) {
    const id = makeId();
    const body = `ZURI LOGISTICS GROUP
CONTAINER LOGISTICS | MINING LOGISTICS | LOGISTICS CONTROL TOWER

CONNECTING CARGO, TRUCKS AND BUSINESS ACROSS SADC

Zuri Logistics Group supports businesses with coordinated transport and logistics solutions across Southern Africa. We work with clients, transport partners, farms, mines and logistics operators to connect cargo requirements with suitable transport capacity.

OUR SERVICE PILLARS
• Container and road logistics — movement planning and transport coordination.
• Mining and industrial logistics — support for mining cargo, equipment and industrial supply chains.
• Agricultural logistics — transport coordination for farm inputs, produce and related cargo.
• Fleet and load sourcing — matching suitable truck capacity with available loads, subject to route, vehicle and schedule confirmation.
• Logistics control tower — communication, coordination and operational visibility across the movement.

REGIONAL REACH
Cross-border and SADC transport coordination, with requirements assessed route by route. Vehicle availability, permits, cargo suitability and delivery schedules are confirmed for each assignment.

LET'S DISCUSS YOUR NEXT MOVEMENT
Share your collection point, delivery destination, cargo description, preferred dates and truck type. Our team will review the requirement and respond with the next steps.

ZURI LOGISTICS GROUP
Website: https://zurilogisticsgroup.co.za
Email: sales@zurilogisticsgroup.co.za
WhatsApp: +27 63 836 6355

A practical logistics partner for connected regional trade.`;
    await db.prepare("INSERT INTO marketing_pamphlets (id,title,category,audience,summary,body,status) VALUES (?,?,?,?,?,?, 'draft')")
      .bind(id, "Zuri Logistics Group — SADC Business Overview", "Corporate profile", "Farms, mines, mining contractors and logistics companies across SADC", "Introductory company pamphlet covering Zuri's logistics service pillars and regional coordination.", body).run();
  }

  const farming = await db.prepare("SELECT id FROM marketing_pamphlets WHERE title=? LIMIT 1")
    .bind("Sell Your Farming Products Across SADC with Zuri").first();
  const farmingEmail = await db.prepare("SELECT id FROM marketing_pamphlets WHERE title=? LIMIT 1")
    .bind("Farming Email Campaign — Sell Your Products Across SADC").first();
  if (!farmingEmail) {
    const id = makeId();
    const body = `SUBJECT: Sell Your Farming Products Across SADC with Zuri Logistics Group

Dear Farmer / Agricultural Business,

Are you looking for more customers and better market access for your agricultural products?

Zuri Logistics Group is expanding its agricultural marketplace to connect farmers, producers, buyers and logistics providers across Southern Africa.

You can promote products such as:
• Maize, wheat and other grains
• Fresh fruit and vegetables
• Potatoes and other farm produce
• Seeds, seedlings and animal feed
• Livestock and approved livestock products

WHY CONNECT WITH ZURI?
• Reach potential buyers across SADC.
• Promote your available agricultural products.
• Connect with transport and logistics services.
• Grow your business beyond your local market.

Register or explore our marketplace:
https://zurilogisticsgroup.co.za

ZURI LOGISTICS GROUP
Email: sales@zurilogisticsgroup.co.za
WhatsApp: +27 63 836 6355

CONTAINER LOGISTICS | MINING LOGISTICS | LOGISTICS CONTROL TOWER

Unsubscribe: [Insert a working unsubscribe link or approved opt-out instructions before sending.]

INTERNAL SENDING NOTE:
Draft only. Send only to recipients with a documented lawful basis for electronic direct marketing. Verify recipient permissions, sender details and unsubscribe handling before any distribution.`;
    await db.prepare("INSERT INTO marketing_pamphlets (id,title,category,audience,summary,body,status) VALUES (?,?,?,?,?,?, 'draft')")
      .bind(id, "Farming Email Campaign — Sell Your Products Across SADC", "Email Campaign – Agriculture", "Farmers, agricultural producers, cooperatives and farming suppliers across SADC", "Unsent email campaign draft promoting Zuri's farming-products marketplace. Requires verified recipient permissions and working unsubscribe handling before sending.", body).run();
  }

  if (!farming) {
    const id = makeId();
    const body = `SELL YOUR FARMING PRODUCTS ACROSS SADC WITH ZURI!

REACH MORE BUYERS. SHOWCASE YOUR HARVEST. CONNECT TO REGIONAL TRADE.

Are you a farmer, agricultural producer, cooperative or farming supplier? Use the Zuri marketplace to promote eligible farming products and connect with potential buyers across Southern Africa.

WHAT CAN YOU LIST?
• Maize, wheat and other grains
• Fresh fruit and vegetables
• Potatoes and other farm produce
• Livestock and approved livestock products
• Seeds, seedlings and animal feed
• Other genuine agricultural and farm-produced commodities

FARMING PRODUCTS ONLY
Zuri's farming-products category is reserved for agricultural and farm-related products. General merchandise, electronics, clothing and unrelated goods are not permitted in this category. All listings are subject to review and applicable laws.

HOW TO GET STARTED
1. Register or sign in to your Zuri account.
2. Open the Marketplace and choose the farming products category.
3. Add a clear product description, quantity, location, asking price and recent photos.
4. Submit your listing for review.
5. Respond to buyer enquiries and agree on the sale and delivery arrangements.

SELL ACROSS SADC
Make your agricultural products visible to potential buyers across the Southern African region. Transport and delivery arrangements must be discussed and confirmed separately for each transaction.

LIST YOUR FARMING PRODUCTS
Website: https://zurilogisticsgroup.co.za
Email: sales@zurilogisticsgroup.co.za
WhatsApp: +27 63 836 6355

ZURI LOGISTICS GROUP
CONTAINER LOGISTICS | MINING LOGISTICS | LOGISTICS CONTROL TOWER

Connecting agricultural trade with regional logistics.`;
    await db.prepare("INSERT INTO marketing_pamphlets (id,title,category,audience,summary,body,status) VALUES (?,?,?,?,?,?, 'draft')")
      .bind(id, "Sell Your Farming Products Across SADC with Zuri", "Agriculture – Farming Products Only", "Farmers, agricultural producers, cooperatives and farming suppliers across SADC", "Promotional pamphlet inviting sellers to list agricultural and farm-produced products only on the Zuri marketplace.", body).run();
  }
}

export async function onRequestGet({ request, env }) {
  const db = await guard(request, env);
  if (db instanceof Response) return db;
  try {
    await ensureTable(db);
    const rows = await db.prepare("SELECT * FROM marketing_pamphlets ORDER BY updated_at DESC LIMIT 200").all();
    return json({ ok: true, pamphlets: rows.results || [] });
  } catch (error) {
    return json({ ok: false, error: "Pamphlet storage could not be prepared. Check the marketing database binding." }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  const db = await guard(request, env);
  if (db instanceof Response) return db;
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: "Invalid request body." }, 400); }
  const title = clean(b.title, 180);
  const body = clean(b.body, 12000);
  if (!title || !body) return json({ ok: false, error: "A title and pamphlet copy are required." }, 400);
  const category = clean(b.category, 80) || "Other";
  const audience = clean(b.audience, 240);
  const summary = clean(b.summary, 500);
  const status = ["draft", "approved", "archived"].includes(b.status) ? b.status : "draft";
  try {
    await ensureTable(db);
    if (b.id) {
      await db.prepare("UPDATE marketing_pamphlets SET title=?,category=?,audience=?,summary=?,body=?,status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(title, category, audience, summary, body, status, clean(b.id, 80)).run();
      return json({ ok: true, id: b.id, updated: true });
    }
    const id = makeId();
    await db.prepare("INSERT INTO marketing_pamphlets (id,title,category,audience,summary,body,status) VALUES (?,?,?,?,?,?,?)")
      .bind(id, title, category, audience, summary, body, status).run();
    return json({ ok: true, id }, 201);
  } catch (error) {
    return json({ ok: false, error: "The pamphlet could not be saved." }, 500);
  }
}
