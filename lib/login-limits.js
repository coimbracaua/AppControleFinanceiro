import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';

const path='auth/login-limits.json';
const windowMs=30*60_000;
const delays=[60,300,900];
const active=(entry,time)=>entry&&time-entry.last<windowMs;
function failure(entry,time){
 const count=(active(entry,time)?entry.count:0)+1;
 const delay=count<5?0:delays[Math.min(count-5,delays.length-1)];
 return {count,last:time,until:time+delay*1000};
}
export function loginSource(req,key){
 const forwarded=req.headers['x-vercel-forwarded-for']?.split(',')[0].trim();
 const ip=isIP(forwarded||'')?forwarded:req.socket?.remoteAddress||'unknown';
 return createHmac('sha256',key).update('login:'+ip).digest('hex');
}

// Uma conta por ambiente. Uma gravação condicional inclui conta e origens.
export async function checkLogin(store,source,verify,now){
 let valid;
 for(let attempt=0;attempt<8;attempt++){
  const doc=await store.read(path);
  const {account,ips={}}=doc?.value||{};
  const time=now();
  const wait=()=>Math.max(0,Math.ceil((Math.max(account?.until||0,ips[source]?.until||0)-time)/1000));
  if(wait())return {retry:wait()};
  valid??=verify();
  if(valid&&!account&&!ips[source])return {valid};
  const kept=Object.entries(ips).filter(([id,v])=>id!==source&&active(v,time));
  const next={ips:Object.fromEntries(kept.slice(-255))};
  if(!valid){
   next.account=failure(account,time);
   next.ips[source]=failure(ips[source],time);
  }
  try{
   await store.write(path,next,doc?.etag??null);
   const until=Math.max(next.account?.until||0,next.ips[source]?.until||0);
   return until>time?{retry:Math.ceil((until-time)/1000)}:{valid};
  }catch(error){
   if(!store.conflict(error))throw error;
  }
 }
 return {retry:1};
}
