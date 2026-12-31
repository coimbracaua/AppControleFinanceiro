import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const html=await readFile(new URL('../app.html',import.meta.url),'utf8');
const ui=await readFile(new URL('../lib/ui-accessibility.js',import.meta.url),'utf8');
const pwa=await readFile(new URL('./build-pwa.mjs',import.meta.url),'utf8');

test('o formulário prioriza campo editável sem mudar o foco dos outros diálogos',()=>{
 const form=html.slice(html.indexOf('function openForm(')).split('\n}')[0];
 assert.match(form,/input:enabled:not\(\[type=hidden\], \[readonly\]\)/);
 assert.match(form,/setAttribute\('autofocus'.*?showDialog\(modal\).*?first\?\.focus\(\)/s);
 assert.ok(html.includes("showDialog($('#confirmDialog'),'#confirmNo')"));
 assert.ok(html.includes("showDialog($('#spreadsheetDialog'),'#closeSheet')"));
});

test('campos obrigatórios vazios apontam para o alerta do formulário',()=>{
 assert.match(html,/<div id="formError" role="alert"/);
 assert.match(html,/addEventListener\('invalid',[\s\S]*?valueMissing[\s\S]*?setAttribute\('aria-errormessage','formError'\)[\s\S]*?field\.focus\(\)/);
});

test('cada ação de ícone está ligada ao mecanismo de descrição dinâmica',()=>{
 for(const attr of ['data-edit-goal','data-delete-goal','data-edit-account','data-delete-account','id="closeModal"','id="closeSheet"']){
  const button=[...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].find(([tag])=>tag.includes(attr));
  assert.ok(button,attr);
  assert.match(button[0],/aria-label="[^"]+"[^>]*>.[^<]*<span class="touch-label">/u);
 }
 for(const attr of ['data-realize-tx','data-edit-tx','data-copy-tx','data-delete-tx']){
  const button=[...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].find(([tag])=>tag.includes(attr));
  assert.ok(button,attr);
  assert.match(button[0],/aria-label="[^"]+"/);
  assert.match(button[0],/data-tooltip="[^"]+"/);
  assert.match(button[0],/txActionIcon\(/);
  assert.doesNotMatch(button[0],/touch-label/);
 }
 assert.ok(ui.includes("const triggers = 'button[aria-label]'"));
 assert.ok(ui.includes("if (button?.querySelector('.touch-label')) show(button)"));
 assert.ok(ui.includes("button.setAttribute('aria-describedby'"));
});

test('botões de ícone têm rótulo acessível mesmo sem a legenda de toque',()=>{
 let count=0;
 for(const [,attrs,body] of (html+pwa).matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)){
  const label=body.replace(/<span class="touch-label">.*?<\/span>/g,'').replace(/<[^>]+>/g,'').trim();
  if((!label&&!body.includes('<svg'))||/[\p{L}\p{N}]/u.test(label))continue;
  assert.match(attrs,/\baria-label="[^"]*\p{L}[^"]*"/u,body);
  count++;
 }
 assert.ok(count>=8);
});

test('cada diálogo referencia o próprio título por aria-labelledby',()=>{
 const dialogs=[...html.matchAll(/<dialog\b([^>]*)>([\s\S]*?)<\/dialog>/g)];
 assert.equal(dialogs.length,3);
 for(const [,attrs,body] of dialogs){
  const id=attrs.match(/aria-labelledby="([^"]+)"/)?.[1];
  assert.ok(id);
  assert.ok(body.includes('<h2 id="'+id+'">'));
 }
});

test('tooltip associa e remove aria-describedby e ignora a navegação inferior',()=>{
 assert.match(ui,/tip\.setAttribute\('role', 'tooltip'\)/);
 assert.match(ui,/button\.setAttribute\('aria-describedby', .*tip\.id/);
 assert.match(ui,/anchor\.removeAttribute\('aria-describedby'\)/);
 assert.doesNotMatch(html.match(/<nav class="bottom-nav"[\s\S]*?<\/nav>/)[0],/touch-label/);
 assert.doesNotMatch(ui,/const triggers = .*bottom-nav/);
});
