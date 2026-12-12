import {normalizeState,totals,today,validDate} from './finance-domain.js';

// UTC arithmetic on calendar dates avoids daylight-saving and host-zone shifts.
export function addDays(date,n){
 if(!validDate(date)||!Number.isSafeInteger(n))throw Error('Data ou intervalo inválido.');
 const value=new Date(date+'T00:00:00.000Z');
 value.setUTCDate(value.getUTCDate()+n);
 if(!Number.isFinite(value.getTime()))throw Error('Data fora do intervalo suportado.');
 const result=value.toISOString().slice(0,10);
 if(!validDate(result))throw Error('Data fora do intervalo suportado.');
 return result;
}

// Read-only projection: the actual balance is the opening position. Past-due
// commitments are assumed due today, but neither dates nor statuses are changed.
export function projection(state,{asOf=today(),days=30}={}){
 if(!validDate(asOf)||!Number.isInteger(days)||days<1||days>366)throw Error('Horizonte de projeção inválido.');
 const end=addDays(asOf,days-1),data=normalizeState(state,{asOf});
 const actual=totals(data,{asOf});
 const opening={total:actual.total,reserved:actual.saved,available:actual.available};
 const overdue=[],buckets=new Map();
 for(const t of data.transactions){
  if(!validDate(t.date))throw Error('Data inválida.');
  if(t.status!=='planned')continue;
  if(t.date<asOf)overdue.push(t);
  // Internal transfers affect account balances, never consolidated cash flow.
  if(t.date>end||t.type==='transfer')continue;
  const date=t.date<asOf?asOf:t.date;
  const bucket=buckets.get(date)||{income:0,expense:0,reserve:0,withdraw:0};
  bucket[t.type]+=t.amount;buckets.set(date,bucket);
 }
 let total=opening.total,reserved=opening.reserved,firstNegative=null;
 const series=[];
 for(let i=0;i<days;i++){
  const date=addDays(asOf,i),b=buckets.get(date)||{income:0,expense:0,reserve:0,withdraw:0};
  total+=b.income-b.expense;reserved+=b.reserve-b.withdraw;
  const item={date,total,reserved,available:total-reserved,income:b.income,expense:b.expense};
  if(item.available<0&&firstNegative===null)firstNegative=date;
  series.push(item);
 }
 overdue.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 return {opening,days:series,overdue,firstNegative,ending:series.at(-1)};
}
