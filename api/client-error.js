import {apiHandler,logError,safeLog} from '../lib/error-log.js';

const limit=1024;
export default apiHandler('client-error',async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 const finish=status=>{
  if(status>=400)logError({type:'RequestError',route:'client-error',status});
  res.statusCode=status;
  res.end();
 };
 if(req.method!=='POST')return finish(405);
 if(req.headers.origin!=='https://'+req.headers.host)return finish(403);
 if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')return finish(415);
 if(Number(req.headers['content-length'])>limit)return finish(413);
 let data;
 try{
  let body=req.body;
  if(body==null){
   const chunks=[];let size=0;
   for await(const part of req){
    const chunk=Buffer.from(part);size+=chunk.length;
    if(size>limit)return finish(413);
    chunks.push(chunk);
   }
   body=Buffer.concat(chunks);
  }
  const parsed=typeof body==='object'&&!Buffer.isBuffer(body);
  if(Buffer.byteLength(parsed?JSON.stringify(body):body)>limit)return finish(413);
  data=parsed?body:JSON.parse(body.toString());
 }catch{return finish(400)}
 if(!data||typeof data.name!=='string'||typeof data.message!=='string'||data.message.length>80||
    typeof data.version!=='string'||data.version.length>40||
    !safeLog({view:data.route,route:'client-error'}).view)return finish(400);
 // Não confiar no texto nem na versão enviada por um cliente anônimo.
 const type=['TypeError','ReferenceError','SyntaxError','RangeError','Error'].includes(data.name)?data.name:'ClientError';
 logError({type,view:data.route,route:'client-error',status:204});
 return finish(204);
});
