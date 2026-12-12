import {normalizeState,validate,today,validDate} from './finance-domain.js';
import {bankAmount,linked} from './finance-insights.js';
const fail=m=>{throw Error(m)};
function decode(v){return v.replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&apos;/gi,"'")}
function leaf(block,tag,required=true){const re=new RegExp('<'+tag+'\\s*>([^<]*)','gi'),values=[...block.matchAll(re)];if(values.length>1||required&&values.length!==1)fail('Campo OFX ausente ou repetido: '+tag);return values.length?decode(values[0][1].trim()):''}
function checkStructure(text){
 const stack=[],counts=new Map(),parents={OFX:null,STMTRS:'OFX',BANKTRANLIST:'STMTRS',STMTTRN:'BANKTRANLIST'};
 for(const m of text.matchAll(/<\/?(OFX|STMTRS|BANKTRANLIST|STMTTRN)\b[^>]*>/gi)){
  const name=m[1].toUpperCase(),close=m[0].startsWith('</');
  if(!/^<\/?[A-Z]+\s*>$/i.test(m[0]))fail('Estrutura OFX não suportada.');
  if(close){if(stack.pop()!==name)fail('Blocos OFX incompletos ou aninhados.');}
  else{if((stack.at(-1)||null)!==parents[name])fail('Movimento fora do bloco bancário ou bloco aninhado.');stack.push(name);counts.set(name,(counts.get(name)||0)+1);}
 }
 if(stack.length||['OFX','STMTRS','BANKTRANLIST'].some(k=>counts.get(k)!==1)||!counts.get('STMTTRN'))fail('Blocos OFX incompletos ou repetidos.');
}
export function parseOFX(text,{asOf=today()}={}){
 if(typeof text!=='string'||text.length>4000000||!/\<OFX(?:\s|>)/i.test(text)||/<!DOCTYPE|<!ENTITY/i.test(text))fail('OFX inválido ou tamanho excedido.');
 if(/<CCSTMTRS\b/i.test(text)||(text.match(/<STMTRS\s*>/gi)||[]).length!==1)fail('Use extrato OFX de uma única conta bancária; cartões e múltiplas contas não são suportados.');
 checkStructure(text);
 if(leaf(text,'CURDEF')!=='BRL')fail('Somente extratos em BRL são suportados.');
 const blocks=[...text.matchAll(/<STMTTRN\s*>([\s\S]*?)<\/STMTTRN\s*>/gi)];if(!blocks.length||blocks.length>10000)fail('Use OFX com 1 a 10000 movimentos.');
 const rows=[],seen=new Map();for(const [,b] of blocks){
  const raw=leaf(b,'DTPOSTED');if(!/^\d{8}(?:\d{6}(?:\.\d+)?(?:\[[^\]\r\n]{1,40}\])?)?$/.test(raw))fail('Data OFX inválida.');const date=raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6,8);if(!validDate(date)||date>asOf)fail('Extrato OFX deve conter datas válidas já realizadas.');
  const value=leaf(b,'TRNAMT');if(!/^[+-]?\d+(?:\.\d{1,2})?$/.test(value))fail('Valor OFX inválido.');const amount=Math.round(Number(value)*100);if(!Number.isSafeInteger(amount)||!amount||Math.abs(amount)>1e12)fail('Valor OFX fora do limite.');
  const externalId=leaf(b,'FITID'),name=leaf(b,'NAME',false),memo=leaf(b,'MEMO',false),description=(name||memo||'Movimento OFX').slice(0,150);
  if(!externalId||externalId.length>150)fail('Identificador FITID inválido.');
  const row={externalId,date,amount,description};if(seen.has(externalId)){const old=seen.get(externalId);if(old.amount!==amount||old.date!==date)fail('FITID repetido com valores ou datas diferentes.');continue}seen.set(externalId,row);rows.push(row);
 }
 return rows;
}
function validateRows(rows,asOf){if(!Array.isArray(rows)||!rows.length||rows.length>10000)fail('Linhas OFX inválidas.');const ids=new Set();for(const r of rows){if(!r||typeof r.externalId!=='string'||!r.externalId.trim()||r.externalId.length>150||ids.has(r.externalId)||!validDate(r.date)||r.date>asOf||!Number.isSafeInteger(r.amount)||!r.amount||Math.abs(r.amount)>1e12||typeof r.description!=='string'||!r.description.trim()||r.description.length>150)fail('Movimento OFX inválido.');ids.add(r.externalId)}}
export function ofxPreview(state,rows,account,{asOf=today()}={}){const n=normalizeState(state,{asOf});validate(n,{asOf});validateRows(rows,asOf);if(!n.accounts.some(a=>a.id===account))fail('Selecione uma conta cadastrada.');
 const reconciled=new Set((n.reconciliations||[]).filter(r=>r.account===account).map(r=>r.transactionId)),known=new Map((n.reconciliations||[]).filter(r=>r.source==='ofx'&&r.account===account).map(r=>[r.externalId,r])),amounts=new Map();
 for(const t of n.transactions){const amount=bankAmount(t,account);if(amount===null||reconciled.has(t.id)||t.status==='planned'&&linked(t))continue;if(!amounts.has(amount))amounts.set(amount,[]);amounts.get(amount).push(t)}
 return rows.map(r=>{
 const old=known.get(r.externalId);if(old&&(old.amount!==r.amount||old.date!==r.date))fail('FITID já conciliado com outro valor ou data.');
 const candidates=(amounts.get(r.amount)||[]).filter(t=>(t.status==='realized'?t.realizedDate===r.date:!linked(t)&&Math.abs(Date.parse(t.date)-Date.parse(r.date))<=7*86400000)).map(t=>({id:t.id,description:t.description,status:t.status,date:t.status==='realized'?t.realizedDate:t.date}));
 return {...r,duplicate:!!old,candidates};
 })}
export function applyOFX(state,rows,account,choices,{asOf=today(),createId=()=>crypto.randomUUID()}={}){const n=normalizeState(state,{asOf}),preview=ofxPreview(n,rows,account,{asOf});if(!Array.isArray(choices)||choices.length!==rows.length)fail('Confirme a ação de todas as linhas.');const used=new Set();n.reconciliations=n.reconciliations||[];
 for(let i=0;i<preview.length;i++){const r=preview[i],choice=choices[i];if(choice?.action==='skip')continue;if(r.duplicate)fail('Movimento já conciliado: mantenha ignorar.');let t;
 if(choice?.action==='new'){t={id:createId(),type:r.amount<0?'expense':'income',account,amount:Math.abs(r.amount),date:r.date,status:'realized',realizedDate:r.date,category:'Outros',description:r.description,goal:null};n.transactions.push(t)}
 else{if(choice?.action!=='match'||!r.candidates.some(c=>c.id===choice.transactionId)||used.has(choice.transactionId))fail('Conciliação selecionada inválida ou repetida.');t=n.transactions.find(t=>t.id===choice.transactionId);if(t.status==='planned'){t.status='realized';t.realizedDate=r.date}}
 used.add(t.id);n.reconciliations.push({id:createId(),transactionId:t.id,account,source:'ofx',externalId:r.externalId,amount:r.amount,date:r.date,confirmedAt:asOf});
 }
 validate(n,{asOf});return n;
}
