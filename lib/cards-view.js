import {emptyState} from './ui-empty.js';
import {cardSummary,bestPurchaseDate,invoiceDates} from './finance-cards.js';
import {today,validDate} from './finance-domain.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=value=>(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateLabel=value=>esc(String(value??'').split('-').reverse().join('/'));
const statuses={open:'Aberta',closed:'Fechada',overdue:'Vencida',paid:'Paga',cancelled:'Sem valor a pagar',credited:'Quitada com crédito'};
const reflectionKindLabels={need:'Necessidade',want:'Desejo',culture:'Cultura',unexpected:'Imprevisto'};

function purchasesTable(purchases,paid){
 const rows=purchases.map(p=>{
  const reflectBtn='<button type="button" class="text" data-reflect-purchase="'+esc(p.id)+'" aria-label="Reflexão de '+esc(p.description)+'">Reflexão</button>';
  const reflectTag=p.reflection?.kind?' <span class="tag">'+esc(reflectionKindLabels[p.reflection.kind]||'')+'</span>':'';
  const controls=p.refunded?'<td>Parcela estornada<br>'+reflectBtn+'</td>':paid?'<td>'+(p.settledCredit?'Quitada com crédito':p.paidRefund?'Estorno registrado · '+(p.paidRefund.mode==='cash'?'recebido em conta':'crédito na fatura'):'<button type="button" class="text" data-paid-refund="'+esc(p.id)+'" data-refund-part="'+p.installmentNumber+'">Estornar parcela paga</button>')+'<br>'+reflectBtn+'</td>':p.creditLocked?'<td>Fatura com crédito aplicado<br>'+reflectBtn+'</td>':'<td>'+(p.locked?'Compra com parcela paga ou ajuste':('<button type="button" class="text" data-edit-purchase="'+esc(p.id)+'" aria-label="Editar compra '+esc(p.description)+'">Editar</button><button type="button" class="text danger" data-delete-purchase="'+esc(p.id)+'" aria-label="Excluir compra '+esc(p.description)+'">Excluir</button>'))+reflectBtn+'<br>'+(p.installments>1?'<button type="button" class="text" data-adjust-purchase="'+esc(p.id)+'" data-adjust-part="'+p.installmentNumber+'" data-adjust-kind="anticipate">Antecipar parcela</button>':'')+'<button type="button" class="text danger" data-adjust-purchase="'+esc(p.id)+'" data-adjust-part="'+p.installmentNumber+'" data-adjust-kind="refund">Estornar parcela</button></td>';
  return '<tr data-purchase-id="'+esc(p.id)+'" data-part="'+p.installmentNumber+'"><td tabindex="-1">'+esc(p.description)+(p.installments>1?' · '+p.installmentNumber+'/'+p.installments:'')+reflectTag+(p.adjusted?'<br><small>Ajustada · vencimento original '+dateLabel(p.originalDueDate)+'</small>':'')+'</td><td>'+esc(p.category)+'</td><td>'+dateLabel(p.date)+'</td><td>'+money(p.amount)+'</td>'+controls+'</tr>';
 }).join('');
 return '<div class="table-wrap"><table><thead><tr><th>Compra</th><th>Categoria</th><th>Data</th><th>Valor da parcela</th>'+'<th>Ações</th>'+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
}
function adjustmentHistory(state,card){const purchases=new Map((state.cardPurchases||[]).filter(p=>p.cardId===card.id).map(p=>[p.id,p]));const events=(state.cardAdjustments||[]).filter(e=>purchases.has(e.purchaseId));return events.length?'<details class="card-invoice"><summary>Histórico de ajustes · '+events.length+'</summary><ol>'+events.map(e=>'<li>'+dateLabel(e.date)+' · '+(e.type==='refund'?'Estorno':'Antecipação')+' · '+esc(purchases.get(e.purchaseId).description)+' · parcela '+e.installmentNumber+(e.targetClosingDate?' · fechamento de destino '+dateLabel(e.targetClosingDate):'')+'</li>').join('')+'</ol></details>':''}

export function renderCards(state,{asOf=today()}={}){
 if(!validDate(asOf))throw Error('Data de referência inválida.');
 const cards=state.cards||[];
 const introduction='<div class="panelhead"><div><h2>Cartões e faturas</h2><p>Compras à vista e parceladas, com pagamento integral de cada fatura.</p></div><div class="actions"><button type="button" class="secondary" data-action="card">Novo cartão</button>'+(cards.length?'<button type="button" data-action="card-purchase">Nova compra</button>':'')+'</div></div><div class="notice">O valor total da compra compromete o limite; cada parcela entra na sua fatura prevista. Somente o pagamento desconta dinheiro da conta: a despesa não é contabilizada duas vezes. Compras no dia do fechamento entram na próxima fatura. O pagamento integral fica disponível após o fechamento.</div>';
 if(!cards.length)return introduction+'<section class="panel"><h3>Seu primeiro cartão</h3>'+emptyState('cards','Cadastre o limite, os dias de fechamento e vencimento e a conta usada para pagar. Não informe número do cartão, código de segurança ou senha.')+'</section>';
 return introduction+cards.map(card=>{
  const best=bestPurchaseDate(card,{asOf}),summary=cardSummary(state,card.id,{asOf}),account=state.accounts.find(a=>a.id===card.account);
  const metrics=[['Limite total',card.limit],['Limite comprometido',summary.used],['Limite disponível',summary.available],['Crédito para faturas',summary.creditBalance]].map(([title,value])=>'<div class="card"><h3 class="kpi-title">'+title+'</h3><div class="value kpi-value">'+money(value)+'</div></div>').join('');
  const current=invoiceDates(card,asOf).closingDate;
  const priority={overdue:0,closed:1,open:2};
  const rank=i=>priority[i.status]??3;
  const invoices=[...summary.invoices].sort((a,b)=>rank(a)-rank(b)||(rank(a)===3?b.dueDate.localeCompare(a.dueDate):a.dueDate.localeCompare(b.dueDate))).map(invoice=>{
   const expanded=rank(invoice)<2||(invoice.status==='open'&&invoice.closingDate===current);
   const paid=invoice.status==='paid',payment=state.transactions.find(t=>t.cardInvoiceId===invoice.id);
   return '<details class="card-invoice" data-invoice-id="'+esc(invoice.id)+'"'+(expanded?' open':'')+'><summary><strong>Fatura de '+dateLabel(invoice.dueDate)+'</strong><span class="invoice-status '+esc(invoice.status)+'">'+esc(statuses[invoice.status]||invoice.status)+'</span><strong>'+money(invoice.amount)+'</strong></summary><p class="help">Fechamento: '+dateLabel(invoice.closingDate)+' · Vencimento: '+dateLabel(invoice.dueDate)+(paid&&payment?.realizedDate?' · Paga em '+dateLabel(payment.realizedDate):'')+'</p>'+(invoice.creditApplied?'<p class="help">Compras: '+money(invoice.grossAmount)+' · Crédito aplicado: '+money(invoice.creditApplied)+'</p>':'')+purchasesTable(invoice.purchases.map(p=>invoice.status==='credited'?{...p,settledCredit:true}:p),paid||invoice.status==='credited')+(summary.creditBalance>0&&['closed','overdue'].includes(invoice.status)?'<button type="button" class="secondary" data-apply-credit="'+esc(invoice.id)+'" data-credit-card="'+esc(card.id)+'">Aplicar crédito disponível</button>':'')+(['closed','overdue'].includes(invoice.status)?'<div class="actions"><button type="button" data-pay-invoice="'+esc(invoice.id)+'">Pagar fatura integral · '+money(invoice.amount)+'</button></div>':'')+'</details>';
  }).join('');
  return '<section class="panel card-detail" data-card-id="'+esc(card.id)+'"><div class="panelhead"><div><h2>'+esc(card.name)+'</h2><p>Conta de pagamento: '+esc(account?.name)+' · Fecha dia '+esc(card.closingDay)+' · Vence dia '+esc(card.dueDay)+'</p></div><button type="button" class="text" data-edit-card="'+esc(card.id)+'" aria-label="Editar cartão '+esc(card.name)+'">Editar cartão</button></div><section class="cards card-metrics">'+metrics+'</section><p class="help">Próximo melhor dia de compra (estimado): '+dateLabel(best.date)+' · vencimento estimado: '+dateLabel(best.dueDate)+'. Pela regra cadastrada, compras no fechamento entram na próxima fatura. Confirme o fechamento com o emissor antes de comprar.</p><h3>Faturas e histórico</h3>'+(invoices||emptyState('cards','Nenhuma compra registrada neste cartão.'))+adjustmentHistory(state,card)+paidRefundHistory(state,card)+'</section>';
 }).join('');
}

function paidRefundHistory(state,card){
 const purchases=new Map((state.cardPurchases||[]).filter(p=>p.cardId===card.id).map(p=>[p.id,p]));
 const refunds=(state.cardPaidRefunds||[]).filter(e=>purchases.has(e.purchaseId)),applications=(state.cardCreditApplications||[]).filter(e=>e.cardId===card.id);
 if(!refunds.length&&!applications.length)return '';
 return '<details class="card-invoice"><summary>Estornos pagos e uso do crédito</summary><p class="help">Crédito permanece no cartão até você aplicá-lo em uma fatura fechada. Não aumenta o saldo da conta. Faturas com crédito aplicado ficam protegidas contra alterações nas compras.</p><ol>'+refunds.map(e=>'<li>'+dateLabel(e.date)+' · '+esc(purchases.get(e.purchaseId).description)+' · parcela '+e.installmentNumber+' · '+money(e.amount)+' · '+(e.mode==='credit'?'Crédito para faturas':'Recebido em '+esc(state.accounts.find(a=>a.id===e.account)?.name))+'</li>').join('')+applications.map(e=>'<li>'+dateLabel(e.date)+' · Crédito aplicado em fatura · '+money(e.amount)+'</li>').join('')+'</ol></details>';
}
