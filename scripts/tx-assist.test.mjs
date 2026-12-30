import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {frequentCategories,suggestFromDescription,lastUsedAccount} from '../lib/tx-assist.js';
import {openChrome,routeLocal} from './test-chrome.mjs';
import {withSpreadsheet} from './build-spreadsheet.mjs';

const parseRgb=s=>{const m=String(s).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);if(!m)return null;return [+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]};
const lum=rgb=>{const [r,g,b]=rgb.slice(0,3).map(v=>v/255).map(c=>c<=0.03928?c/12.92:((c+0.055)/1.055)**2);return 0.2126*r+0.7152*g+0.0722*b};
const ratio=(a,b)=>{const [l1,l2]=[lum(a),lum(b)].sort((x,y)=>y-x);return (l1+0.05)/(l2+0.05)};

test('frequentCategories ordena por frequência e recência, exclui faturas e respeita limite',()=>{
 const state={
  accounts:[{id:'a1',name:'Conta',initial:0}],
  transactions:[
   {id:'1',type:'expense',category:'Fatura de cartão',date:'2026-12-20'},
   {id:'2',type:'expense',category:'Estorno de cartão',date:'2026-12-20'},
   {id:'3',type:'expense',category:'Saúde',date:'2026-12-01'},
   {id:'4',type:'expense',category:'Saúde',date:'2026-12-10'},
   {id:'5',type:'expense',category:'Educação',date:'2026-12-15'},
   {id:'6',type:'expense',category:'Transporte',date:'2026-12-05'},
   {id:'7',type:'income',category:'Freelance',date:'2026-12-10'}
  ]
 };
 const exp=frequentCategories(state,'expense',['Alimentação','Moradia','Outros'],5);
 assert.equal(exp.length,5);
 assert.equal(exp[0],'Saúde');
 assert.equal(exp[1],'Educação');
 assert.ok(!exp.includes('Fatura de cartão'));
 assert.ok(!exp.includes('Estorno de cartão'));
 const inc=frequentCategories(state,'income',['Salário','Outros'],3);
 assert.equal(inc[0],'Freelance');
 assert.equal(inc.length,3);
 assert.deepEqual(frequentCategories(state,'reserve',['Outros'],5),['Reserva']);
 assert.equal(frequentCategories({transactions:[]},'expense',['Alimentação','Moradia','Lazer'],3).length,3);
});

test('suggestFromDescription prioriza regra ativa, ignora desativada/vinculada e não muta estado',()=>{
 const state={
  accounts:[{id:'a1',name:'Principal',initial:0},{id:'a2',name:'Carteira',initial:0}],
  categoryRules:[
   {id:'r1',text:'café',category:'Lazer',type:'expense',enabled:false},
   {id:'r2',text:'mercado',category:'Alimentação',type:'expense',enabled:true},
   {id:'r3',text:'freela',category:'Freelance',type:'income',enabled:true}
  ],
  transactions:[
   {id:'t1',type:'expense',description:'Supermercado Central',category:'Compras',account:'a1',date:'2026-12-10',realizedDate:'2026-12-10',status:'realized'},
   {id:'t2',type:'expense',description:'Padaria do Bairro',category:'Alimentação',account:'a2',date:'2026-12-12',realizedDate:'2026-12-12',status:'realized'},
   {id:'t3',type:'expense',description:'Padaria antiga',category:'Outros',account:'a1',date:'2026-11-01',realizedDate:'2026-11-01',status:'realized'},
   {id:'t4',type:'expense',description:'Farmácia',category:'Saúde',account:'a1',date:'2026-12-20',realizedDate:'2026-12-20',status:'realized',debtId:'d1'}
  ]
 };
 const snapshot=JSON.stringify(state);
 assert.deepEqual(suggestFromDescription(state,'SuperMERCADO Bairro','expense'),{category:'Alimentação',account:null,source:'rule'});
 assert.deepEqual(suggestFromDescription(state,'Freela site','income'),{category:'Freelance',account:null,source:'rule'});
 assert.equal(suggestFromDescription(state,'Café','expense'),null);
 assert.deepEqual(suggestFromDescription(state,'padaria do bairro','expense'),{category:'Alimentação',account:'a2',source:'history'});
 assert.deepEqual(suggestFromDescription(state,'pada','expense'),{category:'Alimentação',account:'a2',source:'history'});
 assert.equal(suggestFromDescription(state,'Farmácia','expense'),null);
 assert.equal(suggestFromDescription(state,'p','expense'),null);
 assert.equal(suggestFromDescription(state,'mercado','transfer'),null);
 assert.equal(JSON.stringify(state),snapshot);
});

test('lastUsedAccount preserva conta válida e faz fallback seguro',()=>{
 const state={accounts:[{id:'a1',name:'A'},{id:'a2',name:'B'}]};
 assert.equal(lastUsedAccount(state,'a2'),'a2');
 assert.equal(lastUsedAccount(state,'removida'),'a1');
 assert.equal(lastUsedAccount({accounts:[]},'a1'),'');
});

test('Fase C (G): chips, sugestão local, data unificada e confirmação rápida no Chrome',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const html=await withSpreadsheet(await readFile(new URL('../app.html',import.meta.url),'utf8'));
 for(const [width,colorScheme] of [[390,'dark'],[1280,'light']]){
  const page=await browser.newPage({viewport:{width,height:844},colorScheme,serviceWorkers:'block',reducedMotion:'reduce'});
  t.after(()=>page.close());
  await page.clock.setFixedTime(new Date('2026-12-29T15:00:00Z'));
  page.setDefaultTimeout(6000);
  let state={
   schemaVersion:2,
   accounts:[{id:'a1',name:'Principal',initial:200000},{id:'a2',name:'Carteira',initial:50000}],
   goals:[{id:'g1',name:'Reserva',target:200000,deadline:'',icon:'♡'}],
   categoryRules:[{id:'r1',text:'padaria',category:'Alimentação',type:'expense',enabled:true}],
   transactions:[
    {id:'p1',type:'expense',description:'Almoço',category:'Alimentação',amount:4000,date:'2026-12-10',realizedDate:'2026-12-10',status:'realized',account:'a1',goal:null},
    {id:'p2',type:'expense',description:'Farmácia Bairro',category:'Saúde',amount:3000,date:'2026-12-12',realizedDate:'2026-12-12',status:'realized',account:'a2',goal:null},
    {id:'pl1',type:'expense',description:'Internet Fibra',category:'Assinaturas',amount:10000,date:'2026-12-29',realizedDate:null,status:'planned',account:'a1',goal:null},
    {id:'pl2',type:'expense',description:'Compra grande',category:'Outros',amount:150000,date:'2026-12-29',realizedDate:null,status:'planned',account:'a1',goal:null},
    {id:'res1',type:'reserve',description:'Aporte reserva',category:'Reserva',amount:100000,date:'2026-12-05',realizedDate:'2026-12-05',status:'realized',account:'a1',goal:'g1'}
   ]
  };
  let revision=1;
  const savedPayloads=[];
  await routeLocal(page,'http://localhost',route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(path==='/')return route.fulfill({body:html,contentType:'text/html;charset=utf-8'});
   if(path==='/api/state'){
    if(req.method()==='PUT'){
     const body=req.postDataJSON();
     savedPayloads.push(body);
     state=body.data;revision++;
     return route.fulfill({json:{revision}});
    }
    return route.fulfill({json:{revision,data:state}});
   }
   return route.abort();
  });
  await page.goto('http://localhost/');
  await page.waitForSelector('#view[aria-busy=false]');
  await page.click(width<1000?'.bottom-nav .quick-add':'#newTx');
  await page.waitForSelector('#modal[open]');

  // Foco inicial preservado no seletor Tipo
  assert.ok(await page.evaluate(()=>document.activeElement===document.querySelector('#fields [name=type] + .ui-select')));

  // Data realizada unificada oculta por padrão
  assert.ok(await page.locator('#realizedDateField').evaluate(el=>el.classList.contains('hidden')));

  // Troca tipo via chip 1 toque e volta para despesa
  await page.click('[data-quick-type="income"]');
  assert.equal(await page.locator('#fields [name=type]').inputValue(),'income');
  assert.equal(await page.getAttribute('[data-quick-type="income"]','aria-pressed'),'true');
  await page.click('[data-quick-type="expense"]');
  assert.equal(await page.locator('#fields [name=type]').inputValue(),'expense');

  // Contraste dos chips ativos/inativos, distinção visual e ausência de overflow em 390px
  const uiCheck=await page.evaluate(()=>{
   const active=getComputedStyle(document.querySelector('[data-quick-type="expense"]'));
   const inactive=getComputedStyle(document.querySelector('[data-quick-type="income"]'));
   return {bg:active.backgroundColor,color:active.color,inactiveBg:inactive.backgroundColor,inactiveColor:inactive.color,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth};
  });
  assert.equal(uiCheck.overflow,false);
  assert.notEqual(uiCheck.bg,uiCheck.inactiveBg);
  assert.ok(ratio(parseRgb(uiCheck.color),parseRgb(uiCheck.bg))>=4.5);
  assert.ok(ratio(parseRgb(uiCheck.inactiveColor),parseRgb(uiCheck.inactiveBg))>=4.5);

  // Sugestão por regra + aplicação em 1 toque
  await page.fill('#fields [name=amount]','25.50');
  await page.fill('#fields [name=description]','Padaria do João');
  await page.waitForSelector('#txSuggestion:not([hidden])');
  assert.match(await page.innerText('#txSuggestion'),/regra.*Alimentação/);
  await page.click('[data-apply-suggestion]');
  assert.equal(await page.locator('#fields [name=category]').inputValue(),'Alimentação');
  assert.equal(await page.isVisible('#txSuggestion'),false);

  // Escolha manual posterior via chip não é sobrescrita por sugestão
  await page.click('[data-quick-cat="Saúde"]');
  assert.equal(await page.locator('#fields [name=category]').inputValue(),'Saúde');

  // Sugestão por histórico (conta + categoria quando conta ainda não manual)
  await page.fill('#fields [name=description]','Farmácia Bairro');
  await page.waitForSelector('#txSuggestion:not([hidden])');
  assert.match(await page.innerText('#txSuggestion'),/histórico.*Carteira/);

  // Mostrar e ocultar data realizada diferente
  await page.check('#diffRealizedDate');
  assert.equal(await page.locator('#realizedDateField').evaluate(el=>el.classList.contains('hidden')),false);
  await page.uncheck('#diffRealizedDate');
  assert.equal(await page.locator('#realizedDateField').evaluate(el=>el.classList.contains('hidden')),true);

  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  const created=savedPayloads.at(-1).data.transactions.at(-1);
  assert.equal(created.amount,2550);
  assert.equal(created.status,'realized');
  assert.equal(created.realizedDate,created.date);
  assert.equal(created.category,'Saúde');

  // Confirmação rápida de despesa prevista avulsa (sucesso)
  await page.click('[data-realize-tx="pl1"]');
  await page.waitForSelector('#modal[open]');
  assert.equal(await page.innerText('#save'),'Confirmar lançamento');
  await page.click('#save');
  await page.waitForSelector('#modal',{state:'hidden'});
  assert.equal(state.transactions.find(t=>t.id==='pl1').status,'realized');

  // Confirmação rápida respeita proteção de reserva (rejeição)
  await page.click('[data-realize-tx="pl2"]');
  await page.waitForSelector('#modal[open]');
  await page.click('#save');
  await page.waitForSelector('#formError:not(:empty)');
  assert.match(await page.innerText('#formError'),/insuficiente|reserva/i);
  assert.equal(state.transactions.find(t=>t.id==='pl2').status,'planned');
 }
});
