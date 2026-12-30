import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {annualRetrospective,annualReportText} from '../lib/finance-insights.js';
import {saveCard,savePurchase,payInvoice,refundPaidPurchase} from '../lib/finance-cards.js';
import {renderInsights} from '../lib/insights-view.js';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';

const base=()=>({
 schemaVersion:2,
 accounts:[{id:'a1',name:'Principal',initial:500000},{id:'a2',name:'Reserva',initial:0}],
 goals:[{id:'g1',name:'Emergência',target:200000,deadline:'',icon:'♡'},{id:'g2',name:'Viagem',target:150000,deadline:'',icon:'✈'}],
 transactions:[]
});
const tx=(id,type,amount,date,status='realized',extra={})=>({id,type,amount,date,status,realizedDate:status==='realized'?date:null,account:'a1',description:id,category:'Outros',goal:null,...extra});

test('F: annualRetrospective consolida ano com estorno, reservas por objetivo, exclusão de transferências/previstos e destaques factuais',()=>{
 const asOf='2026-12-20',o={asOf};
 let s=saveCard(base(),{id:'c1',name:'Card',account:'a1',limit:50000,closingDay:2,dueDay:5},o);
 s=savePurchase(s,{id:'cp1',cardId:'c1',description:'Compra estornada',category:'Compras',amount:3000,date:'2025-11-01',installments:1},o);
 s=payInvoice(s,s.transactions.find(t=>t.cardInvoiceId).id,'2025-11-06',o);
 s=refundPaidPurchase(s,{id:'rf1',purchaseId:'cp1',installmentNumber:1,mode:'cash',date:'2026-03-10',amount:3000,account:'a1'},o);
 s.transactions.push(
  tx('y25i','income',100000,'2025-06-05'),
  tx('y25e','expense',40000,'2025-06-10','realized',{category:'Moradia'}),
  tx('i1','income',120000,'2026-01-05'),
  tx('e1','expense',50000,'2026-01-10','realized',{category:'Moradia'}),
  tx('e2','expense',15000,'2026-03-05','realized',{category:'Alimentação',reflection:{kind:'need',review:'worth'}}),
  tx('e3','expense',25000,'2026-07-08','realized',{category:'<script>bad</script>',description:'<b>desc</b>'}),
  tx('tr','transfer',90000,'2026-02-01','realized',{destinationAccount:'a2'}),
  tx('pl','expense',80000,'2026-12-28','planned',{category:'Previsto'}),
  tx('rs1','reserve',30000,'2026-01-15','realized',{goal:'g1'}),
  tx('wd1','withdraw',10000,'2026-03-20','realized',{goal:'g1'}),
  tx('rs2','reserve',5000,'2026-07-15','realized',{goal:'g2'})
 );
 const snap=JSON.stringify(s);
 const r=annualRetrospective(s,'2026',o);
 assert.equal(JSON.stringify(s),snap);
 assert.equal(r.hasData,true);
 assert.equal(r.isCurrentYear,true);
 assert.equal(r.isFutureYear,false);
 assert.equal(r.isPartialYear,true);
 assert.equal(r.monthsWithData,3);
 assert.equal(r.monthsWithExpense,3);
 assert.equal(r.missingMonths.length,9);
 assert.ok(!r.missingMonths.includes('2026-01'));
 assert.ok(r.missingMonths.includes('2026-02'));
 assert.equal(r.income,120000);
 assert.equal(r.expense,87000);
 assert.equal(r.result,33000);
 assert.equal(r.averageMonthlyIncome,40000);
 assert.equal(r.averageMonthlyExpense,29000);
 assert.equal(r.reservesIn,35000);
 assert.equal(r.reservesOut,10000);
 assert.equal(r.reservesNet,25000);
 assert.equal(r.reservesByGoal.length,2);
 assert.equal(r.reservesByGoal[0].name,'Emergência');
 assert.equal(r.reservesByGoal[0].reservesNet,20000);
 assert.equal(r.highlights.highestIncomeMonth.month,'2026-01');
 assert.equal(r.highlights.highestExpenseMonth.month,'2026-01');
 assert.equal(r.highlights.lowestExpenseMonth.month,'2026-03');
 assert.equal(r.reflectionSummary.taggedCount,1);
 assert.equal(r.previousYear.year,'2025');
 assert.equal(r.previousYear.hasData,true);
 assert.equal(r.previousYear.monthsWithData,2);
 assert.equal(r.previousYear.income,100000);
 assert.equal(r.previousYear.expense,43000);

 const text=annualReportText(s,'2026',o);
 assert.match(text,/RETROSPECTIVA ANUAL/);
 assert.match(text,/Base observada: 3 de 12 meses/);
 assert.match(text,/Meses sem lançamento não são estimados/);
 assert.match(text,/2026-02: Sem registros/);

 const html=renderInsights(s,'2026-12',o);
 assert.ok(!html.includes('<script>bad</script>'));
 assert.match(html,/&lt;script&gt;bad&lt;\/script&gt;/);
 assert.match(html,/data-section="annual-retrospective"/);
 assert.match(html,/data-action="annual-report"/);
});

test('F: annualRetrospective trata ano futuro, vazio, sem ano anterior e validação',()=>{
 const asOf='2026-12-20',o={asOf};
 const s=base();
 const fut=annualRetrospective(s,'2028',o);
 assert.equal(fut.hasData,false);
 assert.equal(fut.isFutureYear,true);
 assert.equal(fut.isPartialYear,true);
 assert.equal(fut.monthsWithData,0);
 assert.equal(fut.missingMonths.length,12);
 assert.equal(fut.averageMonthlyIncome,null);
 assert.equal(fut.averageMonthlyExpense,null);
 assert.equal(fut.savingRate,null);
 assert.equal(fut.highlights.lowestExpenseMonth,null);
 assert.equal(fut.previousYear.hasData,false);
 assert.throws(()=>annualRetrospective(s,'26',o));
 assert.throws(()=>annualRetrospective(s,'abcd',o));
 const html=renderInsights(s,'2028-05',o);
 assert.match(html,/Nenhum movimento realizado registrado em 2028/);
 assert.ok(!html.includes('data-action="annual-report"'));
});

test('Fase F E2E: Retrospectiva anual em Análises com axe-core, escape XSS e ano vazio',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const html=await withSpreadsheet(await readFile(new URL('../app.html',import.meta.url),'utf8'));
 const state=base();
 state.transactions=[
  tx('y25','income',80000,'2025-05-01'),
  tx('i1','income',100000,'2026-01-05'),
  tx('e1','expense',35000,'2026-01-12','realized',{category:'<b>Moradia</b>'}),
  tx('e2','expense',20000,'2026-04-08','realized',{category:'Alimentação'}),
  tx('rs','reserve',15000,'2026-01-20','realized',{goal:'g1'})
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
  await page.waitForSelector('[data-section="annual-retrospective"]');
  const retroHtml=await page.innerHTML('[data-section="annual-retrospective"]');
  assert.ok(!retroHtml.includes('<b>Moradia</b>'));
  assert.match(retroHtml,/Base observada: 2 de 12 meses/);
  await page.click('[data-section="annual-retrospective"] details > summary');
  assert.match(await page.innerText('[data-section="annual-retrospective"] details'),/Sem registros/);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth);
  assert.equal(overflow,false);
  const violations=await page.evaluate(async()=>{
   const r=await window.axe.run(document,{resultTypes:['violations']});
   return r.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>[v.impact,v.id,v.nodes[0]?.target.join(' ')]);
  });
  assert.deepEqual(violations,[]);
  await page.fill('#month','2024-06');
  await page.dispatchEvent('#month','change');
  await page.waitForSelector('[data-section="annual-retrospective"]');
  assert.match(await page.innerText('[data-section="annual-retrospective"]'),/Nenhum movimento realizado registrado em 2024/);
 }
});
