import { getLogisticsDb } from "../_db.js";
import { isAdmin } from "../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestGet({request,env}){
 if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 try{const r=await db.prepare("SELECT id,registration_number,truck_type,status,data_json,created_at FROM trucks ORDER BY datetime(created_at) DESC LIMIT 300").all();const trucks=(r.results||[]).map(row=>{let d={};try{d=JSON.parse(row.data_json||"{}")}catch{};return{id:row.id,registration_number:row.registration_number,truck_type:row.truck_type,status:row.status,created_at:row.created_at,company:d.company||"",transporter_name:d.transporter_name||"",transporter_user_id:d.transporter_user_id||"",driver_name:d.driver_name||"",driver_phone:d.driver_phone||"",origin:d.origin||"",destination:d.destination||"",availability:d.availability||"",review_status:d.review_status||"pending_review",public_listing:d.public_listing===true||d.public_listing===1,capacity_tonnes:d.capacity_tonnes||null,compliance:d.compliance||{}}});return json({ok:true,trucks})}catch(e){return json({ok:false,error:"Unable to load truck registrations."},500)}
}
export async function onRequestPatch({request,env}){
 if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
 let b;try{b=await request.json()}catch{return json({ok:false,error:"Invalid update."},400)}
 const id=typeof b.id==="string"?b.id.slice(0,80):"",action=b.action;
 if(!id||!["approve","reject","pause","publish","unpublish"].includes(action))return json({ok:false,error:"Invalid truck review action."},400);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 try{
  const row=await db.prepare("SELECT data_json,status FROM trucks WHERE id=?").bind(id).first();if(!row)return json({ok:false,error:"Truck not found."},404);
  let d={};try{d=JSON.parse(row.data_json||"{}")}catch{}
  if(action==="approve"){d.review_status="approved";d.reviewed_at=new Date().toISOString();d.public_listing=true}
  if(action==="reject"){d.review_status="rejected";d.public_listing=false}
  if(action==="pause"){d.review_status="approved";d.public_listing=false}
  if(action==="publish"){if(d.review_status!=="approved")return json({ok:false,error:"Approve this truck before publishing."},409);d.public_listing=true}
  if(action==="unpublish")d.public_listing=false;
  const unavailable=/currently loaded|unavailable/i.test(d.availability||"");const status=action==="pause"||unavailable?"inactive":action==="approve"||action==="publish"?"available":row.status;
  await db.prepare("UPDATE trucks SET status=?,data_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,JSON.stringify(d),id).run();
  return json({ok:true,review_status:d.review_status,public_listing:Boolean(d.public_listing),status});
 }catch(e){return json({ok:false,error:"Could not update truck review status."},500)}
}
