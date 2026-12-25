import { getLogisticsDb } from "../_db.js";
import { isAdmin } from "../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestGet({request,env}){
 if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 try{
  const r=await db.prepare("SELECT id,reference,origin,destination,cargo_description,status,pickup_at,delivery_at,data_json,created_at FROM loads ORDER BY datetime(created_at) DESC LIMIT 300").all();
  const loads=(r.results||[]).map(row=>{let d={};try{d=JSON.parse(row.data_json||"{}")}catch{};return{id:row.id,reference:row.reference,origin:row.origin,destination:row.destination,cargo_description:row.cargo_description,status:row.status,pickup_at:row.pickup_at,delivery_at:row.delivery_at,created_at:row.created_at,client_name:d.client_name||"",client_email:d.client_email||"",client_phone:d.client_phone||"",client_company:d.client_company||"",cargo_type:d.cargo_type||"",quantity:d.quantity||"",weight_tonnes:d.weight_tonnes||null,truck_type:d.truck_type||"",loading_requirements:d.loading_requirements||"",special_requirements:d.special_requirements||"",countries:d.countries||"",review_status:d.review_status||"pending_review",public_listing:d.public_listing===true};});
  const requestRows=await db.prepare("SELECT b.id,b.load_id,b.truck_id,b.status,b.data_json,b.created_at,l.reference,l.origin,l.destination,t.registration_number FROM bookings b LEFT JOIN loads l ON l.id=b.load_id LEFT JOIN trucks t ON t.id=b.truck_id WHERE json_extract(b.data_json,'$.transporter_user_id') IS NOT NULL ORDER BY datetime(b.created_at) DESC LIMIT 300").all();
  const load_requests=(requestRows.results||[]).map(row=>{let d={};try{d=JSON.parse(row.data_json||"{}")}catch{};return{id:row.id,load_id:row.load_id,truck_id:row.truck_id||"",truck_registration:row.registration_number||"",transporter_user_id:d.transporter_user_id||"",load_reference:row.reference||d.load_reference||"",origin:row.origin||"",destination:row.destination||"",status:row.status,created_at:row.created_at,transporter_name:d.transporter_name||"",transporter_email:d.transporter_email||"",request_note:d.request_note||""};});
  return json({ok:true,loads,load_requests});
 }catch{return json({ok:false,error:"Unable to load client load submissions."},500);}
}
export async function onRequestPatch({request,env}){
 if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
 let b;try{b=await request.json()}catch{return json({ok:false,error:"Invalid update."},400)}
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 const bookingId=typeof b.booking_id==="string"?b.booking_id.slice(0,80):"";
 if(bookingId){
  const bookingAction=b.booking_action,truckId=typeof b.truck_id==="string"?b.truck_id.slice(0,80):"";
  if(!["assign","reject"].includes(bookingAction))return json({ok:false,error:"Invalid transporter request action."},400);
  try{
   const booking=await db.prepare("SELECT id,load_id,data_json,status FROM bookings WHERE id=?").bind(bookingId).first();
   if(!booking)return json({ok:false,error:"Transporter request not found."},404);
   let details={};try{details=JSON.parse(booking.data_json||"{}")}catch{}
   if(bookingAction==="reject"){
    await db.prepare("UPDATE bookings SET status='rejected',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(bookingId).run();
    return json({ok:true,message:"Transporter request rejected."});
   }
   if(booking.status!=="pending")return json({ok:false,error:"Only pending transporter requests can be assigned."},409);
   if(!truckId)return json({ok:false,error:"Choose a truck before accepting this request."},422);
   const loadRow=await db.prepare("SELECT data_json FROM loads WHERE id=?").bind(booking.load_id).first();
   if(!loadRow)return json({ok:false,error:"The client load no longer exists."},404);
   let loadDetails={};try{loadDetails=JSON.parse(loadRow.data_json||"{}")}catch{}
   if(loadDetails.review_status!=="approved")return json({ok:false,error:"This load must be approved before assigning a transporter."},409);
   const existing=await db.prepare("SELECT id FROM bookings WHERE load_id=? AND status='accepted' AND id<>? LIMIT 1").bind(booking.load_id,bookingId).first();
   if(existing)return json({ok:false,error:"Another transporter is already assigned to this load."},409);
   const truck=await db.prepare("SELECT id,registration_number,data_json FROM trucks WHERE id=?").bind(truckId).first();
   if(!truck)return json({ok:false,error:"Truck not found."},404);
   let truckDetails={};try{truckDetails=JSON.parse(truck.data_json||"{}")}catch{}
   if(!details.transporter_user_id||truckDetails.transporter_user_id!==details.transporter_user_id||truckDetails.review_status!=="approved")return json({ok:false,error:"Choose an approved truck registered to this transporter."},403);
   const occupied=await db.prepare("SELECT b.id FROM bookings b JOIN loads l ON l.id=b.load_id WHERE b.truck_id=? AND b.status='accepted' AND l.status NOT IN ('delivered','rejected') LIMIT 1").bind(truckId).first();
   if(occupied)return json({ok:false,error:"This truck is already assigned to another active load."},409);
   await db.prepare("UPDATE bookings SET status='accepted',truck_id=?,booked_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(truckId,bookingId).run();
   await db.prepare("UPDATE loads SET status='assigned',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(booking.load_id).run();
   await db.prepare("INSERT INTO shipment_tracking_events (id,load_id,actor_user_id,event_type,note) VALUES (?,?,?,'truck_assigned',?)").bind(crypto.randomUUID(),booking.load_id,"admin","Vehicle assigned: "+(truck.registration_number||truckId)).run();
   return json({ok:true,message:"Transporter accepted and truck assigned. Client tracking is now linked."});
  }catch(error){console.error("Transporter request assignment failed",{name:error?.name||"Error"});return json({ok:false,error:"Could not assign this transporter request. Confirm tracking migration 0007 is applied."},500);}
 }
 const id=typeof b.id==="string"?b.id.slice(0,80):"",action=b.action;
 if(!id||!["approve","reject","pause","publish","unpublish"].includes(action))return json({ok:false,error:"Invalid load review action."},400);
 try{
  const row=await db.prepare("SELECT data_json FROM loads WHERE id=?").bind(id).first();if(!row)return json({ok:false,error:"Load not found."},404);
  let d={};try{d=JSON.parse(row.data_json||"{}")}catch{}
  if(action==="approve"){d.review_status="approved";d.reviewed_at=new Date().toISOString();d.public_listing=true;}
  if(action==="reject"){d.review_status="rejected";d.public_listing=false;}
  if(action==="pause"){d.review_status="approved";d.public_listing=false;}
  if(action==="publish"){if(d.review_status!=="approved")return json({ok:false,error:"Approve the load before publishing."},409);d.public_listing=true;}
  if(action==="unpublish")d.public_listing=false;
  const status=action==="approve"||action==="publish"?"available":action==="reject"?"rejected":"pending_review";
  await db.prepare("UPDATE loads SET status=?,data_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,JSON.stringify(d),id).run();
  return json({ok:true,review_status:d.review_status,public_listing:Boolean(d.public_listing),status});
 }catch{return json({ok:false,error:"Could not update load review status."},500);}
}
