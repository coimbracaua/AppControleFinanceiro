import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import * as Cards from '../lib/finance-cards.js';
import * as Debts from '../lib/finance-debts.js';
import * as Subscriptions from '../lib/finance-subscriptions.js';

const axePath=new URL('../node_modules/axe-core/axe.min.js',import.meta.url);
const axe=await readFile(axePath,'utf8');

let SAMPLE_DATA={
 schemaVersion:2,
 accounts:[
  {id:'acc-1',name:'Conta Principal',initial:450000},
  {id:'acc-2',name:'Carteira',initial:25000}
 ],
 goals:[
  {id:'g-1',name:'Reserva de emergência',reason:'Tranquilidade',target:1500000,deadline:'2027-12-31',icon:'♡',emergency:true,essentialMonthly:250000}
 ],
 transactions:[
  {id:'t-1',type:'income',status:'realized',account:'acc-1',category:'Salário',description:'Salário mensal',amount:650000,date:'2026-12-05',realizedDate:'2026-12-05'},
  {id:'t-2',type:'expense',status:'realized',account:'acc-1',category:'Moradia',description:'Aluguel',amount:180000,date:'2026-12-10',realizedDate:'2026-12-10',reflection:{kind:'need'}},
  {id:'t-3',type:'expense',status:'realized',account:'acc-1',category:'Alimentação',description:'Supermercado',amount:92000,date:'2026-12-12',realizedDate:'2026-12-12'},
  {id:'t-4',type:'expense',status:'realized',account:'acc-1',category:'Alimentação',description:'Supermercado',amount:92000,date:'2026-12-12',realizedDate:'2026-12-12'}
 ],
 budgets:[
  {id:'b-1',month:'2026-12',category:null,amount:400000},
  {id:'b-2',month:'2026-12',category:'Alimentação',amount:150000}
 ],
 wishes:[
  {id:'w-1',name:'Fone Bluetooth',amount:65000,category:'Compras',priority:'medium',deadline:'2027-03-01',goal:'g-1',status:'planned'}
 ],
 categoryRules:[
  {id:'r-1',text:'supermercado',type:'expense',category:'Alimentação',enabled:true}
 ]
};
SAMPLE_DATA=Cards.saveCard(SAMPLE_DATA,{id:'c-1',name:'Cartão Principal',account:'acc-1',closingDay:5,dueDay:15,limit:500000});
SAMPLE_DATA=Cards.savePurchase(SAMPLE_DATA,{id:'p-1',cardId:'c-1',description:'Notebook estudo',amount:120000,installments:3,date:'2026-11-20',category:'Educação'});
SAMPLE_DATA=Debts.saveDebt(SAMPLE_DATA,{id:'d-1',name:'Curso parcelado',creditor:'Escola',originalAmount:100000,charges:0,account:'acc-1',category:'Educação',startDate:'2026-12-20',count:2});
SAMPLE_DATA=Subscriptions.createSubscription(SAMPLE_DATA,{id:'s-1',name:'Streaming',amount:3990,account:'acc-1',category:'Assinaturas',startDate:'2026-12-01',frequency:'monthly',count:6,skipped:[]});

test('Evolução UX/UI: guias centralizados, microinterações reais, exportação, reduced-motion e axe',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const html=await withSpreadsheet(await readFile(new URL('../app.html',import.meta.url),'utf8'));

 const page=await browser.newPage({viewport:{width:1280,height:800},colorScheme:'dark',serviceWorkers:'block',reducedMotion:'reduce'});
 t.after(()=>page.close());
 page.setDefaultTimeout(6000);

 let currentData=structuredClone(SAMPLE_DATA);
 let revision=1;
 let holdPut=false;
 let failPut=false;
 let releasePut=null;

 await routeLocal(page,'http://localhost',async route=>{
  const req=route.request();
  const path=new URL(req.url()).pathname;
  if(path==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
  if(path==='/api/state'&&req.method()==='GET'){
   return route.fulfill({json:{revision,data:currentData,importSnapshot:{revision:0,date:'2026-12-01T12:00:00.000Z'}}});
  }
  if(path==='/api/state'&&req.method()==='PUT'){
   if(holdPut){
    await new Promise(resolve=>{releasePut=resolve});
   }
   if(failPut){
    return route.fulfill({status:500,json:{error:'Falha simulada no servidor.'}});
   }
   const body=JSON.parse(req.postData());
   currentData=body.data;
   revision=body.revision+1;
   return route.fulfill({json:{revision,importSnapshot:{revision:0,date:'2026-12-01T12:00:00.000Z'}}});
  }
  return route.abort();
 });

 await page.goto('http://localhost/');
 await page.waitForSelector('#view[aria-busy="false"]');

 // 1. Link contextual em Orçamentos abre e foca o guia exato em Conciliação e Regras
 await page.click('#desktopNav [data-page="budgets"]');
 await page.waitForSelector('[data-guide="rule-budgets"]');
 await page.click('[data-guide="rule-budgets"]');
 await page.waitForSelector('#guide-reconciliation');
 const guideState=await page.evaluate(()=>({
  open:document.getElementById('rule-budgets')?.open,
  focused:document.activeElement?.parentElement?.id,
  hasRecGuide:!!document.getElementById('guide-reconciliation'),
  hasRulesGuide:!!document.getElementById('guide-rules'),
  hasUndoImport:!!document.querySelector('#reconciliation-rules [data-undo-import]'),
  navButtons:document.querySelectorAll('.guide-nav button.guide-pill').length,
  badges:document.querySelectorAll('.reconciliation-section .badge').length
 }));
 assert.equal(guideState.open,true);
 assert.equal(guideState.focused,'rule-budgets');
 assert.equal(guideState.hasRecGuide,true);
 assert.equal(guideState.hasRulesGuide,true);
 assert.equal(guideState.hasUndoImport,true);
 assert.equal(guideState.navButtons,4);
 assert.equal(guideState.badges,3);

 // 2. Navegação interna por teclado no índice rápido (inclui manual-check!)
 await page.focus('.guide-nav [data-jump="guide-reconciliation"]');
 await page.keyboard.press('Enter');
 const jumpedId=await page.evaluate(()=>document.activeElement?.closest('section')?.id);
 assert.equal(jumpedId,'guide-reconciliation');
 await page.focus('.guide-nav [data-jump="manual-check"]');
 await page.keyboard.press('Enter');
 const manualJumpId=await page.evaluate(()=>document.activeElement?.closest('section')?.id);
 assert.equal(manualJumpId,'manual-check');

 // 3. Modal de exclusão de regra usa título específico (não "registro de conferência")
 await page.click('[data-remove-rule="r-1"]');
 assert.equal(await page.textContent('#modalTitle'),'Excluir regra de categoria');
 await page.keyboard.press('Escape');

 // 4. Cursor not-allowed em botão desabilitado ocioso (#confirmSheet sem arquivo)
 await page.click('#desktopNav [data-page="settings"]');
 await page.click('[data-action="import-sheet"]');
 await page.waitForSelector('#confirmSheet');
 const disabledCursor=await page.evaluate(()=>getComputedStyle(document.querySelector('#confirmSheet')).cursor);
 assert.equal(disabledCursor,'not-allowed');
 await page.keyboard.press('Escape');

 // 5. Exportação aciona feedback visual de sucesso + toast acessível
 await page.click('#desktopNav [data-page="transactions"]');
 await page.click('[data-action="csv"]');
 const csvFeedback=await page.evaluate(()=>({
  state:document.querySelector('[data-action="csv"]')?.dataset.state,
  toastClass:document.querySelector('#toast')?.className,
  toastText:document.querySelector('#toast')?.textContent
 }));
 assert.equal(csvFeedback.state,'success');
 assert.match(csvFeedback.toastClass,/is-success/);
 assert.match(csvFeedback.toastText,/CSV exportado/);

 // 6. Ciclo assíncrono real: processamento -> sucesso (sem confirmação prematura)
 holdPut=true;
 await page.click('#newTx');
 await page.fill('#fields input[name="description"]','Teste microinteracao');
 await page.fill('#fields input[name="amount"]','12.50');
 await page.click('#save');
 await page.waitForSelector('#save[aria-busy="true"]');
 const midFlight=await page.evaluate(()=>({
  busy:document.querySelector('#save').getAttribute('aria-busy'),
  disabled:document.querySelector('#save').disabled,
  cursor:getComputedStyle(document.querySelector('#save')).cursor,
  toastText:document.querySelector('#toast').textContent
 }));
 assert.equal(midFlight.busy,'true');
 assert.equal(midFlight.disabled,true);
 assert.equal(midFlight.cursor,'progress');
 assert.doesNotMatch(midFlight.toastText,/registrada/,'Não deve exibir sucesso antes da resposta');
 releasePut();
 await page.waitForSelector('#modal',{state:'hidden'});
 const doneToast=await page.evaluate(()=>({
  classes:document.querySelector('#toast').className,
  text:document.querySelector('#toast').textContent
 }));
 assert.match(doneToast.classes,/is-success/);
 assert.match(doneToast.text,/registrada/);

 // 7. Ciclo assíncrono real: erro exibe alerta acessível e data-state="error"
 holdPut=false;
 failPut=true;
 await page.click('#newTx');
 await page.fill('#fields input[name="description"]','Teste erro');
 await page.fill('#fields input[name="amount"]','9.99');
 await page.click('#save');
 await page.waitForFunction(()=>document.querySelector('#formError')?.textContent.includes('Falha simulada'));
 const errState=await page.evaluate(()=>({
  state:document.querySelector('#save').dataset.state,
  busy:document.querySelector('#save').getAttribute('aria-busy')
 }));
 assert.equal(errState.state,'error');
 assert.equal(errState.busy,null);
 await page.keyboard.press('Escape');

 // 8. Sob prefers-reduced-motion: reduce, transições/animações têm duração 0 e #toast continua centralizado
 const reducedMotion=await page.evaluate(()=>{
  const b=getComputedStyle(document.querySelector('#newTx'));
  const t=document.querySelector('#toast');
  t.textContent='Teste centralizacao';
  t.classList.remove('hidden');
  const rect=t.getBoundingClientRect();
  const centerDiff=Math.abs((rect.left+rect.width/2)-window.innerWidth/2);
  t.classList.add('hidden');
  return {transition:b.transitionDuration,animation:b.animationDuration,centerDiff};
 });
 assert.ok(reducedMotion.transition.split(',').every(d=>parseFloat(d)===0),reducedMotion.transition);
 assert.ok(reducedMotion.animation.split(',').every(d=>parseFloat(d)===0),reducedMotion.animation);
 assert.ok(reducedMotion.centerDiff<2,`Toast desalinhado sob reduced-motion: ${reducedMotion.centerDiff}px`);

 // 9. Axe-core em 6 telas (1280px dark e 390px light)
 const screens=['overview','budgets','cards','wishes','debts','reconciliation'];
 for(const [width,height,theme] of [[1280,800,'dark'],[390,844,'light']]){
  const p=await browser.newPage({viewport:{width,height},colorScheme:theme,serviceWorkers:'block',reducedMotion:'reduce'});
  t.after(()=>p.close());
  p.setDefaultTimeout(6000);
  await routeLocal(p,'http://localhost',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(path==='/api/state')return route.fulfill({json:{revision,data:currentData,importSnapshot:{revision:0,date:'2026-12-01T12:00:00.000Z'}}});
   return route.abort();
  });
  await p.goto('http://localhost/');
  await p.waitForSelector('#view[aria-busy="false"]');
  await p.addScriptTag({content:axe});
  const screenTitles={overview:'Visão geral',budgets:'Orçamentos',cards:'Cartões',wishes:'Compras planejadas',debts:'Dívidas',reconciliation:'Conciliação'};
  for(const screen of screens){
   await p.evaluate(sc=>{
    const btn=document.querySelector(`#desktopNav [data-page="${sc}"], .bottom-nav [data-page="${sc}"]`);
    if(btn)btn.click();
   },screen);
   await p.waitForFunction(expected=>document.querySelector('#breadcrumb')?.textContent===expected,screenTitles[screen]);
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
   assert.equal(overflow,false,`Overflow horizontal em ${screen} (${width}px ${theme})`);
   const violations=await p.evaluate(async()=>{
    const res=await window.axe.run(document,{rules:{'color-contrast':{enabled:true}}});
    return res.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.html).slice(0,3)}));
   });
   assert.deepEqual(violations,[],`Violações axe em ${screen} (${width}px ${theme}): ${JSON.stringify(violations)}`);
  }
 }
});
