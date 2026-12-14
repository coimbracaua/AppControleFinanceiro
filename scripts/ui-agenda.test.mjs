import {test} from 'node:test';
import assert from 'node:assert/strict';
import {agendaHistory} from '../lib/agenda-view.js';

test('Pagamento sem vencimento exibe travessão e preserva a data de pagamento',()=>{
 const item={history:[{status:'realized',realizedDate:'2026-12-12',amount:1999}]};
 const html=agendaHistory(item,'subscription','2026-12-13');
 assert.match(html,/<td>—<\/td>/);
 assert.match(html,/Paga<\/span> em 12\/12\/2026/);
});

test('Pagamento com vencimento exibe as duas datas separadamente',()=>{
 const item={count:1,history:[{debtIndex:0,status:'realized',date:'2026-12-15',realizedDate:'2026-12-12',amount:1999}]};
 const html=agendaHistory(item,'debt','2026-12-13');
 assert.match(html,/<td>15\/12\/2026<\/td>/);
 assert.match(html,/Paga<\/span> em 12\/12\/2026/);
});

test('Pagamento sem realização informada fica por último e mostra travessão na situação',()=>{
 const item={history:[
  {status:'realized',date:'2026-12-13',amount:1500},
  {status:'realized',date:'2026-11-13',realizedDate:'2026-11-14',amount:1500}
 ]};
 const html=agendaHistory(item,'subscription','2026-12-14');
 const rows=html.split('<tbody>')[1].split('</tbody>')[0].split('</tr>');
 assert.ok(rows[0].includes('Paga</span> em 14/11/2026</td>'));
 assert.ok(rows[1].includes('Paga</span> em —</td>'));
});
