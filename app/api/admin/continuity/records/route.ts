import {verifyAdminSessionRequest} from "@/lib/admin-session";
import {appendManualRecord,readRecords,validateManualRecord} from "@/lib/continuity/records.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=20;
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(request:Request){
 const auth=verifyAdminSessionRequest(request);
 if(!auth.ok)return json({error:auth.error,expired:auth.expired},auth.status);
 return json(await readRecords());
}
export async function POST(request:Request){
 const auth=verifyAdminSessionRequest(request);
 if(!auth.ok)return json({error:auth.error,expired:auth.expired},auth.status);
 let body:unknown;
 try{body=await request.json();validateManualRecord(body);}catch(e){return json({error:e instanceof Error?e.message:"Invalid snapshot."},400)}
 try{return json({record:await appendManualRecord(body)});}catch{return json({error:"Shared snapshot could not be confirmed. Use the local fallback or retry."},503)}
}
