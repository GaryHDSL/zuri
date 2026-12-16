const json=(d,s=200,h={})=>new Response(JSON.stringify(d),{status:s,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...h}});
const clean=(v,n)=>typeof v==="string"?v.trim().slice(0,n):"";
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
async function digest(v){return hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)));}
async function passwordHash(p,s){const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(p),"PBKDF2",false,["deriveBits"]);return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:new TextEncoder().encode(s),iterations:210000},k,256));}
export async function onRequestPost({request,env}){
 if(!env.zuri||!env.ADMIN_EMAIL)return json({ok:false,error:"Administrator setup is not configured. Database or administrator email is missing."},503);
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
 let b;try{b=await request.json();}catch{return json({ok:false,error:"Invalid request."},400);}
 if(await digest(clean(b.setup_token,256))!=="4a13bf3093984aa99fdd68501ced64f1cef9b8513ef0f75cebf00bf13be7147d")return json({ok:false,error:"Invalid setup key."},403);
 const name=clean(b.name,120),p=typeof b.password==="string"?b.password:"",email=env.ADMIN_EMAIL.trim().toLowerCase();
 if(name.length<2||p.length<12||p.length>200)return json({ok:false,error:"Enter your name and a password of at least 12 characters."},400);
 if(await env.zuri.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first())return json({ok:false,error:"Administrator account already exists. Sign in instead."},409);
 const id=crypto.randomUUID(),salt=hex(crypto.getRandomValues(new Uint8Array(16))),hash=await passwordHash(p,salt),session=hex(crypto.getRandomValues(new Uint8Array(32)));
 try{await env.zuri.batch([env.zuri.prepare("INSERT INTO users (id,name,email,password_hash,password_salt) VALUES (?,?,?,?,?)").bind(id,name,email,hash,salt),env.zuri.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,datetime('now','+7 days'))").bind(await digest(session),id)]);return json({ok:true,user:{id,name,email,is_admin:true}},201,{"set-cookie":`zuri_session=${session}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`});}
 catch(e){console.error("Zuri admin bootstrap failed",e);return json({ok:false,error:"Administrator account could not be created."},500);}
}