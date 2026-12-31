import {withVercelLogin} from './vercel-login.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {buildMobilePreviewHtml} from './build-mobile-preview.mjs';
import {existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {buildPwa} from './build-pwa.mjs';
import {mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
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
 html=html.replace('<div id="installInstructions"','<div id="apkDownload" style="margin-top:18px"><a href="/downloads/'+release.file+'" download style="display:inline-block;background:var(--green);color:white;padding:12px 18px;border-radius:9px;text-decoration:none;font-weight:600">Baixar APK Android</a><p style="font-size:12px;margin-top:8px">Android 8 ou superior. Abra o arquivo baixado para instalar e use sua senha do Bolso.</p></div><div id="installInstructions"');
}
await writeFile('public/index.html',html);
import {checkSize} from './build-size.mjs';
await checkSize('public/index.html');
console.log('Vercel: interface gerada em public/index.html.');

if(process.env.VERCEL_ENV==='preview'||process.env.MOBILE_PREVIEW==='1'){
 await writeFile('public/mobile.html',buildMobilePreviewHtml());
 console.log('Vercel Preview: simulador mobile gerado em public/mobile.html.');
}else{
 await rm('public/mobile.html',{force:true});
}

await mkdir('public/.well-known',{recursive:true});
await copyFile('android/assetlinks.json','public/.well-known/assetlinks.json');
