import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';

const html=await withSpreadsheet(await readFile(new URL('../app.html',import.meta.url),'utf8'));
const date=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
function fixture(empty){
 const data={schemaVersion:2,accounts:[],transactions:[],goals:[]};
 if(!empty){
  data.accounts.push({id:'a',name:'Conta teste',initial:100000});
  for(const status of ['planned','realized'])data.transactions.push({
   id:status,status,date,realizedDate:status==='planned'?null:date,amount:12050,account:'a',
   type:'expense',category:'Outros',goal:null,description:status==='planned'?'Previsto teste':'Mercado'
  });
 }
 return data;
}
const lum=color=>color.match(/\d+/g).slice(0,3).reduce((total,n,i)=>{
  const v=n/255;
  return total+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 },.05);
async function contrast(page,selector,pseudo=null){
 const colors=await page.locator(selector).first().evaluate((el,pseudo)=>{
  const c=getComputedStyle(el,pseudo);
  return [c.color,c.backgroundColor,c.outlineColor,c.borderTopColor,getComputedStyle(el).backgroundColor];
 },pseudo);

 return (i,j)=>{const ratio=lum(colors[i])/lum(colors[j]);return +Math.max(ratio,1/ratio).toFixed(2)};
}
test('Padrão visual no Chrome',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 for(const width of [360,1280])for(const colorScheme of ['light','dark']){
  await t.test(width+' '+colorScheme,async t=>{
   const mobile=width===360;
   const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:mobile?800:900},colorScheme,reducedMotion:'reduce'});
   t.after(()=>page.close());
   page.setDefaultTimeout(4000);
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   let empty=false;
   await routeLocal(page,'http://localhost',route=>{
    const url=route.request().url();
    if(url==='http://localhost/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
    if(url==='http://localhost/api/state')return route.fulfill({json:{revision:1,data:fixture(empty)}});
    return route.abort();
   });
   const $=s=>page.locator(s);
   const key=k=>page.keyboard.press(k);
   const shot=async name=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth),name);
    assert.equal(await $('select:not(.ui-native)').count(),0);
    if(process.env.BOLSO_UI_SHOTS){
     if(name==='ajustes'){
      await page.setViewportSize({width,height:await page.evaluate(()=>document.documentElement.scrollHeight)});
      await page.evaluate(()=>window.scrollTo(0,0));
     }
     await page.screenshot({path:process.env.BOLSO_UI_SHOTS+'/'+width+'-'+colorScheme+'-'+name+'.png',animations:'disabled',fullPage:false});
     if(name==='ajustes')await page.setViewportSize({width,height:mobile?800:900});
    }
   };
   const go=async name=>{
    if(mobile)await $('.bottom-nav [data-page=more]').click();
    await $((mobile?'#view':'#desktopNav')+' [data-page="'+name+'"]').click();
   };
   await page.goto('http://localhost/');
   await $('#view .cards').first().waitFor();
   await shot('mes');
   assert.match(await $('#month').inputValue(),/^\d{4}-\d{2}$/);
   assert.ok(await $('#month').evaluate(el=>{
    const original=el.showPicker;
    el.showPicker=function(){original.call(this);this.dataset.opened='yes'};
    return el.type==='month'&&getComputedStyle(el).backgroundImage.includes('image/svg+xml');
   }));
   await $('#month').click();
   assert.equal(await $('#month').getAttribute('data-opened'),'yes');
   await key('Escape');
   if(mobile){
    await $('.bottom-nav [data-page=more]').click();
    await shot('mais');
    await $('.bottom-nav [data-page=overview]').click();
   }else{
    const toggle=$('#sidebarToggle');
    assert.equal(await toggle.innerText(),'');
    assert.equal(await toggle.getAttribute('aria-label'),'Recolher menu');
    await toggle.hover();
    await $('.ui-tooltip.visible').waitFor();
    assert.equal(await $('.ui-tooltip').innerText(),'Recolher menu');
    await page.mouse.move(0,0);
    await key('Escape');
    await $('#themeControl').focus();
    await key('Tab');
    assert.ok(await toggle.evaluate(el=>document.activeElement===el));
    await $('.ui-tooltip.visible').waitFor();
    await page.emulateMedia({reducedMotion:'no-preference'});
    const checkSlide=async()=>assert.ok(await $('#desktopNav').evaluate(async nav=>{
     const slide=nav.getAnimations().find(a=>a.transitionProperty==='width');
     if(!slide)return false;
     await slide.finished;
     return true;
    }));
    const rotation=()=>$('#sidebarToggle svg').evaluate(el=>getComputedStyle(el).transform);
    const before=await rotation();
    const bounds=await toggle.boundingBox();
    assert.ok(bounds.width>=44&&bounds.height>=44);
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-label'),'Expandir menu');
    await checkSlide();
    assert.notEqual(await rotation(),before);
    await page.mouse.move(500,300);
    await $('.ui-tooltip.visible').waitFor({state:'hidden',timeout:1500});
    await $('#desktopNav').evaluate(nav=>Promise.all(nav.getAnimations().map(a=>a.finished)));
    assert.ok(await $('#desktopNav').evaluate(nav=>{
     const center=el=>el.getBoundingClientRect().x+el.getBoundingClientRect().width/2;
     return nav.scrollWidth===nav.clientWidth && [...nav.querySelectorAll('button svg')].every(svg=>Math.abs(center(svg)-center(nav.querySelector('#sidebarToggle')))<1);
    }));
    await page.reload();
    await $('#desktopNav.collapsed [data-page=overview]').waitFor();
    await $('#desktopNav [data-page=accounts]').hover();
    await $('.ui-tooltip.visible').waitFor();
    assert.equal(await $('.ui-tooltip').innerText(),'Contas');
    await shot('recolhido');
    await key('Escape');
    await $('#sidebarToggle').click();
    await checkSlide();
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await $('#sidebarToggle').getAttribute('aria-expanded'),'true');
   }
   await $('#view [data-action=preferences]').click();
   const cb=$('#fields input[type=checkbox]').first();
   await cb.focus();
   await key('Space');
   assert.equal(await cb.isChecked(),false);
   const border=(await contrast(page,'#fields input[type=checkbox]'))(3,1);
   await $('#fields label.check-field').first().click();
   assert.ok(await cb.isChecked());
   const mark=(await contrast(page,'#fields input[type=checkbox]','::after'))(1,4);
   await shot('checkbox');
   await key('Escape');
   const checkRecords=async()=>{
    const lists=$('#view .record-list');
    assert.ok(await lists.count());
    for(const list of await lists.all()){
     assert.ok(await list.evaluate(el=>el.scrollWidth===el.clientWidth));
     assert.equal(await list.locator('tbody tr').first().evaluate(el=>getComputedStyle(el).display),mobile?'grid':'table-row');
     assert.equal(await list.locator('td:not([data-heading])').count(),0);
    }
   };
   await checkRecords();
   await $(mobile?'.bottom-nav .quick-add':'#newTx').click();
   assert.equal(await $('#save').innerText(),'Registrar lançamento');
   for(let i=0;i<16;i++){
    await key('Tab');
    if(await $('#save').evaluate(el=>document.activeElement===el))break;
    assert.ok(await page.evaluate(()=>{
     const el=document.activeElement;
     if(!el.closest('#fields'))return true;
     const rect=el.getBoundingClientRect(),box=document.querySelector('#fields').getBoundingClientRect();
     return rect.top>=box.top-1&&rect.bottom<=box.bottom+1;
    }),'O controle focado precisa caber na área visível dos campos');
   }
   await $('#save').click();
   assert.ok(await $('#fields .field-error').isVisible());
   assert.ok(await $('#formError').evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return rect.height>0&&rect.bottom<=document.querySelector('#save').getBoundingClientRect().top&&rect.top>=document.querySelector('#fields').getBoundingClientRect().bottom;
   }));
   await $('#fields [name=description]').fill('Teste');
   assert.equal(await $('.field-error').count(),0);
   assert.equal(await $('#formError').innerText(),'');
   await key('Escape');
   await go('transactions');
   await checkRecords();
   const status=$('#statusFilter + .ui-select');
   await status.focus();
   await key('Enter');
   await $('.ui-list').waitFor();
   const selected=await contrast(page,'.ui-list [aria-selected=true]');
   const focus=(await contrast(page,'#statusFilter + .ui-select'))(2,1);
   const text=selected(0,1);
   await key('ArrowDown');
   assert.ok(await status.evaluate(el=>document.activeElement===el&&getComputedStyle(el).outlineStyle==='solid'&&
    document.getElementById(el.getAttribute('aria-activedescendant'))===document.querySelector('.ui-list .pointed')));
   assert.equal(await $('.ui-list .pointed').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
   assert.equal(await $('.ui-list [aria-selected=true] svg').count(),1);
   assert.ok((await contrast(page,'.ui-list .pointed'))(0,1)>=4.5);
   await shot('seletor');
   await key('Enter');
   assert.equal(await $('#statusFilter').inputValue(),'realized');
   assert.match(await $('#results').innerText(),/Mercado/);
   assert.doesNotMatch(await $('#results').innerText(),/Previsto teste/);
   await status.press('ArrowDown');
   await $('.ui-list').waitFor();
   await key('Escape');
   assert.ok(await status.evaluate(el=>el===document.activeElement));
   await status.press('Space');
   await $('.ui-list').waitFor();
   for(const [letter,value] of [['End','Previstos'],['Home','Todas as situações'],['r','Realizados']]){
    await key(letter);
    assert.equal(await $('.ui-list .pointed').innerText(),value);
   }
   await key('Tab');
   assert.equal(await $('.ui-list').count(),0);
   await $('[data-edit-tx=realized]').click();
   await $('#closeModal').focus();
   await $('.ui-tooltip.visible').waitFor();
   const tooltip=(await contrast(page,'.ui-tooltip'))(0,1);
   await shot('tooltip');
   console.log({width,colorScheme,focus,text,border,mark,tooltip});
   assert.ok(focus>=3&&text>=4.5&&border>=3&&mark>=3&&tooltip>=4.5);
   await key('Escape');
   await go('goals');
   await $('#view [data-action=goal]').click();
   assert.equal(await $('#save').innerText(),'Criar reserva');
   await $('#fields [name=icon] + .ui-select').click();
   await $('.ui-list').waitFor();
   assert.equal(await $('.ui-list [role=option] svg:first-child').count(),5);
   await shot('simbolo');
   await key('Escape');
   await key('Escape');
   await $('#view [data-info=info-goals]').click();
   assert.ok(await $('#info-goals').evaluate(el=>el.open));
   const summary=$('#info-goals summary');
   assert.ok(await summary.evaluate(el=>el===document.activeElement));
   const duration=()=>summary.evaluate(el=>parseFloat(getComputedStyle(el.querySelector('svg')).transitionDuration));
   const contentDuration=()=>summary.evaluate(el=>{
    if(!CSS.supports('selector(details::details-content)')||!CSS.supports('interpolate-size:allow-keywords'))return null;
    return parseFloat(getComputedStyle(el.parentElement,'::details-content').transitionDuration);
   });
   assert.equal(await duration(),0);
   if(await contentDuration()!==null)assert.equal(await contentDuration(),0);
   await key('Enter');
   assert.equal(await $('#info-goals').evaluate(el=>el.open),false);
   await key('Space');
   assert.ok(await $('#info-goals').evaluate(el=>el.open));
   await page.emulateMedia({reducedMotion:'no-preference'});
   assert.ok(await duration()>0);
   if(await contentDuration()!==null)assert.ok(await contentDuration()>0);
   await page.emulateMedia({reducedMotion:'reduce'});
   await $('#info-rules summary').click();
   if(!mobile){
    await page.setViewportSize({width,height:500});
    await page.evaluate(()=>window.scrollTo(0,600));
    const frame=await page.evaluate(()=>[scrollY,document.querySelector('header').getBoundingClientRect().top,
     document.querySelector('header').getBoundingClientRect().bottom,document.querySelector('#desktopNav').getBoundingClientRect().top]);
    assert.equal(frame[0],600);
    assert.equal(frame[1],0);
    assert.equal(frame[2],frame[3]);
    await $('#info-rules summary').focus();
    await key('Tab');
    assert.ok(await page.evaluate(()=>document.activeElement.getBoundingClientRect().top>=document.querySelector('header').getBoundingClientRect().bottom));
    await $('.skip-link').focus();
    await key('Enter');
    assert.ok(await $('#mainContent').evaluate(el=>el===document.activeElement&&el.getBoundingClientRect().top>=document.querySelector('header').getBoundingClientRect().bottom));
    await page.setViewportSize({width,height:900});
   }
   await shot('ajustes');
   await $('#view [data-action=import-sheet]').click();
   assert.equal(await $('#spreadsheetDialog .ui-tooltip.visible').count(),0);
   assert.ok(await $('#closeSheet').evaluate(el=>el===document.activeElement&&el.getBoundingClientRect().left>document.querySelector('#sheetTitle').getBoundingClientRect().right));
   await $('#sheetFile').setInputFiles({name:'teste.csv',mimeType:'text/csv',buffer:Buffer.from('Data;Descrição;Tipo;Valor\n01/01/2026;Teste;Despesa;10,00')});
   await $('#sheetDefaultAccount + .ui-select').click();
   await $('.ui-list').waitFor();
   await key('ArrowDown');
   await key('Enter');
   assert.equal(await $('#sheetDefaultAccount').inputValue(),'Conta teste');
   assert.equal(await $('#sheetColumns .ui-select').count(),8);
   await $('#sheetPreview .record-list').waitFor();
   assert.equal(await $('#sheetPreview strong').first().innerText(),'1 lançamento');
   assert.ok(await $('#sheetPreview .record-list').evaluate(e=>e.scrollWidth<=e.clientWidth));
   assert.equal(await $('#sheetPreview td[data-heading="Data"]').innerText(),'01/01/2026');
   await key('Escape');
   await go('planning');
   assert.equal(await $('.planning-count').filter({hasText:/^0 lanç/}).count(),0);
   assert.equal(await $('.day-markers:visible').count(),mobile?1:0);
   const pickedDay=$('.planning-day[data-planning-date="'+date+'"]');
   assert.match(await pickedDay.ariaSnapshot(),new RegExp('button "'+Number(date.slice(-2))+' de '));
   const description=await pickedDay.getAttribute('aria-describedby');
   assert.ok(description?.split(' ').includes('planning-detail-'+date+'-count'));
   assert.equal(await $('#planning-detail-'+date+'-count').textContent(),'2 lançamentos');
   await $('.planning-chart ~ details summary').click();
   await checkRecords();
   await $('.planning-chart ~ details summary').click();
   await $('#planningMode + .ui-select').click();
   await $('.ui-list').waitFor();
   await key('End');
   await key('Enter');
   assert.equal(await $('#planningMode').inputValue(),'day');
   await shot('planejamento');
   for(const value of [false,true]){
    empty=value;
    if(empty)await page.reload();
    await go('accounts');
    assert.equal(await $('#view [data-action=account]:visible').count(),1);
    assert.equal(await $('#view .empty [data-action=account]').count(),Number(empty));
    if(empty)await shot('contas-vazio');
    if(empty)for(const name of ['cards','budgets','subscriptions','debts','wishes']){
     await go(name);
     assert.ok(await $('#view .section-empty svg').count(),name);
     await shot(name+'-vazio');
    }
    await go('insights');
    assert.equal(await $('.insights-panels > section.panel').count(),5);
    assert.equal(await $('.insights-panels .cards > :not(.card)').count(),0);
    if(empty)assert.deepEqual(await $('#view .section-empty span').allInnerTexts(),['Nenhuma despesa por categoria neste período.','Nenhuma meta cadastrada.','Nenhum fechamento registrado.']);
    await go('reconciliation');
    assert.equal(await $('.reconciliation-section .badge').count(),3);
    if(empty){
     assert.equal(await $('.section-empty').count(),4);
     assert.deepEqual(await $('.reconciliation-section .badge').allInnerTexts(),['0','0','0']);
    }else {assert.equal(await $('#manual-check tbody tr').count(),1);await checkRecords()}
    await shot(empty?'conciliacao-vazia':'conciliacao');
   }
   assert.deepEqual(errors,[]);
  });
 }
});

test('Cartões: ciclos, foco e destinos de estorno no Chrome',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const cards=await import('../lib/finance-cards.js');
 const options={asOf:'2026-12-13'};
 let base=cards.saveCard({schemaVersion:2,accounts:[{id:'a',name:'Teste',initial:500000}],goals:[],transactions:[]},
  {id:'c',name:'Cartão teste',account:'a',limit:800000,closingDay:5,dueDay:15},options);
 for(const [id,date,installments] of [['p','2026-11-01',1],['q','2026-12-01',1],['r','2026-12-09',3]]){
  base=cards.savePurchase(base,{id,cardId:'c',description:'Compra '+id,category:'Outros',amount:12000,date,installments},options);
  if(id==='p')base=cards.payInvoice(base,base.transactions[0].id,'2026-11-06',options);
 }
 for(const width of [360,1366]){
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:800},reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date('2026-12-13T15:00:00Z'));
  page.setDefaultTimeout(4000);
  let data,revision=1;
  await routeLocal(page,'http://localhost',r=>{
   const req=r.request();
   if(req.url()==='http://localhost/')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(req.url()!=='http://localhost/api/state')return r.abort();
   if(req.method()==='PUT'){
    const payload=req.postDataJSON();
    assert.equal(payload.revision,revision);
    data=payload.data;revision++;
   }
   return r.fulfill({json:{revision,data}});
  });
  const $=s=>page.locator(s);
  async function reset(){
   data=structuredClone(base);revision=1;
   await page.goto('http://localhost/');
   await $((width===360?'.bottom-nav':'#desktopNav')+' [data-page=cards]').click();
   await $('.card-detail').waitFor();
  }
  await reset();
  assert.deepEqual(await $('.invoice-status').allTextContents(),['Fechada','Aberta','Aberta','Aberta','Paga']);
  assert.equal(await $('[data-invoice-id][open]').count(),2);
  assert.equal(await $('[data-invoice-id]>summary>strong:last-child').count(),5);
  assert.equal(await $('.card-metrics').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),width===360?1:4);
  await $('[data-delete-purchase=r]').first().click();
  await page.evaluate(()=>{
   const dialog=document.querySelector('#confirmDialog');
   dialog.addEventListener('close',()=>dialog.dataset.closed='yes',{once:true});
  });
  assert.match(await $('#confirmMessage').innerText(),/Compra r.*120,00.*3 parcelas/);
  await $('#confirmYes').click();
  await $('[data-purchase-id=r]').first().waitFor({state:'detached'});
  await $('#confirmDialog[data-closed=yes]').waitFor({state:'attached'});
  await page.waitForFunction(()=>document.activeElement.matches('[data-edit-card], [data-invoice-id]>summary'));
  for(const cash of [true,false]){
   await reset();
   await $('.invoice-status.paid').click();
   await $('[data-paid-refund]').click();
   const account=$('#fields [name=account]');
   assert.ok(await account.isDisabled());
   assert.ok(await $('#fields [name=account] + .ui-select').isHidden());
   if(cash){
    await $('#fields [name=mode] + .ui-select').click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    assert.ok(await account.isEnabled());
   }
   await $('#save').click();
   await page.waitForFunction(()=>document.activeElement.querySelector('.invoice-status.paid'));
   assert.equal(data.cardPaidRefunds[0].mode,cash?'cash':'credit');
   assert.match(await $('#toast').innerText(),cash?/em conta/:/no cartão/);
  }
  await reset();
  await $('[data-invoice-id] summary').nth(2).click();
  await $('[data-adjust-part="2"][data-adjust-kind=refund]').click();
  await $('#save').click();
  await page.waitForFunction(()=>document.activeElement.matches('summary')&&document.activeElement.textContent.includes('15/02/2027'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.close();
 }
});

test('Agendas: foco por registro, históricos e confirmações',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const S=await import('../lib/finance-subscriptions.js');
 const D=await import('../lib/finance-debts.js');
 const R=await import('../lib/finance-recurrence.js');
 const options={asOf:'2026-12-13'};
 const common={account:'a',category:'Outros',startDate:'2026-11-30',count:4};
 let base={schemaVersion:2,accounts:[{id:'a',name:'Conta teste',initial:1000000}],goals:[],transactions:[]};
 for(const id of ['s','s2'])base=S.createSubscription(base,{...common,id,name:'Serviço '+id,amount:1999,frequency:'monthly'},options);
 base=D.saveDebt(base,{...common,id:'d',name:'Notebook',creditor:'Loja',originalAmount:120000,charges:10000},options);
 base=R.createSeries(base,{...common,id:'r',description:'Aluguel',amount:120000,type:'expense',frequency:'monthly'},options);
 for(const width of [360,1280])for(const colorScheme of ['light','dark']){
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width,height:800},colorScheme,reducedMotion:'reduce'});
  const page=await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-13T15:00:00Z'));
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  let data=structuredClone(base),revision=1;
  await routeLocal(page,'http://localhost',r=>{
   const req=r.request();
   if(req.url()==='http://localhost/')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(req.url()!=='http://localhost/api/state')return r.abort();
   if(req.method()==='PUT'){
    const payload=req.postDataJSON();
    assert.equal(payload.revision,revision);
    data=payload.data;revision++;
   }
   return r.fulfill({json:{revision,data}});
  });
  const $=sel=>page.locator(sel);
  const saved=()=>page.waitForResponse(r=>r.url()==='http://localhost/api/state'&&r.request().method()==='PUT'&&r.ok());
  const go=async name=>{
   await $('#view[aria-busy=false]').waitFor({state:'attached'});
   if(width===360)await $('.bottom-nav [data-page=more]').click();
   await $((width===360?'#view':'#desktopNav')+' [data-page='+name+']').click();
  };
  const check=async name=>{
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth&&[...document.querySelectorAll('.agenda-item .table-wrap')].every(el=>el.scrollWidth<=el.clientWidth)));
   if(process.env.BOLSO_UI_SHOTS)await page.screenshot({path:process.env.BOLSO_UI_SHOTS+'/'+width+'-'+colorScheme+'-'+name+'.png'});
  };
  const submit=async(id,message,button='#save')=>{
   // A confirmação fecha antes da resposta e devolve temporariamente o foco ao botão antigo.
   await Promise.all([saved(),$(button).click()]);
   await page.waitForFunction(id=>{
    const el=document.activeElement;
    return !document.querySelector('dialog[open]')&&document.querySelector('#view[aria-busy=false]')&&
     el.matches('h3,strong')&&el.closest('[data-agenda]')?.dataset.agenda===id;
   },id);
   assert.match(await $('#toast').innerText(),message);
   assert.ok(await page.evaluate(()=>{
    const rect=document.activeElement.getBoundingClientRect();
    return rect.top>=0&&rect.bottom<innerHeight-75;
   }));
  };
  await page.goto('http://localhost/');
  await go('subscriptions');
  assert.equal(await $('.agenda-metrics').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),width===360?1:2);
  const second=$('[data-agenda=s2]');
  for(const [status,msg] of [['paused',/pausada/],['active',/retomada/],['cancelled',/cancelada/]]){
   await second.locator('[data-subscription-status='+status+']').click();
   assert.match(await $('#fields').innerText(),/Serviço s2.*19,99/);
   if(status==='paused')await check('pausa');
   await submit('s2',msg);
  }
  await $('[data-agenda=s] [data-pay-subscription]').first().click();
  await submit('s',/Pagamento da assinatura/);
  assert.equal(await $('[data-agenda=s] [data-history=paid]').evaluate(e=>e.open),false);
  await check('assinaturas');
  await go('debts');
  await $('[data-simulate-debt]').click();
  assert.equal(await $('#form>.actions button:visible').count(),1);
  await check('simulacao');
  await $('#save').click();
  await $('[data-delete-debt]').click();
  assert.match(await $('#confirmMessage').innerText(),/Notebook.*1\.300,00/);
  await Promise.all([saved(),$('#confirmYes').click()]);
  await $('[data-agenda=d]').waitFor({state:'detached'});
  await page.waitForFunction(()=>document.activeElement.matches('[data-action=debt]'));
  data=structuredClone(base);
  await page.reload();
  await go('debts');
  assert.equal(await $('[data-history=priority] tbody tr').count(),2);
  await $('[data-pay-debt]').first().click();
  assert.ok(await $('#cancel').isVisible());
  await submit('d',/Pagamento da parcela/);
  const paid=$('[data-agenda=d] [data-history=paid]');
  await paid.locator('summary').click();
  await paid.locator('tbody tr').first().waitFor();
  await paid.evaluate(el=>el.scrollIntoView({block:'center'}));
  await check('pagamento-registrado');
  await go('planning');
  await $('[data-cancel-series]').click();
  assert.match(await $('#confirmMessage').innerText(),/Aluguel.*1\.200,00/);
  await submit('r',/previstas canceladas/,'#confirmYes');
  await check('recorrencias');
  assert.deepEqual(errors,[]);
  await context.close();
 }
});

test('Menu: tooltip respeita foco visível e sai após clique do mouse',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 for(const width of [360,1280])for(const colorScheme of ['light','dark']){
  const mobile=width===360;
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width,height:800},colorScheme,reducedMotion:'reduce'});
  try{
   const page=await context.newPage();
   await page.clock.install();
   await routeLocal(page,'http://localhost',r=>{
    const url=r.request().url();
    if(url==='http://localhost/')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'});
    if(url==='http://localhost/api/state')return r.fulfill({json:{revision:1,data:fixture(false)}});
    return r.abort();
   });
   await page.goto('http://localhost/');
   await page.locator('#view .cards').first().waitFor();
   const trigger=page.locator(mobile?'.bottom-nav [data-page=more]':'#sidebarToggle');
   // O menu móvel tem rótulos visíveis. Ativamos a mesma dica só nesta página de teste.
   if(mobile)await trigger.evaluate(el=>el.dataset.tooltip='Mais');
   const before=page.locator(mobile?'.bottom-nav [data-page=cards]':'#themeControl');
   const tip=page.locator('#action-tooltip.visible').filter({hasText:mobile?/^Mais$/:/^(Recolher|Expandir) menu$/});
   const shot=async name=>{
    if(process.env.BOLSO_UI_SHOTS)await page.screenshot({path:process.env.BOLSO_UI_SHOTS+'/'+width+'-'+colorScheme+'-'+name+'.png'});
   };
   await before.focus();
   await page.keyboard.press('Tab');
   assert.ok(await trigger.evaluate(el=>el.matches(':focus-visible')));
   await tip.waitFor();
   await trigger.hover();
   await page.mouse.move(width-30,300);
   // Avança o relógio do navegador além do atraso de saída, sem espera real.
   await page.clock.fastForward(250);
   assert.ok(await tip.isVisible());
   assert.equal(await trigger.getAttribute('aria-describedby'),'action-tooltip');
   await shot('tooltip-teclado');
   await page.keyboard.press('Shift+Tab');
   await tip.waitFor({state:'hidden'});
   await page.keyboard.press('Tab');
   await trigger.hover();
   await tip.waitFor();
   await trigger.click();
   await page.mouse.move(width-30,300);
   await tip.waitFor({state:'hidden'});
   assert.equal(await trigger.getAttribute('aria-describedby'),null);
   await shot('tooltip-mouse');
  }finally{await context.close()}
 }
});

test('Planejamento: contraste, limites, simulação em um clique e foco após exclusão',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const {saveBudget,saveWish}=await import('../lib/finance-phase4.js');
 const options={asOf:'2026-12-13'};
 const goal={name:'Viagem',reason:'Descanso',target:200000,icon:'✈',emergency:false,essentialMonthly:0};
 let base={schemaVersion:2,accounts:[{id:'a',name:'Teste',initial:900000}],
  goals:[{...goal,id:'g'},{...goal,id:'g2',name:'Outro plano'}],
  transactions:[{id:'e',type:'expense',amount:125000,date:'2026-12-01',realizedDate:'2026-12-01',status:'realized',category:'Compras',account:'a',description:'Teste',goal:null}]};
 for(const [id,category,amount] of [['b',null,140000],['c','Compras',100000],['d','Outros',50000]]){
  base=saveBudget(base,{id,month:'2026-12',category,amount},options);
 }
 base=saveWish(base,{id:'w',name:'Passagens',category:'Compras',amount:180000,priority:'high',deadline:'2027-02-28',goal:'g'},options);
 for(const width of [360,1280])for(const colorScheme of ['light','dark']){
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:800},colorScheme,reducedMotion:'reduce'});
  await page.clock.setFixedTime(new Date('2026-12-13T15:00:00Z'));
  page.setDefaultTimeout(10000);
  let data=structuredClone(base),writes=0;
  await routeLocal(page,'http://localhost',r=>{
   const req=r.request();
   if(req.url()==='http://localhost/')return r.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(req.url()!=='http://localhost/api/state')return r.abort();
   if(req.method()==='PUT'){data=req.postDataJSON().data;writes++}
   return r.fulfill({json:{revision:writes+1,data}});
  });
  const $=selector=>page.locator(selector);
  const go=async name=>{
   if(width===360)await $('.bottom-nav [data-page=more]').click();
   await $((width===360?'#view':'#desktopNav')+' [data-page='+name+']').click();
  };
  const remove=async(trigger,question,target,message)=>{
   await $(trigger).click();
   assert.match(await $('#confirmMessage').innerText(),question);
   assert.ok(await $('#confirmNo').evaluate(el=>document.activeElement===el));
   await $('#confirmYes').click();
   await $(target+':focus').waitFor();
   assert.match(await $('#toast').innerText(),message);
  };
  await page.goto('http://localhost/');
  await $('#view[aria-busy=false]').waitFor({state:'attached'});
  await go('goals');
  const ratio=(await contrast(page,'.goal-icon'))(0,1);
  console.log('Contraste do ícone',width,colorScheme,ratio);
  assert.ok(ratio>=3);
  assert.equal(await $('.goal-icon svg').count(),2);
  await remove('[data-delete-goal=g2]',/Outro plano/,'[data-edit-goal=g]',/Reserva excluída/);
  await go('budgets');
  for(const level of ['ok','warning','exceeded']){
   assert.ok((await contrast(page,'.budget-alert.'+level))(0,1)>=4.5);
  }
  assert.equal(await $('.exceeded progress').getAttribute('value'),'100');
  assert.match(await $('#view').innerText(),/125,0%/);
  await remove('[data-delete-budget=b]',/geral.*dezembro de 2026.*1\.400,00/,'[data-edit-budget=c]',/Orçamento excluído/);
  await go('wishes');
  await $('[data-simulate-wish=w]').click();
  await $('#fields [name=count]').fill('3');
  await $('#wishSimulation summary').click();
  await $('#wishParts li').first().waitFor();
  assert.equal(await $('#wishParts li').count(),3);
  assert.match(await $('#wishParts li').last().innerText(),/13\/02\/2027.*600,00/);
  assert.ok(await $('#fields').evaluate(el=>el.scrollWidth===el.clientWidth));
  await page.keyboard.press('Escape');
  assert.equal(writes,2);
  await remove('[data-delete-wish=w]',/Passagens.*1\.800,00/,'#view [data-action=wish]',/Compra planejada excluída/);
  assert.deepEqual(data.transactions,base.transactions);
  await page.close();
 }
});

test('Extrato filtrado, destinos de transferência e foco após excluir',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 for(const width of [360,1280]){
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:800},reducedMotion:'reduce'});
  t.after(()=>page.close());
  page.setDefaultTimeout(6000);
  let data=fixture(false),revision=1;
  data.accounts.push({id:'b',name:'Carteira',initial:0});
  data.transactions.push({...data.transactions[1],id:'pix',description:'Entre contas',type:'transfer',destinationAccount:'b'});
  await routeLocal(page,'http://localhost',route=>{
   const url=route.request().url();
   if(url==='http://localhost/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(url==='http://localhost/api/state'){
    if(route.request().method()==='PUT'){
     const payload=route.request().postDataJSON();
     assert.equal(payload.revision,revision);
     data=payload.data;revision++;
    }
    return route.fulfill({json:{revision,data}});
   }
   return route.abort();
  });
  const $=s=>page.locator(s);
  await page.goto('http://localhost/');
  await $('#view[aria-busy=false]').waitFor();
  if(width===360)await $('.bottom-nav [data-page=more]').click();
  await $((width===360?'#view':'#desktopNav')+' [data-page=transactions]').click();
  await $('#search').fill('Mercado');
  assert.ok(await $('#results .record-list').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await $('#search').fill('inexistente');
  await $('[data-action=clear-filters]').click();
  assert.ok(await $('#search').evaluate(e=>e===document.activeElement));
  await $('[data-edit-tx=pix]').click();
  const destinations=()=>$('#fields [name=destinationAccount] option').evaluateAll(opts=>opts.map(o=>o.value));
  assert.deepEqual(await destinations(),['b']);
  await $('#fields [name=account] + .ui-select').click();
  await $('.ui-list [role=option]').filter({hasText:'Carteira'}).click();
  assert.deepEqual(await destinations(),['a']);
  await $('#fields [name=amount]').fill('5000');
  await $('#save').click();
  await $('#formError:visible').waitFor();
  assert.ok(await $('#formError').evaluate(e=>e.scrollHeight<=e.clientHeight));
  await $('#closeModal').click();
  await $('[data-delete-tx=pix]').click();
  const message=await $('#confirmMessage').innerText();
  for(const part of ['Entre contas','120,50','Conta teste','Carteira'])assert.ok(message.includes(part),message);
  await $('#confirmYes').click();
  await $('#undoTx:focus').waitFor();
  await $('[data-edit-tx]:focus').waitFor({timeout:10000});
  assert.equal(await $('[data-edit-tx=pix]').count(),0);
 }
});

test('Início, Calendário e Análises preservam largura, foco e alvos de toque',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 for(const width of [360,1280]){
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:800},reducedMotion:'reduce'});
  t.after(()=>page.close());
  page.setDefaultTimeout(6000);
  const data=fixture(false);

  data.transactions[0].description='A'.repeat(60);
  await routeLocal(page,'http://localhost',route=>{
   const url=route.request().url();
   if(url==='http://localhost/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(url==='http://localhost/api/state')return route.fulfill({json:{revision:1,data}});
   return route.abort();
  });
  const $=s=>page.locator(s);
  await page.goto('http://localhost/');
  await $('#view[aria-busy=false]').waitFor();

  const fits=async()=>assert.ok(await page.evaluate(()=>
   document.documentElement.scrollWidth===innerWidth&&[...document.querySelectorAll('#view .record-list')].every(e=>e.scrollWidth<=e.clientWidth)));
  await $('#view .record-list').first().waitFor();
  await fits();
  const nav=width===360?'.bottom-nav ':'#desktopNav ';
  await $(nav+'[data-page=planning]').click();
  const day=$('button.planning-day:not(.selected)').first();
  assert.ok((await day.boundingBox()).width>=44);
  const selected=await day.getAttribute('data-planning-date');
  await day.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.planningDate),selected);
  assert.ok(await $('.projection-dates').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=12));
  await fits();
  if(width===360)await $(nav+'[data-page=more]').click();
  await $((width===360?'#view ':nav)+'[data-page=insights]').click();
  assert.match(await $('.insights-head h2').first().innerText(),/ de [0-9]{4}$/);
  await $('[data-action=close-month]').click();
  await $('#closeModal').waitFor();
  assert.ok((await $('#closeModal').boundingBox()).width>=44);
  await fits();
 }
});

test('Menu lateral sem sobreposição ou rolagem horizontal e recolhido com rolagem vertical',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const page=await browser.newPage({serviceWorkers:'block',reducedMotion:'reduce'});
 t.after(()=>page.close());
 page.setDefaultTimeout(5000);
 await routeLocal(page,'http://localhost',route=>{
  const url=route.request().url();
  if(url==='http://localhost/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
  if(url==='http://localhost/api/state')return route.fulfill({json:{revision:1,data:fixture(false)}});
  return route.abort();
 });
 await page.goto('http://localhost/');
 await page.locator('#view[aria-busy=false]').waitFor();
 const nav=page.locator('#desktopNav');
 for(const width of [1000,1024,1100])for(const height of [600,800]){
  await page.setViewportSize({width,height});
  for(const collapsed of [false,true]){
   const toggle=page.locator('#sidebarToggle');
   if(await toggle.getAttribute('aria-expanded')===String(collapsed))await toggle.click();
   await nav.evaluate(e=>e.scrollTop=0);
   const m=await nav.evaluate(e=>{
    const css=getComputedStyle(e);
    return {
     page:document.documentElement.scrollWidth-document.documentElement.clientWidth,
     menu:e.scrollWidth-e.clientWidth,
     gap:document.querySelector('#mainContent').getBoundingClientRect().left-e.getBoundingClientRect().right,
     width:e.offsetWidth,bar:e.offsetWidth-e.clientWidth-parseFloat(css.borderLeftWidth)-parseFloat(css.borderRightWidth),
     style:css.scrollbarWidth,range:e.scrollHeight-e.clientHeight
    };
   });
   const label=[width,height,collapsed?'recolhido':'aberto'].join('-');
   assert.equal(m.page,0,label);
   assert.equal(m.menu,0,label);
   assert.ok(m.gap>=0,label);
   if(process.env.BOLSO_UI_SHOTS)await page.screenshot({path:process.env.BOLSO_UI_SHOTS+'/'+label+'.png',animations:'disabled'});
   if(!collapsed){assert.notEqual(m.style,'none');continue}
   assert.equal(m.width,76);
   assert.equal(m.bar,0);
   assert.equal(m.style,'none');
   assert.ok(m.range>0,label);
   await nav.hover();
   await page.mouse.wheel(0,180);
   await page.waitForFunction(()=>document.querySelector('#desktopNav').scrollTop>0);
  }
 }
});

test('Contraste do calendário escuro, extrato com transferência e data na conciliação',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:800},colorScheme:'dark',reducedMotion:'reduce'});
 t.after(()=>page.close());
 page.setDefaultTimeout(6000);
 const data=fixture(false);
 data.accounts[0].name='Conta principal';
 data.accounts.push({id:'b',name:'Conta de destino',initial:0});
 data.transactions.push(
  {...data.transactions[1],id:'income',type:'income',description:'Receita'},
  {...data.transactions[1],id:'transfer',type:'transfer',destinationAccount:'b',description:'Transferência interna'}
 );
 await routeLocal(page,'http://localhost',route=>{
  const url=route.request().url();
  if(url==='http://localhost/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
  if(url==='http://localhost/api/state')return route.fulfill({json:{revision:1,data}});
  return route.abort();
 });
 const $=s=>page.locator(s);
 const go=name=>$('#desktopNav [data-page='+name+']').click();
 await page.goto('http://localhost/');
 await $('#view[aria-busy=false]').waitFor();
 await go('transactions');
 assert.ok(await $('#results .record-list').evaluate(e=>e.scrollWidth<=e.clientWidth));
 await go('reconciliation');
 assert.ok((await $('#view tbody').first().innerText()).includes(date.split('-').reverse().join('/')));
 await go('planning');
 const day=$('button[data-planning-date="'+date+'"]');
 const check=async()=>{
  for(const selector of ['.planning-count','small.planning-income','small.planning-expense']){
   const colors=await day.locator(selector).evaluate(el=>[getComputedStyle(el).color,getComputedStyle(el.closest('button')).backgroundColor]);
   const [a,b]=colors.map(lum);
   assert.ok(Math.max(a/b,b/a)>=4.5,selector+' '+colors.join(' / '));
  }
 };
 await check();
 await $('button.planning-day:not(.selected)').first().click();
 await day.hover();
 await check();
 await day.press('Enter');
 await check();
});
