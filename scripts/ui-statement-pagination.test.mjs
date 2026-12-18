import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {withVercelLogin} from './vercel-login.mjs';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {parseCSV} from '../lib/spreadsheet.js';

const origin='http://localhost';
const pageSize=25;
const dateOf=t=>t.status==='realized'?t.realizedDate:t.date;
const descending=(a,b)=>dateOf(b).localeCompare(dateOf(a));
const marked=(month='12',qty=51)=>Array.from({length:qty},(_,i)=>{
 const planned=i%3===2,date='2026-'+month+'-'+String(i%16+1).padStart(2,'0');
 return {id:month+'-'+i,description:(i%2?'Café':'Feira')+' Nº '+i,account:'a',category:i%2?'Alimentação':'Mercado',
  type:i%2?'income':'expense',amount:100+i,status:planned?'planned':'realized',
  date:month==='12'&&i===0?'2026-11-05':date,realizedDate:planned?null:date,goal:null};
});
const raw=await readFile(new URL('../app.html',import.meta.url),'utf8');
const html=await withSpreadsheet(withVercelLogin(raw));
async function start(t,browser,mobile,transactions){
 let revision=1;
 let data={schemaVersion:2,accounts:[{id:'a',name:'Conta teste',initial:9000000}],goals:[],transactions};
 const page=await browser.newPage({viewport:{width:mobile?390:1280,height:844},hasTouch:mobile,isMobile:mobile,
  locale:'pt-BR',timezoneId:'America/Sao_Paulo',acceptDownloads:true,serviceWorkers:'block'});
 t.after(()=>page.close());page.setDefaultTimeout(5000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 t.after(()=>assert.deepEqual(errors,[]));
 await page.clock.setFixedTime(new Date('2026-12-20T15:00:00Z'));
 await routeLocal(page,origin,route=>{
  const request=route.request(), path=new URL(request.url()).pathname;
  if(path==='/')return route.fulfill({contentType:'text/html;charset=utf-8',body:html});
  if(path==='/api/state'){
   if(request.method()==='PUT'){
    const attempt=request.postDataJSON();
    assert.equal(attempt.revision,revision);
    data=attempt.data;revision++;
   }
   return route.fulfill({json:{revision,data}});
  }
  return route.fulfill({status:404,body:''});
 });
 const $=selector=>page.locator(selector);
 await page.goto(origin);
 await $('#view[aria-busy=false] .cards').waitFor();
 if(mobile)await $('.bottom-nav [data-page="more"]').tap();
 await $((mobile?'#view':'#desktopNav')+' [data-page="transactions"]').click();
 return {page,$,snapshot:()=>({revision,data}),tap:el=>mobile?el.tap():el.click()};
}
async function assertPage($,transactions,index){
 const rows=[...transactions].sort(descending);
 assert.deepEqual(await $('#results [data-edit-tx]').evaluateAll(nodes=>nodes.map(node=>node.dataset.editTx)),
  rows.slice(index*pageSize,(index+1)*pageSize).map(t=>t.id));
 const status=await $('#statementStatus').innerText();
 if(rows.length>pageSize)assert.ok(status.endsWith('Página '+(index+1)+' de '+Math.ceil(rows.length/pageSize)),status);
 if(rows.length<=pageSize)assert.equal(await $('.statement-pager').count(),0);
}

test('Extrato paginado mantém ordem, foco, filtros, mês e ações em desktop e mobile',async t=>{
 const browser=await openChrome(t);if(!browser)return;
 for(const mobile of [false,true])await t.test(mobile?'390 px, toque':'1280 px, mouse e teclado',async t=>{
  const december=marked(), november=marked('11',27);
  const {page,$,snapshot,tap}=await start(t,browser,mobile,[...december,...november]);
  const next=$('[data-statement-step="1"]'),prev=$('[data-statement-step="-1"]');
  await assertPage($,december,0);
  assert.ok(await prev.first().isDisabled());assert.ok(await next.first().isEnabled());
  assert.ok((await next.first().boundingBox()).height>=44);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(mobile)await next.last().tap();else await next.first().press('Enter');
  await assertPage($,december,1);
  assert.ok(await next.first().evaluate(el=>el===document.activeElement),'foco volta ao controle do topo');
  await tap(next.first());
  await assertPage($,december,2);
  assert.ok(await next.first().isDisabled());
  assert.ok(await $('#statementStatus').evaluate(el=>el===document.activeElement),'avançar ao limite anuncia o resultado');
  assert.match(await $('#statementStatus').innerText(),/^51 a 51 de 51 lançamentos/);

  const search=$('#search'), choose=async (id,value)=>{
   await $(id).evaluate((select,v)=>{select.value=v;select.dispatchEvent(new Event('change',{bubbles:true}));},value);
  };
  await search.fill('mErCaDo');
  await assertPage($,december.filter(t=>t.category==='Mercado'),0);
  assert.ok(await search.evaluate(el=>el===document.activeElement),'a digitação não perde o foco');
  await tap(next.first());
  await assertPage($,december.filter(t=>t.category==='Mercado'),1);
  await choose('#statusFilter','realized');
  await assertPage($,december.filter(t=>t.category==='Mercado'&&t.status==='realized'),0);
  await choose('#typeFilter','income');
  assert.match(await $('#results').innerText(),/Nenhum lançamento encontrado/);
  await tap($('[data-action="clear-filters"]'));
  assert.ok(await search.evaluate(el=>el===document.activeElement));
  assert.equal(await $('#typeFilter').inputValue(),'all');
  assert.equal(await $('#statusFilter').inputValue(),'all');
  assert.match(await $('#typeFilter + .ui-select').innerText(),/Todos os tipos/);
  await assertPage($,december,0);

  await tap(next.first());
  await $('#month').fill('2026-11');
  await assertPage($,november,0);
  await tap(next.first());
  await $('#month').fill('2026-12');
  await assertPage($,december,0);
  await tap(next.first());await tap(next.first());

  const last=[...december].sort(descending).at(-1);
  const edit=$('[data-edit-tx="'+last.id+'"]'), copy=$('[data-copy-tx="'+last.id+'"]');
  await tap(edit);
  await $('#fields [name="description"]').fill('Exemplo editado');
  await tap($('#save'));
  await $('#modal[open]').waitFor({state:'hidden'});
  assert.equal(snapshot().revision,2);
  await page.waitForFunction(id=>document.activeElement?.dataset.editTx===id,last.id);
  const edited=snapshot().data.transactions.find(row=>row.id===last.id);
  assert.equal(edited.description,'Exemplo editado');
  await tap(copy);
  assert.equal(await $('#fields [name="description"]').inputValue(),'Exemplo editado');
  await tap($('#cancel'));
  await page.waitForFunction(id=>document.activeElement?.dataset.copyTx===id,last.id);

  await tap($('[data-delete-tx="'+last.id+'"]'));
  await tap($('#confirmYes'));
  await page.waitForFunction(()=>document.querySelector('#statementStatus').textContent.includes('Página 2 de 2'));
  assert.equal(snapshot().revision,3);
  await assertPage($,snapshot().data.transactions.filter(x=>dateOf(x).startsWith('2026-12')),1);
  await tap($('#undoTx'));
  await page.waitForFunction(id=>document.activeElement?.dataset.editTx===id,last.id);
  assert.equal(snapshot().revision,4);
  await assertPage($,snapshot().data.transactions.filter(x=>dateOf(x).startsWith('2026-12')),2);

  await tap(copy);
  await $('#fields [name="description"]').fill('Cópia salva');
  await tap($('#save'));
  await $('#modal[open]').waitFor({state:'hidden'});
  assert.equal(snapshot().revision,5);
  assert.equal(snapshot().data.transactions.filter(tx=>tx.description==='Cópia salva').length,1);
  assert.equal(await $('#results tbody tr').count(),2);
  // Uma edição de data pode mover a linha a outra página sem perder o foco.
  await tap(edit);
  const dateField=$('#fields [name="date"]');
  await dateField.fill('2026-12-20');
  if(edited.status==='realized')await $('#fields [name="realizedDate"]').fill('2026-12-20');
  await tap($('#save'));
  await page.waitForFunction(id=>document.activeElement?.dataset.editTx===id,last.id);
  assert.equal(snapshot().revision,6);
  await assertPage($,snapshot().data.transactions.filter(x=>dateOf(x).startsWith('2026-12')),0);
 });
});

test('Extrato volumoso exporta o filtro completo e imprime todo o mês, mesmo na segunda página',async t=>{
 const browser=await openChrome(t);if(!browser)return;
 const december=marked('12',3000),november=marked('11',35);
 const {page,$}=await start(t,browser,true,[...december,...november]);
 await $('#search').fill('cAfÉ');
 await $('#statusFilter').evaluate(el=>{el.value='realized';el.dispatchEvent(new Event('change',{bubbles:true}));});
 const matching=december.filter(tx=>tx.description.startsWith('Café')&&tx.status==='realized');
 await $('[data-statement-step="1"]').first().tap();
 await assertPage($,matching,1);
 assert.match(await $('#statementStatus').innerText(),/^26 a 50 de 1[.]000 lançamentos/);
 const event=page.waitForEvent('download');
 await $('[data-action="csv"]').tap();
 const download=await event;
 assert.equal(download.suggestedFilename(),'bolso-extrato-2026-12.csv');
 const chunks=[];for await(const chunk of await download.createReadStream())chunks.push(chunk);
 const all=parseCSV(Buffer.concat(chunks).toString('utf8'));
 assert.equal(all.length,matching.length+1);
 assert.deepEqual(all.slice(1).map(row=>row[1]),matching.sort((a,b)=>a.date.localeCompare(b.date)).map(tx=>tx.description));
 assert.equal(await $('#results tbody tr').count(),pageSize);
 await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));
 assert.equal(await $('#printReport p').count(),december.length+1);
 await page.evaluate(()=>dispatchEvent(new Event('afterprint')));
 assert.equal(await $('#printReport').count(),0);
 assert.equal(await $('#results tbody tr').count(),pageSize);
});
