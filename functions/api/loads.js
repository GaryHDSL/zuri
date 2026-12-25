import { getLogisticsDb } from "./_db.js";
import { getSession } from "./_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const clean=(v,n=500)=>typeof v==="string"?v.trim().slice(0,n):"";
const originOk=request=>{const origin=request.headers.get("Origin");return !origin||origin===new URL(request.url).origin;};
const validDate=v=>!v||/^\\d{4}-\\d{2}-\\d{2}$/.test(v);
export async function onRequestGet({request,env}){
 const session=await getSession(request,env);
 if(!session||session.user.account_type!=="transporter")return json({ok:false,error:"Please sign in with a transporter account."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 try{
  const r=await db.prepare("SELECT id,reference,origin,destination,cargo_description,status,pickup_at,delivery_at,data_json,created_at FROM loads WHERE status='available' ORDER BY datetime(created_at) DESC LIMIT 200").all();
  const loads=(r.results||[]).flatMap(row=>{let d={};try{d=JSON.parse(row.data_json||"{}")}catch{};if(d.review_status!=="approved"||d.public_listing!==true)return[];return [{id:row.id,reference:row.reference,origin:row.origin,destination:row.destination,cargo_description:row.cargo_description,pickup_at:row.pickup_at,delivery_at:row.delivery_at,cargo_type:d.cargo_type||"",quantity:d.quantity||"",weight_tonnes:d.weight_tonnes||null,truck_type:d.truck_type||"",loading_requirements:d.loading_requirements||"",special_requirements:d.special_requirements||"",countries:d.countries||"",created_at:row.created_at}];});
  return json({ok:true,loads});
 }catch{return json({ok:false,error:"Unable to load available loads."},500);}
}
export async function onRequestPost({request,env}){
 if(!originOk(request))return json({ok:false,error:"Invalid request origin."},403);
 const session=await getSession(request,env);
 if(!session||session.user.account_type!=="client")return json({ok:false,error:"Please sign in with a client account to post a load."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Logistics database unavailable."},503);
 let b;try{b=await request.json()}catch{return json({ok:false,error:"Invalid load details."},400)}
 const origin=clean(b.origin,160),destination=clean(b.destination,160),cargo=clean(b.cargo_description,500),cargoType=clean(b.cargo_type,100),quantity=clean(b.quantity,100),weight=Number(b.weight_tonnes||0),truckType=clean(b.truck_type,120),pickup=clean(b.pickup_at,10),delivery=clean(b.delivery_at,10);
 if(!origin||!destination||!cargo||!cargoType||!quantity||!truckType||!pickup||!validDate(pickup)||!validDate(delivery)||!Number.isFinite(weight)||weight<0||weight>100000|| (delivery&&delivery<pickup))return json({ok:false,error:"Complete the required cargo, route, truck and pickup details. Check the dates and weight."},422);
 const id=crypto.randomUUID(),reference="ZL-"+new Date().getUTCFullYear()+"-"+id.slice(0,8).toUpperCase();
 const details={client_user_id:session.user.id,client_name:session.user.name,client_email:session.user.email,client_company:clean(b.company,180),client_phone:clean(b.phone,60),cargo_type:cargoType,quantity,weight_tonnes:weight||null,truck_type:truckType,loading_requirements:clean(b.loading_requirements,500),special_requirements:clean(b.special_requirements,1000),countries:clean(b.countries,300),review_status:"pending_review",public_listing:false};
 try{
  await db.prepare("INSERT INTO loads (id,company_id,reference,origin,destination,cargo_description,status,pickup_at,delivery_at,data_json) VALUES (?,NULL,?,?,?,?, 'pending_review',?,?,?)").bind(id,reference,origin,destination,cargo,pickup,delivery||null,JSON.stringify(details)).run();
  return json({ok:true,message:"Your load has been submitted to Zuri for review. It will appear to transporters only after approval.",load:{id,reference,review_status:"pending_review"}},201);
 }catch{return json({ok:false,error:"We could not save this load. Please try again."},500);}
}
