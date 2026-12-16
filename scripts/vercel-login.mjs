import {memberPanel} from './member-panel.mjs';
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
 replaceOnce(block,showLogin.toString()+'\n'+memberPanel.toString());
 replaceOnce('migrationPending=v.data.schemaVersion', "window.bolsoMember=r.headers.get('X-Bolso-Member');migrationPending=v.data.schemaVersion");
 replaceOnce('try{return await fetch(url,options)}',"if(window.bolsoMember&&options?.method==='PUT')options.headers['X-Bolso-Member']=window.bolsoMember;try{return await fetch(url,options)}");
 replaceOnce('</head>','<script>('+monitorClient.toString()+')('+JSON.stringify(version)+')</script></head>');
 replaceOnce('/* vercel-ready */', "document.body.classList.remove('locked');if($('#loginForm'))$('#title').focus();$('#access').remove();if(window.bolsoMember&&!document.getElementById('members'))memberPanel();document.dispatchEvent(new Event('bolso:ready'));");
 replaceOnce('/* vercel-load-error */', "if($('#accessContent')){$('#accessContent').innerHTML='<p role=\"alert\"></p><button id=\"retryLogin\">Tentar novamente</button>';$('#accessContent p').textContent=e.message===offlineMessage?offlineMessage:'Não foi possível conectar ao Bolso.';$('#retryLogin').onclick=load;return}");
 if(!html.includes('await showLogin()'))throw Error('Login Vercel: chamada ausente');
 return html;
}

const accessPage=`<main id="access">
 <div class="access-card">
  <div class="landscape">
   <div class="brand"><span aria-hidden="true">b.</span>bolso</div>
   <svg viewBox="0 0 400 220" aria-hidden="true" preserveAspectRatio="none">
    <circle cx="284" cy="95" r="42" fill="#e3efb5"/>
    <path d="M0 120 Q70 65 198 126 T400 75 V220 H0" fill="#80ac91"/>
    <path d="M0 160 Q110 180 222 115 T400 87 V220 H0" fill="#427d65"/>
    <path d="M0 110 Q65 85 215 155 T400 123 V220 H0" fill="#183d33"/>
   </svg>
  </div>
  <div id="accessContent"><p role="status">Abrindo o Bolso…</p></div>
 </div>
</main>`;

const accessStyle=`
#members{width:min(94vw,540px);padding:24px;max-height:88dvh;overflow:auto;overflow-wrap:anywhere;color:var(--ink);background:var(--surface)}
#members section,#members form{display:grid;gap:10px;padding:14px 0;border-top:1px solid var(--line)}
#members input,#loginForm>input{display:block;width:100%;min-width:0;margin:6px 0 10px;padding:12px;border:1px solid var(--muted);border-radius:10px;color:var(--ink);background:var(--surface)}
#members input[type=checkbox]{display:inline-block;width:20px;height:20px;vertical-align:middle;margin:0 8px 0 0;padding:0}
#members button{white-space:normal;height:auto;min-height:44px}
body.locked{margin:0;padding:0;background:var(--mint)}
body.locked>:not(#access){display:none!important}
#access{display:grid;place-items:center;min-height:100vh;min-height:100dvh;padding:32px 20px;color:var(--ink)}
.access-card{width:min(100%,900px);display:grid;grid-template-columns:45% 55%;overflow:hidden;border-radius:28px;background:var(--surface);box-shadow:0 18px 60px #0d38241a}
.landscape{position:relative;background:#245c4c;min-height:460px}
.landscape .brand{position:relative;z-index:1;color:white;padding:40px;font-size:34px}
.landscape .brand span{background:#e3efb5;color:#183d33;display:grid;place-items:center;border-radius:14px;width:46px;height:46px;font-size:29px}
.landscape svg{position:absolute;bottom:0;width:100%;height:auto;display:block}
#accessContent{padding:clamp(32px,5vw,64px);align-self:center;min-width:0}
#accessContent h1{font-size:clamp(26px,3vw,34px);letter-spacing:-1.2px;line-height:1.15;margin:0;color:var(--ink)}
#accessContent p{margin:10px 0 26px;color:var(--muted);font-size:16px}
#loginForm label{display:block;font-weight:600;margin:16px 0 7px}
.password-box{display:flex;border:1px solid var(--muted);border-radius:12px;overflow:hidden;background:var(--surface)}
.password-box:focus-within{outline:3px solid var(--focus);outline-offset:3px}
#access .password-box input{flex:1;min-width:0;border:none;background:transparent;color:inherit;font-size:16px;padding:14px;outline:none}
#access .password-box button{background:transparent;color:var(--green);padding:0 12px;min-width:48px;display:grid;place-items:center}
#access .password-box button:focus-visible{outline-offset:-4px}
.password-box button[aria-pressed=false] path:last-child{display:none}
#loginButton,#retryLogin{width:100%;min-height:50px;font-size:16px;border-radius:12px;margin-top:22px}
#loginError{display:block;color:var(--red);margin-top:12px}
#loginError:empty{margin:0}
@media(max-width:740px){
 #access{padding:0;background:#245c4c;align-items:stretch}
 .access-card{grid-template-columns:100%;grid-template-rows:minmax(190px,36dvh) 1fr;border-radius:0;background:none}
 .landscape{min-height:0;overflow:hidden}
 .landscape .brand{padding:24px;font-size:30px}
 .landscape svg{height:min(56vw,100%);bottom:0}
 #accessContent{align-self:stretch;margin-top:-24px;position:relative;background:var(--surface);border-radius:28px 28px 0 0;padding:36px max(22px,calc((100vw - 420px)/2)) max(24px,env(safe-area-inset-bottom))}
}
@media(max-height:620px) and (max-width:740px){.access-card{grid-template-rows:115px 1fr}.landscape svg{width:48%;right:0}}
`;

async function showLogin(){
 const r=await requestApp('/api/auth');
 const info=await r.json();
 if(!r.ok||typeof info.configured!=='boolean')throw Error('Acesso indisponível');
 const link=info.multiuser&&location.hash.match(/^#(invite|reset)=([0-9a-f]{64})$/);
 if(link)history.replaceState(null,'',location.pathname);
 const recovering=info.multiuser&&location.hash==='#recuperar';
 const setup=recovering||!!link||!info.configured;
 const field=(id,label)=>`<label for="${id}">${label}</label>
  <div class="password-box">
   <input id="${id}" type="password" minlength="12" maxlength="128" autocomplete="${setup?'new-password':'current-password'}" required>
   <button type="button" aria-controls="${id}" aria-label="Mostrar ${id==='password'?'senha':'confirmação da senha'}" aria-pressed="false">
    <svg width="23" height="23" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
     <path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3L21 21"/>
    </svg>
   </button>
  </div>`;
 $('#accessContent').innerHTML=`<h1>${recovering||link?.[1]==='reset'?'Redefina sua senha':setup?'Crie sua senha':'Seu espaço pessoal'}</h1>
  <p>${setup?'Use pelo menos 12 caracteres para proteger seu acesso.':'Entre para acompanhar suas finanças.'}</p>
  <form id="loginForm">
   ${link?.[1]==='invite'?'<label for="memberName">Seu nome</label><input id="memberName" autocomplete="name" maxlength="80" required>':''}
   ${info.multiuser?'<label for="memberEmail">E-mail</label><input type="email" id="memberEmail" autocomplete="username" maxlength="254" required>':''}
   ${recovering?'<label for="recoveryCode">Código de recuperação</label><input id="recoveryCode" autocomplete="off" maxlength="64" required><p>Use o código salvo em Minha conta e acessos. Sem o código, procure o administrador.</p>':''}
   ${field('password',recovering?'Nova senha':'Senha')}
   ${setup?field('confirmPassword','Confirme a senha'):''}
   <span id="loginError" role="alert"></span>
   <button id="loginButton" type="submit">${recovering?'Redefinir senha':setup?'Criar senha e começar':'Entrar'}</button>
  </form>${info.multiuser?recovering||link?'<a href="/">Voltar ao login</a>':'<p>Cadastro por convite.</p><a id="forgot" href="#recuperar">Esqueci minha senha</a>':''}`;
 if(info.multiuser&&$('#forgot'))$('#forgot').onclick=e=>{e.preventDefault();form.inert=true;form.setAttribute('aria-busy','true');history.replaceState(null,'','#recuperar');showLogin().catch(()=>location.reload())};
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
  const error=$('#loginError'),button=$('#loginButton');
  error.textContent='';
  if(setup&&password!==$('#confirmPassword').value){
   error.textContent='As senhas não coincidem.';
   $('#confirmPassword').focus();
   return;
  }
  button.disabled=true;
  try{
   const response=await requestApp('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(info.multiuser?{password,email:$('#memberEmail').value,name:$('#memberName')?.value,mode:recovering?'recoverSelf':link?.[1]||'login',code:recovering?$('#recoveryCode').value:link?.[2]}:{password,mode:setup?'setup':'login'})});
   if(response.status===429){
    lockedUntil=Date.now()+(Number(response.headers.get('Retry-After'))||60)*1000;
    countdown();
    return;
   }
   const result=await response.json();
   if(!response.ok){error.textContent=result.error||'Não foi possível entrar.';return}
   if(recovering){
    history.replaceState(null,'','/');
    await showLogin();
    $('#loginError').textContent='Senha redefinida. Entre com a nova senha.';
    $('#memberEmail').focus();
    return;
   }
   await load();
  }catch(err){error.textContent=err.message===offlineMessage?offlineMessage:'Não foi possível conectar. Tente novamente.'}
  finally{button.disabled=Date.now()<lockedUntil}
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
