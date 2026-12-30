import {normalizeState,validate,totals,today,validDate,transactionDate} from './finance-domain.js';
import {goalInsights} from './finance-phase4.js';
const fail=m=>{throw Error(m)},obj=x=>x&&typeof x==='object'&&!Array.isArray(x),label=x=>typeof x==='string'&&x.trim()&&x.length<=150;
const monthOK=x=>typeof x==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x),integer=x=>Number.isSafeInteger(x)&&Math.abs(x)<=Number.MAX_SAFE_INTEGER;
const normal=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
export const linked=t=>['recurrenceId','cardInvoiceId','cardRefundId','subscriptionId','debtId'].some(k=>t[k]!==undefined);
function checked(s,asOf){const n=normalizeState(s,{asOf});validate(n,{asOf});return n}
function previous(month,years=0){const d=new Date(month+'-01T00:00:00Z');d.setUTCFullYear(d.getUTCFullYear()-years);if(!years)d.setUTCMonth(d.getUTCMonth()-1);const out=d.toISOString().slice(0,7);return monthOK(out)?out:null}
function monthly(s,month){const result={income:0,expense:0,plannedIncome:0,plannedExpense:0,count:0,categories:[]},cats=new Map();if(!month)return result;
 for(const t of s.transactions){if(!transactionDate(t).startsWith(month))continue;result.count++;if(!['income','expense','refund'].includes(t.type))continue;const amount=t.type==='refund'?-t.amount:t.amount,expense=t.type!=='income';if(t.status==='planned'){result[expense?'plannedExpense':'plannedIncome']+=amount;continue}result[expense?'expense':'income']+=amount;if(expense)cats.set(t.category,(cats.get(t.category)||0)+amount)}
 result.categories=[...cats].sort(([a],[b])=>a.localeCompare(b)).map(([category,amount])=>({category,amount}));return result;
}
export function position(s,{asOf=today()}={}){const n=checked(s,asOf),t=totals(n,{asOf});let cards=0,debts=0,credit=0;
 for(const x of n.transactions)if(x.status==='planned'){if(x.cardInvoiceId)cards+=x.amount;if(x.debtId)debts+=x.amount}
 for(const r of n.cardPaidRefunds||[])if(r.mode==='credit')credit+=r.amount;for(const a of n.cardCreditApplications||[])credit-=a.amount;
 if(!Number.isSafeInteger(t.total+credit-cards-debts)||!Number.isSafeInteger(cards+debts))fail('Posição excede a precisão suportada.');
 return {date:asOf,cash:t.total,reserved:t.saved,available:t.available,cardCredit:credit,cards,debts,liabilities:cards+debts,net:t.total+credit-cards-debts};
}
export function analytics(s,month,{asOf=today()}={}){if(!monthOK(month))fail('Mês inválido.');const n=checked(s,asOf),m=monthly(n,month),prev=monthly(n,previous(month)),lastYear=monthly(n,previous(month,1)),year=month.slice(0,4),annual={income:0,expense:0,previousIncome:0,previousExpense:0};
 for(let i=1;i<=12;i++){const v=monthly(n,year+'-'+String(i).padStart(2,'0')),old=Number(year)>0?monthly(n,String(Number(year)-1).padStart(4,'0')+'-'+String(i).padStart(2,'0')):monthly(n,null);annual.income+=v.income;annual.expense+=v.expense;annual.previousIncome+=old.income;annual.previousExpense+=old.expense}
 const p=position(n,{asOf}),endDate=new Date(asOf+'T00:00:00Z');endDate.setUTCMonth(endDate.getUTCMonth()+1,0);const end=endDate.toISOString().slice(0,10),remainingDays=Number(end.slice(8))-Number(asOf.slice(8))+1,cash=totals(n,{asOf,through:end});let minimum=cash.available;
 // Daily allowance excludes expected income and planned withdrawals: never treat them as cash.
 let pendingOut=0;for(const t of n.transactions)if(t.status==='planned'&&t.date<=end&&['expense','reserve'].includes(t.type))pendingOut+=t.amount;
 minimum=Math.max(0,minimum-pendingOut);
 const ratio=m.income>0?m.expense/m.income:null;
 return {month,...m,result:m.income-m.expense,previous:prev,lastYear,annual,expenseIncrease:m.expense-prev.expense,commitment:ratio,savingRate:ratio===null?null:1-ratio,margin:m.income-m.expense,liquidity:p.liabilities>0?p.available/p.liabilities:null,dailyAllowance:Math.floor(minimum/remainingDays),remainingDays,dailyMonth:asOf.slice(0,7),position:p,goals:goalInsights(n,{asOf}),growth:m.categories.map(c=>({...c,previous:prev.categories.find(x=>x.category===c.category)?.amount||0})),snapshots:(n.monthlyClosures||[]).map(c=>({month:c.month,recordedAt:c.recordedAt,...c.position}))};
}
export function validateInsights(s,{asOf=today()}={}){const rules=s.categoryRules===undefined?[]:s.categoryRules,closures=s.monthlyClosures===undefined?[]:s.monthlyClosures,reconciliations=s.reconciliations===undefined?[]:s.reconciliations;
 if(!Array.isArray(rules)||rules.length>100||!Array.isArray(closures)||closures.length>120||!Array.isArray(reconciliations)||reconciliations.length>10000)fail('Formato ou limite de análises inválido.');
 const ids=new Set(['accounts','goals','transactions','recurrences','cards','cardPurchases','cardAdjustments','cardPaidRefunds','cardCreditApplications','subscriptions','debts','budgets','wishes','monthlyPlans'].flatMap(k=>(s[k]||[]).map(x=>x.id)));
 const check=x=>{if(!obj(x)||typeof x.id!=='string'||!x.id||ids.has(x.id))fail('Identificador de análise inválido.');ids.add(x.id)};
 for(const r of rules){check(r);if(!label(r.text)||!label(r.category)||!['income','expense','all'].includes(r.type)||typeof r.enabled!=='boolean')fail('Regra de categoria inválida.')}
 const months=new Set();for(const c of closures){check(c);if(!monthOK(c.month)||c.month>=asOf.slice(0,7)||months.has(c.month)||!validDate(c.recordedAt)||c.recordedAt>asOf||c.recordedAt.slice(0,7)<=c.month||!obj(c.summary)||!obj(c.position))fail('Fechamento inválido.');months.add(c.month);
 for(const key of ['income','expense','plannedIncome','plannedExpense','count'])if(!integer(c.summary[key]))fail('Resumo de fechamento inválido.');if(c.summary.income<0||c.summary.plannedIncome<0||c.summary.count<0||c.summary.count>10000||!Array.isArray(c.summary.categories)||c.summary.categories.length>10000)fail('Resumo inválido.');const cats=new Set();let categoryTotal=0;for(const x of c.summary.categories){if(!obj(x)||!label(x.category)||!integer(x.amount)||cats.has(x.category))fail('Categoria de fechamento inválida.');cats.add(x.category);categoryTotal+=x.amount}if(!integer(categoryTotal)||categoryTotal!==c.summary.expense||c.summary.plannedExpense<0)fail('Total de categorias do fechamento inconsistente.');
 for(const key of ['cash','reserved','available','cardCredit','cards','debts','liabilities','net'])if(!integer(c.position[key]))fail('Posição de fechamento inválida.');if(['reserved','cardCredit','cards','debts','liabilities'].some(k=>c.position[k]<0))fail('Posição de fechamento negativa inválida.');if(c.position.date!==c.recordedAt||c.position.liabilities!==c.position.cards+c.position.debts||c.position.net!==c.position.cash+c.position.cardCredit-c.position.liabilities||c.position.available!==c.position.cash-c.position.reserved)fail('Posição de fechamento inconsistente.');}
 const seen=new Set(),txSeen=new Set(),txMap=new Map(s.transactions.map(t=>[t.id,t]));for(const r of reconciliations){check(r);const t=txMap.get(r.transactionId);if(!t||t.status!=='realized'||!s.accounts.some(a=>a.id===r.account)||!['manual','ofx'].includes(r.source)||!validDate(r.confirmedAt)||r.confirmedAt>asOf||r.date!==t.realizedDate||r.amount!==bankAmount(t,r.account)||!r.amount||!integer(r.amount)||txSeen.has(JSON.stringify([r.transactionId,r.account])))fail('Conciliação inconsistente.');txSeen.add(JSON.stringify([r.transactionId,r.account]));if(r.source==='ofx'){if(!label(r.externalId))fail('Identificador OFX inválido.');const key=JSON.stringify([r.account,r.externalId]);if(seen.has(key))fail('Identificador OFX duplicado.');seen.add(key)}else if(r.externalId!==undefined)fail('Conciliação manual sem identificador externo.');}
 return s;
}
export function saveCategoryRule(s,input,{asOf=today()}={}){const n=checked(s,asOf),r=Object.fromEntries(['id','text','category','type','enabled'].map(k=>[k,input[k]]));n.categoryRules=(n.categoryRules||[]).some(x=>x.id===r.id)?n.categoryRules.map(x=>x.id===r.id?r:x):[...(n.categoryRules||[]),r];validate(n,{asOf});return n}
export function ruleSuggestions(s,{asOf=today()}={}){const n=checked(s,asOf);return n.transactions.filter(t=>!linked(t)&&['income','expense'].includes(t.type)).flatMap(t=>{const r=(n.categoryRules||[]).find(r=>r.enabled&&(r.type==='all'||r.type===t.type)&&normal(t.description).includes(normal(r.text)));return r&&r.category!==t.category?[{id:t.id,description:t.description,before:t.category,after:r.category,ruleId:r.id}]:[]})}
export function applyCategoryRules(s,ids,{asOf=today()}={}){const n=checked(s,asOf);if(!Array.isArray(ids)||new Set(ids).size!==ids.length)fail('Seleção de regras inválida.');const suggestions=new Map(ruleSuggestions(n,{asOf}).map(r=>[r.id,r]));for(const id of ids){const r=suggestions.get(id);if(!r)fail('Sugestão não disponível.');n.transactions.find(t=>t.id===id).category=r.after}validate(n,{asOf});return n}
export function closeMonth(s,month,id,{asOf=today()}={}){const n=checked(s,asOf);if(!monthOK(month)||month>=asOf.slice(0,7))fail('Feche apenas meses anteriores ao mês atual.');const c={id,month,recordedAt:asOf,summary:monthly(n,month),position:position(n,{asOf})};const old=(n.monthlyClosures||[]).find(c=>c.month===month);if(old&&old.id!==id)fail('Use o identificador do fechamento existente para atualizá-lo.');n.monthlyClosures=old?n.monthlyClosures.map(x=>x.month===month?c:x):[...(n.monthlyClosures||[]),c];validate(n,{asOf});return n}
export function closureChanged(s,c){return JSON.stringify(monthly(s,c.month))!==JSON.stringify(c.summary)}
export function duplicateCandidates(s,{asOf=today()}={}){const n=checked(s,asOf),buckets=new Map();for(const t of n.transactions){if(!['income','expense','refund'].includes(t.type))continue;const key=JSON.stringify([t.account,t.type,t.amount,transactionDate(t)]);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(t)}return [...buckets.values()].filter(v=>v.length>1).slice(0,100).map(list=>({ids:list.map(t=>t.id),description:list.map(t=>t.description).join(' / '),date:transactionDate(list[0]),amount:list[0].amount}))}
export function bankAmount(t,account){if(t.type==='transfer')return t.account===account?-t.amount:t.destinationAccount===account?t.amount:null;if(t.account!==account)return null;return ['income','refund'].includes(t.type)?t.amount:t.type==='expense'?-t.amount:null}
export function reconcileManual(s,transactionId,account,id,{asOf=today()}={}){const n=checked(s,asOf),t=n.transactions.find(t=>t.id===transactionId);if(!t||t.status!=='realized'||!bankAmount(t,account))fail('Escolha movimento realizado de caixa.');if((n.reconciliations||[]).some(r=>r.transactionId===transactionId&&r.account===account))return n;n.reconciliations=[...(n.reconciliations||[]),{id,transactionId,account,amount:bankAmount(t,account),date:t.realizedDate,confirmedAt:asOf,source:'manual'}];validate(n,{asOf});return n}
export function removeInsight(s,list,id,{asOf=today()}={}){if(!['categoryRules','reconciliations'].includes(list))fail('Lista inválida.');const n=checked(s,asOf);n[list]=(n[list]||[]).filter(x=>x.id!==id);validate(n,{asOf});return n}
export function reportText(s,month,{asOf=today()}={}){const r=analytics(s,month,{asOf}),plan=(s.monthlyPlans||[]).find(p=>p.month===month);const planLines=plan?[...(plan.intention?[`Intenção do mês: ${plan.intention}`]:[]),...(plan.savingTarget!=null?[`Meta de reserva mensal: ${(plan.savingTarget/100).toFixed(2)} BRL`]:[]),...(plan.workedWell?[`O que funcionou: ${plan.workedWell}`]:[]),...(plan.toImprove?[`O que melhorar: ${plan.toImprove}`]:[])]:[];return ['O BOLSO — RELATÓRIO DE CAIXA',`Mês: ${month} | Gerado em: ${asOf}`,`Receitas: ${(r.income/100).toFixed(2)} BRL`,`Despesas líquidas: ${(r.expense/100).toFixed(2)} BRL`,`Resultado: ${(r.result/100).toFixed(2)} BRL`,`Previsto: receitas ${(r.plannedIncome/100).toFixed(2)} / despesas ${(r.plannedExpense/100).toFixed(2)} BRL`,`Patrimônio parcial atual: ${(r.position.net/100).toFixed(2)} BRL`,`Contas + crédito de cartão − faturas pendentes − dívidas pendentes. Não inclui bens não cadastrados.`,`Ano selecionado: receitas ${(r.annual.income/100).toFixed(2)}, despesas ${(r.annual.expense/100).toFixed(2)} BRL`,`Ano anterior: receitas ${(r.annual.previousIncome/100).toFixed(2)}, despesas ${(r.annual.previousExpense/100).toFixed(2)} BRL`,`Comprometimento: ${r.commitment===null?'Sem base':(r.commitment*100).toFixed(1)+'%'} | Economia: ${r.savingRate===null?'Sem base':(r.savingRate*100).toFixed(1)+'%'}`,`Liquidez disponível/passivos: ${r.liquidity===null?'Sem base':r.liquidity.toFixed(2)} | Gasto diário estimado do mês atual: ${(r.dailyAllowance/100).toFixed(2)} BRL`,`Passivos registrados: cartões ${(r.position.cards/100).toFixed(2)}, dívidas ${(r.position.debts/100).toFixed(2)} BRL`,...planLines,...r.goals.map(g=>`Meta ${g.name}: reservado ${(g.current/100).toFixed(2)} BRL; primeira conclusão prevista ${g.completion||'sem previsão'}`),...r.categories.map(c=>`${c.category}: ${(c.amount/100).toFixed(2)} BRL`),'Transferências e reservas não são receitas/despesas. Faturas não duplicam compras. Histórico patrimonial existe somente nas fotografias de fechamento.'].join('\n')}
const daysIn=m=>{const [y,mo]=m.split('-').map(Number);return new Date(Date.UTC(y,mo,0)).getUTCDate()};
export function spendingPace(s,month,{asOf=today()}={}){
 if(!monthOK(month))fail('Mês inválido.');
 const n=checked(s,asOf),daysInMonth=daysIn(month),curMonth=asOf.slice(0,7);
 const isCurrentMonth=month===curMonth,isFutureMonth=month>curMonth;
 const elapsedDays=isFutureMonth?0:isCurrentMonth?Number(asOf.slice(8,10)):daysInMonth;
 const dayNet=Array(daysInMonth+1).fill(0);
 let totalRealized=0,totalPlanned=0,realizedCount=0,hasRefund=false;
 for(const t of n.transactions){
  const d=transactionDate(t);if(!d.startsWith(month))continue;
  if(t.status==='realized'&&['expense','refund'].includes(t.type)){
   const v=t.type==='refund'?-t.amount:t.amount;
   if(t.type==='refund')hasRefund=true;
   dayNet[Number(d.slice(8,10))]+=v;totalRealized+=v;realizedCount++;
  }else if(t.status==='planned'&&t.type==='expense')totalPlanned+=t.amount;
 }
 let running=0,peakDay=null;
 const daily=[];
 for(let day=1;day<=daysInMonth;day++){
  const net=dayNet[day],date=month+'-'+String(day).padStart(2,'0');
  if(!isFutureMonth&&day<=elapsedDays)running+=net;
  if(net>0&&(!peakDay||net>peakDay.amount))peakDay={day,date,amount:net};
  daily.push({day,date,net,cumulative:isFutureMonth?0:running});
 }
 const bands=[{label:'Dias 1–7',startDay:1,endDay:7},{label:'Dias 8–14',startDay:8,endDay:14},{label:'Dias 15–21',startDay:15,endDay:21},{label:'Dias 22–'+daysInMonth,startDay:22,endDay:daysInMonth}];
 let topWeek=null;
 const weeks=bands.map(b=>{
  let amount=0;for(let d=b.startDay;d<=b.endDay;d++)amount+=dayNet[d];
  const row={...b,amount,share:totalRealized>0&&amount>0&&amount<=totalRealized?amount/totalRealized:null};
  if(amount>0&&(!topWeek||amount>topWeek.amount))topWeek=row;
  return row;
 });
 const prevMonth=previous(month);
 let previousFullTotal=null,previousSameDayTotal=null,deltaSameDay=null,previousHasData=false,previousCompareDays=0;
 if(prevMonth){
  const compareDay=Math.min(elapsedDays,daysIn(prevMonth));
  let full=0,same=0,prevSameCount=0;
  for(const t of n.transactions){
   if(t.status!=='realized'||!['expense','refund'].includes(t.type))continue;
   const d=transactionDate(t);if(!d.startsWith(prevMonth))continue;
   const v=t.type==='refund'?-t.amount:t.amount;
   full+=v;if(Number(d.slice(8,10))<=compareDay){same+=v;prevSameCount++}
  }
  previousFullTotal=full;
  if(elapsedDays>0){
   previousCompareDays=compareDay;
   if(prevSameCount>0){previousHasData=true;previousSameDayTotal=same;if(realizedCount>0)deltaSameDay=totalRealized-same}
  }
 }
 return {month,daysInMonth,elapsedDays,isCurrentMonth,isFutureMonth,hasData:realizedCount>0,hasRefundAdjustment:hasRefund,realizedCount,totalRealized,totalPlanned,dailyAverage:realizedCount>0&&elapsedDays>0?Math.round(totalRealized/elapsedDays):null,previousMonth:prevMonth,previousHasData,previousCompareDays,previousSameDayTotal,previousFullTotal,deltaSameDay,peakDay,topWeek,weeks,daily};
}
export function spendingHabits(s,month,{asOf=today(),windowMonths=3}={}){
 if(!monthOK(month))fail('Mês inválido.');
 if(!Number.isInteger(windowMonths)||windowMonths<1||windowMonths>12)fail('Janela de meses inválida.');
 const n=checked(s,asOf),prevMonth=previous(month),months=[];
 let cursor=month;
 for(let i=0;i<windowMonths&&cursor;i++){months.unshift(cursor);cursor=previous(cursor)}
 const windowSet=new Set(months),monthsPresentSet=new Set();
 const curCats=new Map(),prevCats=new Map(),recurringMap=new Map();
 const byKind={need:{count:0,amount:0},want:{count:0,amount:0},culture:{count:0,amount:0},unexpected:{count:0,amount:0}};
 const byReview={worth:{count:0,amount:0},neutral:{count:0,amount:0},rethink:{count:0,amount:0}};
 let totalRealized=0,totalExpenses=0,taggedCount=0;
 for(const t of n.transactions){
  if(t.status!=='realized'||!['expense','refund'].includes(t.type))continue;
  const d=transactionDate(t),m=d.slice(0,7),v=t.type==='refund'?-t.amount:t.amount;
  if(windowSet.has(m))monthsPresentSet.add(m);
  if(m===month){
   totalRealized+=v;
   const c=curCats.get(t.category)||{amount:0,count:0};
   c.amount+=v;if(t.type==='expense')c.count++;curCats.set(t.category,c);
   if(t.type==='expense'&&!t.cardInvoiceId){
    totalExpenses++;
    const ref=t.reflection;
    if(ref&&(ref.kind||ref.review||ref.reason)){
     taggedCount++;
     if(ref.kind&&byKind[ref.kind]){byKind[ref.kind].count++;byKind[ref.kind].amount+=t.amount}
     if(ref.review&&byReview[ref.review]){byReview[ref.review].count++;byReview[ref.review].amount+=t.amount}
    }
   }
  }else if(prevMonth&&m===prevMonth){
   const p=prevCats.get(t.category)||{amount:0,count:0};
   p.amount+=v;if(t.type==='expense')p.count++;prevCats.set(t.category,p);
  }
  if(windowSet.has(m)&&t.type==='expense'&&!t.cardInvoiceId){
   const key=normal(t.description);if(!key)continue;
   const g=recurringMap.get(key)||{description:t.description,latestDate:d,cats:new Map(),monthsSet:new Set(),totalCount:0,monthCount:0,totalAmount:0};
   if(d>=g.latestDate){g.latestDate=d;g.description=t.description}
   g.cats.set(t.category,(g.cats.get(t.category)||0)+1);
   g.monthsSet.add(m);g.totalCount++;if(m===month)g.monthCount++;g.totalAmount+=t.amount;
   recurringMap.set(key,g);
  }
 }
 const categories=[...curCats].map(([category,c])=>{
  const p=prevCats.get(category)||{amount:0,count:0};
  return {category,amount:c.amount,count:c.count,averageTicket:c.count>0?Math.round(c.amount/c.count):null,share:totalRealized>0&&c.amount>0&&c.amount<=totalRealized?c.amount/totalRealized:null,previousAmount:p.amount,deltaAmount:c.amount-p.amount,previousCount:p.count};
 }).sort((a,b)=>b.amount-a.amount||b.count-a.count||a.category.localeCompare(b.category));
 const mostFrequent=categories.filter(c=>c.count>0).sort((a,b)=>b.count-a.count||b.amount-a.amount||a.category.localeCompare(b.category)).slice(0,5);
 const recurring=[...recurringMap.values()].filter(g=>g.monthsSet.size>=2||g.monthCount>=3).map(g=>{
  const category=[...g.cats].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0][0];
  return {description:g.description,category,monthsPresent:g.monthsSet.size,totalCount:g.totalCount,monthCount:g.monthCount,totalAmount:g.totalAmount,averageAmount:Math.round(g.totalAmount/g.totalCount)};
 }).sort((a,b)=>b.monthsPresent-a.monthsPresent||b.totalCount-a.totalCount||b.totalAmount-a.totalAmount).slice(0,8);
 return {month,windowMonths,months,monthsWithData:monthsPresentSet.size,totalRealized,categories,mostFrequent,recurring,reflectionSummary:{totalExpenses,taggedCount,untaggedCount:totalExpenses-taggedCount,byKind,byReview}};
}
function yearData(n,year){
 const months=Array.from({length:12},(_,i)=>({month:year+'-'+String(i+1).padStart(2,'0'),monthIndex:i+1,income:0,expense:0,result:0,reservesIn:0,reservesOut:0,reservesNet:0,txCount:0,hasData:false}));
 const cats=new Map(),goals=new Map(),goalNames=new Map(n.goals.map(g=>[g.id,g.name]));
 const byKind={need:{count:0,amount:0},want:{count:0,amount:0},culture:{count:0,amount:0},unexpected:{count:0,amount:0}};
 const byReview={worth:{count:0,amount:0},neutral:{count:0,amount:0},rethink:{count:0,amount:0}};
 let income=0,expense=0,reservesIn=0,reservesOut=0,totalExpenses=0,taggedCount=0;
 const prefix=year+'-';
 for(const t of n.transactions){
  if(t.status!=='realized')continue;
  const d=transactionDate(t);if(!d.startsWith(prefix))continue;
  const idx=Number(d.slice(5,7))-1,m=months[idx];if(!m)continue;
  if(t.type==='transfer')continue;
  m.hasData=true;m.txCount++;
  if(t.type==='income'){m.income+=t.amount;income+=t.amount}
  else if(t.type==='expense'){
   m.expense+=t.amount;expense+=t.amount;
   const c=cats.get(t.category)||{amount:0,count:0};c.amount+=t.amount;c.count++;cats.set(t.category,c);
   if(!t.cardInvoiceId){
    totalExpenses++;
    const ref=t.reflection;
    if(ref&&(ref.kind||ref.review||ref.reason)){
     taggedCount++;
     if(ref.kind&&byKind[ref.kind]){byKind[ref.kind].count++;byKind[ref.kind].amount+=t.amount}
     if(ref.review&&byReview[ref.review]){byReview[ref.review].count++;byReview[ref.review].amount+=t.amount}
    }
   }
  }else if(t.type==='refund'){
   m.expense-=t.amount;expense-=t.amount;
   const c=cats.get(t.category)||{amount:0,count:0};c.amount-=t.amount;cats.set(t.category,c);
  }else if(t.type==='reserve'){
   m.reservesIn+=t.amount;reservesIn+=t.amount;
   const g=goals.get(t.goal)||{goalId:t.goal,name:goalNames.get(t.goal)||t.goal,reservesIn:0,reservesOut:0};
   g.reservesIn+=t.amount;goals.set(t.goal,g);
  }else if(t.type==='withdraw'){
   m.reservesOut+=t.amount;reservesOut+=t.amount;
   const g=goals.get(t.goal)||{goalId:t.goal,name:goalNames.get(t.goal)||t.goal,reservesIn:0,reservesOut:0};
   g.reservesOut+=t.amount;goals.set(t.goal,g);
  }
 }
 const missingMonths=[];let monthsWithData=0;
 for(const m of months){m.result=m.income-m.expense;m.reservesNet=m.reservesIn-m.reservesOut;if(m.hasData)monthsWithData++;else missingMonths.push(m.month)}
 return {months,monthsWithData,missingMonths,income,expense,result:income-expense,reservesIn,reservesOut,reservesNet:reservesIn-reservesOut,cats,goals,reflectionSummary:{totalExpenses,taggedCount,untaggedCount:totalExpenses-taggedCount,byKind,byReview}};
}
export function annualRetrospective(s,year,{asOf=today()}={}){
 if(typeof year!=='string'||!/^\d{4}$/.test(year))fail('Ano inválido.');
 const n=checked(s,asOf),cur=yearData(n,year);
 const prevYear=Number(year)>0?String(Number(year)-1).padStart(4,'0'):null;
 const prev=prevYear?yearData(n,prevYear):null;
 const categories=[...cur.cats].map(([category,c])=>({category,amount:c.amount,count:c.count,share:cur.expense>0&&c.amount>0&&c.amount<=cur.expense?c.amount/cur.expense:null})).sort((a,b)=>b.amount-a.amount||b.count-a.count||a.category.localeCompare(b.category));
 const reservesByGoal=[...cur.goals.values()].map(g=>({...g,reservesNet:g.reservesIn-g.reservesOut})).sort((a,b)=>Math.abs(b.reservesNet)-Math.abs(a.reservesNet)||a.name.localeCompare(b.name));
 let highestIncomeMonth=null,highestExpenseMonth=null,lowestExpenseMonth=null;
 for(const m of cur.months){
  if(m.income>0&&(!highestIncomeMonth||m.income>highestIncomeMonth.income))highestIncomeMonth=m;
  if(m.expense>0&&(!highestExpenseMonth||m.expense>highestExpenseMonth.expense))highestExpenseMonth=m;
  if(m.expense>0&&(!lowestExpenseMonth||m.expense<lowestExpenseMonth.expense))lowestExpenseMonth=m;
 }
 const curYear=asOf.slice(0,4),isCurrentYear=year===curYear,isFutureYear=year>curYear,isPartialYear=isCurrentYear||cur.monthsWithData<12;
 const monthsWithExpense=cur.months.filter(m=>m.expense>0).length;
 return {year,asOf,isCurrentYear,isFutureYear,isPartialYear,hasData:cur.monthsWithData>0,monthsWithData:cur.monthsWithData,monthsWithExpense,missingMonths:cur.missingMonths,income:cur.income,expense:cur.expense,result:cur.result,savingRate:cur.income>0?(cur.income-cur.expense)/cur.income:null,averageMonthlyIncome:cur.monthsWithData>0?Math.round(cur.income/cur.monthsWithData):null,averageMonthlyExpense:cur.monthsWithData>0?Math.round(cur.expense/cur.monthsWithData):null,reservesIn:cur.reservesIn,reservesOut:cur.reservesOut,reservesNet:cur.reservesNet,reservesByGoal,months:cur.months,categories,highlights:{highestIncomeMonth,highestExpenseMonth,lowestExpenseMonth},reflectionSummary:cur.reflectionSummary,previousYear:prev?{year:prevYear,hasData:prev.monthsWithData>0,monthsWithData:prev.monthsWithData,income:prev.income,expense:prev.expense,result:prev.result,reservesNet:prev.reservesNet,deltaIncome:cur.income-prev.income,deltaExpense:cur.expense-prev.expense,deltaResult:cur.result-prev.result}:null};
}
export function annualReportText(s,year,{asOf=today()}={}){
 const r=annualRetrospective(s,year,{asOf}),fmt=v=>(v/100).toFixed(2)+' BRL';
 const lines=['O BOLSO — RETROSPECTIVA ANUAL',`Ano: ${r.year} | Gerado em: ${asOf}`,`Base observada: ${r.monthsWithData} de 12 meses com registros.`];
 if(r.isCurrentYear)lines.push(`Ano em andamento (dados realizados até ${asOf}).`);
 if(r.isPartialYear&&r.hasData)lines.push('Meses sem lançamento não são estimados.');
 lines.push(`Receitas no ano: ${fmt(r.income)}`,`Despesas líquidas: ${fmt(r.expense)}`,`Resultado anual: ${fmt(r.result)}`,`Reservas líquidas: ${fmt(r.reservesNet)} (aportes ${fmt(r.reservesIn)} / resgates ${fmt(r.reservesOut)})`,`Taxa de economia anual: ${r.savingRate===null?'Sem receita base':(r.savingRate*100).toFixed(1)+'%'}`);
 if(r.previousYear?.hasData)lines.push(`Ano anterior (${r.previousYear.year}, ${r.previousYear.monthsWithData} de 12 meses): receitas ${fmt(r.previousYear.income)}, despesas ${fmt(r.previousYear.expense)}, resultado ${fmt(r.previousYear.result)}.`);
 else if(r.previousYear)lines.push(`Ano anterior (${r.previousYear.year}): sem registros realizados para comparação.`);
 if(r.categories.length)lines.push('Categorias do ano:',...r.categories.slice(0,10).map(c=>`- ${c.category}: ${fmt(c.amount)} (${c.count} lançamentos)`));
 lines.push('Evolução mensal:',...r.months.map(m=>m.hasData?`${m.month}: receitas ${fmt(m.income)} | despesas ${fmt(m.expense)} | resultado ${fmt(m.result)} | reservas líq. ${fmt(m.reservesNet)}`:`${m.month}: Sem registros`));
 return lines.join('\n');
}
