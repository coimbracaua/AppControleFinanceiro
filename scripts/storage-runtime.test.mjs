import {test} from 'node:test';
import assert from 'node:assert/strict';
import {storageConfiguration} from '../lib/storage-config.js';
import {createConfiguredHandler} from '../lib/storage-runtime.js';
import {createApp} from '../lib/vercel-core.js';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {withNeonFinance} from '../lib/neon-storage.js';
import {createTransferPlan,executeTransferPlan} from '../lib/finance-transfer.js';
import {createBlobStore,BlobStorageError} from '../lib/vercel-storage.js';

const DATA={schemaVersion:2,accounts:[{id:'a',name:'Conta sintética',initial:10000}],goals:[],transactions:[]};
function fixture(){
 const docs=new Map(),calls=[];let version=0;
 const blob={read:async p=>{calls.push(p);return structuredClone(docs.get(p)??null)},write:async(p,value,etag)=>{calls.push(p);if((docs.get(p)?.etag??null)!==etag)throw Error('conflict');docs.set(p,{value:structuredClone(value),etag:String(++version)})},conflict:e=>e.message==='conflict'};
 return {docs,calls,blob};
}
const preview=id=>({VERCEL_ENV:'preview',FINANCE_ENV_ID:id,VERCEL_BRANCH_URL:`${id}.vercel.app`});
async function request(app,host,route='state',method='GET',body=null,cookie=null,extraHeaders={}){
 const res={headers:{},setHeader(k,v){this.headers[k]=v},end(v){this.json=JSON.parse(v)}};
 await app({method,body,headers:{host,origin:`https://${host}`,...(cookie?{cookie}:{}),...extraHeaders}},res,route);return res;
}
async function setup(app,host){
 const response=await request(app,host,'auth','POST',{mode:'setup',password:'senha-sintetica-somente-teste'});
 assert.equal(response.statusCode,200);return response.headers['Set-Cookie'].split(';')[0];
}

test('qualquer branch Preview exige namespace e isola autenticação e finanças',async()=>{
 const {blob,docs}=fixture();
 const production=createConfiguredHandler({env:{VERCEL_ENV:'production'},blob});
 const prodCookie=await setup(production,'appfinanceiro-coimbracaua.vercel.app');
 await request(production,'appfinanceiro-coimbracaua.vercel.app','state','PUT',{data:DATA,revision:0},prodCookie);
 const original=structuredClone([...docs]);
 for(const [id,branch] of [['teste-a','codex/neon-backend'],['teste-b','feature/bolso-evolucao-financeira']]){
  const host=`${id}.vercel.app`,app=createConfiguredHandler({env:{...preview(id),VERCEL_GIT_COMMIT_REF:branch},blob});
  assert.equal((await request(app,host,'state','GET',null,prodCookie)).statusCode,401);
  const cookie=await setup(app,host);
  assert.equal((await request(app,host,'state','GET',null,prodCookie)).statusCode,401);
  assert.equal((await request(app,host,'state','GET',null,cookie)).json.revision,0);
  assert.equal((await request(app,host,'state','PUT',{data:DATA,revision:0},cookie)).statusCode,200);
  assert.ok(docs.has(`preview/${id}/auth/owner.json`));
  assert.ok(docs.has(`preview/${id}/finance/owner.json`));
 }
 for(const [key,value]of original)assert.deepEqual(docs.get(key),value);
});

test('Preview incompleto, backend desconhecido e ambiente ausente falham antes de acessar storage',async()=>{
 for(const env of [{}, {VERCEL_ENV:'preview'}, {...preview('a'),FINANCE_ENV_ID:'../owner'}, {...preview('a'),FINANCE_ENV_ID:'production'}, {...preview('a'),VERCEL_BRANCH_URL:'appfinanceiro-coimbracaua.vercel.app'}, {...preview('a'),FINANCE_STORAGE:'typo'}, {...preview('a'),FINANCE_STORAGE:'neon'}, {...preview('a'),FINANCE_READ_ONLY:'yes'}]){
  const {blob,calls}=fixture();const response=await request(createConfiguredHandler({env,blob}),'test.vercel.app');
  assert.equal(response.statusCode,503);assert.equal(calls.length,0);
  assert.deepEqual(response.json,{error:'Armazenamento indisponível. Tente novamente.'});
 }
});

test('produção preserva caminhos legados e exige confirmação explícita para Neon',()=>{
 assert.equal(storageConfiguration({VERCEL_ENV:'production'}).prefix,'');
 const env={VERCEL_ENV:'production',FINANCE_STORAGE:'neon',DATABASE_URL:'synthetic-only'};
 assert.throws(()=>storageConfiguration(env));
 assert.equal(storageConfiguration({...env,FINANCE_PRODUCTION_NEON_CONFIRMED:'true'}).ownerId,'owner');
 assert.equal(storageConfiguration({...preview('a'),VERCEL_ENV:'development'}).ownerId,'development:a');
});

test('modo manutenção permite leitura/login mas não grava estado financeiro',async()=>{
 const {blob,docs}=fixture(),env=preview('maint'),host=env.VERCEL_BRANCH_URL;
 const app=createConfiguredHandler({env,blob});const cookie=await setup(app,host);
 await request(app,host,'state','PUT',{data:DATA,revision:0},cookie);
 const unchanged=()=>[...docs].filter(([path])=>!path.endsWith('/auth/sessions.json'));
 const before=structuredClone(unchanged());const maintenance=createConfiguredHandler({env:{...env,FINANCE_READ_ONLY:'true'},blob});
 assert.equal((await request(maintenance,host,'state','GET',null,cookie)).statusCode,200);
 assert.equal((await request(maintenance,host,'auth','POST',{password:'senha-sintetica-somente-teste'})).statusCode,200);
 assert.equal((await request(maintenance,host,'state','PUT',{data:DATA,revision:1},cookie)).statusCode,503);
 assert.deepEqual(unchanged(),before);
});

test('runtime Neon usa namespace SQL e não toca finanças Blob nem faz fallback',async()=>{
 const {blob,docs}=fixture(),env={...preview('neon-a'),FINANCE_STORAGE:'neon',DATABASE_URL:'synthetic-only'};
 const calls=[];let row=null,broken=false;
 const query=async(sql,params)=>{
  calls.push({sql,params});if(broken)throw Error('synthetic connection detail must not escape');
  if(sql.startsWith('SELECT'))return row?[structuredClone(row)]:[];
  if(sql.startsWith('INSERT')){if(row)return [];row={data:JSON.parse(params[1]),revision:params[2]};return [{revision:params[2]}]}
  throw Error('Unexpected query');
 };
 const app=createConfiguredHandler({env,blob,queryFactory:()=>query}),host=env.VERCEL_BRANCH_URL;
 const cookie=await setup(app,host);
 assert.equal((await request(app,host,'state','PUT',{data:DATA,revision:0},cookie)).statusCode,200);
 assert.equal((await request(app,host,'state','GET',null,cookie)).json.revision,1);
 assert.ok(calls.every(c=>c.params[0]==='preview:neon-a'));
 assert.deepEqual([...docs.keys()],['preview/neon-a/auth/owner.json','preview/neon-a/auth/sessions.json']);
 broken=true;const response=await request(app,host,'state','GET',null,cookie);
 assert.equal(response.statusCode,503);assert.ok(!JSON.stringify(response.json).includes('connection detail'));
 assert.deepEqual([...docs.keys()],['preview/neon-a/auth/owner.json','preview/neon-a/auth/sessions.json']);
});

test('API recusa incremento de revisão que perderia precisão',async()=>{
 const {blob,docs}=fixture();const app=createApp(blob,{setupHost:'test.vercel.app'});const cookie=await setup(app,'test.vercel.app');
 docs.set('finance/owner.json',{value:{data:DATA,revision:Number.MAX_SAFE_INTEGER},etag:'last'});
 assert.equal((await request(app,'test.vercel.app','state','PUT',{data:DATA,revision:Number.MAX_SAFE_INTEGER},cookie)).statusCode,400);
 assert.equal(docs.get('finance/owner.json').etag,'last');
});

test('homologação externa é opt-in e não usa conexão implícita de produção',()=>{
 for(const env of [
  {NEON_TEST_DATABASE_URL:'',BOLSO_NEON_TEST_ACK:'',DATABASE_URL:'synthetic-unused'},
  {NEON_TEST_DATABASE_URL:'synthetic-unused',BOLSO_NEON_TEST_ACK:'synthetic-only',VERCEL_ENV:'production'},
 ]){
  const result=spawnSync(process.execPath,[fileURLToPath(new URL('./neon-integration.mjs',import.meta.url))],{env:{...process.env,...env},encoding:'utf8',timeout:5000});
  assert.equal(result.status,1);
  assert.match(result.stderr,/Teste não iniciado/);
  assert.doesNotMatch(result.stdout+result.stderr,/synthetic-unused/);
 }
});

test('abas autenticadas antigas não sobrescrevem dados após ida ou rollback',async()=>{
 const {blob}=fixture();const host='synthetic.vercel.app';
 const blobApp=createApp(blob,{setupHost:host});const cookie=await setup(blobApp,host);
 await request(blobApp,host,'state','PUT',{data:DATA,revision:0},cookie);
 const current=structuredClone(DATA);current.accounts[0].initial=20000;
 await request(blobApp,host,'state','PUT',{data:current,revision:1},cookie);
 let row=null;
 const query=async(sql,params)=>{
  if(sql.startsWith('SELECT'))return row?[structuredClone(row)]:[];
  if(sql.startsWith('INSERT')){if(row)return []}
  else if(!row||row.revision!==params[3])return [];
  row={data:JSON.parse(params[1]),revision:params[2]};return [{revision:row.revision}];
 };
 const neon=withNeonFinance(blob,query,{ownerId:'synthetic-aba'});
 const neonApp=createApp(neon,{setupHost:host});
 const outbound=await createTransferPlan({source:blob,target:neon});
 await executeTransferPlan({source:blob,target:neon,plan:outbound,maintenanceConfirmed:true});
 assert.equal(outbound.nextRevision,3);
 for(const oldRevision of [0,1,2])assert.equal((await request(neonApp,host,'state','PUT',{data:DATA,revision:oldRevision},cookie)).statusCode,409);
 assert.equal((await request(neonApp,host,'state','GET',null,cookie)).json.data.accounts[0].initial,20000);
 current.accounts[0].initial=25000;
 assert.equal((await request(neonApp,host,'state','PUT',{data:current,revision:3},cookie)).statusCode,200);
 const back=await createTransferPlan({source:neon,target:blob});
 await executeTransferPlan({source:neon,target:blob,plan:back,maintenanceConfirmed:true});
 assert.equal(back.nextRevision,5);
 for(const oldRevision of [1,2,3,4])assert.equal((await request(blobApp,host,'state','PUT',{data:DATA,revision:oldRevision},cookie)).statusCode,409);
 const after=await request(blobApp,host,'state','GET',null,cookie);
 assert.equal(after.json.data.accounts[0].initial,25000);assert.equal(after.json.revision,5);
});

class FakeNotFoundError extends Error {}
class FakePreconditionFailedError extends Error {}

function jsonStream(value){
 return new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}).body;
}

test('createBlobStore lê ETag canônico via head antes de get e ignora ETag fraco/vazio do get',async()=>{
 for(const edgeEtag of ['W/"weak-edge-etag"','']){
  const order=[];
  const store=createBlobStore({
   NotFoundError:FakeNotFoundError,
   PreconditionFailedError:FakePreconditionFailedError,
   async headBlob(path){order.push(`head:${path}`);return {etag:'"strong-canonical-etag"'}},
   async getBlob(path,opts){
    order.push(`get:${path}`);
    assert.deepEqual(opts,{access:'private',useCache:false});
    return {stream:jsonStream({ok:true}),blob:{etag:edgeEtag}};
   },
   async putBlob(){throw Error('não deve gravar neste teste')}
  });
  const doc=await store.read('finance/owner.json');
  assert.deepEqual(order,['head:finance/owner.json','get:finance/owner.json']);
  assert.deepEqual(doc,{value:{ok:true},etag:'"strong-canonical-etag"'});
 }
});

test('createBlobStore retorna null em NotFoundError sem chamar get e se get retornar null',async()=>{
 let getCalls=0;
 const missing=createBlobStore({
  NotFoundError:FakeNotFoundError,
  PreconditionFailedError:FakePreconditionFailedError,
  async headBlob(){throw new FakeNotFoundError('missing')},
  async getBlob(){getCalls++;return null},
  async putBlob(){throw Error('unexpected')}
 });
 assert.equal(await missing.read('finance/owner.json'),null);
 assert.equal(getCalls,0);

 const vanished=createBlobStore({
  NotFoundError:FakeNotFoundError,
  PreconditionFailedError:FakePreconditionFailedError,
  async headBlob(){return {etag:'"etag-1"'}},
  async getBlob(){return null},
  async putBlob(){throw Error('unexpected')}
 });
 assert.equal(await vanished.read('finance/owner.json'),null);
});

test('createBlobStore lança BlobStorageError quando head retorna etag vazio ou falha inesperada',async()=>{
 const emptyEtag=createBlobStore({
  NotFoundError:FakeNotFoundError,
  PreconditionFailedError:FakePreconditionFailedError,
  async headBlob(){return {etag:''}},
  async getBlob(){throw Error('não deve chamar get sem etag forte')},
  async putBlob(){throw Error('unexpected')}
 });
 await assert.rejects(()=>emptyEtag.read('finance/owner.json'),BlobStorageError);

 const failedHead=createBlobStore({
  NotFoundError:FakeNotFoundError,
  PreconditionFailedError:FakePreconditionFailedError,
  async headBlob(){throw Error('rede indisponível')},
  async getBlob(){throw Error('unexpected')},
  async putBlob(){throw Error('unexpected')}
 });
 await assert.rejects(()=>failedHead.read('finance/owner.json'),BlobStorageError);
});

test('createBlobStore aplica allowOverwrite/ifMatch corretamente e preserva conflitos',async()=>{
 const puts=[];
 const store=createBlobStore({
  NotFoundError:FakeNotFoundError,
  PreconditionFailedError:FakePreconditionFailedError,
  async headBlob(){return {etag:'"e1"'}},
  async getBlob(){return null},
  async putBlob(path,body,opts){puts.push({path,body,opts});return {etag:'"e2"'}}
 });
 await store.write('finance/owner.json',{a:1},null);
 await store.write('finance/owner.json',{a:2},'"etag-forte"');
 assert.deepEqual(puts[0].opts,{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:false});
 assert.equal('ifMatch' in puts[0].opts,false);
 assert.deepEqual(puts[1].opts,{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:true,ifMatch:'"etag-forte"'});

 for(const err of [new FakePreconditionFailedError('412'),new Error('This blob already exists')]){
  const conflictStore=createBlobStore({
   NotFoundError:FakeNotFoundError,
   PreconditionFailedError:FakePreconditionFailedError,
   async headBlob(){return {etag:'"e1"'}},
   async getBlob(){return null},
   async putBlob(){throw err}
  });
  assert.equal(conflictStore.conflict(err),true);
  await assert.rejects(()=>conflictStore.write('finance/owner.json',{a:3},'"etag-forte"'),caught=>caught===err);
 }

 const brokenStore=createBlobStore({
  NotFoundError:FakeNotFoundError,
  PreconditionFailedError:FakePreconditionFailedError,
  async headBlob(){return {etag:'"e1"'}},
  async getBlob(){return null},
  async putBlob(){throw new Error('erro inesperado de transporte')}
 });
 assert.equal(brokenStore.conflict(new Error('erro inesperado de transporte')),false);
 await assert.rejects(()=>brokenStore.write('finance/owner.json',{a:3},'"etag-forte"'),BlobStorageError);
});

test('createApp com createBlobStore permite edições manuais após importação mesmo com ETag fraco no get',async()=>{
 const docs=new Map();
 let version=0;
 let forceNextPutConflict=false;
 const store=createBlobStore({
  NotFoundError:FakeNotFoundError,
  PreconditionFailedError:FakePreconditionFailedError,
  async headBlob(path){
   const doc=docs.get(path);
   if(!doc)throw new FakeNotFoundError('not found');
   return {etag:doc.etag};
  },
  async getBlob(path,opts){
   assert.deepEqual(opts,{access:'private',useCache:false});
   const doc=docs.get(path);
   if(!doc)return null;
   return {stream:jsonStream(doc.value),blob:{etag:'W/"compressed-edge-etag"'}};
  },
  async putBlob(path,body,opts){
   const current=docs.get(path);
   if(forceNextPutConflict){forceNextPutConflict=false;throw new FakePreconditionFailedError('412')}
   if(opts.allowOverwrite){
    if(!current||current.etag!==opts.ifMatch)throw new FakePreconditionFailedError('412');
   }else if(current){
    throw new Error('Vercel Blob: This blob already exists');
   }
   const etag=`"canonical-${++version}"`;
   docs.set(path,{value:JSON.parse(body),etag});
   return {etag};
  }
 });
 const host='preview-test.vercel.app';
 const app=createApp(store,{setupHost:host});
 const cookie=await setup(app,host);

 const imported=structuredClone(DATA);
 imported.transactions=[{id:'t1',type:'income',status:'realized',account:'a',category:'Salário',description:'Salário',amount:500000,date:'2026-01-15',realizedDate:'2026-01-15'}];
 const impRes=await request(app,host,'state','PUT',{data:imported,revision:0},cookie,{'x-bolso-import':'save'});
 assert.equal(impRes.statusCode,200);
 assert.equal(impRes.json.revision,1);

 const afterAccount=structuredClone(imported);
 afterAccount.accounts.push({id:'b',name:'Carteira',initial:5000});
 const res2=await request(app,host,'state','PUT',{data:afterAccount,revision:1},cookie);
 assert.equal(res2.statusCode,200);
 assert.equal(res2.json.revision,2);

 const afterGoal=structuredClone(afterAccount);
 afterGoal.goals.push({id:'g1',name:'Reserva',reason:'Segurança',target:100000,deadline:'',icon:'◎',emergency:false,essentialMonthly:0});
 const res3=await request(app,host,'state','PUT',{data:afterGoal,revision:2},cookie);
 assert.equal(res3.statusCode,200);
 assert.equal(res3.json.revision,3);

 forceNextPutConflict=true;
 const conflictRes=await request(app,host,'state','PUT',{data:afterGoal,revision:3},cookie);
 assert.equal(conflictRes.statusCode,409);

 const fetched=await request(app,host,'state','GET',null,cookie);
 assert.equal(fetched.statusCode,200);
 assert.equal(fetched.json.revision,3);
 assert.equal(fetched.json.data.accounts.length,2);
 assert.equal(fetched.json.data.goals.length,1);
});
