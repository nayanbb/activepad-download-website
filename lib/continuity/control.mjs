// Server-side independent config helpers. Real backend switches require the actual order gates.
// Use through the existing authenticated admin session + CSRF check, never from a public POST route.
const slots=new Set(['original','alternative']);
const defaultConfigKey='activepad-routing-v1';
export function validate(value){
 if(!value||!slots.has(value.active)||!Number.isSafeInteger(value.epoch)||value.epoch<1||
 !['maintenance','normal'].includes(value.mode)) throw Error('Invalid control configuration');
 const release=validateRelease(value);
 return {active:value.active,epoch:value.epoch,mode:value.mode,...release};
}
export function validateRelease(value){
 const publishDownload=value.publishDownload===true;
 const downloadUrl=value.downloadUrl??'';
 if(!publishDownload&&!downloadUrl)return {publishDownload:false,downloadUrl:'',releaseVersion:'',releaseName:''};
 const url=new URL(downloadUrl);
 if(url.protocol!=='https:'||!['mediafire.com','www.mediafire.com'].includes(url.hostname)||
 url.username||url.password||url.port||!url.pathname.startsWith('/file/'))throw Error('Release must use an approved MediaFire file link');
 const releaseVersion=String(value.releaseVersion??'');
 const releaseName=String(value.releaseName??'');
 if(publishDownload&&(!/^[1-9][0-9]{0,9}$/.test(releaseVersion)||!releaseName.trim()||releaseName.length>80))throw Error('Release version and name required');
 return {publishDownload,downloadUrl:url.href,releaseVersion,releaseName};
}
export function makeControlStore(env=process.env,fetcher=fetch){
 if(typeof window!=='undefined')throw Error('Server only');
 const configKey=env.ACTIVEPAD_CONFIG_ITEM_KEY||defaultConfigKey;
 if(![defaultConfigKey,'activepad-routing-prod-v1'].includes(configKey))throw Error('Invalid control item');
 const id=env.ACTIVEPAD_CONFIG_ID,readToken=env.ACTIVEPAD_CONFIG_READ_TOKEN,writeToken=env.ACTIVEPAD_CONFIG_WRITE_TOKEN;
 if(!id||!/^[a-zA-Z0-9_-]+$/.test(id)||!readToken)throw Error('Control store is not configured');
 const path='https://api.vercel.com/v1/global-config/'+id;
 const suffix=env.ACTIVEPAD_VERCEL_TEAM_ID?'?teamId='+encodeURIComponent(env.ACTIVEPAD_VERCEL_TEAM_ID):'';
 async function management(pathPart,opts={}){
   if(!writeToken)throw Error('Control write access is not configured');
   const r=await fetcher(path+pathPart+suffix,{...opts,headers:{Authorization:'Bearer '+writeToken,...opts.headers},cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('Control management failed (HTTP '+r.status+')');
   return r.json();
 }
 return {
  async readPublic(){
    const res=await fetcher('https://global-config.vercel.com/'+id+'/item/'+configKey,{headers:{Authorization:'Bearer '+readToken},cache:'no-store',signal:AbortSignal.timeout(8000)});
    if(!res.ok)throw Error('Control read unavailable');
    return validate(await res.json());
  },
  async readAdmin(){
    // The digest is a compare-and-set version for the subsequent PATCH.
    const meta=await management(''),items=await management('/items');
    if(typeof meta.digest!=='string'||!Array.isArray(items))throw Error('Unexpected control store response');
    const row=items.find(i=>i.key===configKey);
    return {digest:meta.digest,config:row?validate(row.value):null};
  },
  async compareAndSet(digest,next,create=false){
    if(typeof digest!=='string'||!/^[a-zA-Z0-9_=-]+$/.test(digest))throw Error('Invalid digest');
    return management('/items',{method:'PATCH',headers:{'Content-Type':'application/json','If-Match':'"'+digest+'"'},body:JSON.stringify({
      items:[{operation:create?'create':'update',key:configKey,value:validate(next)}]})});
  }
 };
}
export async function publicConfigResponse(store){
 try {
   const config=await store.readPublic();
   return Response.json(config,{headers:{'Cache-Control':'no-store'}});
 }catch {
   return Response.json({error:'Backend selection temporarily unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
 }
}
// No public or direct switch API. Hook up existing admin auth and CSRF first.
// The injected gates must read each project's real server-side order-creation state;
// never accept a client checkbox as proof of a frozen writer.
export async function checkedSwitch({store,continuity,gates,target}){
 const {digest,config}=await store.readAdmin();
 if(!config||!slots.has(target)||config.active===target||config.mode!=='maintenance') throw Error('Enter maintenance and choose the other backend');
 if(typeof gates?.proveSwitchReady!=='function')throw Error('Server-side payment switch gates are not installed');
 const proof=await gates.proveSwitchReady(config.active,target);
 if(!proof.sourceCreateFrozen||!proof.targetCreateFrozen||!proof.sourceSettlementDrained||!proof.targetHealthy||!proof.freshReleaseValidated)
    throw Error('Payment drain or release health check is incomplete');
 const status=await continuity.status(config.active);
 if(['missing','receiptsMissing','conflicts','destinationAhead','independent','recentPending','targetRecentPending','unlinkedVerified'].some(k=>status[k]!==0))
    throw Error('Synchronization or conflict review is incomplete');
 // Leave maintenance enabled after changing routing. Enable target purchases only after verification of the new config.
 const next={...config,active:target,epoch:config.epoch+1};
 await store.compareAndSet(digest,next);
 return next;
}
