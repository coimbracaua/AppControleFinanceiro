import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purchaseInstallments} from '../lib/finance-cards.js';
import {validate,totals} from '../lib/finance-domain.js';

test('Parcelas e reservas preservam centavos em 300 cenários reproduzíveis',()=>{
 let seed=20261214;
 const draw=max=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%max;
 const date='2025-01-01',card={id:'c',closingDay:5,dueDay:15};
 for(let i=0;i<300;i++){
  const initial=100+draw(1000000),amount=1+draw(initial);
  const parts=purchaseInstallments(card,{id:'p',date,amount:initial,installments:1+draw(12)});
  assert.equal(parts.reduce((s,p)=>s+p.amount,0),initial);
  const state={schemaVersion:2,accounts:[{id:'a',name:'Conta',initial}],goals:[{id:'g',name:'Objetivo',target:initial*2}],
   transactions:[{id:'t',account:'a',goal:'g',type:'reserve',amount,description:'Teste',category:'Outros',date,status:'realized',realizedDate:date}]};
  validate(state);
  const {total,saved,available}=totals(state);
  assert.equal(saved,amount);
  assert.ok(saved<=total);
  assert.equal(available,total-saved);
  state.transactions[0].amount=initial+1;
  assert.throws(()=>validate(state),/insuficiente/);
 }
});
