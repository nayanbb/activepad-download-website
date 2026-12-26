import {createHmac} from 'node:crypto';
import {compare,peer,makeTransport,makeServerConnection} from './sync.mjs';
const slots={original:'yaqyhurlylhkmeslgvvk',alternative:'imlaihqihovqlrlrxott'};
const day=86400000;
export function classify(a,b,source){
 const sub=a.subscriptions[0],paid=a.verified_payments;
 if(a.subscriptions.length!==1||!a.google_subject||!a.email_confirmed_at||!a.user_id||!a.identity_id||!a.email||!sub?.id||sub.status!=='active'||sub.amount!==15||sub.currency!=='INR'||!paid.length)return null;
 const prior=new Set(b?.verified_payments.map(p=>p.id));
 const added=paid.filter(p=>!prior.has(p.id));
 if(!added.length||new Set(paid.map(p=>p.id)).size!==paid.length||added.some(p=>!p.id||p.subscription_id!==sub.id||p.gateway_name!=='PAYU'||!p.gateway_payment_id||!p.gateway_order_id||p.amount!==15||p.currency!=='INR'||!Number.isFinite(Date.parse(p.verified_at))))return null;
 if(!b)return source==='original'&&added.length===1&&Date.parse(sub.expires_at)-Date.parse(sub.started_at)===31*day?'new':null;
 const old=b.subscriptions[0];
 if(a.user_id!==b.user_id||b.subscriptions.length!==1||old.status!=='active'||old.id!==sub.id||old.plan_id!==sub.plan_id||old.started_at!==sub.started_at||Date.parse(sub.expires_at)-Date.parse(old.expires_at)!==added.length*31*day)return null;
 return 'renewal';
}
export async function reconcile(source,token=null,env=process.env,fetcher=fetch,now=Date.now()){
 const target=peer(source),from=makeTransport(source,env,fetcher),to=makeTransport(target,env,fetcher);
 const [a,b]=await Promise.all([from('export_premium_continuity_v1'),to('export_premium_continuity_v1')]);
 for(const [snap,slot] of [[a,source],[b,target]]){
  if(snap.source_project!==slots[slot]||snap.format!==1||snap.exported_count!==snap.accounts.length||!(Math.abs(Date.parse(snap.snapshot_utc)-now)<120000))throw Error('Snapshot unavailable or stale');
 }
 const {counts,actions}=compare(a,b);
 const work=[];
 for(const m of actions){
  const local=b.accounts.find(x=>x.google_subject===m.google_subject);
  const kind=classify(m,local,source);
  if(!kind||!(Date.parse(m.subscriptions[0].expires_at)>now))continue;
  const prior=new Set(local?.verified_payments.map(p=>p.id));
  work.push({m,kind,old:local?.subscriptions[0]?.expires_at??null,added:m.verified_payments.filter(p=>!prior.has(p.id))});
 }
 const blocked=[a,b].some(v=>v.recent_pending_count!==0||v.unlinked_verified_count!==0)||counts.conflicts>0;
 const allowed=source==='original'||REVERSE_ENABLED;
 const ready=allowed&&!blocked?work.slice(0,5):[];
 const mac=(time)=>createHmac('sha256',env.ADMIN_SESSION_SECRET).update(JSON.stringify([source,time,ready])).digest('hex');
 const summary={...counts,source,target,planned:actions.length,eligible:ready.length,review:actions.length-work.length,blocked,allowed,applied:0,receipts:0,failed:0,preview:token===null};
 if(token===null)return {...summary,token:ready.length?now+'.'+mac(now):null};
 const time=Number(String(token).split('.')[0]);
 if(!ready.length||!Number.isSafeInteger(time)||time>now||now-time>120000||token!==time+'.'+mac(time))throw Error('Refresh preview');
 let audit=true;
 for(const w of ready){
  try{
   const response=await to('admin_sync_premium_v2',{p_snapshot:a.snapshot_utc,p_member:w.m,p_expected:w.old});
   if(response?.result!=='applied'||response.receipts!==w.added.length)throw Error('Unconfirmed');
   summary.applied++;summary.receipts+=response.receipts;
  }catch{summary.failed++;break}
 }
 if(summary.applied&&target==='original'){
  try{
   const {project,headers}=makeServerConnection('alternative',env);
   const r=await fetcher('https://'+project+'.supabase.co/rest/v1/continuity_admin_events_v1',{method:'POST',headers,body:JSON.stringify({kind:'sync_copy',slot:target,accounts:summary.applied,receipts:summary.receipts}),signal:AbortSignal.timeout(6000)});
   audit=r.ok;
  }catch{audit=false}
 }
 return {...summary,audit};
}
const REVERSE_ENABLED=false;
