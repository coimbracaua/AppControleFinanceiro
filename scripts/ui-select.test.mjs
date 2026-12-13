import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=file=>readFile(new URL('../'+file,import.meta.url),'utf8');
const [html,ui,selects]=await Promise.all(['app.html','lib/ui-accessibility.js','lib/ui-select.js'].map(read));
test('o gatilho controla o foco e a opção selecionada recebe uma marca',()=>{
 assert.ok(selects.includes("button.setAttribute('aria-activedescendant',row.id)"));
 assert.ok(selects.includes("button.removeAttribute('aria-activedescendant')"));
 assert.doesNotMatch(selects,/list\.focus\(/);
 assert.ok(selects.includes("row.append(icon('check'))"));
});
test('o quadro de desktop acompanha a altura do cabeçalho e respeita movimento reduzido',async()=>{
 const sidebar=await read('lib/ui-sidebar.js');
 assert.match(sidebar,/ResizeObserver\(measureHeader\)/);
 assert.match(html,/top:var\(--header-h\)/);
 assert.match(html,/scroll-padding-top:calc\(var\(--header-h/);
 assert.match(html,/prefers-reduced-motion:reduce[^}]+#sidebarToggle svg\{transition:none/);
});
test('blocos e datas compartilham ícones em conteúdo estático e dinâmico',async()=>{
 const details=await read('lib/ui-details.js'),dates=await read('lib/ui-dates.js');
 assert.ok(details.includes("document.querySelectorAll('details')"));
 assert.match(details,/MutationObserver/);
 assert.match(details,/reduced\.matches/);
 assert.match(html,/details::details-content\{transition:none/);
 assert.match(dates,/input\[type=month\],input\[type=date\]/);
 assert.ok(dates.includes("icon('planning')"));
});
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
