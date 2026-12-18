import { getDb } from "./_db.js";
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
export async function onRequestGet({ env }) {
 const db = getDb(env);
 if (!db) return json({ ok:false, error:"Hyperdrive binding HYPERDRIVE is missing.", administrator_email_configured:Boolean(env.ADMIN_EMAIL?.trim()) },503);
 try {
  const result = await db.prepare("SELECT table_name AS name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('enquiries','users','sessions','password_reset_tokens')").all();
  const found = new Set((result.results||[]).map(row=>row.name));
  const required=["enquiries","users","sessions","password_reset_tokens"];
  const missing=required.filter(name=>!found.has(name));
  if(missing.length) return json({ok:false,database:"connected",engine:"postgresql",schema:"incomplete",missing},503);
  await db.prepare("SELECT 1").first();
  return json({ok:true,database:"connected",engine:"postgresql",schema:"ready",administrator_email_configured:Boolean(env.ADMIN_EMAIL?.trim())});
 } catch(error) {
  console.error("Zuri PostgreSQL health check failed",{name:error?.name||"Error",message:error?.message||String(error)});
  return json({ok:false,error:"PostgreSQL connection or schema check failed."},503);
 }
}