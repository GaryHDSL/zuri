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


export async function onRequestPatch({ request, env }) {
  if (!await isAdmin(request, env)) {
    return json({ ok: false, error: "Administrator sign-in required." }, 401);
  }

  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return json({ ok: false, error: "Invalid request origin." }, 403);
  }

  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Invalid account action." }, 400); }

  const id = typeof body.id === "string" ? body.id.trim().slice(0, 80) : "";
  if (!id || body.action !== "activate") {
    return json({ ok: false, error: "Choose a valid transporter activation action." }, 400);
  }

  const db = getUsersDb(env);
  if (!db) return json({ ok: false, error: "Users database is not configured." }, 503);

  try {
    const account = await db.prepare(
      "SELECT id, name, email, account_type, status FROM users WHERE id = ? LIMIT 1"
    ).bind(id).first();

    if (!account || String(account.account_type || "").toLowerCase() !== "transporter") {
      return json({ ok: false, error: "Transporter account not found." }, 404);
    }
    if (account.status !== "pending_review") {
      return json({ ok: false, error: "This transporter is no longer pending review. Refresh the account list." }, 409);
    }

    const updated = await db.prepare(
      "UPDATE users SET status = 'active' WHERE id = ? AND lower(account_type) = 'transporter' AND status = 'pending_review'"
    ).bind(id).run();

    if (!updated.meta || updated.meta.changes !== 1) {
      return json({ ok: false, error: "The transporter could not be activated. Refresh and try again." }, 409);
    }

    // Revoke any pre-approval sessions. The transporter can sign in again after approval.
    await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();

    return json({
      ok: true,
      account: {
        id: account.id,
        name: account.name || "",
        email: account.email || "",
        account_type: "transporter",
        status: "active"
      }
    });
  } catch (error) {
    return json({ ok: false, error: "Unable to activate this transporter account." }, 500);
  }
}
