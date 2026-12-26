import {verifyAdminSessionRequest} from "@/lib/admin-session";
import {readAllUsage} from "@/lib/continuity/usage.mjs";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=30;
export async function GET(request:Request){
 const auth=verifyAdminSessionRequest(request);
 const headers={"Cache-Control":"no-store"};
 if(!auth.ok)return Response.json({error:auth.error,expired:auth.expired},{status:auth.status,headers});
 return Response.json({usage:await readAllUsage()},{headers});
}
