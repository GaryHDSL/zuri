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

  const row = await db.prepare(`
    SELECT
      COUNT(*) AS total_users,
      SUM(CASE WHEN lower(email) = lower(?) THEN 1 ELSE 0 END) AS admin_users
    FROM users
  `).bind(env.ADMIN_EMAIL.trim()).first();

  const totalUsers = Number(row?.total_users || 0);
  const adminUsers = Number(row?.admin_users || 0);

  return json({
    ok: true,
    total_users: totalUsers,
    admin_users: adminUsers,
    non_admin_users: Math.max(0, totalUsers - adminUsers)
  });
}
