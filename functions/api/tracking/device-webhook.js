import { getLogisticsDb } from "../_db.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestPost({request,env}){
 const secret=env.TRACCAR_WEBHOOK_TOKEN;
 if(!secret)return json({ok:false,error:"Hardware GPS ingestion is not configured."},503);
 const auth=request.headers.get("Authorization")||"";
 if(auth!=="Bearer "+secret)return json({ok:false,error:"Unauthorised device webhook."},401);
 const db=getLogisticsDb(env);if(!db)return json({ok:false,error:"Tracking database unavailable."},503);
 let payload;try{payload=await request.json()}catch{return json({ok:false,error:"Invalid device payload."},400)}
 const positions=Array.isArray(payload)?payload:[payload];
 if(!positions.length||positions.length>100)return json({ok:false,error:"Invalid number of GPS positions."},422);
 let saved=0;
 try{
  for(const p of positions){
   const deviceId=String(p?.deviceId??p?.uniqueId??"").slice(0,120);
   const latitude=Number(p?.latitude),longitude=Number(p?.longitude),speed=p?.speed==null?null:Number(p.speed),heading=p?.course==null?null:Number(p.course);
   if(!deviceId||!Number.isFinite(latitude)||latitude < -90||latitude>90||!Number.isFinite(longitude)||longitude < -180||longitude>180)continue;
   const device=await db.prepare("SELECT truck_id FROM tracking_devices WHERE provider='traccar' AND device_identifier=? AND enabled=1").bind(deviceId).first();
   if(!device)continue;
   const recorded=typeof p.fixTime==="string"&&!Number.isNaN(Date.parse(p.fixTime))?new Date(p.fixTime).toISOString():new Date().toISOString();
   await db.prepare("INSERT INTO vehicle_locations (id,truck_id,session_id,user_id,latitude,longitude,accuracy,speed,heading,source,recorded_at) VALUES (?,?,NULL,'device:traccar',?,?,?,?,?,'gps_device',?)").bind(crypto.randomUUID(),device.truck_id,latitude,longitude,p.accuracy==null?null:Number(p.accuracy),Number.isFinite(speed)&&speed>=0?speed:null,Number.isFinite(heading)&&heading>=0&&heading<=360?heading:null,recorded).run();
   saved++;
  }
  return json({ok:true,received:positions.length,saved});
 }catch(error){console.error("Hardware GPS webhook failed",{name:error?.name||"Error"});return json({ok:false,error:"Unable to process hardware GPS positions."},500);}
}
