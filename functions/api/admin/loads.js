import { getLogisticsDb } from "../_db.js";
import { isAdmin } from "../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestGet({request,env}){
 if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 try{
  const r=await db.prepare("SELECT id,reference,origin,destination,cargo_description,status,pickup_at,delivery_at,data_json,created_at FROM loads ORDER BY datetime(created_at) DESC LIMIT 300").all();
  const loads=(r.results||[]).map(row=>{let d={};try{d=JSON.parse(row.data_json||"{}")}catch{};return{id:row.id,reference:row.reference,origin:row.origin,destination:row.destination,cargo_description:row.cargo_description,status:row.status,pickup_at:row.pickup_at,delivery_at:row.delivery_at,created_at:row.created_at,client_name:d.client_name||"",client_email:d.client_email||"",client_phone:d.client_phone||"",client_company:d.client_company||"",cargo_type:d.cargo_type||"",quantity:d.quantity||"",weight_tonnes:d.weight_tonnes||null,truck_type:d.truck_type||"",loading_requirements:d.loading_requirements||"",special_requirements:d.special_requirements||"",countries:d.countries||"",review_status:d.review_status||"pending_review",public_listing:d.public_listing===true});});
  const requestRows=await db.prepare("SELECT b.id,b.load_id,b.status,b.data_json,b.created_at,l.reference,l.origin,l.destination FROM bookings b LEFT JOIN loads l ON l.id=b.load_id WHERE json_extract(b.data_json,'$.transporter_user_id') IS NOT NULL ORDER BY datetime(b.created_at) DESC LIMIT 300").all();
  const load_requests=(requestRows.results||[]).map(row=>{let d={};try{d=JSON.parse(row.data_json||"{}")}catch{};return{id:row.id,load_id:row.load_id,load_reference:row.reference||d.load_reference||"",origin:row.origin||"",destination:row.destination||"",status:row.status,created_at:row.created_at,transporter_name:d.transporter_name||"",transporter_email:d.transporter_email||"",request_note:d.request_note||""};});
  return json({ok:true,loads,load_requests});
 }catch{return json({ok:false,error:"Unable to load client load submissions."},500);}
}
export async function onRequestPatch({request,env}){
 if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
 let b;try{b=await request.json()}catch{return json({ok:false,error:"Invalid update."},400)}
 const id=typeof b.id==="string"?b.id.slice(0,80):"",action=b.action;
 if(!id||!["approve","reject","pause","publish","unpublish"].includes(action))return json({ok:false,error:"Invalid load review action."},400);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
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
