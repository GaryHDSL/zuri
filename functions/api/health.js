const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestGet({env}){
  if(!env.zuri)return json({ok:false,error:"Database binding zuri is missing."},503);
  try{
    const result=await env.zuri.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('enquiries','users','sessions','password_reset_tokens','client_requests')").all();
    const found=new Set((result.results||[]).map(row=>row.name));
    const required=["enquiries","users","sessions","password_reset_tokens","client_requests"];
    const missing=required.filter(name=>!found.has(name));
    if(missing.length)return json({ok:false,database:"connected",schema:"incomplete",missing},503);
    const migrations=await env.zuri.prepare("SELECT name FROM d1_migrations WHERE name IN ('0003_password_recovery.sql','0004_client_portal.sql')").all();
    const applied=new Set((migrations.results||[]).map(row=>row.name));
    const missingMigrations=["0003_password_recovery.sql","0004_client_portal.sql"].filter(name=>!applied.has(name));
    if(missingMigrations.length)return json({ok:false,database:"connected",schema:"migration-history-incomplete",missing_migrations:missingMigrations},503);
    return json({ok:true,database:"connected",schema:"ready",client_portal:"ready",administrator_email_configured:Boolean(env.ADMIN_EMAIL?.trim())});
  }catch(error){
    console.error("Zuri health check failed",{name:error?.name||"Error",message:error?.message||String(error)});
    return json({ok:false,error:"Database schema check failed."},503);
  }
}
