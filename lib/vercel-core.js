import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {validate,today,MAX_PAYLOAD,statePayload} from './finance-domain.js';
import {validateReserveHistoryChange} from './finance-history.js';
import {checkLogin,loginSource} from './login-limits.js';
import {logError} from './error-log.js';
import {history,metadata} from './import-history.js';
const EMPTY={accounts:[],goals:[],transactions:[]};
import {sessions} from './sessions.js';
export function createApp(store,{setupHost,now=()=>Date.now(),readOnly=false}={}){
 const respond=(route,res,status,data)=>{
  if(status>=400&&!(route==='state'&&status===401))logError({route,status,type:status===429?'RateLimit':status>=500?'StorageError':'RequestError'});
  res.statusCode=status;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data))};
 async function body(req){
  const check=size=>{if(size>MAX_PAYLOAD)throw new RangeError('Payload excedido')};
  check(Number(req.headers['content-length']));
  if(req.body!=null){
   const parsed=typeof req.body==='object'&&!Buffer.isBuffer(req.body);
   check(Buffer.byteLength(parsed?JSON.stringify(req.body):req.body));
   return parsed?req.body:JSON.parse(req.body.toString());
  }
  const chunks=[];let size=0;
  for await(const part of req){const chunk=Buffer.from(part);size+=chunk.length;check(size);chunks.push(chunk)}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }
 const {authorized,issue,logout}=sessions(store,now);
 const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
 const originOk=req=>req.headers.origin===`https://${req.headers.host}`;
 return async function handler(req,res,route){
 const reply=(res,status,data)=>respond(route,res,status,data);
 try{
 if(!['GET','POST','PUT','DELETE'].includes(req.method))return reply(res,405,{error:'Método não permitido.'});
 if(req.method!=='GET'&&!originOk(req))return reply(res,403,{error:'Origem inválida.'});
 const credentials=await store.read('auth/owner.json');const auth=credentials?.value;
 if(route==='auth'){
  if(req.method==='GET')return reply(res,200,{configured:!!auth,authenticated:!!auth&&await authorized(req,auth)});
  if(req.method==='DELETE'){
   const all=req.headers['x-bolso-logout']==='all';
   if(!await logout(req,res,auth,all))return reply(res,401,{error:'Entre novamente.'});
   return reply(res,200,{ok:true});
  }
  if(req.method!=='POST')return reply(res,405,{error:'Método não permitido.'});
  const {password,mode}=await body(req);
  const acceptable=typeof password==='string'&&password.length>=12&&password.length<=128;
  if(!auth){
   if(mode!=='setup')return reply(res,401,{error:'Senha incorreta.'});
   if(!acceptable)return reply(res,400,{error:'Use uma senha entre 12 e 128 caracteres.'});
   if(req.headers.host!==setupHost)return reply(res,403,{error:'Configure sua senha pelo endereço principal protegido da Vercel.'});
   const salt=randomBytes(16).toString('hex'),hash=scryptSync(password,salt,64).toString('hex'),created={salt,hash,key:randomBytes(32).toString('hex')};
   await store.write('auth/owner.json',created,null);await issue(res,created);return reply(res,200,{ok:true});
  }
  const result=await checkLogin(store,loginSource(req,auth.key),
   ()=>acceptable&&same(scryptSync(password,auth.salt,64).toString('hex'),auth.hash),now);
  if(result.retry){
   res.setHeader('Retry-After',String(result.retry));
   return reply(res,429,{error:'Muitas tentativas.'});
  }
  if(!result.valid)return reply(res,401,{error:'Senha incorreta.'});
  await issue(res,auth);return reply(res,200,{ok:true});
 }
 if(!auth||!await authorized(req,auth))return reply(res,401,{error:'Entre para acessar seu financeiro.'});
 if(req.method==='GET'){const data=await store.read('finance/owner.json');const current=data?.value||{data:EMPTY,revision:0};return reply(res,200,{...current,...metadata((await history(store,current)).snapshot)})}
 if(req.method!=='PUT')return reply(res,405,{error:'Método não permitido.'});
 if(readOnly)return reply(res,503,{error:'Financeiro em manutenção. Consultas e exportações continuam disponíveis.'});
 const input=await body(req);
 const operation=req.headers['x-bolso-import'];
 const current=await store.read('finance/owner.json');
 const previous=current?.value||{data:EMPTY,revision:0};
 const journal=await history(store,previous);
 if(operation==='undo'){
  if(!journal.snapshot)return reply(res,409,{error:'Importação indisponível.'});
  input.data=journal.snapshot.data;
 }else if(operation&&operation!=='save')return reply(res,400,{error:'Operação inválida.'});
 if(input.data?.schemaVersion!==2)return reply(res,400,{error:'Atualize o aplicativo antes de salvar.'});const asOf=today();validate(input.data,{asOf});if(!Number.isSafeInteger(input.revision)||input.revision<0||input.revision===Number.MAX_SAFE_INTEGER)return reply(res,400,{error:'Revisão inválida.'});
 try{statePayload(input.data,input.revision)}catch(error){if(error instanceof RangeError)return reply(res,413,{error:error.message});throw error}
 if(previous.revision!==input.revision)return reply(res,409,{error:'Os dados mudaram em outra aba. Recarregue antes de continuar.'});
 if(operation&&((await store.read('finance/owner.json'))?.value.revision||0)!==input.revision)return reply(res,409,{error:'Dados alterados.'});
 validateReserveHistoryChange(previous.data,input.data,{asOf});
 const info=await journal.prepare(operation,input.data);
 await store.write('finance/owner.json',{data:input.data,revision:input.revision+1},current?.etag||null);return reply(res,200,{revision:input.revision+1,...info,...(operation==='undo'?{data:input.data}:{})});
 }catch(error){if(error instanceof RangeError&&error.message==='Payload excedido')return reply(res,413,{error:'Arquivo muito grande.'});if(store.conflict(error))return reply(res,409,{error:'Os dados mudaram em outra aba. Recarregue a página.'});if(['NeonStorageError','BlobStorageError'].includes(error.name)||error.message?.includes('Blob')||error.message?.includes('token'))return reply(res,503,{error:'Armazenamento indisponível. Tente novamente.'});if(error.name==='SyntaxError')return reply(res,400,{error:'Dados inválidos.'});return reply(res,400,{error:error.message||'Não foi possível concluir.'})}};
}
