import {compare,makeContinuity} from './sync.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const a=(subject,expiry,receipts=[])=>({google_subject:subject,subscriptions:[{id:subject,status:'active',started_at:'2026-12-01',expires_at:expiry}],verified_payments:receipts.map(id=>({id}))});
const snap=(slot,accounts)=>({format:1,source_project:slot==='original'?'yaqyhurlylhkmeslgvvk':'imlaihqihovqlrlrxott',snapshot_utc:new Date().toISOString(),accounts,eligible_count:accounts.length,exported_count:accounts.length,recent_pending_count:0,unlinked_verified_count:0});
test('missing accounts and newer alternative renewal preserved',()=>{
 const s=snap('original',[a('one','2027-02-01',['p1']),a('two','2027-02-01')]);
 const t=snap('alternative',[a('one','2027-03-04',['p1','p2'])]);
 const r=compare(s,t);assert.equal(r.counts.missing,1);assert.equal(r.counts.destinationAhead,1);assert.equal(r.actions[0].google_subject,'two');
});
test('independent paid renewals require review',()=>{
 const r=compare(snap('original',[a('one','2027-02-01',['p1','p2'])]),snap('alternative',[a('one','2027-02-01',['p1','p3'])]));
 assert.equal(r.counts.conflicts,1);assert.equal(r.actions.length,0);
});
test('one-way sync only, redacted response and preview',async()=>{
 const s=snap('original',[a('one','2027-02-01')]),t=snap('alternative',[]);let writes=0;
 const c=makeContinuity({original:async()=>s,alternative:async(r,args)=>{if(r==='export_premium_continuity_v1')return t;assert.equal(args.p_member.google_subject,'one');writes++;return {result:'applied'}}});
 assert.equal((await c.sync('original',{configuredActive:'original',preview:true})).planned,1);
 assert.equal(writes,0);
 const result=await c.sync('original',{configuredActive:'original'});
 assert.equal(writes,1);assert.equal(result.applied,1);assert.equal(result.switchPerformed,false);assert(!JSON.stringify(result).includes('google_subject'));
 await assert.rejects(()=>c.sync('original',{configuredActive:'alternative'}),/configured active/);
});
