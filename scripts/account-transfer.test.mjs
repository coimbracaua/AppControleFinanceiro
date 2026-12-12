import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validate,totals,monthTotals,normalizeState} from '../lib/finance-domain.js';
import {projection} from '../lib/finance-planning.js';
import {createFinanceSnapshot} from '../lib/finance-transfer.js';
import worker from '../worker/index.js';

const asOf='2026-12-06',options={asOf};
const base=()=>({schemaVersion:2,accounts:[{id:'a',name:'Origem sintética',initial:10000},{id:'b',name:'Destino sintético',initial:2000}],goals:[{id:'g',name:'Reserva',target:20000}],transactions:[]});
const transfer=(extra={})=>({id:'t',type:'transfer',account:'a',destinationAccount:'b',amount:3000,date:asOf,status:'realized',realizedDate:asOf,description:'Transferência sintética',category:'Outros',goal:null,...extra});

test('transferência realizada movimenta duas contas uma vez, sem alterar patrimônio ou resultado',()=>{
 const s=base();s.transactions=[transfer()];validate(s,options);
 const result=totals(s,options),month=monthTotals(s,'2026-12',options);
 assert.deepEqual(result.balances,{a:7000,b:5000});assert.equal(result.total,12000);assert.equal(result.available,12000);
 assert.equal(month.income,0);assert.equal(month.expense,0);assert.equal(month.transfer,3000);assert.equal(month.plannedTransfer,0);
});

test('transferência prevista muda só as contas projetadas e não financia gasto realizado',()=>{
 const s=base();s.transactions=[transfer({status:'planned',realizedDate:null,date:'2026-12-10'})];validate(s,options);
 const result=totals(s,options);assert.deepEqual(result.balances,{a:10000,b:2000});assert.deepEqual(result.projectedBalances,{a:7000,b:5000});
 assert.equal(result.projected,12000);assert.equal(monthTotals(s,'2026-12',options).plannedTransfer,3000);
 assert.deepEqual(totals(s,{asOf,through:'2026-12-09'}).projectedBalances,{a:10000,b:2000});
 s.transactions.push({...transfer(),id:'expense',type:'expense',account:'b',destinationAccount:null});
 assert.throws(()=>validate(s,options),/insuficiente/);
});

test('reservas ficam na origem e impedem transferir dinheiro indisponível',()=>{
 const s=base();s.transactions=[{...transfer(),id:'reserve',type:'reserve',destinationAccount:null,goal:'g',amount:8000},transfer()];
 assert.throws(()=>validate(s,options),/insuficiente/);
 s.transactions[1].amount=2000;validate(s,options);
 const result=totals(s,options);assert.deepEqual(result.reserved,{a:8000,b:0});assert.equal(result.saved,8000);assert.equal(result.available,4000);
 s.transactions[1].status='planned';s.transactions[1].realizedDate=null;s.transactions[1].amount=12000;
 validate(s,options);assert.equal(totals(s,options).projectedBalances.a,-2000);
});

test('confirmação, edição, exclusão e backup preservam operação única',()=>{
 const s=base();s.transactions=[transfer({status:'planned',realizedDate:null})];
 const before=structuredClone(s);const restored=normalizeState(JSON.parse(JSON.stringify(s)),options);validate(restored,options);
 assert.deepEqual(restored,s);restored.transactions[0].status='realized';restored.transactions[0].realizedDate=asOf;
 assert.equal(totals(restored,options).balances.b,5000);assert.equal(totals(restored,options).projected,12000);
 restored.transactions[0].amount=4000;validate(restored,options);assert.deepEqual(totals(restored,options).balances,{a:6000,b:6000});
 restored.transactions=[];validate(restored,options);assert.deepEqual(totals(restored,options).balances,{a:10000,b:2000});
 assert.deepEqual(s,before);
});

test('destinos precisam existir exatamente e ser diferentes da origem',()=>{
 for(const extra of [{destinationAccount:'a'},{destinationAccount:'missing'},{destinationAccount:'toString'},{destinationAccount:1},{destinationAccount:null},{goal:'g'}]){
  const s=base();s.transactions=[transfer(extra)];assert.throws(()=>validate(s,options));
 }
 const s=base();s.transactions=[transfer({type:'income'})];assert.throws(()=>validate(s,options),/exclusiva/);
 s.accounts[1].id='__proto__';s.transactions=[transfer({destinationAccount:'__proto__'})];validate(s,options);
 assert.equal(totals(s,options).balances.__proto__,5000);
});

test('projeção consolidada e snapshot não somam transferências como receita ou despesa',()=>{
 const s=base();s.transactions=[transfer({status:'planned',realizedDate:null,date:'2026-12-05'})];
 const result=projection(s,{asOf,days:30});assert.equal(result.overdue.length,1);
 for(const day of result.days){assert.equal(day.total,12000);assert.equal(day.available,12000);assert.equal(day.income,0);assert.equal(day.expense,0)}
 const snapshot=createFinanceSnapshot({value:{data:s,revision:1},etag:'synthetic'});
 assert.equal(snapshot.summary.amounts.transfer,3000);assert.equal(snapshot.summary.amounts.income,0);assert.equal(snapshot.summary.amounts.expense,0);
 assert.equal(snapshot.summary.total,12000);assert.equal(snapshot.summary.projected,12000);
 assert.deepEqual(JSON.parse(JSON.stringify(snapshot)).summary,snapshot.summary);
});

test('API rejeita destino inválido antes de consultar ou gravar no banco',async()=>{
 let calls=0;const env={DB:{prepare(){calls++;throw Error('Não deve acessar banco')}}};
 const s=base();s.transactions=[transfer({destinationAccount:'missing',status:'planned',realizedDate:null})];
 const response=await worker.fetch(new Request('https://synthetic.test/api/state',{method:'PUT',headers:{origin:'https://synthetic.test','oai-authenticated-user-id':'synthetic'},body:JSON.stringify({data:s,revision:1})}),env);
 assert.equal(response.status,400);assert.equal(calls,0);
});
