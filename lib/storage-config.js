const PRODUCTION_SETUP_HOST='appfinanceiro-coimbracaua.vercel.app';

export class StorageConfigurationError extends Error {
 constructor(){super('Configuração de armazenamento inválida.');this.name='StorageConfigurationError'}
}

// Nenhuma configuração ambígua pode selecionar silenciosamente o proprietário real.
export function storageConfiguration(env){
 const stage=env.VERCEL_ENV;
 if(!['production','preview','development'].includes(stage))throw new StorageConfigurationError();
 const backend=env.FINANCE_STORAGE??'blob';
 if(!['blob','neon'].includes(backend))throw new StorageConfigurationError();
 if(env.FINANCE_READ_ONLY!==undefined&&!['true','false'].includes(env.FINANCE_READ_ONLY))throw new StorageConfigurationError();
 if(backend==='neon'&&(typeof env.DATABASE_URL!=='string'||!env.DATABASE_URL.trim()))throw new StorageConfigurationError();
 if(stage==='production'){
  // Esta confirmação operacional não substitui a aprovação nem a migração de dados.
  if(backend==='neon'&&env.FINANCE_PRODUCTION_NEON_CONFIRMED!=='true')throw new StorageConfigurationError();
  return {stage,backend,ownerId:'owner',prefix:'',setupHost:PRODUCTION_SETUP_HOST,readOnly:env.FINANCE_READ_ONLY==='true'};
 }
 const id=env.FINANCE_ENV_ID;
 if(typeof id!=='string'||! /^[a-z0-9][a-z0-9-]{0,47}$/.test(id)||['owner','production'].includes(id))throw new StorageConfigurationError();
 const setupHost=env.FINANCE_SETUP_HOST??env.VERCEL_BRANCH_URL;
 if(typeof setupHost!=='string'||!/^[-a-z0-9]+\.vercel\.app$/.test(setupHost)||setupHost===PRODUCTION_SETUP_HOST)throw new StorageConfigurationError();
 return {stage,backend,ownerId:`${stage}:${id}`,prefix:`${stage}/${id}/`,setupHost,readOnly:env.FINANCE_READ_ONLY==='true'};
}

export function scopedBlobStore(blob,{prefix}){
 const path=p=>{
  if(!['auth/owner.json','finance/owner.json','finance/import.json','auth/login-limits.json','auth/sessions.json'].includes(p))throw new StorageConfigurationError();
  return prefix+p;
 };
 return {read:p=>blob.read(path(p)),write:(p,value,etag)=>blob.write(path(p),value,etag),conflict:e=>blob.conflict(e)};
}
