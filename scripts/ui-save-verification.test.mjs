import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {openChrome,routeLocal} from './test-chrome.mjs';

const origin='http://127.0.0.1';
const html=await withSpreadsheet(await readFile(new URL('../app.html',import.meta.url),'utf8'));
const today='2026-12-17',draft='Movimento fictício';
const base=()=>({schemaVersion:2,accounts:[{id:'a',name:'Conta fictícia',initial:100000}],goals:[],transactions:[]});
const other={id:'outro',type:'income',amount:1000,description:'Outra aba',category:'Outros',status:'realized',date:today,realizedDate:today,account:'a',goal:null};
const byReverseKeys=value=>Array.isArray(value)?value.map(byReverseKeys):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).reverse().map(k=>[k,byReverseKeys(value[k])])):value;
test('Resposta de gravação perdida não autoriza duplicar nem perder o rascunho',async t=>{
 const browser=await openChrome(t);if(!browser)return;
 for(const scenario of ['offline antes de enviar','chegou ao servidor','não chegou ao servidor','consulta falha e depois recupera','revisão mudou em outra aba','outro salvamento vence após a verificação','resposta 200 truncada','envio normal'])await t.test(scenario,async t=>{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'reduce'});
  t.after(()=>page.close());page.setDefaultTimeout(3600);
  await page.clock.setFixedTime(new Date(today+'T15:00:00Z'));
  let revision=1,data=base(),writes=0,readFailure=false,first;
  const sent=[];
  await routeLocal(page,origin,r=>{
   const path=new URL(r.request().url()).pathname;
   if(path==='/')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(path!=='/api/state')return r.fulfill({status:404});
   if(r.request().method()==='GET')return readFailure?r.fulfill({status:503,json:{error:'Pausa de teste'}}):r.fulfill({json:{data:byReverseKeys(data),revision}});
   const payload=r.request().postDataJSON();sent.push(payload);writes++;
   if(writes===1&&scenario!=='envio normal'&&scenario!=='offline antes de enviar'){
    first=payload;
    if(scenario==='chegou ao servidor'||scenario==='resposta 200 truncada'){data=payload.data;revision++}
    if(scenario==='resposta 200 truncada')return r.fulfill({status:200,contentType:'application/json',body:'{"revi'});
    return r.abort();
   }
   if(payload.revision!==revision)return r.fulfill({status:409,json:{error:'revisão divergente'}});
   data=payload.data;revision++;return r.fulfill({json:{revision}});
  });
  const $=s=>page.locator(s),verify=$('.save-verification button');
  await page.goto(origin);await $('#view[aria-busy=false]').waitFor();
  await $('.quick-add').tap();
  await $('#fields [name=description]').fill(draft);
  await $('#fields [name=amount]').fill('12.34');
  if(scenario==='offline antes de enviar'){
   await page.context().setOffline(true);await $('#save:disabled').waitFor();
   assert.match(await $('#formConnection').innerText(),/Sem conexão/);
   assert.equal(await $('.save-verification').count(),0);
   assert.equal(writes,0);
   assert.equal(await $('#fields [name=description]').inputValue(),draft);
   await page.context().setOffline(false);await $('#save:enabled').waitFor();
  }
  await $('#save').tap();
  if(scenario==='envio normal'||scenario==='offline antes de enviar'){
   await $('#modal').waitFor({state:'hidden'});
   assert.equal(writes,1);
   assert.equal(data.transactions.filter(r=>r.description===draft).length,1);
   assert.equal(await $('.save-verification').count(),0);
   return;
  }
  await verify.waitFor();
  assert.match(await $('#modal .save-verification').innerText(),/podem já ter sido gravados/);
  assert.equal(await $('#fields [name=description]').inputValue(),draft);
  assert.ok(await $('#save').isDisabled());assert.equal(writes,1);
  if(scenario==='consulta falha e depois recupera'){
   readFailure=true;await verify.tap();
   await page.getByText(/Ainda não foi possível consultar/).waitFor();
   assert.equal(await $('#fields [name=description]').inputValue(),draft);
   assert.ok(await $('#save').isDisabled());assert.equal(writes,1);
   readFailure=false;
  }
  if(scenario==='revisão mudou em outra aba'){data.transactions.push(other);revision++}
  await verify.tap();
  if(scenario==='chegou ao servidor'||scenario==='resposta 200 truncada'){
   await $('#modal').waitFor({state:'hidden'});assert.match(await $('#toast').innerText(),/Salvamento confirmado/);
   await page.reload();await $('#view[aria-busy=false]').waitFor();
   await $('.bottom-nav [data-page=more]').tap();await $('#view [data-page=transactions]').tap();
   assert.equal(await $('#results tbody tr').filter({hasText:draft}).count(),1);
   assert.equal(writes,1);
   return;
  }
  if(scenario==='revisão mudou em outra aba'){
   await page.getByRole('button',{name:'Recarregar para conferir'}).waitFor();
   assert.equal(await $('#fields [name=description]').inputValue(),draft);
   assert.ok(await $('#save').isDisabled());assert.equal(data.transactions[0].description,'Outra aba');assert.equal(writes,1);
   await Promise.all([page.waitForEvent('framenavigated'),verify.tap()]);
   await $('#view[aria-busy=false]').waitFor();
   assert.ok(!await $('#modal').isVisible());
   assert.equal(writes,1);return;
  }
  await $('#save:enabled').waitFor();
  assert.match(await $('#formError').innerText(),/ainda não apareceu/);
  assert.equal(await $('#fields [name=description]').inputValue(),draft);
  assert.equal(writes,1);
  if(scenario==='outro salvamento vence após a verificação'){data=first.data;revision++}
  await $('#save').tap();
  if(scenario==='outro salvamento vence após a verificação'){
   await $('#confirmDialog[open]').waitFor();await $('#confirmNo').tap();
   await page.getByText(/Alterações não salvas/).waitFor();
   assert.equal(sent[0].revision,sent[1].revision);
   assert.equal(await $('#fields [name=description]').inputValue(),draft);
  }else await $('#modal').waitFor({state:'hidden'});
  assert.equal(writes,2);assert.equal(data.transactions.filter(r=>r.description===draft).length,1);
 });
});
