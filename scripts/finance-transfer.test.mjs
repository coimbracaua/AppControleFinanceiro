import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFinanceSnapshot,createTransferPlan,executeTransferPlan,FinanceTransferError} from '../lib/finance-transfer.js';

const DATA={accounts:[{id:'a',name:'Conta sintética',initial:10000}],goals:[{id:'g',name:'Reserva',target:20000}],transactions:[{id:'t',account:'a',goal:'g',type:'reserve',amount:2500,date:'2026-12-05',description:'Aporte sintético',category:'Reserva'}]};
function memory(data=null,version=1){
 let serial=version,document=data?{value:{data:structuredClone(data),revision:version},etag:'e'+version}:null;
 const paths=[],writes=[];
 return {paths,writes,
  read:async path=>{paths.push(path);return structuredClone(document)},
  write:async(path,value,etag)=>{
   paths.push(path);if((document?.etag??null)!==etag)throw Error('CAS conflict');
   writes.push(structuredClone(value));document={value:structuredClone(value),etag:'e'+(++serial)};
  },
  change(data,revision=(document?.value.revision??0)+1){document={value:{data:structuredClone(data),revision},etag:'e'+(++serial)}}
 };
}
const execute=(source,target,plan)=>executeTransferPlan({source,target,plan,maintenanceConfirmed:true});

test('snapshot canônico independe da ordem das chaves e reconcilia totais em centavos',()=>{
 const left=createFinanceSnapshot({value:{data:DATA,revision:4},etag:'etag'});
 const reordered=JSON.parse(JSON.stringify(DATA),(key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).reverse()):value);
 const right=createFinanceSnapshot({value:{data:reordered,revision:4},etag:'etag'});
 assert.equal(left.digest,right.digest);assert.equal(left.fingerprint,right.fingerprint);
 assert.deepEqual(left.summary.counts,{accounts:1,goals:1,transactions:1});
 assert.equal(left.summary.total,10000);assert.equal(left.summary.reserved,2500);assert.equal(left.summary.available,7500);
 assert.equal(DATA.accounts[0].initial,10000);
});

test('ida e rollback trazem a versão financeira mais recente, sem reutilizar o Blob antigo',async()=>{
 const blob=memory(DATA,7),neon=memory();
 const forward=await createTransferPlan({source:blob,target:neon});
 assert.equal(forward.nextRevision,8);
 const moved=await execute(blob,neon,forward);assert.equal(moved.verified,true);
 const updated=structuredClone(DATA);updated.transactions.push({id:'income',account:'a',type:'income',amount:1000,date:'2026-12-05',description:'Receita após migração',category:'Outros'});
 neon.change(updated,9);
 const rollback=await createTransferPlan({source:neon,target:blob});
 assert.equal(rollback.nextRevision,10);
 const restored=await execute(neon,blob,rollback);
 assert.equal(restored.targetAfter.summary.total,11000);
 assert.equal(restored.targetAfter.summary.available,8500);
 assert.equal(restored.targetAfter.digest,rollback.source.digest);
 assert.equal((await neon.read('finance/owner.json')).value.revision,9);
 assert.ok([...blob.paths,...neon.paths].every(path=>path==='finance/owner.json'));
});

test('manutenção explícita é obrigatória e origem nunca é removida',async()=>{
 const source=memory(DATA),target=memory(),plan=await createTransferPlan({source,target});
 for(const confirmation of [undefined,false,'true',1])await assert.rejects(executeTransferPlan({source,target,plan,maintenanceConfirmed:confirmation}),/manutenção/);
 assert.equal(target.writes.length,0);assert.equal(source.writes.length,0);
 await assert.rejects(createTransferPlan({source,target:source}),/distintos/);
 await assert.rejects(createTransferPlan({source:memory(),target}),/inexistente/);
});

test('mudança da origem ou do destino invalida o plano antes de gravar',async()=>{
 for(const side of ['source','target']){
  const source=memory(DATA),target=memory(DATA),plan=await createTransferPlan({source,target});
  ({source,target})[side].change(DATA);
  await assert.rejects(execute(source,target,plan),/desatualizado/);
  assert.equal(target.writes.length,0);
 }
});

test('alteração de snapshot, digest, metadados ou revisão do plano é rejeitada',async()=>{
 for(const mutate of [p=>p.source.data.accounts[0].initial++,p=>p.source.digest='0'.repeat(64),p=>p.target.etag='fake',p=>p.nextRevision++,p=>p.source.summary.total++,p=>p.extra=true]){
  const source=memory(DATA),target=memory(),plan=await createTransferPlan({source,target});mutate(plan);
  await assert.rejects(execute(source,target,plan),FinanceTransferError);assert.equal(target.writes.length,0);
 }
});

test('dados inválidos e JSON não serializável não são normalizados para backup',()=>{
 for(const mutate of [d=>d.transactions[0].account='missing',d=>d.goals[0].deadline='2026-02-30',d=>d.accounts[0].initial=1.5,d=>d.extra=undefined,d=>d.extra=new Date(),d=>d.self=d]){
  const data=structuredClone(DATA);mutate(data);
  assert.throws(()=>createFinanceSnapshot({value:{data,revision:1},etag:'e'}),FinanceTransferError);
 }
});

test('revisão de qualquer lado no limite não pode ser incrementada',async()=>{
 for(const side of ['source','target']){
  const source=memory(DATA,side==='source'?Number.MAX_SAFE_INTEGER:1),target=memory(DATA,side==='target'?Number.MAX_SAFE_INTEGER:1);
  await assert.rejects(createTransferPlan({source,target}),/Revisão financeira/);
  assert.equal(target.writes.length,0);
 }
});

test('destino vazio avança além da origem e usa CAS específico de transferência',async()=>{
 const source=memory(DATA,42),target=memory(),plan=await createTransferPlan({source,target});
 target.writeTransfer=target.write;target.write=async()=>assert.fail('escrita normal não deve receber salto de revisão');
 const result=await execute(source,target,plan);
 assert.equal(result.targetAfter.revision,43);
 assert.equal(plan.target.etag,null);
});

test('mutação do objeto do plano durante I/O não altera o conteúdo já validado',async()=>{
 const source=memory(DATA,4),target=memory(),plan=await createTransferPlan({source,target});
 const read=source.read;source.read=async path=>{plan.nextRevision=999;plan.source.data.accounts[0].initial=1;return read(path)};
 const result=await execute(source,target,plan);
 assert.equal(result.targetAfter.revision,5);
 assert.equal(result.targetAfter.data.accounts[0].initial,10000);
});

test('CAS recusa escritor concorrente entre leitura e escrita, sem tentativa automática',async()=>{
 const source=memory(DATA),target=memory(DATA),plan=await createTransferPlan({source,target});
 const write=target.write;target.write=async(...args)=>{target.change(DATA);return write(...args)};
 await assert.rejects(execute(source,target,plan),/não confirmada/);
 assert.equal(target.writes.length,0);assert.equal(source.writes.length,0);
});

test('falha ou divergência no readback nunca informa sucesso nem apaga a origem',async()=>{
 for(const fault of ['error','mismatch']){
  const source=memory(DATA),target=memory(),plan=await createTransferPlan({source,target});
  const read=target.read;target.read=async path=>{
   if(target.writes.length){if(fault==='error')throw Error('secret-connection');const value=await read(path);value.value.data.accounts[0].initial++;return value}
   return read(path);
  };
  await assert.rejects(execute(source,target,plan),error=>error instanceof FinanceTransferError&&!error.message.includes('secret-connection')&&/verificação|Verificação/.test(error.message));
  assert.equal(target.writes.length,1);assert.equal(source.writes.length,0);
 }
});

test('origem que muda durante a gravação impede confirmação de sucesso',async()=>{
 const source=memory(DATA),target=memory(),plan=await createTransferPlan({source,target});
 const write=target.write;target.write=async(...args)=>{await write(...args);source.change(DATA)};
 await assert.rejects(execute(source,target,plan),/divergente/);
 assert.equal(target.writes.length,1);
});
