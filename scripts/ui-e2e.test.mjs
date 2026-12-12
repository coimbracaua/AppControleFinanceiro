import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {withSpreadsheet} from './build-spreadsheet.mjs';

const chrome=[
 process.env.CHROME_PATH,
 ...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA]
  .filter(Boolean).map(dir=>dir+'/Google/Chrome/Application/chrome.exe'),
 '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
 '/usr/bin/google-chrome','/usr/bin/chromium',chromium.executablePath()
].find(file=>file&&existsSync(file));

test('Chrome: formulário, confirmação e conexão em 360px',async t=>{
 if(!chrome)return t.skip('Chrome ou Chromium não encontrado. Defina CHROME_PATH.');
 let browser;
 try{browser=await chromium.launch({executablePath:chrome})}
 catch(e){return t.skip('Ambiente não permitiu iniciar o Chrome: '+e.message.split('\n')[0])}
 t.after(()=>browser.close());
 const html=await withSpreadsheet(await readFile(new URL('../app.html',import.meta.url),'utf8'));
 const page=await browser.newPage({viewport:{width:360,height:800},colorScheme:'dark'});
 page.setDefaultTimeout(5000);
 const data={schemaVersion:2,accounts:[{id:'a',name:'Conta teste',initial:50000}],goals:[],
  transactions:[{id:'t',description:'Mercado',type:'expense',category:'Outros',amount:12050,
   account:'a',goal:null,status:'planned',realizedDate:null,date:new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})}]};
 await page.route('**/*',route=>{
  const url=route.request().url();
  if(url==='http://localhost/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  if(url==='http://localhost/api/state'&&route.request().method()==='GET')return route.fulfill({json:{data,revision:1}});
  return route.abort();
 });
 await page.goto('http://localhost/');
 const focused=selector=>page.locator(selector).evaluate(el=>el===document.activeElement);
 const nav=page.locator('.bottom-nav button');
 const sizes=await nav.evaluateAll(nodes=>nodes.map(el=>[el.offsetWidth,el.offsetHeight,parseFloat(getComputedStyle(el).fontSize)]));
 assert.equal(sizes.length,5);
 assert.ok(sizes.every(([w,h,font])=>w>=44&&h>=44&&font>=12));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.locator('.bottom-nav .quick-add').click();
 assert.ok(await focused('#fields [name=type]'));
 await page.keyboard.press('Escape');
 await page.waitForSelector('#modal',{state:'hidden'});
 assert.ok(await focused('.bottom-nav .quick-add'));
 await page.locator('.bottom-nav [data-page=more]').click();
 await page.locator('#view [data-page=transactions]').click();
 await page.locator('[data-delete-tx="t"]').click();
 assert.match(await page.locator('#confirmMessage').innerText(),/Mercado.*120,50/);
 assert.ok(await focused('#confirmNo'));
 await page.keyboard.press('Escape');
 await page.locator('[data-edit-tx="t"]').click();
 await page.context().setOffline(true);
 await page.waitForSelector('#save:disabled');
 assert.match(await page.locator('#formConnection').innerText(),/Sem conexão/);
 await page.context().setOffline(false);
 await page.waitForSelector('#save:enabled');
 await page.locator('#save').click();
 await page.waitForSelector('#formError:not(:empty)');
 assert.match(await page.locator('#formError').innerText(),/Sem conexão/);
 await page.keyboard.press('Escape');
 // Simula os campos inseridos dinamicamente pelo login antes da integração da outra branch.
 await page.evaluate(()=>{
  document.querySelector('#view').innerHTML='<form id="loginForm"><label>Senha<input type="password" minlength="12" id="password"></label><label>Confirme<input type="password" id="confirmPassword"></label></form>';
 });
 for(const id of ['password','confirmPassword']){
  const button=page.locator('#loginForm [aria-controls="'+id+'"]');
  const input=page.locator('#'+id);
  await button.click();
  assert.equal(await input.getAttribute('type'),'text');
  assert.equal(await button.getAttribute('aria-pressed'),'true');
  await button.click();
  assert.equal(await input.getAttribute('type'),'password');
  assert.equal(await button.getAttribute('aria-pressed'),'false');
 }
 await page.locator('#password').fill('x'.repeat(12));
 assert.ok(await page.locator('#password').evaluate(el=>el.validity.valid));
 assert.match(await page.locator('#passwordStrength').innerText(),/Varie/);
});
