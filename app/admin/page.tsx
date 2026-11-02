 "use client";
import Link from "next/link";
import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Admin() {
  const [email,setEmail]=useState(""); const [password,setPassword]=useState("");
  const [file,setFile]=useState<File|null>(null); const [version,setVersion]=useState(""); const [notes,setNotes]=useState("");
  const [status,setStatus]=useState(""); const [user,setUser]=useState<string|null>(null);
  async function login(e:React.FormEvent){e.preventDefault();if(!supabase){setStatus("Add Supabase environment variables first.");return;}const {data,error}=await supabase.auth.signInWithPassword({email,password});setStatus(error?.message||"");if(data.user)setUser(data.user.email||"Admin");}
  async function publish(e:React.FormEvent){
    e.preventDefault(); if(!supabase||!file||!version){setStatus("Choose an APK and enter a version.");return;}
    setStatus("Uploading…");
    const safeName=`${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,"-")}`;
    const {error:uploadError}=await supabase.storage.from("apk-releases").upload(safeName,file,{contentType:"application/vnd.android.package-archive",upsert:false});
    if(uploadError){setStatus(uploadError.message);return;}
    await supabase.from("releases").update({is_active:false}).eq("is_active",true);
    const {error}=await supabase.from("releases").insert({version,release_notes:notes,file_path:safeName,is_active:true});
    setStatus(error?error.message:"Release published successfully.");
  }
  async function logout(){await supabase?.auth.signOut();setUser(null);}
  return <main className="container" style={{padding:"55px 0",maxWidth:760}}>
    <Link href="/" className="muted">← View website</Link><div className="eyebrow" style={{marginTop:30}}>Private area</div><h1 style={{fontSize:44}}>Admin panel</h1>
    {!user ? <form className="panel" onSubmit={login}><h2>Admin sign in</h2><label>Email<input className="field" type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Password<input className="field" type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button className="button">Sign in</button>{status&&<p className="muted">{status}</p>}</form>
    : <><div className="panel"><div style={{display:"flex",justifyContent:"space-between"}}><strong>Signed in as {user}</strong><button className="button secondary" onClick={logout}>Sign out</button></div></div>
      <form className="panel" style={{marginTop:18}} onSubmit={publish}><h2>Publish APK update</h2><label>Version number<input className="field" placeholder="1.0.1" value={version} onChange={e=>setVersion(e.target.value)} required/></label><label>What's new?<textarea className="field" rows={4} value={notes} onChange={e=>setNotes(e.target.value)}/></label><label>APK file<input className="field" type="file" accept=".apk,application/vnd.android.package-archive" onChange={e=>setFile(e.target.files?.[0]||null)} required/></label><button className="button">Upload and publish</button>{status&&<p className="muted">{status}</p>}</form>
    </>}
    <p className="muted" style={{fontSize:12,marginTop:20}}>Create admin users only from the Supabase dashboard. Never expose service-role keys in this website.</p>
  </main>;
}