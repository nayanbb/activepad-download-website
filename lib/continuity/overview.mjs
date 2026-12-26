// Service-role, server-only aggregate reads. Never return payment rows, keys or identifiers.
import {makeServerConnection} from './sync.mjs';
const slots=['original','alternative'];
export async function readCount(connection,table,filters,fetcher=fetch){
 const {project,headers}=connection;
 if(!['premium_payments','profiles','premium_patch_catalog'].includes(table))throw Error('Invalid table');
 const q=new URLSearchParams({select:'id',limit:'1',...filters});
 const res=await fetcher('https://'+project+'.supabase.co/rest/v1/'+table+'?'+q.toString(),{
   method:'HEAD',headers:{...headers,Prefer:'count=exact'},cache:'no-store',signal:AbortSignal.timeout(10000)
 });
 const range=res.headers.get('content-range');
 const match=range?.match(/^(?:\*|\d+-\d+)\/(\d+)$/);
 const n=match?Number(match[1]):NaN;
 if((!res.ok&&!(res.status===416&&n===0))||!Number.isSafeInteger(n)||n<0)throw Error('Count unavailable');
 return n;
}
export async function readOverview(slot,env=process.env,fetcher=fetch,now=new Date()){
 let conn;
 try{conn=makeServerConnection(slot,env)}catch{return {state:'not_configured',asOf:null,counts:null}}
 const paid={payment_status:'eq.paid',verification_status:'eq.verified'};
 const queries={
  totalPayments:['premium_payments',{}],
  verifiedPaid:['premium_payments',paid],
  pending:['premium_payments',{payment_status:'eq.pending'}],
  openPending:['premium_payments',{payment_status:'eq.pending',order_expires_at:'gt.'+now.toISOString()}],
  cancelled:['premium_payments',{payment_status:'eq.cancelled'}],
  failed:['premium_payments',{payment_status:'eq.failed'}],
  paidUnlinked:['premium_payments',{...paid,subscription_id:'is.null'}],
  profiles:['profiles',{}],
  premiumPatches:['premium_patch_catalog',{is_active:'eq.true'}],
 };
 const entries=await Promise.all(Object.entries(queries).map(async ([key,[table,filters]])=>{
   try{return [key,await readCount(conn,table,filters,fetcher)]}catch{return [key,null]}
 }));
 const counts=Object.fromEntries(entries),good=Object.values(counts).filter(x=>x!==null).length;
 return {state:good===0?'unavailable':good===entries.length?'available':'partial',asOf:now.toISOString(),counts};
}
export async function readAllOverview(env=process.env,fetcher=fetch,now=new Date()){
 const [original,alternative]=await Promise.all(slots.map(slot=>readOverview(slot,env,fetcher,now)));
 return {original,alternative};
}
