import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../lib/vercel-core.js';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {withVercelLogin} from './vercel-login.mjs';

const template=await readFile(new URL('../app.html',import.meta.url),'utf8');
test('build recusa marcadores de login ausentes ou duplicados',()=>{
 for(const marker of ['/* vercel-login */','/* end-vercel-login */','/* vercel-ready */','/* vercel-load-error */']){
  assert.equal(template.split(marker).length-1,1,'app.html deve conter exatamente uma ocorrência de '+marker);
  const message='Login Vercel: marcador ausente ou duplicado: '+marker;
  assert.throws(()=>withVercelLogin(template.replace(marker,'')),{message});
  assert.throws(()=>withVercelLogin(template+marker),{message});
 }
});
test('estado 401 exibe login ou cadastro na Vercel mesmo se a abertura de load mudar',async()=>{
 const html=withVercelLogin(template.replace('async function load(){','async function load(){\n'));
 assert.match(html,/<body class="locked"><main id="access">/);
 assert.doesNotMatch(template,/signin-with-chatgpt|signout-with-chatgpt/);
 assert.doesNotMatch(html,/signin-with-chatgpt|signout-with-chatgpt/);
 const script=html.slice(html.indexOf('async function showLogin()'),html.indexOf('let sheetTables='));
 for(const configured of [true,false]){
  const nodes={};
  const $=id=>nodes[id]??={classList:{remove(){},add(){}},innerHTML:''};
  const fetch=async url=>url==='/api/state'?{status:401,json:async()=>({})}:{ok:true,json:async()=>({configured})};
  await runInNewContext(script+'\nload()',{$,requestApp:fetch});
  assert.match($('#accessContent').innerHTML,/id="loginForm"/);
  assert.equal($('#accessContent').innerHTML.includes('id="confirmPassword"'),!configured);
  assert.equal(typeof $('#loginForm').onsubmit,'function');
 }
});
function fixture(){const values=new Map();let version=0;const store={read:async k=>values.get(k)||null,write:async(k,value,etag)=>{if((values.get(k)?.etag||null)!==etag)throw Error('conflict');values.set(k,{value,etag:String(++version)})},conflict:e=>e.message==='conflict'};return createApp(store,{setupHost:'finance.vercel.app'})}
async function request(app,route,method='GET',body=null,cookie=null,origin='https://finance.vercel.app',extra={}){const headers={...extra,host:'finance.vercel.app',origin,...(cookie?{cookie}:{})};const req={method,headers,body};const res={headers:{},setHeader(k,v){this.headers[k]=v},end(v){this.json=JSON.parse(v)}};await app(req,res,route);return res}
test('senha, sessão e finanças persistem com revisão e logout',async()=>{const app=fixture();assert.equal((await request(app,'state')).statusCode,401);assert.equal((await request(app,'auth')).json.configured,false);const setup=await request(app,'auth','POST',{mode:'setup',password:'Minha senha bem longa!'});assert.equal(setup.statusCode,200);const cookie=setup.headers['Set-Cookie'].split(';')[0];const initial=await request(app,'state','GET',null,cookie);assert.equal(initial.json.revision,0);const data={schemaVersion:2,accounts:[{id:'a',name:'Conta',initial:10000}],goals:[],transactions:[]};assert.equal((await request(app,'state','PUT',{data,revision:0},cookie)).statusCode,200);assert.equal((await request(app,'state','PUT',{data,revision:0},cookie)).statusCode,409);assert.equal((await request(app,'state','GET',null,cookie)).json.data.accounts[0].initial,10000);assert.equal((await request(app,'auth','POST',{password:'uma senha incorreta'})).statusCode,401);assert.equal((await request(app,'auth','DELETE',null,cookie)).headers['Set-Cookie'].includes('Max-Age=0'),true)});
test('rejeita origem, senha curta e sessão forjada',async()=>{const app=fixture();assert.equal((await request(app,'auth','POST',{mode:'setup',password:'uma senha bem longa'},null,'https://outra.app')).statusCode,403);assert.equal((await request(app,'auth','POST',{mode:'setup',password:'curta'})).statusCode,400);await request(app,'auth','POST',{mode:'setup',password:'senha com 12 caracteres'});assert.equal((await request(app,'state','GET',null,'bolso_session=9999999999999.fake')).statusCode,401)});
test('setup só pode acontecer no host protegido',async()=>{const app=fixture();const req={method:'POST',headers:{host:'outra.vercel.app',origin:'https://outra.vercel.app'},body:{mode:'setup',password:'senha longa com letras'}};const res={setHeader(){},end(){}};await app(req,res,'auth');assert.equal(res.statusCode,403)});
test('Vercel recusa excesso em bytes UTF-8 antes de gravar objeto ou texto',async()=>{
 const app=fixture(),setup=await request(app,'auth','POST',{mode:'setup',password:'senha teste local 123'}),cookie=setup.headers['Set-Cookie'].split(';')[0];
 const payload={revision:0,data:{schemaVersion:2,accounts:[],goals:[],transactions:[],padding:'á'.repeat(2000000)}};
 for(const body of [payload,JSON.stringify(payload)])assert.equal((await request(app,'state','PUT',body,cookie)).statusCode,413);
 assert.equal((await request(app,'state','GET',null,cookie)).json.revision,0);
});

import {checkLogin,loginSource} from '../lib/login-limits.js';

test('Bloqueio progressivo por origem e conta, concorrência, expiração e sucesso',async()=>{
 let time=0,doc=null,etag=0;
 const store={
  read:async()=>structuredClone(doc),
  async write(k,value,expected){
   if((doc?.etag??null)!==expected)throw Error('conflict');
   doc={value,etag:String(++etag)};
  },
  conflict:e=>e.message==='conflict'
 };
 const attempt=(ip,ok=false)=>checkLogin(store,ip,()=>ok,()=>time);
 const results=await Promise.all(Array.from({length:5},()=>attempt('a')));
 assert.equal(results.filter(r=>r.retry===60).length,1);
 assert.equal((await attempt('b')).retry,60);
 time+=60000;
 assert.equal((await attempt('b',true)).valid,true);
 assert.equal((await attempt('a')).retry,300);
 time+=300000;
 assert.equal((await attempt('a')).retry,900);
 time+=900000;
 assert.equal((await attempt('a',true)).valid,true);
 for(let i=0;i<4;i++)assert.equal((await attempt('a')).valid,false);
 time+=1800001;
 assert.equal((await attempt('a')).valid,false);
 const key=loginSource({headers:{'x-vercel-forwarded-for':'192.0.2.10'}},'teste');
 assert.match(key,/^[a-f0-9]{64}$/);
});

test('A quinta senha incorreta bloqueia inclusive outra instância com Retry-After',async()=>{
 let time=0;
 const values=new Map();
 const store={read:async k=>values.get(k),write:async(k,value)=>values.set(k,{value,etag:'v'}),conflict:()=>false};
 const instance=()=>createApp(store,{setupHost:'finance.vercel.app',now:()=>time});
 const password='teste somente local';
 await request(instance(),'auth','POST',{mode:'setup',password});
 for(let i=0;i<5;i++){
  const result=await request(instance(),'auth','POST',{password:'valor incorreto'});
  assert.equal(result.statusCode,i===4?429:401);
  if(i===4)assert.equal(result.headers['Retry-After'],'60');
 }
 time+=1000;
 const locked=await request(instance(),'auth','POST',{password});
 assert.equal(locked.headers['Retry-After'],'59');
 assert.equal(locked.headers['Set-Cookie'],undefined);
 time+=59000;
 assert.equal((await request(instance(),'auth','POST',{password})).statusCode,200);
});

test('Cabeçalhos de proteção aplicam-se a todas as rotas',async()=>{
 const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
 const headers=Object.fromEntries(config.headers.find(r=>r.source==='/(.*)').headers.map(h=>[h.key,h.value]));
 assert.equal(headers['Strict-Transport-Security'],'max-age=63072000; includeSubDomains');
 assert.equal(headers['Referrer-Policy'],'strict-origin-when-cross-origin');
 assert.equal(headers['Permissions-Policy'],'camera=(), microphone=(), geolocation=(), payment=()');
});

import {safeLog} from '../lib/error-log.js';
import clientError from '../api/client-error.js';

test('Log de erros descarta campos sensíveis e nomes arbitrários',()=>{
 const secret='conteúdo particular';
 const record=safeLog({route:'auth',status:429,type:'RateLimit',password:secret,senha:secret,token:secret,valor:12345,descricao:secret,body:{secret}});
 assert.deepEqual(Object.keys(record),['type','route','status','timestamp']);
 assert.equal(record.route,'/api/auth');
 assert.ok(!JSON.stringify(safeLog({type:secret,route:secret,status:secret})).includes(secret));
});

test('Erro do navegador só aceita mensagens pequenas da própria origem e não ecoa conteúdo',async t=>{
 const log=t.mock.method(console,'error',()=>{});
 const report=async body=>{
  const res={setHeader(){},end(v){this.output=v}};
  await clientError({method:'POST',headers:{origin:'https://local.test',host:'local.test','content-type':'application/json'},body},res);
  assert.equal(res.output,undefined);
  return res.statusCode;
 };
 assert.equal(await report({message:'a'.repeat(1025)}),413);
 assert.equal(await report({}),400);
 assert.equal(await report({name:'TypeError',message:'senha particular',route:'settings',version:'token particular'}),204);
 const records=log.mock.calls.map(call=>JSON.parse(call.arguments[0]));
 assert.deepEqual(records.map(r=>r.status),[413,400,204]);
 assert.ok(records.every(r=>r.route==='/api/client-error'));
 assert.ok(!JSON.stringify(records).includes('particular'));
});

test('Monitor local limita a frequência e não transmite o texto da exceção',()=>{
 const html=withVercelLogin(template);
 const script=html.match(/<script>\(function monitorClient[\s\S]*?<\/script>/)[0].slice(8,-9);
 let time=0;
 const handlers={},sent=[];
 runInNewContext(script,{performance:{now:()=>time},document:{querySelector:()=>null},
  window:{addEventListener:(k,f)=>{handlers[k]=f}},
  fetch:async(url,opts)=>sent.push({url,body:opts.body})});
 handlers.error({error:new TypeError('senha particular')});
 handlers.unhandledrejection({reason:'segredo'});
 time=1000;
 handlers.unhandledrejection({reason:new Error('segredo')});
 assert.equal(sent.length,2);
 assert.ok(sent.every(e=>e.url==='/api/client-error'&&!/segredo|particular/.test(e.body)));
});

test('Logout revoga cópias, preserva outras sessões e exige sessão válida para revogar todas',async()=>{
 const app=fixture(),password='senha longa de teste';
 const login=async mode=>(await request(app,'auth','POST',{mode,password})).headers['Set-Cookie'].split(';')[0];
 const valid=async c=>(await request(app,'state','GET',null,c)).statusCode;
 const a=await login('setup'),b=await login('login');
 assert.notEqual(a,b);
 await request(app,'auth','DELETE',null,a);
 assert.equal(await valid(a),401);
 assert.equal(await valid(b),200);
 const all=async cookie=>{
  const res={setHeader(){},end(){}};
  await app({method:'DELETE',headers:{host:'local',origin:'https://local',cookie,'x-bolso-logout':'all'}},res,'auth');
  return res.statusCode;
 };
 assert.equal(await all(a),401);
 const c=await login('login');
 assert.equal(await all(b),200);
 assert.equal(await valid(b),401);
 assert.equal(await valid(c),401);
});
test('Sessão expirada e formato legado não autorizam acesso',async()=>{
 let time=0;
 const docs=new Map();
 const app=createApp({read:async k=>docs.get(k),write:async(k,value)=>docs.set(k,{value,etag:'1'}),conflict:()=>false},{setupHost:'finance.vercel.app',now:()=>time});
 const result=await request(app,'auth','POST',{mode:'setup',password:'senha longa de teste'});
 const cookie=result.headers['Set-Cookie'].split(';')[0];
 const {createHmac}=await import('node:crypto');
 const old='bolso_session=9999999999999.'+createHmac('sha256',docs.get('auth/owner.json').value.key).update('9999999999999').digest('hex');
 assert.equal((await request(app,'state','GET',null,old)).statusCode,401);
 time=7*86400000;
 assert.equal((await request(app,'state','GET',null,cookie)).statusCode,401);
});

test('Importação preserva cópia anterior, rejeita restauração obsoleta e consome a cópia',async()=>{
 const app=fixture(),auth=await request(app,'auth','POST',{mode:'setup',password:'teste descartável'});
 const cookie=auth.headers['Set-Cookie'].split(';')[0];
 const put=(revision,data,op)=>request(app,'state','PUT',{revision,data},cookie,undefined,{'x-bolso-import':op});
 const empty={schemaVersion:2,accounts:[],transactions:[],goals:[]};
 await put(0,empty);
 const changed={...empty,accounts:[{id:'a',name:'Teste',initial:100}]};
 const saved=await put(1,changed,'save');
 assert.equal(saved.json.importSnapshot.revision,1);
 assert.ok((await request(app,'state','GET',null,cookie)).json.importSnapshot.date);
 assert.equal((await put(1,null,'undo')).statusCode,409);
 await put(2,changed);
 const restored=await put(3,null,'undo');
 assert.deepEqual(restored.json.data.accounts,[]);
 assert.equal((await put(4,null,'undo')).statusCode,409);
});

test('Preparos simultâneos preservam a cópia do resultado efetivamente salvo',async()=>{
 const {history}=await import('../lib/import-history.js');
 let doc;
 const store={read:async()=>doc,write:async(_,value)=>{doc={value}}};
 const current={revision:2,data:{schemaVersion:2,transactions:[],accounts:[],goals:[]}};
 const a={...current.data,accounts:[{id:'a',name:'A',initial:0}]};
 await (await history(store,current)).prepare('save',a);
 await (await history(store,current)).prepare('save',{...a,accounts:[]});
 assert.equal((await history(store,{revision:3,data:a})).snapshot.revision,2);
 assert.equal((await history(store,current)).snapshot,null);
});

test('Vercel aceita leitura e reparo de legado, mas bloqueia nova insuficiência antes de gravar',async()=>{
 const docs=new Map(),writes=[];let seq=0;
 const store={read:async k=>docs.get(k)??null,write:async(k,value,etag)=>{assert.equal(etag,docs.get(k)?.etag||null);writes.push(k);docs.set(k,{value:structuredClone(value),etag:String(++seq)})},conflict:()=>false};
 const app=createApp(store,{setupHost:'finance.vercel.app'}),auth=await request(app,'auth','POST',{mode:'setup',password:'senha para transição'});
 const cookie=auth.headers['Set-Cookie'].split(';')[0],key='finance/owner.json';
 const get=()=>request(app,'state','GET',null,cookie);
 const put=(revision,data,op)=>request(app,'state','PUT',{revision,data},cookie,undefined,op?{'x-bolso-import':op}:{});
 const base={schemaVersion:2,accounts:[{id:'a',name:'Conta',initial:10000}],goals:[{id:'g',name:'Reserva',target:8000}],transactions:[]};
 const reserve=(id,type,amt,date)=>({id,type,amount:amt,date,realizedDate:date,status:'realized',account:'a',goal:'g',description:id,category:'Outros'});
 const deposit=reserve('aporte','reserve',5000,'2025-01-15'),old=reserve('out','withdraw',1000,'2025-01-10');
 const legacy={...base,transactions:[deposit,old]};
 const worse={...base,transactions:[deposit,{...old,amount:2000}]};
 assert.equal((await put(0,legacy,'save')).statusCode,400);
 assert.equal((await get()).json.revision,0);
 assert.ok(!writes.some(x=>x.startsWith('finance/')));
 docs.set(key,{value:{data:legacy,revision:1},etag:'legacy'});
 assert.deepEqual((await get()).json.data,legacy);
 assert.equal((await put(1,worse,'save')).statusCode,400);
 assert.ok(!writes.some(x=>x.startsWith('finance/')));
 const sameHistory={...legacy,accounts:[{...base.accounts[0],name:'Conta renomeada'}]};
 assert.equal((await put(1,sameHistory)).statusCode,200);
 const repaired={...base,transactions:[deposit,{...old,realizedDate:'2025-01-20'}]};
 assert.equal((await put(2,repaired)).statusCode,200);
 assert.equal((await put(3,legacy,'save')).statusCode,400);
 assert.equal((await get()).json.revision,3);
 assert.deepEqual((await get()).json.data,repaired);
});
