import {normalizeState,validate,today,validDate} from './finance-domain.js';

const fields=['id','type','description','category','account','amount','startDate','frequency','count'];
const editable=['description','category','account','amount'];
const transactionId=(id,index)=>'recurrence:'+JSON.stringify([id,index]);
const fail=message=>{throw Error(message)};
const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const label=value=>typeof value==='string'&&value.trim()&&value.length<=150;

export function occurrenceDate(series,index){
 if(!isObject(series)||!validDate(series.startDate)||!Number.isInteger(index)||index<0||index>=120||!['weekly','monthly','yearly'].includes(series.frequency))fail('Agenda da recorrência inválida.');
 const date=new Date(series.startDate+'T00:00:00Z');
 if(series.frequency==='weekly')date.setUTCDate(date.getUTCDate()+index*7);
 else{
  const originalDay=date.getUTCDate();
  const month=date.getUTCMonth()+(series.frequency==='monthly'?index:index*12);
  date.setUTCDate(1);date.setUTCMonth(month);
  const end=new Date(date);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
  date.setUTCDate(Math.min(originalDay,end.getUTCDate()));
 }
 const result=date.toISOString().slice(0,10);
 if(!validDate(result))fail('A recorrência ultrapassa o intervalo de datas suportado.');
 return result;
}

// Called from the shared domain validator; deliberately does not call validate.
export function validateRecurrences(state){
 if(!isObject(state)||!Array.isArray(state.transactions)||!Array.isArray(state.accounts)||!Array.isArray(state.goals))fail('Formato de recorrências inválido.');
 const series=state.recurrences===undefined?[]:state.recurrences;
 if(!Array.isArray(series)||series.length>100||state.transactions.length>10000)fail('Limite ou formato de recorrências inválido.');
 const accounts=new Set(state.accounts.map(a=>a.id));
 const existingIds=new Set([...state.accounts,...state.goals,...state.transactions].map(x=>x.id));
 const definitions=new Map(),slots=new Map();
 for(const r of series){
  if(!isObject(r)||typeof r.id!=='string'||!r.id||definitions.has(r.id)||existingIds.has(r.id))fail('Identificador de recorrência inválido.');
  if(!['income','expense'].includes(r.type)||!label(r.description)||!label(r.category)||typeof r.account!=='string'||!accounts.has(r.account))fail('Dados da recorrência inválidos.');
  if(!Number.isSafeInteger(r.amount)||r.amount<=0||r.amount>1e12||!Number.isInteger(r.count)||r.count<2||r.count>120)fail('Valor ou quantidade da recorrência inválidos.');
  occurrenceDate(r,r.count-1);
  if(!Array.isArray(r.skipped)||r.skipped.length>r.count||r.cancelled!==undefined&&typeof r.cancelled!=='boolean')fail('Estado da recorrência inválido.');
  const used=new Set();
  for(const index of r.skipped){if(!Number.isInteger(index)||index<0||index>=r.count||used.has(index))fail('Ocorrência excluída inválida.');used.add(index)}
  definitions.set(r.id,r);slots.set(r.id,used);
 }
 for(const t of state.transactions){
  const linked=t.recurrenceId!==undefined||t.occurrenceIndex!==undefined||t.recurrenceException!==undefined;
  if(!linked)continue;
  const r=definitions.get(t.recurrenceId);
  if(!r||!Number.isInteger(t.occurrenceIndex)||t.occurrenceIndex<0||t.occurrenceIndex>=r.count||t.id!==transactionId(r.id,t.occurrenceIndex))fail('Vínculo de recorrência inválido.');
  if(t.recurrenceException!==undefined&&typeof t.recurrenceException!=='boolean')fail('Exceção de recorrência inválida.');
  if(!['income','expense'].includes(t.type))fail('Recorrência aceita somente receitas e despesas.');
  const used=slots.get(r.id);if(used.has(t.occurrenceIndex))fail('Ocorrência duplicada ou excluída.');used.add(t.occurrenceIndex);
  if(r.cancelled&&t.status==='planned')fail('Recorrência cancelada não pode conter pendências.');
  if(t.status==='planned'&&!t.recurrenceException){
   for(const key of ['type',...editable])if(t[key]!==r[key])fail('Ocorrência alterada precisa ser marcada como exceção.');
   if(t.date!==occurrenceDate(r,t.occurrenceIndex))fail('Data de ocorrência alterada precisa ser marcada como exceção.');
  }
 }
 for(const r of series)if(slots.get(r.id).size!==r.count)fail('Recorrência possui ocorrência ausente.');
 return state;
}

function checked(state,asOf){const next=normalizeState(state,{asOf});validate(next,{asOf});return next}
function complete(state,asOf){validate(state,{asOf});return state}

export function createSeries(state,series,{asOf=today()}={}){
 const next=checked(state,asOf);
 if(!isObject(series))fail('Dados da recorrência inválidos.');
 const definition=Object.fromEntries(fields.map(key=>[key,series[key]]));
 const existing=(next.recurrences||[]).find(r=>r.id===definition.id);
 if(existing){
  if(fields.some(key=>existing[key]!==definition[key]))fail('Já existe uma recorrência diferente com este identificador.');
  return next;
 }
 const r={...definition,skipped:[],cancelled:false};
 if(!Number.isInteger(r.count)||r.count<2||r.count>120)fail('Quantidade de recorrências deve estar entre 2 e 120.');
 if(next.transactions.length+r.count>10000||(next.recurrences?.length||0)>=100)fail('Limite de registros atingido.');
 next.recurrences=[...(next.recurrences||[]),r];
 for(let index=0;index<r.count;index++)next.transactions.push({id:transactionId(r.id,index),type:r.type,description:r.description,category:r.category,account:r.account,amount:r.amount,date:occurrenceDate(r,index),status:'planned',realizedDate:null,goal:null,recurrenceId:r.id,occurrenceIndex:index});
 return complete(next,asOf);
}

export function updateSeries(state,id,changes,{asOf=today()}={}){
 const next=checked(state,asOf),r=(next.recurrences||[]).find(r=>r.id===id);
 if(!r||r.cancelled)fail('Recorrência ativa não encontrada.');
 if(!isObject(changes)||Object.keys(changes).some(key=>!editable.includes(key)))fail('Edite somente descrição, categoria, conta e valor da série.');
 Object.assign(r,changes);
 for(const t of next.transactions)if(t.recurrenceId===id&&t.status==='planned'&&!t.recurrenceException)Object.assign(t,changes);
 return complete(next,asOf);
}

export function removeOccurrence(state,txId,{asOf=today()}={}){
 const next=checked(state,asOf),tx=next.transactions.find(t=>t.id===txId);
 if(!tx||tx.recurrenceId===undefined)fail('Ocorrência não encontrada.');
 const r=next.recurrences.find(r=>r.id===tx.recurrenceId);
 r.skipped.push(tx.occurrenceIndex);r.skipped.sort((a,b)=>a-b);
 next.transactions=next.transactions.filter(t=>t.id!==txId);
 if(Array.isArray(next.wishes))next.wishes=next.wishes.map(w=>w.linkedTransactionId===txId?{...w,linkedTransactionId:null}:w);
 return complete(next,asOf);
}

export function cancelSeries(state,id,{asOf=today()}={}){
 const next=checked(state,asOf),r=(next.recurrences||[]).find(r=>r.id===id);
 if(!r)fail('Recorrência não encontrada.');
 for(const t of next.transactions)if(t.recurrenceId===id&&t.status==='planned')r.skipped.push(t.occurrenceIndex);
 r.skipped.sort((a,b)=>a-b);r.cancelled=true;
 next.transactions=next.transactions.filter(t=>t.recurrenceId!==id||t.status!=='planned');
 return complete(next,asOf);
}
