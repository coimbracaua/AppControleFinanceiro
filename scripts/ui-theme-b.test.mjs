import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {withVercelLogin} from './vercel-login.mjs';

const parseRgb=s=>{const m=String(s).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);if(!m)return null;return [+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]};
const lum=rgb=>{const [r,g,b]=rgb.slice(0,3).map(v=>v/255).map(c=>c<=0.03928?c/12.92:((c+0.055)/1.055)**2);return 0.2126*r+0.7152*g+0.0722*b};
const ratio=(a,b)=>{const [l1,l2]=[lum(a),lum(b)].sort((x,y)=>y-x);return (l1+0.05)/(l2+0.05)};

test('offline.html suporta prefers-color-scheme: dark com paleta Obsidiana/Dourado',async()=>{
 const offline=await readFile(new URL('../pwa/offline.html',import.meta.url),'utf8');
 assert.match(offline,/@media\(prefers-color-scheme:dark\)/);
 assert.match(offline,/media="\(prefers-color-scheme: light\)" content="#193e36"/);
 assert.match(offline,/media="\(prefers-color-scheme: dark\)" content="#111315"/);
 assert.ok(offline.includes('#111315'));
 assert.ok(offline.includes('#d4a74a'));
 assert.ok(offline.includes('#f1f2f0'));
 assert.ok(offline.includes('#52655b'));
 assert.ok(!offline.includes('#6e7d73'));
 assert.ok(!offline.includes('#7a8780'));
 const workerSrc=await readFile(new URL('../worker/index.js',import.meta.url),'utf8');
 for(const h of ["'X-Frame-Options':'DENY'","'Strict-Transport-Security'","'Referrer-Policy':'strict-origin-when-cross-origin'","'Permissions-Policy'"])assert.ok(workerSrc.includes(h),h);
});

test('Fase B: Alternativa B escura, tema claro preservado, login refinado e SVGs na bottom-nav',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const html=await withSpreadsheet(withVercelLogin(await readFile(new URL('../app.html',import.meta.url),'utf8')));
 const data={schemaVersion:2,accounts:[{id:'a',name:'Conta',initial:100000}],goals:[],transactions:[]};
 for(const width of [360,1280]){
  const page=await browser.newPage({viewport:{width,height:800},colorScheme:'dark',serviceWorkers:'block',reducedMotion:'reduce'});
  t.after(()=>page.close());
  page.setDefaultTimeout(6000);
  let logged=false;
  await routeLocal(page,'http://localhost',route=>{
   const path=new URL(route.request().url()).pathname;
   if(path==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(path==='/api/auth')return route.fulfill({json:{configured:true}});
   if(path==='/api/state')return route.fulfill({status:logged?200:401,json:logged?{revision:1,data}:{}});
   return route.abort();
  });
  await page.goto('http://localhost/');
  await page.waitForSelector('#loginButton');
  const loginChecks=await page.evaluate(()=>{
   const root=document.documentElement;
   const s=getComputedStyle(root);
   const btn=getComputedStyle(document.querySelector('#loginButton'));
   const themeBtn=getComputedStyle(document.querySelector('#loginTheme'));
   const meta=document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
   return {
    theme:root.dataset.theme,
    bg:s.getPropertyValue('--bg').trim(),
    surface:s.getPropertyValue('--surface').trim(),
    actionBg:s.getPropertyValue('--action-bg').trim(),
    btnBg:btn.backgroundColor,btnColor:btn.color,
    themeBg:themeBtn.backgroundColor,themeColor:themeBtn.color,
    meta,
    hasNotice:!!document.querySelector('#loginNotice'),
    hasSelectInAccess:!!document.querySelector('#access select'),
    overflow:root.scrollWidth>root.clientWidth
   };
  });
  assert.equal(loginChecks.theme,'dark');
  assert.equal(loginChecks.bg,'#111315');
  assert.equal(loginChecks.surface,'#1a1d20');
  assert.equal(loginChecks.actionBg,'#d4a74a');
  assert.equal(loginChecks.meta,'#111315');
  assert.equal(loginChecks.hasNotice,true);
  assert.equal(loginChecks.hasSelectInAccess,false);
  assert.equal(loginChecks.overflow,false);
  assert.ok(ratio(parseRgb(loginChecks.btnColor),parseRgb(loginChecks.btnBg))>=4.5);
  assert.ok(ratio(parseRgb(loginChecks.themeColor),parseRgb(loginChecks.themeBg))>=4.5);

  // Alterna tema diretamente na tela de login: system -> dark -> light
  await page.click('#loginTheme');
  assert.equal(await page.textContent('#loginTheme'),'Tema: Escuro');
  await page.click('#loginTheme');
  assert.equal(await page.textContent('#loginTheme'),'Tema: Claro');
  const lightChecks=await page.evaluate(()=>{
   const s=getComputedStyle(document.documentElement);
   return {theme:document.documentElement.dataset.theme,bg:s.getPropertyValue('--bg').trim(),green:s.getPropertyValue('--green').trim(),meta:document.querySelector('meta[name="theme-color"]')?.getAttribute('content')};
  });
  assert.equal(lightChecks.theme,'light');
  assert.equal(lightChecks.bg,'#f6f7f3');
  assert.equal(lightChecks.green,'#245c4c');
  assert.equal(lightChecks.meta,'#193e36');

  // Volta para escuro para inspecionar o app autenticado
  await page.click('#loginTheme');
  assert.equal(await page.textContent('#loginTheme'),'Tema: Sistema');
  logged=true;
  await page.reload();
  await page.waitForSelector('#view[aria-busy=false]');
  const appChecks=await page.evaluate(()=>{
   const root=document.documentElement;
   const primary=document.querySelector(root.clientWidth<1000?'.bottom-nav .quick-add':'#newTx');
   const ps=getComputedStyle(primary);
   const emphasis=getComputedStyle(document.querySelector('.card.emphasis'));
   const valueEl=getComputedStyle(document.querySelector('.card.emphasis .kpi-value'));
   const svgs=[...document.querySelectorAll('.bottom-nav button svg')].length;
   const lastTags=[...document.querySelectorAll('.bottom-nav button')].map(b=>b.lastElementChild?.tagName);
   const activeNav=getComputedStyle(document.querySelector((root.clientWidth<1000?'.bottom-nav':'#desktopNav')+' button.active'));
   return {
    theme:root.dataset.theme,
    primaryBg:ps.backgroundColor,primaryColor:ps.color,
    emphasisBg:emphasis.backgroundColor,valueColor:valueEl.color,
    activeBg:activeNav.backgroundColor,activeColor:activeNav.color,
    svgs,lastTags,
    overflow:root.scrollWidth>root.clientWidth
   };
  });
  assert.equal(appChecks.theme,'dark');
  assert.equal(appChecks.svgs,5);
  assert.deepEqual(appChecks.lastTags,['SPAN','SPAN','SPAN','SPAN','SPAN']);
  assert.equal(appChecks.overflow,false);
  assert.ok(ratio(parseRgb(appChecks.primaryColor),parseRgb(appChecks.primaryBg))>=4.5);
  assert.ok(ratio(parseRgb(appChecks.valueColor),parseRgb(appChecks.emphasisBg))>=4.5);
  assert.ok(ratio(parseRgb(appChecks.activeColor),parseRgb(appChecks.activeBg))>=4.5);
 }
});
