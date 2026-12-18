/* GCM OS | campaign-worker/worker.js | v1.0.0
 * Status: staged, not deployed | Phase 4 Step 3
 * Purpose: isolated public campaign intake; no CRM mutation or reads returned.
 */
const origin = "https://globalconceptsmedia.com";
const campaign = "second-set-of-eyes-2027";
const prices = Object.freeze({gbp:9900,website:14900,competitive:14900,advertising:19900,comprehensive:24900});
const events = new Set(["page_view","offer_details_opened","offer_interest_clicked","inquiry_started"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const headers = {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};
const reply = (status, data) => new Response(JSON.stringify(data),{status,headers});
const field = (v,n) => typeof v === "string" && v.trim().length <= n ? v.trim() : "";
const sourceField = v => /^[a-z0-9_-]{1,64}$/i.test(v || "") ? v : null;
async function body(request) {
  const reader=request.body?.getReader();
  if(!reader) throw new Error("body");
  const chunks=[]; let size=0;
  while(true){const {done,value}=await reader.read(); if(done)break; size+=value.length; if(size>8192){await reader.cancel();throw new Error("size");}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function verify(token,env){
  if(!env.TURNSTILE_SECRET || !token)return false;
  const r=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token})});
  const v=await r.json();
  return v.success===true && v.hostname==="globalconceptsmedia.com" && v.action==="campaign";
}
export default {async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(!["/event","/inquiry"].includes(path))return reply(404,{ok:false});
  if(request.headers.get("Origin")!==origin)return reply(403,{ok:false});
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(request.method!=="POST")return reply(405,{ok:false});
  if(env.CAMPAIGN_ENABLED!=="true" || !env.DB || !env.TURNSTILE_SECRET)return reply(503,{ok:false});
  if(!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json"))return reply(415,{ok:false});
  let b;try{b=await body(request);}catch{return reply(400,{ok:false});}
  if(!b || typeof b!=="object" || Array.isArray(b) || !uuid.test(b.key||"") || !uuid.test(b.session||""))return reply(400,{ok:false});
  const offer=Object.hasOwn(prices,b.offer)?b.offer:null;
  try{
    if(!await verify(field(b.challenge,2048),env))return reply(403,{ok:false,error:"Verification required"});
    let link=null;
    if(b.token){
      if(typeof b.token!=="string" || !/^[A-Za-z0-9_-]{32,128}$/.test(b.token))return reply(400,{ok:false});
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(b.token));
      const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
      link=await env.DB.prepare("SELECT id,source,medium,content FROM crm_campaign_links WHERE campaign_key=? AND link_token=? AND status='active' AND (expires_at IS NULL OR datetime(expires_at)>CURRENT_TIMESTAMP)").bind(campaign,hash).first();
    }
    const attribution=[link?.source??sourceField(b.source),link?.medium??sourceField(b.medium),link?.content??sourceField(b.content)];
    if(path==="/event"){
      if(!events.has(b.event) || (b.event!=="page_view" && !offer))return reply(400,{ok:false});
      await env.DB.prepare("INSERT INTO crm_campaign_events(event_key,campaign_key,link_id,session_key,event_type,offer_key,source,medium,content,traffic_class) VALUES(?,?,?,?,?,?,?,?,?,'unverified') ON CONFLICT(event_key) DO NOTHING").bind(b.key,campaign,link?.id??null,b.session,b.event,offer,...attribution).run();
      return reply(200,{ok:true});
    }
    const business=field(b.business,200),name=field(b.name,120),email=field(b.email,254);
    if(!offer||!business||!name||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||b.permission!==true)return reply(400,{ok:false,error:"Required inquiry fields missing"});
    const test=env.CAMPAIGN_TEST_MODE==="true"?1:0;
    await env.DB.prepare("INSERT INTO crm_campaign_inquiries(inquiry_key,campaign_key,link_id,session_key,offer_key,quoted_price_cents,business_name,contact_name,contact_email,contact_phone,website,message,source,medium,content,contact_permission_at,privacy_version,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP,?,?) ON CONFLICT(inquiry_key) DO NOTHING").bind(b.key,campaign,link?.id??null,b.session,offer,prices[offer],business,name,email,field(b.phone,50)||null,field(b.website,300)||null,field(b.message,2000)||null,...attribution,"campaign-v1",test).run();
    return reply(200,{ok:true});
  }catch{console.error("Campaign intake failed");return reply(503,{ok:false,error:"Please try again later"});}
}};
