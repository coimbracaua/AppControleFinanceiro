import {normalizeState,validate,totals,today,validDate,transactionDate} from './finance-domain.js';
import {occurrenceDate} from './finance-recurrence.js';
const fail=m=>{throw Error(m)},object=x=>x&&typeof x==='object'&&!Array.isArray(x),label=x=>typeof x==='string'&&x.trim()&&x.length<=150,money=x=>Number.isSafeInteger(x)&&x>0&&x<=1e12;
const monthValid=m=>typeof m==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const monthBefore=m=>{if(m==='0000-01')return null;const d=new Date(m+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-1);return d.toISOString().slice(0,7)};
const WISH_STATUSES=['planned','postponed','purchased','cancelled'];
const planIdSources=['accounts','goals','transactions','recurrences','cards','cardPurchases','cardAdjustments','cardPaidRefunds','cardCreditApplications','subscriptions','debts'];
const allIdSources=[...planIdSources,'budgets','wishes','monthlyPlans'];
const optionalText=v=>v===undefined||v===null||typeof v==='string'&&v.length<=240;
export function validatePhase4(s,{asOf=today()}={}){
 const budgets=s.budgets===undefined?[]:s.budgets,wishes=s.wishes===undefined?[]:s.wishes,monthlyPlans=s.monthlyPlans===undefined?[]:s.monthlyPlans;
 if(!Array.isArray(budgets)||budgets.length>1200||!Array.isArray(wishes)||wishes.length>100||!Array.isArray(monthlyPlans)||monthlyPlans.length>120)fail('Limite ou formato de planejamento inválido.');
 const ids=new Set(planIdSources.flatMap(k=>(s[k]||[]).map(x=>x.id))),keys=new Set(),planMonths=new Set();
 const txMap=new Map(s.transactions.map(t=>[t.id,t])),cpIds=new Set((s.cardPurchases||[]).map(p=>p.id));
 const check=x=>{if(!object(x)||typeof x.id!=='string'||!x.id||ids.has(x.id))fail('Identificador de planejamento inválido.');ids.add(x.id)};
 for(const b of budgets){check(b);if(!monthValid(b.month)||!money(b.amount)||b.category!==null&&!label(b.category))fail('Orçamento inválido.');const key=JSON.stringify([b.month,b.category]);if(keys.has(key))fail('Já existe orçamento para este mês e categoria.');keys.add(key)}
 for(const w of wishes){
  check(w);
  if(!label(w.name)||!label(w.category)||!money(w.amount)||!['low','medium','high'].includes(w.priority)||w.deadline!=null&&w.deadline!==''&&!validDate(w.deadline)||w.goal!=null&&!s.goals.some(g=>g.id===w.goal))fail('Planejamento de compra inválido.');
  const status=w.status===undefined?'planned':w.status;
  if(!WISH_STATUSES.includes(status))fail('Situação da compra planejada inválida.');
  if(status==='purchased'){
   if(!money(w.actualAmount)||!validDate(w.resolvedDate)||w.resolvedDate>asOf)fail('Informe o valor e a data realizada da compra.');
   if(w.linkedTransactionId!=null&&w.linkedCardPurchaseId!=null)fail('A compra não pode vincular lançamento e cartão ao mesmo tempo.');
   if(w.linkedTransactionId!=null){const t=txMap.get(w.linkedTransactionId);if(!t||t.type!=='expense'||t.status!=='realized'||t.cardInvoiceId!==undefined)fail('Lançamento vinculado inválido ou não realizado.')}
   if(w.linkedCardPurchaseId!=null&&!cpIds.has(w.linkedCardPurchaseId))fail('Compra de cartão vinculada não encontrada.');
  }else{
   if(w.actualAmount!=null||w.linkedTransactionId!=null||w.linkedCardPurchaseId!=null)fail('Compra não realizada não pode ter valor realizado ou vínculo.');
   if(w.resolvedDate!=null&&w.resolvedDate!==''&&!validDate(w.resolvedDate))fail('Data da compra planejada inválida.');
  }
 }
 for(const p of monthlyPlans){
  check(p);
  if(!monthValid(p.month)||planMonths.has(p.month))fail('Já existe planejamento para este mês.');
  planMonths.add(p.month);
  if(!optionalText(p.intention)||!optionalText(p.workedWell)||!optionalText(p.toImprove)||p.savingTarget!=null&&!money(p.savingTarget))fail('Planejamento mensal inválido.');
 }
 for(const g of s.goals){if(g.emergency!==undefined&&typeof g.emergency!=='boolean'||g.essentialMonthly!==undefined&&g.essentialMonthly!==0&&!money(g.essentialMonthly))fail('Configuração de reserva de emergência inválida.');if(g.emergency&& !money(g.essentialMonthly))fail('Informe a despesa essencial mensal da reserva de emergência.')}
 return s;
}
function checked(s,asOf){const n=normalizeState(s,{asOf});validate(n,{asOf});return n}
export function saveBudget(s,input,{asOf=today()}={}){const n=checked(s,asOf);if(!object(input))fail('Orçamento inválido.');const b=Object.fromEntries(['id','month','category','amount'].map(k=>[k,input[k]]));n.budgets=(n.budgets||[]).some(x=>x.id===b.id)?n.budgets.map(x=>x.id===b.id?b:x):[...(n.budgets||[]),b];validate(n,{asOf});return n}
export function saveWish(s,input,{asOf=today()}={}){const n=checked(s,asOf);if(!object(input))fail('Compra inválida.');const old=(n.wishes||[]).find(x=>x.id===input.id);const w=Object.fromEntries(['id','name','category','amount','priority','deadline','goal'].map(k=>[k,input[k]]));for(const k of ['status','actualAmount','resolvedDate','linkedTransactionId','linkedCardPurchaseId']){const v=input[k]!==undefined?input[k]:old?.[k];if(v!==undefined)w[k]=v}n.wishes=old?n.wishes.map(x=>x.id===w.id?w:x):[...(n.wishes||[]),w];validate(n,{asOf});return n}
export function resolveWish(s,wishId,resolution,{asOf=today()}={}){
 const n=checked(s,asOf),w=(n.wishes||[]).find(x=>x.id===wishId);if(!w||!object(resolution))fail('Compra planejada não encontrada.');
 const status=resolution.status;if(!WISH_STATUSES.includes(status))fail('Situação da compra planejada inválida.');
 const nextWish={...w,status};delete nextWish.actualAmount;delete nextWish.linkedTransactionId;delete nextWish.linkedCardPurchaseId;
 if(status==='purchased'){
  const mode=resolution.mode||'manual';
  if(mode==='create-tx'){
   if(w.status==='purchased')fail('Esta compra planejada já foi concluída. Reabra antes de registrar novamente.');
   if(!n.accounts.some(a=>a.id===resolution.account))fail('Conta não encontrada.');
   if(!money(resolution.actualAmount)||!validDate(resolution.resolvedDate)||resolution.resolvedDate>asOf)fail('Informe o valor e a data realizada da compra.');
   const used=new Set(allIdSources.flatMap(k=>(n[k]||[]).map(x=>x.id)));
   let txId=resolution.transactionId||('wish-tx-'+wishId);
   while(used.has(txId))txId+='-x';
   n.transactions.push({id:txId,type:'expense',description:w.name,category:w.category,amount:resolution.actualAmount,date:resolution.resolvedDate,status:'realized',realizedDate:resolution.resolvedDate,account:resolution.account,goal:null});
   nextWish.actualAmount=resolution.actualAmount;nextWish.resolvedDate=resolution.resolvedDate;nextWish.linkedTransactionId=txId;
  }else if(mode==='link-tx'){
   const t=n.transactions.find(x=>x.id===resolution.transactionId);
   if(!t||t.type!=='expense'||t.status!=='realized'||t.cardInvoiceId!==undefined)fail('Escolha uma despesa realizada para vincular.');
   nextWish.actualAmount=t.amount;nextWish.resolvedDate=t.realizedDate;nextWish.linkedTransactionId=t.id;
  }else if(mode==='manual'){
   if(!money(resolution.actualAmount)||!validDate(resolution.resolvedDate)||resolution.resolvedDate>asOf)fail('Informe o valor e a data realizada da compra.');
   nextWish.actualAmount=resolution.actualAmount;nextWish.resolvedDate=resolution.resolvedDate;
  }else fail('Modo de conclusão inválido.');
 }else{
  if(resolution.resolvedDate)nextWish.resolvedDate=resolution.resolvedDate;else delete nextWish.resolvedDate;
 }
 n.wishes=n.wishes.map(x=>x.id===wishId?nextWish:x);validate(n,{asOf});return n;
}
export function saveMonthlyPlan(s,input,{asOf=today()}={}){
 const n=checked(s,asOf);if(!object(input)||!monthValid(input.month))fail('Planejamento mensal inválido.');
 const trimOpt=v=>typeof v==='string'&&v.trim()?v.trim():undefined;
 const plan={id:input.id,month:input.month};
 for(const k of ['intention','workedWell','toImprove']){
  if(input[k]!=null&&typeof input[k]!=='string')fail('Planejamento mensal inválido.');
  const v=trimOpt(input[k]);if(v!==undefined)plan[k]=v;
 }
 if(input.savingTarget!=null&&input.savingTarget!=='')plan.savingTarget=input.savingTarget;
 const empty=plan.intention===undefined&&plan.workedWell===undefined&&plan.toImprove===undefined&&plan.savingTarget===undefined;
 const list=n.monthlyPlans||[],old=list.find(x=>x.id===plan.id||(!input.id&&x.month===plan.month));
 if(empty){
  if(old)n.monthlyPlans=list.filter(x=>x.id!==old.id);
  validate(n,{asOf});return n;
 }
 n.monthlyPlans=list.some(x=>x.id===plan.id)?list.map(x=>x.id===plan.id?plan:x):[...list,plan];
 validate(n,{asOf});return n;
}
export function monthlyPlanSummary(s,month,{asOf=today()}={}){
 if(!monthValid(month))fail('Mês inválido.');
 const n=checked(s,asOf),plan=(n.monthlyPlans||[]).find(p=>p.month===month)||null;
 let income=0,expense=0,reservesNet=0;
 for(const t of n.transactions){
  if(t.status!=='realized'||!transactionDate(t).startsWith(month))continue;
  if(t.type==='income')income+=t.amount;
  else if(t.type==='expense')expense+=t.amount;
  else if(t.type==='refund')expense-=t.amount;
  else if(t.type==='reserve')reservesNet+=t.amount;
  else if(t.type==='withdraw')reservesNet-=t.amount;
 }
 return {month,plan,income,expense,result:income-expense,reservesNet,remainingToTarget:plan?.savingTarget!=null?Math.max(0,plan.savingTarget-reservesNet):null};
}
export function removePlan(s,list,id,{asOf=today()}={}){if(!['budgets','wishes','monthlyPlans'].includes(list))fail('Planejamento inválido.');const n=checked(s,asOf);if(!(n[list]||[]).some(x=>x.id===id))fail('Registro não encontrado.');n[list]=n[list].filter(x=>x.id!==id);return n}
function expenses(s,month,category){let actual=0,planned=0;if(month===null)return {actual,planned,total:0};for(const t of s.transactions){if(!['expense','refund'].includes(t.type)||!transactionDate(t).startsWith(month)||category!==null&&t.category!==category)continue;const value=t.type==='refund'?-t.amount:t.amount;if(t.status==='realized')actual+=value;else planned+=value}return {actual,planned,total:actual+planned}}
export function budgetSummary(s,month,{asOf=today()}={}){if(!monthValid(month))fail('Mês inválido.');const n=checked(s,asOf);return (n.budgets||[]).filter(b=>b.month===month).map(b=>{const values=expenses(n,month,b.category),previous=expenses(n,monthBefore(month),b.category);return {...b,...values,remaining:b.amount-values.total,percent:values.total/b.amount*100,alert:values.total>=b.amount?'exceeded':values.total>=b.amount*.8?'warning':'ok',previous:previous.actual,change:values.actual-previous.actual}})}
export function goalInsights(s,{asOf=today()}={}){const n=checked(s,asOf),cash=totals(n,{asOf});return n.goals.map(g=>{
 const moves=n.transactions.filter(t=>t.goal===g.id&&['reserve','withdraw'].includes(t.type)),history=[];let running=0;
 for(const t of moves.filter(t=>t.status==='realized').sort((a,b)=>transactionDate(a).localeCompare(transactionDate(b))||a.id.localeCompare(b.id))){running+=t.type==='reserve'?t.amount:-t.amount;history.push({date:transactionDate(t),description:t.description,change:t.type==='reserve'?t.amount:-t.amount,balance:running})}
 const current=cash.goals[g.id],remaining=Math.max(0,g.target-current),days=new Map();for(const t of moves.filter(t=>t.status==='planned')){const d=t.date<asOf?asOf:t.date;days.set(d,(days.get(d)||0)+(t.type==='reserve'?t.amount:-t.amount))}
 let projected=current,completion=current>=g.target?asOf:null;for(const [date,net] of [...days].sort(([a],[b])=>a.localeCompare(b))){projected+=net;if(completion===null&&projected>=g.target)completion=date}
 const deadline=g.deadline||null,months=deadline?Math.max(1,(Number(deadline.slice(0,4))-Number(asOf.slice(0,4)))*12+Number(deadline.slice(5,7))-Number(asOf.slice(5,7))+1):null;
 return {...g,current,remaining,projected,completion,history,months,monthlyNeeded:months===null?null:Math.ceil(remaining/months),overdue:!!deadline&&deadline<asOf&&remaining>0,coverage:g.emergency?current/g.essentialMonthly:null};
 })}
export function wishSummary(s,{asOf=today()}={}){const n=checked(s,asOf),cash=totals(n,{asOf});return (n.wishes||[]).map(w=>{const status=w.status||'planned',actualAmount=w.actualAmount??null;return {...w,status,actualAmount,resolvedDate:w.resolvedDate??null,difference:status==='purchased'&&actualAmount!=null?actualAmount-w.amount:null,linkedTransactionId:w.linkedTransactionId??null,linkedCardPurchaseId:w.linkedCardPurchaseId??null,saved:w.goal?cash.goals[w.goal]:0,progress:w.goal?Math.min(100,cash.goals[w.goal]/w.amount*100):0}})}
export function simulateWish(s,id,{account,date,count=1},{asOf=today()}={}){
 const n=checked(s,asOf),w=(n.wishes||[]).find(w=>w.id===id);if(!w||!n.accounts.some(a=>a.id===account)||!validDate(date)||date<asOf||!Number.isInteger(count)||count<1||count>120||count>w.amount)fail('Dados da simulação inválidos.');
 const parts=Array.from({length:count},(_,i)=>({date:occurrenceDate({startDate:date,frequency:'monthly'},i),amount:Math.floor(w.amount/count)+(i<w.amount%count?1:0)}));
 const baseline=totals(n,{asOf}),end=parts.at(-1).date,through=totals(n,{asOf,through:end}),simulated=structuredClone(n);const usedIds=new Set(allIdSources.flatMap(k=>(n[k]||[]).map(t=>t.id)));parts.forEach((p,i)=>{let simId='simulation-'+i;while(usedIds.has(simId))simId+='-';usedIds.add(simId);simulated.transactions.push({id:simId,type:'expense',amount:p.amount,date:p.date,realizedDate:null,status:'planned',account,category:w.category,description:w.name,goal:null})});
 validate(simulated,{asOf});
 const after=totals(simulated,{asOf,through:end}),monthly=new Map();for(const p of parts){const m=p.date.slice(0,7);monthly.set(m,(monthly.get(m)||0)+p.amount)}
 const budgets=[];for(const b of n.budgets||[]){const addition=monthly.get(b.month);if(!addition||b.category!==null&&b.category!==w.category)continue;const values=expenses(n,b.month,b.category);budgets.push({month:b.month,category:b.category,before:b.amount-values.total,after:b.amount-values.total-addition,addition})}
 let cumulative=0;const timeline=parts.map(p=>{cumulative+=p.amount;const at=totals(n,{asOf,through:p.date});return {...p,available:at.projectedBalances[account]-at.projectedReservedByAccount[account]-cumulative}});
 return {parts,timeline,total:w.amount,account,through:end,availableNow:baseline.balances[account]-baseline.reserved[account],projectedBefore:through.projectedAvailable,projectedAfter:after.projectedAvailable,accountAfter:after.projectedBalances[account]-after.projectedReservedByAccount[account],firstNegative:timeline.find(p=>p.available<0)?.date||null,budgets,goal:w.goal?n.goals.find(g=>g.id===w.goal).name:null,goalSaved:w.goal?baseline.goals[w.goal]:0};
}
