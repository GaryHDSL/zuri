const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const hex=bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");
async function currentUser(request,env){
  if(!env.zuri)return null;
  const raw=request.headers.get("Cookie")||"";
  const token=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith("zuri_session="))?.slice(13);
  if(!token)return null;
  const hash=hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
  return await env.zuri.prepare("SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now')").bind(hash).first();
}
export async function onRequestGet({request,env}){
  const user=await currentUser(request,env);
  if(!user)return json({ok:false,error:"Please sign in to view your requests."},401);
  const result=await env.zuri.prepare("SELECT id,category,subject,details,status,admin_note,created_at,updated_at FROM client_requests WHERE user_id=? ORDER BY datetime(created_at) DESC LIMIT 100").bind(user.id).all();
  return json({ok:true,user,requests:result.results||[]});
}
export async function onRequestPost({request,env}){
  const origin=request.headers.get("Origin");
  if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
  const user=await currentUser(request,env);
  if(!user)return json({ok:false,error:"Please sign in before submitting a request."},401);
  let body;try{body=await request.json();}catch{return json({ok:false,error:"Please submit a valid request."},400);}
  const category=typeof body.category==="string"?body.category:"";
  const subject=typeof body.subject==="string"?body.subject.trim().slice(0,120):"";
  const details=typeof body.details==="string"?body.details.trim().slice(0,5000):"";
  if(!["transport","mining","sourcing","repairs","other"].includes(category)||subject.length<4||details.length<10)
    return json({ok:false,error:"Choose a service and provide a subject and at least 10 characters of detail."},400);
  const id=crypto.randomUUID();
  await env.zuri.prepare("INSERT INTO client_requests (id,user_id,category,subject,details) VALUES (?,?,?,?,?)").bind(id,user.id,category,subject,details).run();
  return json({ok:true,request:{id,category,subject,status:"new"}},201);
}
