const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=x=>x?esc(x.split('-').reverse().join('/')):'—';
const money=x=>(x/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

export function agendaHistory(item,kind,asOf){
 const debt=kind==='debt';
 const pending=item.history.filter(t=>t.status==='planned').sort((a,b)=>a.date.localeCompare(b.date));
 const paid=item.history.filter(t=>t.status==='realized').sort((a,b)=>(b.realizedDate||'').localeCompare(a.realizedDate||''));
 const next=pending.find(t=>t.date>=asOf);
 const priority=pending.filter(t=>t.date<asOf||t===next);
 const later=pending.slice(priority.length);
 function group(key,title,rows,open=false){
  if(!rows.length)return '';
  const body=rows.map(t=>{
   const done=t.status==='realized',late=!done&&t.date<asOf;
   const status=done?'Paga':late?'Vencida':t===next?'Próxima':'Prevista';
   const badge='<span class="agenda-status '+(done?'paid':late?'overdue':'planned')+'">'+status+'</span>';
   const action=done?'Pagamento preservado':'<button class="text" data-pay-'+kind+'="'+esc(t.id)+'">Registrar pagamento</button>';
   return '<tr>'+(debt?'<td>'+(t.debtIndex+1)+'/'+item.count+'</td>':'')+'<td>'+date(t.date)+'</td><td>'+money(t.amount)+'</td><td>'+badge+(done?' em '+date(t.realizedDate):'')+'</td><td>'+action+'</td></tr>';
  }).join('');
  return '<details data-history="'+key+'"'+(open?' open':'')+'><summary>'+title+' · '+rows.length+'</summary><div class="table-wrap"><table><thead><tr>'+(debt?'<th>Parcela</th>':'')+'<th>Vencimento</th><th>Valor</th><th>Situação</th><th>Ação</th></tr></thead><tbody>'+body+'</tbody></table></div></details>';
 }
 return group('priority','Vencimentos prioritários',priority,true)+group('later','Outros vencimentos',later)+group('paid','Pagamentos registrados',paid);
}
