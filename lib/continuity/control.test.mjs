import {checkedSwitch,publicConfigResponse,makeControlStore} from './control.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('switch is rejected without actual backend gates and leaves maintenance on',async()=>{
 let writes=0;const store={readAdmin:async()=>({digest:'d',config:{active:'original',epoch:1,mode:'maintenance',downloadUrl:'https://www.mediafire.com/file/test'}}),compareAndSet:async(d,c)=>{assert.equal(c.mode,'maintenance');assert.equal(c.epoch,2);writes++}};
 const continuity={status:async()=>({missing:0,receiptsMissing:0,conflicts:0,destinationAhead:0,independent:0,recentPending:0,targetRecentPending:0,unlinkedVerified:0})};
 await assert.rejects(()=>checkedSwitch({store,continuity,target:'alternative'}),/order|gates/);
 assert.equal(writes,0);
 const gates={proveSwitchReady:async()=>({sourceCreateFrozen:true,targetCreateFrozen:true,sourceSettlementDrained:true,targetHealthy:true,freshReleaseValidated:true})};
 await assert.rejects(()=>checkedSwitch({store,continuity:{status:async()=>({conflicts:1})},gates,target:'alternative'}),/conflict review/);
 assert.equal(writes,0);
 assert.equal((await checkedSwitch({store,continuity,gates,target:'alternative'})).active,'alternative');
 assert.equal(writes,1);
});
test('unavailable independent config reports 503',async()=>{
 const r=await publicConfigResponse({readPublic:async()=>{throw Error('offline')}});
 assert.equal(r.status,503);
});

test('production selects only its own configured item',async()=>{
 const env={ACTIVEPAD_CONFIG_ID:'fixture',ACTIVEPAD_CONFIG_READ_TOKEN:'fixture',ACTIVEPAD_CONFIG_ITEM_KEY:'activepad-routing-prod-v1'};
 const store=makeControlStore(env,async url=>{assert.equal(url,'https://global-config.vercel.com/fixture/item/activepad-routing-prod-v1');return Response.json({active:'original',epoch:1,mode:'maintenance'})});
 assert.equal((await store.readPublic()).active,'original');
 assert.throws(()=>makeControlStore({...env,ACTIVEPAD_CONFIG_ITEM_KEY:'other'}),/Invalid control item/);
});
