import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validate,totals,cleanReflection,statePayload,backupText,readBackup} from '../lib/finance-domain.js';
import {saveCard,savePurchase,payInvoice,removePurchase,updatePurchaseReflection} from '../lib/finance-cards.js';
import {createSeries,removeOccurrence} from '../lib/finance-recurrence.js';
import {saveWish,resolveWish,wishSummary,saveMonthlyPlan,monthlyPlanSummary,removePlan} from '../lib/finance-phase4.js';
import {reportText} from '../lib/finance-insights.js';
import {renderBudgets,renderWishes} from '../lib/phase4-view.js';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';

const asOf='2026-12-29',o={asOf};
const base=()=>({
 schemaVersion:2,
 accounts:[{id:'a1',name:'Principal',initial:100000}],
 goals:[{id:'g1',name:'Reserva',target:100000,deadline:'',icon:'♡'}],
 transactions:[
  {id:'r1',type:'reserve',description:'Aporte',category:'Reserva',amount:40000,date:'2026-12-01',realizedDate:'2026-12-01',status:'realized',account:'a1',goal:'g1'},
  {id:'e1',type:'expense',description:'Mercado',category:'Alimentação',amount:15000,date:'2026-12-10',realizedDate:'2026-12-10',status:'realized',account:'a1',goal:null}
 ]
});
const wishInput=(extra={})=>({id:'w1',name:'Cadeira',category:'Casa',amount:30000,priority:'medium',deadline:'2027-02-01',goal:null,...extra});

test('A: ciclo de vida completo, três modos de conclusão e diferença em centavos',()=>{
 let s=saveWish(base(),wishInput(),o);
 assert.equal(wishSummary(s,o)[0].status,'planned');
 s=resolveWish(s,'w1',{status:'postponed'},o);
 assert.equal(wishSummary(s,o)[0].status,'postponed');
 s=resolveWish(s,'w1',{status:'planned'},o);
 assert.equal(wishSummary(s,o)[0].status,'planned');
 s=resolveWish(s,'w1',{status:'cancelled'},o);
 assert.equal(wishSummary(s,o)[0].status,'cancelled');
 s=resolveWish(s,'w1',{status:'planned'},o);

 // Modo manual sem criar despesa
 const manual=resolveWish(s,'w1',{status:'purchased',mode:'manual',actualAmount:28999,resolvedDate:asOf},o);
 assert.equal(manual.transactions.length,s.transactions.length);
 assert.equal(wishSummary(manual,o)[0].difference,-1001);
 assert.equal(totals(manual,o).total,totals(s,o).total);

 // Modo link-tx copia valor e data realizada da despesa existente
 const linked=resolveWish(s,'w1',{status:'purchased',mode:'link-tx',transactionId:'e1'},o);
 const ws=wishSummary(linked,o)[0];
 assert.equal(ws.status,'purchased');
 assert.equal(ws.actualAmount,15000);
 assert.equal(ws.resolvedDate,'2026-12-10');
 assert.equal(ws.linkedTransactionId,'e1');
 assert.equal(ws.difference,-15000);

 // Reabrir limpa vínculo e valor realizado
 const reopened=resolveWish(linked,'w1',{status:'planned'},o);
 assert.equal(reopened.wishes[0].actualAmount,undefined);
 assert.equal(reopened.wishes[0].linkedTransactionId,undefined);

 // Modo create-tx cria despesa realizada e respeita proteção de reserva
 const created=resolveWish(s,'w1',{status:'purchased',mode:'create-tx',account:'a1',actualAmount:31250,resolvedDate:asOf},o);
 assert.equal(created.transactions.length,s.transactions.length+1);
 assert.equal(wishSummary(created,o)[0].difference,1250);
 assert.equal(totals(created,o).total,totals(s,o).total-31250);
 assert.throws(()=>resolveWish(s,'w1',{status:'purchased',mode:'create-tx',account:'a1',actualAmount:50000,resolvedDate:asOf},o),/insuficiente|reserva/i);
 // G-05: não permite create-tx duplicado quando já purchased
 assert.throws(()=>resolveWish(created,'w1',{status:'purchased',mode:'create-tx',account:'a1',actualAmount:1000,resolvedDate:asOf},o),/concluída/);
 // G-09: rejeita vincular pagamento de fatura como linkedTransactionId
 let withInv=saveCard(s,{id:'ci',name:'Card',account:'a1',limit:50000,closingDay:5,dueDay:15},o);
 withInv=savePurchase(withInv,{id:'cpi',cardId:'ci',description:'Compra',category:'Outros',amount:1000,date:'2026-12-01',installments:1},o);
 const invId=withInv.transactions.find(t=>t.cardInvoiceId).id;
 withInv=payInvoice(withInv,invId,'2026-12-06',o);
 assert.throws(()=>resolveWish(withInv,'w1',{status:'purchased',mode:'link-tx',transactionId:invId},o),/despesa realizada/);
 // G-02: Recurrence.removeOccurrence limpa linkedTransactionId
 let rec=createSeries(saveWish(base(),wishInput(),o),{id:'rec1',type:'expense',description:'Aluguel',category:'Moradia',account:'a1',amount:10000,startDate:'2026-12-01',frequency:'monthly',count:2},o);
 const occ=rec.transactions.find(t=>t.recurrenceId==='rec1'&&t.occurrenceIndex===0);
 occ.status='realized';occ.realizedDate='2026-12-01';
 rec=resolveWish(rec,'w1',{status:'purchased',mode:'link-tx',transactionId:occ.id},o);
 const recAfter=removeOccurrence(rec,occ.id,o);
 assert.equal(recAfter.wishes[0].status,'purchased');
 assert.equal(recAfter.wishes[0].linkedTransactionId,null);
 validate(recAfter,o);
});

test('A: validação rejeita vínculos inválidos/mútuos e exclusão preserva compra sem órfão',()=>{
 let s=saveCard(base(),{id:'c1',name:'Cartão',account:'a1',limit:50000,closingDay:5,dueDay:15},o);
 s=savePurchase(s,{id:'cp1',cardId:'c1',description:'Livro',category:'Educação',amount:5000,date:'2026-12-20',installments:1},o);
 s=saveWish(s,wishInput(),o);

 // Rejeita vínculo mútuo ou em status não comprado
 const both=structuredClone(s);
 both.wishes[0]={...both.wishes[0],status:'purchased',actualAmount:5000,resolvedDate:asOf,linkedTransactionId:'e1',linkedCardPurchaseId:'cp1'};
 assert.throws(()=>validate(both,o));
 const badPlanned=structuredClone(s);
 badPlanned.wishes[0].actualAmount=100;
 assert.throws(()=>validate(badPlanned,o));
 const badFuture=structuredClone(s);
 badFuture.wishes[0]={...badFuture.wishes[0],status:'purchased',actualAmount:5000,resolvedDate:'2026-12-30'};
 assert.throws(()=>validate(badFuture,o));

 // Compatibilidade com wishes legados (sem campo status)
 const legacy=saveWish(base(),wishInput(),o);
 assert.equal(legacy.wishes[0].status,undefined);
 validate(legacy,o);
 assert.equal(wishSummary(legacy,o)[0].status,'planned');

 // Remover compra no cartão vinculada limpa linkedCardPurchaseId e mantém status purchased
 s.wishes[0]={...s.wishes[0],status:'purchased',actualAmount:5000,resolvedDate:asOf,linkedCardPurchaseId:'cp1'};
 validate(s,o);
 const afterDel=removePurchase(s,'cp1',o);
 assert.equal(afterDel.wishes[0].status,'purchased');
 assert.equal(afterDel.wishes[0].actualAmount,5000);
 assert.equal(afterDel.wishes[0].linkedCardPurchaseId,null);
 validate(afterDel,o);

 // Remover compra não afeta wishes sem vínculo
 const html=renderWishes(afterDel,o);
 assert.match(html,/Comprada/);
 assert.ok(!html.includes('Vinculada a compra no cartão'));
});

test('B: reflexão opcional em despesas e compras no cartão, inclusive fatura paga e backup',async()=>{
 let s=base();
 s.transactions[1].reflection={kind:'need',reason:'Reposicao semanal',review:'worth'};
 validate(s,o);
 assert.equal(cleanReflection({kind:'',reason:'   ',review:''}),undefined);
 assert.deepEqual(cleanReflection({kind:'want',reason:' Café ',review:''}),{kind:'want',reason:'Café'});

 // Rejeições de reflexão
 for(const bad of [{}, {kind:'invalid'}, {reason:'   '}, {reason:'x'.repeat(121)}, {kind:'need',extra:1}, []]){
  const copy=structuredClone(s);
  copy.transactions[1].reflection=bad;
  assert.throws(()=>validate(copy,o));
 }
 const badIncome=structuredClone(base());
 badIncome.transactions.push({id:'inc1',type:'income',description:'Salário',category:'Salário',amount:1000,date:asOf,realizedDate:asOf,status:'realized',account:'a1',goal:null,reflection:{kind:'need'}});
 assert.throws(()=>validate(badIncome,o),/despesas/);
 const badReserve=structuredClone(base());
 badReserve.transactions[0].reflection={kind:'need'};
 assert.throws(()=>validate(badReserve,o),/despesas/);

 // Cartão: salvar reflexão na compra e atualizar mesmo após fatura paga
 s=saveCard(s,{id:'c1',name:'Cartão',account:'a1',limit:50000,closingDay:5,dueDay:15},o);
 s=savePurchase(s,{id:'cp1',cardId:'c1',description:'Curso',category:'Educação',amount:12000,date:'2026-12-01',installments:1,reflection:{kind:'culture',reason:'Formação'}},o);
 const inv=s.transactions.find(t=>t.cardInvoiceId);
 const badInvoice=structuredClone(s);
 badInvoice.transactions.find(t=>t.id===inv.id).reflection={kind:'need'};
 assert.throws(()=>validate(badInvoice,o),/despesas/);

 s=payInvoice(s,inv.id,'2026-12-06',o);
 s=updatePurchaseReflection(s,'cp1',{kind:'culture',reason:'Formação',review:'worth'},o);
 assert.equal(s.cardPurchases[0].reflection.review,'worth');
 assert.equal(s.transactions.find(t=>t.id===inv.id).amount,12000);
 s=updatePurchaseReflection(s,'cp1',undefined,o);
 assert.equal(Object.hasOwn(s.cardPurchases[0],'reflection'),false);

 // Roundtrip de backup e limite de 4 MB
 const file={size:1000,text:async()=>backupText(s)};
 const restored=await readBackup(file,1,o);
 assert.deepEqual(restored.transactions[1].reflection,{kind:'need',reason:'Reposicao semanal',review:'worth'});

 const big=base();
 big.transactions=Array.from({length:10000},(_,i)=>({id:'t'+i,type:'expense',description:'D'+i,category:'Outros',amount:100,date:'2026-12-10',realizedDate:'2026-12-10',status:'realized',account:'a1',goal:null,reflection:{kind:'want',reason:'r'.repeat(120),review:'neutral'}}));
 assert.doesNotThrow(()=>statePayload(big,1));
});

test('E: monthlyPlans CRUD, unicidade, zero efeito no saldo, XSS e relatório',()=>{
 let s=base();
 const before=totals(s,o);
 s=saveMonthlyPlan(s,{id:'mp1',month:'2026-12',intention:'<script>alert(1)</script>Priorizar',savingTarget:50000,workedWell:'Cozinhei mais',toImprove:'Evitar impulso'},o);
 assert.deepEqual(totals(s,o),before);

 // Unicidade de mês e limite de 240 caracteres
 assert.throws(()=>saveMonthlyPlan(s,{id:'mp2',month:'2026-12',intention:'Outro'},o));
 assert.throws(()=>saveMonthlyPlan(s,{id:'mp2',month:'2026-11',intention:'x'.repeat(241)},o));
 // ID colidente com outra entidade
 assert.throws(()=>saveMonthlyPlan(s,{id:'a1',month:'2026-11',intention:'Teste'},o));
 // Limite de 120 registros
 const full=base();
 full.monthlyPlans=Array.from({length:120},(_,i)=>({id:'m'+i,month:`${2000+Math.floor(i/12)}-${String((i%12)+1).padStart(2,'0')}`,intention:'ok'}));
 validate(full,o);
 assert.throws(()=>saveMonthlyPlan(full,{id:'m120',month:'2026-12',intention:'excesso'},o));

 const sum=monthlyPlanSummary(s,'2026-12',o);
 assert.equal(sum.income,0);
 assert.equal(sum.expense,15000);
 assert.equal(sum.result,-15000);
 assert.equal(sum.reservesNet,40000);
 assert.equal(sum.remainingToTarget,10000);

 const html=renderBudgets(s,'2026-12',o);
 assert.ok(!html.includes('<script>'));
 assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
 assert.match(html,/Intenções e reflexão/);

 const report=reportText(s,'2026-12',o);
 assert.match(report,/Intenção do mês:/);
 assert.match(report,/O que funcionou: Cozinhei mais/);
 assert.match(report,/O que melhorar: Evitar impulso/);

 // Limpar todos os campos remove o registro
 const cleared=saveMonthlyPlan(s,{id:'mp1',month:'2026-12',intention:'',workedWell:'',toImprove:'',savingTarget:''},o);
 assert.equal((cleared.monthlyPlans||[]).length,0);
 assert.equal(removePlan(s,'monthlyPlans','mp1',o).monthlyPlans.length,0);
});

test('Fase D E2E (A/B/E): reflexão recolhida, compra planejada concluída/desvinculada e reflexão mensal no Chrome',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const html=await withSpreadsheet(await readFile(new URL('../app.html',import.meta.url),'utf8'));
 for(const [width,colorScheme] of [[390,'dark'],[1280,'light']]){
  const page=await browser.newPage({viewport:{width,height:844},colorScheme,serviceWorkers:'block',reducedMotion:'reduce'});
  t.after(()=>page.close());
  await page.clock.setFixedTime(new Date('2026-12-29T15:00:00Z'));
  page.setDefaultTimeout(6000);
  let state=base();
  let revision=1;
  await routeLocal(page,'http://localhost',route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(path==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(path==='/api/state'){
    if(req.method()==='PUT'){
     const body=req.postDataJSON();
     validate(body.data,o);
     state=body.data;revision++;
     return route.fulfill({json:{revision}});
    }
    return route.fulfill({json:{revision,data:state}});
   }
   return route.abort();
  });
  await page.goto('http://localhost/');
  await page.waitForSelector('#view[aria-busy=false]');

  // B: reflexão recolhida por padrão -> salvar -> reabrir para avaliar
  await page.click(width<1000?'.bottom-nav .quick-add':'#newTx');
  await page.waitForSelector('#modal[open]');
  assert.equal(await page.locator('#reflectionDetails').evaluate(el=>el.open),false);
  await page.fill('#fields [name=description]','Café especial');
  await page.fill('#fields [name=amount]','18.00');
  await page.click('#reflectionDetails > summary');
  await page.selectOption('#fields [name=reflectionKind]','want');
  await page.fill('#fields [name=reflectionReason]','Encontro rápido');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  const createdTx=state.transactions.find(x=>x.description==='Café especial');
  assert.deepEqual(createdTx.reflection,{kind:'want',reason:'Encontro rápido'});

  await page.click(`[data-edit-tx="${createdTx.id}"]`);
  await page.waitForSelector('#modal[open]');
  await page.click('#reflectionDetails > summary');
  await page.selectOption('#fields [name=reflectionReview]','worth');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  assert.equal(state.transactions.find(x=>x.id===createdTx.id).reflection.review,'worth');

  // A: navegar para Planejamento de compras (wishes) -> criar -> Registrar compra -> excluir tx -> compra intacta
  if(width<1000){await page.click('.bottom-nav [data-page="more"]');await page.click('#view [data-page="wishes"]')}
  else await page.click('.desktop-nav [data-page="wishes"]');
  await page.waitForSelector('[data-action="wish"]');
  await page.click('[data-action="wish"]');
  await page.waitForSelector('#modal[open]');
  await page.fill('#fields [name=name]','Fone de ouvido');
  await page.fill('#fields [name=amount]','200');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  const wishId=state.wishes[0].id;
  await page.click(`[data-resolve-wish="${wishId}"]`);
  await page.waitForSelector('#modal[open]');
  await page.fill('#fields [name=actualAmount]','185.50');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  assert.equal(state.wishes[0].status,'purchased');
  assert.match(await page.innerText(`[data-wish-card="${wishId}"]`),/Comprada/);
  assert.match(await page.innerText(`[data-wish-card="${wishId}"]`),/14,50 abaixo/);
  const linkedTxId=state.wishes[0].linkedTransactionId;
  assert.ok(linkedTxId);

  // Excluir despesa vinculada pelo Extrato -> wish permanece comprada sem órfão
  if(width<1000){await page.click('.bottom-nav [data-page="more"]');await page.click('#view [data-page="transactions"]')}
  else await page.click('.desktop-nav [data-page="transactions"]');
  await page.waitForSelector(`[data-delete-tx="${linkedTxId}"]`);
  await page.click(`[data-delete-tx="${linkedTxId}"]`);
  await page.waitForSelector('#confirmDialog[open]');
  await page.click('#confirmYes');
  await page.waitForSelector('#confirmDialog',{state:'hidden'});
  await page.waitForSelector('#undoTx');
  assert.equal(state.wishes[0].status,'purchased');
  assert.equal(state.wishes[0].linkedTransactionId,null);
  // G-03: Desfazer restaura transação e vínculo no desejo
  await page.click('#undoTx');
  await page.waitForSelector(`[data-delete-tx="${linkedTxId}"]`);
  assert.equal(state.wishes[0].linkedTransactionId,linkedTxId);
  // Excluir novamente para seguir o fluxo
  await page.click(`[data-delete-tx="${linkedTxId}"]`);
  await page.waitForSelector('#confirmDialog[open]');
  await page.click('#confirmYes');
  await page.waitForSelector('#confirmDialog',{state:'hidden'});
  await page.waitForTimeout(150);
  assert.equal(state.wishes[0].status,'purchased');
  assert.equal(state.wishes[0].linkedTransactionId,null);

  // E: Orçamentos -> Intenções e reflexão com texto XSS-escapado e zero overflow
  if(width<1000){await page.click('.bottom-nav [data-page="more"]');await page.click('#view [data-page="budgets"]')}
  else await page.click('.desktop-nav [data-page="budgets"]');
  await page.waitForSelector('[data-action="monthly-plan"]');
  await page.click('[data-action="monthly-plan"]');
  await page.waitForSelector('#modal[open]');
  await page.fill('#fields [name=intention]','<b>Foco</b>');
  await page.fill('#fields [name=savingTarget]','300');
  await page.fill('#fields [name=workedWell]','Controle semanal');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  const planHtml=await page.innerHTML('[data-monthly-plan]');
  assert.ok(!planHtml.includes('<b>Foco</b>'));
  assert.match(planHtml,/&lt;b&gt;Foco&lt;\/b&gt;/);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  assert.equal(overflow,false);
 }
});
