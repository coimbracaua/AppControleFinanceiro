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
 const upgrade=await readFile('scripts/convites-acessos.sql','utf8');
 await assert.rejects(pg.exec(upgrade),/Selecione o banco/);
 await pg.exec('rollback');
 const local=upgrade.replace("current_database() <> 'bolso_convites'","current_database() <> 'postgres'");
 await pg.exec(local);
 await pg.exec(local);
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

test('Código pessoal, revogação e exclusão definitiva restrita ao administrador',async t=>{
 const {call,pg,code}=await fixture(t);
 const owner=await call({mode:'invite',email:'admin@example.test',password,name:'Admin',code});
 owner.id=(await call(null,owner)).data.me.id;
 const email='teste@example.test';
 const invite=async()=> (await call({mode:'issue',email},owner)).data.code;
 const signup=async()=>{
  const u=await call({mode:'invite',email,password,name:'Pessoa',code:await invite()});
  u.id=(await call(null,u)).data.me.id;
  return u;
 };
 const user=await signup();
 const data=normalizeState({accounts:[],goals:[],transactions:[]});
 for(const s of [user,owner])assert.equal((await call({revision:0,data},s,'state','PUT',{'x-bolso-import':'save'})).status,200);
 const generate=async(current=password)=> (await call({mode:'generateRecovery',current},user)).data.recovery;
 assert.equal(await generate('errada'),undefined);
 const recover=code=>call({mode:'recoverSelf',email,password:password+'!',code});
 const expired=await generate();
 await pg.query("update bolso.people set recovery_until=now()-interval '1 day' where id=$1",[user.id]);
 assert.equal((await recover(expired)).status,401);
 const first=await generate(),second=await generate();
 assert.equal((await recover(first)).status,401);
 const backup=await call({mode:'recover',email},owner);
 assert.equal((await recover(second)).status,200);
 assert.equal((await recover(second)).status,401);
 assert.equal((await call({mode:'reset',email,password,code:backup.data.code})).status,401);
 assert.equal((await call(null,user,'state')).status,401);
 assert.equal((await call({mode:'login',email,password})).status,401);
 const session=await call({mode:'login',email,password:password+'!'});
 session.id=user.id;
 assert.equal((await call(null,session,'state')).data.revision,1);
 const erase={mode:'erase',id:user.id,email,current:password};
 assert.equal((await call(erase,session)).status,403);
 assert.equal((await call({...erase,id:owner.id},owner)).status,403);
 assert.equal((await call(erase,owner)).status,409);
 await call({mode:'disable',id:user.id},owner);
 assert.equal((await call({...erase,current:'incorreta'},owner)).status,401);
 assert.equal((await call({...erase,email:'outro@example.test'},owner)).status,409);
 await assert.rejects(pg.query('delete from bolso.people where id=$1',[user.id]),/permission denied/);
 const limitKey='mail:'+createHash('sha256').update(email).digest('hex');
 await pg.query("insert into bolso.limits values ($1,1,now()+interval '1 hour') on conflict do nothing",[limitKey]);
 await pg.query("insert into bolso.links values ($1,$2,$3,'reset',now()+interval '1 hour')",[randomUUID(),randomUUID(),email]);
 // Simula uma exclusão parcial sem erro explícito do PostgreSQL.
 await pg.exec(`reset role;
  create function bolso.keep_link() returns trigger language plpgsql as $$ begin return null; end $$;
  create trigger keep_link before delete on bolso.links for each row execute function bolso.keep_link();
  set role bolso_runtime;`);
 assert.equal((await call(erase,owner)).status,409);
 assert.ok((await call(null,owner)).data.users.some(u=>u.id===user.id));
 await pg.exec('reset role; drop trigger keep_link on bolso.links; set role bolso_runtime');
 const deleted=await call(erase,owner);
 assert.equal(deleted.status,200);
 assert.equal(deleted.data.removedId,user.id);
 assert.equal((await pg.query('select 1 from bolso.limits where key=$1',[limitKey])).rows.length,0);
 assert.equal((await pg.query('select 1 from bolso.links where email=$1',[email])).rows.length,0);
 assert.equal((await call(null,owner,'state')).data.revision,1);
 const again=await signup();
 assert.notEqual(again.id,user.id);
 assert.equal((await call(null,again,'state')).data.revision,0);
 await pg.exec('reset role');
 for(const [table,key] of [['files','person'],['people','id'],['sessions','person']]){
  assert.equal((await pg.query('select count(*)::int as n from bolso.'+table+' where '+key+'=$1',[user.id])).rows[0].n,0);
 }
});

test('Chrome 360 e 1280 • criar conta, emitir convite e entrar com perfil isolado',async t=>{
 const browser=await openChrome(t);
 if(!browser)return;
 const {call,code}=await fixture(t);
 await import('./build-vercel.mjs');
 const html=await readFile('public/index.html','utf8');
 const origin='http://localhost';
 let link=code,admin,simulated=0;
 for(const width of [1280,360]){
  const page=await browser.newPage({viewport:{width,height:840},serviceWorkers:'block'});
  page.setDefaultTimeout(5000);
  let cookie;
  await routeLocal(page,origin,async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(!path.startsWith('/api/'))return route.fulfill({status:204});
   if(req.postDataJSON()?.mode==='erase'&&simulated++<2){
    const json=simulated===1?{ok:true}:{ok:true,removedId:req.postDataJSON().id};
    return route.fulfill({status:200,json});
   }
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
   admin=page;
   await page.fill('#members input[type=email]','novo@example.test');
   await page.getByText('Gerar convite',{exact:true}).click();
   link=(await page.getByLabel('Link privado').inputValue()).split('=')[1];
  }else assert.equal(await page.locator('#members input[type=email]').count(),0);
  page.once('dialog',d=>d.accept());
  await page.getByLabel('Confirme sua senha',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Gerar código de recuperação'}).click();
  const key=await page.getByLabel('Código de recuperação',{exact:true}).inputValue();
  await page.keyboard.press('Escape');
  await page.click('#logout');
  await page.click('#forgot');
  await page.fill('#recoveryCode',key);
  const email=width===1280?'admin@example.test':'novo@example.test';
  await page.fill('#memberEmail',email);
  await page.fill('#password',password+'!');
  await page.fill('#confirmPassword',password+'!');
  await page.click('#loginButton');
  await page.getByText('Senha redefinida.',{exact:false}).waitFor();
  await page.fill('#memberEmail',email);
  await page.fill('#password',password+'!');
  await page.click('#loginButton');
  await page.waitForSelector('body:not(.locked)');
 }
 await admin.locator('[data-page=settings]:visible').first().click();
 await admin.click('#openMembers');
 admin.once('dialog',d=>d.accept());
 await admin.getByText('Suspender',{exact:true}).click();
 await admin.getByText('Excluir definitivamente',{exact:true}).click();
 await admin.getByLabel('Digite o e-mail da conta suspensa').fill('novo@example.test');
 await admin.getByLabel('Sua senha de administrador').fill(password+'!');
 const erase=admin.getByText('Excluir conta e dados',{exact:true});
 const check=admin.getByRole('checkbox',{name:/Confirmo a exclusão permanente/});
 await erase.click();
 assert.equal(await check.evaluate(input=>input.validity.valueMissing),true);
 for(const [width,colorScheme] of [[360,'light'],[360,'dark'],[1280,'light'],[1280,'dark']]){
  await admin.setViewportSize({width,height:840});
  await admin.emulateMedia({colorScheme});
  await admin.waitForFunction(theme=>document.documentElement.dataset.theme===theme,colorScheme);
  const background=()=>check.evaluate(input=>getComputedStyle(input).backgroundColor);
  const before=await background();
  await check.click();
  assert.equal(await check.isChecked(),true);
  assert.notEqual(await background(),before,'A marcação deve mudar o fundo da caixa');
  assert.notEqual(await background(),await check.evaluate(input=>getComputedStyle(input,'::after').backgroundColor));
  await check.press('Space');
  assert.equal(await check.isChecked(),false);
 }
 await check.check();
 for(const message of ['O servidor não confirmou','O perfil ainda aparece']){
  await erase.click();
  await admin.getByText(message,{exact:false}).waitFor();
  assert.equal(await admin.getByText('Conta e dados financeiros excluídos.').count(),0);
  await admin.getByLabel('Sua senha de administrador').fill(password+'!');
 }
 await erase.click();
 await admin.getByText('Conta e dados financeiros excluídos.').waitFor();
 assert.equal(await admin.locator('#members section').filter({hasText:'novo@example.test'}).count(),0);
});
