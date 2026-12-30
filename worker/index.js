import {validate,MAX_PAYLOAD,statePayload} from '../lib/finance-domain.js';
export {validate} from '../lib/finance-domain.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname==='/api/state'){
 const user=request.headers.get('oai-authenticated-user-id');
 if(!user)return json({error:'Entre com sua conta para salvar seus dados.'},401);
 try {
 if(request.method==='GET'){const row=await env.DB.prepare('SELECT data,revision FROM finance_state WHERE user_id=?').bind(user).first();return json(row?{data:JSON.parse(row.data),revision:row.revision}:{data:{accounts:[],goals:[],transactions:[]},revision:0});}
 if(request.method==='PUT'){
 if(request.headers.get('origin')!==url.origin)return json({error:'Origem inválida.'},403);
 const raw=await request.arrayBuffer();if(raw.byteLength>MAX_PAYLOAD)return json({error:'Arquivo muito grande.'},413);
 const {data,revision}=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));if(data?.schemaVersion!==2)throw Error('Atualize o aplicativo antes de salvar.');validate(data);if(!Number.isSafeInteger(revision)||revision<0||revision===Number.MAX_SAFE_INTEGER)throw Error('Versão inválida.');
 try{statePayload(data,revision)}catch(error){if(error instanceof RangeError)return json({error:error.message},413);throw error}
 const q=revision===0?env.DB.prepare('INSERT OR IGNORE INTO finance_state(user_id,data,revision) VALUES(?,?,1)').bind(user,JSON.stringify(data)):env.DB.prepare('UPDATE finance_state SET data=?,revision=revision+1 WHERE user_id=? AND revision=?').bind(JSON.stringify(data),user,revision);
 const result=await q.run();if(!result.meta.changes)return json({error:'Seus dados mudaram em outra aba. Recarregue a página antes de continuar.'},409);return json({revision:revision+1});}
 return json({error:'Método não permitido.'},405);
 }catch(e){console.error('Finance API:',e.message);return json({error:e.message?.includes('D1')?'Não foi possível acessar os dados. Tente novamente.':e.message},400);}
 }
 if(url.pathname!=='/')return new Response('Página não encontrada',{status:404});
 return new Response(HTML,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Strict-Transport-Security':'max-age=63072000; includeSubDomains','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()','Content-Security-Policy':"default-src 'self'; worker-src 'self' blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"}});
}};
