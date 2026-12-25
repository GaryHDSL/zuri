import { getLogisticsDb } from "../../../_db.js";
import { isAdmin } from "../../../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestDelete({request,env,params}){
 if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 const id=String(params?.id||"").slice(0,80);if(!id)return json({ok:false,error:"Device mapping ID is required."},400);
 try{const r=await db.prepare("UPDATE tracking_devices SET enabled=0 WHERE id=?").bind(id).run();if(!r.meta?.changes)return json({ok:false,error:"Device mapping not found."},404);return json({ok:true,message:"GPS device mapping disabled."});}catch{return json({ok:false,error:"Unable to disable device mapping."},500);}
}
