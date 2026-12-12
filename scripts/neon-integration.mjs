// Opt-in only. Never reads DATABASE_URL, production owner, or existing finances.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createNeonQuery,withNeonFinance,FinanceConflict} from '../lib/neon-storage.js';
import {createTransferPlan,executeTransferPlan} from '../lib/finance-transfer.js';

async function main(){
 if(process.env.BOLSO_NEON_TEST_ACK!=='synthetic-only'||process.env.VERCEL_ENV==='production'||!process.env.NEON_TEST_DATABASE_URL){
  console.error('Teste não iniciado. Exige banco exclusivo de testes, NEON_TEST_DATABASE_URL e BOLSO_NEON_TEST_ACK=synthetic-only; produção é proibida.');
  process.exitCode=1;return;
 }
 const query=createNeonQuery(process.env.NEON_TEST_DATABASE_URL);
 const ownerId='synthetic-test:'+randomUUID();
 const path='finance/owner.json';
 let doc=null,version=0;
 const blob={read:async p=>{assert.equal(p,path);return structuredClone(doc)},write:async(p,value,etag)=>{assert.equal(p,path);if((doc?.etag??null)!==etag)throw new FinanceConflict();doc={value:structuredClone(value),etag:String(++version)}},conflict:e=>e instanceof FinanceConflict};
 const neon=withNeonFinance(blob,query,{ownerId});
 const data={schemaVersion:2,accounts:[{id:'synthetic-a',name:'Conta sintética',initial:10000}],goals:[],transactions:[]};
 try{
  // Schema must already have been prepared in the explicitly approved test DB.
  assert.equal(await neon.read(path),null);
  await blob.write(path,{data,revision:1},null);
  const outbound=await createTransferPlan({source:blob,target:neon});
  assert.equal((await executeTransferPlan({source:blob,target:neon,plan:outbound,maintenanceConfirmed:true})).verified,true);
  const changed=structuredClone(data);changed.accounts[0].initial=12000;
  const importedRevision=outbound.nextRevision;
  const attempts=await Promise.allSettled([1,2].map(()=>neon.write(path,{data:changed,revision:importedRevision+1},String(importedRevision))));
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(attempts.filter(r=>r.status==='rejected'&&r.reason instanceof FinanceConflict).length,1);
  assert.equal((await neon.read(path)).value.data.accounts[0].initial,12000);
  const rollback=await createTransferPlan({source:neon,target:blob});
  assert.equal((await executeTransferPlan({source:neon,target:blob,plan:rollback,maintenanceConfirmed:true})).verified,true);
  assert.equal(doc.value.data.accounts[0].initial,12000);
  console.log('Neon sintético: ida, CAS concorrente e retorno do estado mais recente passaram.');
 }catch{
  process.exitCode=1;
  console.error('Homologação Neon não confirmada. Verifique conectividade/esquema do ambiente de testes; detalhes de conexão foram omitidos.');
 }finally{
  try{
   // Exact random test row only: never truncate or delete the owner namespace.
   await query('DELETE FROM public.finance_state WHERE user_id = $1',[ownerId]);
   if(await neon.read(path)!==null)throw Error();
   console.log('Registro sintético removido e ausência confirmada.');
  }catch{
   process.exitCode=1;
   console.error('Limpeza do registro sintético não confirmada. Mantenha o banco de testes isolado.');
  }
 }
}
await main();
