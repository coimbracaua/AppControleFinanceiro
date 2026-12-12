import {existsSync} from 'node:fs';
import {chromium} from 'playwright';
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
 try{browser=await chromium.launch({executablePath:chrome})}
 catch(e){return t.skip('Ambiente não permitiu iniciar o Chrome: '+e.message.split('\n')[0])}
 t.after(()=>browser.close());
 return browser;
}
