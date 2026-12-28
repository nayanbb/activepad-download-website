"use client";
import {useCallback,useEffect,useState} from "react";
import {Activity, AlertTriangle, ArrowDownToLine, ArrowRightLeft, CheckCircle2, Clock3, Database, ExternalLink, HardDrive, Info, LockKeyhole, RefreshCw, ShieldCheck, WalletCards} from "lucide-react";
import {adminFetch,safeParseApiResponse} from "@/lib/admin-client-api";
import styles from "./ContinuityPanel.module.css";
type Slot="original"|"alternative";
type Config={active:Slot;mode:"normal"|"maintenance";epoch:number;publishDownload:boolean;downloadUrl:string;releaseVersion:string;releaseName:string};
type Health={state:string;eligible?:number;exported?:number;active?:number|null;inactive?:number|null;expiringSoon?:number|null;linkedReceipts?:number;pending?:number;unlinkedVerified?:number;asOf?:string};
type Overview={state:string;asOf?:string|null;counts?:Record<string,number|null>|null};
type Direction=Record<string,number|string>;
type Data={health?:Record<Slot,Health>|null;overview?:Record<Slot,Overview>|null;config?:Config|null;summary?:Direction|null;directions?:Record<Slot,Direction>|null;summarySource?:Slot;result?:Record<string,unknown>;error?:string|null;writesEnabled?:boolean;switchAvailable?:boolean};
type Metric={used:number;limit:number;remaining:number;percent:number};
type Usage={state:string;organization:string;plan:string;scope:string;limits:Record<string,number>;periodStart?:string;periodEnd?:string;asOf?:string;metrics?:Record<"cached"|"uncached",Metric>;daily?:{date:string;cached:number|null;uncached:number|null}[]};
type Manual={cached:number;uncached:number;reset:string;asOf:string;shared?:boolean};
type AdminRecord={id:string;created_at:string;kind:"usage_snapshot"|"usage_cleared"|"sync_copy";slot:Slot;cached_gb:number|null;uncached_gb:number|null;reset_date:string|null;accounts:number|null;receipts:number|null};
type Records={state:"available"|"unavailable";latest:Record<Slot,AdminRecord|null>|null;history:AdminRecord[]};
const slots:Slot[]=["original","alternative"];
const DB:Record<Slot,{title:string;ref:string;org:string}>={original:{title:"Original",ref:"yaqyhurlylhkmeslgvvk",org:"qlcxkybjzdjdvhoxcfjq"},alternative:{title:"Alternative",ref:"imlaihqihovqlrlrxott",org:"sfnptrexshxtjvhiivpx"}};
const fmt=(n:unknown)=>typeof n==="number"&&Number.isFinite(n)?n.toLocaleString("en-IN",{maximumFractionDigits:2}):"—";
const dt=(v?:string)=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString("en-IN",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"})+" IST":"—";
const isNumber=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
function Meter({label,metric}:{label:string;metric?:Metric}){
 const percent=metric?.percent;
 const tone=percent===undefined?"":percent>=90?styles.critical:percent>=75?styles.warning:styles.good;
 return <div className={styles.meter}><div className={styles.meterTop}><strong>{label}</strong><span className={tone}>{metric?fmt(percent)+"%":"Not measured"}</span></div>
  <div className={styles.meterValue}>{metric?<><b>{fmt(metric.used)}</b> / {fmt(metric.limit)} GB</>:<><b>—</b> / 5 GB Free quota</>}</div>
  <div className={styles.track} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent===undefined?undefined:Math.min(100,percent)} aria-valuetext={metric?fmt(percent)+" percent used":"Usage not measured"}><div className={styles.fill+" "+tone} style={{width:Math.min(100,percent??0)+"%"}}/></div>
  <span className={styles.micro}>{metric?percent!>=100?"Quota reached or exceeded":fmt(metric.remaining)+" GB remaining":"Billing usage not connected"}</span>
 </div>;
}
function UsageCard({slot,usage,record,onChange}:{slot:Slot;usage?:Usage;record?:AdminRecord|null;onChange:()=>void}){
 const [manual,setManual]=useState<Manual|null>(null),[cached,setCached]=useState(""),[uncached,setUncached]=useState(""),[reset,setReset]=useState(""),[msg,setMsg]=useState(""),[saving,setSaving]=useState(false);
 const key="activepad-egress-snapshot-v1:"+DB[slot].org;
 useEffect(()=>{try{const x=JSON.parse(localStorage.getItem(key)||"null");if(x&&isNumber(x.cached)&&isNumber(x.uncached)&&Number.isFinite(Date.parse(x.reset))&&Number.isFinite(Date.parse(x.asOf))){setManual(x);setCached(String(x.cached));setUncached(String(x.uncached));setReset(x.reset);}}catch{/* browser storage unavailable */}},[key]);
 useEffect(()=>{
  if(!record)return;
  try{
   const local=JSON.parse(localStorage.getItem(key)||"null");if(local?.shared===false&&Date.parse(local.asOf)>Date.parse(record.created_at))return;
   if(record.kind==="usage_cleared"){localStorage.removeItem(key);setManual(null);setCached("");setUncached("");setReset("");return;}
   if(record.kind==="usage_snapshot"&&isNumber(record.cached_gb)&&isNumber(record.uncached_gb)&&record.reset_date){
    const value={cached:record.cached_gb,uncached:record.uncached_gb,reset:record.reset_date,asOf:record.created_at,shared:true};
    localStorage.setItem(key,JSON.stringify(value));setManual(value);setCached(String(value.cached));setUncached(String(value.uncached));setReset(value.reset);
   }
  }catch{/* Server reading still shown with storage disabled below. */
   if(record.kind==="usage_cleared")setManual(null);
   else if(record.kind==="usage_snapshot"&&isNumber(record.cached_gb)&&isNumber(record.uncached_gb)&&record.reset_date)setManual({cached:record.cached_gb,uncached:record.uncached_gb,reset:record.reset_date,asOf:record.created_at,shared:true});
  }
 },[key,record]);
 const live=usage?.state==="available"&&usage.metrics;
 const stale=manual?Date.parse(manual.reset+"T00:00:00+05:30")<=Date.now()||Date.now()-Date.parse(manual.asOf)>86400000:false;
 function manualMetric(v:number):Metric{return {used:v,limit:5,remaining:Math.max(0,5-v),percent:100*v/5}}
 const metrics=live?usage!.metrics:manual?{cached:manualMetric(manual.cached),uncached:manualMetric(manual.uncached)}:undefined;
 async function save(){
  const a=Number(cached),b=Number(uncached);
  if(!cached.trim()||!uncached.trim()||!isNumber(a)||!isNumber(b)||a>1000000||b>1000000||!/^\d{4}-\d{2}-\d{2}$/.test(reset)||Date.parse(reset+"T00:00:00+05:30")<=Date.now()){setMsg("Enter both usage values and a future reset date from the Supabase usage page.");return;}
  setSaving(true);
  try{
   const r=await safeParseApiResponse<{record:AdminRecord}>(await adminFetch("/api/admin/continuity/records",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"save_usage",slot,cached:a,uncached:b,reset})}),"Shared save unavailable");
   if(!r.ok||!r.data?.record)throw Error("Shared save unavailable");
   const row=r.data.record;
   const value={cached:Number(row.cached_gb),uncached:Number(row.uncached_gb),reset:row.reset_date||reset,asOf:row.created_at,shared:true};
   setManual(value);try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Optional cache */}
   setMsg("Shared snapshot saved.");onChange();
  }catch{
   const value={cached:a,uncached:b,reset,asOf:new Date().toISOString(),shared:false};
   try{localStorage.setItem(key,JSON.stringify(value));setManual(value);setMsg("Shared save not confirmed. Saved in this browser only; retry when connected.");}catch{setMsg("Could not save snapshot.");}
  }finally{setSaving(false);}
 }
 async function clear(){
  setSaving(true);
  try{
   const r=await safeParseApiResponse<{record:AdminRecord}>(await adminFetch("/api/admin/continuity/records",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"clear_usage",slot})}),"Shared clear unavailable");
   if(!r.ok||!r.data?.record)throw Error("Shared clear unavailable");
   try{localStorage.removeItem(key)}catch{/* Optional cache */}
   setManual(null);setCached("");setUncached("");setReset("");setMsg("Shared snapshot cleared.");onChange();
  }catch{setMsg("Shared clear could not be confirmed. Existing snapshot retained.");}
  finally{setSaving(false);}
 }
 const state=!usage?"Usage request unavailable":usage?.state==="permission_denied"?"Billing token denied":usage?.state==="rate_limited"?"Billing API rate-limited":usage?.state==="unavailable"?"Billing API unavailable":"Billing token not configured";
 const rows=live?(usage?.daily??[]):[];
 const max=Math.max(.01,...rows.map(r=>(r.cached??0)+(r.uncached??0)));
 return <article className={styles.usageCard}>
  <div className={styles.cardHeading}><div><h4>{DB[slot].title} organization</h4><p>{usage?.plan==="free"||!usage?"Free plan":"Plan: "+usage.plan} · organization total</p></div><span className={styles.pill+" "+(live?styles.greenPill:stale?styles.amberPill:styles.neutralPill)}>{live?"Billing API":manual?(stale?"Stale snapshot":manual.shared?"Manual · shared":"Manual · local"):"No reading"}</span></div>
  <Meter label="Cached egress" metric={metrics?.cached}/><Meter label="Uncached egress" metric={metrics?.uncached}/>
  {rows.length>0&&<div className={styles.trend}><div className={styles.micro}>Daily transfer · cached / uncached</div><div className={styles.bars} role="img" aria-label="Daily cached and uncached usage; hover bars for values">{rows.map((r,i)=><div key={r.date+i} className={styles.bar} title={r.date.slice(0,10)+": cached "+fmt(r.cached)+" GB; uncached "+fmt(r.uncached)+" GB"}><span style={{height:((r.uncached??0)/max*100)+"%",background:"#94a3b8"}}/><span style={{height:((r.cached??0)/max*100)+"%",background:"#14b8a6"}}/></div>)}</div></div>}
  <div className={styles.usageFoot}><span><Clock3 size={15}/> Reset: <strong>{live?dt(usage?.periodEnd):manual?manual.reset:"Not measured"}</strong></span><small>{live?"Fetched "+dt(usage?.asOf):manual?"Recorded "+dt(manual.asOf)+(manual.shared?" · shared reading":" · browser only"):state}</small></div>
  {stale&&!live&&<p className={styles.warningText}>Update old values before making decisions.</p>}
  <a className={styles.link} href={"https://supabase.com/dashboard/org/"+DB[slot].org+"/usage"} target="_blank" rel="noreferrer">Open official usage dashboard <ExternalLink size={14}/></a>
  {!live&&<details className={styles.manual}><summary>Enter official usage snapshot</summary><p>Copy the current cycle's cached and uncached GB separately. No billing token required. Shared readings are saved on Alternative; browser cache is used if that service is unavailable. This is not live usage.</p><div className={styles.manualGrid}>
    <label>Cached GB<input type="number" min="0" step="0.01" value={cached} onChange={e=>setCached(e.target.value)}/></label>
    <label>Uncached GB<input type="number" min="0" step="0.01" value={uncached} onChange={e=>setUncached(e.target.value)}/></label>
    <label>Next reset<input type="date" value={reset} onChange={e=>setReset(e.target.value)}/></label>
   </div><div className={styles.actions}><button className={styles.secondary} disabled={saving} onClick={()=>void save()}>{saving?"Saving…":"Save snapshot"}</button>{manual&&<button className={styles.secondary} disabled={saving} onClick={()=>void clear()}>Clear</button>}</div>{msg&&<p role="status">{msg}</p>}</details>}
 </article>
}
function PaymentCard({slot,overview}:{slot:Slot;overview?:Overview}){
 const c=overview?.counts;
 const state=overview?.state==="available"?"Connected":overview?.state==="partial"?"Partial data":overview?.state==="not_configured"?"Key not configured":"Unavailable";
 return <article className={styles.backend}>
  <div className={styles.cardHeading}><div><h4>{DB[slot].title}</h4><p>Payment records · all time</p></div><span className={styles.pill+" "+(overview?.state==="available"?styles.greenPill:styles.amberPill)}>{state}</span></div>
  <div className={styles.backendStats}>
   <Stat label="Verified paid" value={c?.verifiedPaid}/><Stat label="Paid without subscription" value={c?.paidUnlinked} alert/>
   <Stat label="Unexpired pending" value={c?.openPending} alert/><Stat label="All pending" value={c?.pending}/>
   <Stat label="Cancelled" value={c?.cancelled}/><Stat label="Failed" value={c?.failed}/>
   <Stat label="Total payment records" value={c?.totalPayments}/>
  </div>
  {isNumber(c?.paidUnlinked)&&c.paidUnlinked>0&&<p className={styles.warningText}>Verified payment(s) need subscription reconciliation. Do not charge the account again automatically.</p>}
  <p className={styles.micro}>Pending history is not the same as an open checkout. Counts include imported receipts; do not add the two databases as revenue.</p>
  <p className={styles.micro}>Checked {dt(overview?.asOf??undefined)}</p>
 </article>
}
function Stat({label,value,alert=false}:{label:string;value:unknown;alert?:boolean}){return <div className={styles.stat}><span>{label}</span><strong className={alert&&typeof value==="number"&&value>0?styles.warningText:""}>{fmt(value)}</strong></div>}
export default function ContinuityPanel(){
 const [data,setData]=useState<Data>({}),[usage,setUsage]=useState<Record<Slot,Usage>|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[message,setMessage]=useState(""),[last,setLast]=useState("");
 const [records,setRecords]=useState<Records|null>(null);
 const refreshRecords=useCallback(async()=>{try{const r=await safeParseApiResponse<Records>(await adminFetch("/api/admin/continuity/records"),"Shared history unavailable");setRecords(r.ok&&r.data?r.data:null)}catch{setRecords(null)}},[]);
 const [previewSource,setPreviewSource]=useState<Slot|null>(null);
 const [url,setUrl]=useState(""),[version,setVersion]=useState(""),[name,setName]=useState(""),[confirmed,setConfirmed]=useState(false);
 const refresh=useCallback(async()=>{
  setLoading(true);setMessage("");setData(d=>({...d,result:undefined}));void refreshRecords();
  try{
   const [r,u]=await Promise.allSettled([adminFetch("/api/admin/continuity").then(v=>safeParseApiResponse<Data>(v,"Continuity unavailable")),adminFetch("/api/admin/continuity/usage").then(v=>safeParseApiResponse<{usage:Record<Slot,Usage>}>(v,"Billing unavailable"))]);
   if(r.status==="fulfilled"&&r.value.ok&&r.value.data){const d=r.value.data;setData(prev=>({...prev,...d}));setLast(new Date().toISOString());const c=d.config;if(c){setUrl(c.downloadUrl);setVersion(c.releaseVersion);setName(c.releaseName);}}
   else{setData(prev=>({...prev,config:null,health:null,overview:null,summary:null,directions:null,error:"Could not refresh routing or database health."}));setMessage("Database refresh failed. Retry.");}
   if(u.status==="fulfilled"&&u.value.ok&&u.value.data)setUsage(u.value.data.usage);else setUsage(null);
  }finally{setLoading(false);}
 },[refreshRecords]);
 useEffect(()=>{void refresh()},[refresh]);
 async function action(body:Record<string,unknown>){
  setBusy(true);setMessage("");
  try{
   const r=await safeParseApiResponse<Data>(await adminFetch("/api/admin/continuity",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),"Action failed");
   if(!r.ok||!r.data)throw Error(r.errorMessage);
   setConfirmed(false);
   if(body.action==="sync"||body.action==="release")await refresh();
   setData(d=>({...d,...r.data}));
   const outcome=r.data.result;
   setMessage(body.action==="preview"?"Preview complete. No records changed.":body.action==="readiness"?"Switch checks completed. Routing unchanged.":body.action==="sync"?"Accounts copied "+fmt(outcome?.applied)+" · Receipts copied "+fmt(outcome?.receipts)+" · Failed or unconfirmed "+fmt(outcome?.failed)+(outcome?.audit===false?" · History could not be saved.":""):"Action completed.");
  }catch(e){setData(d=>({...d,result:undefined}));setMessage(e instanceof Error?e.message:"Action failed");}finally{setBusy(false);}
 }
 const c=data.config,s=data.summary,locked=!data.writesEnabled;
 const originalCounts=data.overview?.original?.counts,alternativeCounts=data.overview?.alternative?.counts;
 const unlinked=originalCounts?.paidUnlinked==null||alternativeCounts?.paidUnlinked==null?null:originalCounts.paidUnlinked+alternativeCounts.paidUnlinked;
 const openPending=originalCounts?.openPending==null||alternativeCounts?.openPending==null?null:originalCounts.openPending+alternativeCounts.openPending;
 const cards=[["Matching accounts","matching"],["Missing accounts","missing"],["Missing receipts","receiptsMissing"],["Destination newer","destinationAhead"],["Independent accounts","independent"],["Conflicts","conflicts"]];
 const pending=Number(s?.recentPending??0)+Number(s?.targetRecentPending??0);
 const direction=previewSource??c?.active??"original";
 const result=data.result;
 return <section id="admin-continuity" className={styles.shell}>
  <div className={styles.header}>
   <div className={styles.headerTop}><div className={styles.titleWrap}><div className={styles.headerIcon}><Database size={24}/></div><div><h2>Database control center</h2><p>Activepad Max · Continuity & health</p></div></div><button className={styles.refresh} onClick={()=>void refresh()} disabled={loading||busy}><RefreshCw size={16} className={loading?styles.spin:""}/>{loading?"Refreshing…":"Refresh"}</button></div>
   <div className={styles.routing}><div><span className={styles.kicker}>APK ROUTING CONFIG</span><div className={styles.activeTitle}><span className={styles.dot+" "+(c?styles.greenDot:styles.greyDot)}/>{c?DB[c.active].title:"Unknown"}</div><span className={styles.darkMuted}>{c?DB[c.active].ref:"Routing unavailable"}</span></div><div className={styles.routeMeta}><span className={styles.routeBadge}>{c?.mode==="normal"?"Normal routing":c?.mode==="maintenance"?"Maintenance mode":"Unknown mode"}</span><span>Revision {c?.epoch??"—"}</span><span>Checked {dt(last)}</span></div></div>
   <div className={styles.routeNote}><Info size={16}/><span>Website content, downloads and admin edits use Alternative. The uploaded v1.1.2 APK contains Alternative endpoints. Original endpoints were absent from the Android code strings. This route does not confirm which server each phone uses.</span></div>
  </div>
  <div className={styles.body}>
   {data.error&&<div className={styles.notice} role="status"><AlertTriangle size={18}/>{data.error}</div>}
   <div className={styles.sectionTitle}><Database size={20}/><h3>Backend health</h3></div>
   <div className={styles.two}>
    {slots.map(slot=>{const h=data.health?.[slot],active=c?.active===slot,healthy=h?.state==="available";return <article key={slot} className={styles.backend+" "+(active?styles.backendActive:"")}>
      <div className={styles.cardHeading}><div><div className={styles.backendName}><Database size={20}/><h4>{DB[slot].title}</h4></div><p className={styles.ref}>{DB[slot].ref}</p></div><span className={styles.pill+" "+(active?styles.greenPill:styles.neutralPill)}>{c?(active?"APK ROUTING CONFIG":"OTHER BACKEND"):"UNKNOWN"}</span></div>
      <div className={styles.healthLine}><span className={styles.dot+" "+(healthy?styles.greenDot:styles.greyDot)}/><strong>{healthy?"Membership exporter reachable":h?.state==="not_configured"?"Server key not configured":h?"Exporter unavailable":loading?"Checking…":"Not checked"}</strong></div>
      <div className={styles.backendStats}><Stat label="Active premium accounts" value={h?.active}/><Stat label="Not currently active" value={h?.inactive}/><Stat label="Eligible premium accounts" value={h?.eligible}/><Stat label="Expiring within 7 days" value={h?.expiringSoon}/><Stat label="Profile records" value={data.overview?.[slot]?.counts?.profiles}/><Stat label="Active premium patches" value={data.overview?.[slot]?.counts?.premiumPatches}/><Stat label="Linked verified receipts" value={h?.linkedReceipts}/><Stat label="Pending (last 30 min)" value={h?.pending} alert/></div>
      <p className={styles.micro}>Membership snapshot {dt(h?.asOf)}{h?.eligible!==undefined&&h.exported!==h.eligible?" · identity export incomplete":""}</p>
      <a className={styles.link} href={"https://supabase.com/dashboard/project/"+DB[slot].ref} target="_blank" rel="noreferrer">Project dashboard <ExternalLink size={14}/></a>
     </article>})}
   </div>
   <div className={styles.sectionTitle}><Activity size={20}/><h3>Egress & quota monitor</h3></div>
   <p className={styles.sectionSub}>Separate monthly allowances for cached and uncached traffic. Warnings at 75% and 90%; no automatic database switch.</p>
   <div className={styles.two}>{slots.map(slot=><UsageCard key={slot} slot={slot} usage={usage?.[slot]} record={records?.latest?.[slot]} onChange={()=>void refreshRecords()}/>)}</div>
   <div className={styles.sectionTitle}><Clock3 size={20}/><h3>Admin activity</h3><span className={styles.pill+" "+(records?.state==="available"?styles.greenPill:styles.amberPill)}>{records?.state==="available"?"Shared history":"Shared history unavailable"}</span></div>
   <p className={styles.sectionSub}>Recent manual quota readings and completed membership copies. No account details or payment identifiers are displayed.</p>
   <div className={styles.checklist}>{records?.state==="available"&&records.history.length?records.history.map(row=><div key={row.id}><Clock3 size={16}/><span><strong>{row.kind==="sync_copy"?"Membership copy":row.kind==="usage_snapshot"?"Usage snapshot":"Usage cleared"} · {DB[row.slot].title}</strong><br/>{row.kind==="sync_copy"?fmt(row.accounts)+" account(s), "+fmt(row.receipts)+" receipt(s)":row.kind==="usage_snapshot"?fmt(row.cached_gb)+" GB cached · "+fmt(row.uncached_gb)+" GB uncached · reset "+row.reset_date:"Manual reading removed"}</span><b>{dt(row.created_at)}</b></div>):<div><Info size={16}/><span>{records?.state==="available"?"No recorded activity yet.":"History will return when Alternative is reachable. Cached manual readings remain available in this browser."}</span></div>}</div>
   <div className={styles.sectionTitle}><WalletCards size={20}/><h3>Payment monitoring</h3></div>
   <p className={styles.sectionSub}>Read-only counts from each database. No payments are created, cancelled or settled here.</p>
   <div className={styles.two}>{slots.map(slot=><PaymentCard key={slot} slot={slot} overview={data.overview?.[slot]}/>)}</div>
   <div className={styles.sectionTitle}><ShieldCheck size={20}/><h3>Membership consistency</h3><span className={styles.pill+" "+(s?styles.greenPill:styles.neutralPill)}>{s?"Compared":"Awaiting comparison"}</span></div>
   {s?<><p className={styles.sectionSub}>Comparison direction: {data.summarySource==="alternative"?"Alternative → Original":"Original → Alternative"}.</p><div className={styles.statGrid}>{cards.map(([label,k])=><Stat key={k} label={label} value={s[k]} alert={k!=="matching"}/>)}</div>{Number(s.destinationAhead)>0&&<div className={styles.notice}><AlertTriangle size={18}/><span>{s.destinationAhead} membership record(s) are newer on the destination. Preserve these renewals during reconciliation; don't overwrite them.</span></div>}</>:<p className={styles.sectionSub}>Comparison needs both projects online. Website management uses Alternative independently.</p>}
   {data.directions&&<div className={styles.two}>{slots.map(slot=>{const d=data.directions![slot];return <article key={slot} className={styles.backend}><div className={styles.cardHeading}><h4>{slot==="original"?"Original → Alternative":"Alternative → Original"}</h4></div><div className={styles.backendStats}><Stat label="Proposed account updates" value={d.planned} alert/><Stat label="Missing accounts" value={d.missing} alert/><Stat label="Missing receipts" value={d.receiptsMissing} alert/><Stat label="Conflicts" value={d.conflicts} alert/><Stat label="Destination newer" value={d.destinationAhead} alert/><Stat label="Destination-only accounts" value={d.independent} alert/></div><p className={styles.micro}>Read-only plan. A proposed update is not an authorization or proof it can be applied.</p></article>})}</div>}
   <div className={styles.sectionTitle}><WalletCards size={20}/><h3>Payments & switch readiness</h3><span className={styles.pill+" "+styles.amberPill}><LockKeyhole size={14}/> Locked</span></div>
   <div className={styles.checklist}>
    <div><CheckCircle2 size={18}/><span>Membership comparison</span><b>{s?"Available":"Not checked"}</b></div>
    <div><Clock3 size={18}/><span>Recent pending payments (both)</span><b>{s?pending:"—"}</b></div>
    <div><Clock3 size={18}/><span>Unexpired pending orders (both)</span><b>{fmt(openPending)}</b></div>
    <div><AlertTriangle size={18}/><span>Paid without subscription (both)</span><b className={unlinked!==null&&unlinked>0?styles.warningText:""}>{fmt(unlinked)}</b></div>
    <div><AlertTriangle size={18}/><span>Payment creation freeze & settlement gates</span><b>Not verified</b></div>
    <div><AlertTriangle size={18}/><span>Deleted accounts and revocations</span><b>Manual review</b></div>
    <div><AlertTriangle size={18}/><span>Frozen APK remote-switch verification</span><b>Original endpoint unconfirmed</b></div>
   </div>
   <div className={styles.notice}><Info size={18}/><span>Switching requires verified payment controls and client support. {pending>0?pending+" recent pending payment(s) require reconciliation. ":""}{Number(s?.destinationAhead??0)>0?"The other backend has newer membership evidence. ":""}{unlinked===null?"Paid-unlinked status is unknown. ":unlinked>0?unlinked+" verified paid receipt(s) lack a subscription. ":""}The frozen APK cannot be assumed to support remote switching.</span></div>
   <div className={styles.releaseForm}>
    <label>Membership sync direction<select value={direction} onChange={e=>{setPreviewSource(e.target.value as Slot);setData(d=>({...d,result:undefined}));setMessage("");}} disabled={busy||loading}><option value="original">Original → Alternative</option><option value="alternative">Alternative → Original</option></select></label>
   <div className={styles.actions}>
    <button className={styles.primary} disabled={busy||loading||!s} onClick={()=>void action({action:"preview",source:direction})}><ShieldCheck size={17}/> Preview membership sync</button>
    <button className={styles.secondary} disabled={busy||loading} onClick={()=>void action({action:"readiness"})}><ArrowRightLeft size={16}/> Check switch readiness</button>
   </div>
   </div>
   <p className={styles.micro}>Preview before copying. Each plan expires in two minutes and covers up to five eligible accounts. A copy preserves the existing expiry and never charges a customer.</p>
   {message&&<p role="status" className={styles.notice}>{message}</p>}
   {result?.readiness===true&&<div className={styles.releaseForm} role="status"><h4>Switch blocked</h4><div className={styles.statGrid}><Stat label="Receipts missing on Alternative" value={result.missingForward}/><Stat label="Receipts missing on Original" value={result.missingReverse}/><Stat label="Original open orders" value={result.originalPending}/><Stat label="Alternative open orders" value={result.alternativePending}/></div><p>Keep the current route until both payment services can pause new orders while settling existing orders and the installed APK can reach both projects.</p></div>}
   {result&&result.preview===true&&<div className={styles.releaseForm} role="status"><div className={styles.cardHeading}><h4>{result.source==="original"?"Original → Alternative":"Alternative → Original"}</h4><span className={styles.pill+" "+styles.greenPill}>Read-only preview</span></div><div className={styles.statGrid}><Stat label="Proposed accounts" value={result.planned}/><Stat label="Already matching" value={result.matching}/><Stat label="Newer at destination" value={result.destinationAhead} alert/><Stat label="Conflicts" value={result.conflicts} alert/><Stat label="Missing receipts" value={result.receiptsMissing} alert/><Stat label="Records actually changed" value={result.applied}/></div><p className={styles.micro}>{result.allowed===false?"Original is read-only. Reverse copies require an approved receiver.":result.blocked?"Resolve pending payments, unlinked receipts or conflicts before copying.":Number(result.review)>0?fmt(result.review)+" account(s) require manual review.":"Newer destination renewals stay unchanged."}</p>
   {typeof result.token==="string"&&Number(result.eligible)>0&&result.source===direction&&<button className={styles.primary} disabled={busy||loading} onClick={()=>{if(window.confirm("Copy "+fmt(result.eligible)+" verified premium account(s) from "+DB[direction].title+" to "+(direction==="original"?"Alternative":"Original")+"? This writes memberships and receipts."))void action({action:"sync",source:direction,token:result.token,confirm:"APPLY REVIEWED PLAN"})}}>Synchronize now · {fmt(result.eligible)} eligible</button>}<details className={styles.manual}><summary>Technical details</summary><pre className={styles.result}>{JSON.stringify({...result,token:undefined},null,2)}</pre></details></div>}
   <div className={styles.sectionTitle}><ArrowDownToLine size={20}/><h3>Emergency APK download</h3><span className={styles.pill+" "+(c?.publishDownload?styles.greenPill:styles.neutralPill)}>{c?.publishDownload?"Published":"Not published"}</span></div>
   <p className={styles.sectionSub}>Independent external download for a verified, correctly signed upgrade. The existing public download is unchanged.</p>
   {locked&&<div className={styles.notice}><LockKeyhole size={18}/><span>Publication disabled: the server has no configuration write token. Keep the existing public APK link until the owner explicitly approves publication of the exact tested APK.</span></div>}
   <div className={styles.releaseForm}>
    <label>MediaFire file URL<input type="url" value={url} onChange={e=>setUrl(e.target.value)} disabled={locked}/></label>
    <div className={styles.two}><label>APK versionCode<input inputMode="numeric" value={version} onChange={e=>setVersion(e.target.value)} disabled={locked}/></label><label>Release name<input value={name} onChange={e=>setName(e.target.value)} disabled={locked}/></label></div>
    <label className={styles.confirm}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={locked}/> Original package, signing certificate, higher versionCode and installed upgrade verified</label>
    <div className={styles.actions}><button className={styles.primary} disabled={busy||!c||locked||!confirmed||!url||!version||!name} onClick={()=>void action({action:"release",publishDownload:true,downloadUrl:url,releaseVersion:version,releaseName:name,confirm:"SIGNED RELEASE VERIFIED"})}><LockKeyhole size={15}/> Publish emergency link</button><button className={styles.secondary} disabled={busy||!c?.publishDownload||locked||!confirmed} onClick={()=>void action({action:"release",publishDownload:false,downloadUrl:"",confirm:"SIGNED RELEASE VERIFIED"})}>Disable link</button></div>
   </div>
  </div>
 </section>
}
