"use client";
import {useCallback,useEffect,useState} from "react";
import {adminFetch,safeParseApiResponse} from "@/lib/admin-client-api";
type Config={active:"original"|"alternative";mode:"normal"|"maintenance";epoch:number;publishDownload:boolean;downloadUrl:string;releaseVersion:string;releaseName:string};
type Health={state:string;eligible?:number;exported?:number;linkedReceipts?:number;pending?:number;unlinkedVerified?:number};
type Data={health?:Record<"original"|"alternative",Health>|null;config?:Config|null;summary?:Record<string,number|string>|null;result?:Record<string,unknown>;error?:string|null;writesEnabled?:boolean;switchAvailable?:boolean};
export default function ContinuityPanel(){
 const [data,setData]=useState<Data>({}),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [url,setUrl]=useState(""),[version,setVersion]=useState(""),[name,setName]=useState(""),[confirmed,setConfirmed]=useState(false);
 const refresh=useCallback(async()=>{
  try{
   const r=await safeParseApiResponse<Data>(await adminFetch("/api/admin/continuity"),"Continuity unavailable");
   if(!r.ok||!r.data)throw Error(r.errorMessage);
   setData(d=>({...d,...r.data}));const c=r.data.config;
   if(c){setUrl(c.downloadUrl);setVersion(c.releaseVersion);setName(c.releaseName);}
  }catch(e){setMessage(e instanceof Error?e.message:"Continuity unavailable");}
 },[]);
 useEffect(()=>{void refresh()},[refresh]);
 async function action(body:Record<string,unknown>){
  setBusy(true);setMessage("");
  try{
   const r=await safeParseApiResponse<Data>(await adminFetch("/api/admin/continuity",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),"Action failed");
   if(!r.ok||!r.data)throw Error(r.errorMessage);
   setData(d=>({...d,...r.data}));setMessage("Action completed. Review the result.");setConfirmed(false);await refresh();
  }catch(e){setMessage(e instanceof Error?e.message:"Action failed");}finally{setBusy(false);}
 }
 const c=data.config,s=data.summary;
 const cards=[["Premium accounts (active database)","source"],["Standby premium accounts","target"],["Missing accounts","missing"],["Missing receipts","receiptsMissing"],["Standby newer","destinationAhead"],["Independent accounts","independent"],["Conflicts","conflicts"],["Recent pending payments","recentPending"],["Unlinked verified payments","unlinkedVerified"]];
 return <section id="admin-continuity" className="panel" style={{marginBottom:20}}>
  <h2 style={{marginTop:0}}>Database management</h2>
  <p>Original: yaqyhurlylhkmeslgvvk<br/>Alternative: imlaihqihovqlrlrxott</p>
  <p>Routing: <strong>{c?.active??"Not configured"}</strong> · {c?.mode??"Unavailable"} · revision {c?.epoch??"—"}</p>
  {c&&!data.writesEnabled&&<p role="status">Read-only configuration. No production changes can be made here.</p>}
  {data.error&&<p role="status" style={{color:"#b45309"}}>{data.error}</p>}
  {data.health&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:12,marginBottom:16}}>
    {(["original","alternative"] as const).map(slot=>{const h=data.health![slot];return <div key={slot} style={{border:"1px solid #cbd5e1",borderRadius:8,padding:12}}><strong>{slot==="original"?"Original":"Alternative"}</strong><p>{h.state==="available"?"Exporter available":h.state==="not_configured"?"Server credential not configured":"Exporter unavailable"}</p>{h.state==="available"&&<small>Premium accounts: {h.eligible} · linked receipts: {h.linkedReceipts} · pending: {h.pending} · unlinked verified: {h.unlinkedVerified}</small>}</div>})}
  </div>}
  {s&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:12,marginBottom:16}}>
    {cards.map(([label,key])=><div key={key} style={{border:"1px solid #cbd5e1",borderRadius:8,padding:12}}><small>{label}</small><div style={{fontSize:24,fontWeight:700}}>{s[key]??"—"}</div></div>)}
  </div>}
  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
   <button className="button secondary" disabled={busy} onClick={()=>void refresh()}>Refresh</button>
   <button className="button secondary" disabled={busy||!s} onClick={()=>void action({action:"preview"})}>Preview membership sync</button>
   <button className="button secondary" disabled>Synchronize now</button>
   <button className="button secondary" disabled>Switch database</button>
   {!c&&data.writesEnabled&&<button className="button" disabled={busy} onClick={()=>{if(window.confirm("Initialize alternative routing in maintenance mode?"))void action({action:"initialize",confirm:"INITIALIZE ALTERNATIVE"});}}>Initialize alternative</button>}
  </div>
  <p style={{fontSize:13}}>Sync writes and switching require verified server-side payment gates, account-deletion reconciliation and settled payments. Preview does not change any membership.</p>
  <hr style={{margin:"18px 0"}}/>
  <h3>Emergency APK download</h3>
  <p>Published: {c?.publishDownload?"Yes":"No"}. A verified independent link can serve APK downloads when Supabase is unavailable.</p>
  <div style={{display:"grid",gap:8}}>
   <label>MediaFire file URL<input className="field" type="url" value={url} onChange={e=>setUrl(e.target.value)} style={{width:"100%"}}/></label>
   <label>APK versionCode<input className="field" inputMode="numeric" value={version} onChange={e=>setVersion(e.target.value)} style={{width:"100%"}}/></label>
   <label>Release name<input className="field" value={name} onChange={e=>setName(e.target.value)} style={{width:"100%"}}/></label>
   <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I verified the original application ID, signing certificate, higher versionCode and installed upgrade.</label>
  </div>
  <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}>
   <button className="button" disabled={busy||!c||!data.writesEnabled||!confirmed||!url||!version||!name} onClick={()=>void action({action:"release",publishDownload:true,downloadUrl:url,releaseVersion:version,releaseName:name,confirm:"SIGNED RELEASE VERIFIED"})}>Publish emergency link</button>
   <button className="button secondary" disabled={busy||!c?.publishDownload||!data.writesEnabled||!confirmed} onClick={()=>void action({action:"release",publishDownload:false,downloadUrl:"",confirm:"SIGNED RELEASE VERIFIED"})}>Disable emergency link</button>
  </div>
  {message&&<p role="status">{message}</p>}
  {data.result&&<pre style={{whiteSpace:"pre-wrap",fontSize:12}}>{JSON.stringify(data.result,null,2)}</pre>}
 </section>
}
