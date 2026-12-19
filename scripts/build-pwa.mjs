import {startupMarkup} from './build-startup.mjs';
import {iconMarkup} from '../lib/ui-icons.js';
import {INSTALL_ORIGINS} from '../lib/pwa-diagnostics.js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=crcTable[(crc^b)&255]^(crc>>>8);return(crc^0xffffffff)>>>0}
function chunk(type,data){const name=Buffer.from(type),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([name,data])));return Buffer.concat([size,name,data,crc])}
function icon(size){
 const rows=Buffer.alloc((size*4+1)*size),dark=[25,62,54],light=[218,232,174];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  let hits=0;
  for(let sy=0;sy<4;sy++)for(let sx=0;sx<4;sx++){
   const px=(x+(sx+.5)/4)/size,py=(y+(sy+.5)/4)/size,dist=Math.hypot(px-.49,py-.56);
   const stem=px>=.29&&px<=.40&&py>=.23&&py<=.76;
   const ring=dist<=.20&&dist>=.095;
   const dot=Math.hypot(px-.75,py-.70)<=.045;
   if(stem||ring||dot)hits++;
  }
  const pos=y*(size*4+1)+1+x*4;
  for(let c=0;c<3;c++)rows[pos+c]=Math.round(dark[c]+(light[c]-dark[c])*hits/16);
  rows[pos+3]=255;
 }
 const header=Buffer.alloc(13);header.writeUInt32BE(size,0);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
export async function buildPwa(directory,html){
 await mkdir(directory+'/icons',{recursive:true});
 const inputs=await Promise.all(['manifest.webmanifest','offline.html','install.js','sw.js','install.css'].map(p=>readFile('pwa/'+p,'utf8')));
 const openingIcon=icon(192),opening=startupMarkup(openingIcon);
 if(html.includes('<!-- app-opening -->')){
  html=html.replace('<!-- app-opening -->',()=>opening.head).replace(/<body(?: [^>]+)?>/,tag=>tag+opening.cover);
 }
 const version=createHash('sha256').update(inputs.join('')+html+icon.toString()).digest('hex').slice(0,12);
 for(const [i,path]of ['manifest.webmanifest','offline.html','install.js','sw.js'].entries())await writeFile(directory+'/'+path,inputs[i].replaceAll('__VERSION__',version));
 for(const [name,size]of [['icon-192.png',192],['icon-512.png',512],['icon-maskable-512.png',512],['apple-touch-icon.png',180],['favicon-32.png',32]])await writeFile(directory+'/icons/'+name,size===192?openingIcon:icon(size));
 // A versioned URL bypasses older workers that cache /install.js by pathname.
 await writeFile(directory+'/install-'+version+'.js',inputs[2]);
 const head='<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"><link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png"><link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default"><meta name="apple-mobile-web-app-title" content="Bolso"><meta name="mobile-web-app-capable" content="yes">';
 const install='<button type="button" id="installApp" class="install-control" aria-label="Instalar o Bolso">'+iconMarkup('install')+'</button>';
 const dialog='<dialog id="installDialog" class="modal" aria-labelledby="installTitle" aria-describedby="installSummary">'+
  '<div class="install-head"><span class="install-sign" aria-hidden="true">'+iconMarkup('install')+'</span><h2 id="installTitle" tabindex="-1" autofocus>Instalar o Bolso</h2><button id="closeInstall" type="button" class="text icon-action" aria-label="Fechar instruções de instalação">'+iconMarkup('close')+'</button></div>'+
  '<p id="installSummary">Abra o Bolso pela tela inicial, sem procurar no navegador.</p>'+
  '<div class="install-options"><button id="nativeInstall" type="button" class="install-primary" hidden>Instalar agora</button>'+
  '<div id="installAddress" hidden><strong>Use o endereço oficial</strong><p class="install-scope">Você vai sair deste endereço e entrar de novo. Os registros de teste não vão junto.</p><a id="canonicalInstall" class="install-primary" href="'+INSTALL_ORIGINS[0]+'/?install=1">Abrir endereço oficial</a></div>'+
  '<div id="installInstructions"></div><!-- apk-download --></div>'+
  '<p id="installFootnote">É preciso estar online para consultar ou salvar seus dados.</p><p id="installFeedback" role="status"></p><button id="updateApp" class="secondary" hidden>Atualizar aplicativo</button></dialog><script src="/install-'+version+'.js" defer></script>';
 const updateDialog='<dialog id="updateDialog" class="modal" aria-labelledby="updateTitle" aria-describedby="updateDescription"><h2 id="updateTitle">Uma nova versão do Bolso chegou.</h2><p id="updateDescription">Atualize para receber as melhorias mais recentes. A página será recarregada; salve seus lançamentos antes de continuar.</p><p id="updateStatus" role="status" class="help" style="margin-top:12px"></p><div class="actions"><button type="button" id="laterUpdate" class="secondary">Depois</button><button type="button" id="confirmUpdate">Atualizar agora</button></div></dialog>';
 if(!html.includes('<!-- install-control -->'))html=html.replace('</nav>','</nav><!-- install-control -->');
 return html.replace('</head>',head+'<style>'+inputs[4]+'</style></head>').replace('<!-- install-control -->',install).replace('</body>',updateDialog+dialog+'</body>');
}
