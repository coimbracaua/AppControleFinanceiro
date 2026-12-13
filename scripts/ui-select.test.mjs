import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=file=>readFile(new URL('../'+file,import.meta.url),'utf8');
const [html,ui,selects]=await Promise.all(['app.html','lib/ui-accessibility.js','lib/ui-select.js'].map(read));
test('seletores estáticos e dinâmicos usam a mesma inicialização',()=>{
 assert.ok(html.includes('id="sheetDefaultAccount"'));
 assert.match(ui,/installSelects\(\)/);
 assert.match(selects,/querySelectorAll\('select'\)\.forEach\(sync\)/);
 assert.match(selects,/MutationObserver\(refresh\)/);
 assert.doesNotMatch(html,/<select[^>]*\bmultiple\b/);
 assert.match(selects,/new Event\('change',\{bubbles:true\}\)/);
});
test('estilo comum mantém os checkboxes nativos e a marca em SVG',()=>{
 assert.match(html,/input\[type=checkbox\]\{appearance:none/);
 assert.match(html,/input\[type=checkbox\]:checked::after\{[^}]+image\/svg/);
 assert.match(html,/label:has\(>input\[type=checkbox\]\)[^}]+min-height:44px/);
});
test('dicas usam uma classe e respeitam movimento reduzido',()=>{
 assert.match(ui,/tip.className = 'ui-tooltip'/);
 assert.match(html,/prefers-reduced-motion:reduce\)\{\.ui-tooltip\{transition:none/);
 assert.doesNotMatch(html,/<[^>]+ title="/);
});
test('fórmula das reservas aparece uma vez em Ajustes',()=>{
 assert.match(html,/id="info-goals".*?meses de calendário/);
 assert.equal(html.split('Aporte mensal necessário =').length,2);
});
