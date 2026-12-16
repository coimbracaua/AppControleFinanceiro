export function memberPanel(){
 const dialog=document.createElement('dialog');
 dialog.id='members';
 dialog.setAttribute('aria-labelledby','membersTitle');
 document.body.append(dialog);
 dialog.addEventListener('close',()=>dialog.replaceChildren());
 let profile;
 const el=(tag,text,parent=dialog)=>{
  const node=document.createElement(tag);
  node.textContent=text;
  parent.append(node);
  return node;
 };
 const button=(label,fn,parent)=>{
  const b=el('button',label,parent);
  b.type='button';b.className='secondary';b.onclick=fn;
  return b;
 };
 const date=value=>new Date(value).toLocaleString('pt-BR');
 async function refresh(removedId){
  const r=await requestApp('/api/auth'),info=await r.json();
  if(!r.ok||info.me?.id!==window.bolsoMember){location.reload();return}
  if(removedId&&(!Array.isArray(info.users)||info.users.some(u=>u.id===removedId))){
   throw Error('O perfil ainda aparece na lista. A exclusão não foi confirmada.');
  }
  profile=info.me;
  const avatar=document.querySelector('.topright .avatar');
  if(avatar){
   avatar.textContent=profile.name.slice(0,2).toUpperCase();
   avatar.previousElementSibling.textContent=profile.name.split(' ')[0].slice(0,18);
  }
  dialog.replaceChildren();
  const title=el('h2','Minha conta');title.id='membersTitle';
  button('Fechar',()=>dialog.close());
  const status=el('p','');status.setAttribute('role','status');
  async function submit(mode,data,ask,feedback=status){
   if(ask&&!window.confirm(ask))return;
   if(dialog.hasAttribute('aria-busy'))return;
   dialog.setAttribute('aria-busy','true');
   if(mode==='erase'){
    status.textContent='';
    feedback.textContent='Verificando a exclusão…';
   }
   try{
    const r=await requestApp('/api/auth',{method:'POST',headers:{'Content-Type':'application/json','X-Bolso-Member':profile.id},body:JSON.stringify({mode,...data})});
    const result=await r.json();
    if(!r.ok)throw Error(result.error);
    if(mode==='password'){location.reload();return}
    if(mode==='erase'&&(result.ok!==true||result.removedId!==data.id)){
     throw Error('O servidor não confirmou a exclusão deste perfil. Atualize a lista.');
    }
    await refresh(mode==='erase'?data.id:undefined);
    const message=dialog.querySelector('[role=status]');
    message.textContent=result.code?'Link de uso único válido até '+date(result.expires)+'. Compartilhe em particular.':'Atualizado.';
    if(result.recovery){
     message.textContent='Guarde este código em um gerenciador de senhas. Ele só aparece agora e vale uma vez, até '+date(result.expires)+'.';
     const input=el('input','',message);input.readOnly=true;input.setAttribute('aria-label','Código de recuperação');
     input.value=result.recovery.match(/.{5}/g).join('-');
     button('Copiar código',async e=>{
      input.select();
      try{await navigator.clipboard.writeText(input.value);e.target.textContent='Copiado'}catch{input.focus();input.select()}
     },message);
     input.focus();
    }
    if(mode==='erase')message.textContent='Conta e dados financeiros excluídos. Perfil removido: '+data.email.trim().toLowerCase();
    if(result.code){
     const link=el('input','',message);link.readOnly=true;link.setAttribute('aria-label','Link privado');
     link.value=location.origin+'/#'+(mode==='issue'?'invite':'reset')+'='+result.code;
     button('Copiar link',async e=>{
      link.select();
      try{await navigator.clipboard.writeText(link.value);e.target.textContent='Copiado'}catch{link.focus();link.select()}
     },message);
    }
    dialog.scrollTop=0;
   }catch(e){
    feedback.textContent=e.message||'Não foi possível confirmar a operação.';
    feedback.scrollIntoView({block:'nearest'});
   }
   finally{dialog.removeAttribute('aria-busy')}
  }
  function form(mode,title,fields,parent,extra={},ask){
   const f=el('form','',parent);
   for(const [key,label,type,value] of fields){
    const input=el('input','',el('label',label,f));
    input.name=key;input.type=type;input.required=true;input.value=value||'';
    input.maxLength=type==='password'?128:type==='email'?254:80;
    if(type==='password'){input.minLength=12;input.autocomplete=key==='current'?'current-password':'new-password'}
   }
   if(mode==='erase'){
    const label=el('label','',f);
    const check=el('input','',label);
    check.type='checkbox';check.required=true;
    label.append(document.createTextNode('Confirmo a exclusão permanente desta conta e de seus dados.'));
   }
   el('button',title,f).className='primary';
   const feedback=mode==='erase'?el('p','',f):status;
   if(mode==='erase')feedback.setAttribute('role','alert');
   f.onsubmit=e=>{
    e.preventDefault();
    const data={...Object.fromEntries(new FormData(f)),...extra};
    if(mode==='erase')f.elements.current.value='';
    submit(mode,data,ask,feedback);
   };
  }
  el('p',profile.email);
  form('profile','Atualizar nome',[['name','Nome','text',profile.name]]);
  form('password','Trocar senha e sair de todos os dispositivos',[['current','Senha atual','password'],['password','Nova senha (mínimo de 12 caracteres)','password']]);
  el('h3','Recuperação de senha');
  el('p','Gere seu código antes de perder a senha. Um novo código substitui o anterior. Trocar a senha ou suspender a conta invalida o código.');
  form('generateRecovery','Gerar código de recuperação',[['current','Confirme sua senha','password']],dialog,{},'Substituir o código de recuperação anterior?');
  el('h3','Sessões ativas');
  for(const s of info.sessions){
   const row=el('section',s.device+' · '+date(s.created));
   if(s.id===profile.sid)el('strong','Este dispositivo',row);
   else button('Encerrar sessão',()=>submit('disconnect',{id:s.id}),row);
  }
  if(!profile.admin)return;
  el('h3','Convites');
  el('p','O convite vale por 48 horas. Um novo link substitui o anterior.');
  form('issue','Gerar convite',[['email','E-mail do convidado','email']]);
  for(const l of info.links){
   const row=el('section',(l.purpose==='reset'?'Recuperação':'Convite')+' · '+l.email+' · até '+date(l.expires));
   button('Revogar link',()=>submit('cancel',{id:l.id}),row);
  }
  el('h3','Pessoas');
  for(const u of info.users){
   const row=el('section',u.name+' · '+u.email);
   el('p',(u.enabled?'Ativo':'Suspenso · Dados preservados')+(u.last_login?' · Último acesso em '+date(u.last_login):''),row);
   button(u.enabled?'Suspender':'Reativar',()=>submit(u.enabled?'disable':'enable',{id:u.id},'Alterar o acesso de '+u.name+'?'),row);
   if(!u.enabled){
    const box=el('details','',row);
    el('summary','Excluir definitivamente',box);
    el('p','Esta ação apaga o perfil, as sessões, os links, o histórico de importações e todos os dados financeiros desta pessoa. Não pode ser desfeita.',box);
    form('erase','Excluir conta e dados',[['email','Digite o e-mail da conta suspensa','email'],['current','Sua senha de administrador','password']],box,{id:u.id});
    box.ontoggle=()=>{if(!box.open)box.querySelector('form').reset()};
    box.querySelector('button').className='secondary danger';
   }
   if(u.enabled){
    button('Encerrar sessões',()=>submit('revoke',{id:u.id},'Desconectar '+u.name+'?'),row);
    button('Recuperar senha',()=>submit('recover',{email:u.email},'Confirmou a identidade de '+u.name+'? O link permite trocar a senha por 30 minutos.'),row);
   }
  }
 }
 function attach(){
  const logout=document.querySelector('#logout');
  if(!logout||document.querySelector('#openMembers'))return;
  const b=button('Minha conta e acessos',async()=>{
   try{await refresh();dialog.showModal()}catch{toast('Não foi possível carregar a conta.')}
  },logout.parentElement);
  b.id='openMembers';logout.before(b);
 }
 new MutationObserver(attach).observe(document.querySelector('#view'),{childList:true,subtree:true});
 attach();
 refresh().catch(()=>toast('Não foi possível carregar o perfil.'));
}
