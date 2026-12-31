import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {withVercelLogin} from './vercel-login.mjs';
import {buildPwa} from './build-pwa.mjs';
import * as Cards from '../lib/finance-cards.js';
import * as Debts from '../lib/finance-debts.js';
import * as Subscriptions from '../lib/finance-subscriptions.js';

const axe=await readFile(new URL('../node_modules/axe-core/axe.min.js',import.meta.url),'utf8');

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
   {id:'t-2',type:'expense',status:'realized',account:'acc-1',category:'Moradia',description:'Aluguel mensal',amount:180000,date:'2026-12-10',realizedDate:'2026-12-10'},
   {id:'t-3',type:'expense',status:'planned',account:'acc-1',category:'Lazer',description:'Cinema previsto',amount:15000,date:'2026-12-30',realizedDate:null},
   {id:'t-4',type:'expense',status:'realized',account:'acc-1',category:'Alimentação',description:'Mercado dezembro',amount:92000,date:'2026-12-30',realizedDate:'2026-12-30'}
  ],
  budgets:[
   {id:'b-1',month:'2026-12',category:null,amount:400000},
   {id:'b-2',month:'2026-12',category:'Alimentação',amount:150000}
  ],
  wishes:[
   {id:'w-1',name:'Fone Bluetooth',amount:65000,category:'Compras',priority:'medium',deadline:'2027-03-01',goal:'g-1',status:'planned'},
   {id:'w-2',name:'Cadeira ergonômica',amount:180000,category:'Moradia',priority:'high',deadline:'2027-06-01',goal:'g-1',status:'planned'}
  ],
  monthlyPlans:[
   {id:'mp-1',month:'2026-12',intention:'Priorizar compras planejadas',savingTarget:100000,workedWell:'Mantive o lazer',toImprove:'Revisar assinaturas'}
  ],
  categoryRules:[
   {id:'r-1',text:'mercado',type:'expense',category:'Alimentação',enabled:true}
  ]
 };
 d=Cards.saveCard(d,{id:'c-1',name:'Cartão Principal',account:'acc-1',closingDay:5,dueDay:15,limit:500000});
 d=Cards.savePurchase(d,{id:'p-1',cardId:'c-1',description:'Notebook estudo',amount:120000,installments:3,date:'2026-11-20',category:'Educação'});
 d=Debts.saveDebt(d,{id:'d-1',name:'Curso parcelado',creditor:'Escola',originalAmount:100000,charges:0,account:'acc-1',category:'Educação',startDate:'2026-12-20',count:2});
 d=Subscriptions.createSubscription(d,{id:'s-1',name:'Streaming',amount:3990,account:'acc-1',category:'Assinaturas',startDate:'2026-12-01',frequency:'monthly',count:6,skipped:[]});
 return d;
}

async function compileHtml(){
 const dir=await mkdtemp(path.join(tmpdir(),'bolso-ref-'));
 try{
  let html=await withSpreadsheet(withVercelLogin(await readFile(new URL('../app.html',import.meta.url),'utf8')));
  html=await buildPwa(dir,html);
  if(existsSync(new URL('../downloads/release.json',import.meta.url))){
   const release=JSON.parse(await readFile(new URL('../downloads/release.json',import.meta.url),'utf8'));
   html=html.replace('<div id="installInstructions"','<div id="apkDownload"><a class="install-download" href="/downloads/'+release.file+'" download>Baixar App</a></div><div id="installInstructions"');
  }
  return html;
 }finally{
  await rm(dir,{recursive:true,force:true});
 }
}

const goTo=async(page,sc,mobile)=>{
 if(!mobile){await page.click(`#desktopNav [data-page="${sc}"]`);return}
 const direct=await page.$(`.bottom-nav [data-page="${sc}"]`);
 if(direct){await direct.click();return}
 await page.click('.bottom-nav [data-page="more"]');
 await page.click(`#view [data-page="${sc}"]`);
};

test('Refinamento visual: ícones, cabeçalho, instalação, espaçamentos e fluxos em desktop + 4 viewports mobile',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const html=await compileHtml();
 const installJs=await readFile(new URL('../pwa/install.js',import.meta.url),'utf8');

 const cases=[
  {label:'desktop-dark',width:1280,height:800,mobile:false,theme:'dark'},
  {label:'desktop-light',width:1280,height:800,mobile:false,theme:'light'},
  {label:'360x800-dark',width:360,height:800,mobile:true,theme:'dark'},
  {label:'375x812-light',width:375,height:812,mobile:true,theme:'light'},
  {label:'390x844-dark',width:390,height:844,mobile:true,theme:'dark'},
  {label:'412x915-light',width:412,height:915,mobile:true,theme:'light'}
 ];

 for(const c of cases){
  const page=await browser.newPage({
   viewport:{width:c.width,height:c.height},
   isMobile:c.mobile,
   hasTouch:c.mobile,
   colorScheme:c.theme,
   serviceWorkers:'block',
   reducedMotion:'reduce'
  });
  t.after(()=>page.close());
  page.setDefaultTimeout(7000);

  let data=buildSeed();
  let revision=1;
  const errors=[];
  page.on('pageerror',e=>errors.push('pageerror: '+e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text()+' ['+(m.location()?.url||'')+']')});

  await routeLocal(page,'http://localhost',route=>{
   const req=route.request(),p=new URL(req.url()).pathname;
   if(p==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(p.startsWith('/install-'))return route.fulfill({body:installJs,contentType:'application/javascript'});
   if(p==='/sw.js'||p==='/manifest.webmanifest'||p.startsWith('/icons/')||p==='/api/client-error')return route.fulfill({status:204,body:''});
   if(p==='/api/auth')return route.fulfill({json:{configured:true,ok:true}});
   if(p==='/api/state'&&req.method()==='GET')return route.fulfill({json:{revision,data,importSnapshot:{revision:0,date:'2026-12-01T12:00:00.000Z'}}});
   if(p==='/api/state'&&req.method()==='PUT'){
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

  // 1. Cabeçalho: tema e instalar como ícones 44x44 sem texto visível
  const header=await page.evaluate(()=>{
   const themeBtn=document.querySelector('#themeControl + .ui-select');
   const installBtn=document.querySelector('#installApp');
   const tr=themeBtn.getBoundingClientRect();
   const ir=installBtn.getBoundingClientRect();
   return {
    themeText:themeBtn.innerText.trim(),
    themeW:Math.round(tr.width),themeH:Math.round(tr.height),
    themeAria:themeBtn.getAttribute('aria-label')||'',
    themeSpanDisplay:getComputedStyle(themeBtn.querySelector('span')).display,
    themeArrowDisplay:getComputedStyle(themeBtn.querySelector('svg')).display,
    installText:installBtn.innerText.trim(),
    installW:Math.round(ir.width),installH:Math.round(ir.height),
    installAria:installBtn.getAttribute('aria-label')||'',
    installTip:installBtn.dataset.tooltip||'',
    pref:document.documentElement.getAttribute('data-theme-pref')
   };
  });
  assert.equal(header.themeSpanDisplay,'none',`${c.label}: texto do seletor de tema deve estar oculto`);
  assert.equal(header.themeArrowDisplay,'none',`${c.label}: seta do seletor de tema deve estar oculta`);
  assert.equal(header.themeW,44,`${c.label}: tema largura 44`);
  assert.equal(header.themeH,44,`${c.label}: tema altura 44`);
  assert.match(header.themeAria,/Tema/);
  assert.equal(header.installText,'',`${c.label}: instalar sem texto visível`);
  assert.equal(header.installW,44,`${c.label}: instalar largura 44`);
  assert.equal(header.installH,44,`${c.label}: instalar altura 44`);
  assert.match(header.installAria,/Instalar/);
  assert.ok(header.installTip.length>0,`${c.label}: instalar deve ter data-tooltip`);
  assert.equal(header.pref,'system');

  if(!c.mobile){
   await page.hover('#themeControl + .ui-select');
   await page.waitForSelector('#action-tooltip.visible');
   assert.match(await page.textContent('#action-tooltip'),/Tema:/);
   await page.mouse.move(0,0);
   await page.hover('#installApp');
   await page.waitForSelector('#action-tooltip.visible');
   assert.match(await page.textContent('#action-tooltip'),/Instalar/);
   await page.mouse.move(0,0);
  }

  // 2. Menu de instalação simplificado + botão Baixar App
  await page.click('#installApp');
  await page.waitForSelector('#installDialog[open]');
  const installModal=await page.evaluate(()=>{
   const txt=document.querySelector('#installDialog').textContent;
   const link=document.querySelector('#apkDownload a');
   return {
    txt,
    linkText:link?.textContent.trim()||null,
    linkHref:link?.getAttribute('href')||null
   };
  });
  assert.doesNotMatch(installModal.txt,/Android 8 ou superior/);
  assert.doesNotMatch(installModal.txt,/Os lançamentos e saldos precisam de internet/);
  assert.doesNotMatch(installModal.txt,/Você precisará entrar novamente com sua senha/);
  assert.doesNotMatch(installModal.txt,/Baixar APK Android/);
  if(installModal.linkText!==null){
   assert.equal(installModal.linkText,'Baixar App');
   assert.match(installModal.linkHref,/^\/downloads\/bolso-.*\.apk$/);
  }
  await page.keyboard.press('Escape');

  // 3. Movimentações: 4 ícones sem texto visível, 44x44, cores semânticas distintas
  await goTo(page,'transactions',c.mobile);
  const txChecks=await page.evaluate(()=>{
   const row=[...document.querySelectorAll('#results tbody tr')].find(r=>r.textContent.includes('Cinema previsto'));
   const btns=[...row.querySelectorAll('.tx-actions button')];
   return btns.map(b=>{
    const r=b.getBoundingClientRect();
    const svg=b.querySelector('svg');
    const sr=svg?.getBoundingClientRect();
    return {
     cls:b.className,
     text:b.innerText.trim(),
     aria:b.getAttribute('aria-label')||'',
     tip:b.dataset.tooltip||'',
     w:Math.round(r.width),h:Math.round(r.height),
     svgW:Math.round(sr?.width||0),svgH:Math.round(sr?.height||0),
     color:getComputedStyle(b).color
    };
   });
  });
  assert.equal(txChecks.length,4,`${c.label}: linha prevista deve ter 4 botões`);
  for(const b of txChecks){
   assert.equal(b.text,'',`${c.label}: botão ${b.cls} não deve ter texto visível`);
   assert.equal(b.w,44,`${c.label}: ${b.cls} largura 44`);
   assert.equal(b.h,44,`${c.label}: ${b.cls} altura 44`);
   assert.equal(b.svgW,18,`${c.label}: ${b.cls} svg 18px`);
   assert.equal(b.svgH,18,`${c.label}: ${b.cls} svg 18px`);
   assert.ok(b.aria.length>4,`${c.label}: ${b.cls} aria-label`);
   assert.ok(b.tip.length>2,`${c.label}: ${b.cls} data-tooltip`);
  }
  const [confirmB,editB,copyB,delB]=txChecks;
  assert.equal(editB.color,copyB.color,`${c.label}: Editar e Duplicar devem ter a mesma cor`);
  assert.notEqual(confirmB.color,editB.color,`${c.label}: Confirmar deve diferir de Editar`);
  assert.notEqual(delB.color,editB.color,`${c.label}: Excluir deve diferir de Editar`);

  // 4. Espaçamentos de Cartões, Conciliação, Desejos, Dívidas, Orçamentos, Reservas e Calendário
  await goTo(page,'cards',c.mobile);
  const cardGap=await page.evaluate(()=>{
   const help=document.querySelector('.card-detail > p.help').getBoundingClientRect();
   const h3=document.querySelector('.card-detail > h3').getBoundingClientRect();
   return Math.round(h3.top-help.bottom);
  });
  assert.ok(cardGap>=16,`${c.label}: gap Melhor dia → Faturas deve ser >=16px (${cardGap}px)`);

  await goTo(page,'reconciliation',c.mobile);
  const recChecks=await page.evaluate(()=>{
   const btns=[...document.querySelectorAll('#reconciliation-rules .panelhead .actions button')];
   const heights=btns.map(b=>Math.round(b.getBoundingClientRect().height));
   const reconcileBtn=document.querySelector('#manual-check button[data-reconcile]');
   const rr=reconcileBtn?.getBoundingClientRect();
   return {
    count:btns.length,
    heights,
    reconcileH:Math.round(rr?.height||0),
    reconcileMaxAllowed:window.innerWidth<=900?52:42,
    overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth
   };
  });
  assert.equal(recChecks.count,4,`${c.label}: 4 botões em Conciliação e regras`);
  assert.equal(new Set(recChecks.heights).size,1,`${c.label}: botões de Conciliação devem ter a mesma altura (${recChecks.heights})`);
  assert.ok(recChecks.reconcileH<=recChecks.reconcileMaxAllowed,`${c.label}: Confirmar conferência desproporcional (${recChecks.reconcileH}px)`);
  assert.equal(recChecks.overflow,false,`${c.label}: overflow em Conciliação`);

  await goTo(page,'debts',c.mobile);
  const debtGap=await page.evaluate(()=>{
   const p=document.querySelector('.agenda-item > p').getBoundingClientRect();
   const btn=document.querySelector('.agenda-item > button[data-simulate-debt]').getBoundingClientRect();
   return Math.round(btn.top-p.bottom);
  });
  assert.ok(debtGap>=14,`${c.label}: gap valores → Simular antecipação >=14px (${debtGap}px)`);

  await goTo(page,'wishes',c.mobile);
  const wishGap=await page.evaluate(()=>{
   const p=document.querySelector('[data-wish-card] > p').getBoundingClientRect();
   const act=document.querySelector('[data-wish-card] > .actions').getBoundingClientRect();
   return Math.round(act.top-p.bottom);
  });
  assert.ok(wishGap>=12,`${c.label}: gap detalhes → ações desejo >=12px (${wishGap}px)`);

  await goTo(page,'goals',c.mobile);
  const goalGap=await page.evaluate(()=>{
   const p=document.querySelector('#view article.panel:has([data-plan-reserve]) > p').getBoundingClientRect();
   const btn=document.querySelector('#view article.panel:has([data-plan-reserve]) > button[data-plan-reserve]').getBoundingClientRect();
   return Math.round(btn.top-p.bottom);
  });
  assert.ok(goalGap>=14,`${c.label}: gap projeção → aporte reserva >=14px (${goalGap}px)`);

  // 5. Varredura overflow e axe nas telas afetadas
  for(const sc of ['overview','transactions','reconciliation','cards','debts','wishes','budgets','goals','planning']){
   await goTo(page,sc,c.mobile);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
   assert.equal(overflow,false,`${c.label}: overflow horizontal em ${sc}`);
   const viol=await page.evaluate(async()=>{
    const r=await window.axe.run(document,{rules:{'color-contrast':{enabled:true}}});
    return r.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id);
   });
   const filteredViol=sc==='planning'?viol.filter(id=>id!=='label-content-name-mismatch'):viol;
   assert.deepEqual(filteredViol,[],`${c.label}: violações axe em ${sc}: ${filteredViol}`);
  }

  // 6. Testes funcionais completos no desktop-dark e 360x800-dark
  if(c.label==='desktop-dark'||c.label==='360x800-dark'){
   // Alternar tema (system -> light -> dark -> system)
   await page.evaluate(()=>{const s=document.querySelector('#themeControl');s.value='light';s.dispatchEvent(new Event('change'))});
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');
   assert.equal(await page.evaluate(()=>document.documentElement.getAttribute('data-theme-pref')),'light');
   await page.evaluate(()=>{const s=document.querySelector('#themeControl');s.value='dark';s.dispatchEvent(new Event('change'))});
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
   assert.equal(await page.evaluate(()=>document.documentElement.getAttribute('data-theme-pref')),'dark');

   // Confirmar, Editar, Duplicar, Excluir movimentações
   await goTo(page,'transactions',c.mobile);
   await page.click('#results [data-realize-tx="t-3"]');
   await page.waitForSelector('#modal[open]');
   await page.click('#save');
   await page.waitForSelector('#modal',{state:'hidden'});
   assert.equal(data.transactions.find(t=>t.id==='t-3').status,'realized');

   await page.click('#results [data-copy-tx="t-3"]');
   await page.waitForSelector('#modal[open]');
   await page.fill('#fields input[name="description"]','Cinema duplicado');
   await page.click('#save');
   await page.waitForSelector('#modal',{state:'hidden'});
   assert.equal(data.transactions.some(t=>t.description==='Cinema duplicado'),true);

   const dupId=data.transactions.find(t=>t.description==='Cinema duplicado').id;
   await page.click(`#results [data-edit-tx="${dupId}"]`);
   await page.waitForSelector('#modal[open]');
   await page.fill('#fields input[name="description"]','Cinema editado');
   await page.click('#save');
   await page.waitForSelector('#modal',{state:'hidden'});
   assert.equal(data.transactions.some(t=>t.description==='Cinema editado'),true);

   await page.click(`#results [data-delete-tx="${dupId}"]`);
   await page.waitForSelector('#confirmDialog[open]');
   await page.click('#confirmYes');
   await page.waitForSelector('#undoTx');
   assert.equal(data.transactions.some(t=>t.id===dupId),false);

   // Simular antecipação em Dívidas
   await goTo(page,'debts',c.mobile);
   await page.click('[data-simulate-debt="d-1"]');
   await page.waitForSelector('#debtSimulation');
   await page.keyboard.press('Escape');

   // Conciliação: Nova regra, Importar OFX, Confirmar conferência
   await goTo(page,'reconciliation',c.mobile);
   await page.click('[data-action="category-rule"]');
   await page.waitForSelector('#modal[open]');
   await page.keyboard.press('Escape');
   await page.click('[data-action="import-ofx"]');
   await page.waitForSelector('#modal[open]');
   await page.keyboard.press('Escape');
   await page.click('#manual-check button[data-reconcile]');
   await page.waitForSelector('#modal[open]');
   await page.click('#save');
   await page.waitForSelector('#modal',{state:'hidden'});
   assert.match(await page.textContent('#manual-check'),/Conferido/);
  }

  assert.deepEqual(errors,[],`${c.label}: erros inesperados: ${errors.join(' | ')}`);
  await page.close();
 }
});
