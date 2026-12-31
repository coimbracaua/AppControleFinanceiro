export function buildMobilePreviewHtml(){
 return `<!doctype html>
<html lang="pt-BR" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#111315">
<title>O Bolso — Simulador Mobile (Preview)</title>
<style>
:root{
 --bg:#111315;
 --surface:#1a1d20;
 --surface-2:#23262b;
 --ink:#f1f2f0;
 --muted:#adb3b8;
 --line:#3a3f45;
 --accent:#e6be6a;
 --action-bg:#d4a74a;
 --action-ink:#111315;
 --mint:#292418;
 --focus:#f2c96b;
 --red:#f7a89e;
 color-scheme:dark;
}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:var(--bg);color:var(--ink);font:13px/1.4 'Segoe UI',system-ui,sans-serif}
body{display:flex;flex-direction:column;overflow:hidden}
header.toolbar{
 flex:none;
 display:flex;
 align-items:center;
 justify-content:space-between;
 flex-wrap:wrap;
 gap:8px 14px;
 padding:10px 16px;
 background:var(--surface);
 border-bottom:1px solid var(--line);
}
.title-group{display:flex;align-items:center;gap:10px;min-width:0}
.brand-dot{
 width:28px;height:28px;border-radius:9px;
 display:grid;place-items:center;
 background:var(--mint);color:var(--accent);
 border:1px solid #5c4c29;
 font-weight:750;font-size:15px;flex:none;
}
.title-meta{display:flex;flex-direction:column;min-width:0}
.title-meta strong{font-size:14px;letter-spacing:-.2px;white-space:nowrap}
.title-meta span{font-size:11px;color:var(--muted);white-space:nowrap}
.controls{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.group{display:flex;align-items:center;gap:4px;padding:3px;background:var(--surface-2);border:1px solid var(--line);border-radius:10px}
button,a.btn-link{
 appearance:none;
 border:1px solid transparent;
 background:transparent;
 color:var(--ink);
 border-radius:7px;
 min-height:32px;
 padding:5px 10px;
 font:inherit;
 font-size:12px;
 font-weight:600;
 cursor:pointer;
 text-decoration:none;
 display:inline-flex;
 align-items:center;
 justify-content:center;
 gap:5px;
 white-space:nowrap;
}
button:hover,a.btn-link:hover{background:#2d3138}
button:focus-visible,a.btn-link:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
button[aria-pressed="true"]{background:var(--action-bg);color:var(--action-ink)}
button[aria-pressed="true"]:hover{filter:brightness(1.06);background:var(--action-bg)}
button.outline,a.btn-link.outline{background:var(--surface-2);border-color:var(--line)}
.size-badge{
 font-variant-numeric:tabular-nums;
 font-size:12px;
 color:var(--accent);
 padding:0 6px;
 min-width:86px;
 text-align:center;
}
main.stage{
 flex:1;
 min-height:0;
 overflow:auto;
 display:flex;
 align-items:center;
 justify-content:center;
 padding:16px;
 background:radial-gradient(circle at 50% 0%,#1d2024 0%,#111315 65%);
}
.device-slot{
 display:flex;
 align-items:center;
 justify-content:center;
 flex:none;
}
.device-frame{
 position:relative;
 transform-origin:center center;
 background:#0b0c0e;
 border:1px solid #3a3f45;
 border-radius:36px;
 padding:12px;
 box-shadow:0 28px 80px rgba(0,0,0,.62),0 0 0 1px rgba(255,255,255,.04) inset;
}
.device-notch{
 width:96px;height:6px;border-radius:999px;
 background:#252930;margin:0 auto 10px;
}
.screen-wrap{
 position:relative;
 overflow:hidden;
 border-radius:24px;
 background:#111315;
 border:1px solid #262a30;
}
iframe#phoneFrame{
 display:block;
 width:390px;
 height:844px;
 border:0;
 background:#111315;
}
.status-msg{
 position:absolute;
 inset:0;
 display:grid;
 place-items:center;
 padding:24px;
 text-align:center;
 background:var(--bg);
 color:var(--muted);
 font-size:13px;
}
.status-msg[hidden]{display:none}
.status-msg.is-error{color:var(--red)}
.status-msg strong{display:block;color:var(--ink);margin-bottom:6px;font-size:14px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
</style>
</head>
<body>
<header class="toolbar">
 <div class="title-group">
  <div class="brand-dot" aria-hidden="true">b.</div>
  <div class="title-meta">
   <strong>O Bolso · Simulador Mobile (Preview)</strong>
   <span>Dados isolados de produção</span>
  </div>
 </div>
 <div class="controls" role="toolbar" aria-label="Controles do simulador mobile">
  <div class="group" role="group" aria-label="Resoluções mobile">
   <button type="button" data-preset="360x800" title="Android compacto" aria-pressed="false">360×800</button>
   <button type="button" data-preset="375x812" title="iPhone compacto" aria-pressed="false">375×812</button>
   <button type="button" data-preset="390x844" title="Smartphone padrão" aria-pressed="true">390×844</button>
   <button type="button" data-preset="412x915" title="Smartphone grande" aria-pressed="false">412×915</button>
  </div>
  <span class="size-badge" id="sizeBadge" aria-live="polite">390×844</span>
  <button type="button" class="outline" id="toggleKeyboard" aria-pressed="false" title="Simular teclado virtual aberto (altura 430px)">Teclado</button>
  <button type="button" class="outline" id="toggleFit" aria-pressed="true" title="Ajustar moldura para caber na tela do PC">Ajustar à tela</button>
  <button type="button" class="outline" id="reloadBtn" title="Recarregar aplicativo">Recarregar</button>
  <a class="btn-link outline" href="/">Abrir em tela cheia</a>
 </div>
</header>
<main class="stage" id="stage">
 <div class="device-slot" id="deviceSlot">
  <div class="device-frame" id="deviceFrame">
   <div class="device-notch" aria-hidden="true"></div>
   <div class="screen-wrap" id="screenWrap">
    <iframe id="phoneFrame" title="Simulador mobile do O Bolso"></iframe>
    <div class="status-msg" id="statusMsg" role="status" aria-live="polite">
     <div><strong>Carregando o O Bolso…</strong>Preparando a visualização mobile.</div>
    </div>
   </div>
  </div>
 </div>
</main>
<script>
(()=>{
 const PRESETS=[
  {w:360,h:800},
  {w:375,h:812},
  {w:390,h:844},
  {w:412,h:915}
 ];
 const KB_HEIGHT=430;
 const frame=document.getElementById('phoneFrame');
 const stage=document.getElementById('stage');
 const slot=document.getElementById('deviceSlot');
 const device=document.getElementById('deviceFrame');
 const sizeBadge=document.getElementById('sizeBadge');
 const statusMsg=document.getElementById('statusMsg');
 const kbBtn=document.getElementById('toggleKeyboard');
 const fitBtn=document.getElementById('toggleFit');
 const reloadBtn=document.getElementById('reloadBtn');
 const presetBtns=[...document.querySelectorAll('button[data-preset]')];

 let width=390;
 let height=844;
 let keyboardOpen=false;
 let fitToScreen=true;

 const params=new URLSearchParams(location.search);
 const qw=Number(params.get('w'));
 const qh=Number(params.get('h'));
 if(Number.isFinite(qw)&&qw>=280&&qw<=900)width=Math.round(qw);
 if(Number.isFinite(qh)&&qh>=320&&qh<=1200)height=Math.round(qh);

 function syncButtons(){
  const key=width+'x'+height;
  for(const btn of presetBtns){
   btn.setAttribute('aria-pressed',String(btn.dataset.preset===key));
  }
  kbBtn.setAttribute('aria-pressed',String(keyboardOpen));
  fitBtn.setAttribute('aria-pressed',String(fitToScreen));
 }

 function applySize(){
  const activeHeight=keyboardOpen?Math.min(height,KB_HEIGHT):height;
  frame.style.width=width+'px';
  frame.style.height=activeHeight+'px';
  sizeBadge.textContent=width+'×'+activeHeight+(keyboardOpen?' (KB)':'');

  const frameW=width+26;
  const frameH=activeHeight+42;
  let scale=1;
  if(fitToScreen){
   const availW=Math.max(200,stage.clientWidth-32);
   const availH=Math.max(200,stage.clientHeight-32);
   scale=Math.min(1,availW/frameW,availH/frameH);
  }
  device.style.transform=scale<1?'scale('+scale.toFixed(4)+')':'none';
  slot.style.width=Math.ceil(frameW*scale)+'px';
  slot.style.height=Math.ceil(frameH*scale)+'px';
  syncButtons();
 }

 function showError(msg){
  statusMsg.hidden=false;
  statusMsg.classList.add('is-error');
  statusMsg.innerHTML='<div><strong>Não foi possível carregar o Preview</strong>'+msg+'</div>';
 }

 async function loadApp(){
  statusMsg.hidden=false;
  statusMsg.classList.remove('is-error');
  statusMsg.innerHTML='<div><strong>Carregando o O Bolso…</strong>Preparando a visualização mobile.</div>';
  try{
   const res=await fetch('/',{cache:'no-store'});
   if(!res.ok)throw Error('Resposta HTTP '+res.status+'.');
   let html=await res.text();
   html=html.replace(/<script\\s+src="\\/install-[a-f0-9]+\\.js"\\s+defer><\\/script>/gi,'');
   const baseTag='<base href="'+location.origin+'/">';
   const bridge='<script>(function(){var pf=window.parent.fetch.bind(window.parent);window.fetch=function(i,o){return pf(i,o)};})();<\\/script>';
   if(/<head[^>]*>/i.test(html)){
    html=html.replace(/<head[^>]*>/i,m=>m+baseTag+bridge);
   }else{
    html=baseTag+bridge+html;
   }
   frame.onload=()=>{statusMsg.hidden=true};
   frame.srcdoc=html;
  }catch(err){
   showError(err&&err.message?String(err.message):'Erro inesperado ao buscar o aplicativo.');
  }
 }

 for(const btn of presetBtns){
  btn.addEventListener('click',()=>{
   const [w,h]=btn.dataset.preset.split('x').map(Number);
   if(PRESETS.some(p=>p.w===w&&p.h===h)){
    width=w;
    height=h;
    applySize();
   }
  });
 }
 kbBtn.addEventListener('click',()=>{
  keyboardOpen=!keyboardOpen;
  applySize();
 });
 fitBtn.addEventListener('click',()=>{
  fitToScreen=!fitToScreen;
  applySize();
 });
 reloadBtn.addEventListener('click',()=>{
  loadApp();
 });
 window.addEventListener('resize',applySize);

 applySize();
 loadApp();
})();
</script>
</body>
</html>
`;
}
