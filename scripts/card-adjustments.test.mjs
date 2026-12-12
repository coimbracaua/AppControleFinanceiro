import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saveCard,savePurchase,payInvoice,adjustCardPurchase,cardSummary,effectivePurchaseInstallments,removePurchase,anticipationTargets} from '../lib/finance-cards.js';
import {validate,totals} from '../lib/finance-domain.js';
import worker from '../worker/index.js';
const asOf='2026-12-06',options={asOf};
const card={id:'c',name:'Sintetico',account:'a',limit:50000,closingDay:5,dueDay:15};
const purchase={id:'p',cardId:'c',description:'Sintetica',category:'Outros',amount:10000,date:'2026-12-01',installments:3};
const base=(installments=3)=>savePurchase(saveCard({schemaVersion:2,accounts:[{id:'a',name:'Sintetica',initial:100000}],goals:[],transactions:[]},card,options),{...purchase,installments},options);
const advance={id:'advance',purchaseId:'p',installmentNumber:3,type:'anticipate',date:asOf,targetClosingDate:'2027-01-05'};
const refund={id:'refund',purchaseId:'p',installmentNumber:2,type:'refund',date:asOf};

test('anticipation keeps original purchase, totals and paid history, merging only pending invoices',()=>{
 let s=base();s=payInvoice(s,s.transactions[0].id,asOf,options);const original=structuredClone(s),paid=structuredClone(s.transactions[0]);
 const next=adjustCardPurchase(s,advance,options);
 assert.deepEqual(s,original);assert.deepEqual(next.cardPurchases,s.cardPurchases);
 assert.deepEqual(next.transactions.find(t=>t.status==='realized'),paid);
 assert.equal(next.transactions.length,2);assert.equal(next.transactions.find(t=>t.status==='planned').amount,6666);
 assert.equal(totals(next,options).total,96666);assert.equal(totals(next,options).projected,90000);
 const parts=effectivePurchaseInstallments(next,card,purchase);
 assert.equal(parts[2].closingDate,'2027-01-05');assert.equal(parts[2].originalClosingDate,'2027-02-05');
 assert.equal(cardSummary(next,'c',options).used,6666);
});

test('refund after anticipation releases exactly one installment without cash income',()=>{
 const moved=adjustCardPurchase(base(),advance,options),next=adjustCardPurchase(moved,refund,options);
 assert.equal(totals(next,options).total,100000);assert.equal(totals(next,options).projected,93333);
 assert.equal(cardSummary(next,'c',options).used,6667);
 assert.equal(next.transactions.find(t=>t.date==='2027-01-15').amount,3333);
 assert.ok(next.transactions.every(t=>t.type==='expense'));
 assert.equal(next.cardAdjustments.length,2);
});

test('fully refunded invoice keeps its audit history without zero-value transactions',()=>{
 const event={...refund,installmentNumber:1},next=adjustCardPurchase(base(1),event,options);
 assert.equal(next.transactions.length,0);assert.equal(next.cardPurchases[0].amount,10000);
 const summary=cardSummary(next,'c',options);assert.equal(summary.used,0);assert.equal(summary.invoices[0].status,'cancelled');
 assert.equal(summary.invoices[0].purchases[0].refunded,true);validate(next,options);
 assert.deepEqual(adjustCardPurchase(next,event,options),next);
 assert.throws(()=>adjustCardPurchase(next,{...event,id:'second'},options));
 assert.throws(()=>payInvoice(next,summary.invoices[0].id,asOf,options));
});

test('adjustments are idempotent and purchases with history cannot be edited or deleted',()=>{
 const next=adjustCardPurchase(base(),advance,options);
 assert.deepEqual(adjustCardPurchase(next,advance,options),next);
 assert.throws(()=>adjustCardPurchase(next,{...advance,targetClosingDate:'2026-12-05'},options));
 assert.throws(()=>savePurchase(next,{...purchase,amount:20000},options),/ajustes/);
 assert.throws(()=>removePurchase(next,'p',options),/ajustes/);
});

test('paid source and paid target invoices reject adjustments',()=>{
 let s=base();s=payInvoice(s,s.transactions[0].id,asOf,options);
 assert.throws(()=>adjustCardPurchase(s,{...refund,installmentNumber:1},options),/paga/);
 const january={asOf:'2027-01-06'};
 s=payInvoice(s,s.transactions.find(t=>t.date==='2027-01-15').id,'2027-01-05',january);
 assert.throws(()=>adjustCardPurchase(s,{...advance,date:'2027-01-05'},january),/paga/);
});

test('invalid references, chronology, target cycles and duplicate adjustment identifiers fail',()=>{
 for(const e of [{...advance,installmentNumber:0},{...advance,installmentNumber:4},{...advance,purchaseId:'missing'},
 {...advance,date:'2027-01-01'},{...advance,date:'2026-11-30'},{...advance,targetClosingDate:'2027-01-06'},
 {...advance,targetClosingDate:'2026-12-05'},{...advance,targetClosingDate:'2027-02-05'},{...advance,id:'a'},
 {...refund,targetClosingDate:'2027-01-05'}])assert.throws(()=>adjustCardPurchase(base(),e,options));
 const s=adjustCardPurchase(base(),advance,options);
 assert.throws(()=>adjustCardPurchase(s,{...refund,installmentNumber:3,date:'2026-12-05'},options));
 const bad=structuredClone(s);bad.cardAdjustments.push({...advance});assert.throws(()=>validate(bad,options));
 bad.cardAdjustments=Array.from({length:10001},()=>({...advance}));assert.throws(()=>validate(bad,options));
});

test('backup round trip preserves adjustments and subsequent invoice payment',()=>{
 const next=adjustCardPurchase(adjustCardPurchase(base(),advance,options),refund,options);
 const restored=JSON.parse(JSON.stringify(next));validate(restored,options);
 assert.deepEqual(cardSummary(restored,'c',options),cardSummary(next,'c',options));
 const january={asOf:'2027-01-06'};
 const paid=payInvoice(restored,restored.transactions.find(t=>t.date==='2027-01-15').id,'2027-01-06',january);
 assert.equal(paid.cardAdjustments.length,2);assert.equal(totals(paid,january).total,96667);
 assert.equal(cardSummary(paid,'c',january).used,3334);
});

test('API rejects orphan adjustment before accessing storage',async()=>{
 const data=base();data.cardAdjustments=[{...refund,purchaseId:'orphan'}];let calls=0;
 const response=await worker.fetch(new Request('https://test/api/state',{method:'PUT',headers:{origin:'https://test','oai-authenticated-user-id':'synthetic'},body:JSON.stringify({data,revision:1})}),{DB:{prepare(){calls++;throw Error('Unexpected access')}}});
 assert.equal(response.status,400);assert.equal(calls,0);
});


test('anticipation destinations include today closing and exclude paid target',()=>{
 const c={...card,closingDay:6};let s=saveCard({schemaVersion:2,accounts:[{id:'a',name:'Sintetica',initial:100000}],goals:[],transactions:[]},c,options);
 s=savePurchase(s,purchase,options);
 const targets=anticipationTargets(s,c,purchase,3,options);
 assert.deepEqual(targets.map(t=>t.closingDate),['2026-12-06','2027-01-06']);
 const moved=adjustCardPurchase(s,{...advance,targetClosingDate:targets[0].closingDate},options);
 assert.equal(moved.transactions.find(t=>t.date==='2026-12-15').amount,6667);
 s=payInvoice(s,s.transactions[0].id,asOf,options);
 assert.deepEqual(anticipationTargets(s,c,purchase,3,options).map(t=>t.closingDate),['2027-01-06']);
});
