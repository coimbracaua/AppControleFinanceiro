import {get,put,BlobPreconditionFailedError} from '@vercel/blob';
import {createConfiguredHandler} from './storage-runtime.js';
class BlobStorageError extends Error {constructor(){super('Armazenamento indisponível.');this.name='BlobStorageError'}}
const store={
 async read(path){try{const r=await get(path,{access:'private',useCache:false});if(!r)return null;return {value:await new Response(r.stream).json(),etag:r.blob.etag}}catch{throw new BlobStorageError()}},
 async write(path,value,etag){try{return await put(path,JSON.stringify(value),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})})}catch(error){if(store.conflict(error))throw error;throw new BlobStorageError()}},
 conflict(error){return error instanceof BlobPreconditionFailedError||/already exists/i.test(error.message)}
};
import {previewHandler} from './members.js';
export const handler=process.env.VERCEL_GIT_COMMIT_REF==='codex/neon-multiusuario-convites'||process.env.BOLSO_PREVIEW_URL?previewHandler(process.env):createConfiguredHandler({env:process.env,blob:store});
