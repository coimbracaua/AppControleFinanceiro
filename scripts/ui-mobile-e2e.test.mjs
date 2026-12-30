import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import * as Cards from '../lib/finance-cards.js';
import * as Debts from '../lib/finance-debts.js';
import * as Subscriptions from '../lib/finance-subscriptions.js';

const axe=await readFile(new URL('../node_modules/axe-core/axe.min.js',import.meta.url),'utf8');

const VIEWPORTS=[
 {label:'360x800',width:360,height:800},
 {label:'375x812',width:375,height:812},
 {label:'390x844',width:390,height:844},
 {label:'412x915',width:412,height:915}
];
const ALL_SCREENS=['overview','transactions','accounts','cards','planning','goals','budgets','subscriptions','debts','wishes','insights','reconciliation','settings','more'];

function buildSeed(){
 let d={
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
   {id:'t-2',type:'expense',status:'realized',account:'acc-1',category:'Moradia',description:'Aluguel mensal',amount:180000,date:'2026-12-10',realizedDate:'2026-12-10',reflection:{kind:'need'}},
   {id:'t-3',type:'expense',status:'realized',account:'acc-1',category:'Alimentação',description:'Supermercado',amount:92000,date:'2026-12-12',realizedDate:'2026-12-12'},
   {id:'t-4',type:'reserve',status:'realized',account:'acc-1',goal:'g-1',category:'Reserva',description:'Aporte reserva',amount:80000,date:'2026-12-15',realizedDate:'2026-12-15'},
   {id:'t-5',type:'expense',status:'planned',account:'acc-1',category:'Lazer',description:'Cinema',amount:15000,date:'2026-12-28',realizedDate:null}
  ],
  budgets:[
   {id:'b-1',month:'2026-12',category:null,amount:400000},
   {id:'b-2',month:'2026-12',category:'Alimentação',amount:150000}
  ],
  wishes:[
   {id:'w-1',name:'Fone Bluetooth',amount:65000,category:'Compras',priority:'medium',deadline:'2027-03-01',goal:'g-1',status:'planned'}
  ],
  monthlyPlans:[
   {id:'mp-1',month:'2026-12',intention:'Manter lazer dentro do limite',savingTarget:100000}
  ],
  categoryRules:[
   {id:'r-1',text:'supermercado',type:'expense',category:'Alimentação',enabled:true}
  ]
 };
 d=Cards.saveCard(d,{id:'c-1',name:'Cartão Principal',account:'acc-1',closingDay:5,dueDay:15,limit:500000});
 d=Cards.savePurchase(d,{id:'p-1',cardId:'c-1',description:'Notebook estudo',amount:120000,installments:3,date:'2026-11-20',category:'Educação'});
 d=Debts.saveDebt(d,{id:'d-1',name:'Curso parcelado',creditor:'Escola',originalAmount:100000,charges:0,account:'acc-1',category:'Educação',startDate:'2026-12-20',count:2});
 d=Subscriptions.createSubscription(d,{id:'s-1',name:'Streaming',amount:3990,account:'acc-1',category:'Assinaturas',startDate:'2026-12-01',frequency:'monthly',count:6,skipped:[]});
 return d;
}

const goTo=async(page,sc)=>{
 const direct=await page.$(`.bottom-nav [data-page="${sc}"]`);
 if(direct){await direct.click();return}
 await page.click('.bottom-nav [data-page="more"]');
 await page.click(`#view [data-page="${sc}"]`);
};

test('Mobile E2E completo nas 4 resoluções (360x800, 375x812, 390x844, 412x915)',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const html=await withSpreadsheet(await readFile(new URL('../app.html',import.meta.url),'utf8'));
 const shotsDir=process.env.SAVE_MOBILE_SHOTS||null;

 for(const vp of VIEWPORTS){
  const page=await browser.newPage({
   viewport:{width:vp.width,height:vp.height},
   isMobile:true,
   hasTouch:true,
   colorScheme:'dark',
   serviceWorkers:'block',
   reducedMotion:'reduce'
  });
  t.after(()=>page.close());
  page.setDefaultTimeout(7000);

  let data=buildSeed();
  let revision=1;
  let failPut=false;
  const errors=[];
  page.on('pageerror',e=>errors.push('pageerror: '+e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('500'))errors.push('console: '+m.text())});

  await routeLocal(page,'http://localhost',route=>{
   const req=route.request();
   const p=new URL(req.url()).pathname;
   if(p==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(p==='/api/state'&&req.method()==='GET'){
    return route.fulfill({json:{revision,data,importSnapshot:{revision:0,date:'2026-12-01T12:00:00.000Z'}}});
   }
   if(p==='/api/state'&&req.method()==='PUT'){
    if(failPut)return route.fulfill({status:500,json:{error:'Falha simulada.'}});
    const body=JSON.parse(req.postData());
    data=body.data;
    revision=body.revision+1;
    return route.fulfill({json:{revision,importSnapshot:{revision:0,date:'2026-12-01T12:00:00.000Z'}}});
   }
   return route.abort();
  });

  await page.goto('http://localhost/');
  await page.waitForSelector('#view[aria-busy="false"]');
  await page.addScriptTag({content:axe});

  // 1. Varredura de layout, safe-area/alvos e zero overflow nas 14 telas
  const overviewMetrics=await page.evaluate(()=>{
   const cards=[...document.querySelectorAll('#view .card')].map(c=>c.getBoundingClientRect());
   const firstCardTop=Math.min(...cards.map(r=>r.top));
   const empCard=document.querySelector('#view .card.emphasis')?.getBoundingClientRect();
   const navButtons=[...document.querySelectorAll('.bottom-nav button')];
   const allGE44=navButtons.every(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44});
   const modalCheck=getComputedStyle(document.documentElement);
   return {
    firstCardTop:Math.round(firstCardTop),
    emphasisAtTop:Math.round(empCard.top)===Math.round(firstCardTop),
    emphasisFullWidth:empCard.width>document.documentElement.clientWidth-50,
    navCount:navButtons.length,
    allGE44,
    navGap:getComputedStyle(document.querySelector('nav.bottom-nav')).columnGap,
    scrollPaddingBottom:modalCheck.scrollPaddingBottom
   };
  });
  assert.ok(overviewMetrics.firstCardTop<380,`${vp.label}: 1º KPI acima de 380px (${overviewMetrics.firstCardTop}px)`);
  assert.equal(overviewMetrics.emphasisAtTop,true,`${vp.label}: Disponível deve aparecer no topo`);
  assert.equal(overviewMetrics.emphasisFullWidth,true,`${vp.label}: Disponível deve ser full-width`);
  assert.equal(overviewMetrics.navCount,5);
  assert.equal(overviewMetrics.allGE44,true);
  assert.notEqual(overviewMetrics.navGap,'0px');

  for(const sc of ALL_SCREENS){
   await goTo(page,sc);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
   assert.equal(overflow,false,`${vp.label}: overflow horizontal em ${sc}`);
  }

  // Screenshot overview dark
  await goTo(page,'overview');
  await page.evaluate(()=>window.scrollTo(0,0));
  if(shotsDir)await page.screenshot({path:path.join(shotsDir,`mob-final-${vp.width}-overview-dark.png`)});

  // 2. Alternância de tema claro/escuro + axe nas telas principais
  await page.evaluate(()=>{const c=document.querySelector('#themeControl');c.value='light';c.dispatchEvent(new Event('change'))});
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');
  await goTo(page,'overview');
  await page.evaluate(()=>window.scrollTo(0,0));
  if(shotsDir)await page.screenshot({path:path.join(shotsDir,`mob-final-${vp.width}-overview-light.png`)});
  for(const sc of ['overview','transactions','reconciliation','insights','settings']){
   await goTo(page,sc);
   const viol=await page.evaluate(async()=>{
    const r=await window.axe.run(document,{rules:{'color-contrast':{enabled:true}}});
    return r.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id);
   });
   assert.deepEqual(viol,[],`${vp.label} light axe em ${sc}: ${viol}`);
  }
  if(shotsDir){
   await goTo(page,'more');await page.evaluate(()=>window.scrollTo(0,0));
   await page.screenshot({path:path.join(shotsDir,`mob-final-${vp.width}-more-light.png`)});
   await goTo(page,'insights');await page.evaluate(()=>window.scrollTo(0,0));
   await page.screenshot({path:path.join(shotsDir,`mob-final-${vp.width}-insights-light.png`)});
   await goTo(page,'settings');await page.evaluate(()=>window.scrollTo(0,0));
   await page.screenshot({path:path.join(shotsDir,`mob-final-${vp.width}-settings-light.png`)});
  }
  // Volta para escuro
  await page.evaluate(()=>{const c=document.querySelector('#themeControl');c.value='dark';c.dispatchEvent(new Event('change'))});
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');

  // 3. Cadastrar DESPESA via bottom sheet (.quick-add) + testar teclado virtual (height 430)
  await page.click('.bottom-nav .quick-add');
  await page.waitForSelector('#modal[open]');
  const sheetRect=await page.evaluate(()=>{
   const r=document.querySelector('#modal').getBoundingClientRect();
   return {width:Math.round(r.width),bottom:Math.round(r.bottom),vh:window.innerHeight};
  });
  assert.equal(sheetRect.width,vp.width,`${vp.label}: bottom sheet deve ter largura total`);
  assert.ok(Math.abs(sheetRect.bottom-sheetRect.vh)<=2,`${vp.label}: bottom sheet deve ancorar na base`);
  if(shotsDir)await page.screenshot({path:path.join(shotsDir,`mob-final-${vp.width}-modal-dark.png`)});

  await page.setViewportSize({width:vp.width,height:430});
  const kbCheck=await page.evaluate(()=>{
   const save=document.querySelector('#save').getBoundingClientRect();
   return save.bottom<=431&&save.top>=0;
  });
  assert.equal(kbCheck,true,`${vp.label}: botão salvar deve ficar visível com teclado aberto`);
  await page.setViewportSize({width:vp.width,height:vp.height});

  await page.fill('#fields input[name="description"]','Padaria mobile');
  await page.fill('#fields input[name="amount"]','25.40');
  await page.fill('#fields input[name="date"]','2026-12-18');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  assert.match(await page.textContent('#toast'),/registrada/);

  // 4. Cadastrar RECEITA
  await page.click('.bottom-nav .quick-add');
  await page.waitForSelector('#modal[open]');
  await page.click('[data-quick-type="income"]');
  await page.fill('#fields input[name="description"]','Freela mobile');
  await page.fill('#fields input[name="amount"]','300.00');
  await page.fill('#fields input[name="date"]','2026-12-19');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  assert.match(await page.textContent('#toast'),/registrada/);

  // 5. Navegar para Lançamentos, verificar ambos, FILTRAR e limpar filtros
  await goTo(page,'transactions');
  assert.match(await page.textContent('#results'),/Padaria mobile/);
  assert.match(await page.textContent('#results'),/Freela mobile/);
  if(shotsDir){
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.screenshot({path:path.join(shotsDir,`mob-final-${vp.width}-transactions-dark.png`)});
  }
  await page.fill('#search','Padaria');
  assert.match(await page.textContent('#results'),/Padaria mobile/);
  assert.doesNotMatch(await page.textContent('#results'),/Freela mobile/);
  await page.fill('#search','inexistente-xyz');
  await page.click('[data-action="clear-filters"]');
  assert.match(await page.textContent('#results'),/Freela mobile/);

  // 6. EDITAR lançamento
  await page.click('#results tr:has-text("Padaria mobile") [data-edit-tx]');
  await page.waitForSelector('#modal[open]');
  await page.fill('#fields input[name="description"]','Padaria editada');
  await page.fill('#fields input[name="amount"]','30.00');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  assert.match(await page.textContent('#results'),/Padaria editada/);

  // 7. EXCLUIR lançamento (com confirmação e toast #undoTx)
  await page.click('#results tr:has-text("Padaria editada") [data-delete-tx]');
  await page.waitForSelector('#confirmDialog[open]');
  await page.click('#confirmYes');
  await page.waitForSelector('#undoTx');
  assert.doesNotMatch(await page.textContent('#results'),/Padaria editada/);

  // 8. Navegar entre períodos (#month)
  await page.evaluate(()=>{const m=document.querySelector('#month');m.value='2026-11';m.dispatchEvent(new Event('change'))});
  assert.doesNotMatch(await page.textContent('#results'),/Freela mobile/);
  await page.evaluate(()=>{const m=document.querySelector('#month');m.value='2026-12';m.dispatchEvent(new Event('change'))});
  assert.match(await page.textContent('#results'),/Freela mobile/);

  // 9. Importar arquivo CSV de teste via #spreadsheetDialog
  await goTo(page,'settings');
  await page.click('[data-action="import-sheet"]');
  await page.waitForSelector('#spreadsheetDialog[open]');
  const csvBuffer=Buffer.from('Data;Descrição;Tipo;Valor;Conta;Categoria\n20/12/2026;Farmacia CSV;Despesa;45,90;Conta Principal;Saúde\n','utf8');
  await page.setInputFiles('#sheetFile',{name:'teste-mobile.csv',mimeType:'text/csv',buffer:csvBuffer});
  await page.waitForSelector('#confirmSheet:not(:disabled)');
  assert.match(await page.textContent('#sheetPreview'),/Farmacia CSV/);
  await page.click('#confirmSheet');
  await page.waitForSelector('#spreadsheetDialog',{state:'hidden'});
  await goTo(page,'transactions');
  assert.match(await page.textContent('#results'),/Farmacia CSV/);

  // 10. Conciliação (atalhos, guia e conferência manual)
  await goTo(page,'reconciliation');
  if(shotsDir){
   await page.evaluate(()=>window.scrollTo(0,0));
   await page.screenshot({path:path.join(shotsDir,`mob-final-${vp.width}-reconciliation-dark.png`)});
  }
  await page.click('.guide-nav [data-jump="guide-reconciliation"]');
  await page.click('#manual-check button[data-reconcile]');
  await page.waitForSelector('#modal[open]');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  assert.match(await page.textContent('#manual-check'),/Conferido/);

  // 11. Erro simulado HTTP 500 exibe alerta acessível e estado error no botão
  failPut=true;
  await page.click('.bottom-nav .quick-add');
  await page.waitForSelector('#modal[open]');
  await page.fill('#fields input[name="description"]','Teste falha');
  await page.fill('#fields input[name="amount"]','10.00');
  await page.click('#save');
  await page.waitForFunction(()=>document.querySelector('#formError')?.textContent.includes('Falha simulada'));
  assert.equal(await page.evaluate(()=>document.querySelector('#save').dataset.state),'error');
  await page.keyboard.press('Escape');
  failPut=false;

  assert.deepEqual(errors,[],`${vp.label}: erros inesperados: ${errors.join(' | ')}`);
  await page.close();
 }
});
