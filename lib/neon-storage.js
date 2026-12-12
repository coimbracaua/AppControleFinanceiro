import {neon} from '@neondatabase/serverless';
import {validate} from '../worker/index.js';

export class FinanceConflict extends Error {
 constructor(){super('Os dados mudaram em outra sessão. Recarregue antes de continuar.');this.name='FinanceConflict'}
}
export class NeonStorageError extends Error {
 constructor(){super('Armazenamento financeiro indisponível.');this.name='NeonStorageError'}
}

export function createNeonQuery(connectionString){
 let sql;
 return async (text,params=[])=>{
  try{
   if(typeof connectionString!=='string'||!connectionString.trim())throw new NeonStorageError();
   sql??=neon(connectionString);
   return await sql.query(text,params,{fetchOptions:{signal:AbortSignal.timeout(15000)}});
  }catch{throw new NeonStorageError()}
 };
}

function revisionNumber(value){
 if(!['string','number'].includes(typeof value)||!/^(0|[1-9]\d*)$/.test(String(value)))throw new NeonStorageError();
 const revision=Number(value);
 if(!Number.isSafeInteger(revision))throw new NeonStorageError();
 return revision;
}

// Only the financial document uses SQL. Authentication remains in private Blob.
// ownerId is a server-side environment scope, never an identifier from the client.
export function withNeonFinance(blob,query,{ownerId='owner'}={}){
 if(typeof ownerId!=='string'||!ownerId.trim())throw new NeonStorageError();
 const run=async(text,params)=>{
  try{
   const rows=await query(text,params);
   if(!Array.isArray(rows))throw new NeonStorageError();
   return rows;
  }catch{throw new NeonStorageError()}
 };
 const writeFinance=async(value,etag,transfer)=>{
   const expected=etag==null?0:revisionNumber(etag);
   if(expected===Number.MAX_SAFE_INTEGER)throw new NeonStorageError();
   if(!value||!Number.isSafeInteger(value.revision)||value.revision<1)throw new NeonStorageError();
   if(transfer?value.revision<=expected:value.revision!==expected+1)throw new FinanceConflict();
   let serialized;
   try{validate(value.data);serialized=JSON.stringify(value.data)}catch{throw new NeonStorageError()}
   const params=[ownerId,serialized,value.revision];
   const rows=etag==null
    ?await run('INSERT INTO public.finance_state (user_id,data,revision) VALUES ($1,$2::jsonb,$3) ON CONFLICT (user_id) DO NOTHING RETURNING revision',params)
    :await run('UPDATE public.finance_state SET data=$2::jsonb, revision=$3 WHERE user_id=$1 AND revision=$4 RETURNING revision',[...params,expected]);
   if(rows.length===0)throw new FinanceConflict();
   if(rows.length!==1||revisionNumber(rows[0]?.revision)!==value.revision)throw new NeonStorageError();
   return {etag:String(value.revision)};
 };
 return {
  async read(path){
   if(path!=='finance/owner.json')return blob.read(path);
   try{
    const rows=await run('SELECT data, revision FROM public.finance_state WHERE user_id = $1',[ownerId]);
    if(!rows.length)return null;
    if(rows.length!==1)throw new NeonStorageError();
    const revision=revisionNumber(rows[0].revision);
    // Legacy balances can require user correction after temporal classification.
    // Structural checks still run; writes always enforce the complete contract.
    validate(rows[0].data,{legacyRead:true});
    return {value:{data:rows[0].data,revision},etag:String(revision)};
   }catch{throw new NeonStorageError()}
  },
  async write(path,value,etag){
   if(path!=='finance/owner.json')return blob.write(path,value,etag);
   return writeFinance(value,etag,false);
  },
  // Maintenance-only import: the caller advances beyond both source and target
  // revisions. Regular API writes keep the strict expected + 1 contract.
  async writeTransfer(path,value,etag){
   if(path!=='finance/owner.json')throw new NeonStorageError();
   return writeFinance(value,etag,true);
  },
  conflict(error){return error instanceof FinanceConflict||blob.conflict(error)}
 };
}
