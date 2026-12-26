import {compare,makeContinuity,makeTransport,inspectContinuity} from './sync.mjs';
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

test('original credential fallback is host-bound; independent health contains no private data',async()=>{
 const env={NEXT_PUBLIC_SUPABASE_URL:'https://yaqyhurlylhkmeslgvvk.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
 const fetcher=async(url,opts)=>{assert.equal(url,'https://yaqyhurlylhkmeslgvvk.supabase.co/rest/v1/rpc/export_premium_continuity_v1');assert.equal(opts.headers.apikey,'sb_secret_fixture');return Response.json(snap('original',[a('private-subject','2027-02-01',['private-payment'])]))};
 assert.throws(()=>makeTransport('original',{...env,NEXT_PUBLIC_SUPABASE_URL:'https://elsewhere.supabase.co'},fetcher),/credential/);
 const r=await inspectContinuity('original',env,fetcher);
 assert.equal(r.health.original.eligible,1);assert.equal(r.health.alternative.state,'not_configured');assert.equal(r.summary,null);
 assert(!JSON.stringify(r).includes('private-'));assert(!JSON.stringify(r).includes('sb_secret_'));
});

test('reverse read-only preview identifies standby renewal without writing to either database',async()=>{
 const original=snap('original',[a('one','2027-02-01',['p1'])]);
 const alternative=snap('alternative',[a('one','2027-03-04',['p1','p2'])]);
 const c=makeContinuity({original:async rpc=>{assert.equal(rpc,'export_premium_continuity_v1');return original},alternative:async rpc=>{assert.equal(rpc,'export_premium_continuity_v1');return alternative}});
 const r=await c.sync('alternative',{configuredActive:'alternative',preview:true});
 assert.equal(r.planned,1);assert.equal(r.receiptsMissing,1);assert.equal(r.applied,0);assert.equal(r.source,'alternative');assert.equal(r.target,'original');
 assert.equal(r.switchPerformed,false);assert(!JSON.stringify(r).includes('google_subject'));
});

test('active vs inactive counts and both direction plans are account-level; missing identity is unknown',async()=>{
 const orig=snap('original',[a('a','2027-01-01',['p1']),a('b','2026-12-20')]);
 orig.snapshot_utc='2026-12-26T12:00:00Z';
 const alt=snap('alternative',[a('a','2027-01-01',['p1'])]);alt.snapshot_utc=orig.snapshot_utc;
 const env={ACTIVEPAD_ORIGINAL_SERVICE_KEY:'sb_secret_original_fixture',ACTIVEPAD_ALTERNATIVE_SERVICE_KEY:'sb_secret_alternative_fixture'};
 const fetcher=async u=>Response.json(u.includes('yaqy')?orig:alt);
 const r=await inspectContinuity('original',env,fetcher);
 assert.equal(r.health.original.active,1);assert.equal(r.health.original.inactive,1);assert.equal(r.health.original.expiringSoon,1);
 assert.equal(r.directions.original.planned,1);assert.equal(r.directions.alternative.independent,1);assert.equal(r.summary.missing,1);
 orig.eligible_count=3;
 const bad=await inspectContinuity('original',env,fetcher);
 assert.equal(bad.health.original.active,null);assert.equal(bad.summary,null);assert.equal(bad.directions,null);
});
