(() => {
  const button=document.querySelector('#installApp');
  const dialog=document.querySelector('#installDialog');
  const nativeButton=document.querySelector('#nativeInstall');
  const updateButton=document.querySelector('#updateApp');
  const updateDialog=document.querySelector('#updateDialog');
  const updateConfirm=document.querySelector('#confirmUpdate');
  const updateStatus=document.querySelector('#updateStatus');
  const instructions=document.querySelector('#installInstructions');
  const feedback=document.querySelector('#installFeedback');
  let promptEvent=null,waitingWorker=null,updateRequested=false,installRequested=false,installTimer=null;
  const canonicalHost=document.querySelector('#canonicalInstall').origin;
  const alternateHost=location.origin!==canonicalHost;
  const locked=()=>document.body.classList.contains('locked');
  const address=document.querySelector('#installAddress'),apkDownload=document.querySelector('#apkDownload');
  const title=document.querySelector('#installTitle'),summary=document.querySelector('#installSummary');
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const android=/Android/.test(navigator.userAgent);
  const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true||new URLSearchParams(location.search).get('source')==='android-apk'||document.referrer.startsWith('android-app://br.com.coimbracaua.bolso');
  const sync=()=>{
    const installed=standalone(), label=installed?'Aplicativo instalado — ver opções':'Instalar o Bolso';
    button.hidden=false;button.setAttribute('aria-label',label);button.title=label;
    title.textContent=installed?'Bolso instalado':'Instalar o Bolso';
    summary.textContent=installed?'O Bolso já está instalado neste dispositivo.':alternateHost?'Instale a versão oficial do Bolso.':android||ios?'Abra o Bolso pela tela inicial.':'Abra o Bolso em uma janela própria.';
    nativeButton.hidden=installed||!promptEvent||alternateHost;
    address.hidden=installed||!alternateHost;
    instructions.hidden=installed||alternateHost;
    if(apkDownload)apkDownload.hidden=installed||!android;
  };
  instructions.innerHTML=ios
    ? '<strong>No iPhone ou iPad</strong><ol><li>Abra esta página no <b>Safari</b>.</li><li>Toque em <b>Compartilhar</b> e <b>Adicionar à Tela de Início</b>.</li><li>Se aparecer, ative <b>Abrir como App</b> e toque em <b>Adicionar</b>.</li></ol>'
    : android
    ? '<strong>No Chrome para Android</strong><ol><li>Abra o menu <b>⋮</b> do navegador.</li><li>Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li><li>Confirme e procure o Bolso na lista de apps.</li></ol>'
    : '<strong>No computador</strong><ol><li>Abra esta página no <b>Chrome ou Edge</b>.</li><li>Use o ícone de instalação na barra de endereços ou procure <b>Instalar Bolso</b> no menu.</li></ol>';
  button.addEventListener('click',()=>{if(locked()||dialog.open)return;sync();dialog.showModal();if(installRequested&&!standalone())feedback.textContent=android?'Solicitação enviada. Procure o Bolso na lista de aplicativos.':'Solicitação enviada ao navegador.'});
  document.querySelector('#closeInstall').addEventListener('click',()=>dialog.close());
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event;sync()});
  nativeButton.addEventListener('click',async()=>{
    if(!promptEvent||alternateHost||locked())return;
    const current=promptEvent;promptEvent=null;sync();
    try{await current.prompt();const result=await current.userChoice;if(result.outcome==='accepted'){installRequested=true;feedback.textContent=android?'Solicitação enviada. Procure o Bolso na lista de aplicativos.':'Solicitação enviada ao navegador.';installTimer=setTimeout(()=>{if(!standalone())feedback.textContent='Se a instalação ainda estiver pendente, confira a conexão e tente pelo menu do navegador.'},30000)}else feedback.textContent='Você pode instalar depois pelo menu do navegador.'}
    catch{feedback.textContent='Use as instruções abaixo para instalar pelo navegador.'}
  });
  window.addEventListener('appinstalled',()=>{promptEvent=null;installRequested=true;sync();feedback.textContent=android?'Instalação aceita. Procure o Bolso na lista de aplicativos.':'Instalação aceita pelo navegador.'});
  matchMedia('(display-mode: standalone)').addEventListener('change',sync);
  sync();
  function onReady(){
    if(locked())return;
    const url=new URL(location.href);
    if(url.searchParams.get('install')==='1'){
      url.searchParams.delete('install');
      history.replaceState(history.state,'',url);
      button.click();
    }
    showUpdateWhenReady();
  }
  let pendingNotice=false,lastNotifiedWorker=null,activationTimer=null;
  if(locked())document.addEventListener('bolso:ready',onReady,{once:true});
  else onReady();
  if(!('serviceWorker' in navigator)||!window.isSecureContext)return;
  function showUpdateWhenReady(){
    if(locked()||!pendingNotice||document.visibilityState==='hidden'||document.querySelector('dialog[open]'))return;
    pendingNotice=false;
    updateDialog.showModal();
  }
  function offerUpdate(worker){
    waitingWorker=worker;
    updateButton.hidden=false;
    feedback.textContent='Uma nova versão está disponível. Salve seus lançamentos antes de atualizar.';
    if(lastNotifiedWorker!==worker){
      lastNotifiedWorker=worker;
      pendingNotice=true;
      showUpdateWhenReady();
    }
  }
  // Wait until an open financial or installation dialog has closed.
  document.addEventListener('close',showUpdateWhenReady,true);
  document.querySelector('#laterUpdate').addEventListener('click',()=>updateDialog.close());
  updateButton.addEventListener('click',()=>{
    pendingNotice=true;
    dialog.close();
    showUpdateWhenReady();
  });
  updateDialog.addEventListener('cancel',event=>{if(updateRequested)event.preventDefault()});
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(updateRequested){clearTimeout(activationTimer);location.reload()}
  });
  updateConfirm.addEventListener('click',()=>{
    if(!waitingWorker||updateRequested)return;
    updateRequested=true;
    updateConfirm.disabled=true;
    document.querySelector('#laterUpdate').disabled=true;
    updateStatus.textContent='Atualizando…';
    const failed=()=>{
      updateRequested=false;
      updateConfirm.disabled=false;
      document.querySelector('#laterUpdate').disabled=false;
      updateStatus.textContent='Não foi possível concluir a atualização. Tente novamente ou reabra o aplicativo.';
    };
    try{
      waitingWorker.postMessage({type:'SKIP_WAITING'});
      activationTimer=setTimeout(failed,15000);
    }catch{failed()}
  });
  window.addEventListener('load',async()=>{
    try{
      const registration=await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
      if(registration.waiting)offerUpdate(registration.waiting);
      const watch=worker=>{
        if(!worker)return;
        const changed=()=>{
          if(worker.state==='installed'&&registration.waiting&&navigator.serviceWorker.controller)offerUpdate(registration.waiting);
        };
        worker.addEventListener('statechange',changed);
        changed();
      };
      registration.addEventListener('updatefound',()=>watch(registration.installing));
      watch(registration.installing);
      let checking=false;
      const check=async()=>{
        showUpdateWhenReady();
        if(checking||document.visibilityState==='hidden'||!navigator.onLine)return;
        checking=true;
        try{await registration.update()}catch{/* Retry when online or visible again. */}finally{checking=false}
      };
      window.addEventListener('focus',check);
      window.addEventListener('online',check);
      document.addEventListener('visibilitychange',check);
      setInterval(check,5*60*1000);
    }catch(error){console.warn('Bolso: instalação offline indisponível.',error);feedback.textContent='Para instalar, mantenha a conexão ativa e entre na sua conta Vercel se solicitado. Depois recarregue a página.'}
  });
})();
