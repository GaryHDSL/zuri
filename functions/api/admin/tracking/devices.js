import { getLogisticsDb } from "../../_db.js";
import { isAdmin } from "../../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestGet({request,env}){
 if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 try{const r=await db.prepare("SELECT d.id,d.truck_id,d.provider,d.device_identifier,d.enabled,t.registration_number,t.truck_type FROM tracking_devices d JOIN trucks t ON t.id=d.truck_id ORDER BY d.created_at DESC LIMIT 300").all();return json({ok:true,devices:r.results||[]});}catch{return json({ok:false,error:"Unable to load GPS device mappings. Apply migration 0007 first."},503);}
}
export async function onRequestPost({request,env}){
 if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 let b;try{b=await request.json()}catch{return json({ok:false,error:"Invalid device mapping."},400)}
 const truckId=typeof b.truck_id==="string"?b.truck_id.slice(0,80):"",deviceId=typeof b.device_identifier==="string"?b.device_identifier.trim().slice(0,120):"";
 if(!truckId||!deviceId)return json({ok:false,error:"Choose a truck and enter the GPS device unique ID."},422);
 try{
  const truck=await db.prepare("SELECT id FROM trucks WHERE id=?").bind(truckId).first();if(!truck)return json({ok:false,error:"Truck not found."},404);
  await db.prepare("INSERT INTO tracking_devices (id,truck_id,provider,device_identifier,enabled) VALUES (?,?,'traccar',?,1)").bind(crypto.randomUUID(),truckId,deviceId).run();
  return json({ok:true,message:"GPS device linked to the truck."},201);
 }catch(error){return json({ok:false,error:"This GPS device ID may already be linked, or the mapping could not be saved."},409);}
}
