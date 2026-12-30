import {validateInsights} from './finance-insights.js';
import {validatePhase4} from './finance-phase4.js';
import {validateDebts} from './finance-debts.js';
import {validateSubscriptions} from './finance-subscriptions.js';
import {validateCards} from './finance-cards.js';
import {validateRecurrences} from './finance-recurrence.js';
export const SCHEMA_VERSION=2;
export const MAX_PAYLOAD=4_000_000;
export const REFLECTION_KINDS=['need','want','culture','unexpected'];
export const REFLECTION_REVIEWS=['worth','neutral','rethink'];
const reflectionKeys=new Set(['kind','reason','review']);
export function cleanReflection(raw){
 if(raw==null)return undefined;
 if(typeof raw!=='object'||Array.isArray(raw))throw Error('Reflexão da compra inválida.');
 const out={};
 if(raw.kind!=null&&raw.kind!=='')out.kind=raw.kind;
 if(typeof raw.reason==='string'){if(raw.reason.trim())out.reason=raw.reason.trim()}
 else if(raw.reason!=null)out.reason=raw.reason;
 if(raw.review!=null&&raw.review!=='')out.review=raw.review;
 return Object.keys(out).length?out:undefined;
}
export function validateReflection(reflection){
 if(reflection===undefined)return;
 if(!reflection||typeof reflection!=='object'||Array.isArray(reflection))throw Error('Reflexão da compra inválida.');
 const keys=Object.keys(reflection);
 if(!keys.length||keys.some(k=>!reflectionKeys.has(k)))throw Error('Reflexão da compra inválida.');
 if(reflection.kind!==undefined&&!REFLECTION_KINDS.includes(reflection.kind))throw Error('Reflexão da compra inválida.');
 if(reflection.review!==undefined&&!REFLECTION_REVIEWS.includes(reflection.review))throw Error('Reflexão da compra inválida.');
 if(reflection.reason!==undefined&&(typeof reflection.reason!=='string'||!reflection.reason.trim()||reflection.reason.length>120))throw Error('Reflexão da compra inválida.');
}
export function statePayload(data,revision){
 const text=JSON.stringify({data,revision});
 // A later restore may use a longer revision than the original save.
 const spare=String(Number.MAX_SAFE_INTEGER).length-String(revision).length;
 if(new TextEncoder().encode(text).length+spare>MAX_PAYLOAD)throw new RangeError('Os dados excedem 4 MB após compactação. Nenhuma alteração foi salva.');
 return text;
}
export const backupText=data=>JSON.stringify({format:'bolso-v2',data});
export async function readBackup(file,revision,{asOf=today()}={}){
 // Older exports used indentation. Only the compact request is sent to storage.
 if(file.size>16_000_000)throw Error('O arquivo de backup excede 16 MB.');
 const backup=JSON.parse(await file.text());
 if(!['bolso-v1','bolso-v2'].includes(backup?.format))throw Error('Selecione um backup exportado pelo Bolso.');
 const data=normalizeState(backup.data,{asOf});
 statePayload(data,revision);
 validate(data,{asOf});
 return data;
}
export function today(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=type=>parts.find(p=>p.type===type).value;
 return `${get('year')}-${get('month')}-${get('day')}`;
}
export const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function shape(s,asOf){
 if(!validDate(asOf))throw Error('Data de referência inválida.');
 if(!s||!Array.isArray(s.accounts)||!Array.isArray(s.goals)||!Array.isArray(s.transactions))throw Error('Formato de dados inválido.');
 if(s.schemaVersion!==undefined&&s.schemaVersion!==1&&s.schemaVersion!==2)throw Error('Versão de dados não suportada.');
}
function temporal(t,legacy,asOf){
 const status=t.status??(legacy?(t.date>asOf?'planned':'realized'):undefined);
 if(!['planned','realized'].includes(status))throw Error('Situação do lançamento inválida.');
 const realizedDate=t.realizedDate===undefined&&legacy?(status==='realized'?t.date:null):t.realizedDate;
 if(status==='realized'&&(!validDate(realizedDate)||realizedDate>asOf))throw Error('Data realizada deve ser válida e não pode estar no futuro.');
 if(status==='planned'&&realizedDate!==null)throw Error('Lançamento previsto não pode ter data realizada.');
 return {status,realizedDate};
}
export function normalizeState(s,{asOf=today()}={}){
 shape(s,asOf);
 for(const list of [s.accounts,s.goals,s.transactions])for(const item of list)if(!item||typeof item!=='object'||Array.isArray(item))throw Error('Identificador inválido.');
 let next;try{next=structuredClone(s)}catch{throw Error('Formato de dados inválido.')}
 next.transactions=next.transactions.map(t=>({...t,...temporal(t,s.schemaVersion!==2,asOf)}));
 next.schemaVersion=2;
 return next;
}
export const transactionDate=t=>t.status==='realized'?t.realizedDate:t.date;
function ledger(s){return {balances:Object.fromEntries(s.accounts.map(a=>[a.id,a.initial])),reserved:Object.fromEntries(s.accounts.map(a=>[a.id,0])),goals:Object.fromEntries(s.goals.map(g=>[g.id,0]))}}
function apply(l,t){
 if(t.type==='income'||t.type==='refund')l.balances[t.account]+=t.amount;
 if(t.type==='expense')l.balances[t.account]-=t.amount;
 if(t.type==='transfer'){l.balances[t.account]-=t.amount;l.balances[t.destinationAccount]+=t.amount}
 if(t.type==='reserve'||t.type==='withdraw'){const amount=t.type==='reserve'?t.amount:-t.amount;l.reserved[t.account]+=amount;l.goals[t.goal]+=amount}
}
function finish(l){const total=Object.values(l.balances).reduce((a,b)=>a+b,0),saved=Object.values(l.goals).reduce((a,b)=>a+b,0);return {...l,total,saved,available:total-saved}}
export function totals(s,{asOf=today(),through=null}={}){
 const next=normalizeState(s,{asOf});
 if(through!==null&&(!validDate(through)||through<asOf))throw Error('Horizonte projetado inválido.');
 const actual=ledger(next),projected=ledger(next);
 for(const t of next.transactions){if(t.status==='realized'){apply(actual,t);apply(projected,t)}else if(through===null||t.date<=through)apply(projected,t)}
 const a=finish(actual),p=finish(projected);
 return {...a,projected:p.total,projectedReserved:p.saved,projectedAvailable:p.available,projectedBalances:p.balances,projectedReservedByAccount:p.reserved,projectedGoals:p.goals};
}
export function monthTotals(s,month,{asOf=today()}={}){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Mês inválido.');
 const next=normalizeState(s,{asOf}),result={income:0,expense:0,reserve:0,withdraw:0,transfer:0,plannedIncome:0,plannedExpense:0,plannedReserve:0,plannedWithdraw:0,plannedTransfer:0};
 for(const t of next.transactions)if(transactionDate(t).startsWith(month)){const key=t.status==='realized'?t.type:'planned'+t.type[0].toUpperCase()+t.type.slice(1);if(t.type==='refund')result.expense-=t.amount;else result[key]+=t.amount}
 return result;
}

export function validate(s,{asOf=today(),legacyRead=false}={}){
 shape(s,asOf);
 if(s.accounts.length>100||s.goals.length>100||s.transactions.length>10000)throw Error('Limite de registros atingido.');
 const ids=new Set();const checkId=x=>{if(!x||typeof x!=='object'||Array.isArray(x)||typeof x.id!=='string'||!x.id||ids.has(x.id))throw Error('Identificador inválido.');ids.add(x.id)};
 const label=x=>{if(typeof x!=='string'||!x.trim()||x.length>150)throw Error('Preencha um nome de até 150 caracteres.')};
 const money=x=>{if(!Number.isSafeInteger(x)||x<0||x>1e12)throw Error('Valor inválido.')};
 let magnitude=0;const aggregate=x=>{if(x>Number.MAX_SAFE_INTEGER-magnitude)throw Error('Limite de precisão monetária agregado excedido.');magnitude+=x};
 const accounts=new Set(),goals=new Set(),alloc=new Map();
 for(const a of s.accounts){checkId(a);label(a.name);money(a.initial);aggregate(a.initial);accounts.add(a.id)}
 for(const g of s.goals){checkId(g);label(g.name);money(g.target);if(!g.target)throw Error('A meta precisa ser maior que zero.');if(g.deadline!=null&&g.deadline!==''&&!validDate(g.deadline))throw Error('Prazo inválido.');goals.add(g.id);alloc.set(g.id,new Map())}
 for(const t of s.transactions){
  checkId(t);label(t.description);label(t.category);money(t.amount);if(!t.amount)throw Error('O valor precisa ser maior que zero.');aggregate(t.amount);
  if(typeof t.account!=='string'||!accounts.has(t.account))throw Error('Conta não encontrada.');
  if(!['income','expense','reserve','withdraw','transfer','refund'].includes(t.type))throw Error('Tipo inválido.');if(!validDate(t.date))throw Error('Data inválida.');
  if(t.type==='transfer'){
   if(typeof t.destinationAccount!=='string'||!accounts.has(t.destinationAccount))throw Error('Conta de destino não encontrada.');
   if(t.destinationAccount===t.account)throw Error('Escolha contas diferentes para a transferência.');
   if(t.goal!=null)throw Error('Transferência não pode movimentar uma reserva diretamente.');
  }else if(t.destinationAccount!=null)throw Error('Conta de destino é exclusiva de transferências.');
  const time=temporal(t,s.schemaVersion!==2,asOf);
  if(['reserve','withdraw'].includes(t.type)){
   if(typeof t.goal!=='string'||!goals.has(t.goal))throw Error('Objetivo não encontrado.');
   if(time.status==='realized'){const m=alloc.get(t.goal);m.set(t.account,(m.get(t.account)||0)+(t.type==='reserve'?t.amount:-t.amount))}
  }
  if(t.reflection!==undefined){
   if(t.type!=='expense'||t.cardInvoiceId!==undefined)throw Error('Reflexão disponível apenas para despesas.');
   validateReflection(t.reflection);
  }
 }
 validateRecurrences(s);
 validateCards(s,{asOf});
 validateSubscriptions(s,{asOf});
 validateDebts(s);
 validatePhase4(s,{asOf});
 validateInsights(s,{asOf});
 if(legacyRead&&s.schemaVersion!==2)return s;
 if([...alloc.values()].some(m=>[...m.values()].some(v=>v<0)))throw Error('O resgate excede a reserva realizada deste objetivo nesta conta.');
 // Um resgate planejado não pode liberar dinheiro que nunca foi alocado.
 // Agrupar o mesmo dia evita tornar o resultado dependente da ordem do array.
 const planned=s.transactions.filter(t=>temporal(t,s.schemaVersion!==2,asOf).status==='planned'&&['reserve','withdraw'].includes(t.type)).sort((a,b)=>a.date.localeCompare(b.date));
 for(let i=0;i<planned.length;){const day=planned[i].date;do{const t=planned[i++],m=alloc.get(t.goal);m.set(t.account,(m.get(t.account)||0)+(t.type==='reserve'?t.amount:-t.amount))}while(i<planned.length&&planned[i].date===day);
  if([...alloc.values()].some(m=>[...m.values()].some(v=>v<0)))throw Error('O resgate previsto excede a reserva disponível na data planejada.');
 }
 const actual=totals(s,{asOf});
 if(s.accounts.some(a=>actual.balances[a.id]<actual.reserved[a.id]))throw Error('Saldo realizado disponível insuficiente na conta. Resgate a reserva ou ajuste os lançamentos.');
 return s;
}
