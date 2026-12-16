import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {members} from '../lib/members.js';
import {normalizeState} from '../lib/finance-domain.js';
import {openChrome,routeLocal} from './test-chrome.mjs';

const password='sintetico-local-123';
async function fixture(t){
 const pg=new PGlite();
 t.after(()=>pg.close());
 await pg.exec('create role bolso_runtime;'+await readFile('scripts/convites.sql','utf8'));
 const code=randomBytes(32).toString('hex');
 await pg.query("insert into bolso.links values ($1,$2,'','owner',now()+interval '1 hour')",[randomUUID(),createHash('sha256').update(code).digest('hex')]);
 await pg.exec('set role bolso_runtime');
 const db={
  query(sql,args){return {sql,args,then(resolve,reject){pg.query(sql,args).then(r=>resolve(r.rows),reject)}}},
  transaction:ops=>pg.transaction(async tx=>{
   const result=[];
   for(const {sql,args} of ops)result.push((await tx.query(sql,args)).rows);
   return result;
  })
 };
 const run=members(db);
 async function call(body,session={},route='auth',method=body?'POST':'GET',extra={}){
  const headers={host:'localhost',origin:'https://localhost',cookie:session.cookie,'x-bolso-member':session.id,...extra};
  const result={};
  const res={setHeader(k,v){if(k==='Set-Cookie')result.cookie=v.split(';')[0];if(k==='X-Bolso-Member')result.id=v},end(s){result.status=this.statusCode;result.data=JSON.parse(s)}};
  await run({method,headers,body},res,route);
  return result;
 }
 return {call,code,pg};
}

test('Convites, perfis, isolamento financeiro por sessão e RLS, recuperação e suspensão',async t=>{
 const {code,call,pg}=await fixture(t);
 const owner=await call({mode:'invite',email:'admin@example.test',password,name:'Admin',code});
 assert.equal(owner.status,200);
 owner.id=(await call(null,owner)).data.me.id;
 const email='pessoa@example.test';
 const issue=()=>call({mode:'issue',email},owner);
 const join=code=>call({mode:'invite',email,name:'Beta',password,admin:true,code});
 assert.equal((await join(code)).status,401);
 const first=await issue();
 await call({mode:'cancel',id:(await call(null,owner)).data.links[0].id},owner);
 assert.equal((await join(first.data.code)).status,401);
 const link=await issue();
 const user=await join(link.data.code);
 assert.equal(user.status,200);
 assert.equal((await join(link.data.code)).status,401);
 const {me}= (await call(null,user)).data;
 assert.equal(me.admin,false);user.id=me.id;
 assert.equal((await call({mode:'issue',email},user)).status,403);
 const state=s=>call(null,s,'state');
 const data=normalizeState({accounts:[],goals:[],transactions:[]});
 const save=(s,extra)=>call({revision:0,data},s,'state','PUT',extra);
 assert.equal((await save(user,{'x-bolso-import':'save'})).status,200);
 assert.equal((await save(user)).status,409);
 assert.equal((await save(owner,{'x-bolso-member':me.id})).status,409);
 assert.equal((await state(owner)).data.revision,0);
 assert.equal((await state(user)).data.revision,1);
 assert.ok((await state(user)).data.importSnapshot);
 assert.ok(!(await state(owner)).data.importSnapshot);
 assert.equal((await pg.query('select * from bolso.files')).rows.length,0);
 const recovery=await call({mode:'recover',email},owner);
 const reset={mode:'reset',email,code:recovery.data.code,password:password+'!'};
 const next=await call(reset);
 assert.equal(next.status,200);
 assert.equal((await call(reset)).status,401);
 assert.equal((await state(user)).status,401);
 assert.equal((await call({mode:'login',email,password})).status,401);
 await call({mode:'disable',id:me.id},owner);
 assert.equal((await state(next)).status,401);
 assert.equal((await call({mode:'login',email,password:reset.password})).status,401);
 await call({mode:'enable',id:me.id},owner);
 assert.equal((await state(next)).status,401);
 const session=await call({mode:'login',email,password:reset.password});
 assert.equal((await state(session)).data.revision,1);
 await call(null,session,'auth','DELETE');
 assert.equal((await state(session)).status,401);
});

test('Chrome 360 e 1280 • criar conta, emitir convite e entrar com perfil isolado',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const {call,code}=await fixture(t);
 await import('./build-vercel.mjs');
 const html=await readFile('public/index.html','utf8');
 const origin='http://localhost';
 let link=code;
 for(const width of [1280,360]){
  const page=await browser.newPage({viewport:{width,height:840},serviceWorkers:'block'});
  page.setDefaultTimeout(5000);
  let cookie;
  await routeLocal(page,origin,async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(!path.startsWith('/api/'))return route.fulfill({status:204});
   const r=await call(req.postDataJSON(),{cookie,id:req.headers()['x-bolso-member']},path.slice(5),req.method());
   if(r.cookie)cookie=r.cookie;
   await route.fulfill({status:r.status,json:r.data,headers:r.id?{'X-Bolso-Member':r.id}:{}});
  });
  await page.goto(origin+'/#invite='+link);
  await page.fill('#memberName','Teste');
  await page.fill('#memberEmail',width===1280?'admin@example.test':'novo@example.test');
  await page.fill('#password',password);
  await page.fill('#confirmPassword',password);
  await page.click('#loginButton');
  await page.waitForSelector('body:not(.locked)');
  assert.equal(page.url(),origin+'/');
  if(width===360)await page.locator('[data-page=more]:visible').first().click();
  await page.locator('[data-page=settings]:visible').first().click();
  await page.click('#openMembers');
  await page.waitForSelector('#members[open]');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width===1280){
   await page.fill('#members input[type=email]','novo@example.test');
   await page.getByText('Gerar convite',{exact:true}).click();
   link=(await page.getByLabel('Link privado').inputValue()).split('=')[1];
  }else assert.equal(await page.locator('#members input[type=email]').count(),0);
  await page.close();
 }
});
