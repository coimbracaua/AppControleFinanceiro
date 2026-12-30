import {normalizeState,validate,today,validDate,validateReflection,cleanReflection} from './finance-domain.js';

const fail=message=>{throw Error(message)};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const label=x=>typeof x==='string'&&x.trim()&&x.length<=150;
const money=x=>Number.isSafeInteger(x)&&x>0&&x<=1e12;
const cardFields=['id','name','limit','closingDay','dueDay','account'];
const purchaseFields=['id','cardId','description','category','amount','date','installments'];
const invoiceId=(cardId,closingDate)=>'invoice:'+JSON.stringify([cardId,closingDate]);
function calendarDay(date,monthOffset,day){
 const d=new Date(date+'T00:00:00Z');d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+monthOffset);
 const last=new Date(d);last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
 d.setUTCDate(Math.min(day,last.getUTCDate()));
 const result=d.toISOString().slice(0,10);if(!validDate(result))fail('Ciclo do cartão fora do intervalo de datas suportado.');return result;
}
export function invoiceDates(card,purchaseDate){
 if(!object(card)||!validDate(purchaseDate)||![card.closingDay,card.dueDay].every(n=>Number.isInteger(n)&&n>=1&&n<=31))fail('Ciclo do cartão inválido.');
 let closingDate=calendarDay(purchaseDate,0,card.closingDay);
 if(purchaseDate>=closingDate)closingDate=calendarDay(purchaseDate,1,card.closingDay);
 let dueDate=calendarDay(closingDate,0,card.dueDay);
 if(dueDate<=closingDate)dueDate=calendarDay(closingDate,1,card.dueDay);
 return {closingDate,dueDate};
}
// Under this app's cycle rule, purchases on closing day enter the next invoice.
export function bestPurchaseDate(card,{asOf=today()}={}){
 if(!validDate(asOf))fail('Data de referência inválida.');
 invoiceDates(card,asOf);
 let date=calendarDay(asOf,0,card.closingDay);
 if(date<asOf)date=calendarDay(asOf,1,card.closingDay);
 return {date,...invoiceDates(card,date)};
}
function installmentCount(purchase){
 const count=purchase.installments===undefined?1:purchase.installments;
 if(!money(purchase.amount)||!Number.isInteger(count)||count<1||count>120||count>purchase.amount)fail('Quantidade de parcelas inválida. Use de 1 a 120, com pelo menos um centavo por parcela.');
 return count;
}
export function purchaseInstallments(card,purchase){
 if(!object(purchase))fail('Compra inválida.');
 const count=installmentCount(purchase),first=invoiceDates(card,purchase.date);
 const base=Math.floor(purchase.amount/count),remainder=purchase.amount%count;
 return Array.from({length:count},(_,index)=>{
  const closingDate=calendarDay(first.closingDate,index,card.closingDay);
  let dueDate=calendarDay(closingDate,0,card.dueDay);
  if(dueDate<=closingDate)dueDate=calendarDay(closingDate,1,card.dueDay);
  return {...purchase,amount:base+(index<remainder?1:0),totalAmount:purchase.amount,installmentNumber:index+1,installments:count,closingDate,dueDate};
 });
}
function applyAdjustments(card,purchase,events){
 const parts=purchaseInstallments(card,purchase).map(p=>({...p,originalClosingDate:p.closingDate,originalDueDate:p.dueDate,originalAmount:p.amount,refunded:false,adjusted:false,adjustmentDate:null}));
 for(const event of events){
  const part=parts[event.installmentNumber-1];
  if(!part||!Number.isInteger(event.installmentNumber)||!validDate(event.date)||event.date<purchase.date||part.adjustmentDate&&event.date<part.adjustmentDate)fail('Parcela ou data do ajuste inválida.');
  if(part.refunded)fail('Parcela já estornada.');
  if(event.type==='anticipate'){
   const target=event.targetClosingDate;
   if(!validDate(target)||target<event.date||target>=part.closingDate||calendarDay(target,0,card.closingDay)!==target)fail('Fechamento de antecipação inválido.');
   part.closingDate=target;part.dueDate=calendarDay(target,0,card.dueDay);
   if(part.dueDate<=target)part.dueDate=calendarDay(target,1,card.dueDay);
  }else if(event.type==='refund'){
   if(event.targetClosingDate!==undefined)fail('Estorno não possui fechamento de destino.');
   part.amount=0;part.refunded=true;
  }else fail('Tipo de ajuste inválido.');
  part.adjusted=true;part.adjustmentDate=event.date;
 }
 return parts;
}
export function effectivePurchaseInstallments(state,card,purchase){
 const events=state.cardAdjustments===undefined?[]:state.cardAdjustments;
 if(!Array.isArray(events)||events.length>10000)fail('Limite ou formato de ajustes inválido.');
 return applyAdjustments(card,purchase,events.filter(e=>e?.purchaseId===purchase.id));
}
export function anticipationTargets(state,card,purchase,installmentNumber,{asOf=today()}={}){
 if(!validDate(asOf))fail('Data de antecipação inválida.');
 const part=effectivePurchaseInstallments(state,card,purchase).find(p=>p.installmentNumber===installmentNumber);
 if(!part||part.refunded)fail('Parcela não disponível para antecipação.');
 const paidIds=new Set([...state.transactions.filter(t=>t.cardInvoiceId&&t.status==='realized').map(t=>t.cardInvoiceId),...(state.cardCreditApplications||[]).map(a=>a.invoiceId)]);
 const candidates=[];
 // Unlike a purchase made today, an adjustment can target today's closing.
 for(let offset=0;offset<=120;offset++){
  const closingDate=calendarDay(asOf,offset,card.closingDay);
  if(closingDate>=part.closingDate)break;
  if(closingDate<asOf||paidIds.has(invoiceId(card.id,closingDate)))continue;
  let dueDate=calendarDay(closingDate,0,card.dueDay);
  if(dueDate<=closingDate)dueDate=calendarDay(closingDate,1,card.dueDay);
  candidates.push({closingDate,dueDate});
 }
 return candidates;
}
function groups(state){
 const cards=new Map((state.cards||[]).map(c=>[c.id,c])),result=new Map(),eventsByPurchase=new Map();
 const events=state.cardAdjustments===undefined?[]:state.cardAdjustments;
 if(!Array.isArray(events)||events.length>10000)fail('Limite ou formato de ajustes inválido.');
 for(const e of events){if(!object(e))fail('Ajuste inválido.');if(!eventsByPurchase.has(e.purchaseId))eventsByPurchase.set(e.purchaseId,[]);eventsByPurchase.get(e.purchaseId).push(e)}
 let expanded=0,gross=0;
 // Bound expansion before constructing any invoice arrays, including mutations.
 for(const p of state.cardPurchases||[]){
  if(!object(p))fail('Compra inválida.');
  expanded+=installmentCount(p);if(expanded>10000)fail('Limite de 10000 parcelas atingido.');
  if(p.amount>Number.MAX_SAFE_INTEGER-gross)fail('Limite de precisão monetária das compras excedido.');gross+=p.amount;
  validateReflection(p.reflection);
 }
 for(const p of state.cardPurchases||[]){
  const card=cards.get(p.cardId);if(!card)fail('Cartão da compra não encontrado.');
  for(const part of applyAdjustments(card,p,eventsByPurchase.get(p.id)||[])){
   const {closingDate,dueDate}=part,id=invoiceId(card.id,closingDate);
   if(!result.has(id))result.set(id,{id,card,closingDate,dueDate,amount:0,purchases:[]});
   const group=result.get(id);group.amount+=part.amount;group.purchases.push(part);
  }
 }
 for(const g of result.values()){g.grossAmount=g.amount;g.creditApplied=0}
 for(const a of state.cardCreditApplications||[]){const g=result.get(a.invoiceId);if(!g)fail('Fatura do crédito não encontrada.');g.creditApplied+=a.amount;g.amount-=a.amount}
 return result;
}
// No calls to validate here: this function is used by the shared validator.
export function validateCards(state,{asOf=today()}={}){
 if(!validDate(asOf)||!object(state)||!Array.isArray(state.accounts)||!Array.isArray(state.goals)||!Array.isArray(state.transactions))fail('Dados de cartões inválidos.');
 const cards=state.cards===undefined?[]:state.cards,purchases=state.cardPurchases===undefined?[]:state.cardPurchases;
 if(!Array.isArray(cards)||!Array.isArray(purchases)||cards.length>100||purchases.length>10000)fail('Limite ou formato de cartões inválido.');
 const ids=new Set([...state.accounts,...state.goals,...state.transactions,...(state.recurrences||[])].map(x=>x?.id)),accounts=new Set(state.accounts.map(a=>a.id)),cardIds=new Set();
 for(const c of cards){
  if(!object(c)||typeof c.id!=='string'||!c.id||ids.has(c.id))fail('Identificador de cartão inválido.');ids.add(c.id);cardIds.add(c.id);
  if(!label(c.name)||c.name.length>140||!money(c.limit)||typeof c.account!=='string'||!accounts.has(c.account))fail('Dados de cartão inválidos.');
  invoiceDates(c,asOf);
 }
 let gross=0;
 for(const p of purchases){
  if(!object(p)||typeof p.id!=='string'||!p.id||ids.has(p.id))fail('Identificador de compra inválido.');ids.add(p.id);
  if(typeof p.cardId!=='string'||!cardIds.has(p.cardId)||!label(p.description)||!label(p.category)||!money(p.amount)||!validDate(p.date)||p.date>asOf)fail('Compra de cartão inválida.');
  if(p.amount>Number.MAX_SAFE_INTEGER-gross)fail('Limite de precisão monetária das compras excedido.');gross+=p.amount;
  validateReflection(p.reflection);
 }
 const events=state.cardAdjustments===undefined?[]:state.cardAdjustments,purchaseIds=new Set(purchases.map(p=>p.id));
 if(!Array.isArray(events)||events.length>10000)fail('Limite ou formato de ajustes inválido.');
 for(const e of events){
  if(!object(e)||typeof e.id!=='string'||!e.id||ids.has(e.id))fail('Identificador de ajuste inválido.');ids.add(e.id);
  if(typeof e.purchaseId!=='string'||!purchaseIds.has(e.purchaseId)||!Number.isInteger(e.installmentNumber)||e.installmentNumber<1||!['anticipate','refund'].includes(e.type)||!validDate(e.date)||e.date>asOf)fail('Dados do ajuste inválidos.');
 }
 validatePaidRefunds(state,ids,asOf);
 const grouped=groups(state),seen=new Set(),used=new Map(cards.map(c=>[c.id,0]));
 for(const t of state.transactions){
  if(t.cardInvoiceId===undefined)continue;
  const group=grouped.get(t.cardInvoiceId);
  if(!group||seen.has(group.id)||t.id!==group.id)fail('Vínculo de fatura inválido.');seen.add(group.id);
  if(!money(group.amount)||t.type!=='expense'||t.amount!==group.amount||t.date!==group.dueDate||t.account!==group.card.account||t.goal!=null||t.destinationAccount!=null||t.recurrenceId!==undefined||t.occurrenceIndex!==undefined||t.recurrenceException!==undefined||t.description!=='Fatura '+group.card.name||t.category!=='Fatura de cartão')fail('Lançamento de fatura inconsistente.');
  if(!['planned','realized'].includes(t.status)||t.status==='planned'&&t.realizedDate!==null||t.status==='realized'&&(!validDate(t.realizedDate)||t.realizedDate>asOf||t.realizedDate<group.closingDate||group.purchases.some(p=>p.date>t.realizedDate||p.adjustmentDate&&p.adjustmentDate>t.realizedDate)||(state.cardCreditApplications||[]).some(a=>a.invoiceId===group.id&&a.date>t.realizedDate)))fail('Pagamento da fatura inválido.');
  if(t.status!=='realized')used.set(group.card.id,used.get(group.card.id)+group.amount);
 }
 if(seen.size!==[...grouped.values()].filter(g=>g.amount>0).length)fail('Compra sem lançamento de fatura.');
 for(const c of cards)if(used.get(c.id)>c.limit)fail('Limite disponível do cartão insuficiente.');
 return state;
}
function checked(state,asOf){const next=normalizeState(state,{asOf});validate(next,{asOf});return next}
function complete(state,asOf){validate(state,{asOf});return state}
function synchronize(state){
 const grouped=groups(state),old=new Map(state.transactions.filter(t=>t.cardInvoiceId!==undefined).map(t=>[t.cardInvoiceId,t]));
 state.transactions=state.transactions.filter(t=>t.cardInvoiceId===undefined);
 for(const g of grouped.values()){
  const previous=old.get(g.id);
  if(previous?.status==='realized'){state.transactions.push(previous);continue}
  if(g.amount===0)continue;
  state.transactions.push({id:g.id,cardInvoiceId:g.id,type:'expense',amount:g.amount,date:g.dueDate,account:g.card.account,description:'Fatura '+g.card.name,category:'Fatura de cartão',goal:null,status:'planned',realizedDate:null});
 }
}
function paid(state,card,purchase){const ids=new Set(effectivePurchaseInstallments(state,card,purchase).filter(p=>!p.refunded).map(p=>invoiceId(card.id,p.closingDate)));return state.transactions.some(t=>ids.has(t.cardInvoiceId)&&t.status==='realized')||(state.cardCreditApplications||[]).some(a=>ids.has(a.invoiceId))}
export function saveCard(state,card,{asOf=today()}={}){
 const next=checked(state,asOf);if(!object(card))fail('Cartão inválido.');
 const value=Object.fromEntries(cardFields.map(k=>[k,card[k]])),old=(next.cards||[]).find(c=>c.id===value.id);
 if(old&&(next.cardPurchases||[]).some(p=>p.cardId===old.id)&&cardFields.some(k=>k!=='limit'&&value[k]!==old[k]))fail('Cartão com compras permite alterar somente o limite.');
 next.cards=old?next.cards.map(c=>c.id===value.id?value:c):[...(next.cards||[]),value];return complete(next,asOf);
}
export function savePurchase(state,purchase,{asOf=today()}={}){
 const next=checked(state,asOf);if(!object(purchase))fail('Compra inválida.');
 const value=Object.fromEntries(purchaseFields.map(k=>[k,purchase[k]])),card=(next.cards||[]).find(c=>c.id===value.cardId),old=(next.cardPurchases||[]).find(p=>p.id===value.id);
 if(!card)fail('Cartão não encontrado.');
 value.installments=value.installments===undefined?1:value.installments;
 const reflection=cleanReflection(purchase.reflection);
 if(reflection!==undefined)value.reflection=reflection;
 if(old&&(next.cardAdjustments||[]).some(e=>e.purchaseId===old.id))fail('Compra com ajustes não pode ser editada.');
 if(paid(next,card,value)||old&&paid(next,next.cards.find(c=>c.id===old.cardId),old))fail('Compras de fatura paga não podem ser alteradas.');
 next.cardPurchases=old?next.cardPurchases.map(p=>p.id===value.id?value:p):[...(next.cardPurchases||[]),value];synchronize(next);return complete(next,asOf);
}
export function removePurchase(state,id,{asOf=today()}={}){
 const next=checked(state,asOf),p=(next.cardPurchases||[]).find(p=>p.id===id);if(!p)fail('Compra não encontrada.');
 if((next.cardAdjustments||[]).some(e=>e.purchaseId===p.id))fail('Compra com ajustes não pode ser excluída.');
 if(paid(next,next.cards.find(c=>c.id===p.cardId),p))fail('Compras de fatura paga não podem ser excluídas.');
 next.cardPurchases=next.cardPurchases.filter(p=>p.id!==id);if(Array.isArray(next.wishes))next.wishes=next.wishes.map(w=>w.linkedCardPurchaseId===id?{...w,linkedCardPurchaseId:null}:w);synchronize(next);return complete(next,asOf);
}
export function updatePurchaseReflection(state,purchaseId,reflection,{asOf=today()}={}){
 const next=checked(state,asOf),p=(next.cardPurchases||[]).find(x=>x.id===purchaseId);if(!p)fail('Compra não encontrada.');
 const cleaned=cleanReflection(reflection);validateReflection(cleaned);
 const updated={...p};if(cleaned===undefined)delete updated.reflection;else updated.reflection=cleaned;
 next.cardPurchases=next.cardPurchases.map(x=>x.id===purchaseId?updated:x);return complete(next,asOf);
}
export function payInvoice(state,id,realizedDate,{asOf=today()}={}){
 const next=checked(state,asOf),t=next.transactions.find(t=>t.cardInvoiceId===id);if(!t)fail('Fatura não encontrada.');
 if(t.status==='realized')return next;
 t.status='realized';t.realizedDate=realizedDate;return complete(next,asOf);
}
export function cardSummary(state,cardId,{asOf=today()}={}){
 const data=normalizeState(state,{asOf});validateCards(data,{asOf});const card=(data.cards||[]).find(c=>c.id===cardId);if(!card)fail('Cartão não encontrado.');
 const transactions=new Map(data.transactions.filter(t=>t.cardInvoiceId!==undefined).map(t=>[t.cardInvoiceId,t]));let used=0;
 const grouped=[...groups(data).values()],locked=new Set([...grouped.filter(g=>transactions.get(g.id)?.status==='realized').flatMap(g=>g.purchases.map(p=>p.id)),...(data.cardAdjustments||[]).map(e=>e.purchaseId)]);
 const invoices=grouped.filter(g=>g.card.id===cardId).sort((a,b)=>a.closingDate.localeCompare(b.closingDate)).map(g=>{
  const isPaid=transactions.get(g.id)?.status==='realized';if(!isPaid)used+=g.amount;
  return {id:g.id,amount:g.amount,grossAmount:g.grossAmount,creditApplied:g.creditApplied,dueDate:g.dueDate,closingDate:g.closingDate,status:g.amount===0?(g.creditApplied?'credited':'cancelled'):isPaid?'paid':g.dueDate<asOf?'overdue':g.closingDate<=asOf?'closed':'open',purchases:g.purchases.map(p=>({...p,creditLocked:g.creditApplied>0,paidRefund:(data.cardPaidRefunds||[]).find(e=>e.purchaseId===p.id&&e.installmentNumber===p.installmentNumber)||null,locked:locked.has(p.id)||g.creditApplied>0}))};
 });
 return {used,available:card.limit-used,creditBalance:creditBalance(data,cardId),invoices};
}

export function adjustCardPurchase(state,event,{asOf=today()}={}){
 const next=checked(state,asOf);
 if(!object(event))fail('Ajuste inválido.');
 const fields=['id','purchaseId','installmentNumber','type','date',...(event.type==='anticipate'?['targetClosingDate']:[])];
 if(Object.keys(event).some(k=>!fields.includes(k)))fail('Campos de ajuste inválidos.');
 const existing=(next.cardAdjustments||[]).find(e=>e.id===event.id);
 if(existing){if(fields.some(k=>existing[k]!==event[k])||Object.keys(existing).some(k=>!fields.includes(k)))fail('Identificador de ajuste já utilizado.');return next}
 const purchase=(next.cardPurchases||[]).find(p=>p.id===event.purchaseId),card=(next.cards||[]).find(c=>c.id===purchase?.cardId);
 if(!purchase||!card)fail('Compra do ajuste não encontrada.');
 const part=effectivePurchaseInstallments(next,card,purchase)[event.installmentNumber-1];
 if(!part||part.refunded)fail('Parcela não encontrada ou já estornada.');
 const source=invoiceId(card.id,part.closingDate),target=event.type==='anticipate'?invoiceId(card.id,event.targetClosingDate):null;
 if((next.cardCreditApplications||[]).some(a=>[source,target].includes(a.invoiceId)))fail('Fatura com crédito aplicado não pode receber ajustes.');
 if(next.transactions.some(t=>[source,target].includes(t.cardInvoiceId)&&t.status==='realized'))fail('Fatura paga não pode receber ajustes.');
 next.cardAdjustments=[...(next.cardAdjustments||[]),structuredClone(event)];
 synchronize(next);return complete(next,asOf);
}

const refundTransactionId=id=>'card-refund:'+JSON.stringify(id);
export function creditBalance(state,cardId){
 const purchases=new Map((state.cardPurchases||[]).map(p=>[p.id,p]));
 return (state.cardPaidRefunds||[]).filter(e=>e.mode==='credit'&&purchases.get(e.purchaseId)?.cardId===cardId).reduce((n,e)=>n+e.amount,0)-(state.cardCreditApplications||[]).filter(a=>a.cardId===cardId).reduce((n,a)=>n+a.amount,0);
}
function validatePaidRefunds(state,ids,asOf){
 const refunds=state.cardPaidRefunds===undefined?[]:state.cardPaidRefunds,applications=state.cardCreditApplications===undefined?[]:state.cardCreditApplications;
 if(!Array.isArray(refunds)||!Array.isArray(applications)||refunds.length>10000||applications.length>10000)fail('Formato ou limite de estornos pagos inválido.');
 const purchases=new Map((state.cardPurchases||[]).map(p=>[p.id,p])),cards=new Map((state.cards||[]).map(c=>[c.id,c])),partsSeen=new Set(),expected=new Map(),flow=[];
 const checkEvent=(e,fields)=>{if(!object(e)||typeof e.id!=='string'||!e.id||ids.has(e.id)||Object.keys(e).some(k=>!fields.includes(k))||!validDate(e.date)||e.date>asOf||!money(e.amount))fail('Registro de estorno ou crédito inválido.');ids.add(e.id)};
 for(const e of refunds){
  checkEvent(e,['id','purchaseId','installmentNumber','mode','date','amount','account']);
  const p=purchases.get(e.purchaseId),c=cards.get(p?.cardId),part=p&&c&&effectivePurchaseInstallments(state,c,p)[e.installmentNumber-1],key=JSON.stringify([e.purchaseId,e.installmentNumber]);
  if(!Number.isInteger(e.installmentNumber)||!part||part.refunded||partsSeen.has(key)||e.amount!==part.amount||!['cash','credit'].includes(e.mode))fail('Parcela já estornada ou estorno inválido.');partsSeen.add(key);
  const payment=state.transactions.find(t=>t.cardInvoiceId===invoiceId(c.id,part.closingDate)&&t.status==='realized');
  if(!payment||e.date<payment.realizedDate)fail('O estorno exige fatura paga e data igual ou posterior ao pagamento.');
  if(e.mode==='cash'){
   if(!state.accounts.some(a=>a.id===e.account))fail('Conta do estorno não encontrada.');
   expected.set(refundTransactionId(e.id),{id:refundTransactionId(e.id),cardRefundId:e.id,type:'refund',amount:e.amount,date:e.date,realizedDate:e.date,status:'realized',account:e.account,goal:null,description:'Estorno de cartão',category:'Estorno de cartão'});
  }else{if(e.account!==undefined)fail('Crédito de fatura não possui conta de recebimento.');flow.push({cardId:c.id,date:e.date,amount:e.amount})}
 }
 for(const t of state.transactions){
  if(t.type!=='refund'&&t.cardRefundId===undefined)continue;
  const wanted=expected.get(t.id);if(!wanted||Object.keys(wanted).some(k=>t[k]!==wanted[k])||t.cardInvoiceId!==undefined||t.destinationAccount!=null||t.recurrenceId!==undefined||t.occurrenceIndex!==undefined||t.recurrenceException!==undefined)fail('Lançamento de estorno inconsistente.');expected.delete(t.id);
 }
 if(expected.size)fail('Estorno sem devolução na conta.');
 // Validate applications against gross invoices, never against an already net amount.
 const grossGroups=groups({...state,cardCreditApplications:[]}),applied=new Map();
 for(const a of applications){
  checkEvent(a,['id','cardId','invoiceId','amount','date']);const g=grossGroups.get(a.invoiceId);
  if(!g||g.card.id!==a.cardId||a.date<g.closingDate||g.purchases.some(p=>p.date>a.date||p.adjustmentDate&&p.adjustmentDate>a.date))fail('Crédito exige fatura fechada e data posterior às compras e ajustes.');
  const payment=state.transactions.find(t=>t.cardInvoiceId===g.id&&t.status==='realized');if(payment&&a.date>payment.realizedDate)fail('Crédito posterior ao pagamento da fatura.');
  applied.set(g.id,(applied.get(g.id)||0)+a.amount);if(applied.get(g.id)>g.amount)fail('Crédito excede o valor da fatura.');
  flow.push({cardId:a.cardId,date:a.date,amount:-a.amount});
 }
 const balances=new Map();for(const f of flow.sort((a,b)=>a.date.localeCompare(b.date)||b.amount-a.amount)){const n=(balances.get(f.cardId)||0)+f.amount;if(!Number.isSafeInteger(n)||n<0)fail('Crédito disponível insuficiente na data.');balances.set(f.cardId,n)}
}
export function refundPaidPurchase(state,event,{asOf=today()}={}){
 const next=checked(state,asOf);if(!object(event))fail('Estorno inválido.');
 const old=(next.cardPaidRefunds||[]).find(e=>e.id===event.id);
 if(old){if(Object.keys(old).length!==Object.keys(event).length||Object.keys(old).some(k=>old[k]!==event[k]))fail('Identificador de estorno já utilizado.');return next}
 next.cardPaidRefunds=[...(next.cardPaidRefunds||[]),structuredClone(event)];
 if(event.mode==='cash')next.transactions.push({id:refundTransactionId(event.id),cardRefundId:event.id,type:'refund',amount:event.amount,date:event.date,realizedDate:event.date,status:'realized',account:event.account,goal:null,description:'Estorno de cartão',category:'Estorno de cartão'});
 return complete(next,asOf);
}
export function applyCardCredit(state,event,{asOf=today()}={}){
 const next=checked(state,asOf);if(!object(event))fail('Aplicação de crédito inválida.');
 const old=(next.cardCreditApplications||[]).find(e=>e.id===event.id);
 if(old){if(Object.keys(old).length!==Object.keys(event).length||Object.keys(old).some(k=>old[k]!==event[k]))fail('Identificador de crédito já utilizado.');return next}
 if(next.transactions.some(t=>t.cardInvoiceId===event.invoiceId&&t.status==='realized'))fail('Fatura paga não pode receber crédito.');
 next.cardCreditApplications=[...(next.cardCreditApplications||[]),structuredClone(event)];synchronize(next);return complete(next,asOf);
}
