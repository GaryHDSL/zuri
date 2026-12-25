import { getUsersDb } from "../_db.js";
import { getSessionTokens } from "../_auth.js";
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
export async function onRequestPost({ request, env }) {
  const db = getUsersDb(env);
  const tokens = getSessionTokens(request);
  if (db && tokens.length) {
    for (const token of tokens) {
      const hash = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
      await db.prepare("DELETE FROM sessions WHERE token_hash=?").bind(hash).run();
    }
  }
  const response = json({ ok: true });
  response.headers.append("set-cookie", "zuri_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
  const host = new URL(request.url).hostname;
  if (host === "zurilogisticsgroup.co.za" || host.endsWith(".zurilogisticsgroup.co.za")) {
    response.headers.append("set-cookie", "zuri_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0; Domain=.zurilogisticsgroup.co.za");
  }
  return response;
}
