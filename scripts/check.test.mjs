import {normalizeState} from '../lib/finance-domain.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{validate} from '../worker/index.js';
const base=()=>({accounts:[{id:'a',name:'Conta',initial:10000}],goals:[{id:'g',name:'Viagem',target:20000}],transactions:[]});
const tx=(type,amount,extra={})=>({id:crypto.randomUUID(),description:'Teste',category:'Outros',date:'2026-11-12',account:'a',goal:'g',type,amount,...extra});
test('receita, despesa, aporte e resgate válidos',()=>{const s=base();s.transactions=[tx('reserve',5000),tx('withdraw',1000),tx('expense',6000),tx('income',2000)];assert.equal(validate(s),s)});
test('despesa não pode consumir reserva',()=>{const s=base();s.transactions=[tx('reserve',5000),tx('expense',6000)];assert.throws(()=>validate(s),/insuficiente/)});
test('resgate deve respeitar conta e objetivo',()=>{const s=base();s.transactions=[tx('reserve',1000),tx('withdraw',2000)];assert.throws(()=>validate(s),/resgate/)});
test('não aceita centavos fracionários, negativos ou data inválida',()=>{for(const t of [tx('income',1.5),tx('expense',-1),tx('income',1,{date:'2026-02-30'})]){const s=base();s.transactions=[t];assert.throws(()=>validate(s))}});
test('não aceita referências inexistentes',()=>{const s=base();s.transactions=[tx('reserve',10,{goal:'outro'})];assert.throws(()=>validate(s),/Objetivo/)});
test('identidade exigida na API',async()=>{const r=await worker.fetch(new Request('https://test/api/state'),{});assert.equal(r.status,401)});
test('GET consulta somente o usuário autenticado',async()=>{let bound;const env={DB:{prepare(){return {bind(u){bound=u;return{first:async()=>null}}}}}};const r=await worker.fetch(new Request('https://test/api/state',{headers:{'oai-authenticated-user-id':'u1'}}),env);assert.equal(bound,'u1');assert.equal((await r.json()).revision,0)});
test('rejeita gravação de outra origem',async()=>{const r=await worker.fetch(new Request('https://test/api/state',{method:'PUT',headers:{'oai-authenticated-user-id':'u1',origin:'https://evil'}}),{});assert.equal(r.status,403)});
test('edição concorrente não sobrescreve dados',async()=>{const env={DB:{prepare(){return{bind(){return{run:async()=>({meta:{changes:0}})}}}}}};const r=await worker.fetch(new Request('https://test/api/state',{method:'PUT',headers:{'oai-authenticated-user-id':'u1',origin:'https://test'},body:JSON.stringify({data:normalizeState(base()),revision:1})}),env);assert.equal(r.status,409)});

test('referências de conta exigem existência exata, sem propriedades herdadas ou coerção',()=>{
 for(const account of ['toString','constructor','__proto__','inexistente',['a'],{toString:()=> 'a'}]){
  const s=base();s.transactions=[tx('income',100,{account})];
  assert.throws(()=>validate(s),/Conta não encontrada/);
 }
});
test('IDs legados opacos e nomes de propriedades continuam válidos quando cadastrados',()=>{
 for(const account of ['__proto__','constructor','toString','conta|legada','conta "antiga" <&>','conta com espaço']){
  const s=base();s.accounts[0].id=account;s.goals[0].id='meta|'+account;
  s.transactions=[tx('reserve',100,{account,goal:s.goals[0].id}),tx('withdraw',50,{account,goal:s.goals[0].id}),tx('expense',200,{account})];
  assert.equal(validate(s),s);
 }
});
test('pares de objetivo e conta com delimitadores não compartilham reservas',()=>{
 const s={accounts:[{id:'c',name:'Conta C',initial:1000},{id:'b|c',name:'Conta BC',initial:1000}],goals:[{id:'a|b',name:'Meta AB',target:1000},{id:'a',name:'Meta A',target:1000}],transactions:[
  tx('reserve',100,{goal:'a|b',account:'c'}),tx('withdraw',100,{goal:'a',account:'b|c'})
 ]};
 assert.throws(()=>validate(s),/resgate/);
 s.transactions[1]=tx('withdraw',100,{goal:'a|b',account:'c'});
 assert.equal(validate(s),s);
});
test('metas validam calendário real e preservam prazo opcional',()=>{
 for(const deadline of ['2026-02-30','2025-02-29','1900-02-29','2026-04-31','2026-13-01','2026-00-10','2026-1-01',123,false]){
  const s=base();s.goals[0].deadline=deadline;assert.throws(()=>validate(s),/Prazo inválido/);
 }
 for(const deadline of [undefined,null,'','2024-02-29','2000-02-29','2026-04-30']){
  const s=base();s.goals[0].deadline=deadline;assert.equal(validate(s),s);
 }
});
test('objetos malformados e IDs duplicados são rejeitados sem TypeError',()=>{
 for(const key of ['accounts','goals','transactions'])for(const malformed of [null,[],1,'registro',{id:''},{id:2}]){
  const s=base();s[key].push(malformed);assert.throws(()=>validate(s),/Identificador inválido/);
 }
 const s=base();s.transactions=[tx('income',10,{id:'a'})];assert.throws(()=>validate(s),/Identificador inválido/);
});
function largeState(total){
 const s={accounts:[{id:'a',name:'Conta sintética',initial:0}],goals:[],transactions:[]};
 while(total>0){const amount=Math.min(total,1e12);s.transactions.push(tx('income',amount,{id:'t'+s.transactions.length}));total-=amount;}
 return s;
}
test('magnitude agregada aceita o último centavo seguro e rejeita o seguinte',()=>{
 const s=largeState(Number.MAX_SAFE_INTEGER);assert.equal(validate(s),s);
 assert.equal(s.transactions.reduce((n,t)=>n+t.amount,0),Number.MAX_SAFE_INTEGER);
 s.accounts[0].initial=1;assert.throws(()=>validate(s),/precisão monetária agregado/);
});
test('limite agregado cobre contas separadas e volumes que se cancelam no saldo',()=>{
 const s=largeState(Number.MAX_SAFE_INTEGER);
 s.accounts.push({id:'b',name:'Outra conta sintética',initial:1});
 s.transactions.forEach((t,i)=>{if(i%2)t.account='b'});
 assert.throws(()=>validate(s),/precisão monetária agregado/);
 const balanced=largeState(Number.MAX_SAFE_INTEGER);
 balanced.transactions.push(tx('expense',1,{id:'expense'}));
 assert.throws(()=>validate(balanced),/precisão monetária agregado/);
});
test('receita futura não financia despesa já realizada',()=>{
 const s=base();s.accounts[0].initial=0;
 s.transactions=[tx('expense',100,{date:'2026-12-05'}),tx('income',100,{date:'2027-12-05'})];
 assert.throws(()=>validate(s,{asOf:'2026-12-05'}),/insuficiente/);
});
test('API rejeita payloads financeiros malformados antes de preparar qualquer escrita',async()=>{
 const orphan=base();orphan.schemaVersion=2;orphan.transactions=[tx('income',100,{account:'toString',status:'realized',realizedDate:'2026-01-01'})];
 const deadline=base();deadline.schemaVersion=2;deadline.goals[0].deadline='2026-02-30';
 let prepares=0;const env={DB:{prepare(){prepares++;throw Error('Não deveria acessar o banco')}}};
 for(const data of [null,{accounts:[],goals:[]},orphan,deadline]){
  const response=await worker.fetch(new Request('https://test/api/state',{method:'PUT',headers:{'oai-authenticated-user-id':'synthetic-user',origin:'https://test'},body:JSON.stringify({data,revision:0})}),env);
  assert.equal(response.status,400);
 }
 assert.equal(prepares,0);
});

test('edição concorrente com resgate continua protegida depois da leitura histórica',async()=>{
 const previous=base();
 previous.transactions.push(tx('reserve',100,{date:'2025-01-05'}));
 const current=normalizeState(previous),next=normalizeState(previous);
 next.transactions.push(tx('withdraw',100,{date:'2025-01-06',status:'realized',realizedDate:'2025-01-06'}));
 const binds=[];
 const env={DB:{prepare(sql){return {bind(...values){binds.push(values);return sql.startsWith('SELECT')
  ?{first:async()=>({data:JSON.stringify(current),revision:1})}
  :{run:async()=>({meta:{changes:0}})};}}}}};
 const response=await worker.fetch(new Request('https://test/api/state',{method:'PUT',headers:{'oai-authenticated-user-id':'synthetic-cas',origin:'https://test'},body:JSON.stringify({data:next,revision:1})}),env);
 assert.equal(response.status,409);
 assert.equal(binds.length,2);
 assert.deepEqual(binds[0],['synthetic-cas']);
 assert.deepEqual(binds[1].slice(1),['synthetic-cas',1]);
});
