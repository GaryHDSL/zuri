import { getUsersDb } from "../_db.js";
import { getSession, getSessionTokens } from "../_auth.js";
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
export async function onRequestGet({ request, env }) {
  if (!getUsersDb(env)) return json({ ok: false, user: null, reason: "database_unavailable" }, 503);
  if (getSessionTokens(request).length === 0) {
    return json({ ok: false, user: null, reason: "session_cookie_missing" }, 401);
  }
  const session = await getSession(request, env);
  if (!session) return json({ ok: false, user: null, reason: "session_not_found_or_expired" }, 401);
  const user = session.user;
  return json({
    ok: true,
    user: {
      ...user,
      dashboard_url: !!env.ADMIN_EMAIL && user.email.trim().toLowerCase() === env.ADMIN_EMAIL.trim().toLowerCase()
        ? "/admin.html"
        : user.account_type === "transporter" ? "/public/transporter-documents.html" : "/dashboard.html",
      is_admin: !!env.ADMIN_EMAIL &&
        user.email.trim().toLowerCase() === env.ADMIN_EMAIL.trim().toLowerCase()
    }
  });
}
