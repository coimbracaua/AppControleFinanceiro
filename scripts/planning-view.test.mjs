import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderPlanning} from '../lib/planning-view.js';
const asOf='2026-12-05';
const base=()=>({schemaVersion:2,accounts:[{id:'a',name:'Conta',initial:10000}],goals:[],transactions:[]});
const render=(extra={})=>renderPlanning({state:base(),date:asOf,asOf,...extra});

test('calendário mensal contém dias, seleção, horizonte e valores acessíveis',()=>{
 const html=render();
 assert.equal((html.match(/data-planning-date=/g)||[]).length,31);
 assert.match(html,/data-planning-date="2026-12-05" aria-pressed="true"/);
 assert.match(html,/id="planningHorizon"/);assert.match(html,/Consultar valores de cada dia/);
 assert.match(html,/não garantias de recebimento/);
});
test('semana começa no domingo e dia apresenta somente data selecionada',()=>{
 const week=render({mode:'week'}),day=render({mode:'day'});
 assert.equal((week.match(/data-planning-date=/g)||[]).length,7);
 assert.match(week,/data-planning-date="2026-11-29"/);
 assert.equal((day.match(/data-planning-date=/g)||[]).length,1);
 assert.match(render({date:'2026-11-01'}),/sem estimar saldo histórico/);
});
test('descrições e IDs são escapados; vencidos e próximos mantêm ações de edição',()=>{
 const state=base();
 state.transactions=[{id:'" onclick="alert(1)',description:'<img src=x onerror=alert(1)>',category:'Outros',type:'expense',amount:100,date:'2026-12-04',status:'planned',realizedDate:null,account:'a'}];
 const html=render({state,date:'2026-12-04'});
 assert.ok(!html.includes('<img'));assert.ok(!html.includes('data-edit-tx="" onclick='));
 assert.match(html,/&lt;img/);assert.match(html,/data-edit-tx="&quot; onclick=&quot;alert\(1\)"/);
 assert.match(html,/Pendências vencidas · 1/);assert.match(html,/Previsto · vencido/);
});
test('pagamento antecipado aparece na data realizada e não no vencimento',()=>{
 const state=base();state.transactions=[{id:'t',description:'Antecipado',category:'Outros',type:'expense',amount:100,date:'2027-01-01',status:'realized',realizedDate:asOf,account:'a'}];
 assert.match(render({state,mode:'day'}),/data-edit-tx="t"/);
 assert.ok(!render({state,mode:'day',date:'2027-01-01'}).includes('data-edit-tx="t"'));
});
test('calendário bissexto e controles rejeitam entradas inválidas',()=>{
 assert.equal((render({date:'0000-02-15'}).match(/data-planning-date=/g)||[]).length,29);
 assert.match(render({date:'0000-01-01',mode:'week'}),/data-planning-date="0000-01-01"/);
 assert.match(render({date:'9999-12-31',mode:'week'}),/data-planning-date="9999-12-31"/);
 assert.equal((render({date:'2028-02-15'}).match(/data-planning-date=/g)||[]).length,29);
 for(const extra of [{date:'<script>'},{date:'2026-02-30'},{mode:'bad'},{horizon:0}])assert.throws(()=>render(extra));
});

test('transfer calendar shows both accounts and keeps forecast total',()=>{
 const state=base();state.accounts.push({id:'b',name:'Destino <seguro>',initial:0});
 state.transactions=[{id:'transfer',type:'transfer',account:'a',destinationAccount:'b',amount:1000,date:asOf,status:'planned',realizedDate:null,description:'Transferencia',category:'Outros',goal:null}];
 const html=render({state,mode:'day'});
 assert.match(html,/Destino &lt;seguro&gt;/);assert.ok(!html.includes('undefined'));assert.ok(!html.includes('NaN'));
});

test('nome acessível começa pelo número visível, anuncia data sem repetir e descreve valores à parte',()=>{
 const state=base();
 state.transactions=[{id:'x',description:'Previsto',category:'Outros',type:'expense',amount:100,date:asOf,status:'planned',realizedDate:null,account:'a'}];
 const html=render({state});
 assert.match(html,/<strong>1<span class="sr-only"> de dezembro de 2026<\/span><\/strong>/);
 assert.match(html,/aria-describedby="planning-detail-2026-12-05-count planning-detail-2026-12-05-expense planning-detail-2026-12-05-available"><strong>5<span class="sr-only"> de dezembro de 2026<\/span> <span class="day-today">Hoje/);
 assert.match(html,/id="planning-detail-2026-12-05-count" class="sr-only">1 lançamento/);
 assert.match(html,/id="planning-detail-2026-12-05-available" aria-hidden="true">Disponível projetado/);
});
