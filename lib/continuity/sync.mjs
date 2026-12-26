// Server only. Do not import into a browser bundle. No secrets or customer records in logs.
const projects = Object.freeze({original:'yaqyhurlylhkmeslgvvk',alternative:'imlaihqihovqlrlrxott'});
export const peer = slot => slot==='original'?'alternative':slot==='alternative'?'original':(()=>{throw Error('Invalid backend')})();
const stamp = s=>Date.parse(s);
const expiry = m=>Math.max(0,...m.subscriptions.filter(s=>s.status==='active'||s.status==='expired').map(s=>stamp(s.expires_at)||0));
const ids = m=>new Set(m.verified_payments.map(p=>p.id));
const difference = (a,b)=>[...a].filter(k=>!b.has(k));
export function compare(source,target) {
 const srcMap=new Map(source.accounts.map(a=>[a.google_subject,a]));
 const dstMap=new Map(target.accounts.map(a=>[a.google_subject,a]));
 if(srcMap.size!==source.accounts.length||dstMap.size!==target.accounts.length) throw Error('Duplicate Google identity');
 if(source.eligible_count!==source.exported_count||target.eligible_count!==target.exported_count) throw Error('Unexportable premium identities; review required');
 const actions=[], counts={source:srcMap.size,target:dstMap.size,missing:0,receiptsMissing:0,destinationAhead:0,independent:0,conflicts:0,matching:0};
 for(const [subject,a] of srcMap){
  const b=dstMap.get(subject);
  if(!b){counts.missing++;counts.receiptsMissing+=a.verified_payments.length;actions.push(a);continue;}
  const missing=difference(ids(a),ids(b)),extra=difference(ids(b),ids(a));
  const prior = new Map(b.verified_payments.map(p=>[p.id,p]));
  const conflictingEvidence=a.verified_payments.some(p=>{const r=prior.get(p.id);return r && ['subscription_id','gateway_name','gateway_order_id','gateway_payment_id','gateway_utr','amount','currency','verified_at'].some(k=>p[k]!==r[k]);});
  if(conflictingEvidence||ids(a).size!==a.verified_payments.length||ids(b).size!==b.verified_payments.length){counts.conflicts++;continue;}
  const as=new Map(a.subscriptions.map(s=>[s.id,s]));
  const bs=new Map(b.subscriptions.map(s=>[s.id,s]));
  const sameState=as.size===bs.size&&[...as].every(([id,s])=>{
    let t=bs.get(id);return t&&s.status===t.status&&s.started_at===t.started_at&&s.expires_at===t.expires_at;
  });
  const sameReceipts = missing.length===0&&extra.length===0&&a.verified_payments.every(p=>{
    const q=b.verified_payments.find(x=>x.id===p.id); return q&&['subscription_id','gateway_name','gateway_order_id','gateway_payment_id','gateway_utr','amount','currency','verified_at'].every(k=>p[k]===q[k]);
  });
  if(sameState&&sameReceipts){counts.matching++;continue;}
  if(extra.length){
    // Never try to combine two independently purchased extensions using max(expiry).
    if(!missing.length&&expiry(b)>=expiry(a)){counts.destinationAhead++;continue;}
    counts.conflicts++;continue;
  }
  if(expiry(b)>expiry(a)){counts.destinationAhead++;continue;}
  counts.receiptsMissing+=missing.length;
  actions.push(a);
 }
 for(const subject of dstMap.keys()) if(!srcMap.has(subject)) counts.independent++;
 return {counts,actions};
}
export function makeServerConnection(slot,env=process.env){
 if(typeof window!=='undefined') throw Error('Server only');
 const project=projects[slot];
 if(!project) throw Error('Invalid backend');
 const existingOriginal=slot==='original' && /^https:\/\/yaqyhurlylhkmeslgvvk\.supabase\.co\/?$/.test(env.NEXT_PUBLIC_SUPABASE_URL?.trim()??'') ? env.SUPABASE_SERVICE_ROLE_KEY : undefined;
 const key=(env[slot==='original'?'ACTIVEPAD_ORIGINAL_SERVICE_KEY':'ACTIVEPAD_ALTERNATIVE_SERVICE_KEY']??existingOriginal)?.trim();
 if(!key||!(/^(sb_secret_|eyJ)/.test(key))) throw Error('Server credential not configured');
 const headers={apikey:key,'Content-Type':'application/json'};
 if(key.startsWith('eyJ')) headers.Authorization='Bearer '+key;
 return {project,headers};
}
export function makeTransport(slot,env=process.env,fetcher=fetch){
 const {project,headers}=makeServerConnection(slot,env);
 return async (rpc,args={})=>{
  const res=await fetcher('https://'+project+'.supabase.co/rest/v1/rpc/'+rpc,{
    method:'POST',headers,body:JSON.stringify(args),cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!res.ok) throw Error('Backend request failed (HTTP '+res.status+')');
  return await res.json();
 };
}
/** @param {"original"|"alternative"} source */
export async function inspectContinuity(source,env=process.env,fetcher=fetch){
 async function one(slot){
  let tx;
  try{tx=makeTransport(slot,env,fetcher)}catch{return {health:{state:'not_configured'},snapshot:null}}
  try{
   const s=await tx('export_premium_continuity_v1');
   if(s.format!==1||s.source_project!==projects[slot]||!Array.isArray(s.accounts))throw Error('Unexpected source');
   const linkedReceipts=s.accounts.reduce((n,a)=>n+a.verified_payments.length,0);
   const at=Date.parse(s.snapshot_utc);
   if(!Number.isFinite(at)||!Number.isSafeInteger(s.eligible_count)||!Number.isSafeInteger(s.exported_count)||s.exported_count!==s.accounts.length)throw Error('Invalid snapshot counts');
   // Classify unique exported Google accounts, not subscription rows.
   const complete=s.eligible_count===s.exported_count&&new Set(s.accounts.map(a=>a.google_subject)).size===s.accounts.length;
   const expiries=s.accounts.map(a=>Math.max(0,...a.subscriptions.filter(s=>s.status==='active').map(s=>stamp(s.expires_at)||0)));
   const active=complete?expiries.filter(t=>t>at).length:null;
   const expiringSoon=complete?expiries.filter(t=>t>at&&t<=at+7*86400000).length:null;
   return {health:{state:'available',eligible:s.eligible_count,exported:s.exported_count,active,inactive:complete?s.exported_count-active:null,expiringSoon,linkedReceipts,pending:s.recent_pending_count,unlinkedVerified:s.unlinked_verified_count,asOf:s.snapshot_utc},snapshot:s};
  }catch{return {health:{state:'unavailable'},snapshot:null}}
 }
 const [original,alternative]=await Promise.all([one('original'),one('alternative')]);
 const all={original,alternative},s=all[source].snapshot,t=all[peer(source)].snapshot;
 let summary=null,directions=null;
 if(s&&t)try{
   const oneWay=(a,b)=>{const {counts,actions}=compare(a,b);return {...counts,planned:actions.length,recentPending:a.recent_pending_count,unlinkedVerified:a.unlinked_verified_count,targetUnlinkedVerified:b.unlinked_verified_count,targetRecentPending:b.recent_pending_count,snapshotUtc:a.snapshot_utc};};
   directions={original:oneWay(original.snapshot,alternative.snapshot),alternative:oneWay(alternative.snapshot,original.snapshot)};
   summary=directions[source];
 }catch{/* manual reconciliation required */}
 return {health:{original:original.health,alternative:alternative.health},summary,directions};
}
export function makeContinuity({original,alternative}) {
 const tx={original,alternative}; 
 async function snapshots(){
   const [a,b]=await Promise.all([original('export_premium_continuity_v1'),alternative('export_premium_continuity_v1')]);
   for(const [slot,v] of [['original',a],['alternative',b]]) {
    if(v.format!==1||v.source_project!==projects[slot]||!Array.isArray(v.accounts)) throw Error('Unexpected or mismatched source');
   }
   return {original:a,alternative:b};
 }
 return {
  async status(source){
   const all=await snapshots(),target=peer(source);
   return {...compare(all[source],all[target]).counts,recentPending:all[source].recent_pending_count,
    unlinkedVerified:all[source].unlinked_verified_count,targetRecentPending:all[target].recent_pending_count,snapshotUtc:all[source].snapshot_utc};
  },
  /** @param {"original"|"alternative"} source @param {{configuredActive?:"original"|"alternative",preview?:boolean}} options */
  async sync(source,{configuredActive,preview=false}={}){
   // This value must come from server-side independent configuration, not the admin's request body.
   if(source!==configuredActive) throw Error('Source is not the configured active backend');
   const all=await snapshots(),target=peer(source),s=all[source];
   const {counts,actions}=compare(s,all[target]);let applied=0,failed=0;
   if(!preview) {
    // Serial, atomic per-account RPCs. A failed account stays untouched; no automatic switch.
    for(const member of actions){
     try {
      const result=await tx[target]('receive_premium_continuity_v1',{p_source:s.source_project,p_snapshot_utc:s.snapshot_utc,p_member:member});
      if(!['applied','already_applied'].includes(result?.result))throw Error('Unexpected response');
      applied++;
     }catch{failed++;}
    }
   }
   return {...counts,planned:actions.length,applied,failed,preview,source,target,
    pending:s.recent_pending_count,targetPending:all[target].recent_pending_count,
    unlinkedVerified:s.unlinked_verified_count,
    // An admin still needs to verify that old order creation is frozen, callbacks drain, and a fresh comparison passes.
    switchPerformed:false};
  }
 };
}
