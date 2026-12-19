import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {devices} from 'playwright';
import {openChrome,routeLocal} from './test-chrome.mjs';

const origin='http://127.0.0.1';
await import('./build-vercel.mjs');
const html=await readFile('public/index.html','utf8'),install=await readFile('pwa/install.js','utf8');
const csp=JSON.parse(await readFile('vercel.json','utf8')).headers.flatMap(x=>x.headers).find(h=>h.key.toLowerCase()==='content-security-policy').value;
const fixtureData={schemaVersion:2,accounts:[{id:'a',name:'Conta fictícia',initial:12500}],goals:[],transactions:[]};
const data={json:{data:fixtureData,revision:1}},unauthorized={status:401,json:{}};
const auth=configured=>({json:{configured}});
function gate(){let open;const wait=new Promise(r=>{open=r});return {wait,open}}
async function fixture(t,b,{width=390,scheme='light',saved=null,motion='no-preference',state=()=>data,authRoute=()=>auth(true),path='/' }={}){
 const p=await b.newPage({...width<1000&&devices['Pixel 5'],viewport:{width,height:780},deviceScaleFactor:1,colorScheme:scheme,reducedMotion:motion,locale:'pt-BR',serviceWorkers:'block'});
 t.after(()=>p.close());p.setDefaultTimeout(4000);
 const errors=[];p.on('pageerror',error=>errors.push(error.message));
 const now=new Date('2026-12-18T15:00:00Z');
 await p.clock.install({time:now});
 await p.clock.pauseAt(new Date(+now+1000));
 await p.addInitScript(saved=>{
  Reflect.deleteProperty(Navigator.prototype,'serviceWorker');
  if(saved)localStorage.setItem('bolso-ui-preferences',JSON.stringify({theme:saved}));
  globalThis.openingTrace=[];
  new MutationObserver(records=>{for(const r of records)if(r.attributeName==='data-bolso-opening')openingTrace.push([r.oldValue,r.target.dataset.bolsoOpening??null])})
   .observe(document,{subtree:true,attributeFilter:['data-bolso-opening'],attributeOldValue:true});
 },saved);
 await routeLocal(p,origin,async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/')return route.fulfill({headers:{'Content-Security-Policy':csp},contentType:'text/html;charset=utf-8',body:html});
  if(url.pathname.startsWith('/install-'))return route.fulfill({contentType:'text/javascript;charset=utf-8',body:install});
  if(url.pathname==='/api/auth')return route.fulfill(await authRoute(route.request().method()));
  if(url.pathname==='/api/state')return route.fulfill(await state());
  return route.fulfill({status:404});
 });
 await p.goto(origin+path,{waitUntil:'domcontentloaded'});
 const $=s=>p.locator(s),phase=()=>$('html').getAttribute('data-bolso-opening');
 return {p,$,cover:$('#bolso-opening'),phase,advance:ms=>p.clock.runFor(ms),errors,
   trace:()=>p.evaluate(()=>openingTrace.flat()),shot:async name=>{if(process.env.BOLSO_OPENING_SHOTS)await p.screenshot({path:join(process.env.BOLSO_OPENING_SHOTS,name+'.png'),animations:'allow'})}};
}
const swatch=(p,selector)=>p.locator(selector).evaluate(e=>getComputedStyle(e).backgroundColor);
const expectNoReplay=async f=>assert.ok(!(await f.trace()).some(v=>['waiting','checking','leaving'].includes(v)));
const loaded=f=>f.$('body:not(.locked) #view[aria-busy=false]').waitFor();

test('Abertura usa os bytes do ícone atual e nunca aparece numa resposta rápida',async t=>{
 const icon=await readFile('public/icons/icon-192.png');
 assert.ok(html.includes('data:image/png;base64,'+icon.toString('base64')));
 const b=await openChrome(t);if(!b)return;
 for(const [name,authorized,configured] of [['painel',true,true],['entrada',false,true],['cadastro',false,false]])await t.test(name,async t=>{
  const f=await fixture(t,b,{state:()=>authorized?data:unauthorized,authRoute:()=>auth(configured)});
  await (authorized?loaded(f):f.$('#loginForm').waitFor());
  assert.ok(!await f.cover.isVisible());
  await f.advance(750);
  assert.ok(!await f.cover.isVisible());
  assert.equal(await f.phase(),null);
  assert.ok(!(await f.trace()).includes('checking'));
  assert.deepEqual(f.errors,[]);
 });
});

test('Sessão lenta mostra o ícone no tema certo e não aguarda o salto para liberar o painel',async t=>{
 const b=await openChrome(t);if(!b)return;
 const response=gate(),f=await fixture(t,b,{scheme:'light',saved:'dark',state:async()=>{await response.wait;return data}});
 assert.equal(await f.phase(),'waiting');
 assert.equal(await f.$('html').getAttribute('data-theme'),'dark');
 assert.equal(await swatch(f.p,'body'),'rgb(16, 29, 24)');
 assert.ok(!await f.cover.isVisible());
 await f.advance(135);assert.ok(!await f.cover.isVisible());
 await f.advance(46);await f.cover.waitFor();assert.equal(await f.phase(),'checking');
 assert.ok(!await f.$('#accessContent').isVisible());assert.ok(!await f.$('#loginForm').count());
 assert.equal(await swatch(f.p,'#bolso-opening'),'rgb(16, 29, 24)');
 const cover=await f.cover.evaluate(e=>({p:getComputedStyle(e).pointerEvents,text:e.textContent,hidden:e.getAttribute('aria-hidden'),
  duration:getComputedStyle(e.firstElementChild,'::after').animationDuration,
  repeats:getComputedStyle(e.firstElementChild,'::after').animationIterationCount,
  dot:getComputedStyle(e.firstElementChild,'::after').animationName}));
 assert.deepEqual(cover,{p:'none',text:'',hidden:'true',duration:'0.28s',repeats:'1',dot:'bolso-dot'});
 await f.shot('abertura-escura-painel');
 response.open();await loaded(f);
 assert.equal(await f.phase(),'leaving');
 assert.equal(await f.cover.evaluate(e=>getComputedStyle(e).animationDuration),'0.32s');
 const exit=await f.cover.evaluate(e=>{
  const motion=e.getAnimations().find(x=>x.animationName==='bolso-lift');
  motion.currentTime=150;
  const style=getComputedStyle(e);
  return {offset:new DOMMatrixReadOnly(style.transform).m42,opacity:Number(style.opacity)};
 });
 assert.ok(exit.offset<-10&&exit.offset>-112&&exit.opacity>0&&exit.opacity<1,JSON.stringify(exit));
 assert.ok(await f.$('#title').isVisible());
 const tap=f.$('.bottom-nav .quick-add'),box=await tap.boundingBox();
 const point={x:box.x+box.width/2,y:box.y+box.height/2};
 assert.ok(await f.p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('button')?.classList.contains('quick-add'),point));
 await f.p.touchscreen.tap(point.x,point.y);
 await f.$('#modal[open]').waitFor();
 assert.equal(await f.$('#modalTitle').innerText(),'Novo lançamento');
 assert.equal(await f.phase(),'leaving');
 await f.advance(331);assert.equal(await f.phase(),null);assert.ok(!await f.cover.isVisible());
 assert.deepEqual(f.errors,[]);
});

test('Resposta 401 não troca a abertura por um formulário antes de confirmar a configuração',async t=>{
 const b=await openChrome(t);if(!b)return;
 for(const configured of [true,false])await t.test(configured?'login':'criação de senha',async t=>{
  const response=gate(),f=await fixture(t,b,{state:()=>unauthorized,authRoute:async()=>{await response.wait;return auth(configured)}});
  await f.advance(184);await f.cover.waitFor();assert.equal(await f.phase(),'checking');
  assert.ok(!await f.$('#loginForm').count());assert.ok(!await f.$('#mainContent').isVisible());
  await f.shot('abertura-clara-'+configured);
  response.open();await f.$('#loginForm').waitFor();
  assert.equal(await f.phase(),'leaving');
  assert.equal(await f.$('#confirmPassword').count(),Number(!configured));
  assert.ok(!await f.$('#mainContent').isVisible());
  assert.equal(await f.cover.evaluate(e=>getComputedStyle(e).pointerEvents),'none');
  await f.$('#password').fill('Senha fictícia');
  assert.equal(await f.$('#password').inputValue(),'Senha fictícia');
  await f.advance(331);assert.equal(await f.phase(),null);
  assert.deepEqual(f.errors,[]);
 });
});

test('Erro exibe a tentativa existente sem transição e uma nova tentativa não repete a abertura',async t=>{
 const b=await openChrome(t);if(!b)return;
 for(const origin of ['state','auth'])await t.test(origin,async t=>{
  const slow=gate(),retry=gate();let first=true;
  const failed=async()=>{await slow.wait;return {status:503,json:{error:'Indisponível'}}};
  const f=await fixture(t,b,{state:()=>first?(origin==='state'?failed():unauthorized):retry.wait.then(()=>data),authRoute:failed});
  await f.advance(190);await f.cover.waitFor();
  slow.open();await f.$('#retryLogin').waitFor();
  assert.equal(await f.phase(),null);assert.ok(!await f.cover.isVisible());
  assert.match(await f.$('#accessContent [role=alert]').innerText(),/Não foi possível/);
  first=false;await f.p.evaluate(()=>{window.openingTrace=[]});
  await f.$('#retryLogin').click();
  await f.advance(280);await expectNoReplay(f);
  retry.open();await loaded(f);assert.deepEqual(f.errors,[]);
 });
});

test('Movimento reduzido tem imagem estática; desktop conserva a entrada original',async t=>{
 const b=await openChrome(t);if(!b)return;
 const r=gate(),f=await fixture(t,b,{motion:'reduce',state:async()=>{await r.wait;return data}});
 await f.advance(185);await f.cover.waitFor();
 assert.equal(await f.cover.evaluate(e=>getComputedStyle(e.firstElementChild,'::after').animationName),'none');
 r.open();await loaded(f);assert.equal(await f.phase(),null);
 const desktop=gate(),d=await fixture(t,b,{width:1280,state:async()=>{await desktop.wait;return data}});
 await d.advance(350);assert.equal(await d.phase(),null);
 assert.ok(!await d.cover.isVisible());assert.match(await d.$('#accessContent').innerText(),/Abrindo o Bolso/);
 desktop.open();await loaded(d);assert.deepEqual([...f.errors,...d.errors],[]);
});

test('Entrar e sair não repetem a abertura do documento durante a confirmação',async t=>{
 const b=await openChrome(t);if(!b)return;
 const signin=gate(),loggedOut=gate();let signed=false,exited=false;
 const f=await fixture(t,b,{state:()=>signed?signin.wait.then(()=>data):unauthorized,authRoute:method=>{
  if(method==='POST'){signed=true;return {json:{ok:true}}}
  if(method==='DELETE'){exited=true;signed=false;return {json:{ok:true}}}
  return exited?loggedOut.wait.then(()=>auth(true)):auth(true);
 }});
 await f.$('#loginForm').waitFor();await f.p.evaluate(()=>{window.openingTrace=[]});
 await f.$('#password').fill('Senha fictícia');await f.$('#loginButton').click();
 await f.advance(300);await expectNoReplay(f);assert.ok(await f.$('#loginForm').isVisible());
 signin.open();await loaded(f);
 await f.$('.bottom-nav [data-page=more]').click();await f.$('#view [data-page=settings]').click();
 await Promise.all([f.p.waitForNavigation({waitUntil:'domcontentloaded'}),f.$('#logout').click()]);
 await f.advance(280);assert.equal(await f.phase(),null);await expectNoReplay(f);
 loggedOut.open();await f.$('#loginForm').waitFor();assert.deepEqual(f.errors,[]);
});

test('Falha inesperada ou inicialização parada nunca deixa uma capa opaca permanente',async t=>{
 const b=await openChrome(t);if(!b)return;
 for(const mode of ['error','guard'])await t.test(mode,async t=>{
  const r=gate(),f=await fixture(t,b,{state:async()=>{await r.wait;return data}});
  await f.advance(180);await f.cover.waitFor();
  if(mode==='error')await f.p.evaluate(()=>dispatchEvent(new Event('error')));
  else await f.advance(8010);
  assert.equal(await f.phase(),null);assert.ok(!await f.cover.isVisible());
  assert.ok(await f.$('#accessContent').isVisible());
  r.open();await loaded(f);assert.deepEqual(f.errors,[]);
 });
});
