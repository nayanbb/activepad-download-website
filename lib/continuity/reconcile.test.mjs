import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reconcile,classify} from './reconcile.mjs';
const a={user_id:'private',email:'secret',identity_id:'test',google_subject:'sub',email_confirmed_at:'ok',subscriptions:[{id:'s',status:'active',amount:15,currency:'INR',started_at:'2026-12-01',expires_at:'2027-01-01'}],verified_payments:[{id:'r',gateway_name:'PAYU',amount:15,currency:'INR',subscription_id:'s',gateway_order_id:'o',gateway_payment_id:'p',verified_at:'2026-12-01'}]};
const now=Date.parse('2026-12-26'),env={ADMIN_SESSION_SECRET:'secret',ACTIVEPAD_ORIGINAL_SERVICE_KEY:'sb_secret_a',ACTIVEPAD_ALTERNATIVE_SERVICE_KEY:'sb_secret_b'};
test('Only exact verified active extensions and forward new paid accounts',()=>{
 assert.equal(classify(a,null,'original'),'new');assert.equal(classify(a,null,'alternative'),null);
 const b={...a,subscriptions:[{...a.subscriptions[0],expires_at:'2027-02-01'}],verified_payments:[...a.verified_payments,{...a.verified_payments[0],id:'r2'}]};
 assert.equal(classify(b,a,'original'),'renewal');
 assert.equal(classify(a,b,'original'),null);
 assert.equal(classify({...b,user_id:'other'},a,'original'),null);
 assert.equal(classify({...a,verified_payments:[]},null,'original'),null);
});
test('Preview binds exact data and time, rejects stale, changed, pending or forged plans',async()=>{
 let writes=0,pending=0,member=a;
 const mock=async url=>{
 const ref=new URL(url).hostname.split('.')[0];
 if(url.endsWith('admin_sync_premium_v2')){assert.equal(ref,'imlaihqihovqlrlrxott');writes++;return Response.json({result:'applied',receipts:1})}
 const accounts=ref.startsWith('yaq')?[member]:[];
 return Response.json({format:1,source_project:ref,snapshot_utc:new Date(now).toISOString(),eligible_count:accounts.length,exported_count:accounts.length,accounts,recent_pending_count:pending,unlinked_verified_count:0});
 };
 const run=(token=null,t=now)=>reconcile('original',token,env,mock,t);
 const pre=await run();assert.equal(pre.eligible,1);assert(!JSON.stringify(pre).includes('private'));
 await assert.rejects(run('fake'));await assert.rejects(run(pre.token,now+120001));
 pending=1;await assert.rejects(run(pre.token));pending=0;
 member={...a,email:'changed'};await assert.rejects(run(pre.token));member=a;
 assert.equal(writes,0);assert.equal((await run(pre.token)).applied,1);assert.equal(writes,1);
});
