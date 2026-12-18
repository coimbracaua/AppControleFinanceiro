import {withVercelLogin} from './vercel-login.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildPwa} from './build-pwa.mjs';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
await mkdir('public',{recursive:true});
let html=await withSpreadsheet(withVercelLogin(await readFile('app.html','utf8')));
html=await buildPwa('public',html);
if(existsSync('downloads/release.json')){
 const release=JSON.parse(await readFile('downloads/release.json','utf8'));
 if(!/^bolso-[0-9.]+\.apk$/.test(release.file))throw Error('Nome de APK inválido.');
 const apk=await readFile('downloads/'+release.file);
 if(createHash('sha256').update(apk).digest('hex')!==release.sha256)throw Error('O checksum do APK não corresponde ao release.');
 await mkdir('public/downloads',{recursive:true});
 await copyFile('downloads/'+release.file,'public/downloads/'+release.file);
 await copyFile('downloads/'+release.file+'.sha256','public/downloads/'+release.file+'.sha256');
 await copyFile('downloads/release.json','public/downloads/release.json');
 html=html.replace('<!-- apk-download -->','<div id="apkDownload" hidden><a href="/downloads/'+release.file+'" download class="install-secondary">Baixar APK para Android</a><p>Alternativa para Android 8 ou superior. O app abre o endereço oficial.</p></div>');
}
await writeFile('public/index.html',html);
import {checkSize} from './build-size.mjs';
await checkSize('public/index.html');
console.log('Vercel: interface gerada em public/index.html.');

await mkdir('public/.well-known',{recursive:true});
await copyFile('android/assetlinks.json','public/.well-known/assetlinks.json');
