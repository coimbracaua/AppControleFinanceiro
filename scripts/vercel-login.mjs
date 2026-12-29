export function withVercelLogin(html){
 function unique(marker){
  const index=html.indexOf(marker);
  if(index<0||index!==html.lastIndexOf(marker))throw Error('Login Vercel: marcador ausente ou duplicado: '+marker);
  return index;
 }
 function replaceOnce(marker,value){
  unique(marker);
  html=html.replace(marker,()=>value);
 }
 const start=unique('/* vercel-login */');
 const endMarker='/* end-vercel-login */';
 const end=unique(endMarker);
 if(end<=start)throw Error('Login Vercel: ordem dos marcadores incorreta');
 const block=html.slice(start,end+endMarker.length);
 replaceOnce('<body>','<body class="locked">'+accessPage);
 replaceOnce('</style>',accessStyle+'</style>');
 const sha=process.env.VERCEL_GIT_COMMIT_SHA;
 const version=/^[a-f0-9]{40}$/.test(sha)?sha.slice(0,12):'local';
 replaceOnce(block,showLogin.toString());
 replaceOnce('</head>','<script>('+monitorClient.toString()+')('+JSON.stringify(version)+')</script></head>');
 replaceOnce('/* vercel-ready */', "document.body.classList.remove('locked');if($('#loginForm'))$('#title').focus();$('#access').remove();document.dispatchEvent(new Event('bolso:ready'));");
 replaceOnce('/* vercel-load-error */', "if($('#accessContent')){$('#accessContent').innerHTML='<p role=\"alert\"></p><button id=\"retryLogin\">Tentar novamente</button>';$('#accessContent p').textContent=e.message===offlineMessage?offlineMessage:'Não foi possível conectar ao Bolso.';$('#retryLogin').onclick=load;return}");
 if(!html.includes('await showLogin()'))throw Error('Login Vercel: chamada ausente');
 return html;
}

const accessPage=`<main id="access">
 <div class="access-card">
  <div class="landscape">
   <div class="brand-row">
    <div class="brand"><span aria-hidden="true">b.</span>bolso</div>
    <button type="button" id="loginTheme" class="login-theme" aria-label="Tema: Sistema, alternar tema">Tema: Sistema</button>
   </div>
   <svg viewBox="0 0 400 220" aria-hidden="true" preserveAspectRatio="none">
    <circle class="hill-sun" cx="284" cy="95" r="42" fill="#e3efb5"/>
    <path class="hill-1" d="M0 120 Q70 65 198 126 T400 75 V220 H0" fill="#80ac91"/>
    <path class="hill-2" d="M0 160 Q110 180 222 115 T400 87 V220 H0" fill="#427d65"/>
    <path class="hill-3" d="M0 110 Q65 85 215 155 T400 123 V220 H0" fill="#183d33"/>
   </svg>
  </div>
  <div id="accessContent"><div class="access-loading" role="status" aria-live="polite"><p>Abrindo o Bolso…</p><div class="skeleton" aria-hidden="true"></div><div class="skeleton short" aria-hidden="true"></div></div></div>
 </div>
</main>`;

const accessStyle=`
body.locked{margin:0;padding:0;background:var(--mint)}
:root[data-theme=dark] body.locked{background:var(--bg)}
body.locked>:not(#access){display:none!important}
#access{display:grid;place-items:center;min-height:100vh;min-height:100dvh;padding:32px 20px;color:var(--ink)}
.access-card{width:min(100%,900px);display:grid;grid-template-columns:45% 55%;overflow:hidden;border-radius:28px;background:var(--surface);box-shadow:0 18px 60px #0d38241a}
:root[data-theme=dark] .access-card{border:1px solid var(--line);box-shadow:0 24px 64px #00000066}
.landscape{position:relative;background:#245c4c;min-height:460px}
:root[data-theme=dark] .landscape{background:#16181c}
.brand-row{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:36px 28px 0 36px;flex-wrap:wrap}
.landscape .brand{color:white;padding:0;font-size:34px}
.landscape .brand span{background:#e3efb5;color:#183d33;display:grid;place-items:center;border-radius:14px;width:46px;height:46px;font-size:29px}
:root[data-theme=dark] .landscape .brand span{background:var(--mint);color:var(--accent);border:1px solid #5c4c29}
.login-theme{min-height:44px;padding:8px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.45);background:rgba(24,61,51,.55);color:#fff;font-size:12px;font-weight:600;white-space:nowrap}
:root[data-theme=dark] .login-theme{border-color:#5c4c29;background:var(--mint);color:var(--accent)}
.login-theme:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.landscape svg{position:absolute;bottom:0;width:100%;height:auto;display:block}
:root[data-theme=dark] .landscape .hill-sun{fill:#d4a74a}
:root[data-theme=dark] .landscape .hill-1{fill:#2c3037}
:root[data-theme=dark] .landscape .hill-2{fill:#22252b}
:root[data-theme=dark] .landscape .hill-3{fill:#181b20}
.access-loading .skeleton{height:44px;margin-top:12px;border-radius:10px}
.access-loading .skeleton.short{width:65%;height:20px}
#accessContent{padding:clamp(32px,5vw,64px);align-self:center;min-width:0}
#accessContent h1{font-size:clamp(26px,3vw,34px);letter-spacing:-1.2px;line-height:1.15;margin:0;color:var(--ink)}
#accessContent p{margin:10px 0 26px;color:var(--muted);font-size:16px}
#loginForm label{display:block;font-weight:600;margin:16px 0 7px}
.password-box{display:flex;border:1px solid var(--muted);border-radius:12px;overflow:hidden;background:var(--surface)}
.password-box:focus-within{outline:3px solid var(--focus);outline-offset:3px}
#access .password-box input{flex:1;min-width:0;border:none;background:transparent;color:inherit;font-size:16px;padding:14px;outline:none}
#access .password-box button{background:transparent;color:var(--accent);padding:0 12px;min-width:48px;display:grid;place-items:center}
#access .password-box button:focus-visible{outline-offset:-4px}
.password-box button[aria-pressed=false] path:last-child{display:none}
#loginButton,#retryLogin{width:100%;min-height:50px;font-size:16px;border-radius:12px;margin-top:22px;background:var(--action-bg);color:var(--action-ink)}
#loginNotice{display:block;color:var(--green);margin-top:12px;font-size:14px}
#loginNotice:empty{margin:0}
#loginError{display:block;color:var(--red);margin-top:12px}
#loginError:empty{margin:0}
@media(max-width:740px){
 #access{padding:0;background:#245c4c;align-items:stretch}
 :root[data-theme=dark] #access{background:#16181c}
 .access-card{grid-template-columns:100%;grid-template-rows:minmax(136px,24dvh) 1fr;border-radius:0;background:none;border:0;box-shadow:none}
 .landscape{min-height:0;overflow:hidden}
 .brand-row{padding:20px 18px 0}
 .landscape .brand{padding:0;font-size:28px}
 .landscape svg{height:min(44vw,100%);bottom:0}
 #accessContent{align-self:stretch;margin-top:-20px;position:relative;background:var(--surface);border-radius:28px 28px 0 0;padding:28px max(22px,calc((100vw - 420px)/2)) max(24px,env(safe-area-inset-bottom))}
}
@media(max-height:620px) and (max-width:740px){.access-card{grid-template-rows:110px 1fr}.landscape svg{width:48%;right:0}}
`;

async function showLogin(){
 const themeBtn=typeof document==='object'?document.getElementById?.('loginTheme'):null;
 if(themeBtn&&!themeBtn.dataset.bound){
  themeBtn.dataset.bound='true';
  themeBtn.onclick=()=>{
   const order=['system','dark','light'];
   const next=order[(order.indexOf(uiPreferences.theme)+1)%order.length];
   storePreferences({...uiPreferences,theme:next});
  };
 }
 if(typeof applyTheme==='function')applyTheme();
 const r=await requestApp('/api/auth');
 const info=await r.json();
 if(!r.ok||typeof info.configured!=='boolean')throw Error('Acesso indisponível');
 const setup=!info.configured;
 const field=(id,label)=>`<label for="${id}">${label}</label>
  <div class="password-box">
   <input id="${id}" type="password" minlength="12" maxlength="128" autocomplete="${setup?'new-password':'current-password'}" required>
   <button type="button" aria-controls="${id}" aria-label="Mostrar ${id==='password'?'senha':'confirmação da senha'}" aria-pressed="false">
    <svg width="23" height="23" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
     <path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3L21 21"/>
    </svg>
   </button>
  </div>`;
 $('#accessContent').innerHTML=`<h1>${setup?'Crie sua senha':'Seu espaço pessoal'}</h1>
  <p>${setup?'Use pelo menos 12 caracteres para proteger seu acesso.':'Entre para acompanhar suas finanças.'}</p>
  <form id="loginForm">
   ${field('password','Senha')}
   ${setup?field('confirmPassword','Confirme a senha'):''}
   <span id="loginNotice" role="status"></span>
   <span id="loginError" role="alert"></span>
   <button id="loginButton" type="submit">${setup?'Criar senha e começar':'Entrar'}</button>
  </form>`;
 const form=$('#loginForm');
 form.onclick=event=>{
  const toggle=event.target.closest('button[aria-controls]');
  if(!toggle)return;
  const input=document.getElementById(toggle.getAttribute('aria-controls'));
  input.type=input.type==='password'?'text':'password';
  toggle.setAttribute('aria-pressed',String(input.type==='text'));
 };
 let lockedUntil=0;
 function countdown(){
  if(!form.isConnected)return;
  const remaining=lockedUntil-Date.now();
  const minutes=Math.ceil(remaining/60000);
  const error=$('#loginError');
  $('#loginButton').disabled=remaining>0;
  const message=remaining>0?'Muitas tentativas. Tente de novo em '+minutes+(minutes===1?' minuto.':' minutos.'):'';
  if(error.textContent!==message)error.textContent=message;
  if(remaining>0)setTimeout(countdown,Math.min(remaining,1000));
 }
 form.onsubmit=async e=>{
  e.preventDefault();
  if($('#loginButton').disabled)return;
  const password=$('#password').value;
  const error=$('#loginError'),notice=$('#loginNotice'),button=$('#loginButton');
  const label=button.textContent;
  error.textContent='';
  if(notice)notice.textContent='';
  if(setup&&password!==$('#confirmPassword').value){
   error.textContent='As senhas não coincidem.';
   $('#confirmPassword').focus();
   return;
  }
  button.disabled=true;
  button.setAttribute('aria-busy','true');
  button.textContent=setup?'Criando senha…':'Entrando…';
  try{
   const response=await requestApp('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password,mode:setup?'setup':'login'})});
   if(response.status===429){
    lockedUntil=Date.now()+(Number(response.headers.get('Retry-After'))||60)*1000;
    countdown();
    return;
   }
   const result=await response.json();
   if(!response.ok){error.textContent=result.error||'Não foi possível entrar.';return}
   await load();
  }catch(err){error.textContent=err.message===offlineMessage?offlineMessage:'Não foi possível conectar. Tente novamente.'}
  finally{button.removeAttribute('aria-busy');button.textContent=label;button.disabled=Date.now()<lockedUntil}
 };
}

function monitorClient(version){
 let last=-Infinity;
 function send(error,message){
  const now=performance.now();
  if(now-last<1000)return;
  last=now;
  const name=['Error','TypeError','SyntaxError','RangeError','ReferenceError'].includes(error?.name)?error.name:'Error';
  const current=document.body?.classList.contains('locked')?'login':
   document.querySelector('#desktopNav [aria-current="page"]')?.dataset.page||'overview';
  const route=['login','overview','transactions','accounts','cards','planning','goals','budgets','subscriptions','debts','wishes','insights','reconciliation','settings','more'].includes(current)?current:'overview';
  const body=JSON.stringify({name,message:message.slice(0,80),route,version});
  fetch('/api/client-error',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body}).catch(()=>{});
 }
 window.addEventListener('error',event=>send(event.error,'Erro na interface'));
 window.addEventListener('unhandledrejection',event=>send(event.reason,'Falha assíncrona não tratada'));
}
