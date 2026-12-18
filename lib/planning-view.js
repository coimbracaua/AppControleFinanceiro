import {emptyState} from './ui-empty.js';
import {projection,addDays} from './finance-planning.js';
import {today,transactionDate,normalizeState,validDate} from './finance-domain.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=value=>(value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const label=date=>date.split('-').reverse().join('/');
const months=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const kinds={income:'Receita',expense:'Despesa',reserve:'Aporte',withdraw:'Resgate',transfer:'Transferência',refund:'Estorno recebido'};
const situation=(t,asOf)=>t.status==='realized'?'Realizado':t.date<asOf?'Previsto · vencido':'Previsto';

function movements(list,asOf,accounts=[]){
 if(!list.length)return emptyState('planning','Nenhum lançamento neste período.');
 return '<div class="table-wrap"><table><thead><tr><th>Descrição</th><th>Data efetiva / prevista</th><th>Situação</th><th>Valor</th><th>Ação</th></tr></thead><tbody>'+list.map(t=>'<tr><td>'+esc(t.description)+'<br><small>'+(esc(kinds[t.type])+(t.type==='transfer'?' · '+esc(accounts.find(a=>a.id===t.account)?.name)+' → '+esc(accounts.find(a=>a.id===t.destinationAccount)?.name):''))+'</small></td><td>'+esc(label(transactionDate(t)))+'</td><td>'+situation(t,asOf)+'</td><td class="'+(t.type==='income'?'positive':t.type==='expense'?'negative':'')+'">'+money(t.amount)+'</td><td><button class="text" data-edit-tx="'+esc(t.id)+'" aria-label="Editar '+esc(t.description)+'">Editar</button></td></tr>').join('')+'</tbody></table></div>';
}

function chart(days){
 const values=days.flatMap(d=>[d.total,d.available]),min=Math.min(0,...values),max=Math.max(1,...values),span=max-min;
 const points=key=>days.map((d,i)=>`${20+i/Math.max(1,days.length-1)*660},${170-(d[key]-min)/span*145}`).join(' ');
 const zero=170-(0-min)/span*145;
 return '<svg class="planning-chart" viewBox="0 0 700 200" role="img" aria-label="Projeção diária do saldo total e disponível. Valores exatos na tabela abaixo."><line x1="20" y1="'+zero+'" x2="680" y2="'+zero+'" stroke="currentColor" opacity=".2"/><polyline points="'+points('total')+'" fill="none" stroke="#197554" stroke-width="3"/><polyline points="'+points('available')+'" fill="none" stroke="#9c5724" stroke-width="3" stroke-dasharray="6 4"/></svg><div class="projection-dates"><span>'+label(days[0].date)+'</span><span>'+label(days.at(-1).date)+'</span></div>';
}

export function renderPlanning({state,date,mode='month',horizon=30,asOf=today()}){
 if(!validDate(asOf)||!validDate(date))throw Error('Data de planejamento inválida.');
 if(!['month','week','day'].includes(mode)||![30,60,90,365].includes(horizon))throw Error('Visualização de planejamento inválida.');
 const normalized=normalizeState(state,{asOf}),plan=projection(normalized,{asOf,days:horizon});
 const byDate=new Map(),projected=new Map(plan.days.map(d=>[d.date,d]));
 for(const t of normalized.transactions){const key=transactionDate(t);if(!byDate.has(key))byDate.set(key,[]);byDate.get(key).push(t)}
 let start=date,count=1,offset=0;
 if(mode==='month'){
  start=date.slice(0,7)+'-01';
  const current=new Date(start+'T00:00:00Z');
  const last=new Date(current);last.setUTCMonth(last.getUTCMonth()+1,0);count=last.getUTCDate();
  offset=current.getUTCDay();
 }else if(mode==='week'){
  const selected=new Date(date+'T00:00:00Z'),minimum=Date.parse('0000-01-01T00:00:00Z'),maximum=Date.parse('9999-12-31T00:00:00Z');
  const beginning=selected.getTime()-selected.getUTCDay()*86400000;
  const bounded=Math.max(minimum,beginning);start=new Date(bounded).toISOString().slice(0,10);
  offset=Math.round((bounded-beginning)/86400000);count=Math.min(7-offset,Math.floor((maximum-bounded)/86400000)+1);
 }
 const cells=Array.from({length:count},(_,i)=>{
  const key=addDays(start,i),entries=byDate.get(key)||[],balance=projected.get(key);
  const day=Number(key.slice(-2)),prefix='planning-detail-'+key;
  const descriptions=[];
  const accessible=(suffix)=>{const id=prefix+'-'+suffix;descriptions.push(id);return id};
  const number=entries.length?'<span class="planning-count" aria-hidden="true">'+entries.length+' lanç.</span><span id="'+accessible('count')+'" class="sr-only">'+entries.length+(entries.length===1?' lançamento':' lançamentos')+'</span>':'';
  const summary=[['income','Receitas'],['expense','Despesas'],['reserve','Aportes'],['withdraw','Resgates'],['transfer','Transferências'],['refund','Estornos recebidos']].map(([kind,title])=>{
   const subset=entries.filter(t=>t.type===kind),actual=subset.filter(t=>t.status==='realized').length,planned=subset.length-actual;
   return subset.length?'<small id="'+accessible(kind)+'" class="planning-'+kind+'" aria-hidden="true">'+title+': '+actual+' realizadas · '+planned+' previstas</small>':'';
  }).join('');
  const groups=[['income','refund'],['expense'],['reserve','withdraw','transfer']].filter(group=>entries.some(t=>group.includes(t.type)));
  const markers=groups.map(group=>'<i class="planning-'+group[0]+'"></i>').join('');
  const dots=markers?'<span class="day-markers" aria-hidden="true">'+markers+'</span>':'';
  const spokenDate=' de '+months[Number(key.slice(5,7))-1]+' de '+key.slice(0,4);
  const available=balance?'<small id="'+accessible('available')+'" aria-hidden="true">Disponível projetado<br>'+money(balance.available)+'</small>':'';
  return '<button type="button" class="planning-day'+(key===date?' selected':'')+'" data-planning-date="'+key+'" aria-pressed="'+(key===date)+'"'+(descriptions.length?' aria-describedby="'+descriptions.join(' ')+'"':'')+'><strong>'+day+'<span class="sr-only">'+spokenDate+'</span>'+(key===asOf?' <span class="day-today">Hoje</span>':'')+'</strong>'+dots+number+summary+available+'</button>';
 }).join('');
 const weekdays=mode==='day'?'':'<div class="planning-weekdays" aria-hidden="true">'+['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(d=>'<span>'+d+'</span>').join('')+'</div>';
 const upcoming=normalized.transactions.filter(t=>t.status==='planned'&&t.date>=asOf&&t.date<=addDays(asOf,6)).sort((a,b)=>a.date.localeCompare(b.date));
 const controls='<div class="filters planning-controls"><label>Data selecionada<input id="planningDate" type="date" value="'+date+'"></label><label>Visualização<select id="planningMode">'+[['month','Mês'],['week','Semana'],['day','Dia']].map(([v,l])=>'<option value="'+v+'" '+(v===mode?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label>Projeção a partir de hoje<select id="planningHorizon">'+[30,60,90,365].map(n=>'<option value="'+n+'" '+(n===horizon?'selected':'')+'>'+n+' dias</option>').join('')+'</select></label></div>';
 const dayBalance=projected.get(date);
 const cards=[['Disponível realizado',plan.opening.available],['Saldo projetado ao final',plan.ending.total],['Disponível projetado ao final',plan.ending.available]].map(([title,value])=>'<div class="card"><h2 class="kpi-title">'+title+'</h2><div class="value kpi-value">'+money(value)+'</div></div>').join('');
 return '<section class="panel"><h2>Calendário financeiro</h2>'+controls+'<p class="help">Selecione um dia para consultar e editar seus compromissos. Projeção de '+label(asOf)+' a '+label(plan.ending.date)+'.</p>'+weekdays+'<div class="planning-calendar planning-'+mode+'">'+('<span class="planning-blank" aria-hidden="true"></span>'.repeat(offset))+cells+'</div>'+(mode==='day'?'':'<div class="day-key"><span class="planning-income">Entradas</span><span class="planning-expense">Despesas</span><span>Reservas e transferências</span></div>')+'</section>'+
 '<section class="panel"><h2>Movimentos de '+label(date)+'</h2><p class="help">'+(dayBalance?'Disponível projetado ao fim do dia: '+money(dayBalance.available):date<asOf?'Data passada: exibimos os movimentos, sem estimar saldo histórico.':'Esta data está fora do horizonte de projeção selecionado.')+'</p>'+movements(byDate.get(date)||[],asOf,normalized.accounts)+'</section>'+
 '<section class="cards">'+cards+'</section>'+(plan.firstNegative?'<div class="notice error" role="status">Primeiro fechamento diário com disponível projetado negativo em '+label(plan.firstNegative)+'. Revise os compromissos previstos.</div>':'')+
 '<section class="panel"><h2>Fluxo de caixa projetado</h2><p class="help">Partimos dos saldos realizados atuais. Pendências vencidas entram no primeiro dia da projeção, sem serem marcadas como realizadas. São estimativas com base nos registros cadastrados, não garantias de recebimento.</p><p class="help">Linha verde: saldo total · Linha tracejada: disponível após reservas.</p>'+chart(plan.days)+'<details><summary>Consultar valores de cada dia</summary><div class="table-wrap"><table><thead><tr><th>Data</th><th>Saldo projetado</th><th>Reservado projetado</th><th>Disponível projetado</th></tr></thead><tbody>'+plan.days.map(d=>'<tr><td>'+label(d.date)+'</td><td>'+money(d.total)+'</td><td>'+money(d.reserved)+'</td><td>'+money(d.available)+'</td></tr>').join('')+'</tbody></table></div></details></section>'+
 '<section class="panel"><h2>Pendências vencidas · '+plan.overdue.length+'</h2>'+movements(plan.overdue,asOf,normalized.accounts)+'</section><section class="panel"><h2>Vencimentos nos próximos 7 dias · '+upcoming.length+'</h2><p class="help">Inclui hoje. A realização precisa ser confirmada no lançamento.</p>'+movements(upcoming,asOf,normalized.accounts)+'</section>';
}
