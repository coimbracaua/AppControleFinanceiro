import {existsSync} from 'node:fs';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const blockedByBrowser=new WeakMap();

export async function routeLocal(page,origin,respond){
 const url=new URL(origin);
 assert.ok(['localhost','127.0.0.1'].includes(url.hostname)&&url.origin===origin,'Origem de teste deve ser local');
 const blocked=blockedByBrowser.get(page.context().browser());
 await page.route('**/*',route=>{
  const target=new URL(route.request().url());
  if(target.origin===origin)return respond(route);
  blocked.add(target.origin);
  return route.abort();
 });
}
const chrome=[
 process.env.CHROME_PATH,'/usr/bin/google-chrome',
 ...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA]
  .filter(Boolean).map(dir=>dir+'/Google/Chrome/Application/chrome.exe'),
 '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
 '/usr/bin/chromium',chromium.executablePath()
].find(file=>file&&existsSync(file));

export async function openChrome(t){
 if(!chrome)return t.skip('Chrome ou Chromium não encontrado. Defina CHROME_PATH.');
 let browser;
 // Bloqueia também conexões especulativas que não passam por page.route.
 try{browser=await chromium.launch({executablePath:chrome,args:[
  '--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=localhost;127.0.0.1'
 ]})}
 catch(e){return t.skip('Ambiente não permitiu iniciar o Chrome: '+e.message.split('\n')[0])}
 const blocked=new Set();
 blockedByBrowser.set(browser,blocked);
 t.after(async()=>{
  await browser.close();
  assert.equal(blocked.size,0,'Requisições fora da origem local abortadas: '+[...blocked].join(', '));
 });
 return browser;
}
