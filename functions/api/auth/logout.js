import { getUsersDb } from "../_db.js";
const json = (data, status = 200, domain = "") => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "set-cookie": `zuri_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0${domain}` } });
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
export async function onRequestPost({ request, env }) {
  const raw = request.headers.get("Cookie") || "", token = raw.split(";").map(x => x.trim()).find(x => x.startsWith("zuri_session="))?.slice(13);
  if (getUsersDb(env) && token) {
    const hash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
    await getUsersDb(env).prepare("DELETE FROM sessions WHERE token_hash=?").bind(hash).run();
  }
  const host = new URL(request.url).hostname;
  const domain = host === "zurilogisticsgroup.co.za" || host.endsWith(".zurilogisticsgroup.co.za") ? "; Domain=.zurilogisticsgroup.co.za" : "";
  return json({ ok: true }, 200, domain);
}
