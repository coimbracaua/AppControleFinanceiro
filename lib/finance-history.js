import {normalizeState,today,validate} from './finance-domain.js';

// Independent of structural validation: existing documents are still readable.
// At the end of each effective day, a write may not introduce or widen a
// historical shortfall for the same goal and account. Group same-day entries.
export function validateReserveHistoryChange(previous,next,{asOf=today()}={}){
 if(!next.transactions.some(t=>t.type==='withdraw'&&t.status==='realized'))return next;
 const daily=state=>{
  const balances=new Map();
  for(const t of state.transactions){
   if(t.type!=='reserve'&&t.type!=='withdraw')continue;
   if(t.status!=='realized')continue;
   const {realizedDate}=t;
   const key=JSON.stringify([t.goal,t.account]);
   if(!balances.has(key))balances.set(key,new Map());
   const byDate=balances.get(key);
   byDate.set(realizedDate,(byDate.get(realizedDate)||0)+(t.type==='reserve'?t.amount:-t.amount));
  }
  return balances;
 };
 const before=daily(previous.schemaVersion===2?previous:normalizeState(previous,{asOf}));
 for(const [key,afterDates] of daily(next)){
  const beforeDates=before.get(key);
  const dates=[...new Set([...afterDates.keys(),...(beforeDates?.keys()||[])])].sort();
  let oldBalance=0,newBalance=0;
  for(const date of dates){
   oldBalance+=beforeDates?.get(date)||0;
   newBalance+=afterDates.get(date)||0;
   if(newBalance<Math.min(0,oldBalance)){
    const displayed=date.slice(8,10)+'/'+date.slice(5,7)+'/'+date.slice(0,4);
    throw Error('A alteração deixaria um resgate sem saldo na mesma reserva e conta em '+displayed+'. Revise as datas ou os valores dos aportes e resgates.');
   }
  }
 }
 return next;
}

export function validateStateChange(previous,next,{asOf=today()}={}){
 validate(next,{asOf});
 return validateReserveHistoryChange(previous,next,{asOf});
}
