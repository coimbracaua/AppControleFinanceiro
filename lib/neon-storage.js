import {neon} from '@neondatabase/serverless';

export class FinanceConflict extends Error {}
export class NeonStorageError extends Error {
 constructor(){super('Armazenamento financeiro indisponível.');this.name='NeonStorageError'}
}

export function createNeonQuery(connectionString){
 let sql;
 return async (text,params=[])=>{
  try {
   if(!connectionString)throw new NeonStorageError();
   sql??=neon(connectionString);
   return await sql.query(text,params,{fetchOptions:{signal:AbortSignal.timeout(15000)}});
  }catch{throw new NeonStorageError()}
 };
}

function revisionNumber(value){
 if(!/^(0|[1-9]\d*)$/.test(String(value)))throw new NeonStorageError();
 const revision=Number(value);
 if(!Number.isSafeInteger(revision))throw new NeonStorageError();
 return revision;
}

// Only financial state goes to Neon. The existing private Blob still holds auth.
export function withNeonFinance(blob,query){
 return {
  async read(path){
   if(path!=='finance/owner.json')return blob.read(path);
   const rows=await query('SELECT data, revision FROM public.finance_state WHERE user_id = $1',['owner']);
   if(!rows.length)return null;
   const revision=revisionNumber(rows[0].revision);
   return {value:{data:rows[0].data,revision},etag:String(revision)};
  },
  async write(path,value,etag){
   if(path!=='finance/owner.json')return blob.write(path,value,etag);
   const expected=etag==null?0:revisionNumber(etag);
   if(!Number.isSafeInteger(value.revision)||value.revision!==expected+1)throw new FinanceConflict();
   const params=['owner',JSON.stringify(value.data),value.revision];
   const rows=etag==null
    ?await query('INSERT INTO public.finance_state (user_id,data,revision) VALUES ($1,$2::jsonb,$3) ON CONFLICT (user_id) DO NOTHING RETURNING revision',params)
    :await query('UPDATE public.finance_state SET data=$2::jsonb, revision=$3 WHERE user_id=$1 AND revision=$4 RETURNING revision',[...params,expected]);
   if(rows.length!==1)throw new FinanceConflict();
   return {etag:String(rows[0].revision)};
  },
  conflict(error){return error instanceof FinanceConflict||blob.conflict(error)}
 };
}

export function createStorageStatus(query,enabled){
 return async (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json');
  if(!enabled){res.statusCode=404;return res.end(JSON.stringify({error:'Não encontrado.'}))}
  if(req.method!=='GET'){res.statusCode=405;res.setHeader('Allow','GET');return res.end(JSON.stringify({error:'Método não permitido.'}))}
  try{
   const [row]=await query("SELECT to_regclass('public.finance_state') IS NOT NULL AS schema_ready");
   if(row?.schema_ready!==true)throw new NeonStorageError();
   res.statusCode=200;res.end(JSON.stringify({storage:'neon',ready:true}));
  }catch{res.statusCode=503;res.end(JSON.stringify({storage:'neon',ready:false}))}
 };
}
