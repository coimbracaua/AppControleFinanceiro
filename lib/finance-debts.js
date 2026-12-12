import {normalizeState,validate,today,totals} from './finance-domain.js';
import {occurrenceDate} from './finance-recurrence.js';
const fail=m=>{throw Error(m)},object=x=>x&&typeof x==='object'&&!Array.isArray(x),label=x=>typeof x==='string'&&x.trim()&&x.length<=150;
const fields=['id','name','creditor','account','category','originalAmount','charges','startDate','count'];
const txId=(id,index)=>'debt:'+JSON.stringify([id,index]);
export function debtInstallments(debt){
 if(!object(debt)||!Number.isSafeInteger(debt.originalAmount)||debt.originalAmount<=0||debt.originalAmount>1e12||!Number.isSafeInteger(debt.charges)||debt.charges<0||debt.charges>1e12)fail('Principal ou encargos inválidos.');
 const total=debt.originalAmount+debt.charges;
 if(total>1e12||!Number.isInteger(debt.count)||debt.count<1||debt.count>120||debt.count>total)fail('Total ou quantidade de parcelas inválidos.');
 return Array.from({length:debt.count},(_,index)=>({index,date:occurrenceDate({...debt,frequency:'monthly'},index),amount:Math.floor(total/debt.count)+(index<total%debt.count?1:0)}));
}
export function validateDebts(state){
 const list=state.debts===undefined?[]:state.debts;
 if(!Array.isArray(list)||list.length>100)fail('Formato ou limite de dívidas inválido.');
 const ids=new Set([...state.accounts,...state.goals,...state.transactions,...(state.recurrences||[]),...(state.cards||[]),...(state.cardPurchases||[]),...(state.cardAdjustments||[]),...(state.cardPaidRefunds||[]),...(state.cardCreditApplications||[]),...(state.subscriptions||[])].map(x=>x.id)),defs=new Map(),slots=new Map();
 for(const d of list){
  if(!object(d)||typeof d.id!=='string'||!d.id||ids.has(d.id)||!label(d.name)||!label(d.creditor)||!label(d.category)||!state.accounts.some(a=>a.id===d.account))fail('Dados da dívida inválidos.');ids.add(d.id);
  defs.set(d.id,{debt:d,parts:debtInstallments(d)});slots.set(d.id,new Set());
 }
 for(const t of state.transactions){
  if(t.debtId===undefined&&t.debtIndex===undefined)continue;
  const definition=defs.get(t.debtId),i=t.debtIndex,part=definition?.parts[i],d=definition?.debt;
  if(!Number.isInteger(i)||!part||t.id!==txId(d.id,i)||slots.get(d.id).has(i))fail('Vínculo da parcela inválido.');slots.get(d.id).add(i);
  if(t.type!=='expense'||t.amount!==part.amount||t.date!==part.date||t.account!==d.account||t.description!==d.name||t.category!==d.category||t.goal!=null||t.destinationAccount!=null||['recurrenceId','occurrenceIndex','recurrenceException','cardInvoiceId','cardRefundId','subscriptionId','subscriptionIndex'].some(k=>t[k]!==undefined))fail('Parcela de dívida inconsistente.');
 }
 for(const d of list)if(slots.get(d.id).size!==d.count)fail('Dívida possui parcela ausente.');
 return state;
}
function checked(s,asOf){const n=normalizeState(s,{asOf});validate(n,{asOf});return n}
function done(s,asOf){validate(s,{asOf});return s}
export function saveDebt(state,input,{asOf=today()}={}){
 const n=checked(state,asOf);if(!object(input))fail('Dívida inválida.');const d=Object.fromEntries(fields.map(k=>[k,input[k]])),old=(n.debts||[]).find(x=>x.id===d.id);
 if(old&&fields.every(k=>old[k]===d[k]))return n;
 if(old&&n.transactions.some(t=>t.debtId===d.id&&t.status==='realized'))fail('Dívida com pagamento não pode ser alterada.');
 const parts=debtInstallments(d);n.transactions=n.transactions.filter(t=>t.debtId!==d.id);
 if(n.transactions.length+parts.length>10000)fail('Limite de lançamentos atingido.');
 n.debts=old?n.debts.map(x=>x.id===d.id?d:x):[...(n.debts||[]),d];
 for(const p of parts)n.transactions.push({id:txId(d.id,p.index),debtId:d.id,debtIndex:p.index,type:'expense',description:d.name,category:d.category,amount:p.amount,date:p.date,account:d.account,goal:null,status:'planned',realizedDate:null});
 return done(n,asOf);
}
export function removeDebt(state,id,{asOf=today()}={}){
 const n=checked(state,asOf);if(!(n.debts||[]).some(d=>d.id===id))fail('Dívida não encontrada.');
 if(n.transactions.some(t=>t.debtId===id&&t.status==='realized'))fail('Dívida com pagamento não pode ser excluída.');
 n.debts=n.debts.filter(d=>d.id!==id);n.transactions=n.transactions.filter(t=>t.debtId!==id);return done(n,asOf);
}
export function payDebt(state,id,realizedDate,{asOf=today()}={}){
 const n=checked(state,asOf),t=n.transactions.find(t=>t.id===id&&t.debtId!==undefined);if(!t)fail('Parcela não encontrada.');if(t.status==='realized')return n;t.status='realized';t.realizedDate=realizedDate;return done(n,asOf);
}
export function debtSummary(state,{asOf=today()}={}){
 const n=checked(state,asOf),debts=(n.debts||[]).map(d=>{const history=n.transactions.filter(t=>t.debtId===d.id).sort((a,b)=>a.debtIndex-b.debtIndex),paid=history.filter(t=>t.status==='realized').reduce((v,t)=>v+t.amount,0),total=d.originalAmount+d.charges;return {...d,history,total,paid,remaining:total-paid,progress:paid/total*100,next:history.find(t=>t.status==='planned')||null}});
 return {debts,remaining:debts.reduce((v,d)=>v+d.remaining,0),paid:debts.reduce((v,d)=>v+d.paid,0)};
}
export function simulateDebtAdvance(state,id,{count,discount=0},{asOf=today()}={}){
 const n=checked(state,asOf),d=debtSummary(n,{asOf}).debts.find(d=>d.id===id);if(!d)fail('Dívida não encontrada.');const pending=d.history.filter(t=>t.status==='planned');
 if(!Number.isInteger(count)||count<1||count>pending.length||!Number.isSafeInteger(discount)||discount<0)fail('Quantidade ou desconto inválidos.');
 const selected=pending.slice(0,count),gross=selected.reduce((v,t)=>v+t.amount,0);if(discount>gross)fail('Desconto excede as parcelas selecionadas.');
 const cash=totals(n,{asOf}),payment=gross-discount,available=cash.balances[d.account]-cash.reserved[d.account];
 return {count,gross,discount,payment,remaining:d.remaining-gross,availableBefore:available,availableAfter:available-payment,insufficient:available<payment,dates:selected.map(t=>t.date)};
}
