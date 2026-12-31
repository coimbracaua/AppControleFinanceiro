import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {buildMobilePreviewHtml} from './build-mobile-preview.mjs';
import {withVercelLogin} from './vercel-login.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {openChrome,routeLocal} from './test-chrome.mjs';

const execFileAsync=promisify(execFile);

function buildSeed(){
 return {
  schemaVersion:2,
  accounts:[{id:'acc-1',name:'Conta Principal',initial:450000}],
  goals:[{id:'g-1',name:'Reserva',reason:'Segurança',target:1000000,deadline:'2027-12-31',icon:'♡',emergency:true,essentialMonthly:200000}],
  transactions:[
   {id:'t-1',type:'income',status:'realized',account:'acc-1',category:'Salário',description:'Salário mensal',amount:500000,date:'2026-12-05',realizedDate:'2026-12-05'},
   {id:'t-2',type:'expense',status:'realized',account:'acc-1',category:'Moradia',description:'Aluguel',amount:150000,date:'2026-12-10',realizedDate:'2026-12-10'}
  ],
  budgets:[],
  wishes:[],
  monthlyPlans:[],
  categoryRules:[]
 };
}

test('Simulador mobile contém os 4 presets e é gerado apenas em Preview',async()=>{
 const html=buildMobilePreviewHtml();
 for(const preset of ['360x800','375x812','390x844','412x915']){
  assert.ok(html.includes(`data-preset="${preset}"`),`Preset ausente: ${preset}`);
 }
 assert.ok(html.includes('id="toggleKeyboard"'));
 assert.ok(html.includes('id="toggleFit"'));
 assert.ok(html.includes('id="phoneFrame"'));
 assert.ok(html.includes('Dados isolados de produção'));

 const baseEnv={...process.env};
 delete baseEnv.VERCEL_ENV;
 delete baseEnv.MOBILE_PREVIEW;

 await execFileAsync(process.execPath,['scripts/build-vercel.mjs'],{env:{...baseEnv,VERCEL_ENV:'preview'}});
 assert.equal(existsSync('public/mobile.html'),true,'public/mobile.html deve existir em VERCEL_ENV=preview');

 await execFileAsync(process.execPath,['scripts/build-vercel.mjs'],{env:{...baseEnv,VERCEL_ENV:'production'}});
 assert.equal(existsSync('public/mobile.html'),false,'public/mobile.html não deve existir em VERCEL_ENV=production');

 await execFileAsync(process.execPath,['scripts/build-vercel.mjs'],{env:{...baseEnv,MOBILE_PREVIEW:'1'}});
 assert.equal(existsSync('public/mobile.html'),true,'public/mobile.html deve existir com MOBILE_PREVIEW=1');

 await execFileAsync(process.execPath,['scripts/build-vercel.mjs'],{env:baseEnv});
 assert.equal(existsSync('public/mobile.html'),false,'public/mobile.html não deve existir no build padrão');
});

test('Simulador mobile /mobile.html funciona sob os headers reais de vercel.json (CSP e X-Frame-Options: DENY)',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
 const vercelHeaders=Object.fromEntries(config.headers.find(r=>r.source==='/(.*)').headers.map(h=>[h.key,h.value]));
 const mobileHtml=buildMobilePreviewHtml();
 const appHtml=await withSpreadsheet(withVercelLogin(await readFile(new URL('../app.html',import.meta.url),'utf8')));

 const page=await browser.newPage({viewport:{width:1280,height:900},colorScheme:'dark',serviceWorkers:'block'});
 t.after(()=>page.close());
 page.setDefaultTimeout(7000);

 const errors=[];
 page.on('pageerror',e=>errors.push('pageerror: '+e.message));
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('401 (Unauthorized)'))errors.push('console: '+m.text())});

 let data=buildSeed();
 let revision=1;
 let loggedIn=false;
 const seenOrigins=[];

 await routeLocal(page,'http://localhost',route=>{
  const req=route.request();
  const p=new URL(req.url()).pathname;
  if(p==='/mobile.html')return route.fulfill({headers:vercelHeaders,contentType:'text/html;charset=utf-8',body:mobileHtml});
  if(p==='/')return route.fulfill({headers:vercelHeaders,contentType:'text/html;charset=utf-8',body:appHtml});
  if(p==='/api/auth'&&req.method()==='GET'){
   return route.fulfill({headers:vercelHeaders,json:{configured:true}});
  }
  if(p==='/api/auth'&&req.method()==='POST'){
   seenOrigins.push({route:'POST /api/auth',origin:req.headers()['origin']||null});
   loggedIn=true;
   return route.fulfill({headers:vercelHeaders,json:{ok:true}});
  }
  if(p==='/api/state'&&req.method()==='GET'){
   if(!loggedIn)return route.fulfill({headers:vercelHeaders,status:401,json:{error:'Faça login.'}});
   return route.fulfill({headers:vercelHeaders,json:{revision,data,importSnapshot:null}});
  }
  if(p==='/api/state'&&req.method()==='PUT'){
   seenOrigins.push({route:'PUT /api/state',origin:req.headers()['origin']||null});
   const body=JSON.parse(req.postData());
   data=body.data;
   revision=body.revision+1;
   return route.fulfill({headers:vercelHeaders,json:{revision,importSnapshot:null}});
  }
  if(p==='/api/client-error'){
   return route.fulfill({headers:vercelHeaders,status:204,body:''});
  }
  return route.abort();
 });

 await page.goto('http://localhost/mobile.html');
 const frame=page.frameLocator('#phoneFrame');

 // Login mobile dentro do iframe srcdoc
 await frame.locator('#loginForm').waitFor({state:'visible'});
 const initialWidth=await frame.locator('body').evaluate(()=>window.innerWidth);
 assert.equal(initialWidth,390,'Largura inicial do iframe deve ser 390px');
 await frame.locator('#password').fill('senha-segura-123');
 await frame.locator('#loginButton').click();

 // Visão geral mobile desbloqueada
 await frame.locator('#view[aria-busy="false"]').waitFor({state:'visible'});
 assert.equal(await frame.locator('.bottom-nav button').count(),5);
 const empAtTop=await frame.locator('#view').evaluate(()=>{
  const cards=[...document.querySelectorAll('#view .card')].map(c=>c.getBoundingClientRect());
  const firstTop=Math.min(...cards.map(r=>r.top));
  const empTop=document.querySelector('#view .card.emphasis')?.getBoundingClientRect().top;
  return Math.round(empTop)===Math.round(firstTop);
 });
 assert.equal(empAtTop,true,'Disponível para usar deve ficar no topo em modo mobile');

 // Troca de preset para 360x800 sem recarregar o iframe
 await frame.locator('body').evaluate(()=>{window.__keepAlive=true});
 await page.click('button[data-preset="360x800"]');
 const afterPreset=await frame.locator('body').evaluate(()=>({w:window.innerWidth,kept:window.__keepAlive===true}));
 assert.equal(afterPreset.w,360,'Preset deve alterar largura interna para 360px');
 assert.equal(afterPreset.kept,true,'Trocar preset não deve recarregar o iframe');

 // Abre modal como bottom sheet e salva despesa (PUT /api/state com Origin correto)
 await frame.locator('.bottom-nav .quick-add').click();
 await frame.locator('#modal[open]').waitFor({state:'visible'});
 const sheetWidth=await frame.locator('#modal').evaluate(el=>Math.round(el.getBoundingClientRect().width));
 assert.equal(sheetWidth,360,'Bottom sheet deve ocupar toda a largura de 360px');

 // Toggle Teclado -> altura interna 430px e #save visível
 await page.click('#toggleKeyboard');
 const kbState=await frame.locator('#save').evaluate(el=>{
  const r=el.getBoundingClientRect();
  return {h:window.innerHeight,visible:r.bottom<=431&&r.top>=0};
 });
 assert.equal(kbState.h,430,'Toggle Teclado deve ajustar altura interna para 430px');
 assert.equal(kbState.visible,true,'Botão Salvar deve permanecer visível com teclado aberto');
 await page.click('#toggleKeyboard');

 await frame.locator('#fields input[name="description"]').fill('Cafe simulador');
 await frame.locator('#fields input[name="amount"]').fill('12.50');
 await frame.locator('#fields input[name="date"]').fill('2026-12-18');
 await frame.locator('#save').click();
 await frame.locator('#modal').waitFor({state:'hidden'});
 assert.match(await frame.locator('#toast').textContent(),/registrada/);

 assert.deepEqual(seenOrigins,[
  {route:'POST /api/auth',origin:'http://localhost'},
  {route:'PUT /api/state',origin:'http://localhost'}
 ]);
 assert.equal(data.transactions.some(t=>t.description==='Cafe simulador'),true);
 assert.deepEqual(errors,[],`Erros inesperados no console/CSP: ${errors.join(' | ')}`);
});
