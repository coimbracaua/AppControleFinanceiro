import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {openChrome,routeLocal} from './test-chrome.mjs';

test('Chrome: cadastro, acesso recusado e recuperação de falha no login da Vercel',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 // Gera a mesma página usada pela Vercel, inclusive em um checkout sem public/.
 await import('./build-vercel.mjs');
 const config=JSON.parse(await readFile('vercel.json','utf8'));
 const csp=config.headers.flatMap(rule=>rule.headers).find(h=>h.key.toLowerCase()==='content-security-policy');
 const server=createServer(async(req,res)=>{
  const path=req.url==='/'?'/index.html':req.url;
  if(!/^\/(index\.html|install-[\w-]+\.js)$/.test(path))return res.writeHead(404).end();
  try{
   const body=await readFile('public'+path);
   res.writeHead(200,{'Content-Security-Policy':csp.value,'Content-Type':path.endsWith('.js')?'text/javascript':'text/html; charset=utf-8'}).end(body);
  }catch{res.writeHead(404).end()}
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>server.close());
 const origin='http://127.0.0.1:'+server.address().port;
 const page=await browser.newPage({viewport:{width:360,height:800},colorScheme:'dark',serviceWorkers:'block'});
 page.setDefaultTimeout(6000);
 let configured=false,authorized=false,failure='',attempts=0;
 const password='x'.repeat(12);
 await routeLocal(page,origin,route=>route.continue());
 await page.route(origin+'/api/auth',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:{configured}});
  attempts++;
  const body=route.request().postDataJSON();
  if(body.mode!==(configured?'login':'setup')||body.password!==password)
   return route.fulfill({status:401,json:{error:'Senha incorreta.'}});
  configured=authorized=true;
  return route.fulfill({json:{ok:true}});
 });
 await page.route(origin+'/api/state',route=>{
  if(failure==='network')return route.abort();
  if(failure==='server')return route.fulfill({status:503,json:{error:'Indisponível'}});
  if(!authorized)return route.fulfill({status:401,json:{}});
  return route.fulfill({json:{revision:1,data:{schemaVersion:2,transactions:[],accounts:[],goals:[]}}});
 });
 await page.goto(origin);
 const hint=page.locator('#passwordStrength');
 await hint.waitFor({state:'visible'});
 assert.equal(await hint.getAttribute('aria-live'),'polite');
 assert.match(await page.getAttribute('#password','aria-describedby'),/\bpasswordStrength\b/);
 assert.match(await hint.innerText(),/0 de 12.*minúsculas.*maiúsculas.*números.*símbolos/);
 await page.fill('#password','aA1');
 assert.match(await hint.innerText(),/3 de 12.*símbolos/);
 assert.doesNotMatch(await hint.innerText(),/minúsculas|maiúsculas|números/);
 await page.fill('#password','aA1!');
 assert.match(await hint.innerText(),/4 de 12.*Boa variedade/);
 await page.fill('#password',password);
 assert.match(await hint.innerText(),/Comprimento suficiente.*12 caracteres.*maiúsculas/);
 assert.ok(await page.locator('#password').evaluate(input=>input.validity.valid));
 for(const id of ['password','confirmPassword']){
  const button=page.locator('[aria-controls="'+id+'"]');
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'),'true');
  assert.equal(await page.getAttribute('#'+id,'type'),'text');
  await button.click();
  assert.equal(await page.getAttribute('#'+id,'type'),'password');
 }
 await page.fill('#confirmPassword',password+'y');
 await page.click('#loginButton');
 assert.equal(await page.innerText('#loginError'),'As senhas não coincidem.');
 assert.equal(attempts,0);
 await page.fill('#confirmPassword',password);
 await page.click('#loginButton');
 await page.waitForSelector('#mainContent',{state:'visible'});
 assert.equal(await page.locator('#loginForm').count(),0);
 assert.equal(await page.locator('body.locked').count(),0);
 for(const colorScheme of ['light','dark']){
  await t.test('360px sem corte no tema e no Calendário — '+colorScheme,async()=>{
   await page.emulateMedia({colorScheme});
   await page.reload();
   await page.waitForSelector('#themeControl + .ui-select');
   const metrics=await page.evaluate(async()=>{
    await document.fonts.ready;
    const root=document.documentElement;
    const select=document.querySelector('#themeControl');
    const control=select.nextElementSibling;
    const naturalWidth=control.scrollWidth;
    const calendar=document.querySelector('.bottom-nav [data-page="planning"]');
    const button=calendar.getBoundingClientRect();
    const label=calendar.lastElementChild.getBoundingClientRect();
    return {
     theme:root.dataset.theme,scroll:root.scrollWidth,width:root.clientWidth,
     selected:select.selectedOptions[0].text,font:parseFloat(getComputedStyle(control).fontSize),
     naturalWidth,actualWidth:control.clientWidth,
     height:button.height,margin:Math.min(label.left-button.left,button.right-label.right)
    };
   });
   assert.equal(metrics.theme,colorScheme);
   assert.equal(metrics.scroll,metrics.width);
   assert.equal(metrics.selected,'Tema do sistema');
   assert.ok(metrics.font>=12);
   assert.ok(metrics.actualWidth>=metrics.naturalWidth,JSON.stringify(metrics));
   assert.ok(metrics.height>=44&&metrics.margin>0,JSON.stringify(metrics));
  });
 }
 authorized=false;
 await page.reload();
 await page.fill('#password',password+'y');
 assert.equal(await hint.count(),0);
 assert.doesNotMatch(await page.getAttribute('#password','aria-describedby')||'',/passwordStrength/);
 await page.click('#loginButton');
 await page.waitForSelector('#loginError:not(:empty)');
 assert.equal(await page.innerText('#loginError'),'Senha incorreta.');
 assert.equal(await page.locator('body.locked').count(),1);
 assert.equal(await page.isVisible('#mainContent'),false);
 for(failure of ['server','network']){
  await page.reload();
  await page.waitForSelector('#retryLogin');
  assert.equal(await page.innerText('#retryLogin'),'Tentar novamente');
  assert.equal(await page.innerText('#accessContent [role=alert]'),failure==='network'
   ?'Sem conexão. Seus lançamentos precisam de internet para salvar.':'Não foi possível conectar ao Bolso.');
  failure='';
  await page.click('#retryLogin');
  await page.waitForSelector('#loginForm');
 }
});

test('Login aguarda Retry-After na quinta falha no celular e desktop',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 await import('./build-vercel.mjs');
 const html=await readFile('public/index.html','utf8');
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:800},serviceWorkers:'block'});
  await page.clock.install();
  page.setDefaultTimeout(6000);
  let failures=0;
  await routeLocal(page,'http://localhost',route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html;charset=utf-8',body:html});
   if(path==='/api/state')return route.fulfill({status:401,json:{}});
   if(path!=='/api/auth')return route.abort();
   if(req.method()==='GET')return route.fulfill({json:{configured:true}});
   return ++failures<5?route.fulfill({status:401,json:{error:'Senha incorreta.'}}):
    route.fulfill({status:429,headers:{'Retry-After':'60'},json:{error:'Muitas tentativas.'}});
  });
  await page.goto('http://localhost/');
  await page.fill('#password','senha sintética');
  for(let n=1;n<=5;n++){
   await page.click('#loginButton');
   await page.waitForSelector('#loginError:not(:empty)');
   assert.equal(failures,n);
   assert.equal(await page.innerText('#loginError'),n===5?'Muitas tentativas. Tente de novo em 1 minuto.':'Senha incorreta.');
  }
  assert.ok(await page.isDisabled('#loginButton'));
  if(process.env.BOLSO_LOCK_SHOTS)await page.screenshot({path:process.env.BOLSO_LOCK_SHOTS+'/'+width+'.png',mask:[page.locator('#password')]});
  await page.clock.fastForward(61000);
  assert.ok(await page.isEnabled('#loginButton'));
  await page.close();
 }
});

import {createApp} from '../lib/vercel-core.js';
import {randomUUID} from 'node:crypto';

test('Chrome e API local: bloqueio, login e revogação da cópia da sessão nos dois temas',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 await import('./build-vercel.mjs');
 const html=await readFile('public/index.html','utf8');
 const host='localhost',origin='https://'+host;
 for(const width of [360,1280])for(const colorScheme of ['light','dark']){
  const page=await browser.newPage({viewport:{width,height:800},colorScheme,serviceWorkers:'block'});
  page.setDefaultTimeout(8000);
  await page.clock.install();
  const docs=new Map(),password=randomUUID();
  let now=Date.now();
  const app=createApp({
   read:async key=>docs.get(key),
   write:async(key,value)=>docs.set(key,{value,etag:randomUUID()}),
   conflict:()=>false
  },{setupHost:host,now:()=>now});
  async function api(route,method,body,headers={}){
   const res={headers:{},setHeader(k,v){this.headers[k]=v},end(data){this.body=data}};
   await app({method,body,headers:{host,origin,...headers}},res,route);
   return {status:res.statusCode,headers:res.headers,body:res.body};
  }
  const shot=async name=>{
   if(process.env.BOLSO_AUTH_SHOTS)await page.screenshot({
    path:process.env.BOLSO_AUTH_SHOTS+'/'+width+'-'+colorScheme+'-'+name+'.png',
    mask:[page.locator('#password')]
   });
  };
  assert.equal((await api('auth','POST',{mode:'setup',password})).status,200);
  await routeLocal(page,origin,async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(path==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(!['/api/auth','/api/state'].includes(path))return route.fulfill({status:204});
   return route.fulfill(await api(path.slice(5),req.method(),req.postData(),await req.allHeaders()));
  });
  await page.goto(origin);
  await page.fill('#password',randomUUID());
  for(let i=1;i<=5;i++){
   const result=page.waitForResponse(r=>r.url()===origin+'/api/auth'&&r.request().method()==='POST');
   await page.click('#loginButton');
   assert.equal((await result).status(),i===5?429:401);
  }
  await page.getByText('Muitas tentativas. Tente de novo em 1 minuto.').waitFor();
  assert.ok(await page.isDisabled('#loginButton'));
  await shot('bloqueio');
  now+=61000;
  await page.clock.fastForward(61000);
  await page.fill('#password',password);
  await page.click('#loginButton');
  await page.waitForSelector('#view[aria-busy=false]');
  const session=(await page.context().cookies(origin)).find(c=>c.name==='bolso_session');
  assert.ok(session?.httpOnly&&session.secure&&session.sameSite==='Strict');
  const copy={cookie:'bolso_session='+session.value};
  assert.equal((await api('state','GET',null,copy)).status,200);
  if(width===360)await page.click('.bottom-nav [data-page=more]');
  await page.click((width===360?'#view':'#desktopNav')+' [data-page=settings]');
  await page.click('#logout');
  await page.waitForSelector('#password');
  assert.equal((await api('state','GET',null,copy)).status,401);
  await shot('saida');
  await page.close();
 }
});

test('Instalação aguarda login, preserva o foco e aponta para o domínio principal',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 await import('./build-vercel.mjs');
 const html=await readFile('public/index.html','utf8');
 const install=await readFile('pwa/install.js','utf8');
 const origin='http://localhost',canonical='https://appfinanceiro-rust-six.vercel.app/?install=1';
 assert.ok(html.includes('href="'+canonical+'"'));
 for(const width of [360,1280])for(const alternate of [false,true]){
  const page=await browser.newPage({viewport:{width,height:800},hasTouch:width===360,serviceWorkers:'block'});
  page.setDefaultTimeout(6000);
  let signed=false;
  await routeLocal(page,origin,route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html;charset=utf-8',
    body:alternate?html:html.replace(canonical,origin+'/?install=1')});
   if(path.startsWith('/install-'))return route.fulfill({contentType:'application/javascript',body:install});
   if(path==='/api/auth'){
    if(req.method()==='POST')signed=true;
    return route.fulfill({json:{configured:true,ok:true}});
   }
   if(path==='/api/state')return signed?route.fulfill({json:{revision:0,data:{schemaVersion:2,accounts:[],transactions:[],goals:[]}}}):route.fulfill({status:401,json:{}});
   return route.fulfill({status:204});
  });
  await page.goto(origin+'/?install=1&source=test');
  await page.waitForSelector('#password');
  assert.equal(await page.locator('dialog[open]').count(),0);
  await page.fill('#password',randomUUID());
  await page.click('#loginButton');
  await page.waitForSelector('#installDialog[open]');
  assert.equal(page.url(),origin+'/?source=test');
  assert.equal(await page.isVisible('#canonicalInstall'),alternate);
  assert.equal(await page.isVisible('#installInstructions'),!alternate);
  if(alternate)assert.equal(await page.getAttribute('#canonicalInstall','href'),canonical);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#installDialog',{state:'hidden'});
  await page.reload();
  await page.waitForSelector('body:not(.locked)');
  assert.equal(await page.locator('dialog[open]').count(),0);
  await page.goto(origin+'/?install=1');
  await page.waitForSelector('#installDialog[open]');
  await page.click('#closeInstall');
  await page.close();
 }
});
