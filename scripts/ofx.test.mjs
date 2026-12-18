import {saveCard,savePurchase,payInvoice} from '../lib/finance-cards.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseOFX,ofxPreview,applyOFX} from '../lib/ofx.js';
import {validate,totals} from '../lib/finance-domain.js';
import {prepareImport} from '../lib/spreadsheet.js';
const asOf='2026-12-08',o={asOf},base=()=>({schemaVersion:2,accounts:[{id:'a',name:'Conta sintética',initial:100000}],goals:[],transactions:[]});
const wrap=body=>'<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKTRANLIST>'+body+'</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>';
const block=(id='fit-1',amount='-12.34',date='20261207120000[-3:BRT]')=>'<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>'+date+'<TRNAMT>'+amount+'<FITID>'+id+'<NAME>Loja &amp; Cia</STMTTRN>';
const ids=()=>{let i=0;return ()=>`new-${++i}`};
test('OFX reads safe SGML and XML bank statements without storing banking identifiers',()=>{const rows=parseOFX(wrap(block()),o);assert.deepEqual(rows,[{externalId:'fit-1',date:'2026-12-07',amount:-1234,description:'Loja & Cia'}]);assert.equal(parseOFX(wrap(block().replace('<CURDEF>BRL','<CURDEF>BRL</CURDEF>')),o).length,1);assert.equal(parseOFX(wrap(block()+block()),o).length,1)});
test('OFX rejects entities, currencies, multiple accounts/cards, invalid dates and precise cents',()=>{for(const text of ['<!DOCTYPE x>'+wrap(block()),wrap(block()).replace('BRL','USD'),wrap(block())+wrap(block()),wrap(block())+'<CCSTMTRS>',wrap(block('id','1.001')),wrap(block('id','0')),wrap(block('id','1','20260230')),wrap(block('id','1','20261209')),wrap(block()+block('fit-1','-1'))])assert.throws(()=>parseOFX(text,o))});
test('OFX preview is nonmutating and import idempotence is account+FITID with divergence blocked',()=>{const s=base(),rows=parseOFX(wrap(block()),o),old=structuredClone(s);assert.equal(ofxPreview(s,rows,'a',o)[0].duplicate,false);assert.deepEqual(s,old);const n=applyOFX(s,rows,'a',[{action:'new'}],{...o,createId:ids()});assert.equal(totals(n,o).total,98766);assert.equal(ofxPreview(n,rows,'a',o)[0].duplicate,true);assert.throws(()=>applyOFX(n,rows,'a',[{action:'new'}],o));assert.throws(()=>ofxPreview(n,[{...rows[0],amount:-1}],'a',o));validate(JSON.parse(JSON.stringify(n)),o)});
test('explicit reconciliation realizes one generic planned transaction, never duplicates it',()=>{const s=base();s.transactions=[{id:'new',type:'expense',amount:1234,date:'2026-12-08',status:'planned',realizedDate:null,account:'a',description:'Loja',category:'Compras',goal:null}];const rows=parseOFX(wrap(block()),o);assert.equal(ofxPreview(s,rows,'a',o)[0].candidates[0].id,'new');const n=applyOFX(s,rows,'a',[{action:'match',transactionId:'new'}],{...o,createId:ids()});assert.equal(n.transactions.length,1);assert.equal(n.transactions[0].realizedDate,'2026-12-07');assert.equal(n.transactions[0].date,'2026-12-08');assert.equal(s.transactions[0].status,'planned')});
test('ignoring all rows does not alter money and candidate reuse is blocked',()=>{const s=base();const rows=parseOFX(wrap(block()+block('two')),o);assert.equal(applyOFX(s,rows,'a',rows.map(()=>({action:'skip'})),o).transactions.length,0);assert.throws(()=>applyOFX(s,rows,'a',[],o));assert.throws(()=>ofxPreview(s,rows,'missing',o));});
test('spreadsheet preview warns same amount/date despite different descriptions',()=>{const s=base();s.transactions=[{id:'t',account:'a',type:'expense',amount:1234,date:'2026-12-07',status:'realized',realizedDate:'2026-12-07',description:'different',category:'Other',goal:null}];const r=prepareImport({state:s,rows:[['2026-12-07','Loja','-12.34']],mapping:{date:0,description:1,amount:2},defaultAccount:'Conta sintética',asOf,createId:ids()});assert.equal(r.potentialDuplicates.length,1);assert.equal(r.duplicates,0)});

test('linked planned invoices are not payable through OFX and realized invoices reconcile unchanged',()=>{
 let s=saveCard(base(),{id:'c',name:'Card',account:'a',limit:50000,closingDay:5,dueDay:15},o);
 s=savePurchase(s,{id:'p',cardId:'c',description:'P',category:'Compras',amount:1234,date:'2026-12-01',installments:1},o);
 const rows=parseOFX(wrap(block()),o);assert.equal(ofxPreview(s,rows,'a',o)[0].candidates.length,0);
 s=payInvoice(s,s.transactions[0].id,'2026-12-07',o);const original=structuredClone(s.transactions);
 const n=applyOFX(s,rows,'a',[{action:'match',transactionId:s.transactions[0].id}],{...o,createId:ids()});
 assert.deepEqual(n.transactions,original);assert.equal(n.reconciliations.length,1);
});
test('one transaction cannot reconcile two lines and one FITID may exist on distinct accounts',()=>{
 const rows=parseOFX(wrap(block()+block('two')),o),s=base();
 s.transactions=[{id:'t',type:'expense',amount:1234,date:'2026-12-07',status:'realized',realizedDate:'2026-12-07',account:'a',description:'T',category:'Outros',goal:null}];
 assert.throws(()=>applyOFX(s,rows,'a',rows.map(()=>({action:'match',transactionId:'t'})),{...o,createId:ids()}));
 let n=applyOFX(s,rows.slice(0,1),'a',[{action:'match',transactionId:'t'}],{...o,createId:ids()});
 n.accounts.push({id:'b',name:'B',initial:10000});assert.equal(ofxPreview(n,rows.slice(0,1),'b',o)[0].duplicate,false);
});
test('fully closed XML tags and timestamps retain bank-posted calendar date',()=>{
 const xml='<OFX><STMTRS><CURDEF>BRL</CURDEF><BANKTRANLIST><STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261207235959[-3:BRT]</DTPOSTED><TRNAMT>1.01</TRNAMT><FITID>xml</FITID><MEMO>XML</MEMO></STMTTRN></BANKTRANLIST></STMTRS></OFX>';
 assert.deepEqual(parseOFX(xml,o),[{externalId:'xml',date:'2026-12-07',amount:101,description:'XML'}]);
});

test('OFX rejects truncated, nested, orphan and out-of-list transaction blocks',()=>{
 const good=wrap(block());
 for(const text of [wrap(block()+block('two').replace('</STMTTRN>','')),wrap(block().replace('</STMTTRN>',block('two')+'</STMTTRN>')),good.replace('</BANKTRANLIST>','</BANKTRANLIST>'+block('outside')),good.replace('</STMTRS>',''),good+'</STMTTRN>'])assert.throws(()=>parseOFX(text,o));
});

test('OFX converte centavos grandes exatos sem arredondar ou aceitar acima do teto',()=>{
 const rows=parseOFX(wrap(block('one','8723456789.12')+block('two','-10000000000.00')+block('three','+9999999999.99')),o);
 assert.deepEqual(rows.map(r=>r.amount),[872345678912,-1000000000000,999999999999]);
 for(const value of ['10000000000.01','-10000000000.01','8723456789.123','8.723.456.789,12','1e2','-0.00'])assert.throws(()=>parseOFX(wrap(block('invalid',value)),o),/Valor OFX/);
});
