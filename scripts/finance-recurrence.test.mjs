import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSeries,updateSeries,removeOccurrence,cancelSeries,validateRecurrences,occurrenceDate} from '../lib/finance-recurrence.js';
import {totals} from '../lib/finance-domain.js';
import worker from '../worker/index.js';
const options={asOf:'2026-12-06'};
const base=()=>({schemaVersion:2,accounts:[{id:'a',name:'Sintética',initial:100000}],goals:[],transactions:[]});
const series=(extra={})=>({id:'r',type:'expense',description:'Conta sintética',category:'Outros',account:'a',amount:1000,startDate:'2027-01-31',frequency:'monthly',count:3,...extra});

test('mensal preserva âncora31 e anual trata29 fevereiro sem deriva',()=>{
 assert.deepEqual([0,1,2].map(i=>occurrenceDate(series(),i)),['2027-01-31','2027-02-28','2027-03-31']);
 assert.equal(occurrenceDate(series({startDate:'2028-01-31'}),1),'2028-02-29');
 assert.equal(occurrenceDate(series({startDate:'2028-02-29',frequency:'yearly'}),1),'2029-02-28');
 assert.equal(occurrenceDate(series({startDate:'2028-02-29',frequency:'yearly'}),4),'2032-02-29');
 assert.equal(occurrenceDate(series({startDate:'0000-01-31'}),1),'0000-02-29');
});
test('semanal cruza mês e ano com sete dias civis',()=>{
 assert.equal(occurrenceDate(series({startDate:'2026-12-30',frequency:'weekly'}),1),'2027-01-06');
 for(const [s,i] of [[series({startDate:'2027-02-30'}),0],[series({frequency:'daily'}),0],[series(),-1],[series(),120],[series({startDate:'9999-12-31'}),1]])assert.throws(()=>occurrenceDate(s,i));
});
test('criação é imutável, idempotente e produz somente previstos mesmo no passado',()=>{
 const state=base(),before=structuredClone(state),r=series({startDate:'2026-01-01'});
 const next=createSeries(state,r,options);
 assert.deepEqual(state,before);assert.equal(next.transactions.length,3);
 assert.ok(next.transactions.every(t=>t.status==='planned'&&t.realizedDate===null));
 assert.equal(totals(next,options).total,100000);
 assert.deepEqual(createSeries(next,r,options),next);
 assert.throws(()=>createSeries(next,{...r,amount:2000},options),/identificador/);
});
test('edição da série preserva realizados e exceções individuais',()=>{
 const next=createSeries(base(),series({startDate:'2026-10-01'}),options);
 next.transactions[0].status='realized';next.transactions[0].realizedDate='2026-10-01';
 next.transactions[1].recurrenceException=true;next.transactions[1].amount=1500;
 const edited=updateSeries(next,'r',{amount:2000,description:'Nova descrição'},options);
 assert.deepEqual(edited.transactions.map(t=>t.amount),[1000,1500,2000]);
 assert.equal(edited.transactions[0].description,'Conta sintética');
 assert.equal(edited.recurrences[0].amount,2000);
 assert.throws(()=>updateSeries(next,'r',{frequency:'weekly'},options),/somente/);
 assert.throws(()=>updateSeries(next,'r',{account:'missing'},options));
 assert.equal(next.transactions[2].amount,1000);
});
test('exclusão individual deixa tombstone e reenvio não regenera ocorrência',()=>{
 const r=series(),next=createSeries(base(),r,options);
 const removed=removeOccurrence(next,next.transactions[1].id,options);
 assert.deepEqual(removed.recurrences[0].skipped,[1]);assert.equal(removed.transactions.length,2);
 assert.deepEqual(createSeries(removed,r,options),removed);
 assert.equal(updateSeries(removed,'r',{amount:2000},options).transactions.length,2);
});
test('cancelamento preserva realizados, remove previstos e é idempotente',()=>{
 const r=series({startDate:'2026-10-01'}),next=createSeries(base(),r,options);
 next.transactions[0].status='realized';next.transactions[0].realizedDate='2026-10-01';
 const cancelled=cancelSeries(next,'r',options);
 assert.equal(cancelled.transactions.length,1);assert.equal(cancelled.transactions[0].status,'realized');
 assert.deepEqual(cancelled.recurrences[0].skipped,[1,2]);
 assert.deepEqual(cancelSeries(cancelled,'r',options),cancelled);
 assert.deepEqual(createSeries(cancelled,r,options),cancelled);
 assert.throws(()=>updateSeries(cancelled,'r',{amount:2000},options),/ativa/);
});
test('validação rejeita slots ausentes, duplicados, órfãos e alterações sem exceção',()=>{
 const valid=createSeries(base(),series(),options);
 const mutate=fn=>{const next=structuredClone(valid);fn(next);assert.throws(()=>validateRecurrences(next))};
 mutate(s=>s.transactions.pop());
 mutate(s=>s.transactions.push(structuredClone(s.transactions[0])));
 mutate(s=>s.transactions[0].recurrenceId='missing');
 mutate(s=>delete s.transactions[0].recurrenceId);
 mutate(s=>delete s.transactions[0].occurrenceIndex);
 mutate(s=>s.transactions[0].amount=3000);
 mutate(s=>s.transactions[0].date='2027-02-01');
 mutate(s=>s.transactions[0].id='other');
 mutate(s=>s.recurrences[0].skipped=[0]);
 mutate(s=>s.recurrences[0].cancelled=true);
 mutate(s=>s.recurrences[0].account='missing');
 mutate(s=>s.recurrences[0].id='a');
 mutate(s=>s.transactions[0].recurrenceException='yes');
});
test('limites e conflitos de IDs são rejeitados sem mutação',()=>{
 for(const changes of [{count:1},{count:121},{amount:1.1},{amount:0},{amount:1e12+1},{type:'reserve'},{id:'a'},{description:''},{frequency:'daily'}])assert.throws(()=>createSeries(base(),series(changes),options));
 const state=base();state.transactions=[{id:'recurrence:["r",0]',type:'income',amount:1,date:'2026-12-01',realizedDate:'2026-12-01',status:'realized',description:'Sintético',category:'Outros',account:'a'}];
 assert.throws(()=>createSeries(state,series(),options));assert.equal(state.transactions.length,1);
 assert.equal(createSeries(base(),series({count:120}),options).transactions.length,120);
});

test('backup JSON preserva séries, exceções e exclusões sem regenerar',()=>{
 const r=series(),created=createSeries(base(),r,options);
 created.transactions[0].recurrenceException=true;created.transactions[0].amount=1777;
 const removed=removeOccurrence(created,created.transactions[1].id,options);
 const restored=JSON.parse(JSON.stringify({format:'bolso-v2',data:removed})).data;
 assert.deepEqual(restored,removed);
 assert.deepEqual(createSeries(restored,r,options),restored);
 assert.deepEqual(restored.transactions.map(t=>t.amount),[1777,1000]);
});

test('API rejeita recorrência malformada antes de tentar escrever',async()=>{
 const data=createSeries(base(),series(),options);data.transactions.pop();
 let writes=0;const env={DB:{prepare(){writes++;throw Error('Escrita inesperada')}}};
 const request=new Request('https://test/api/state',{method:'PUT',headers:{'oai-authenticated-user-id':'synthetic','origin':'https://test'},body:JSON.stringify({data,revision:1})});
 const response=await worker.fetch(request,env);
 assert.equal(response.status,400);assert.match((await response.json()).error,/ocorrência ausente/);assert.equal(writes,0);
});
