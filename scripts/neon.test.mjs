import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNeonQuery,withNeonFinance,FinanceConflict,NeonStorageError} from '../lib/neon-storage.js';

const DATA={schemaVersion:2,accounts:[{id:'a',name:'Conta sintética',initial:10000}],goals:[],transactions:[]};

test('leitura legada permite corrigir déficit temporal sem relaxar gravações ou estrutura',async()=>{
 const f=fixture(),data={accounts:[{id:'a',name:'Sintética',initial:0}],goals:[],transactions:[
  {id:'past',account:'a',type:'expense',amount:100,date:'2020-01-01',description:'Sintético',category:'Outros'},
  {id:'future',account:'a',type:'income',amount:100,date:'2099-01-01',description:'Sintético',category:'Outros'}
 ]};
 f.db.set('owner',{data,revision:'1'});
 assert.deepEqual((await f.store.read('finance/owner.json')).value.data,data);
 await assert.rejects(()=>f.store.write('finance/owner.json',{data,revision:2},'1'),NeonStorageError);
 data.transactions[0].account='missing';
 await assert.rejects(()=>f.store.read('finance/owner.json'),NeonStorageError);
 data.transactions[0].account='a';data.schemaVersion=2;
 data.transactions.forEach(t=>{t.status=t.id==='past'?'realized':'planned';t.realizedDate=t.id==='past'?t.date:null});
 await assert.rejects(()=>f.store.read('finance/owner.json'),NeonStorageError);
});
function fixture(){
 const db=new Map(),docs=new Map(),calls=[],blobCalls=[];
 const blob={
  async read(path){blobCalls.push(['read',path]);return docs.get(path)||null},
  async write(path,value,etag){blobCalls.push(['write',path]);if((docs.get(path)?.etag??null)!==etag)throw new FinanceConflict();const result={value,etag:'blob-1'};docs.set(path,result);return result},
  conflict:error=>error instanceof FinanceConflict
 };
 // Synthetic SQL transport only: these tests never connect to PostgreSQL.
 const query=async(text,params)=>{
  calls.push({text,params});const [id,data,revision,expected]=params,old=db.get(id);
  if(text.startsWith('SELECT'))return old?[structuredClone(old)]:[];
  if(text.startsWith('INSERT')){if(old)return [];db.set(id,{data:JSON.parse(data),revision:String(revision)});return [{revision:String(revision)}]}
  assert.ok(text.startsWith('UPDATE'));
  if(!old||Number(old.revision)!==expected)return [];
  db.set(id,{data:JSON.parse(data),revision:String(revision)});return [{revision:String(revision)}];
 };
 return {db,docs,calls,blobCalls,blob,query,store:withNeonFinance(blob,query)};
}

test('Neon round trip uses parameters and leaves authentication in Blob',async()=>{
 const f=fixture();await f.store.write('auth/owner.json',{synthetic:true},null);
 assert.equal((await f.store.read('auth/owner.json')).value.synthetic,true);assert.equal(f.calls.length,0);
 assert.equal(await f.store.read('finance/owner.json'),null);
 await f.store.write('finance/owner.json',{data:DATA,revision:1},null);
 assert.deepEqual(await f.store.read('finance/owner.json'),{value:{data:DATA,revision:1},etag:'1'});
 assert.equal(f.docs.has('finance/owner.json'),false);
 assert.deepEqual(f.calls.find(c=>c.text.startsWith('INSERT')).params,['owner',JSON.stringify(DATA),1]);
 assert.match(f.calls.find(c=>c.text.startsWith('INSERT')).text,/\$2::jsonb/);
});
test('simultaneous initial writers accept exactly one state',async()=>{
 const f=fixture();const results=await Promise.allSettled([1,2].map(()=>f.store.write('finance/owner.json',{data:DATA,revision:1},null)));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.filter(r=>r.status==='rejected'&&r.reason instanceof FinanceConflict).length,1);
});
test('simultaneous updates compare revision atomically and never overwrite a newer state',async()=>{
 const f=fixture();await f.store.write('finance/owner.json',{data:DATA,revision:1},null);
 const results=await Promise.allSettled([1,2].map(()=>f.store.write('finance/owner.json',{data:DATA,revision:2},'1')));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.filter(r=>r.status==='rejected'&&f.store.conflict(r.reason)).length,1);
 await assert.rejects(f.store.write('finance/owner.json',{data:DATA,revision:3},'1'),FinanceConflict);
 assert.equal((await f.store.read('finance/owner.json')).value.revision,2);
 assert.match(f.calls.find(c=>c.text.startsWith('UPDATE')).text,/WHERE user_id=\$1 AND revision=\$4/);
});
test('server owner scopes are isolated and never interpolated in SQL',async()=>{
 const f=fixture(),scope="preview'; DROP TABLE synthetic; --";
 const preview=withNeonFinance(f.blob,f.query,{ownerId:scope});
 await f.store.write('finance/owner.json',{data:DATA,revision:1},null);
 assert.equal(await preview.read('finance/owner.json'),null);
 const other=structuredClone(DATA);other.accounts[0].initial=20000;
 await preview.write('finance/owner.json',{data:other,revision:1},null);
 assert.equal((await f.store.read('finance/owner.json')).value.data.accounts[0].initial,10000);
 assert.equal((await preview.read('finance/owner.json')).value.data.accounts[0].initial,20000);
 assert.ok(f.calls.every(c=>!c.text.includes(scope)));
 assert.ok(f.calls.some(c=>c.params[0]===scope));
 for(const ownerId of ['',null,12,'   '])assert.throws(()=>withNeonFinance(f.blob,f.query,{ownerId}),NeonStorageError);
});
test('query failures are sanitized and never fall back to financial Blob',async()=>{
 const f=fixture(),store=withNeonFinance(f.blob,async()=>{throw Error('synthetic connection secret')});
 for(const operation of [()=>store.read('finance/owner.json'),()=>store.write('finance/owner.json',{data:DATA,revision:1},null)]){
  await assert.rejects(operation,error=>error instanceof NeonStorageError&&!error.message.includes('secret')&&!error.cause);
 }
 assert.deepEqual(f.blobCalls,[]);
 await assert.rejects(createNeonQuery(undefined)('SELECT 1'),NeonStorageError);
});
test('database revisions reject unsafe numbers and malformed representations',async()=>{
 for(const revision of ['9007199254740992',9007199254740992,-1,1.5,'01','1e3','',null,{},'1.0']){
  const f=fixture();f.db.set('owner',{data:DATA,revision});
  await assert.rejects(f.store.read('finance/owner.json'),NeonStorageError);
 }
 const f=fixture();f.db.set('owner',{data:DATA,revision:String(Number.MAX_SAFE_INTEGER)});
 assert.equal((await f.store.read('finance/owner.json')).value.revision,Number.MAX_SAFE_INTEGER);
 await assert.rejects(f.store.write('finance/owner.json',{data:DATA,revision:Number.MAX_SAFE_INTEGER+1},String(Number.MAX_SAFE_INTEGER)),NeonStorageError);
 assert.equal(f.calls.length,1);
});
test('invalid expected or next revisions fail before SQL writes',async()=>{
 const f=fixture();
 for(const revision of [0,-1,1.5,'1',Number.MAX_SAFE_INTEGER+1])await assert.rejects(f.store.write('finance/owner.json',{data:DATA,revision},null),NeonStorageError);
 for(const etag of ['01','1.5','9007199254740992',{},''])await assert.rejects(f.store.write('finance/owner.json',{data:DATA,revision:2},etag),NeonStorageError);
 await assert.rejects(f.store.write('finance/owner.json',{data:DATA,revision:2},null),FinanceConflict);
 assert.equal(f.calls.length,0);
});
test('corrupt database documents and malformed query responses are rejected without disclosure',async()=>{
 const f=fixture();
 for(const rows of [null,{},[null],[{data:{},revision:1}],[{data:DATA,revision:1},{data:DATA,revision:1}]]){
  await assert.rejects(withNeonFinance(f.blob,async()=>rows).read('finance/owner.json'),NeonStorageError);
 }
 for(const rows of [null,[null],[{revision:2}],[{revision:'9007199254740992'}]]){
  await assert.rejects(withNeonFinance(f.blob,async()=>rows).write('finance/owner.json',{data:DATA,revision:1},null),NeonStorageError);
 }
 await assert.rejects(f.store.write('finance/owner.json',{data:{},revision:1},null),NeonStorageError);
 assert.equal(f.calls.length,0);assert.deepEqual(f.blobCalls,[]);
});

test('transfer advances beyond source revision and rejects an old tab after cutover',async()=>{
 const f=fixture();
 await f.store.writeTransfer('finance/owner.json',{data:DATA,revision:51},null);
 await assert.rejects(f.store.write('finance/owner.json',{data:DATA,revision:2},'1'),FinanceConflict);
 assert.equal((await f.store.read('finance/owner.json')).value.revision,51);
 await f.store.write('finance/owner.json',{data:DATA,revision:52},'51');
 await assert.rejects(f.store.write('finance/owner.json',{data:DATA,revision:60},'52'),FinanceConflict);
});
test('transfer CAS rejects competing imports and revisions that do not advance',async()=>{
 const f=fixture();await f.store.write('finance/owner.json',{data:DATA,revision:1},null);
 const results=await Promise.allSettled([20,30].map(revision=>f.store.writeTransfer('finance/owner.json',{data:DATA,revision},'1')));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.filter(r=>r.status==='rejected'&&r.reason instanceof FinanceConflict).length,1);
 const current=await f.store.read('finance/owner.json'),before=f.calls.length;
 for(const revision of [current.value.revision,current.value.revision-1])await assert.rejects(f.store.writeTransfer('finance/owner.json',{data:DATA,revision},current.etag),FinanceConflict);
 for(const revision of [1.5,'100',Number.MAX_SAFE_INTEGER+1])await assert.rejects(f.store.writeTransfer('finance/owner.json',{data:DATA,revision},current.etag),NeonStorageError);
 await assert.rejects(f.store.writeTransfer('auth/owner.json',{data:DATA,revision:100},null),NeonStorageError);
 assert.equal(f.calls.length,before);assert.deepEqual(f.blobCalls,[]);
});
test('concurrent initial transfers preserve exactly one imported revision',async()=>{
 const f=fixture();const results=await Promise.allSettled([10,20].map(revision=>f.store.writeTransfer('finance/owner.json',{data:DATA,revision},null)));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.filter(r=>r.status==='rejected'&&r.reason instanceof FinanceConflict).length,1);
 const current=await f.store.read('finance/owner.json');assert.ok([10,20].includes(current.value.revision));
});
