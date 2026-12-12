import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saveCard,savePurchase,removePurchase,payInvoice,validateCards,cardSummary,invoiceDates} from '../lib/finance-cards.js';
import {validate,totals,monthTotals} from '../lib/finance-domain.js';
import worker from '../worker/index.js';
const asOf='2026-12-16',options={asOf};
const base=()=>({schemaVersion:2,accounts:[{id:'a',name:'Conta sintética',initial:100000}],goals:[],transactions:[]});
const card={id:'c',name:'Cartão sintético',limit:50000,closingDay:10,dueDay:20,account:'a'};
const purchase=(extra={})=>({id:'p',cardId:'c',description:'Compra sintética',category:'Outros',amount:10000,date:'2026-12-01',...extra});
const setup=()=>saveCard(base(),card,options);
const bought=()=>savePurchase(setup(),purchase(),options);

test('ciclo usa fechamento exclusivo e vencimento posterior com ajuste bissexto',()=>{
 assert.deepEqual(invoiceDates(card,'2026-12-09'),{closingDate:'2026-12-10',dueDate:'2026-12-20'});
 assert.deepEqual(invoiceDates(card,'2026-12-10'),{closingDate:'2027-01-10',dueDate:'2027-01-20'});
 assert.deepEqual(invoiceDates({...card,closingDay:31,dueDay:5},'2024-02-01'),{closingDate:'2024-02-29',dueDate:'2024-03-05'});
 assert.deepEqual(invoiceDates({...card,closingDay:31,dueDay:5},'2025-02-28'),{closingDate:'2025-03-31',dueDate:'2025-04-05'});
 assert.deepEqual(invoiceDates({...card,closingDay:10,dueDay:10},'2026-12-01'),{closingDate:'2026-12-10',dueDate:'2027-01-10'});
 assert.throws(()=>invoiceDates(card,'2026-02-30'));
});
test('ciclos diferentes com mesmo vencimento não se fundem',()=>{
 const options={asOf:'2027-03-06'},c={...card,closingDay:30,dueDay:31};
 let s=saveCard(base(),c,options);s=savePurchase(s,purchase({date:'2027-02-01'}),options);s=savePurchase(s,purchase({id:'p2',date:'2027-03-01'}),options);
 const invoices=cardSummary(s,'c',options).invoices;
 assert.equal(invoices.length,2);assert.equal(invoices[0].dueDate,invoices[1].dueDate);assert.notEqual(invoices[0].id,invoices[1].id);
});
test('compra compromete limite e previsão sem alterar caixa; pagamento debita uma vez',()=>{
 const before=setup(),s=savePurchase(before,purchase(),options);assert.equal(before.transactions.length,0);
 assert.equal(totals(s,options).total,100000);assert.equal(totals(s,options).projected,90000);
 assert.equal(cardSummary(s,'c',options).used,10000);assert.equal(cardSummary(s,'c',options).available,40000);
 const invoice=s.transactions[0].id,paid=payInvoice(s,invoice,asOf,options);
 assert.equal(totals(paid,options).total,90000);assert.equal(totals(paid,options).projected,90000);
 assert.equal(monthTotals(paid,'2026-12',options).expense,10000);assert.equal(cardSummary(paid,'c',options).used,0);
 assert.deepEqual(payInvoice(paid,invoice,asOf,options),paid);
});
test('compras da mesma fatura agregam, edição e exclusão não duplicam',()=>{
 let s=bought();s=savePurchase(s,purchase({id:'p2',amount:5000}),options);assert.equal(s.transactions.length,1);assert.equal(s.transactions[0].amount,15000);
 s=savePurchase(s,purchase({amount:12000}),options);assert.equal(s.cardPurchases.length,2);assert.equal(s.transactions[0].amount,17000);
 s=removePurchase(s,'p2',options);assert.equal(s.transactions[0].amount,12000);
 s=removePurchase(s,'p',options);assert.equal(s.transactions.length,0);
});
test('limite, reservas e datas impedem operações inválidas',()=>{
 assert.throws(()=>savePurchase(setup(),purchase({amount:50001}),options),/Limite/);
 assert.throws(()=>savePurchase(setup(),purchase({date:'2027-01-01'}),options),/inválida/);
 const s=bought(),id=s.transactions[0].id;
 assert.throws(()=>payInvoice(s,id,'2026-11-30',options),/Pagamento/);
 assert.throws(()=>payInvoice(s,id,'2026-12-07',options),/Pagamento/);
 s.goals=[{id:'g',name:'Reserva',target:100000}];s.transactions.push({id:'r',type:'reserve',account:'a',goal:'g',description:'Reserva',category:'Reserva',amount:95000,date:asOf,status:'realized',realizedDate:asOf});
 assert.throws(()=>payInvoice(s,id,asOf,options),/insuficiente/);
});
test('fatura paga protege compras e cartão com compras permite só limite',()=>{
 let s=bought();assert.throws(()=>saveCard(s,{...card,name:'Outro'},options),/somente o limite/);
 s=saveCard(s,{...card,limit:60000},options);assert.equal(s.cards[0].limit,60000);
 assert.throws(()=>saveCard(s,{...card,limit:9999},options),/insuficiente/);
 s=payInvoice(s,s.transactions[0].id,asOf,options);
 assert.throws(()=>savePurchase(s,purchase({amount:20000}),options),/paga/);
 assert.throws(()=>savePurchase(s,purchase({id:'p2'}),options),/paga/);
 assert.throws(()=>removePurchase(s,'p',options),/paga/);
});
test('faturas refletem aberta, fechada, vencida e paga sem mutação',()=>{
 const s=bought();assert.equal(cardSummary(s,'c',{asOf:'2026-12-06'}).invoices[0].status,'open');
 assert.equal(cardSummary(s,'c',{asOf:'2026-12-10'}).invoices[0].status,'closed');
 assert.equal(cardSummary(s,'c',{asOf:'2026-12-21'}).invoices[0].status,'overdue');
 assert.equal(cardSummary(payInvoice(s,s.transactions[0].id,asOf,options),'c',options).invoices[0].status,'paid');
 assert.equal(s.transactions[0].status,'planned');
});
test('backup JSON preserva vínculos e validação rejeita órfãos, colisões e adulteração',()=>{
 const s=bought(),restored=JSON.parse(JSON.stringify(s));validateCards(restored,options);validate(restored,options);assert.deepEqual(cardSummary(restored,'c',options),cardSummary(s,'c',options));
 for(const change of [x=>x.transactions=[],x=>x.cardPurchases=[],x=>x.transactions[0].amount++,x=>x.transactions[0].account='missing',x=>x.transactions[0].recurrenceId='s',x=>x.transactions[0].goal='g',x=>x.cardPurchases[0].id='a',x=>x.cards[0].account='missing',x=>x.cards[0].closingDay=0]){
  const bad=structuredClone(s);change(bad);assert.throws(()=>validateCards(bad,options));
 }
});
test('API rejeita fatura adulterada antes do acesso ao armazenamento',async()=>{
 const data=bought();data.transactions[0].amount=1;let accessed=0;
 const response=await worker.fetch(new Request('https://test/api/state',{method:'PUT',headers:{origin:'https://test','oai-authenticated-user-id':'synthetic'},body:JSON.stringify({data,revision:1})}),{DB:{prepare(){accessed++;throw Error('Unexpected access')}}});
 assert.equal(response.status,400);assert.equal(accessed,0);
});

test('best purchase date follows configured cycle including today and short months',async()=>{
 const {bestPurchaseDate}=await import('../lib/finance-cards.js');
 const card={closingDay:31,dueDay:10};
 assert.deepEqual(bestPurchaseDate(card,{asOf:'2027-02-01'}),{date:'2027-02-28',closingDate:'2027-03-31',dueDate:'2027-04-10'});
 assert.equal(bestPurchaseDate(card,{asOf:'2028-02-29'}).date,'2028-02-29');
 assert.equal(bestPurchaseDate({closingDay:5,dueDay:15},{asOf:'2026-12-07'}).date,'2027-01-05');
 assert.throws(()=>bestPurchaseDate(card,{asOf:'invalid'}));
});
