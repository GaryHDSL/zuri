import { getDb } from "../_db.js";
import { isAdmin } from "../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const clean=(v,n=2000)=>String(v??"").trim().slice(0,n);
async function enrichLead(env,b){if(!env.MARKETING_INTELLIGENCE_URL||!env.MARKETING_INTELLIGENCE_TOKEN)return null;try{const r=await fetch(env.MARKETING_INTELLIGENCE_URL.replace(/\/$/,"")+"/v1/analyze",{method:"POST",headers:{"content-type":"application/json","x-internal-token":env.MARKETING_INTELLIGENCE_TOKEN},body:JSON.stringify({...b,brand:"zuri"})});if(!r.ok)return null;return await r.json();}catch{return null;}}

const id=()=>crypto.randomUUID();
async function guard(request,env){if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);const db=getDb(env);return db||json({ok:false,error:"Marketing D1 database is not configured."},503);}
async function ensureFarmingCampaign(db){
  const name="SADC Farming Products — Farmer Outreach";
  let campaign=await db.prepare("SELECT id FROM marketing_campaigns WHERE name=? LIMIT 1").bind(name).first();
  let campaignId=campaign?.id;
  if(!campaignId){
    campaignId=id();
    await db.prepare("INSERT INTO marketing_campaigns(id,name,channel,objective,status) VALUES(?,?,?,?, 'draft')")
      .bind(campaignId,name,"email","Promote Zuri's farming-products marketplace to farmers, agricultural producers and cooperatives across SADC. Draft only; send only to contacts with a documented lawful marketing basis.").run();
  }
  const title="Farming Email Campaign — Sell Your Products Across SADC";
  const existing=await db.prepare("SELECT id FROM marketing_content WHERE title=? LIMIT 1").bind(title).first();
  if(!existing){
    const body=`SUBJECT: Sell Your Farming Products Across SADC with Zuri Logistics Group

Dear Farmer / Agricultural Business,

Are you looking for more customers and better market access for your agricultural products?

Zuri Logistics Group is expanding its agricultural marketplace to connect farmers, producers, buyers and logistics providers across Southern Africa.

You can promote maize, wheat and other grains, fresh fruit and vegetables, potatoes and other farm produce, seeds, seedlings, animal feed, livestock and approved livestock products.

WHY CONNECT WITH ZURI?
• Reach potential buyers across SADC.
• Promote your available agricultural products.
• Connect with transport and logistics services.
• Grow your business beyond your local market.

Register or explore our marketplace:
https://zurilogisticsgroup.co.za

ZURI LOGISTICS GROUP
Email: sales@zurilogisticsgroup.co.za
WhatsApp: +27 63 836 6355

CONTAINER LOGISTICS | MINING LOGISTICS | LOGISTICS CONTROL TOWER

Unsubscribe: [Insert a working unsubscribe link or approved opt-out instructions before sending.]

INTERNAL SENDING NOTE:
Draft only. Send only to recipients with a documented lawful basis for electronic direct marketing. Verify recipient permissions, sender details and unsubscribe handling before distribution.`;
    await db.prepare("INSERT INTO marketing_content(id,campaign_id,channel,title,body,status) VALUES(?,?,?,?,?,'draft')")
      .bind(id(),campaignId,"email",title,body).run();
  }
}
async function ensureKatangaProspects(db){
  const prospects=[
    {company:"GoCongo Enterprises SARL",email:"info@gocongo.cd",city:"Lubumbashi",notes:"Publicly listed business contact. Email not mailbox-verified. Marketing permission not established; do not send promotional email until lawful basis is documented."},
    {company:"Bazano Farming",email:"sales@bazanofarming.com",city:"Likasi / Kasenga",notes:"Publicly listed business contact. Email not mailbox-verified. Marketing permission not established; do not send promotional email until lawful basis is documented."},
    {company:"Ferme Agro-Pastorale Jambo",email:"vishal@groupejambo.net",city:"Katanga",notes:"Publicly listed business contact. Email not mailbox-verified. Marketing permission not established; do not send promotional email until lawful basis is documented."},
    {company:"AGRAXIS",email:"info@agr-axis.com",city:"Katanga",notes:"Publicly listed business contact; confirm company location and agricultural relevance. Email not mailbox-verified. Marketing permission not established; do not send promotional email until lawful basis is documented."}
  ];
  for(const p of prospects){
    const existing=await db.prepare("SELECT id FROM marketing_leads WHERE lower(email)=lower(?) LIMIT 1").bind(p.email).first();
    if(existing)continue;
    const leadId=id();
    await db.prepare("INSERT INTO marketing_leads(id,company_name,industry,website,email,phone,city,country,source_name,source_url,lead_status,score,confidence,notes,consent_basis) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(leadId,p.company,"Agriculture / Farming","",p.email,"",p.city,"Democratic Republic of the Congo","Public business contact listing","", "new",0,null,p.notes,"").run();
    await db.prepare("INSERT INTO marketing_audit_log(id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?)")
      .bind(id(),"create","lead",leadId,JSON.stringify({company_name:p.company,source:"Katanga prospect seed"})).run();
  }
}

export async function onRequestGet({request,env}){const db=await guard(request,env);if(db instanceof Response)return db;try{await ensureFarmingCampaign(db);await ensureKatangaProspects(db);const [leads,campaigns,followups,content,suppressions]=await Promise.all([db.prepare("SELECT * FROM marketing_leads ORDER BY score DESC,created_at DESC LIMIT 500").all(),db.prepare("SELECT * FROM marketing_campaigns ORDER BY created_at DESC LIMIT 200").all(),db.prepare("SELECT f.*,l.company_name FROM marketing_followups f JOIN marketing_leads l ON l.id=f.lead_id ORDER BY f.due_at LIMIT 300").all(),db.prepare("SELECT * FROM marketing_content ORDER BY COALESCE(scheduled_at,created_at) DESC LIMIT 300").all(),db.prepare("SELECT * FROM marketing_suppressions ORDER BY created_at DESC LIMIT 500").all()]);return json({ok:true,leads:leads.results||[],campaigns:campaigns.results||[],followups:followups.results||[],content:content.results||[],suppressions:suppressions.results||[]});}catch(e){return json({ok:false,error:"Marketing tables are unavailable. Verify the Zuri D1 migration."},500);}}
export async function onRequestPost({request,env}){const db=await guard(request,env);if(db instanceof Response)return db;let b;try{b=await request.json();}catch{return json({ok:false,error:"Invalid request body."},400);}const kind=clean(b.kind,30),now=new Date().toISOString();try{if(kind==="lead"){const company=clean(b.company_name,180);if(!company)return json({ok:false,error:"Company name is required."},400);const email=clean(b.email,254).toLowerCase();const phone=clean(b.phone,40);const suppression=await db.prepare("SELECT id FROM marketing_suppressions WHERE (contact_type='email' AND contact_value=?) OR (contact_type='phone' AND contact_value=?)").bind(email,phone).first();if(suppression)return json({ok:false,error:"This contact is on the do-not-contact list."},409);const intel=await enrichLead(env,b);const leadId=id();await db.prepare("INSERT INTO marketing_leads(id,company_name,industry,website,email,phone,city,country,source_name,source_url,lead_status,score,confidence,notes,consent_basis) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(leadId,company,clean(intel?.suggested_industry||b.industry,100),clean(b.website,500),email,phone,clean(b.city,100),clean(b.country,100)||"South Africa",clean(b.source_name,100),clean(b.source_url,1000),"new",Math.max(0,Math.min(100,Number(intel?.score??b.score)||0)),intel?.confidence??(b.confidence==null?null:Math.max(0,Math.min(1,Number(b.confidence)))),clean(b.notes,4000),clean(b.consent_basis,300)).run();if(b.source_url)await db.prepare("INSERT INTO marketing_lead_sources(id,lead_id,source_name,source_url,evidence) VALUES(?,?,?,?,?)").bind(id(),leadId,clean(b.source_name,100)||"Manual",clean(b.source_url,1000),clean(b.evidence,2000)).run();await db.prepare("INSERT INTO marketing_audit_log(id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?)").bind(id(),"create","lead",leadId,JSON.stringify({company_name:company})).run();return json({ok:true,id:leadId},201);}
if(kind==="campaign"){const name=clean(b.name,180);if(!name)return json({ok:false,error:"Campaign name is required."},400);const campaignId=id();const channel=["email","whatsapp","social","seo","other"].includes(b.channel)?b.channel:"other";await db.prepare("INSERT INTO marketing_campaigns(id,name,channel,objective,status,starts_at,ends_at) VALUES(?,?,?,?,?,?,?)").bind(campaignId,name,channel,clean(b.objective,1000),"draft",clean(b.starts_at,50)||null,clean(b.ends_at,50)||null).run();return json({ok:true,id:campaignId},201);}
if(kind==="content"){const body=clean(b.body,12000);if(!body)return json({ok:false,error:"Content draft is required."},400);const contentId=id();const channel=["facebook","instagram","linkedin","x","email","whatsapp","website","other"].includes(b.channel)?b.channel:"other";await db.prepare("INSERT INTO marketing_content(id,campaign_id,channel,title,body,status,scheduled_at) VALUES(?,?,?,?,?,'draft',?)").bind(contentId,clean(b.campaign_id,80)||null,channel,clean(b.title,180),body,clean(b.scheduled_at,50)||null).run();return json({ok:true,id:contentId},201);}
return json({ok:false,error:"Unsupported marketing record type."},400);}catch(e){return json({ok:false,error:"The marketing record could not be saved."},500);}}
export async function onRequestPatch({request,env}){const db=await guard(request,env);if(db instanceof Response)return db;let b;try{b=await request.json();}catch{return json({ok:false,error:"Invalid request body."},400);}const idValue=clean(b.id,80);if(!idValue)return json({ok:false,error:"Record ID is required."},400);try{if(b.kind==="lead"){const status=["new","qualified","contacted","replied","converted","rejected","suppressed"].includes(b.status)?b.status:null;if(!status)return json({ok:false,error:"Invalid lead status."},400);await db.prepare("UPDATE marketing_leads SET lead_status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,idValue).run();}else if(b.kind==="followup"){const status=["pending","done","cancelled"].includes(b.status)?b.status:null;if(!status)return json({ok:false,error:"Invalid follow-up status."},400);await db.prepare("UPDATE marketing_followups SET status=?,completed_at=CASE WHEN ?='done' THEN CURRENT_TIMESTAMP ELSE completed_at END WHERE id=?").bind(status,status,idValue).run();}else if(b.kind==="content"){const status=["draft","approved","cancelled"].includes(b.status)?b.status:null;if(!status)return json({ok:false,error:"Invalid content status."},400);await db.prepare("UPDATE marketing_content SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,idValue).run();}else return json({ok:false,error:"Unsupported update."},400);await db.prepare("INSERT INTO marketing_audit_log(id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?)").bind(id(),"update",clean(b.kind,40),idValue,JSON.stringify({status:b.status})).run();return json({ok:true});}catch(e){return json({ok:false,error:"The marketing update could not be saved."},500);}}
