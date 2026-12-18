import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {withVercelLogin} from './vercel-login.mjs';
import {buildPwa} from './build-pwa.mjs';
import {openChrome,routeLocal} from './test-chrome.mjs';

const sections=['overview','transactions','accounts','cards','planning','goals','budgets','subscriptions','debts','wishes','insights','reconciliation','settings'];
const sample={schemaVersion:2,accounts:[{id:'a',name:'Conta de exemplo',initial:153000}],goals:[{id:'g',name:'Viagem',target:400000,amount:0}],transactions:[
 {id:'t',description:'Mercado de exemplo',type:'expense',category:'Alimentação',amount:13590,account:'a',goal:null,status:'realized',date:'2026-12-17',realizedDate:'2026-12-17'}]};

test('Navegação, alvos de toque e controles de instalação na interface distribuída',async t=>{
 const browser=await openChrome(t); if(!browser)return;
 const dir=await mkdtemp(join(tmpdir(),'bolso-ui-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const raw=await readFile(new URL('../app.html',import.meta.url),'utf8');
 const html=await buildPwa(dir,await withSpreadsheet(withVercelLogin(raw)));
 const install=await readFile(new URL('../pwa/install.js',import.meta.url),'utf8');
 for(const width of [360,390,430,1280])for(const colorScheme of ['light','dark']){
  await t.test(width+'px / '+colorScheme,async t=>{
   const mobile=width<1000,base='http://localhost',errors=[];
   const page=await browser.newPage({viewport:{width,height:844},isMobile:mobile,hasTouch:mobile,
    colorScheme,reducedMotion:'reduce',locale:'pt-BR',serviceWorkers:'block'});
   t.after(()=>page.close());page.setDefaultTimeout(4000);
   page.on('pageerror',e=>errors.push(e.message));
   await routeLocal(page,base,route=>{
    const p=new URL(route.request().url()).pathname;
    if(p==='/')return route.fulfill({contentType:'text/html;charset=utf-8',body:html});
    if(/^\/install-[a-f0-9]+\.js$/.test(p))return route.fulfill({contentType:'application/javascript',body:install});
    if(p==='/api/state')return route.fulfill({json:{revision:1,data:sample}});
    return route.fulfill({status:404,body:''});
   });
   const $=s=>page.locator(s), box=s=>$(s).boundingBox();
   const snap=async name=>{
    if(process.env.BOLSO_MOBILE_SHOTS&&width===390)await page.screenshot({
     path:join(process.env.BOLSO_MOBILE_SHOTS,colorScheme+'-'+name+'.png'),animations:'disabled'});
   };
   await page.goto(base);await $('#view[aria-busy=false]').waitFor();
   const tap=async locator=>mobile?locator.tap():locator.click();
   const nav=mobile?'.bottom-nav':'#desktopNav';
   async function open(name){
    if(mobile&&!['overview','planning','cards','more'].includes(name)){
     await tap($('.bottom-nav [data-page=more]'));await tap($('#view [data-page="'+name+'"]'));
    }else await tap($(nav+' [data-page="'+name+'"]'));
   }
   if(mobile){
    await open('more');
    assert.equal(await $('.bottom-nav button svg').count(),5);
    const groups=await $('.module-group').evaluateAll(nodes=>nodes.map(n=>{
     const title=n.querySelector('h2').getBoundingClientRect();
     return n.querySelector('button').getBoundingClientRect().top-title.bottom;
    }));
    assert.equal(groups.length,4);assert.ok(groups.every(g=>g>=12));
    for(const s of ['.bottom-nav button','.module-links button']){
     const sizes=await $(s).evaluateAll(nodes=>nodes.map(n=>[n.offsetWidth,n.offsetHeight,n.querySelector('use')?.getBBox().width]));
     assert.ok(sizes.every(([w,h,ink])=>w>=44&&h>=44&&ink>0),s);
    }
    assert.ok((await box('.bottom-nav [data-page=more] svg')).width<=22);
    await snap('mais');
   }
   for(const name of sections){
    await open(name);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow');
    assert.ok((await $('#title').innerText()).trim(),name);
    if(mobile&&name==='accounts')assert.equal(await $('.bottom-nav [data-page=more]').getAttribute('aria-current'),'location');
    await page.evaluate(()=>window.scrollTo(0,0));await snap(name);
   }
   const installButton=page.getByRole('button',{name:'Instalar o Bolso',exact:true});
   assert.equal(await installButton.innerText(),'');
   await tap(installButton);await $('#installDialog[open]').waitFor();
   if(mobile)assert.equal(await $('#installDialog .ui-tooltip.visible').count(),0,'O toque não deve abrir um tooltip sobre o diálogo');
   await snap('instalar');
   const close=page.getByRole('button',{name:'Fechar instruções de instalação'});
   assert.equal(await close.innerText(),'');
   const cb=await close.boundingBox();assert.ok(cb.width>=44&&cb.height>=44);
   await tap(close);assert.ok(!await $('#installDialog').isVisible());
   if(mobile){
    await open('overview');await tap($('.bottom-nav .quick-add'));await $('#modal[open]').waitFor();
    assert.equal(await $('#closeModal').innerText(),'');await snap('fechar');
    await tap($('#closeModal'));assert.ok(!await $('#modal').isVisible());
   }
   assert.deepEqual(errors,[]);
  });
 }
});
