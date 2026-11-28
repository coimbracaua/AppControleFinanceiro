import {get,put,BlobPreconditionFailedError} from '@vercel/blob';
import {createApp} from './vercel-core.js';
import {createNeonQuery,withNeonFinance} from './neon-storage.js';
import {previewAuthConfiguration,withPreviewAuth} from './preview-auth.js';
const blob={
 async read(path){const r=await get(path,{access:'private',useCache:false});if(!r)return null;return {value:await new Response(r.stream).json(),etag:r.blob.etag}},
 async write(path,value,etag){return put(path,JSON.stringify(value),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})})},
 conflict(error){return error instanceof BlobPreconditionFailedError||/already exists/i.test(error.message)}
};
const authConfiguration=previewAuthConfiguration(process.env);
const authStore=withPreviewAuth(blob,authConfiguration.isolated);
const store=process.env.FINANCE_STORAGE==='neon'?withNeonFinance(authStore,createNeonQuery(process.env.DATABASE_URL)):authStore;
export const handler=createApp(store,{setupHost:authConfiguration.setupHost});
