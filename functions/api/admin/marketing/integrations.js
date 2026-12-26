import { getDb } from "../../_db.js";
import { isAdmin } from "../../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestGet({request,env}){
  if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
  const origin=request.headers.get("Origin");
  if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
  if(!getDb(env))return json({ok:false,error:"Marketing D1 database is not configured."},503);
  const googleOAuth=Boolean(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET&&env.GOOGLE_REFRESH_TOKEN);
  const bingWebmaster=Boolean(env.BING_WEBMASTER_API_KEY);
  const microsoftAds=Boolean(env.MICROSOFT_ADS_CLIENT_ID&&env.MICROSOFT_ADS_CLIENT_SECRET&&env.MICROSOFT_ADS_REFRESH_TOKEN&&env.MICROSOFT_ADS_DEVELOPER_TOKEN);
  return json({ok:true,integrations:[
    {id:"google-search-console",name:"Google Search Console",configured:googleOAuth,requirements:["GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN"],note:"Requires Google OAuth with the webmasters.readonly scope and verified site access."},
    {id:"google-ads",name:"Google Ads",configured:googleOAuth&&Boolean(env.GOOGLE_ADS_API_ENABLED),requirements:["GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN","GOOGLE_ADS_API_ENABLED"],note:"Uses Google OAuth with the adwords scope and API access enabled in the same Google Cloud project."},
    {id:"bing-webmaster",name:"Bing Webmaster Tools",configured:bingWebmaster,requirements:["BING_WEBMASTER_API_KEY"],note:"The API key belongs to a Bing Webmaster user; each website must be added and verified there."},
    {id:"microsoft-ads",name:"Microsoft Advertising",configured:microsoftAds,requirements:["MICROSOFT_ADS_CLIENT_ID","MICROSOFT_ADS_CLIENT_SECRET","MICROSOFT_ADS_REFRESH_TOKEN","MICROSOFT_ADS_DEVELOPER_TOKEN"],note:"Requires Microsoft OAuth consent, a refresh token and an approved Microsoft Advertising developer token."}
  ],connectionTested:false,message:"Configuration readiness only. Live API authentication and data sync have not yet been tested."});
}