import {makeControlStore,validateRelease} from './control.mjs';
// Only explicit, owner-published links override the existing Supabase routes.
// A configured but unpublished control item must never fall back to a stale env link.
export async function independentRelease(env=process.env,fetcher=fetch){
 if(env.ACTIVEPAD_CONFIG_ID){
  try {
   const c=await makeControlStore(env,fetcher).readPublic();
   return c.publishDownload?c:null;
  } catch {
   // Never revive an old environment link after the independent store was configured.
   return null;
  }
 }
 try{
  if(env.ACTIVEPAD_EMERGENCY_DOWNLOAD_ENABLED!=='true')return null;
  const c=validateRelease({publishDownload:true,downloadUrl:env.ACTIVEPAD_EMERGENCY_DOWNLOAD_URL,
   releaseVersion:env.ACTIVEPAD_EMERGENCY_RELEASE_VERSION,releaseName:env.ACTIVEPAD_EMERGENCY_RELEASE_NAME});
  return c;
 }catch{return null;}
}
