import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderCards} from '../lib/cards-view.js';
import {saveCard,savePurchase,payInvoice,adjustCardPurchase} from '../lib/finance-cards.js';

const asOf='2026-12-16';
const base=()=>({schemaVersion:2,accounts:[{id:'a',name:'Conta sintética',initial:100000}],goals:[],transactions:[]});
function fixture({hostile=false}={}){
 const card={id:hostile?'card" onclick="x':'card',name:hostile?'<img src=x>':'Cartão sintético',limit:50000,closingDay:10,dueDay:20,account:'a'};
 let state=saveCard(base(),card,{asOf});
 state=savePurchase(state,{id:hostile?'purchase" onclick="x':'purchase',cardId:card.id,description:hostile?'<script>alert(1)</script>':'Compra sintética',category:'Outros',amount:10000,date:'2026-12-01'},{asOf});
 return state;
}

test('empty cards view offers card registration without requesting secrets',()=>{
 const html=renderCards(base(),{asOf});
 assert.match(html,/data-action="card"/);assert.ok(!html.includes('data-action="card-purchase"'));
 assert.match(html,/Não informe número do cartão/);
});
test('card view explains accounting and shows limits, invoice and purchase actions',()=>{
 const html=renderCards(fixture(),{asOf});
 assert.match(html,/Limite comprometido/);assert.match(html,/Limite disponível/);
 assert.match(html,/Fechada/);assert.match(html,/20\/12\/2026/);
 assert.match(html,/data-edit-purchase="purchase"/);assert.match(html,/data-pay-invoice=/);
 assert.match(html,/aria-label="Reflexão de Compra sintética"/);
 assert.match(html,/não é contabilizada duas vezes/);
});
test('card descriptions and action identifiers are escaped',()=>{
 const html=renderCards(fixture({hostile:true}),{asOf});
 assert.ok(!html.includes('<img'));assert.ok(!html.includes('<script>'));
 assert.match(html,/&lt;img src=x&gt;/);assert.match(html,/card&quot; onclick=&quot;x/);
 assert.match(html,/purchase&quot; onclick=&quot;x/);
});
test('paid invoices show payment date and do not offer mutation buttons',()=>{
 let state=fixture();const invoice=state.transactions.find(t=>t.cardInvoiceId);
 state=payInvoice(state,invoice.cardInvoiceId,asOf,{asOf});
 const html=renderCards(state,{asOf});
 assert.match(html,/Paga em 16\/12\/2026/);
 for(const attr of ['data-pay-invoice=','data-edit-purchase=','data-delete-purchase='])assert.ok(!html.includes(attr));
});
test('closed and overdue invoices remain distinguishable',()=>{
 assert.match(renderCards(fixture(),{asOf:'2026-12-11'}),/Fechada/);
 assert.match(renderCards(fixture(),{asOf:'2026-12-21'}),/Vencida/);
 assert.throws(()=>renderCards(base(),{asOf:'2026-02-30'}));
});

test('open invoice cannot be paid before closing',()=>{
 const state=fixture();assert.ok(!renderCards(state,{asOf:'2026-12-06'}).includes('data-pay-invoice='));
 assert.throws(()=>payInvoice(state,state.transactions[0].id,'2026-12-06',{asOf:'2026-12-06'}),/Pagamento/);
});

test('installments show ordinal and protect the whole purchase after first payment',()=>{
 let state=fixture();state=savePurchase(state,{...state.cardPurchases[0],installments:3},{asOf});
 const html=renderCards(state,{asOf});
 for(const ordinal of ['1/3','2/3','3/3'])assert.ok(html.includes(ordinal));
 const first=[...state.transactions].sort((a,b)=>a.date.localeCompare(b.date))[0];
 state=payInvoice(state,first.cardInvoiceId,asOf,{asOf});
 const paidHtml=renderCards(state,{asOf});
 assert.ok(paidHtml.includes('Compra com parcela paga'));
 assert.ok(!paidHtml.includes('data-edit-purchase='));assert.ok(!paidHtml.includes('data-delete-purchase='));
});

test('refunded invoice keeps escaped history and offers no payment or repeated adjustment',()=>{
 let state=fixture({hostile:true});const purchase=state.cardPurchases[0];
 state=adjustCardPurchase(state,{id:'refund',purchaseId:purchase.id,installmentNumber:1,type:'refund',date:asOf},{asOf});
 const html=renderCards(state,{asOf});
 assert.match(html,/Sem valor a pagar/);assert.match(html,/Parcela estornada/);assert.match(html,/Histórico de ajustes/);
 assert.ok(!html.includes('data-pay-invoice='));assert.ok(!html.includes('data-adjust-purchase='));
 assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));
});
