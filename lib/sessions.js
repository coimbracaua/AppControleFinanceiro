import {randomBytes,createHmac} from 'node:crypto';

const path='auth/sessions.json';
const lifetime=7*86400;
const digest=(token,key)=>createHmac('sha256',key).update('session:'+token).digest('hex');

function current(req,auth){
 const cookie=String(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('bolso_session='));
 const token=cookie?.slice('bolso_session='.length);
 return auth&&/^[a-f0-9]{64}$/.test(token)?digest(token,auth.key):null;
}

export function sessions(store,now){
 async function update(change){
  for(let attempt=0;attempt<6;attempt++){
   const doc=await store.read(path);
   const active=Object.fromEntries(Object.entries(doc?.value||{}).filter(([,expiry])=>expiry>now()));
   if(!change(active))return false;
   try{
    await store.write(path,active,doc?.etag??null);
    return true;
   }catch(e){if(!store.conflict(e)||attempt===5)throw e}
  }
 }
 function cookie(res,value,age){
  res.setHeader('Set-Cookie',`bolso_session=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`);
 }
 return {
  async authorized(req,auth){
   const id=current(req,auth);
   return !!id&&(await store.read(path))?.value?.[id]>now();
  },
  async issue(res,auth){
   const token=randomBytes(32).toString('hex');
   await update(active=>{
    active[digest(token,auth.key)]=now()+lifetime*1000;
    return true;
   });
   cookie(res,token,lifetime);
  },
  async logout(req,res,auth,all){
   const id=current(req,auth);
   const changed=id&&await update(active=>{
    if(!active[id])return false;
    if(all)for(const k of Object.keys(active))delete active[k];
    else delete active[id];
    return true;
   });
   cookie(res,'',0);
   return !all||!!changed;
  }
 };
}
