import * as InsightsView from '../lib/insights-view.js';
import * as Phase4View from '../lib/phase4-view.js';
import * as FinanceDomain from '../lib/finance-domain.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const html=await readFile(new URL('../app.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function fixture(data,{missing=[]}={}){
 const nodes=new Map(),events=new Map();
 const node=selector=>{
  if(missing.includes(selector))return null;
  if(!nodes.has(selector))nodes.set(selector,{value:'2026-12',innerHTML:'',reset(){},showModal(){},setAttribute(){},classList:{add(){},toggle(){},remove(){}},addEventListener(){}});
  return nodes.get(selector);
 };
 const context={InsightsView,setTimeout(){},FinanceDomain,Phase4View,structuredClone,document:{querySelector:node,querySelectorAll:()=>[],addEventListener(name,fn){events.set(name,fn)}},console};
 runInNewContext(script.replace('render();load();','')+`
 globalThis.ui={cents,totals,table,updateTx,setState(value){state=value;ready=true},renderPage(value){page=value;render()}};`,context);
 context.ui.setState(data);
 return {ui:context.ui,node,events};
}
const hostile='legacy" data-injected="yes"><img src=x onerror="alert(1)">&';
const encoded='legacy&quot; data-injected=&quot;yes&quot;&gt;&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;';
const state=()=>({accounts:[{id:hostile,name:'Conta',initial:10000}],goals:[{id:'goal-'+hostile,name:'Reserva',target:10000}],transactions:[{id:'tx-'+hostile,account:hostile,goal:'goal-'+hostile,type:'reserve',date:'2026-12-04',amount:1000,description:'Teste',category:'Reserva'}]});

test('IDs legados são preservados e escapados em todas as ações financeiras',()=>{
 const data=state(),before=JSON.stringify(data),{ui,node}=fixture(data);
 for(const [page,attributes,id] of [
  ['accounts',['data-edit-account','data-delete-account'],encoded],
  ['goals',['data-edit-goal','data-delete-goal','data-reserve','data-withdraw'],'goal-'+encoded],
 ]){
  ui.renderPage(page);
  const output=node('#view').innerHTML;
  for(const attribute of attributes)assert.ok(output.includes(`${attribute}="${id}"`),attribute);
  assert.ok(!output.includes('<img'));
 }
 const output=ui.table(data.transactions);
 for(const attribute of ['data-edit-tx','data-delete-tx'])assert.ok(output.includes(`${attribute}="tx-${encoded}"`));
 assert.ok(!output.includes('<img'));
 assert.equal(JSON.stringify(data),before);
});

test('datas de dados antigos não introduzem HTML na tabela ou reserva',()=>{
 const data=state();data.transactions[0].status='planned';data.transactions[0].realizedDate=null;data.transactions[0].date='<img src=x onerror=alert(1)>';data.goals[0].deadline='<img src=x onerror=alert(1)>';
 const {ui,node}=fixture(data);
 assert.ok(!ui.table(data.transactions).includes('<img'));
 ui.renderPage('goals');assert.ok(!node('#view').innerHTML.includes('<img'));
});

test('nomes de propriedades especiais continuam sendo IDs válidos no saldo da interface',()=>{
 const data={accounts:[{id:'__proto__',name:'Conta',initial:10000}],goals:[{id:'constructor',name:'Meta',target:20000}],transactions:[{id:'t',account:'__proto__',goal:'constructor',type:'reserve',amount:2500,date:'2026-12-04'}]};
 const {ui}=fixture(data),result=ui.totals(data);
 assert.equal(result.balances.__proto__,10000);
 assert.equal(result.goals.constructor,2500);
 assert.equal(result.available,7500);
});

test('entrada monetária da interface rejeita frações e valores além do contrato',()=>{
 const {ui}=fixture(state());
 assert.equal(ui.cents('0.29'),29);
 assert.equal(ui.cents('10000000000'),1e12);
 for(const value of ['1.005','-1','Infinity','10000000000.01','90071992547409.92'])assert.throws(()=>ui.cents(value));
});

test('recurrence form with type but without status skips transaction updates',()=>{
 const {ui}=fixture(state(),{missing:['#form select[name=status]']});assert.doesNotThrow(()=>ui.updateTx());
});

test('transfer table shows escaped origin and destination without income signs',()=>{
 const data={schemaVersion:2,accounts:[{id:'a',name:'Origem',initial:10000},{id:'b',name:'<img src=x>',initial:0}],goals:[],transactions:[{id:'transfer',type:'transfer',account:'a',destinationAccount:'b',amount:1000,date:'2026-12-01',status:'realized',realizedDate:'2026-12-01',description:'Transferencia',category:'Outros',goal:null}]};
 const {ui}=fixture(data),html=ui.table(data.transactions);
 assert.ok(html.includes('Origem'));assert.ok(html.includes('&lt;img src=x&gt;'));assert.ok(!html.includes('<img'));
 assert.ok(!html.includes('+ R$'));assert.equal(ui.totals().total,10000);
});

test('planning an allocation without any account opens account form without missing-field error',()=>{
 const data={schemaVersion:2,accounts:[],goals:[{id:'g',name:'Goal',target:10000}],transactions:[]};
 const {events,node}=fixture(data,{missing:['#form [name="status"]']});
 assert.doesNotThrow(()=>events.get('click')({target:{closest:()=>({dataset:{planReserve:'g'}})}}));
 assert.equal(node('#modalTitle').textContent,'Nova conta');
});
