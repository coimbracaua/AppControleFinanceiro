import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {devices} from 'playwright';
import {openChrome,routeLocal} from './test-chrome.mjs';

const origin='http://localhost';
const official='https://appfinanceiro-rust-six.vercel.app/?install=1';
await import('./build-vercel.mjs');
const html=await readFile('public/index.html','utf8');
const install=await readFile('pwa/install.js','utf8');
const csp=JSON.parse(await readFile('vercel.json','utf8')).headers.flatMap(r=>r.headers).find(h=>h.key.toLowerCase()==='content-security-policy').value;
const sample=(account=false)=>({schemaVersion:2,accounts:account?[{id:'c',name:'Conta de teste',initial:12000}]:[],transactions:[],goals:[]});
const phone={...devices['Pixel 5'],deviceScaleFactor:1};
async function fixture(t,b,{width=390,scheme='light',reducedMotion='reduce',platform='android',canonical=false,signed=true,data=sample(),query='',height=800,preference,firstPaint=false}={}){
 const device=platform==='android'?phone:platform==='ios'?devices['iPhone 13']:{};
 const p=await b.newPage({...device,viewport:{width,height},colorScheme:scheme,reducedMotion,locale:'pt-BR',serviceWorkers:'block'});
 p.setDefaultTimeout(5500);t.after(()=>p.close());
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 // Só a interface: o ciclo real do service worker é coberto nos testes de release.
 await p.addInitScript(preference=>{
  Reflect.deleteProperty(Navigator.prototype,'serviceWorker');
  if(preference)localStorage.setItem('bolso-ui-preferences',JSON.stringify({theme:preference,hiddenIndicators:[]}));
 },preference);
 await routeLocal(p,origin,r=>{
  const pathname=new URL(r.request().url()).pathname;
  if(pathname==='/'){
   let body=canonical?html.replace(official,origin+'/?install=1'):html;
   if(firstPaint)body=body.replace('</head>','<script>window.firstTheme={theme:document.documentElement.dataset.theme,bg:getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),body:!!document.body};</script></head>');
   return r.fulfill({headers:{'Content-Security-Policy':csp},contentType:'text/html;charset=utf-8',body});
  }
  if(pathname.startsWith('/install-'))return r.fulfill({contentType:'application/javascript',body:install});
  if(pathname==='/api/state')return signed?r.fulfill({json:{revision:1,data}}):r.fulfill({status:401,json:{}});
  if(pathname==='/api/auth'){if(r.request().method()==='POST')signed=true;return r.fulfill({json:{configured:true,ok:true}})}
  return r.fulfill({status:404});
 });
 await p.goto(origin+'/'+query);
 await p.locator(signed?'#view[aria-busy=false]':'#loginForm').waitFor();
 return {p,errors,$:s=>p.locator(s)};
}

test('Primeiros passos bem encaixados, com estado e alvos utilizáveis no celular e no desktop',async t=>{
 const b=await openChrome(t);if(!b)return;
 for(const width of [320,360,390,430,1280])for(const scheme of ['light','dark'])await t.test(width+' / '+scheme,async t=>{
  const {p,$,errors}=await fixture(t,b,{width,scheme,platform:width===1280?'desktop':'android'});
  const panel=$('#firstSteps');
  assert.equal(await panel.locator('.steps-list li').count(),4);
  assert.equal(await panel.locator('.steps-progress').innerText(),'0 de 4 concluídos');
  assert.equal(await panel.locator('[data-action=account]').count(),2);
  const layout=await panel.evaluate(el=>{
   const r=el.getBoundingClientRect(),next=el.nextElementSibling.getBoundingClientRect();
   const h=el.querySelector('h2').getBoundingClientRect(),d=el.querySelector('[data-dismiss-steps]').getBoundingClientRect();
   return {
    gap:next.top-r.bottom,scroll:document.documentElement.scrollWidth,view:innerWidth,
    steps:[...el.querySelectorAll('.setup-step')].map(b=>[b.offsetHeight,b.scrollWidth,b.clientWidth,getComputedStyle(b).textAlign]),
    align:Math.abs((h.top+h.bottom-d.top-d.bottom)/2)
   };
  });
  assert.ok(layout.gap>=16&&layout.scroll===layout.view&&layout.align<=2,JSON.stringify(layout));
  assert.ok(layout.steps.every(([h,full,w,align])=>h>=44&&full<=w&&['start','left'].includes(align)),JSON.stringify(layout));
  assert.equal(await $('#themeControl').locator('select,[aria-haspopup]').count(),0);
  assert.ok(await $('#themeControl').boundingBox().then(box=>box.width>=44&&box.height>=44));
  assert.deepEqual(errors,[]);
 });
 await t.test('Ações originais, progresso e dispensa persistente',async t=>{
  const {p,$,errors}=await fixture(t,b,{data:sample(true)});
  const setup=$('#firstSteps');
  assert.equal(await setup.locator('.steps-progress').innerText(),'2 de 4 concluídos');
  assert.equal(await setup.locator('.setup-step.done').count(),2);
  assert.match(await setup.ariaSnapshot(),/Cadastrar conta · Concluído/);
  await setup.locator('[data-action=transaction]').tap();
  assert.equal(await $('#modalTitle').innerText(),'Novo lançamento');await $('#closeModal').tap();
  await setup.locator('[data-action=goal]').tap();
  assert.equal(await $('#modalTitle').innerText(),'Uma nova reserva');await $('#closeModal').tap();
  await setup.locator('[data-dismiss-steps]').tap();await p.reload();await $('#view[aria-busy=false]').waitFor();
  assert.equal(await setup.count(),0);assert.deepEqual(errors,[]);
 });
});

test('Botão de tema segue o sistema até a primeira seleção e respeita movimento reduzido',async t=>{
 const b=await openChrome(t);if(!b)return;
 const {p,$,errors}=await fixture(t,b,{reducedMotion:'no-preference'});
 assert.equal(await $('html').getAttribute('data-theme'),'light');
 await p.emulateMedia({colorScheme:'dark'});
 await p.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
 assert.equal(await $('#themeControl').getAttribute('aria-label'),'Ativar tema claro');
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('.theme-moon')).opacity==='0');
 const motion=await $('#themeControl').evaluate(async button=>{
  button.click();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  return button.getAnimations({subtree:true}).some(a=>a.transitionProperty==='opacity'||a.transitionProperty==='transform');
 });
 assert.ok(motion);
 assert.equal(await $('html').getAttribute('data-theme'),'light');
 await p.emulateMedia({colorScheme:'light'});await p.emulateMedia({colorScheme:'dark'});
 await p.reload();await $('#view[aria-busy=false]').waitFor();
 assert.equal(await $('html').getAttribute('data-theme'),'light');
 assert.equal(await $('#themeControl').getAttribute('aria-label'),'Ativar tema escuro');
 await p.emulateMedia({reducedMotion:'reduce'});
 await $('#themeControl').press('Space');
 assert.equal(await $('html').getAttribute('data-theme'),'dark');
 assert.equal(await $('#themeControl').evaluate(button=>button.getAnimations({subtree:true}).length),0);
 assert.deepEqual(errors,[]);
});

test('Abas respondem imediatamente, só uma indicação ativa e Adicionar não muda de tela',async t=>{
 const b=await openChrome(t);if(!b)return;
 const {p,$,errors}=await fixture(t,b,{data:sample(true),reducedMotion:'no-preference'});
 const sequence=await p.evaluate(()=>{
  const nav=document.querySelector('.bottom-nav'),title=document.querySelector('#title'),view=document.querySelector('#view');
  const transitions=[],realAnimate=view.animate;
  view.animate=function(...args){const a=realAnimate.apply(this,args);transitions.push(a);return a};
  return ['planning','cards','overview','more','cards','more'].map((name,i)=>{
   nav.querySelector('[data-page='+name+']').click();
   const active=nav.querySelectorAll('.active'),inactive=Array.from(nav.querySelectorAll('button:not(.active)'));
   return [active.length,active[0]?.dataset.page,title.textContent,
    (transitions.length===i+1&&transitions.slice(0,-1).every(a=>a.playState==='idle'))?1:0,inactive.some(b=>getComputedStyle(b,'::before').content!=='none'),document.activeElement===title];
  });
 });
 assert.deepEqual(sequence.map(([n,k,title,animations,stale,focus])=>[n,k,Boolean(title),animations,stale,focus]),[
  [1,'planning',true,1,false,true],[1,'cards',true,1,false,true],[1,'overview',true,1,false,true],[1,'more',true,1,false,true],[1,'cards',true,1,false,true],[1,'more',true,1,false,true]]);
 await $('#view [data-page=accounts]').tap();
 assert.match(await $('#title').innerText(),/lugar/);
 assert.equal(await $('.bottom-nav .active').getAttribute('aria-current'),'location');
 await $('.bottom-nav .quick-add').tap();await $('#modal[open]').waitFor();
 assert.equal(await $('.bottom-nav .active').getAttribute('data-page'),'more');
 await $('#modal').evaluate(d=>d.addEventListener('close',()=>{d.dataset.didClose='yes'},{once:true}));
 await p.keyboard.press('Escape');
 await $('#modal[data-did-close=yes]').waitFor({state:'attached'});
 assert.ok(await $('.bottom-nav .quick-add').evaluate(e=>e===document.activeElement));
 await p.emulateMedia({reducedMotion:'reduce'});
 await p.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 await $('.bottom-nav [data-page=planning]').press('Enter');
 assert.match(await $('#title').innerText(),/próximos passos/);
 assert.equal(await $('#view').evaluate(view=>view.getAnimations().length),0);
 assert.equal(await $('.bottom-nav .active').getAttribute('aria-current'),'page');
 assert.deepEqual(errors,[]);
});

test('A seleção inferior desliza em ambos os sentidos e passa atrás de Adicionar',async t=>{
 const b=await openChrome(t);if(!b)return;
 for(const width of [320,390,430])for(const scheme of ['light','dark'])await t.test(width+' / '+scheme,async t=>{
  const {p,$,errors}=await fixture(t,b,{width,scheme,data:sample(true),reducedMotion:'no-preference'});
  const measure=(to,dir)=>p.evaluate(({to,dir})=>{
   const track=document.querySelector('.nav-track'),nav=track.parentElement,view=document.querySelector('#view');
   const pill=()=>{
    const style=getComputedStyle(track,'::before'),matrix=new DOMMatrixReadOnly(style.transform);
    return track.getBoundingClientRect().left+matrix.m41+parseFloat(style.width)/2;
   };
   const add=nav.querySelector('.quick-add'),box=add.getBoundingClientRect(),before=pill();
   const dest=nav.querySelector('[data-page="'+to+'"]'),wanted=dest.getBoundingClientRect();
   dest.click();
   getComputedStyle(track,'::before').transform;
   const slide=track.getAnimations({subtree:true}).find(a=>a.transitionProperty==='transform');
   const content=view.getAnimations().at(-1);
   if(!slide)return {missing:true,before};
   slide.currentTime=75;
   const half=pill();
   const actionHit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('button')===add;
   const mask=getComputedStyle(track).maskImage;
   slide.finish();const final=pill(),after=add.getBoundingClientRect();
   return {before,half,final,wanted:wanted.x+wanted.width/2,dir,actionHit,mask,
    vacant:[after.x,after.width].every((n,i)=>n===[box.x,box.width][i]),
    frame:content?.effect.getKeyframes()[0]?.transform,
    one:nav.querySelectorAll('[aria-current]').length,
    immediate:dest.getAttribute('aria-current')==='page'&&document.activeElement.id==='title'};
  },{to,dir});
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  for(const [to,dir]of [['cards',1],['overview',-1]]){
   const r=await measure(to,dir);
   assert.ok(!r.missing&&r.immediate&&r.one===1,JSON.stringify(r));
   assert.ok((r.half-r.before)*dir>2&&(r.final-r.half)*dir>2&&Math.abs(r.final-r.wanted)<1.5,JSON.stringify(r));
   assert.equal(r.frame,'translateX('+String(dir*8)+'px)');
   assert.ok(r.mask.includes('linear-gradient')&&r.actionHit&&r.vacant);
  }
  assert.ok(await p.evaluate(()=>innerWidth===document.documentElement.scrollWidth));
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  await $('.bottom-nav [data-page=planning]').tap();
  assert.equal(await $('.nav-track').evaluate(e=>e.getAnimations({subtree:true}).length),0);
  assert.equal(await $('.bottom-nav .active').getAttribute('data-page'),'planning');
  assert.deepEqual(errors,[]);
 });
});

test('Paleta nasce no modo certo, mistura sem tomar o toque e tem alternativa imediata',async t=>{
 const b=await openChrome(t);if(!b)return;
 for(const [width,scheme,preference] of [[320,'dark'],[390,'light'],[430,'dark','light'],[1280,'light','dark']])await t.test(width+' / '+scheme+(preference?' salvo '+preference:''),async t=>{
  const desktop=width===1280;
  const {p,$,errors}=await fixture(t,b,{width,scheme,firstPaint:true,preference,platform:desktop?'desktop':'android',data:sample(true),reducedMotion:'no-preference'});
  const initial=preference??scheme;
  const seed=await p.evaluate(()=>window.firstTheme);
  assert.equal(seed.theme,initial);assert.equal(seed.body,false);
  assert.equal(seed.bg,initial==='dark'?'rgb(16, 29, 24)':'rgb(246, 247, 243)');
  const probe=await $('#themeControl').evaluate(e=>{
   const root=document.documentElement,read=()=>getComputedStyle(root).getPropertyValue('--bg').trim();
   const before=read();
   const start=(document.startViewTransition=()=>{throw new Error('A troca não deve capturar a tela')});
   e.click();read();
   const blend=root.getAnimations().find(a=>a.transitionProperty==='--bg');
   if(!blend)return {before,missing:true};
   blend.currentTime=90;
   const mid=read(),duration=blend.effect.getTiming().duration;
   return {before,mid,duration,after:root.dataset.theme,hit:document.elementFromPoint(e.offsetLeft+10,15)!==null,patched:!!start};
  });
  assert.equal(probe.before,seed.bg);
  assert.equal(probe.duration,250,JSON.stringify(probe));
  assert.notEqual(probe.mid,probe.before);assert.equal(probe.after,initial==='dark'?'light':'dark');
  const key=desktop?'#desktopNav [data-page=planning]':'.bottom-nav [data-page=planning]';
  if(desktop)await $(key).click();else await $(key).tap();
  assert.match(await $('#title').innerText(),/próximos passos/);
  await p.waitForFunction(()=>!document.documentElement.classList.contains('theme-blend'));
  const finish=await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  assert.notEqual(finish,probe.mid);
  // Simulate a CSS engine without registered color tokens: no capture or input delay, just the palette change.
  const fallback=await $('#themeControl').evaluate(e=>{
   for(const sheet of document.styleSheets)for(let i=sheet.cssRules.length-1;i>=0;i--){
    if(sheet.cssRules[i].cssText.startsWith('@property --'))sheet.deleteRule(i);
   }
   getComputedStyle(document.documentElement).getPropertyValue('--bg');
   e.click();
   return [document.documentElement.dataset.theme,document.documentElement.getAnimations().some(a=>a.transitionProperty==='--bg')];
  });
  assert.deepEqual(fallback,[initial,false]);assert.deepEqual(errors,[]);
 });
});

test('Instalação dá prioridade à ação disponível, mantém endereço e separa os dados de teste',async t=>{
 const b=await openChrome(t);if(!b)return;
 await t.test('Preview no Android: link principal, APK secundário e contraste claro/escuro',async t=>{
  const {p,$,errors}=await fixture(t,b,{width:320,scheme:'dark',signed:false,query:'?install=1'});
  assert.ok(!await $('#installDialog').isVisible());
  await $('#password').fill('Senha fictícia');await $('#loginButton').tap();await $('#installDialog').waitFor();
  assert.equal(await $('#canonicalInstall').getAttribute('href'),official);
  assert.match(await $('#installAddress').innerText(),/registros de teste não vão junto/);
  assert.ok(await $('#apkDownload').isVisible());assert.ok(!await $('#nativeInstall').isVisible());
  assert.ok(!await $('#installInstructions').isVisible());
  const box=await $('#installDialog').boundingBox(), heading=await $('#installTitle').boundingBox(),close=await $('#closeInstall').boundingBox();
  assert.ok(box.width<=320&&Math.abs(heading.y-close.y)<13&&close.width>=44);
  const contrast=await $('#canonicalInstall').evaluate(e=>{
   const luminance=rgb=>rgb.match(/\d+/g).slice(0,3).reduce((out,n,i)=>{
    const f=n/255;return out+[.2126,.7152,.0722][i]*(f<=.04045?f/12.92:((f+.055)/1.055)**2.4);
   },.05);
   const css=getComputedStyle(e),r=luminance(css.color)/luminance(css.backgroundColor);return Math.max(r,1/r);
  });
  assert.ok(contrast>=4.5);
  assert.ok(await $('#installTitle').evaluate(e=>document.activeElement===e));
  await p.keyboard.press('Tab');
  assert.ok(await $('#closeInstall').evaluate(e=>document.activeElement===e));
  await $('#closeInstall').tap();
  assert.equal(await $('#installDialog[open]').count(),0);
  assert.deepEqual(errors,[]);
 });
 for(const [platform,pattern] of [['ios',/Adicionar à Tela de Início/],['android',/Adicionar à tela inicial/],['desktop',/Chrome ou Edge/]])await t.test('Instruções no domínio oficial: '+platform,async t=>{
  const {p,$,errors}=await fixture(t,b,{platform,canonical:true});
  await $('#installApp').click();
  assert.match(await $('#installInstructions').innerText(),pattern);
  assert.ok(!await $('#canonicalInstall').isVisible());assert.ok(!await $('#nativeInstall').isVisible());
  assert.equal(await $('#apkDownload').isVisible(),platform==='android');
  await p.keyboard.press('Escape');
  assert.ok(await $('#installApp').evaluate(e=>document.activeElement===e));
  if(platform==='android'){
   await p.evaluate(()=>{
    const e=new Event('beforeinstallprompt',{cancelable:true});
    e.prompt=async()=>{window.prompted=(window.prompted||0)+1};e.userChoice=Promise.resolve({outcome:'dismissed'});dispatchEvent(e);
   });
   await $('#installApp').tap();await $('#nativeInstall').tap();
   assert.match(await $('#installFeedback').innerText(),/menu do navegador/);
   assert.equal(await p.evaluate(()=>window.prompted),1);assert.ok(!await $('#nativeInstall').isVisible());
  }
  assert.deepEqual(errors,[]);
 });
 await t.test('App Android instalado abre opções sem oferecer reinstalação',async t=>{
  const {$,errors}=await fixture(t,b,{canonical:true,query:'?source=android-apk'});
  assert.match(await $('#installApp').getAttribute('aria-label'),/Aplicativo instalado/);
  await $('#installApp').tap();
  for(const s of ['#nativeInstall','#installAddress','#apkDownload','#installInstructions'])assert.ok(!await $(s).isVisible(),s);
  assert.match(await $('#installTitle').innerText(),/Bolso instalado/);
  assert.deepEqual(errors,[]);
 });
});
