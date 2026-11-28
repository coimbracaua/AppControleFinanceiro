const PRODUCTION_SETUP_HOST='appfinanceiro-coimbracaua.vercel.app';
const PREVIEW_AUTH_PATH='auth/preview/neon-backend-owner.json';

export function previewAuthConfiguration(env){
 const isolated=env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='codex/neon-backend'&&env.FINANCE_STORAGE==='neon';
 if(!isolated)return {isolated:false,setupHost:PRODUCTION_SETUP_HOST};
 const setupHost=env.VERCEL_BRANCH_URL;
 if(typeof setupHost!=='string'||!/^[-a-z0-9]+\.vercel\.app$/.test(setupHost))throw Error('Host de Preview não configurado.');
 return {isolated:true,setupHost};
}

export function withPreviewAuth(blob,isolated){
 if(!isolated)return blob;
 const path=p=>p==='auth/owner.json'?PREVIEW_AUTH_PATH:p;
 return {
  read:p=>blob.read(path(p)),
  write:(p,value,etag)=>blob.write(path(p),value,etag),
  conflict:e=>blob.conflict(e)
 };
}
