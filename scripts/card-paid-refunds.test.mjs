import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saveCard,savePurchase,payInvoice,anticipationTargets,refundPaidPurchase,applyCardCredit,cardSummary,removePurchase,adjustCardPurchase} from '../lib/finance-cards.js';
import {validate,totals,monthTotals} from '../lib/finance-domain.js';
import {renderCards} from '../lib/cards-view.js';
import {projection} from '../lib/finance-planning.js';
import worker from '../worker/index.js';
const asOf='2026-12-06',o={asOf};
function base(){let s=saveCard({schemaVersion:2,accounts:[{id:'a',name:'Origem sintética',initial:100000},{id:'b',name:'Destino sintético',initial:0}],goals:[],transactions:[]},{id:'c',name:'Cartão sintético',account:'a',limit:90000,closingDay:5,dueDay:15},o);s=savePurchase(s,{id:'p',cardId:'c',description:'Compra original',category:'Outros',amount:12000,date:'2026-11-01',installments:1},o);return payInvoice(s,s.transactions[0].id,'2026-11-06',o)}
const event={id:'r',purchaseId:'p',installmentNumber:1,mode:'credit',date:asOf,amount:12000};
function target(s,amount=5000){return savePurchase(s,{id:'q',cardId:'c',description:'Outra compra',category:'Outros',amount,date:'2026-12-01',installments:1},o)}
function application(s,amount=5000){return {id:'apply',cardId:'c',invoiceId:s.transactions.find(t=>t.status==='planned').id,date:asOf,amount}}
test('cash refund preserves paid invoice and reduces expense, never ordinary income',()=>{const s=base(),old=structuredClone(s),e={...event,mode:'cash',account:'b'},n=refundPaidPurchase(s,e,o);assert.deepEqual(s,old);assert.deepEqual(n.transactions[0],s.transactions[0]);assert.equal(totals(n,o).balances.b,12000);assert.equal(totals(n,o).total,100000);assert.equal(monthTotals(n,'2026-12',o).income,0);assert.equal(monthTotals(n,'2026-12',o).expense,-12000);assert.equal(projection(n,{...o,days:30}).opening.total,100000);assert.deepEqual(refundPaidPurchase(n,e,o),n);validate(JSON.parse(JSON.stringify(n)),o)});
test('credit does not enter cash; exact application settles invoice and preserves surplus',()=>{const n=refundPaidPurchase(target(base()),event,o),before=totals(n,o),a=application(n),done=applyCardCredit(n,a,o);assert.equal(before.total,88000);assert.equal(cardSummary(n,'c',o).creditBalance,12000);assert.equal(totals(done,o).total,88000);assert.equal(totals(done,o).projected,88000);const summary=cardSummary(done,'c',o);assert.equal(summary.creditBalance,7000);assert.equal(summary.used,0);assert.equal(summary.invoices[1].status,'credited');assert.equal(done.transactions.length,1);assert.deepEqual(applyCardCredit(done,a,o),done);assert.throws(()=>removePurchase(done,'q',o));assert.throws(()=>adjustCardPurchase(done,{id:'x',purchaseId:'q',installmentNumber:1,type:'refund',date:asOf},o));assert.throws(()=>refundPaidPurchase(done,{...event,id:'q-refund',purchaseId:'q',amount:5000},o));validate(done,o)});
test('partial credit leaves only remainder payable and subsequent cash payment stays immutable',()=>{let n=refundPaidPurchase(target(base(),20000),event,o);n=applyCardCredit(n,application(n,12000),o);assert.equal(n.transactions.find(t=>t.status==='planned').amount,8000);const t=n.transactions.find(t=>t.status==='planned');n=payInvoice(n,t.id,asOf,o);assert.equal(totals(n,o).total,80000);assert.equal(cardSummary(n,'c',o).creditBalance,0);assert.throws(()=>applyCardCredit(n,{id:'late',cardId:'c',invoiceId:t.id,date:asOf,amount:1},o));validate(n,o)});
test('duplicates across modalities and event id collisions are rejected',()=>{const n=refundPaidPurchase(base(),event,o);for(const e of [{...event,id:'r2'},{...event,id:'cash',mode:'cash',account:'b'},{...event,amount:1}])assert.throws(()=>refundPaidPurchase(n,e,o));assert.throws(()=>refundPaidPurchase(base(),{...event,id:'a'},o));assert.throws(()=>refundPaidPurchase(base(),{...event,account:'b'},o))});
test('requires paid source, full installment, valid account and chronological confirmation',()=>{for(const e of [{...event,amount:11999},{...event,installmentNumber:2},{...event,date:'2026-11-05'},{...event,date:'2026-12-07'},{...event,mode:'cash',account:'missing'},{...event,unknown:1}])assert.throws(()=>refundPaidPurchase(base(),e,o));const s=base();s.transactions[0].status='planned';s.transactions[0].realizedDate=null;assert.throws(()=>refundPaidPurchase(s,event,o))});
test('credit validates chronology, balance, closed cycle, card and amount',()=>{const n=refundPaidPurchase(target(base()),event,o),a=application(n);for(const e of [{...a,amount:5001},{...a,date:'2026-12-05'},{...a,date:'2026-12-04'},{...a,cardId:'other'},{...a,invoiceId:'missing'},{...a,amount:0}])assert.throws(()=>applyCardCredit(n,e,o));const no=target(base());assert.throws(()=>applyCardCredit(no,application(no),o))});
test('forged cash transactions and orphan events are rejected on restore',()=>{const s=refundPaidPurchase(base(),{...event,mode:'cash',account:'b'},o);for(const mutate of [n=>n.transactions.pop(),n=>n.transactions[1].amount++,n=>n.transactions[1].type='income',n=>n.cardPaidRefunds=[],n=>n.transactions[1].status='planned',n=>n.transactions[1].cardInvoiceId='bad']){const n=structuredClone(s);mutate(n);assert.throws(()=>validate(n,o))}});
test('views expose both refund modes, credit balance, application and safe escaped history',()=>{let n=refundPaidPurchase(target(base()),event,o);let html=renderCards(n,o);assert.match(html,/Crédito para faturas/);assert.match(html,/Aplicar crédito disponível/);assert.match(html,/Estorno registrado/);n.cardPurchases[0].description='<script>alert(1)</script>';html=renderCards(n,o);assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));n=applyCardCredit(n,application(n),o);html=renderCards(n,o);assert.match(html,/Quitada com crédito/);assert.ok(!html.includes('data-paid-refund="q"'))});
test('API rejects forged refund before storage access',async()=>{const s=refundPaidPurchase(base(),{...event,mode:'cash',account:'b'},o);s.transactions.at(-1).amount=1;const req=new Request('https://example.com/api/state',{method:'PUT',headers:{'content-type':'application/json',origin:'https://example.com','oai-authenticated-user-id':'synthetic'},body:JSON.stringify({data:s,revision:0})});const response=await worker.fetch(req,{ALLOW_DEV_IDENTITY:'true'},{});assert.equal(response.status,400)});

test('surplus carries into later cycles and cannot fund another card',()=>{
 let n=refundPaidPurchase(target(base()),event,o);n=applyCardCredit(n,application(n),o);
 const later={asOf:'2027-01-06'};
 n=savePurchase(n,{id:'future',cardId:'c',description:'Ciclo seguinte',category:'Outros',amount:9000,date:'2026-12-10',installments:1},later);
 const invoice=n.transactions.find(t=>t.status==='planned');
 n=applyCardCredit(n,{id:'second-use',cardId:'c',invoiceId:invoice.id,date:'2027-01-06',amount:7000},later);
 assert.equal(cardSummary(n,'c',later).creditBalance,0);assert.equal(n.transactions.find(t=>t.status==='planned').amount,2000);
 assert.equal(totals(n,later).projected,86000);validate(JSON.parse(JSON.stringify(n)),later);
 assert.throws(()=>applyCardCredit(n,{id:'exhausted',cardId:'c',invoiceId:invoice.id,date:'2027-01-06',amount:1},later));
});

test('anticipation excludes today closing when protected by applied credit',()=>{
 const o5={asOf:'2026-12-05'};
 for(const amount of [2000,5000]){
  let n=refundPaidPurchase(target(base()),{...event,date:o5.asOf},o5);
  n=applyCardCredit(n,{...application(n,amount),date:o5.asOf},o5);
  n=savePurchase(n,{id:'later-part',cardId:'c',description:'Future',category:'Outros',amount:6000,date:'2026-12-05',installments:2},o5);
  const targets=anticipationTargets(n,n.cards[0],n.cardPurchases.at(-1),1,o5);
  assert.ok(!targets.some(t=>t.closingDate==='2026-12-05'));
 }
});

test('previously refunded zero installment never offers paid refund after invoice payment',()=>{
 let n=target(base());
 n=savePurchase(n,{id:'zero',cardId:'c',description:'Already refunded',category:'Outros',amount:1000,date:'2026-12-01',installments:1},o);
 n=adjustCardPurchase(n,{id:'zero-refund',purchaseId:'zero',installmentNumber:1,type:'refund',date:asOf},o);
 n=payInvoice(n,n.transactions.find(t=>t.status==='planned').id,asOf,o);
 const html=renderCards(n,o);assert.ok(!html.includes('data-paid-refund="zero"'));assert.match(html,/Parcela estornada/);
});
