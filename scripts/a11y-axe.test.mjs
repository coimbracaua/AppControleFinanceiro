import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {withVercelLogin} from './vercel-login.mjs';
import {createSubscription} from '../lib/finance-subscriptions.js';

test('Acessibilidade com axe no Chrome',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const html=await withSpreadsheet(withVercelLogin(await readFile(new URL('../app.html',import.meta.url),'utf8')));
 const data=createSubscription({schemaVersion:2,accounts:[{id:'a',name:'Conta teste',initial:500000}],transactions:[],goals:[]},
  {id:'s',name:'Exemplo',account:'a',category:'Outros',startDate:'2026-12-01',count:3,amount:1000,frequency:'monthly'},{asOf:'2026-12-14'});
 const issues=[];
 for(const width of [360,1280]){
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:800},colorScheme:width===360?'light':'dark',reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date('2026-12-14T15:00:00Z'));
  page.setDefaultTimeout(6000);
  await page.addInitScript({path:createRequire(import.meta.url).resolve('axe-core/axe.min.js')});
  let logged=false;
  await routeLocal(page,'http://localhost',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(path==='/api/auth')return route.fulfill({json:{configured:true}});
   if(path==='/api/state')return route.fulfill({status:logged?200:401,json:logged?{revision:1,data}:{}});
   return route.abort();
  });
  const scan=async name=>{
   const findings=await page.evaluate(async()=>{
    const result=await window.axe.run(document,{resultTypes:['violations']});
    return result.violations.map(v=>[v.impact,v.id,v.nodes.length,v.nodes[0].target.join(' ')]);
   });
   for(const [impact,id,count,target] of findings){
    const line=[width,name,impact,id,count,target].join(' ');
    console.log('axe',line);
    if(['serious','critical'].includes(impact))issues.push(line);
   }
  };
  const go=async name=>{
   if(width===360)await page.click('.bottom-nav [data-page=more]');
   await page.click((width===360?'#view':'#desktopNav')+' [data-page='+name+']');
  };
  await page.goto('http://localhost/');
  await page.waitForSelector('#loginButton');
  await scan('Login');
  logged=true;
  await page.reload();
  await page.waitForSelector('#view[aria-busy=false]');
  await scan('Início');
  await go('transactions');
  await scan('Lançamentos');
  await page.click(width===360?'.quick-add':'#newTx');
  await page.waitForSelector('#modal[open]');
  await scan('Lançamento');
  await page.click('#fields [name=type] + .ui-select');
  await page.waitForSelector('.ui-list');
  await scan('Seletor');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await go('subscriptions');
  await scan('Agendas');
  await go('settings');
  await scan('Ajustes');
  await page.close();
 }
 assert.deepEqual(issues,[]);
});
