import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readAllUsage,readUsage,billingOrganizations} from './usage.mjs';
const now=new Date('2026-12-26T05:00:00Z');
const org=billingOrganizations.original.slug;
const env={ACTIVEPAD_ORIGINAL_BILLING_TOKEN:'fixture-token',SUPABASE_SERVICE_ROLE_KEY:'never-used'};
const rate=variant=>({meter:'egress',variant,unit:{name:'GB',base_units:1e9},included:{scope:'organization',quantity:5e9}});
const sub={data:{type:'billing_subscription',id:org,attributes:{billing_cycle:{start:'2026-12-10T00:00:00Z',end:'2027-01-10T00:00:00Z'},plan:{id:'free'},rates:[rate('cached'),rate('uncached')]}}};
const use={data:{type:'organization_usage_meter',id:'egress',attributes:{aggregation:'sum',summary:{variants:[{variant:'cached',quantity:4.75e9},{variant:'uncached',quantity:1e9}]},buckets:[{start_at:'2026-12-25T00:00:00Z',variants:[{variant:'cached',quantity:1e9},{variant:'uncached',quantity:2e8}]}]}}};
test('reports official billing window, separate quotas and organization-wide usage',async()=>{
 const calls=[];
 const r=await readAllUsage(env,async(u,o)=>{calls.push(u);assert.equal(o.headers.Authorization,'Bearer fixture-token');assert(u.startsWith('https://api.supabase.com/v2/organizations/'+org));return Response.json(u.includes('/billing/subscription')?sub:use)},now);
 assert.equal(calls.length,2);assert(calls[1].includes('start_at=2026-12-10'));assert(!calls[1].includes('project_refs'));assert.equal(r.original.metrics.cached.percent,95);assert.equal(r.original.metrics.uncached.used,1);assert.equal(r.original.periodEnd,'2027-01-10T00:00:00.000Z');assert.equal(r.original.daily[0].cached,1);assert.equal(r.alternative.state,'not_configured');assert(!JSON.stringify(r).includes('fixture-token'));
});
test('does not use database keys or invent usage when no billing token',async()=>{
 const r=await readUsage('original',{SUPABASE_SERVICE_ROLE_KEY:'secret'},()=>{throw Error('must not call')},now);assert.equal(r.state,'not_configured');assert(!('metrics' in r));
});
test('denied, rate limited, missing variants and unknown quotas fail closed',async()=>{
 for(const [status,state] of [[403,'permission_denied'],[429,'rate_limited'],[404,'unavailable']])assert.equal((await readUsage('original',env,async()=>new Response('',{status}),now)).state,state);
 const bad=structuredClone(use);bad.data.attributes.summary.variants.pop();
 const r=await readUsage('original',env,async u=>Response.json(u.includes('/billing/subscription')?sub:bad),now);assert.equal(r.state,'unavailable');assert(!('metrics' in r));
});
