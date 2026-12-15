// Uso: node scripts/carga-lancamentos.mjs (Node 24). Sem rede ou banco externo.
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {validate} from '../lib/finance-domain.js';
import {createSubscription} from '../lib/finance-subscriptions.js';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {withVercelLogin} from './vercel-login.mjs';
import {openChrome,routeLocal} from './test-chrome.mjs';

const asOf='2026-12-14';
const db=new DatabaseSync(':memory:');
db.exec('CREATE TABLE states (n INTEGER PRIMARY KEY, payload TEXT NOT NULL)');
const initial=createSubscription({schemaVersion:2,accounts:[{id:'a',name:'Conta de teste',initial:5000000}],transactions:[],goals:[]},
 {id:'s',name:'Assinatura de teste',account:'a',category:'Outros',startDate:'2026-12-01',count:1,amount:1500,frequency:'monthly'},{asOf});
for(let i=initial.transactions.length;i<5000;i++){
 const planned=i%5===0;
 initial.transactions.push({id:'t'+i,account:'a',goal:null,description:'Movimento '+i,category:'Outros',type:'income',amount:100,
  date:asOf,status:planned?'planned':'realized',realizedDate:planned?null:asOf});
}
for(const n of [100,200]){
 const goals=Array.from({length:n},(_,i)=>({id:'g'+i,name:'Reserva '+i,reason:'Teste',target:100000,icon:'✈',emergency:false,essentialMonthly:0}));
 const state={...initial,goals};
 if(n===100)validate(state,{asOf});
 // O cenário com 200 é apenas uma leitura sintética de estresse acima do limite do domínio.
 db.prepare('INSERT INTO states VALUES (?,?)').run(n,JSON.stringify({revision:1,data:state}));
}
const html=await withSpreadsheet(withVercelLogin(await readFile(new URL('../app.html',import.meta.url),'utf8')));
let closeBrowser;
const browser=await openChrome({after(fn){closeBrowser=fn},skip(reason){throw Error(reason)}});
try{
 for(const n of [100,200]){
  const page=await browser.newPage({viewport:{width:1280,height:800},serviceWorkers:'block',reducedMotion:'reduce'});
  try{
   page.setDefaultTimeout(60000);
   await page.clock.setFixedTime(new Date('2026-12-14T15:00:00Z'));
   const errors=[];
   page.on('pageerror',err=>errors.push(err.message));
   await routeLocal(page,'http://localhost',route=>{
    const req=route.request();
    if(req.method()!=='GET')return route.abort();
    if(req.url()==='http://localhost/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
    if(req.url()==='http://localhost/api/state')return route.fulfill({body:db.prepare('SELECT payload FROM states WHERE n=?').get(n).payload,contentType:'application/json'});
    return route.abort();
   });
   await page.goto('http://localhost/');
   await page.waitForSelector('#view[aria-busy=false] .cards');
   const metrics={reservas:n,lancamentos:5000};
   // Mede a interação já carregada, do clique até dois frames do Chrome.
   const measure=locator=>locator.evaluate(el=>new Promise(resolve=>{
    const start=performance.now();
    el.click();
    requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(Math.round(performance.now()-start))));
   }));
   await page.click('#desktopNav [data-page=accounts]');
   metrics.inicio=await measure(page.locator('#desktopNav [data-page=overview]'));
   await page.waitForSelector('#view .cards');
   metrics.extrato=await measure(page.locator('#desktopNav [data-page=transactions]'));
   assert.equal(await page.locator('#results tbody tr').count(),5000);
   await page.click('#statusFilter + .ui-select');
   metrics.filtro=await measure(page.locator('.ui-list [role=option]').filter({hasText:'Previstos'}));
   assert.equal(await page.inputValue('#statusFilter'),'planned');
   assert.equal(await page.locator('#results tbody tr').count(),initial.transactions.filter(t=>t.status==='planned').length);
   metrics.agendas=await measure(page.locator('#desktopNav [data-page=subscriptions]'));
   if(n===200&&errors.length===1&&/Limite de registros/.test(errors[0])){
    metrics.agendas='Não renderizada: '+errors.shift();
   }else{
    assert.deepEqual(errors,[]);
    await page.waitForSelector('[data-agenda=s]');
   }
   assert.deepEqual(errors,[]);
   console.log('Chrome 1280x800, ms',metrics);
  }finally{await page.close()}
 }
}finally{db.close();await closeBrowser()}
