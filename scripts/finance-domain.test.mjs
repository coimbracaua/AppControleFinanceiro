import {test} from 'node:test';
import assert from 'node:assert/strict';
import {today,normalizeState,validate,totals,monthTotals} from '../lib/finance-domain.js';
import worker from '../worker/index.js';
import {validateStateChange} from '../lib/finance-history.js';
import {withSpreadsheet} from './build-spreadsheet.mjs';
import {runInNewContext} from 'node:vm';
const asOf='2026-12-05',options={asOf};
const base=()=>({accounts:[{id:'a',name:'Conta',initial:10000}],goals:[{id:'g',name:'Meta',target:20000}],transactions:[]});
const tx=(id,type,amount,date,status='planned',extra={})=>({id,type,amount,date,account:'a',goal:['reserve','withdraw'].includes(type)?'g':null,description:'Sintético',category:'Outros',status,realizedDate:status==='realized'?date:null,...extra});

test('conversão legada classifica futuros e preserva dados originais',()=>{
 const old=base();old.transactions=[tx('a1','income',1000,'2026-12-04'),tx('a2','income',2000,'2026-12-06')];
 for(const t of old.transactions){delete t.status;delete t.realizedDate}
 const original=structuredClone(old),converted=normalizeState(old,options);
 assert.equal(converted.schemaVersion,2);assert.deepEqual(converted.transactions.map(t=>t.status),['realized','planned']);
 assert.equal(converted.transactions[0].realizedDate,'2026-12-04');assert.equal(converted.transactions[1].realizedDate,null);
 assert.deepEqual(old,original);
 assert.deepEqual(normalizeState(converted,{asOf:'2027-01-01'}),converted);
});

test('previstos vencidos permanecem previstos e projeção inclui atrasados',()=>{
 const s={...base(),schemaVersion:2,transactions:[tx('p','expense',12000,'2026-12-01')]};
 validate(s,options);const t=totals(s,{asOf,through:'2026-12-31'});
 assert.equal(t.total,10000);assert.equal(t.available,10000);assert.equal(t.projected,-2000);
 assert.equal(t.projectedAvailable,-2000);assert.equal(totals(s,{asOf:'2027-02-01'}).total,10000);
});

test('receita futura não autoriza gasto realizado nem altera caixa',()=>{
 const s={...base(),schemaVersion:2,transactions:[tx('future','income',50000,'2026-12-31')]};
 assert.equal(totals(s,options).total,10000);assert.equal(totals(s,options).projected,60000);
 s.transactions.push(tx('spent','expense',20000,'2026-12-05','realized'));
 assert.throws(()=>validate(s,options),/insuficiente/);
});

test('reservas realizadas e planejadas afetam disponibilidades diferentes',()=>{
 const s={...base(),schemaVersion:2,transactions:[tx('saved','reserve',3000,'2026-12-01','realized'),tx('planned','reserve',2000,'2026-12-20')]};
 validate(s,options);const t=totals(s,options);
 assert.equal(t.total,10000);assert.equal(t.saved,3000);assert.equal(t.available,7000);
 assert.equal(t.projected,10000);assert.equal(t.projectedReserved,5000);assert.equal(t.projectedAvailable,5000);
 s.transactions.push(tx('withdraw','withdraw',4000,'2026-12-05','realized'));
 assert.throws(()=>validate(s,options),/resgate/);
});

test('pagamento antecipado usa data efetiva sem apagar vencimento',()=>{
 const s={...base(),schemaVersion:2,transactions:[tx('paid','expense',2500,'2027-01-10','realized',{realizedDate:'2026-12-04'})]};
 validate(s,options);assert.equal(totals(s,options).total,7500);
 assert.equal(monthTotals(s,'2026-12',options).expense,2500);assert.equal(monthTotals(s,'2027-01',options).expense,0);
 assert.equal(s.transactions[0].date,'2027-01-10');
});

test('resgate previsto exige alocação disponível até sua data, não aporte posterior',()=>{
 const s={...base(),schemaVersion:2,transactions:[tx('out','withdraw',1000,'2026-12-10'),tx('in','reserve',1000,'2026-12-11')]};
 assert.throws(()=>validate(s,options),/resgate previsto/);
 s.transactions[1].date='2026-12-10';assert.equal(validate(s,options),s);
});

test('confirmação única e edição de situação recalculam todos os saldos',()=>{
 const s={...base(),schemaVersion:2,transactions:[tx('pending','income',1000,'2026-12-01')]};
 const before=totals(s,options);s.transactions[0].status='realized';s.transactions[0].realizedDate=asOf;
 const after=totals(s,options);assert.equal(after.total,before.total+1000);assert.equal(after.projected,before.projected);
 assert.equal(monthTotals(s,'2026-12',options).income,1000);assert.equal(monthTotals(s,'2026-12',options).plannedIncome,0);
 s.transactions=[];assert.equal(totals(s,options).total,10000);
});

test('modelo versionado rejeita situação ausente, datas incompatíveis e versões desconhecidas',()=>{
 for(const patch of [{status:undefined},{status:'paid'},{status:'realized',realizedDate:null},{status:'realized',realizedDate:'2026-12-06'},{status:'realized',realizedDate:'2026-02-30'},{status:'planned',realizedDate:'2026-12-01'}]){
  const s={...base(),schemaVersion:2,transactions:[{...tx('p','income',1000,'2026-12-01'),...patch}]};assert.throws(()=>validate(s,options));
 }
 assert.throws(()=>normalizeState({...base(),schemaVersion:3},options),/Versão/);
});

test('datas brasileiras usam America/Sao_Paulo e tratam bissexto',()=>{
 assert.equal(today(new Date('2026-12-06T01:30:00Z')),'2026-12-05');
 assert.equal(today(new Date('2026-12-06T03:00:00Z')),'2026-12-06');
 const s={...base(),schemaVersion:2,transactions:[tx('p','income',1000,'2028-02-29')]};assert.equal(validate(s,options),s);
 s.transactions[0].date='2027-02-29';assert.throws(()=>validate(s,options),/Data inválida/);
});

test('horizonte limita futuros mas nunca descarta pendências vencidas',()=>{
 const s={...base(),schemaVersion:2,transactions:[tx('late','expense',1000,'2026-12-01'),tx('future','expense',2000,'2027-01-01')]};
 assert.equal(totals(s,{asOf,through:'2026-12-31'}).projected,9000);
 assert.equal(totals(s,options).projected,7000);assert.throws(()=>totals(s,{asOf,through:'2026-12-01'}));
});

test('API exige versão 2 e recusa clientes antigos antes de escrever',async()=>{
 let writes=0;const DB={prepare(){writes++;return {bind(){return {run:async()=>({meta:{changes:1}})}}}}};
 const request=data=>new Request('https://test/api/state',{method:'PUT',headers:{origin:'https://test','oai-authenticated-user-id':'synthetic'},body:JSON.stringify({data,revision:0})});
 assert.equal((await worker.fetch(request(base()),{DB})).status,400);assert.equal(writes,0);
 assert.equal((await worker.fetch(request(normalizeState(base())),{DB})).status,200);assert.equal(writes,1);
});

test('mesmo domínio é executado no bundle do navegador e no servidor',async()=>{
 const html=await withSpreadsheet('<!-- spreadsheet-module -->');const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const context={Intl,Date,structuredClone};runInNewContext(script,context);
 const s={...base(),schemaVersion:2,transactions:[tx('planned','expense',1500,'2026-12-20'),tx('actual','income',2000,'2026-12-04','realized')]};
 assert.deepEqual(JSON.parse(JSON.stringify(context.FinanceDomain.totals(s,options))),JSON.parse(JSON.stringify(totals(s,options))));
});
import {backupText,readBackup,statePayload,MAX_PAYLOAD} from '../lib/finance-domain.js';
test('backup grande indentado e compacto preservam dez mil movimentos',async()=>{
 const data={schemaVersion:2,accounts:[{id:'a',name:'A',initial:100000}],goals:[],transactions:Array.from({length:10000},(_,i)=>({id:String(i),type:'income',account:'a',amount:1,date:'2026-12-01',realizedDate:'2026-12-01',status:'realized',goal:null,description:'á'+'x'.repeat(129),category:'Outros'}))};
 const old=new Blob([JSON.stringify({format:'bolso-v2',data},null,2)]),compact=new Blob([backupText(data)]);
 assert.ok(old.size>MAX_PAYLOAD&&compact.size<MAX_PAYLOAD);
 for(const file of [old,compact])assert.deepEqual(await readBackup(file,123,{asOf:'2026-12-12'}),data);
 await assert.rejects(readBackup({size:16000001},1),/16 MB/);
 const extra=MAX_PAYLOAD-Buffer.byteLength(statePayload(data,123));
 data.padding='a'.repeat(extra-13);
 assert.throws(()=>statePayload(data,123),/4 MB/);
 data.padding=data.padding.slice(13);
 assert.equal(Buffer.byteLength(statePayload(data,Number.MAX_SAFE_INTEGER-1)),MAX_PAYLOAD);
 const saved=JSON.parse(statePayload(data,9));
 assert.deepEqual(await readBackup(new Blob([backupText(saved.data)]),10,{asOf:'2026-12-12'}),data);
 data.padding+='é';
 await assert.rejects(readBackup(new Blob([backupText(data)]),123),/4 MB/);
});

const reserveDayA='2025-01-10',reserveDayB='2025-01-15',reserveDayC='2025-01-20';
const reserveFixture=(...transactions)=>({...base(),schemaVersion:2,transactions});
const actualReserve=(id,type,amount,date,patch={})=>tx(id,type,amount,date,'realized',patch);
const funding=()=>actualReserve('aporte','reserve',5000,reserveDayB);
const draft=()=>actualReserve('resgate','withdraw',4000,reserveDayA);
const lawful=()=>reserveFixture(funding(),actualReserve('resgate','withdraw',4000,reserveDayC));

test('resgates retroativos são avaliados pela data efetiva, não pelo vencimento',()=>{
 const before=reserveFixture(funding()),next=reserveFixture(funding(),{...draft(),date:reserveDayC});
 assert.throws(()=>validateStateChange(before,next,options),/resgate sem saldo.*10\/01\/2025/);
 assert.equal(validateStateChange(before,lawful(),options).transactions.length,2);
});
test('edição de valor, data, exclusão ou reversão de aporte não pode criar déficit no histórico',()=>{
 const before=reserveFixture(actualReserve('early','reserve',5000,reserveDayA),draft(),funding());
 for(const which of ['valor','data','exclusão','reversão']){
  const next=structuredClone(before),early=next.transactions[0];
  if(which==='valor')early.amount=3999;
  else if(which==='data')early.realizedDate=reserveDayC;
  else if(which==='exclusão')next.transactions.shift();
  else Object.assign(early,{status:'planned',realizedDate:null,date:'2026-12-31'});
  assert.throws(()=>validateStateChange(before,next,options),/resgate sem saldo/,which);
 }
 assert.equal(before.transactions[0].amount,5000);
});
test('histórico mede cada dia por conta e objetivo, sem compensar valores em outro vínculo',()=>{
 const before=reserveFixture(funding());
 before.accounts.push({id:'b',name:'Conta B',initial:50000});
 before.goals.push({id:'g2',name:'Meta B',target:30000});
 const elsewhere=[
  actualReserve('other-bank','reserve',10000,reserveDayA,{account:'b'}),
  actualReserve('other-goal','reserve',5000,reserveDayA,{goal:'g2'})
 ];
 const next={...before,transactions:[...before.transactions,...elsewhere,draft()]};
 assert.throws(()=>validateStateChange(before,next,options),/resgate sem saldo/);
});
test('aportes e resgates no mesmo dia são líquidos, sem depender de ordem/id',async()=>{
 const {goalInsights}=await import('../lib/finance-phase4.js');
 const a=actualReserve('z-aporte','reserve',5000,reserveDayA),w=actualReserve('a-resgate','withdraw',4000,reserveDayA);
 for(const items of [[w,a],[a,w]]){
  const next=reserveFixture(...items);
  validateStateChange(reserveFixture(),next,options);
  assert.deepEqual(goalInsights(next,options)[0].history.map(x=>x.balance),[5000,1000]);
 }
});
test('legado inválido continua exportável e permite edição alheia e reparo progressivo',async()=>{
 const {backupText,readBackup}=await import('../lib/finance-domain.js');
 const {goalInsights}=await import('../lib/finance-phase4.js');
 const previous=reserveFixture(funding(),draft());
 const original=structuredClone(previous);
 assert.deepEqual(await readBackup(new Blob([backupText(previous)]),10,options),previous);
 assert.equal(goalInsights(previous,options)[0].history[0].balance,-4000);
 const other=structuredClone(previous);
 other.transactions.push(tx('entrada','income',1000,reserveDayA,'realized'));
 assert.equal(validateStateChange(previous,other,options),other);
 const partial=structuredClone(other);partial.transactions[1].amount=1000;
 assert.equal(validateStateChange(other,partial,options),partial);
 assert.throws(()=>validateStateChange(partial,other,options),/resgate sem saldo/);
 const fixed=structuredClone(partial);fixed.transactions[1].realizedDate=reserveDayB;
 assert.equal(validateStateChange(partial,fixed,options),fixed);
 assert.deepEqual(previous,original);
 const v1={...previous,schemaVersion:1,transactions:previous.transactions.map(({status,realizedDate,...other})=>other)};
 assert.equal(validateStateChange(v1,other,options),other);
});
test('legado não autoriza prolongar déficit com o mesmo pior saldo',()=>{
 const old=reserveFixture(funding(),draft());
 const beyond=reserveFixture({...funding(),realizedDate:reserveDayC},draft());
 assert.throws(()=>validateStateChange(old,beyond,options),/resgate sem saldo.*15\/01\/2025/);
});
test('formulário valida transição antes do PUT, sem alterar estado em caso de rejeição',async()=>{
 const {readFile}=await import('node:fs/promises');
 const html=await readFile('app.html','utf8'),code=html.slice(html.indexOf('async function persist(next'),html.indexOf('function field('));
 const state=reserveFixture(funding()),original=structuredClone(state);
 let calls=0;
 const persist=runInNewContext(code+'\npersist',{state,FinanceDomain:{normalizeState,validateStateChange},pendingSave:null,ready:true,busy:false,fetch(){calls++}});
 await assert.rejects(()=>persist(reserveFixture(funding(),draft())),/resgate sem saldo/);
 assert.equal(calls,0);
 assert.deepEqual(state,original);
});
test('Worker não grava resgate retroativo, mas lê, mantém e corrige legado',async t=>{
 const {DatabaseSync}=await import('node:sqlite');
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 sql.exec('CREATE TABLE finance_state (user_id TEXT PRIMARY KEY,data TEXT NOT NULL,revision INTEGER NOT NULL)');
 const DB={prepare(statement){return {bind(...args){const q=sql.prepare(statement);return {first:async()=>q.get(...args),run:async()=>({meta:q.run(...args)})}}}}};
 const call=(method,data,revision)=>worker.fetch(new Request('https://finance.test/api/state',{method,headers:{origin:'https://finance.test','oai-authenticated-user-id':'sintetico'},...(method==='PUT'?{body:JSON.stringify({data,revision})}:{})}),{DB});
 const put=(data,revision)=>call('PUT',data,revision),get=async()=>await (await call('GET')).json();
 const old=reserveFixture(funding(),draft()),valid=reserveFixture(funding());
 assert.equal((await put(old,0)).status,400);
 assert.equal((await get()).revision,0);
 assert.equal((await put(valid,0)).status,200);
 const fail=await put(old,1);
 assert.equal(fail.status,400);assert.match((await fail.json()).error,/resgate sem saldo/);
 assert.deepEqual(await get(),{data:valid,revision:1});
 assert.equal((await put(old,2)).status,409);
 sql.prepare('UPDATE finance_state SET data=?').run(JSON.stringify(old)); // fixture that predates the rule
 assert.deepEqual((await get()).data,old);
 const other={...old,transactions:[...old.transactions,tx('entrada','income',500,reserveDayA,'realized')]};
 assert.equal((await put(other,1)).status,200);
 assert.equal((await put(valid,2)).status,200); // delete the bad withdrawal
 assert.deepEqual(await get(),{data:valid,revision:3});
});
