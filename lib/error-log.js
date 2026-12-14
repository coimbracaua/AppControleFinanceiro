const routes=['auth','state','install-status','client-error'];
const kinds=['RequestError','StorageError','ServerError','RateLimit','ClientError','TypeError','RangeError','SyntaxError','ReferenceError','Error'];
const views=['login','overview','transactions','accounts','cards','planning','goals','budgets','subscriptions','debts','wishes','insights','reconciliation','settings','more'];
export function safeLog({type,route,status,view}){
 const entry={
  type:kinds.includes(type)?type:'ServerError',
  route:routes.includes(route)?'/api/'+route:'/api',
  status:Number.isInteger(status)&&status>=100&&status<=599?status:500,
  timestamp:new Date().toISOString()
 };
 if(route==='client-error'&&views.includes(view))entry.view=view;
 return entry;
}
export function logError(event){
 console.error(JSON.stringify(safeLog(event)));
}
export function apiHandler(route,run){
 return async(req,res)=>{
  try{return await run(req,res,route)}
  catch{
   logError({type:'ServerError',route,status:500});
   if(!res.headersSent){res.statusCode=500;res.setHeader('Cache-Control','no-store')}
   if(!res.writableEnded)res.end();
  }
 };
}
