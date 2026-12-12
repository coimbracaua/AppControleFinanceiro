import {normalizeState,validate,today,validDate} from './finance-domain.js';
import {occurrenceDate} from './finance-recurrence.js';
const fail=m=>{throw Error(m)},object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const txId=(id,index)=>'subscription:'+JSON.stringify([id,index]);
const fields=['id','name','category','account','amount','startDate','frequency','count'];
const editable=['name','category','account','amount'];
const label=x=>typeof x==='string'&&x.trim()&&x.length<=150;
export function validateSubscriptions(state,{asOf=today()}={}){
 const list=state.subscriptions===undefined?[]:state.subscriptions;
 if(!Array.isArray(list)||list.length>100)fail('Formato ou limite de assinaturas inválido.');
 const ids=new Set([...state.accounts,...state.goals,...state.transactions,...(state.recurrences||[]),...(state.cards||[]),...(state.cardPurchases||[]),...(state.cardAdjustments||[]),...(state.cardPaidRefunds||[]),...(state.cardCreditApplications||[])].map(x=>x.id)),definitions=new Map(),slots=new Map();
 for(const s of list){
  if(!object(s)||typeof s.id!=='string'||!s.id||ids.has(s.id))fail('Identificador de assinatura inválido.');ids.add(s.id);
  if(!label(s.name)||!label(s.category)||!state.accounts.some(a=>a.id===s.account)||!Number.isSafeInteger(s.amount)||s.amount<=0||s.amount>1e12)fail('Dados da assinatura inválidos.');
  if(!['monthly','yearly'].includes(s.frequency)||!Number.isInteger(s.count)||s.count<1||s.count>120||!['active','paused','cancelled'].includes(s.status)||!validDate(s.statusDate)||s.statusDate>asOf)fail('Agenda ou situação da assinatura inválida.');
  occurrenceDate(s,s.count-1);
  if(!Array.isArray(s.skipped)||s.skipped.length>s.count)fail('Cobranças suspensas inválidas.');
  const used=new Set();for(const i of s.skipped){if(!Number.isInteger(i)||i<0||i>=s.count||used.has(i))fail('Cobrança suspensa inválida.');if(s.status==='active'&&occurrenceDate(s,i)>=s.statusDate)fail('Assinatura ativa não pode omitir cobranças a partir da ativação.');used.add(i)}
  definitions.set(s.id,s);slots.set(s.id,used);
 }
 for(const t of state.transactions){
  if(t.subscriptionId===undefined&&t.subscriptionIndex===undefined)continue;
  const s=definitions.get(t.subscriptionId),i=t.subscriptionIndex;
  if(!s||!Number.isInteger(i)||i<0||i>=s.count||t.id!==txId(s.id,i)||slots.get(s.id).has(i))fail('Vínculo de assinatura inválido.');slots.get(s.id).add(i);
  if(t.type!=='expense'||t.goal!=null||t.destinationAccount!=null||t.recurrenceId!==undefined||t.occurrenceIndex!==undefined||t.recurrenceException!==undefined||t.cardInvoiceId!==undefined||t.cardRefundId!==undefined||t.date!==occurrenceDate(s,i))fail('Cobrança de assinatura inconsistente.');
  if(t.status==='planned'){
   if(t.description!==s.name||t.category!==s.category||t.account!==s.account||t.amount!==s.amount)fail('Cobrança prevista difere da assinatura.');
   if(s.status!=='active'&&t.date>=s.statusDate)fail('Assinatura suspensa não pode gerar cobranças futuras.');
  }
 }
 for(const s of list)if(slots.get(s.id).size!==s.count)fail('Assinatura possui cobrança ausente.');
 return state;
}
function checked(state,asOf){const s=normalizeState(state,{asOf});validate(s,{asOf});return s}
function done(s,asOf){validate(s,{asOf});return s}
function make(s,index){return {id:txId(s.id,index),subscriptionId:s.id,subscriptionIndex:index,type:'expense',description:s.name,category:s.category,account:s.account,amount:s.amount,date:occurrenceDate(s,index),status:'planned',realizedDate:null,goal:null}}
export function createSubscription(state,input,{asOf=today()}={}){
 const next=checked(state,asOf);if(!object(input))fail('Assinatura inválida.');const value=Object.fromEntries(fields.map(k=>[k,input[k]]));
 const old=(next.subscriptions||[]).find(s=>s.id===value.id);if(old){if(fields.some(k=>old[k]!==value[k]))fail('Identificador de assinatura já utilizado.');return next}
 if(!Number.isInteger(value.count)||value.count<1||value.count>120||next.transactions.length+value.count>10000)fail('Quantidade de cobranças inválida.');
 const s={...value,status:'active',statusDate:asOf,skipped:[]};next.subscriptions=[...(next.subscriptions||[]),s];for(let i=0;i<s.count;i++)next.transactions.push(make(s,i));return done(next,asOf);
}
export function updateSubscription(state,id,changes,{asOf=today()}={}){
 const next=checked(state,asOf),s=(next.subscriptions||[]).find(x=>x.id===id);if(!s||s.status==='cancelled'||!object(changes)||Object.keys(changes).some(k=>!editable.includes(k)))fail('Alteração de assinatura inválida.');
 Object.assign(s,changes);for(const t of next.transactions)if(t.subscriptionId===id&&t.status==='planned'){t.description=s.name;t.category=s.category;t.amount=s.amount;t.account=s.account}return done(next,asOf);
}
export function setSubscriptionStatus(state,id,status,{asOf=today()}={}){
 const next=checked(state,asOf),s=(next.subscriptions||[]).find(x=>x.id===id);if(!s||!['active','paused','cancelled'].includes(status))fail('Situação de assinatura inválida.');
 if(s.status===status)return next;if(s.status==='cancelled'||asOf<s.statusDate)fail('Assinatura cancelada ou data anterior à última alteração.');
 s.status=status;s.statusDate=asOf;
 if(status==='active'){
  const keep=[];for(const i of s.skipped){if(occurrenceDate(s,i)>=asOf)next.transactions.push(make(s,i));else keep.push(i)}s.skipped=keep;
 }else{
  next.transactions=next.transactions.filter(t=>{if(t.subscriptionId===id&&t.status==='planned'&&t.date>=asOf){s.skipped.push(t.subscriptionIndex);return false}return true});s.skipped.sort((a,b)=>a-b);
 }
 return done(next,asOf);
}
export function paySubscription(state,transactionId,realizedDate,{asOf=today()}={}){
 const next=checked(state,asOf),t=next.transactions.find(t=>t.id===transactionId&&t.subscriptionId!==undefined);if(!t)fail('Cobrança não encontrada.');if(t.status==='realized')return next;t.status='realized';t.realizedDate=realizedDate;return done(next,asOf);
}
export function subscriptionSummary(state,{asOf=today()}={}){
 const data=checked(state,asOf);let annual=0;
 const subscriptions=(data.subscriptions||[]).map(s=>{
  if(s.status==='active')annual+=s.amount*(s.frequency==='monthly'?12:1);
  const history=data.transactions.filter(t=>t.subscriptionId===s.id).sort((a,b)=>a.date.localeCompare(b.date));
  return {...s,history,next:history.find(t=>t.status==='planned')||null,lastScheduled:occurrenceDate(s,s.count-1),exhausted:!history.some(t=>t.status==='planned'&&t.date>=asOf)};
 });
 if(!Number.isSafeInteger(annual))fail('Estimativa de assinaturas excede a precisão suportada.');
 return {subscriptions,annual,monthly:Math.round(annual/12)};
}
