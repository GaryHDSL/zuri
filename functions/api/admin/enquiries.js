import { getLogisticsDb } from "../_db.js";
import { isAdmin } from "../_auth.js";
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export async function onRequestGet({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const logisticsDb = getLogisticsDb(env);
  if (!logisticsDb) return json({ ok: false, error: "Logistics database is not configured." }, 503);
  const rows = await logisticsDb.prepare("SELECT id,form_type,name,email,phone,company,service,details,source_page,status,created_at FROM enquiries ORDER BY datetime(created_at) DESC LIMIT 250").all();
  return json({ ok: true, enquiries: rows.results || [] });
}

export async function onRequestPost({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  let body; try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  if (body.action !== "remove_exact_duplicates") return json({ ok: false, error: "Unsupported enquiry action." }, 400);
  const db = getLogisticsDb(env);
  if (!db) return json({ ok: false, error: "Logistics database is not configured." }, 503);
  try {
    const result = await db.prepare("SELECT id,form_type,name,email,phone,company,service,details,source_page,status,created_at FROM enquiries ORDER BY datetime(created_at) ASC LIMIT 1000").all();
    const records = result.results || [];
    const normalize = value => String(value ?? "").trim().toLowerCase().replace(/\\s+/g, " ");
    const keyOf = row => [row.form_type,row.name,row.email,row.phone,row.company,row.service,row.details,row.source_page].map(normalize).join("\\u001f");
    const groups = new Map();
    for (const row of records) {
      const key = keyOf(row);
      const time = Date.parse(row.created_at || "");
      if (!Number.isFinite(time)) continue;
      const group = groups.get(key) || [];
      group.push({ row, time });
      groups.set(key, group);
    }
    const statusRank = { new: 0, in_progress: 1, completed: 2, archived: 3 };
    const deleteIds = [];
    let keptGroups = 0;
    for (const group of groups.values()) {
      group.sort((a,b) => a.time - b.time);
      let cluster = [];
      for (const item of group) {
        if (cluster.length && item.time - cluster[0].time > 5 * 60 * 1000) {
          if (cluster.length > 1) {
            keptGroups++;
            const keeper = cluster[0].row;
            const bestStatus = cluster.map(x => x.row.status || "new").sort((a,b) => (statusRank[b] ?? 0) - (statusRank[a] ?? 0))[0];
            if (bestStatus !== (keeper.status || "new")) await db.prepare("UPDATE enquiries SET status=? WHERE id=?").bind(bestStatus, keeper.id).run();
            deleteIds.push(...cluster.slice(1).map(x => x.row.id));
          }
          cluster = [];
        }
        cluster.push(item);
      }
      if (cluster.length > 1) {
        keptGroups++;
        const keeper = cluster[0].row;
        const bestStatus = cluster.map(x => x.row.status || "new").sort((a,b) => (statusRank[b] ?? 0) - (statusRank[a] ?? 0))[0];
        if (bestStatus !== (keeper.status || "new")) await db.prepare("UPDATE enquiries SET status=? WHERE id=?").bind(bestStatus, keeper.id).run();
        deleteIds.push(...cluster.slice(1).map(x => x.row.id));
      }
    }
    for (const id of deleteIds) await db.prepare("DELETE FROM enquiries WHERE id=?").bind(id).run();
    return json({ ok: true, deleted: deleteIds.length, duplicate_groups: keptGroups, message: deleteIds.length ? `Removed ${deleteIds.length} exact duplicate submission(s) from ${keptGroups} group(s). The earliest record in each group was kept.` : "No exact duplicate submissions were found." });
  } catch {
    return json({ ok: false, error: "Duplicate cleanup failed. No further records should be removed until the enquiry list is checked." }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  if (!await isAdmin(request, env)) return json({ ok: false, error: "Administrator sign-in required." }, 401);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Invalid request origin." }, 403);
  let body; try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  const id = typeof body.id === "string" ? body.id.slice(0, 80) : "";
  const status = typeof body.status === "string" ? body.status : "";
  if (!id || !["new","in_progress","completed","archived"].includes(status)) return json({ ok: false, error: "Invalid enquiry update." }, 400);
  const logisticsDb = getLogisticsDb(env);
  if (!logisticsDb) return json({ ok: false, error: "Logistics database is not configured." }, 503);
  try {
    const result = await logisticsDb.prepare("UPDATE enquiries SET status=? WHERE id=?").bind(status,id).run();
    if (!result.meta?.changes) return json({ ok: false, error: "Enquiry not found or status unchanged." }, 404);
    return json({ ok: true, id, status });
  } catch {
    return json({ ok: false, error: "The enquiry status could not be saved. Please refresh and try again." }, 500);
  }
}
