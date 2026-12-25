import { getLogisticsDb } from "../_db.js";
import { getSession } from "../_auth.js";
import { isAdmin } from "../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const types=new Set(["load_confirmed","truck_assigned","collected","in_transit","border_crossing","customs_cleared","delivered","proof_of_delivery"]);
export async function onRequestPost({request,env}){
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
 const admin=await isAdmin(request,env),session=admin?null:await getSession(request,env);
 if(!admin&&(!session||session.user.account_type!=="transporter"||session.user.status!=="active"))return json({ok:false,error:"Active transporter or administrator sign-in required."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Tracking database unavailable."},503);
 let b;try{b=await request.json()}catch{return json({ok:false,error:"Invalid tracking event."},400)}
 const loadId=typeof b.load_id==="string"?b.load_id.slice(0,80):"",eventType=typeof b.event_type==="string"?b.event_type:"",note=typeof b.note==="string"?b.note.trim().slice(0,500):"";
 if(!loadId||!types.has(eventType))return json({ok:false,error:"Choose a valid shipment and milestone."},422);
 try{
  const load=await db.prepare("SELECT id FROM loads WHERE id=?").bind(loadId).first();if(!load)return json({ok:false,error:"Shipment not found."},404);
  if(!admin){
   const assignment=await db.prepare("SELECT id FROM bookings WHERE load_id=? AND status='accepted' AND json_extract(data_json,'$.transporter_user_id')=? LIMIT 1").bind(loadId,session.user.id).first();
   if(!assignment)return json({ok:false,error:"You can only update milestones for loads assigned to your transporter account."},403);
  }
  await db.prepare("INSERT INTO shipment_tracking_events (id,load_id,actor_user_id,event_type,note) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),loadId,admin?"admin":session.user.id,eventType,note).run();
  const nextStatus={load_confirmed:"confirmed",truck_assigned:"assigned",collected:"collected",in_transit:"in_transit",border_crossing:"border_crossing",customs_cleared:"customs_cleared",delivered:"delivered",proof_of_delivery:"delivered"}[eventType];
  await db.prepare("UPDATE loads SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(nextStatus,loadId).run();
  return json({ok:true,message:"Shipment milestone saved."},201);
 }catch(error){console.error("Shipment milestone save failed",{name:error?.name||"Error"});return json({ok:false,error:"Unable to save the shipment milestone."},500);}
}
