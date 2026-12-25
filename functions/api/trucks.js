import { getLogisticsDb } from "./_db.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestGet({env}){
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Fleet service unavailable."},503);
 try{
  const result=await db.prepare("SELECT id,registration_number,truck_type,status,data_json,created_at FROM trucks WHERE status='available' AND json_extract(data_json,'$.review_status')='approved' AND json_extract(data_json,'$.public_listing')=1 ORDER BY created_at DESC LIMIT 100").all();
  const trucks=(result.results||[]).map(row=>{let d={};try{d=JSON.parse(row.data_json||"{}")}catch{};return{id:row.id,registration_number:row.registration_number,truck_type:row.truck_type,capacity_tonnes:d.capacity_tonnes||null,body_type:d.body_type||"",loading_capability:d.loading_capability||"",availability:d.availability||"",available_from:d.available_from||"",origin:d.origin||"",destination:d.destination||"",countries:d.countries||"",driver_assigned:Boolean(d.driver_name),review_status:"approved"};});
  return json({ok:true,trucks});
 }catch(e){console.error("Public fleet listing failed",{name:e?.name||"Error"});return json({ok:false,error:"Unable to load available trucks."},500)}
}
