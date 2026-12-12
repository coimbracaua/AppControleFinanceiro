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
 replaceOnce(block,`async function showLogin(){
 const r=await fetch('/api/auth'), info=await r.json();
 const setup=!info.configured;
 $('#status').classList.remove('hidden');
 $('#status').innerHTML='<strong>'+ (setup?'Bem-vindo ao seu Bolso.':'Seu espaço é privado.') +'</strong><p style="margin-top:6px">'+(setup?'Crie uma senha pessoal para proteger seu financeiro. Use pelo menos 12 caracteres.':'Digite sua senha para acessar seus registros.')+'</p><form id="loginForm" style="display:grid;gap:12px;max-width:360px;margin-top:15px"><label>Senha<input style="display:block;width:100%" id="password" type="password" minlength="12" maxlength="128" autocomplete="'+(setup?'new-password':'current-password')+'" required></label>'+(setup?'<label>Confirme a senha<input style="display:block;width:100%" id="confirmPassword" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label>':'')+'<button id="loginButton">'+(setup?'Criar senha e começar':'Entrar')+'</button><span id="loginError" role="alert"></span></form>';
 $('#loginForm').onsubmit=async e=>{e.preventDefault();const password=$('#password').value;$('#loginError').textContent='';if(setup&&password!==$('#confirmPassword').value){$('#loginError').textContent='As senhas não coincidem.';return}$('#loginButton').disabled=true;try{const response=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password,mode:setup?'setup':'login'})});const result=await response.json();if(!response.ok)throw Error(result.error);await load()}catch(err){$('#loginError').textContent=err.message}finally{if($('#loginButton'))$('#loginButton').disabled=false}};
}
`);
 if(!html.includes('await showLogin()'))throw Error('Login Vercel: chamada ausente');
 replaceOnce('href="/signout-with-chatgpt?return_to=/"','href="#" id="logout"');
 replaceOnce("const b=e.target.closest('button');",`if(e.target.closest('#logout')){e.preventDefault();fetch('/api/auth',{method:'DELETE'}).then(()=>location.reload());return}const b=e.target.closest('button');`);
 return html;
}
