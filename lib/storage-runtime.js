import {logError} from './error-log.js';
import {createApp} from './vercel-core.js';
import {storageConfiguration,scopedBlobStore} from './storage-config.js';
import {createNeonQuery,withNeonFinance} from './neon-storage.js';

// Factories injetáveis permitem testar configuração e falhas sem credenciais/rede.
export function createConfiguredHandler({env,blob,queryFactory=createNeonQuery}){
 let app;
 return async(req,res,route)=>{
  try{
   if(!app){
    const config=storageConfiguration(env);
    const scoped=scopedBlobStore(blob,config);
    const store=config.backend==='neon'?withNeonFinance(scoped,queryFactory(env.DATABASE_URL),{ownerId:config.ownerId}):scoped;
    app=createApp(store,{setupHost:config.setupHost,readOnly:config.readOnly});
   }
   return await app(req,res,route);
  }catch{
   logError({type:'StorageError',route,status:503});
   res.statusCode=503;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
   return res.end(JSON.stringify({error:'Armazenamento indisponível. Tente novamente.'}));
  }
 };
}
