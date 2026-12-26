import { makeControlStore, publicConfigResponse } from "@/lib/continuity/control.mjs";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  try { return await publicConfigResponse(makeControlStore()); }
  catch { return Response.json({error:"Backend selection temporarily unavailable"},{status:503,headers:{"Cache-Control":"no-store"}}); }
}
