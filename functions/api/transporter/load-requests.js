import { getLogisticsDb } from "../_db.js";
import { getSession } from "../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const clean=(v,n=1000)=>typeof v==="string"?v.trim().slice(0,n):"";
export async function onRequestPost({request,env}){
 const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
 const session=await getSession(request,env);if(!session||session.user.account_type!=="transporter")return json({ok:false,error:"Transporter sign-in required."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 let b;try{b=await request.json()}catch{return json({ok:false,error:"Invalid load request."},400)}
 const loadId=clean(b.load_id,80);if(!loadId)return json({ok:false,error:"Choose a load first."},400);
 try{
  const row=await db.prepare("SELECT id,reference,status,data_json FROM loads WHERE id=?").bind(loadId).first();
  if(!row||row.status!=="available")return json({ok:false,error:"This load is no longer available."},404);
  let load={};try{load=JSON.parse(row.data_json||"{}")}catch{}
  if(load.review_status!=="approved"||load.public_listing!==true)return json({ok:false,error:"This load is not currently published."},404);
  const duplicate=await db.prepare("SELECT id FROM bookings WHERE load_id=? AND json_extract(data_json,'$.transporter_user_id')=? AND status IN ('pending','accepted') LIMIT 1").bind(loadId,session.user.id).first();
  if(duplicate)return json({ok:false,error:"You have already requested this load."},409);
  const id=crypto.randomUUID(),details={transporter_user_id:session.user.id,transporter_name:session.user.name,transporter_email:session.user.email,load_reference:row.reference,request_note:clean(b.note,1000)};
  await db.prepare("INSERT INTO bookings (id,load_id,company_id,truck_id,driver_id,status,data_json) VALUES (?, ?, NULL, NULL, NULL, 'pending', ?)").bind(id,loadId,JSON.stringify(details)).run();
  return json({ok:true,message:"Your interest has been sent to Zuri. We will coordinate with the client.",request_id:id},201);
 }catch{return json({ok:false,error:"Could not submit your load request. Please try again."},500);}
}
