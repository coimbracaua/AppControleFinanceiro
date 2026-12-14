import {checkInstallation} from '../lib/pwa-diagnostics.js';
import {apiHandler,logError} from '../lib/error-log.js';
let cached=null,checkedAt=0;
export default apiHandler('install-status',async(req,res,route)=>{
 res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){
  logError({type:'RequestError',route,status:405});
  res.statusCode=405;res.end(JSON.stringify({error:'Método não permitido.'}));return;
 }
 if(!cached||Date.now()-checkedAt>60000){cached=await checkInstallation();checkedAt=Date.now()}
 res.statusCode=200;res.end(JSON.stringify(cached));
});
