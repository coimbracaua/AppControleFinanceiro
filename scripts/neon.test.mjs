import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNeonQuery,withNeonFinance,FinanceConflict,NeonStorageError,createStorageStatus} from '../lib/neon-storage.js';
import {createApp} from '../lib/vercel-core.js';
import {previewAuthConfiguration,withPreviewAuth} from '../lib/preview-auth.js';

const DATA={accounts:[{id:'a',name:'Conta sintética',initial:10000}],goals:[],transactions:[]};
function fixture(){
 const docs=new Map();const db=new Map();const calls=[];
 const blob={async read(p){return docs.get(p)||null},async write(p,value,etag){if((docs.get(p)?.etag??null)!==etag)throw new FinanceConflict();docs.set(p,{value,etag:'blob-1'})},conflict:e=>e instanceof FinanceConflict};
 // In-memory SQL transport fixture: no network, credentials or real user data.
 const query=async(text,params)=>{
  calls.push({text,params});
  const [id,data,revision,expected]=params;const old=db.get(id);
  if(text.startsWith('SELECT'))return old?[structuredClone(old)]:[];
  if(text.startsWith('INSERT')){if(old)return [];db.set(id,{data:JSON.parse(data),revision:String(revision)});return [{revision:String(revision)}]}
  if(!old||Number(old.revision)!==expected)return [];
  db.set(id,{data:JSON.parse(data),revision:String(revision)});return [{revision:String(revision)}];
 };
 return {store:withNeonFinance(blob,query),docs,db,calls};
}
async function request(app,route,method='GET',body=null,cookie=null){
 const req={method,body,headers:{host:'synthetic.invalid',origin:'https://synthetic.invalid',...(cookie?{cookie}:{})}};
 const res={headers:{},setHeader(k,v){this.headers[k]=v},end(v){this.json=JSON.parse(v)}};
 await app(req,res,route);return res;
}

test('Neon state round trip keeps auth in Blob and queries parameterized',async()=>{
 const f=fixture();await f.store.write('auth/owner.json',{synthetic:true},null);
 assert.equal(f.calls.length,0);assert.equal((await f.store.read('auth/owner.json')).value.synthetic,true);
 assert.equal(await f.store.read('finance/owner.json'),null);
 await f.store.write('finance/owner.json',{data:DATA,revision:1},null);
 assert.deepEqual(await f.store.read('finance/owner.json'),{value:{data:DATA,revision:1},etag:'1'});
 assert.equal(f.docs.has('finance/owner.json'),false);
 const write=f.calls.find(c=>c.text.startsWith('INSERT'));assert.match(write.text,/\$2::jsonb/);assert.equal(write.params[1],JSON.stringify(DATA));
});
test('simultaneous initial writes accept one writer',async()=>{
 const f=fixture();const results=await Promise.allSettled([1,2].map(()=>f.store.write('finance/owner.json',{data:DATA,revision:1},null)));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.filter(r=>r.status==='rejected'&&f.store.conflict(r.reason)).length,1);
});
test('two writers with the same revision cannot overwrite each other',async()=>{
 const f=fixture();await f.store.write('finance/owner.json',{data:DATA,revision:1},null);
 const results=await Promise.allSettled([1,2].map(()=>f.store.write('finance/owner.json',{data:DATA,revision:2},'1')));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await f.store.read('finance/owner.json')).value.revision,2);
 await assert.rejects(f.store.write('finance/owner.json',{data:DATA,revision:3},'1'),FinanceConflict);
});
test('unsafe database revision is rejected without truncation',async()=>{
 const f=fixture();f.db.set('owner',{data:DATA,revision:'9007199254740992'});
 await assert.rejects(f.store.read('finance/owner.json'),NeonStorageError);
});
test('authenticated API uses Neon revision and denies stale requests',async()=>{
 const f=fixture();const app=createApp(f.store,{setupHost:'synthetic.invalid'});
 assert.equal((await request(app,'state')).statusCode,401);
 const setup=await request(app,'auth','POST',{mode:'setup',password:'synthetic-only-password-123'});
 const cookie=setup.headers['Set-Cookie'].split(';')[0];
 assert.equal((await request(app,'state','PUT',{data:DATA,revision:0},cookie)).statusCode,200);
 assert.equal((await request(app,'state','PUT',{data:DATA,revision:0},cookie)).statusCode,409);
 const read=await request(app,'state','GET',null,cookie);assert.deepEqual(read.json,{data:DATA,revision:1});
 assert.equal(f.docs.has('auth/owner.json'),true);assert.equal(f.db.has('owner'),true);
});
test('missing Neon configuration fails closed with sanitized 503',async()=>{
 const f=fixture();const setupApp=createApp(f.store,{setupHost:'synthetic.invalid'});
 const setup=await request(setupApp,'auth','POST',{mode:'setup',password:'synthetic-only-password-123'});
 const cookie=setup.headers['Set-Cookie'].split(';')[0];
 const broken=withNeonFinance({read:async p=>f.docs.get(p),conflict:()=>false},createNeonQuery(undefined));
 const response=await request(createApp(broken),'state','GET',null,cookie);
 assert.equal(response.statusCode,503);assert.deepEqual(response.json,{error:'Armazenamento indisponível. Tente novamente.'});
});
test('preview connectivity check reads only schema metadata',async()=>{
 let queryText;const status=createStorageStatus(async text=>{queryText=text;return [{schema_ready:true}]},true);
 const res=await request(status,'unused');assert.equal(res.statusCode,200);assert.deepEqual(res.json,{storage:'neon',ready:true});assert.match(queryText,/to_regclass/);assert.doesNotMatch(queryText,/SELECT .*data FROM/);
});
test('connectivity check is disabled outside preview and handles faults',async()=>{
 let calls=0;const query=async()=>{calls++;throw Error('synthetic secret must never escape')};
 assert.equal((await request(createStorageStatus(query,false),'unused')).statusCode,404);assert.equal(calls,0);
 const fault=await request(createStorageStatus(query,true),'unused');assert.equal(fault.statusCode,503);assert.equal(JSON.stringify(fault.json).includes('secret'),false);
 assert.equal((await request(createStorageStatus(query,true),'unused','POST')).statusCode,405);
});

test('synthetic Preview auth never reads or overwrites the production owner',async()=>{
 const docs=new Map([['auth/owner.json',{value:{productionMarker:true},etag:'production-1'}]]);
 const base={read:async p=>docs.get(p)||null,write:async(p,value,etag)=>{assert.equal(etag,null);assert.equal(docs.has(p),false);docs.set(p,{value,etag:'test-1'})},conflict:()=>false};
 const config=previewAuthConfiguration({VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'codex/neon-backend',FINANCE_STORAGE:'neon',VERCEL_BRANCH_URL:'test-neon.vercel.app'});
 assert.equal(config.isolated,true);assert.equal(config.setupHost,'test-neon.vercel.app');
 const store=withPreviewAuth(base,true);assert.equal(await store.read('auth/owner.json'),null);
 await store.write('auth/owner.json',{syntheticMarker:true},null);
 assert.equal((await store.read('auth/owner.json')).value.syntheticMarker,true);
 assert.deepEqual(docs.get('auth/owner.json'),{value:{productionMarker:true},etag:'production-1'});
 assert.equal(withPreviewAuth(base,false),base);
});
test('preview setup host cannot be used by production or another branch',()=>{
 const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'codex/neon-backend',FINANCE_STORAGE:'neon',VERCEL_BRANCH_URL:'test-neon.vercel.app'};
 for(const override of [{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'other'},{FINANCE_STORAGE:'blob'}]){
  assert.deepEqual(previewAuthConfiguration({...env,...override}),{isolated:false,setupHost:'appfinanceiro-coimbracaua.vercel.app'});
 }
 assert.throws(()=>previewAuthConfiguration({...env,VERCEL_BRANCH_URL:'invalid.example'}));
 assert.throws(()=>previewAuthConfiguration({...env,VERCEL_BRANCH_URL:undefined}));
});
