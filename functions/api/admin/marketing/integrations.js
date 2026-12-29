import { isAdmin } from "../../_auth.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
export async function onRequestGet({request,env}){
  if(!await isAdmin(request,env))return json({ok:false,error:"Administrator sign-in required."},401);
  const origin=request.headers.get("Origin");
  if(origin&&origin!==new URL(request.url).origin)return json({ok:false,error:"Invalid request origin."},403);
  const searchConsole=Boolean((env.GOOGLE_SEARCH_CONSOLE_CLIENT_ID||env.GOOGLE_CLIENT_ID)&&(env.GOOGLE_SEARCH_CONSOLE_CLIENT_SECRET||env.GOOGLE_CLIENT_SECRET)&&env.GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN);
  const businessProfile=Boolean(env.GOOGLE_BUSINESS_PROFILE_API_APPROVED&&env.GOOGLE_BUSINESS_PROFILE_REFRESH_TOKEN);
  return json({ok:true,integrations:[
    {id:"google-search-console",name:"Google Search Console",configured:searchConsole,requirements:["GOOGLE_SEARCH_CONSOLE_CLIENT_ID","GOOGLE_SEARCH_CONSOLE_CLIENT_SECRET","GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN","GOOGLE_SEARCH_CONSOLE_SITE_URL"],note:"Free organic search performance and sitemap submission. Requires verified Zuri property and OAuth webmasters scope."},
    {id:"google-business-profile",name:"Google Business Profile",configured:businessProfile,requirements:["Google API approval","GOOGLE_BUSINESS_PROFILE_API_APPROVED","GOOGLE_BUSINESS_PROFILE_REFRESH_TOKEN"],note:"Free business updates on Google Search and Maps. Google must approve API access and Zuri must own or be authorised to manage the verified profile. Not connected until those requirements are met."}
  ],paidAdvertisingEnabled:false,connectionTested:false,message:"Organic Google tools only. Search Console configuration is tested when a live report is requested; Business Profile remains approval-gated. No paid advertising, campaign budgets or ad spend are enabled."});
}
