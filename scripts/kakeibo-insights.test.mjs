import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {spendingPace,spendingHabits} from '../lib/finance-insights.js';
import {saveCard,savePurchase,payInvoice,refundPaidPurchase} from '../lib/finance-cards.js';
import {renderInsights} from '../lib/insights-view.js';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';

const base=()=>({schemaVersion:2,accounts:[{id:'a1',name:'Principal',initial:500000},{id:'a2',name:'Reserva',initial:0}],goals:[{id:'g1',name:'Meta',target:100000,deadline:'',icon:'♡'}],transactions:[]});
const tx=(id,type,amount,date,status='realized',extra={})=>({id,type,amount,date,status,realizedDate:status==='realized'?date:null,account:'a1',description:id,category:'Outros',goal:null,...extra});

test('C: spendingPace calcula acumulado líquido, separa previsto e ignora transferências/reservas',()=>{
 const asOf='2026-12-15',o={asOf};
 let s=saveCard(base(),{id:'c1',name:'Card',account:'a1',limit:50000,closingDay:2,dueDay:5},o);
 s=savePurchase(s,{id:'cp0',cardId:'c1',description:'Compra estornada',category:'Alimentação',amount:2000,date:'2026-11-01',installments:1},o);
 s=payInvoice(s,s.transactions.find(t=>t.cardInvoiceId).id,'2026-11-06',o);
 s=refundPaidPurchase(s,{id:'rf1',purchaseId:'cp0',installmentNumber:1,mode:'cash',date:'2026-12-07',amount:2000,account:'a1'},o);
 s.transactions.push(
  tx('d1','expense',10000,'2026-12-02','realized',{category:'Alimentação'}),
  tx('d2','expense',5000,'2026-12-06','realized',{category:'Lazer'}),
  tx('d3','expense',7000,'2026-12-10','realized',{category:'Saúde'}),
  tx('p1','expense',9999,'2026-12-20','planned'),
  tx('tr','transfer',50000,'2026-12-03','realized',{destinationAccount:'a2'}),
  tx('rs','reserve',30000,'2026-12-04','realized',{goal:'g1'}),
  tx('in','income',100000,'2026-12-01','realized'),
  tx('prev1','expense',4000,'2026-11-05','realized'),
  tx('prev2','expense',6000,'2026-11-15','realized'),
  tx('prev3','expense',6000,'2026-11-28','realized')
 );
 const snap=JSON.stringify(s);
 const p=spendingPace(s,'2026-12',o);
 assert.equal(JSON.stringify(s),snap);
 assert.equal(p.hasData,true);
 assert.equal(p.isCurrentMonth,true);
 assert.equal(p.isFutureMonth,false);
 assert.equal(p.elapsedDays,15);
 assert.equal(p.totalRealized,20000);
 assert.equal(p.totalPlanned,9999);
 assert.equal(p.dailyAverage,Math.round(20000/15));
 assert.equal(p.daily[6].cumulative,13000);
 assert.equal(p.daily[14].cumulative,20000);
 assert.equal(p.daily[30].cumulative,20000);
 assert.equal(p.previousSameDayTotal,12000);
 assert.equal(p.previousFullTotal,18000);
 assert.equal(p.deltaSameDay,8000);
 assert.equal(p.weeks[0].amount,13000);
 assert.equal(p.weeks[1].amount,7000);
 assert.equal(p.peakDay.date,'2026-12-02');
 assert.equal(p.peakDay.amount,10000);
 assert.equal(p.topWeek.label,'Dias 1–7');
});

test('C: spendingPace trata clamp de fim de mês, mês futuro, vazio e estorno líquido negativo',()=>{
 const s=base();
 s.transactions=[
  tx('feb','expense',5000,'2026-02-28','realized'),
  tx('mar','expense',9000,'2026-03-31','realized')
 ];
 const mar=spendingPace(s,'2026-03',{asOf:'2026-04-10'});
 assert.equal(mar.elapsedDays,31);
 assert.equal(mar.previousHasData,true);
 assert.equal(mar.previousCompareDays,28);
 assert.equal(mar.previousSameDayTotal,5000);
 assert.equal(mar.deltaSameDay,4000);
 const marHtml=renderInsights(s,'2026-03',{asOf:'2026-04-10'});
 assert.match(marHtml,/28 dias em 2026-02/);
 const emptyPast=spendingPace(base(),'2025-05',{asOf:'2026-04-10'});
 assert.equal(emptyPast.hasData,false);
 assert.equal(emptyPast.dailyAverage,null);
 assert.equal(emptyPast.previousHasData,false);
 assert.equal(emptyPast.previousSameDayTotal,null);
 assert.match(renderInsights(base(),'2025-05',{asOf:'2026-04-10'}),/Sem registros no mês anterior/);

 const fut=spendingPace(s,'2026-05',{asOf:'2026-04-10'});
 assert.equal(fut.isFutureMonth,true);
 assert.equal(fut.elapsedDays,0);
 assert.equal(fut.dailyAverage,null);
 assert.equal(fut.previousSameDayTotal,null);
 assert.equal(fut.hasData,false);
 const futHtml=renderInsights(s,'2026-05',{asOf:'2026-04-10'});
 assert.ok(!futHtml.includes('Sem registros no mês anterior'));

 let neg=saveCard(base(),{id:'c2',name:'Card',account:'a1',limit:50000,closingDay:2,dueDay:5},{asOf:'2026-12-10'});
 neg=savePurchase(neg,{id:'cp2',cardId:'c2',description:'Estorno',category:'Outros',amount:3000,date:'2026-11-01',installments:1},{asOf:'2026-12-10'});
 neg=payInvoice(neg,neg.transactions.find(t=>t.cardInvoiceId).id,'2026-11-06',{asOf:'2026-12-10'});
 neg=refundPaidPurchase(neg,{id:'rf2',purchaseId:'cp2',installmentNumber:1,mode:'cash',date:'2026-12-05',amount:3000,account:'a1'},{asOf:'2026-12-10'});
 const np=spendingPace(neg,'2026-12',{asOf:'2026-12-10'});
 assert.equal(np.totalRealized,-3000);
 assert.equal(np.hasRefundAdjustment,true);
 assert.equal(np.weeks[0].share,null);
 assert.equal(np.peakDay,null);
 assert.equal(np.topWeek,null);
 assert.throws(()=>spendingPace(neg,'2026-13',{asOf:'2026-12-10'}));
 // G-04: estorno reduz total líquido abaixo da semana 1 -> share fica null sem ultrapassar 100%
 let part=saveCard(base(),{id:'c3',name:'Card',account:'a1',limit:50000,closingDay:2,dueDay:5},{asOf:'2026-12-20'});
 part=savePurchase(part,{id:'cp3',cardId:'c3',description:'Estorno parcial',category:'Outros',amount:4000,date:'2026-11-01',installments:1},{asOf:'2026-12-20'});
 part=payInvoice(part,part.transactions.find(t=>t.cardInvoiceId).id,'2026-11-06',{asOf:'2026-12-20'});
 part=refundPaidPurchase(part,{id:'rf3',purchaseId:'cp3',installmentNumber:1,mode:'cash',date:'2026-12-12',amount:4000,account:'a1'},{asOf:'2026-12-20'});
 part.transactions.push(tx('w1exp','expense',5000,'2026-12-03','realized'));
 const pp=spendingPace(part,'2026-12',{asOf:'2026-12-20'});
 assert.equal(pp.totalRealized,1000);
 assert.equal(pp.weeks[0].amount,5000);
 assert.equal(pp.weeks[0].share,null);
 assert.match(renderInsights(part,'2026-12',{asOf:'2026-12-20'}),/Inclui estorno realizado no período/);
});

test('D: spendingHabits agrega categorias, recorrências neutras, reflexões e aviso de base parcial',()=>{
 const asOf='2026-12-20',o={asOf};
 let s=saveCard(base(),{id:'c1',name:'Card',account:'a1',limit:100000,closingDay:5,dueDay:10},o);
 s=savePurchase(s,{id:'cp1',cardId:'c1',description:'Fatura Card',category:'Compras',amount:50000,date:'2026-12-01',installments:1},o);
 s=payInvoice(s,s.transactions.find(t=>t.cardInvoiceId).id,'2026-12-15',o);
 s.transactions.push(
  tx('m1','expense',3000,'2026-10-05','realized',{description:'Café Centro',category:'Alimentação'}),
  tx('m2','expense',4000,'2026-11-05','realized',{description:'cafe centro',category:'Alimentação'}),
  tx('m3','expense',5000,'2026-12-05','realized',{description:'CAFÉ CENTRO',category:'Alimentação',reflection:{kind:'want',reason:'Pausa',review:'worth'}}),
  tx('m4','expense',2000,'2026-12-06','realized',{description:'Ônibus',category:'Transporte',reflection:{kind:'need'}}),
  tx('m5','expense',2000,'2026-12-08','realized',{description:'onibus',category:'Transporte'}),
  tx('m6','expense',2000,'2026-12-10','realized',{description:'ÔNIBUS',category:'Transporte'}),
  tx('big','expense',20000,'2026-12-12','realized',{description:'<script>bad</script>',category:'<img src=x>'})
 );
 assert.throws(()=>spendingHabits(s,'2026-12',{asOf,windowMonths:0}));
 const h=spendingHabits(s,'2026-12',o);
 assert.equal(h.monthsWithData,3);
 assert.equal(h.months.length,3);
 assert.equal(h.categories[0].category,'Fatura de cartão');
 assert.equal(h.mostFrequent[0].category,'Transporte');
 assert.equal(h.mostFrequent[0].count,3);
 assert.equal(h.mostFrequent[0].averageTicket,2000);
 assert.equal(h.recurring.length,2);
 assert.equal(h.recurring[0].monthsPresent,3);
 assert.equal(h.recurring[0].averageAmount,4000);
 assert.equal(h.reflectionSummary.totalExpenses,5);
 assert.equal(h.reflectionSummary.taggedCount,2);
 assert.equal(h.reflectionSummary.untaggedCount,3);
 assert.equal(h.reflectionSummary.byKind.want.amount,5000);
 assert.equal(h.reflectionSummary.byKind.need.count,1);
 assert.equal(h.reflectionSummary.byReview.worth.count,1);

 const html=renderInsights(s,'2026-12',o);
 assert.ok(!html.includes('<script>bad</script>'));
 assert.ok(!html.includes('<img src=x>'));
 assert.match(html,/&lt;img src=x&gt;/);
 assert.match(html,/Base observada: 3 de 3 meses com registros/);
 assert.match(html,/data-section="spending-pace"/);
 assert.match(html,/data-section="spending-habits"/);
});

test('Fase E E2E (C/D): Ritmo e Hábitos em Análises com axe-core, escape XSS e mês vazio',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const html=await withSpreadsheet(await readFile(new URL('../app.html',import.meta.url),'utf8'));
 const state=base();
 state.transactions=[
  tx('p1','expense',3500,'2026-11-10','realized',{description:'Mercado',category:'Alimentação'}),
  tx('c1','expense',4500,'2026-12-03','realized',{description:'Mercado',category:'Alimentação',reflection:{kind:'need',review:'worth'}}),
  tx('c2','expense',2500,'2026-12-10','realized',{description:'<b>XSS</b>',category:'Lazer'}),
  tx('pl','expense',8000,'2026-12-28','planned',{description:'Conta futura',category:'Moradia'})
 ];
 for(const [width,colorScheme] of [[390,'dark'],[1280,'light']]){
  const page=await browser.newPage({viewport:{width,height:844},colorScheme,serviceWorkers:'block',reducedMotion:'reduce'});
  t.after(()=>page.close());
  await page.clock.setFixedTime(new Date('2026-12-20T15:00:00Z'));
  page.setDefaultTimeout(6000);
  await page.addInitScript({path:createRequire(import.meta.url).resolve('axe-core/axe.min.js')});
  await routeLocal(page,'http://localhost',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(path==='/api/state')return route.fulfill({json:{revision:1,data:state}});
   return route.abort();
  });
  await page.goto('http://localhost/');
  await page.waitForSelector('#view[aria-busy=false]');
  if(width<1000){await page.click('.bottom-nav [data-page="more"]');await page.click('#view [data-page="insights"]')}
  else await page.click('#desktopNav [data-page="insights"]');
  await page.waitForSelector('[data-section="spending-pace"]');
  await page.waitForSelector('[data-section="spending-habits"]');

  const habitsHtml=await page.innerHTML('[data-section="spending-habits"]');
  assert.ok(!habitsHtml.includes('<b>XSS</b>'));
  assert.match(habitsHtml,/Base observada: 2 de 3 meses/);
  assert.match(habitsHtml,/Reflexões registradas no mês/);

  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  assert.equal(overflow,false);

  const violations=await page.evaluate(async()=>{
   const r=await window.axe.run(document,{resultTypes:['violations']});
   return r.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>[v.impact,v.id,v.nodes[0]?.target.join(' ')]);
  });
  assert.deepEqual(violations,[]);

  // Trocar para mês vazio não exibe valores fictícios
  await page.fill('#month','2026-08');
  await page.dispatchEvent('#month','change');
  await page.waitForSelector('[data-section="spending-pace"]');
  assert.match(await page.innerText('[data-section="spending-pace"]'),/Nenhuma despesa realizada neste mês/);
  assert.match(await page.innerText('[data-section="spending-habits"]'),/Base observada: 0 de 3 meses/);
 }
});
