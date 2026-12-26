import {makeServerConnection} from './sync.mjs';
const table='continuity_admin_events_v1';
const select='id,created_at,kind,slot,cached_gb,uncached_gb,reset_date,accounts,receipts';
const validSlot=s=>s==='original'||s==='alternative';
const validGB=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1e6;
export function validateManualRecord(body,now=new Date()){
 if(!body||!validSlot(body.slot))throw Error('Invalid organization.');
 if(body.action==='clear_usage')return {kind:'usage_cleared',slot:body.slot};
 if(body.action!=='save_usage'||!validGB(body.cached)||!validGB(body.uncached)||typeof body.reset!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(body.reset))throw Error('Enter both nonnegative GB values and the official reset date.');
 const reset=new Date(body.reset+'T00:00:00Z');
 if(!Number.isFinite(+reset)||reset.toISOString().slice(0,10)!==body.reset||+new Date(body.reset+'T00:00:00+05:30')<=+now)throw Error('Enter a valid future reset date.');
 return {kind:'usage_snapshot',slot:body.slot,cached_gb:Math.round(body.cached*1000)/1000,uncached_gb:Math.round(body.uncached*1000)/1000,reset_date:body.reset};
}
function connection(env,fetcher){
 const {project,headers}=makeServerConnection('alternative',env);
 const base='https://'+project+'.supabase.co/rest/v1/'+table;
 return async(query,method='GET',body=undefined)=>{
   const res=await fetcher(base+'?'+new URLSearchParams(query),{method,headers:{...headers,...(method==='POST'?{Prefer:'return=representation'}:{})},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!res.ok)throw Error('Manual records unavailable');
   const rows=await res.json();
   if(!Array.isArray(rows))throw Error('Unexpected records response');
   return rows;
 };
}
export async function readRecords(env=process.env,fetcher=fetch){
 try{
  const request=connection(env,fetcher);
  const common={select,order:'created_at.desc,id.desc'};
  const latest=slot=>request({...common,slot:'eq.'+slot,kind:'in.(usage_snapshot,usage_cleared)',limit:'1'});
  const [o,a,history]=await Promise.all([latest('original'),latest('alternative'),request({...common,limit:'30'})]);
  return {state:'available',latest:{original:o[0]??null,alternative:a[0]??null},history};
 }catch{return {state:'unavailable',latest:null,history:[]}}
}
export async function appendManualRecord(body,env=process.env,fetcher=fetch,now=new Date()){
 const record=validateManualRecord(body,now);
 const request=connection(env,fetcher);
 const rows=await request({select},'POST',record);
 if(rows.length!==1||rows[0].kind!==record.kind||rows[0].slot!==record.slot)throw Error('Could not confirm saved record.');
 return rows[0];
}
