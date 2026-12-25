import { getLogisticsDb } from "../_db.js";
import { getSession } from "../_auth.js";
import { isAdmin } from "../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
async function latestLocation(db,truckId){
 return db.prepare("SELECT latitude,longitude,accuracy,speed,heading,source,recorded_at FROM vehicle_locations WHERE truck_id=? ORDER BY datetime(recorded_at) DESC LIMIT 1").bind(truckId).first();
}
export async function onRequestGet({request,env}){
 const admin=await isAdmin(request,env);
 const session=admin?null:await getSession(request,env);
 if(!admin&&!session)return json({ok:false,error:"Please sign in to view tracking."},401);
 if(session&&session.user.status!=="active")return json({ok:false,error:"This account is not active."},403);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Tracking database unavailable. Apply migration 0007 first."},503);
 try{
  let vehicles=[];
  if(admin){
   const result=await db.prepare("SELECT id,registration_number,truck_type,status,data_json FROM trucks ORDER BY created_at DESC LIMIT 500").all();
   vehicles=await Promise.all((result.results||[]).map(async row=>{let d={};try{d=JSON.parse(row.data_json||"{}")}catch{};const location=await latestLocation(db,row.id);return{truck_id:row.id,registration_number:row.registration_number,truck_type:row.truck_type,status:row.status,transporter_name:d.transporter_name||"",driver_name:d.driver_name||"",location:location||null};}));
  }else if(session.user.account_type==="transporter"){
   const result=await db.prepare("SELECT id,registration_number,truck_type,status,data_json FROM trucks WHERE json_extract(data_json,'$.transporter_user_id')=? ORDER BY created_at DESC LIMIT 300").bind(session.user.id).all();
   vehicles=await Promise.all((result.results||[]).map(async row=>{const location=await latestLocation(db,row.id);return{truck_id:row.id,registration_number:row.registration_number,truck_type:row.truck_type,status:row.status,location:location||null};}));
  }else{
   const loads=await db.prepare("SELECT id,reference,origin,destination,status FROM loads WHERE json_extract(data_json,'$.client_user_id')=? ORDER BY created_at DESC LIMIT 300").bind(session.user.id).all();
   for(const load of loads.results||[]){
    const booking=await db.prepare("SELECT truck_id FROM bookings WHERE load_id=? AND status='accepted' AND truck_id IS NOT NULL ORDER BY created_at DESC LIMIT 1").bind(load.id).first();
    let vehicle=null;
    if(booking?.truck_id){
     const truck=await db.prepare("SELECT id,registration_number,truck_type FROM trucks WHERE id=?").bind(booking.truck_id).first();
     if(truck){const location=await latestLocation(db,truck.id);vehicle={truck_id:truck.id,registration_number:truck.registration_number,truck_type:truck.truck_type,location:location||null};}
    }
    const events=await db.prepare("SELECT event_type,note,created_at FROM shipment_tracking_events WHERE load_id=? ORDER BY datetime(created_at) DESC LIMIT 30").bind(load.id).all();
    vehicles.push({load_id:load.id,reference:load.reference,origin:load.origin,destination:load.destination,status:load.status,vehicle,events:events.results||[]});
   }
  }
  return json({ok:true,role:admin?"admin":session.user.account_type,vehicles});
 }catch(error){console.error("Tracking lookup failed",{name:error?.name||"Error"});return json({ok:false,error:"Unable to load tracking information."},500);}
}
