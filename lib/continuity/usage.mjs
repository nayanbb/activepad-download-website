// Billing API is independent of the Supabase data API; never use project service keys here.
// Current official endpoints (alpha): /v2/organizations/{slug}/billing/subscription,
// /v2/organizations/{slug}/usage/meters/egress. Neither changes billing or backend state.
export const billingOrganizations = Object.freeze({
 original:{slug:'qlcxkybjzdjdvhoxcfjq',tokenName:'ACTIVEPAD_ORIGINAL_BILLING_TOKEN'},
 alternative:{slug:'sfnptrexshxtjvhiivpx',tokenName:'ACTIVEPAD_ALTERNATIVE_BILLING_TOKEN'}
});
const isNum=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const variants=['cached','uncached'];
const limits={cached:5,uncached:5}; // verified Free plan allowance; not a usage estimate.
const base=slot=>({scope:'organization',organization:billingOrganizations[slot].slug,plan:'free',limits});
export async function readUsage(slot,env=process.env,fetcher=fetch,now=new Date()){
 if(typeof window!=='undefined')throw Error('Server only');
 const spec=billingOrganizations[slot];
 if(!spec)throw Error('Invalid backend');
 const token=env[spec.tokenName]?.trim();
 if(!token)return {...base(slot),state:'not_configured'};
 const endpoint='https://api.supabase.com/v2/organizations/'+spec.slug;
 async function get(path){
  const r=await fetcher(endpoint+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!r.ok){const e=Error('Billing request failed');e.status=r.status;throw e}
  return r.json();
 }
 try{
  const response=await get('/billing/subscription');
  const sub=response?.data?.attributes;
  if(response?.data?.type!=='billing_subscription'||response?.data?.id!==spec.slug||!sub)throw Error('Unexpected billing response');
  const start=new Date(sub.billing_cycle?.start),end=new Date(sub.billing_cycle?.end);
  if(!Number.isFinite(+start)||!Number.isFinite(+end)||+start>+now||+end<=+now||+end-+start>60*86400000)throw Error('Invalid billing window');
  const query=new URLSearchParams({start_at:start.toISOString(),end_at:now.toISOString()});
  const out=await get('/usage/meters/egress?'+query);
  const a=out?.data?.attributes;
  if(out?.data?.type!=='organization_usage_meter'||out?.data?.id!=='egress'||a?.aggregation!=='sum'||!Array.isArray(a.summary?.variants))throw Error('Unexpected meter response');
  const ratio={};
  for(const v of variants){
   const matches=(sub.rates??[]).filter(r=>r.meter==='egress'&&r.variant===v&&r.unit?.name==='GB'&&isNum(r.unit.base_units)&&r.unit.base_units>0&&(!r.effective_to||Date.parse(r.effective_to)>+now));
   if(matches.length!==1)throw Error('Unrecognized billing rate');
   const rate=matches[0],summary=a.summary.variants.filter(x=>x.variant===v);
   if(summary.length!==1||!isNum(summary[0].quantity)||rate.included?.scope!=='organization'||!isNum(rate.included?.quantity))throw Error('Unrecognized billing meter');
   const used=summary[0].quantity/rate.unit.base_units,limit=rate.included.quantity/rate.unit.base_units;
   if(limit<=0)throw Error('Unrecognized quota');
   ratio[v]={used,limit,remaining:Math.max(0,limit-used),percent:100*used/limit};
  }
  const daily=Array.isArray(a.buckets)?a.buckets.slice(-31).map(b=>{
   const entry={date:typeof b.start_at==='string'&&Number.isFinite(Date.parse(b.start_at))?b.start_at:null};
   for(const v of variants){const row=b.variants?.find(x=>x.variant===v),rate=sub.rates.find(r=>r.meter==='egress'&&r.variant===v&&r.unit?.name==='GB'&&r.unit.base_units>0&&(!r.effective_to||Date.parse(r.effective_to)>+now));entry[v]=isNum(row?.quantity)?row.quantity/rate.unit.base_units:null;}
   return entry;
  }).filter(b=>b.date):[];
  return {...base(slot),state:'available',plan:typeof sub.plan?.id==='string'?sub.plan.id:'unknown',periodStart:start.toISOString(),periodEnd:end.toISOString(),asOf:now.toISOString(),metrics:ratio,daily};
 }catch(e){
  return {...base(slot),state:e.status===401||e.status===403?'permission_denied':e.status===429?'rate_limited':'unavailable'};
 }
}
export async function readAllUsage(env=process.env,fetcher=fetch,now=new Date()){
 const [original,alternative]=await Promise.all([readUsage('original',env,fetcher,now),readUsage('alternative',env,fetcher,now)]);
 return {original,alternative};
}
