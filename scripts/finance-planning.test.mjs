import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addDays,projection} from '../lib/finance-planning.js';
import {totals} from '../lib/finance-domain.js';
const asOf='2026-12-05';
const base=()=>({schemaVersion:2,accounts:[{id:'a',name:'Sintética',initial:10000}],goals:[{id:'g',name:'Meta',target:20000}],transactions:[]});
const tx=(id,type,amount,date,status='planned')=>({id,type,amount,date,status,realizedDate:status==='realized'?date:null,account:'a',goal:['reserve','withdraw'].includes(type)?'g':null,description:'Sintético',category:'Outros'});

test('aritmética de calendário trata bissexto, virada do ano e datas inválidas',()=>{
 assert.equal(addDays('2024-02-28',1),'2024-02-29');
 assert.equal(addDays('2024-02-28',2),'2024-03-01');
 assert.equal(addDays('2025-02-28',1),'2025-03-01');
 assert.equal(addDays('2026-12-31',1),'2027-01-01');
 assert.equal(addDays('2026-01-01',-1),'2025-12-31');
 for(const [date,n] of [['2026-02-30',1],['2026-12-05',0.5],['9999-12-31',1],['0000-01-01',-1]])assert.throws(()=>addDays(date,n));
});
test('realizados estão apenas na abertura; atrasados e previstos de hoje entram uma vez',()=>{
 const s=base();s.transactions=[tx('r','income',1000,'2026-12-01','realized'),tx('late','expense',2000,'2026-12-02'),tx('now','income',500,asOf),tx('tomorrow','expense',100,'2026-12-06')];
 const before=structuredClone(s),p=projection(s,{asOf,days:2});
 assert.deepEqual(p.opening,{total:11000,reserved:0,available:11000});
 assert.deepEqual(p.days[0],{date:asOf,total:9500,reserved:0,available:9500,income:500,expense:2000});
 assert.equal(p.ending.total,9400);assert.equal(p.overdue.length,1);
 assert.equal(p.overdue[0].status,'planned');assert.deepEqual(s,before);
 p.overdue[0].description='Alterada';assert.deepEqual(s,before);
});
test('reserva planejada muda disponibilidade, resgate a restaura sem afetar caixa',()=>{
 const s=base();s.transactions=[tx('reserve','reserve',11000,asOf),tx('withdraw','withdraw',2000,'2026-12-06')];
 const p=projection(s,{asOf,days:2});
 assert.equal(p.firstNegative,asOf);assert.equal(p.days[0].total,10000);assert.equal(p.days[0].available,-1000);
 assert.equal(p.ending.total,10000);assert.equal(p.ending.reserved,9000);assert.equal(p.ending.available,1000);
});
test('horizontes inclusivos 30, 60, 90 e 365 reconciliam com o domínio central',()=>{
 const s=base();s.transactions=[tx('late','expense',100,'2026-12-01'),tx('inside','income',500,addDays(asOf,29)),tx('outside','expense',50,addDays(asOf,365))];
 for(const days of [1,30,60,90,365,366]){
  const p=projection(s,{asOf,days}),last=addDays(asOf,days-1),expected=totals(s,{asOf,through:last});
  assert.equal(p.days.length,days);assert.equal(p.ending.date,last);assert.equal(p.ending.total,expected.projected);assert.equal(p.ending.available,expected.projectedAvailable);
 }
});
test('primeiro negativo identifica o primeiro fechamento diário, não o último',()=>{
 const s=base();s.transactions=[tx('expense','expense',12000,addDays(asOf,1)),tx('income','income',3000,addDays(asOf,2))];
 const p=projection(s,{asOf,days:3});assert.equal(p.firstNegative,addDays(asOf,1));assert.equal(p.ending.available,1000);
 assert.equal(projection(base(),{asOf,days:1}).firstNegative,null);
});
test('mesmo dia é agregado sem depender da ordem; confirmação não duplica projeção',()=>{
 const s=base();s.transactions=[tx('e','expense',500,asOf),tx('i','income',500,asOf)];
 const p=projection(s,{asOf,days:1});s.transactions.reverse();assert.deepEqual(projection(s,{asOf,days:1}),p);
 s.transactions[0].status='realized';s.transactions[0].realizedDate=asOf;
 assert.equal(projection(s,{asOf,days:1}).ending.total,p.ending.total);
});
test('limites de horizonte, datas e versão são rejeitados sem alteração de dados',()=>{
 for(const days of [0,-1,367,1.5,NaN,Infinity,'30'])assert.throws(()=>projection(base(),{asOf,days}));
 assert.throws(()=>projection(base(),{asOf:'2026-02-30'}));
 assert.throws(()=>projection(base(),{asOf:'9999-12-31',days:2}));
 const s=base();s.schemaVersion=3;assert.throws(()=>projection(s,{asOf}));
});
