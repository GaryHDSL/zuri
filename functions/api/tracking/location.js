import { getLogisticsDb } from "../_db.js";
import { getSession } from "../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const clean=(v,n=120)=>typeof v==="string"?v.trim().slice(0,n):"";
const originOk=request=>{const origin=request.headers.get("Origin");return !origin||origin===new URL(request.url).origin;};
async function ownedTruck(db,truckId,userId){
 return db.prepare("SELECT id,registration_number,data_json FROM trucks WHERE id=? AND json_extract(data_json,'$.transporter_user_id')=?").bind(truckId,userId).first();
}
export async function onRequestPost({request,env}){
 if(!originOk(request))return json({ok:false,error:"Invalid request origin."},403);
 const session=await getSession(request,env);
 if(!session||session.user.account_type!=="transporter"||session.user.status!=="active")return json({ok:false,error:"An active transporter account is required."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Tracking database unavailable. Apply migration 0007 first."},503);
 let body;try{body=await request.json()}catch{return json({ok:false,error:"Invalid tracking request."},400)}
 const truckId=clean(body.truck_id,80),action=clean(body.action,20);
 if(!truckId||!["start","stop","location"].includes(action))return json({ok:false,error:"Choose a truck and a valid tracking action."},400);
 try{
  const truck=await ownedTruck(db,truckId,session.user.id);if(!truck)return json({ok:false,error:"This truck is not registered to your transporter account."},404);
  if(action==="start"){
   if(body.consent!==true)return json({ok:false,error:"The driver must explicitly consent before location sharing starts."},422);
   await db.prepare("UPDATE tracking_sessions SET ended_at=CURRENT_TIMESTAMP WHERE truck_id=? AND user_id=? AND ended_at IS NULL AND last_seen_at <= datetime('now','-5 minutes')").bind(truckId,session.user.id).run();
   const active=await db.prepare("SELECT id FROM tracking_sessions WHERE truck_id=? AND user_id=? AND ended_at IS NULL AND last_seen_at > datetime('now','-5 minutes') ORDER BY started_at DESC LIMIT 1").bind(truckId,session.user.id).first();
   if(active)return json({ok:true,session_id:active.id,message:"Location sharing is already active."});
   const id=crypto.randomUUID();
   await db.prepare("INSERT INTO tracking_sessions (id,truck_id,user_id,source,consented_at) VALUES (?,?,?,'phone_gps',?)").bind(id,truckId,session.user.id,new Date().toISOString()).run();
   return json({ok:true,session_id:id,message:"Location sharing started. Keep this page open while the journey is active."},201);
  }
  if(action==="stop"){
   await db.prepare("UPDATE tracking_sessions SET ended_at=CURRENT_TIMESTAMP WHERE truck_id=? AND user_id=? AND ended_at IS NULL").bind(truckId,session.user.id).run();
   return json({ok:true,message:"Location sharing stopped."});
  }
  const latitude=Number(body.latitude),longitude=Number(body.longitude),accuracy=body.accuracy==null?null:Number(body.accuracy),speed=body.speed==null?null:Number(body.speed),heading=body.heading==null?null:Number(body.heading);
  if(!Number.isFinite(latitude)||latitude < -90||latitude>90||!Number.isFinite(longitude)||longitude < -180||longitude>180||
     (accuracy!==null&&(!Number.isFinite(accuracy)||accuracy<0||accuracy>100000))||
     (speed!==null&&(!Number.isFinite(speed)||speed<0||speed>150))||
     (heading!==null&&(!Number.isFinite(heading)||heading<0||heading>360)))return json({ok:false,error:"The GPS coordinates or sensor values are invalid."},422);
  const active=await db.prepare("SELECT id FROM tracking_sessions WHERE truck_id=? AND user_id=? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1").bind(truckId,session.user.id).first();
  if(!active)return json({ok:false,error:"Start location sharing and give consent before sending GPS updates."},409);
  await db.prepare("INSERT INTO vehicle_locations (id,truck_id,session_id,user_id,latitude,longitude,accuracy,speed,heading,source) VALUES (?,?,?,?,?,?,?,?,?,'phone_gps')").bind(crypto.randomUUID(),truckId,active.id,session.user.id,latitude,longitude,accuracy,speed,heading).run();
  await db.prepare("UPDATE tracking_sessions SET last_seen_at=CURRENT_TIMESTAMP WHERE id=?").bind(active.id).run();
  return json({ok:true,recorded_at:new Date().toISOString()});
 }catch(error){console.error("Vehicle location update failed",{name:error?.name||"Error"});return json({ok:false,error:"Unable to save the vehicle location."},500);}
}
