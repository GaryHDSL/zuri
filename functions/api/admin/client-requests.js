const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const hex=bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");
async function adminUser(request,env){
  if(!env.zuri||!env.ADMIN_EMAIL)return null;
  const raw=request.headers.get("Cookie")||"";
  const token=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith("zuri_session="))?.slice(13);
  if(!token)return null;
  const hash=hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
  const user=await env.zuri.prepare("SELECT u.id,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now')").bind(hash).first();
  return user&&user.email.toLowerCase()===env.ADMIN_EMAIL.trim().toLowerCase()?user:null;
}
export async function onRequestGet({request,env}){
  if(!await adminUser(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
  const result=await env.zuri.prepare("SELECT r.id,r.category,r.subject,r.details,r.status,r.admin_note,r.created_at,r.updated_at,u.name,u.email FROM client_requests r JOIN users u ON u.id=r.user_id ORDER BY datetime(r.created_at) DESC LIMIT 250").all();
  return json({ok:true,requests:result.results||[]});
}
export async function onRequestPatch({request,env}){
  if(!await adminUser(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
  const origin=request.headers.get("Origin");
  if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
  let body;try{body=await request.json();}catch{return json({ok:false,error:"Invalid update."},400);}
  const id=typeof body.id==="string"?body.id.slice(0,80):"";
  const status=typeof body.status==="string"?body.status:"";
  const note=typeof body.admin_note==="string"?body.admin_note.trim().slice(0,1000):"";
  if(!id||!["new","in_progress","waiting_for_client","completed","cancelled"].includes(status))return json({ok:false,error:"Invalid request update."},400);
  const result=await env.zuri.prepare("UPDATE client_requests SET status=?,admin_note=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,note,id).run();
  if(!result.meta?.changes)return json({ok:false,error:"Client request not found."},404);
  return json({ok:true});
}
