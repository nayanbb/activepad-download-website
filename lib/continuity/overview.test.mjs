import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readAllOverview,readCount,readOverview} from './overview.mjs';
const env={ACTIVEPAD_ORIGINAL_SERVICE_KEY:'sb_secret_original_fixture',ACTIVEPAD_ALTERNATIVE_SERVICE_KEY:'sb_secret_alternative_fixture'};
const now=new Date('2026-12-26T12:00:00Z');
test('separate host-bound count-only reads; no identifiers or secrets returned',async()=>{
 const calls=[];
 const result=await readAllOverview(env,async(url,opts)=>{
  const u=new URL(url);calls.push(u);assert.equal(opts.method,'HEAD');assert.equal(opts.cache,'no-store');assert.equal(opts.headers.Prefer,'count=exact');assert.equal(u.searchParams.get('select'),'id');assert.equal(u.searchParams.get('limit'),'1');
  assert.equal(opts.headers.apikey,u.hostname.startsWith('yaqy')?env.ACTIVEPAD_ORIGINAL_SERVICE_KEY:env.ACTIVEPAD_ALTERNATIVE_SERVICE_KEY);
  const n=u.searchParams.get('subscription_id')==='is.null'?1:44;
  return new Response(null,{headers:{'content-range':'0-0/'+n},status:206});
 },now);
 assert.equal(calls.length,18);assert.equal(result.original.counts.paidUnlinked,1);assert.equal(result.alternative.counts.verifiedPaid,44);assert.equal(result.original.state,'available');assert(!JSON.stringify(result).includes('sb_secret'));
 const open=calls.find(u=>u.searchParams.has('order_expires_at'));assert.equal(open.searchParams.get('order_expires_at'),'gt.'+now.toISOString());
});
test('missing keys and errors never masquerade as zero',async()=>{
 const none=await readOverview('alternative',{},()=>{throw Error('must not fetch')},now);assert.equal(none.state,'not_configured');assert.equal(none.counts,null);
 const result=await readOverview('original',env,async u=>new Response(null,{status:new URL(u).searchParams.has('subscription_id')?403:200,headers:{'content-range':'*/0'}}),now);
 assert.equal(result.state,'partial');assert.equal(result.counts.paidUnlinked,null);assert.equal(result.counts.pending,0);
});
test('reject invalid count or server result, accept confirmed zero',async()=>{
 const c={project:'fixture',headers:{}};
 await assert.rejects(()=>readCount(c,'premium_payments',{},async()=>new Response(null,{status:200,headers:{'content-range':'0-0/*'}})));
 await assert.rejects(()=>readCount(c,'premium_payments',{},async()=>new Response(null,{status:403,headers:{'content-range':'*/0'}})));
 assert.equal(await readCount(c,'premium_payments',{},async()=>new Response(null,{status:200,headers:{'content-range':'*/0'}})),0)
});
