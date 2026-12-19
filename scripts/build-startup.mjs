// The opening is decorative and uses the same bytes as the existing PWA icon.
export function startupMarkup(icon){
 const src='data:image/png;base64,'+icon.toString('base64');
 const cover='<div id="bolso-opening" aria-hidden="true" inert><span></span></div>';
 const css=`
#bolso-opening{display:none;position:fixed;inset:0;z-index:160;pointer-events:none;background:var(--bg);place-items:center}
#bolso-opening>span{position:relative;width:94px;height:94px;border-radius:23px;overflow:hidden;background:var(--bolso-opening-icon) center/cover}
#bolso-opening>span::before,#bolso-opening>span::after{content:"";position:absolute;inset:0}
#bolso-opening>span::before{background:#193e36;clip-path:inset(64.58% 19.27% 24.48% 69.79%)}
#bolso-opening>span::after{background:var(--bolso-opening-icon) center/cover;clip-path:inset(64.58% 19.27% 24.48% 69.79%)}
@media(max-width:999px){
 :root:is([data-bolso-opening=waiting],[data-bolso-opening=checking]) body{background:var(--bg)}
 :root:is([data-bolso-opening=waiting],[data-bolso-opening=checking]) body>:not(#bolso-opening){visibility:hidden}
 :root[data-bolso-opening=checking] body>#bolso-opening{display:grid!important}
}
@media(max-width:999px) and (prefers-reduced-motion:no-preference){
 :root[data-bolso-opening=checking] #bolso-opening>span::after{animation:bolso-dot 280ms ease-in-out}
 :root[data-bolso-opening=leaving] body>#bolso-opening{display:grid!important;animation:bolso-lift 320ms cubic-bezier(.38,0,.24,1) both}
 @keyframes bolso-dot{50%{transform:translateY(-8px)}}
 @keyframes bolso-lift{to{transform:translateY(-96px);transform:translateY(calc(-1 * min(112px,15dvh)));opacity:0}}
}
`;
 return {cover,head:'<script>('+opening.toString()+')('+JSON.stringify(src)+')</script><style>'+css+'</style>'};
}
function opening(src){
 const root=document.documentElement,skip='bolso-skip-opening';
 globalThis.bolsoSkipOpening=()=>{try{sessionStorage.setItem(skip,'1')}catch{}};
 try{if(sessionStorage.getItem(skip)){sessionStorage.removeItem(skip);return}}catch{}
 if(!matchMedia('(max-width:999px)').matches)return;
 let reveal,guard,frame,painted=false,done=false;
 const clear=()=>delete root.dataset.bolsoOpening;
 const abort=()=>finish(false);
 function finish(ready){
  if(done)return;
  done=true;
  clearTimeout(reveal);clearTimeout(guard);cancelAnimationFrame(frame);
  removeEventListener('error',abort);removeEventListener('unhandledrejection',abort);removeEventListener('pagehide',abort);
  delete globalThis.bolsoFinishOpening;
  if(ready&&painted&&matchMedia('(max-width:999px) and (prefers-reduced-motion:no-preference)').matches){
   root.dataset.bolsoOpening='leaving';
   setTimeout(clear,330);
  }else clear();
 }
 globalThis.bolsoFinishOpening=finish;
 for(const type of ['error','unhandledrejection','pagehide'])addEventListener(type,abort);
 root.dataset.bolsoOpening='waiting';
 const tile=new Image();
 tile.src=src;
 const decoded=tile.decode().then(()=>tile.naturalWidth>0,()=>false);
 root.style.setProperty('--bolso-opening-icon','url("'+src+'")');
 reveal=setTimeout(async()=>{
  // Paint the complete mark, never a blank tile. Checking never delays the destination.
  if(!await decoded||done)return;
  root.dataset.bolsoOpening='checking';
  frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>{painted=true})});
 },140);
 // Fail open even if boot code unexpectedly stops. Never hold a resolved destination.
 guard=setTimeout(abort,8000);
}
