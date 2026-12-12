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
async function request(app,route,method='GET',body=null,cookie=null,origin='https://finance.vercel.app'){const headers={host:'finance.vercel.app',origin,...(cookie?{cookie}:{})};const req={method,headers,body};const res={headers:{},setHeader(k,v){this.headers[k]=v},end(v){this.json=JSON.parse(v)}};await app(req,res,route);return res}
test('senha, sessão e finanças persistem com revisão e logout',async()=>{const app=fixture();assert.equal((await request(app,'state')).statusCode,401);assert.equal((await request(app,'auth')).json.configured,false);const setup=await request(app,'auth','POST',{mode:'setup',password:'Minha senha bem longa!'});assert.equal(setup.statusCode,200);const cookie=setup.headers['Set-Cookie'].split(';')[0];const initial=await request(app,'state','GET',null,cookie);assert.equal(initial.json.revision,0);const data={schemaVersion:2,accounts:[{id:'a',name:'Conta',initial:10000}],goals:[],transactions:[]};assert.equal((await request(app,'state','PUT',{data,revision:0},cookie)).statusCode,200);assert.equal((await request(app,'state','PUT',{data,revision:0},cookie)).statusCode,409);assert.equal((await request(app,'state','GET',null,cookie)).json.data.accounts[0].initial,10000);assert.equal((await request(app,'auth','POST',{password:'uma senha incorreta'})).statusCode,401);assert.equal((await request(app,'auth','DELETE',null,cookie)).headers['Set-Cookie'].includes('Max-Age=0'),true)});
test('rejeita origem, senha curta e sessão forjada',async()=>{const app=fixture();assert.equal((await request(app,'auth','POST',{mode:'setup',password:'uma senha bem longa'},null,'https://outra.app')).statusCode,403);assert.equal((await request(app,'auth','POST',{mode:'setup',password:'curta'})).statusCode,400);await request(app,'auth','POST',{mode:'setup',password:'senha com 12 caracteres'});assert.equal((await request(app,'state','GET',null,'bolso_session=9999999999999.fake')).statusCode,401)});
test('setup só pode acontecer no host protegido',async()=>{const app=fixture();const req={method:'POST',headers:{host:'outra.vercel.app',origin:'https://outra.vercel.app'},body:{mode:'setup',password:'senha longa com letras'}};const res={setHeader(){},end(){}};await app(req,res,'auth');assert.equal(res.statusCode,403)});
test('Vercel recusa excesso em bytes UTF-8 antes de gravar objeto ou texto',async()=>{
 const app=fixture(),setup=await request(app,'auth','POST',{mode:'setup',password:'senha teste local 123'}),cookie=setup.headers['Set-Cookie'].split(';')[0];
 const payload={revision:0,data:{schemaVersion:2,accounts:[],goals:[],transactions:[],padding:'á'.repeat(2000000)}};
 for(const body of [payload,JSON.stringify(payload)])assert.equal((await request(app,'state','PUT',body,cookie)).statusCode,413);
 assert.equal((await request(app,'state','GET',null,cookie)).json.revision,0);
});
