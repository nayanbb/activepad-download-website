import {test} from 'node:test';
import assert from 'node:assert/strict';
import {independentRelease} from './release.mjs';
import {validate,makeControlStore} from './control.mjs';
const config={active:'alternative',epoch:1,mode:'maintenance',publishDownload:true,downloadUrl:'https://www.mediafire.com/file/abc/test.apk/file',releaseVersion:'2',releaseName:'Activepad Max 1.1'};
test('independent release works with neither Supabase connected',async()=>{
 const env={ACTIVEPAD_CONFIG_ID:'ecfg_test',ACTIVEPAD_CONFIG_READ_TOKEN:'fake'};
 const release=await independentRelease(env,async(url)=>{assert.match(url,/global-config.vercel.com/);return Response.json(config)});
 assert.equal(release.releaseVersion,'2');assert.equal(release.active,'alternative');
});
test('no unpublished, default, invalid or arbitrary redirected releases',async()=>{
 assert.equal(await independentRelease({}),null);
 assert.throws(()=>validate({...config,downloadUrl:'https://evil.example/file/a'}));
 assert.equal(await independentRelease({ACTIVEPAD_CONFIG_ID:'ecfg_test',ACTIVEPAD_CONFIG_READ_TOKEN:'fake'},async()=>Response.json({...config,publishDownload:false})),null);
 assert.equal(await independentRelease({ACTIVEPAD_EMERGENCY_DOWNLOAD_ENABLED:'true',ACTIVEPAD_EMERGENCY_DOWNLOAD_URL:'https://evil.example/file/a'}),null);
});
test('explicit independent environment emergency link',async()=>{
 const env={ACTIVEPAD_EMERGENCY_DOWNLOAD_ENABLED:'true',ACTIVEPAD_EMERGENCY_DOWNLOAD_URL:config.downloadUrl,ACTIVEPAD_EMERGENCY_RELEASE_VERSION:'2',ACTIVEPAD_EMERGENCY_RELEASE_NAME:config.releaseName};
 assert.equal((await independentRelease(env)).downloadUrl,config.downloadUrl);
});
test('control compare-and-set uses expected digest and no secrets in public config',async()=>{
 let patch;const store=makeControlStore({ACTIVEPAD_CONFIG_ID:'ecfg_test',ACTIVEPAD_CONFIG_READ_TOKEN:'fake',ACTIVEPAD_CONFIG_WRITE_TOKEN:'fake'},async(url,opts)=>{
  if(opts.method==='PATCH'){patch=opts;return Response.json({ok:true});}
  if(url.endsWith('/items'))return Response.json([{key:'activepad-routing-v1',value:config}]);
  if(url.includes('/item/'))return Response.json({...config,secret:'not-public'});
  return Response.json({digest:'abc'});
 });
 assert.equal((await store.readAdmin()).digest,'abc');assert.equal((await store.readPublic()).secret,undefined);
 await store.compareAndSet('abc',{...config,epoch:2});assert.equal(patch.headers['If-Match'],'"abc"');
 assert.equal(JSON.parse(patch.body).items[0].value.epoch,2);
});
