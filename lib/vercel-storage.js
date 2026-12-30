import {get,head,put,BlobNotFoundError,BlobPreconditionFailedError} from '@vercel/blob';
import {createConfiguredHandler} from './storage-runtime.js';
export class BlobStorageError extends Error {constructor(){super('Armazenamento indisponível.');this.name='BlobStorageError'}}
export function createBlobStore({getBlob=get,headBlob=head,putBlob=put,NotFoundError=BlobNotFoundError,PreconditionFailedError=BlobPreconditionFailedError}={}){
 const conflict=error=>error instanceof PreconditionFailedError||/already exists/i.test(error?.message||'');
 return {
  async read(path){
   try{
    let meta;
    try{meta=await headBlob(path)}catch(error){if(error instanceof NotFoundError)return null;throw error}
    if(!meta?.etag)throw new BlobStorageError();
    const r=await getBlob(path,{access:'private',useCache:false});
    if(!r)return null;
    return {value:await new Response(r.stream).json(),etag:meta.etag};
   }catch(error){if(error instanceof BlobStorageError)throw error;throw new BlobStorageError()}
  },
  async write(path,value,etag){
   try{
    return await putBlob(path,JSON.stringify(value),{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})});
   }catch(error){if(conflict(error))throw error;throw new BlobStorageError()}
  },
  conflict
 };
}
const store=createBlobStore();
export const handler=createConfiguredHandler({env:process.env,blob:store});
