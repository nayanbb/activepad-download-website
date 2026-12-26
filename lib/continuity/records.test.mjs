import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendManualRecord,readRecords,validateManualRecord} from './records.mjs';
const now=new Date('2026-12-26T12:00:00Z');
const env={ACTIVEPAD_ALTERNATIVE_SERVICE_KEY:'sb_secret_test'};
const body={action:'save_usage',slot:'original',cached:4.5678,uncached:1.2,reset:'2027-01-10'};
test('manual snapshot typed validation and rounding',()=>{
 assert.deepEqual(validateManualRecord(body,now),{kind:'usage_snapshot',slot:'original',cached_gb:4.568,uncached_gb:1.2,reset_date:'2027-01-10'});
 for(const x of [{cached:-1},{cached:'1'},{uncached:Infinity},{reset:'2027-02-30'},{reset:'2026-12-25'},{slot:'other'},{action:'sync_copy'}])assert.throws(()=>validateManualRecord({...body,...x},now));
 assert.deepEqual(validateManualRecord({action:'clear_usage',slot:'alternative'},now),{kind:'usage_cleared',slot:'alternative'});
});
test('latest manual events and history fetched only from Alternative',async()=>{
 const paths=[];
 const result=await readRecords(env,async(url,options)=>{
  paths.push(url);assert.equal(options.headers.apikey,'sb_secret_test');assert.equal(options.method,'GET');
  assert(url.startsWith('https://imlaihqihovqlrlrxott.supabase.co/rest/v1/continuity_admin_events_v1?'));
  return Response.json([]);
 });
 assert.equal(paths.length,3);assert.equal(result.state,'available');assert.equal(result.latest.original,null);
});
test('shared snapshot append only; cannot submit sync events',async()=>{
 const row=await appendManualRecord(body,env,async(url,opts)=>{
  assert.equal(opts.method,'POST');assert.equal(opts.headers.Prefer,'return=representation');
  const sent=JSON.parse(opts.body);assert.equal(sent.kind,'usage_snapshot');assert(!('id' in sent));return Response.json([{id:'test',...sent}]);
 },now);
 assert.equal(row.cached_gb,4.568);
 await assert.rejects(()=>appendManualRecord({...body,action:'sync_copy'},env,()=>{throw Error('unexpected fetch')},now));
});
test('unavailable records do not invent current usage',async()=>{
 assert.deepEqual(await readRecords({},()=>{throw Error('unexpected fetch')}),{state:'unavailable',latest:null,history:[]});
});
