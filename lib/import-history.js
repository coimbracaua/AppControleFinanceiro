import {createHash} from 'node:crypto';
import {normalizeState} from './finance-domain.js';

const key='finance/import.json';
// Neon JSONB pode reordenar as propriedades.
function digest(data){
 const json=JSON.stringify(data,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 return createHash('sha256').update(json).digest('hex');
}
export function metadata(snapshot){
 if(!snapshot)return {};
 const {revision,date}=snapshot;
 return {importSnapshot:{revision,date}};
}
export async function history(store,current){
 const record=await store.read(key);
 const {active=null,pending}=record?.value||{};
 // Uma escrita financeira interrompida não substitui a última cópia válida.
 const confirmed=pending?.revision===current.revision&&pending.operations[digest(current.data)];
 const snapshot=confirmed==='undo'?null:confirmed==='save'?pending.snapshot:active;
 return {snapshot,async prepare(operation,data){
  const revision=current.revision;
  let next=snapshot;
  if(operation==='save')next={revision,date:new Date().toISOString(),data:normalizeState(current.data)};
  if(operation==='undo')next=null;
  if(operation||confirmed){
   const value={active:snapshot};
   if(operation){
    // Duas abas podem preparar resultados diferentes antes do CAS financeiro.
    const prior=pending?.revision===revision+1?pending:null;
    const operations={...prior?.operations,[digest(data)]:operation};
    value.pending={revision:revision+1,operations,snapshot:operation==='save'?next:prior?.snapshot};
   }
   await store.write(key,value,record?.etag||null);
  }
  return metadata(next);
 }};
}
