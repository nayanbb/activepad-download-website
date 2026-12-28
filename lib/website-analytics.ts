import { websiteUrl } from "./website-project";
type Event = {name:"record_apk_download";args:Record<string,never>} |
 {name:"record_dialogue_download";args:{pack_id:string}} |
 {name:"record_website_visit";args:{p_token_hash:string;p_count_visit:boolean}};
export async function countEvent(event:Event){
 const key=process.env.ACTIVEPAD_ALTERNATIVE_SERVICE_KEY?.trim();
 if(!key)throw Error("Website analytics key missing");
 const response=await fetch(websiteUrl+"/rest/v1/rpc/"+event.name,{
 method:"POST",headers:{apikey:key,"Content-Type":"application/json",...(key.startsWith("eyJ")?{Authorization:"Bearer "+key}:{})},
 body:JSON.stringify(event.args),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
 if(!response.ok)throw Error("Website counter failed "+response.status);
}
