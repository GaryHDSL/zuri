import { getUsersDb } from "../_db.js";
import { isAdmin } from "../_auth.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  }
});

export async function onRequestGet({ request, env }) {
  if (!await isAdmin(request, env)) {
    return json({ ok: false, error: "Administrator sign-in required." }, 401);
  }

  const db = getUsersDb(env);
  if (!db) return json({ ok: false, error: "Users database is not configured." }, 503);

  try {
    const result = await db.prepare(`
      SELECT id, name, email, account_type, status, created_at
      FROM users
      WHERE lower(account_type) IN ('client', 'transporter')
      ORDER BY created_at DESC, name COLLATE NOCASE ASC
    `).all();

    const accounts = (result?.results || []).map(user => ({
      id: user.id,
      name: user.name || "",
      email: user.email || "",
      account_type: String(user.account_type || "").toLowerCase(),
      status: user.status || "active",
      created_at: user.created_at || null
    }));

    return json({
      ok: true,
      total: accounts.length,
      clients: accounts.filter(user => user.account_type === "client"),
      transporters: accounts.filter(user => user.account_type === "transporter")
    });
  } catch (error) {
    return json({ ok: false, error: "Unable to retrieve client and transporter accounts." }, 500);
  }
}
