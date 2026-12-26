import { verifyAdminSessionRequest } from "@/lib/admin-session";
import { makeControlStore, validateRelease } from "@/lib/continuity/control.mjs";
import { inspectContinuity, makeContinuity, makeTransport } from "@/lib/continuity/sync.mjs";
import { readAllOverview } from "@/lib/continuity/overview.mjs";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
const json = (data: unknown, status=200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const writesEnabled = () => process.env.ACTIVEPAD_CONTINUITY_WRITES_ENABLED === "true" && Boolean(process.env.ACTIVEPAD_CONFIG_WRITE_TOKEN);
const transport = () => makeContinuity({original:makeTransport("original"),alternative:makeTransport("alternative")});

export async function GET(request: Request) {
  const auth = verifyAdminSessionRequest(request);
  if (!auth.ok) return json({error:auth.error,expired:auth.expired},auth.status);
  // Monitoring must continue if the independent routing service is unavailable.
  const configPromise = (async()=>{try{
    const store=makeControlStore();
    return writesEnabled() ? (await store.readAdmin()).config : await store.readPublic();
  }catch{return null}})();
  const [config,overview] = await Promise.all([configPromise,readAllOverview()]);
  const source = config?.active??"original";
  const {health,summary,directions} = await inspectContinuity(source);
  return json({config,health,summary,directions,summarySource:source,overview,writesEnabled:writesEnabled()&&Boolean(config),switchAvailable:false,
    error:!config?"Independent routing is unavailable. Database monitoring remains read-only.":!summary?"Both exporters and matching identity evidence are required for comparison.":null});
}
export async function POST(request: Request) {
  const auth = verifyAdminSessionRequest(request);
  if (!auth.ok) return json({error:auth.error,expired:auth.expired},auth.status);
  try {
    const body = await request.json();
    const store = makeControlStore();
    if(body.action==="preview") {
      const config = await store.readPublic();
      const source=body.source??config.active;
      if(source!=="original"&&source!=="alternative") return json({error:"Invalid preview direction."},400);
      return json({result:await transport().sync(source,{configuredActive:source,preview:true})});
    }
    if(!writesEnabled()) return json({error:"Writes disabled in this deployment."},403);
    const {config,digest} = await store.readAdmin();
    if(body.action==="initialize"){
      if(config) return json({error:"Routing already initialized."},409);
      if(body.confirm!=="INITIALIZE ALTERNATIVE")return json({error:"Explicit initialization confirmation required."},400);
      await store.compareAndSet(digest,{active:"alternative",epoch:1,mode:"maintenance",publishDownload:false,downloadUrl:"",releaseName:"",releaseVersion:""},true);
      return json({result:{initialized:true,mode:"maintenance"}});
    }
    if(!config)return json({error:"Initialize routing first."},409);
    if(body.action==="release"){
      if(body.confirm!=="SIGNED RELEASE VERIFIED")return json({error:"Confirm the original package ID, release certificate and higher versionCode first."},400);
      const release=validateRelease({publishDownload:body.publishDownload===true,downloadUrl:body.downloadUrl,releaseVersion:body.releaseVersion,releaseName:body.releaseName});
      await store.compareAndSet(digest,{...config,...release,epoch:config.epoch+1});
      return json({result:{published:release.publishDownload}});
    }
    // No mutation to original or automatic switch without verified order gates,
    // deletion/revocation reconciliation, and deliberate operator approval.
    return json({error:"Membership writes and backend switching are locked until payment gates, deletion reconciliation, and both RPCs are verified."},409);
  }catch{return json({error:"Action did not complete. Check configuration, health, release fields and concurrent changes."},409);}
}
