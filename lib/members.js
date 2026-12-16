import {randomBytes,randomUUID,createHash,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {neon} from '@neondatabase/serverless';
import {createApp} from './vercel-core.js';
import {memberStore} from './member-store.js';
import {loginSource} from './login-limits.js';

const secret=()=>randomBytes(32).toString('hex');
const digest=s=>createHash('sha256').update(s).digest('hex');
const derive=async(p,salt)=> (await promisify(scrypt)(p,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024})).toString('hex');
async function encode(password){
 const salt=secret();
 return salt+':'+await derive(password,salt);
}
async function matches(password,stored){
 const [salt,hash]=(stored||secret()+':'+secret()).split(':');
 return timingSafeEqual(Buffer.from(await derive(password,salt)),Buffer.from(hash))&&!!stored;
}
const cookie='__Host-bolso';
const setSession=(res,token)=>res.setHeader('Set-Cookie',cookie+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(token?604800:0));
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
async function read(req){
 let data=req.body;
 if(data==null){
  const chunks=[];let size=0;
  for await(const part of req){if((size+=part.length)>4096)return {};chunks.push(Buffer.from(part))}
  data=Buffer.concat(chunks);
 }
 if(Buffer.isBuffer(data)||typeof data==='string')return data.length>4096?{}:JSON.parse(data.toString())||{};
 return JSON.stringify(data).length>4096?{}:data;
}

export function members(db,{readOnly=false}={}){
 const q=(sql,...args)=>db.query(sql,args);
 const one=async(...args)=>(await q(...args))[0];
 return async(req,res,route)=>{
  const reply=(status,data)=>{
   res.statusCode=status;
   res.setHeader('Cache-Control','no-store');
   res.setHeader('Content-Type','application/json');
   res.end(JSON.stringify(data));
  };
  const fail=(status,error)=>reply(status,{error});
  const ok=(data={ok:true})=>reply(200,data);
  const denied=()=>fail(403,'Acesso não permitido.');
  try{
   const {method,headers}=req;
   if(method!=='GET'&&headers.origin!=='https://'+headers.host)return denied();
   const token=headers.cookie?.match(/(?:^|;\s*)__Host-bolso=([a-f0-9]{64})(?:;|$)/)?.[1];
   const me=token&&await one(`select p.id,p.email,p.name,p.admin,s.id as sid from bolso.sessions s
    join bolso.people p on p.id=s.person where s.digest=$1 and s.expires>now() and p.enabled and p.generation=s.generation`,digest(token));
   if(route==='state'){
    if(!me)return fail(401,'Entre para acessar seu financeiro.');
    if(method!=='GET'&&headers['x-bolso-member']!==me.id)return fail(409,'A conta mudou. Recarregue a página.');
    res.setHeader('X-Bolso-Member',me.id);
    return createApp(memberStore(db,me.id),{member:true,readOnly})(req,res,route);
   }
   if(method==='GET'){
    if(!me)return ok({configured:true,multiuser:true,authenticated:false});
    const sessions=await q('select id,device,created from bolso.sessions where person=$1 and expires>now() and generation=(select generation from bolso.people where id=$1) order by created desc',me.id);
    const users=me.admin?await q('select id,name,email,enabled,last_login from bolso.people where not admin order by name'):[];
    const links=me.admin?await q('select id,email,purpose,expires from bolso.links where expires>now()'):[];
    return ok({configured:true,multiuser:true,authenticated:true,me,sessions,users,links});
   }
   if(method==='DELETE'){
    if(me){
     if(headers['x-bolso-logout']==='all')await q('update bolso.people set generation=generation+1 where id=$1',me.id);
     else await q('delete from bolso.sessions where id=$1',me.sid);
    }
    setSession(res,'');return ok();
   }
   if(method!=='POST')return fail(405,'Método não permitido.');
   const {mode,password,current,email:raw,name:label,code,id}=await read(req);
   const email=typeof raw==='string'?raw.trim().toLowerCase():'';
   const name=typeof label==='string'?label.trim():'';
   const mail=email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
   const valid=typeof password==='string'&&password.length>=12&&password.length<=128;
   const invalid=()=>fail(401,'Confira o e-mail, a senha ou a validade do link.');
   const sensitive=mode==='erase'||mode==='generateRecovery';
   if(sensitive){
    if(!me||headers['x-bolso-member']!==me.id)return denied();
    if(mode==='erase'&&(!me.admin||!uuid(id)||id===me.id||!mail))return denied();
   }
   if(sensitive||['login','invite','reset','password','recoverSelf'].includes(mode)){
    if(mode==='password'&&(!me||headers['x-bolso-member']!==me.id))return denied();
    if(!sensitive&&!valid)return fail(400,'Use entre 12 e 128 caracteres.');
    const account=sensitive||mode==='password'?me?.email:email;
    if(!account||!sensitive&&mode!=='password'&&!mail)return invalid();
    const counts=await q(`insert into bolso.limits as l(key,attempts,until_at)
     values ($1,1,now()+interval '10 minutes'),($2,1,now()+interval '10 minutes')
     on conflict(key) do update set attempts=case when l.until_at<=now() then 1 else l.attempts+1 end,
     until_at=case when l.until_at<=now() then excluded.until_at else l.until_at end returning key,attempts,ceil(extract(epoch from until_at-now())) as delay`,
     'ip:'+loginSource(req,'bolso-preview'),'mail:'+digest(account));
    const blocked=counts.find(x=>x.attempts>(x.key.startsWith('ip:')?60:10));
    if(blocked){res.setHeader('Retry-After',String(blocked.delay));return fail(429,'Muitas tentativas. Aguarde alguns minutos.')}
    if(sensitive){
     const row=await one('select password_hash from bolso.people where id=$1 and enabled',me.id);
     if(typeof current!=='string'||!await matches(current,row?.password_hash))return invalid();
     if(mode==='erase'){
      const result=await one('select bolso.erase_member($1,$2,$3,$4) as removed',digest(token),row.password_hash,id,email);
      if(result?.removed!==true)return fail(409,'Exclusão não confirmada. Confira o e-mail e se a conta está suspensa.');
      const remaining=await one(`select exists(select from bolso.people where id=$1 or email=$2)
       or exists(select from bolso.sessions where person=$1)
       or exists(select from bolso.links where email=$2) as present`,id,email);
      if(remaining?.present!==false)return fail(409,'A exclusão não foi confirmada pelo banco. Atualize a lista de pessoas.');
      return ok({ok:true,removedId:id});
     }
     const recovery=randomBytes(20).toString('hex');
     const updated=await one(`update bolso.people set recovery_hash=$1,recovery_until=now()+interval '180 days'
      where id=$2 and password_hash=$3 and enabled and generation=(select generation from bolso.sessions where id=$4 and expires>now())
      returning recovery_until`,digest(recovery),me.id,row.password_hash,me.sid);
     if(!updated)return denied();
     return ok({recovery,expires:updated.recovery_until});
    }
    if(mode==='recoverSelf'){
     const recovery=typeof code==='string'?code.replace(/[\s-]/g,'').toLowerCase():'';
     if(!/^[a-f0-9]{40}$/.test(recovery))return invalid();
     const changed=await one(`with changed as (
      update bolso.people set password_hash=$1,generation=generation+1,recovery_hash=null,recovery_until=null
      where email=$2 and enabled and recovery_hash=$3 and recovery_until>now() returning email
     ), cancelled as (delete from bolso.links where email in (select email from changed))
     select count(*)::int as total from changed`,await encode(password),email,digest(recovery));
     if(!changed.total)return invalid();
     await q('delete from bolso.limits where key=$1','mail:'+digest(email));
     setSession(res,'');return ok();
    }
    let person;
    if(mode==='login'||mode==='password'){
     const row=await one('select id,password_hash,generation from bolso.people where email=$1 and enabled',account);
     if(!await matches(mode==='login'?password:typeof current==='string'?current:'',row?.password_hash))return invalid();
     if(mode==='password'){
      await q(`with changed as (update bolso.people set password_hash=$1,generation=generation+1 where id=$2 and generation=$3 returning email)
       delete from bolso.links where email in (select email from changed)`,await encode(password),row.id,row.generation);
      setSession(res,'');return ok();
     }
     person=row;
    }else{
     if(typeof code!=='string'||!/^[a-f0-9]{64}$/.test(code))return invalid();
     const hash=digest(code);
     if(mode==='invite'){
      if(!name||name.length>80)return fail(400,'Informe seu nome com até 80 caracteres.');
      person=await one(`with used as (delete from bolso.links where digest=$1 and (email=$2 or purpose='owner') and purpose in ('invite','owner') and expires>now() returning purpose)
       insert into bolso.people(id,email,name,password_hash,admin) select $3,$2,$4,$5,purpose='owner' from used returning id,generation`,hash,email,randomUUID(),name,await encode(password));
     }else{
      person=await one(`with used as (delete from bolso.links where digest=$1 and email=$2 and purpose='reset' and expires>now() returning email)
       update bolso.people set password_hash=$3,generation=generation+1 where email in (select email from used) and enabled returning id,generation`,hash,email,await encode(password));
     }
    }
    if(!person)return invalid();
    const session=secret();
    const issued=await one(`with active as (update bolso.people set last_login=now() where id=$1 and generation=$2 and enabled returning id,generation)
     insert into bolso.sessions(id,person,generation,device,digest) select $3,id,generation,$4,$5 from active returning id`,
     person.id,person.generation,randomUUID(),String(headers['user-agent']||'Navegador').slice(0,160),digest(session));
    if(!issued)return invalid();
    await q('delete from bolso.limits where key=$1 or until_at<now()', 'mail:'+digest(account));
    setSession(res,session);return ok();
   }
   if(!me||headers['x-bolso-member']!==me.id)return denied();
   if(mode==='profile'&&name&&name.length<=80){await q('update bolso.people set name=$1 where id=$2',name,me.id);return ok()}
   if(mode==='disconnect'&&uuid(id)){await q('delete from bolso.sessions where person=$1 and id=$2',me.id,id);return ok()}
   if(!me.admin)return denied();
   if(mode==='issue'||mode==='recover'){
    if(!mail)return fail(400,'Confira o e-mail.');
    const recover=mode==='recover',link=secret();
    const saved=await one(`insert into bolso.links(id,email,digest,purpose,expires)
     select $1,$2,$3,$4,now()+$5::interval where ${recover?'exists(select 1 from bolso.people where email=$2 and enabled and not admin)':'not exists(select 1 from bolso.people where email=$2)'}
     on conflict(email) do update set id=excluded.id,digest=excluded.digest,purpose=excluded.purpose,expires=excluded.expires returning expires`,
     randomUUID(),email,digest(link),recover?'reset':'invite',recover?'30 minutes':'48 hours');
    return saved?ok({code:link,expires:saved.expires}):fail(409,'Confira o cadastro e a situação da conta.');
   }
   if(!uuid(id))return denied();
   if(mode==='cancel'){await q('delete from bolso.links where id=$1',id);return ok()}
   if(['disable','enable','revoke'].includes(mode)){
    await q(`with changed as (update bolso.people set enabled=case when $1='revoke' then enabled else $1='enable' end,generation=generation+1
     where id=$2 and not admin returning email) delete from bolso.links where email in (select email from changed)`,mode,id);
    return ok();
   }
   return denied();
  }catch(e){
   if(e.code==='P0001')return fail(409,'A exclusão foi cancelada porque ainda havia dados vinculados.');
   if(e.code==='23505'||e instanceof SyntaxError)return fail(400,'Confira os dados do cadastro.');
   return fail(503,'Não foi possível acessar o serviço. Tente novamente.');
  }
 };
}

export function previewHandler(env){
 const unavailable=(_req,res)=>{res.statusCode=503;res.setHeader('Cache-Control','no-store');res.end(JSON.stringify({error:'Preview em configuração.'}))};
 try{
  if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='codex/neon-multiusuario-convites')return unavailable;
  const url=new URL(env.BOLSO_PREVIEW_URL);
  if(url.pathname!=='/bolso_convites'||url.username!=='bolso_runtime'||!url.hostname.endsWith('.neon.tech'))return unavailable;
  return members(neon(url.href),{readOnly:env.FINANCE_READ_ONLY==='true'});
 }catch{return unavailable}
}
