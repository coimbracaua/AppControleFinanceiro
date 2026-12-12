import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saveCard,savePurchase,removePurchase,payInvoice,cardSummary,purchaseInstallments,validateCards} from '../lib/finance-cards.js';
import {validate,totals,monthTotals} from '../lib/finance-domain.js';
import worker from '../worker/index.js';

const asOf='2026-12-06',options={asOf};
const base=()=>({schemaVersion:2,accounts:[{id:'a',name:'Conta sintética',initial:100000}],goals:[],transactions:[]});
const card={id:'c',name:'Cartão sintético',limit:50000,closingDay:5,dueDay:15,account:'a'};
const purchase=(extra={})=>({id:'p',cardId:'c',description:'Compra parcelada sintética',category:'Outros',amount:10000,date:'2026-12-01',installments:3,...extra});
const setup=()=>saveCard(base(),card,options);
const bought=()=>savePurchase(setup(),purchase(),options);

test('centavos são distribuídos exatamente e prévia aceita somente campos de cálculo',()=>{
 const input={amount:10000,date:'2026-12-01',installments:3},before=structuredClone(input);
 const parts=purchaseInstallments(card,input);
 assert.deepEqual(parts.map(p=>p.amount),[3334,3333,3333]);
 assert.equal(parts.reduce((n,p)=>n+p.amount,0),10000);
 assert.deepEqual(parts.map(p=>p.installmentNumber),[1,2,3]);
 assert.ok(parts.every(p=>p.installments===3&&p.totalAmount===10000&&p.date===input.date));
 assert.deepEqual(input,before);
 assert.deepEqual(purchaseInstallments(card,{...input,amount:101,installments:4}).map(p=>p.amount),[26,25,25,25]);
});

test('parcelas avançam ciclos ancorados com bissexto e compra no fechamento',()=>{
 const c={...card,closingDay:31,dueDay:5};
 const parts=purchaseInstallments(c,{amount:300,date:'2024-01-31',installments:3});
 assert.deepEqual(parts.map(p=>p.closingDate),['2024-02-29','2024-03-31','2024-04-30']);
 assert.deepEqual(parts.map(p=>p.dueDate),['2024-03-05','2024-04-05','2024-05-05']);
 assert.equal(purchaseInstallments(c,{amount:1,date:'2025-02-28',installments:1})[0].closingDate,'2025-03-31');
 assert.throws(()=>purchaseInstallments(card,{amount:2,date:'9999-12-01',installments:2}),/intervalo/);
});

test('limite compromete o total e libera somente parcelas pagas sem despesa dupla',()=>{
 let s=bought();const summary=cardSummary(s,'c',options);
 assert.equal(summary.invoices.length,3);assert.equal(summary.used,10000);assert.equal(summary.available,40000);
 assert.equal(totals(s,options).total,100000);assert.equal(totals(s,options).projected,90000);
 s=payInvoice(s,summary.invoices[0].id,asOf,options);
 assert.equal(totals(s,options).total,96666);assert.equal(totals(s,options).projected,90000);
 assert.equal(monthTotals(s,'2026-12',options).expense,3334);
 assert.equal(cardSummary(s,'c',options).used,6666);assert.equal(cardSummary(s,'c',options).available,43334);
 assert.deepEqual(payInvoice(s,summary.invoices[0].id,asOf,options),s);
 const later={asOf:'2027-01-06'};s=payInvoice(s,summary.invoices[1].id,later.asOf,later);
 assert.equal(totals(s,later).total,93333);assert.equal(cardSummary(s,'c',later).used,3333);
 assert.throws(()=>savePurchase(setup(),purchase({amount:50001}),options),/Limite/);
});

test('edição e exclusão recalculam parcelas não pagas sem duplicação',()=>{
 const original=bought();let s=savePurchase(original,purchase(),options);
 assert.equal(s.cardPurchases.length,1);assert.equal(s.transactions.length,3);
 s=savePurchase(s,purchase({amount:10001,installments:2}),options);
 assert.deepEqual(s.transactions.map(t=>t.amount),[5001,5000]);assert.equal(original.transactions.length,3);
 s=removePurchase(s,'p',options);assert.equal(s.transactions.length,0);assert.equal(s.cardPurchases.length,0);
 assert.equal(cardSummary(s,'c',options).used,0);
});

test('qualquer parcela paga trava toda a compra e suas ações futuras',()=>{
 let s=bought(),first=cardSummary(s,'c',options).invoices[0];s=payInvoice(s,first.id,asOf,options);
 const summary=cardSummary(s,'c',options);assert.ok(summary.invoices.every(i=>i.purchases.every(p=>p.locked)));
 assert.throws(()=>savePurchase(s,purchase({description:'Alterada'}),options),/paga/);
 assert.throws(()=>savePurchase(s,purchase({date:'2026-12-06',installments:1}),options),/paga/);
 assert.throws(()=>removePurchase(s,'p',options),/paga/);
 assert.throws(()=>savePurchase(s,purchase({id:'new'}),options),/paga/);
 // A second purchase only in unpaid cycles remains editable.
 s=savePurchase(s,purchase({id:'new',date:'2026-12-06',amount:200,installments:2}),options);
 assert.ok(cardSummary(s,'c',options).invoices.flatMap(i=>i.purchases).filter(p=>p.id==='new').every(p=>!p.locked));
});

test('legado sem quantidade permanece à vista e JSON preserva o parcelamento',()=>{
 const legacy=setup(),p=purchase();delete p.installments;
 const one=savePurchase(legacy,p,options);delete one.cardPurchases[0].installments;
 validate(one,options);assert.equal(cardSummary(one,'c',options).invoices.length,1);
 assert.equal(purchaseInstallments(card,p)[0].amount,10000);
 const s=bought(),restored=JSON.parse(JSON.stringify(s));validate(restored,options);
 assert.deepEqual(cardSummary(restored,'c',options),cardSummary(s,'c',options));
});

test('quantidades inválidas e expansão excessiva são rejeitadas',()=>{
 for(const installments of [0,-1,1.5,121,null,'3',NaN]){
  assert.throws(()=>savePurchase(setup(),purchase({installments}),options),/parcelas/);
 }
 assert.throws(()=>savePurchase(setup(),purchase({amount:2,installments:3}),options),/parcelas/);
 const oversized=setup();oversized.cardPurchases=Array.from({length:84},(_,i)=>purchase({id:'p'+i,amount:120,installments:120}));
 assert.throws(()=>validateCards(oversized,options),/10000 parcelas/);
});

test('fatura de parcela adulterada ou ausente é recusada no domínio e na API',async()=>{
 const s=bought(),missing=structuredClone(s);missing.transactions.pop();assert.throws(()=>validate(missing,options),/sem lançamento/);
 const wrong=structuredClone(s);wrong.transactions[1].amount++;assert.throws(()=>validate(wrong,options),/inconsistente/);
 let calls=0;const response=await worker.fetch(new Request('https://test/api/state',{method:'PUT',headers:{origin:'https://test','oai-authenticated-user-id':'synthetic'},body:JSON.stringify({data:wrong,revision:1})}),{DB:{prepare(){calls++;throw Error('Unexpected access')}}});
 assert.equal(response.status,400);assert.equal(calls,0);
});
