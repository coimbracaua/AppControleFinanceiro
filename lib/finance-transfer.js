import {createHash} from 'node:crypto';
import {validate,totals} from './finance-domain.js';

const PATH='finance/owner.json';
const SNAPSHOT='bolso-finance-snapshot-v1';
const PLAN='bolso-finance-transfer-v1';
export class FinanceTransferError extends Error {}

// Only JSON values are accepted: never silently discard undefined or convert dates.
function canonical(value,ancestors=new Set()){
 if(value===null||typeof value==='string'||typeof value==='boolean')return JSON.stringify(value);
 if(typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
 if(typeof value!=='object'||ancestors.has(value))throw new FinanceTransferError('Snapshot deve conter somente JSON válido.');
 if(!Array.isArray(value)&&![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw new FinanceTransferError('Snapshot deve conter somente JSON válido.');
 ancestors.add(value);
 const result=Array.isArray(value)
  ?'['+Array.from(value,item=>canonical(item,ancestors)).join(',')+']'
  :'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key],ancestors)).join(',')+'}';
 ancestors.delete(value);
 return result;
}
const hash=value=>createHash('sha256').update(canonical(value)).digest('hex');
const revision=value=>{
 if(!Number.isSafeInteger(value)||value<0)throw new FinanceTransferError('Revisão financeira inválida.');
 return value;
};
function summary(data){
 const counts={accounts:data?.accounts.length??0,goals:data?.goals.length??0,transactions:data?.transactions.length??0};
 const amounts={initial:0,income:0,expense:0,reserve:0,withdraw:0,transfer:0,refund:0};
 if(data){
  for(const account of data.accounts)amounts.initial+=account.initial;
  for(const transaction of data.transactions)amounts[transaction.type]+=transaction.amount;
 }
 const calculated=data?totals(data):{total:0,saved:0,available:0,projected:0,projectedReserved:0,projectedAvailable:0};
 return {counts,amounts,total:calculated.total,reserved:calculated.saved,available:calculated.available,projected:calculated.projected,projectedReserved:calculated.projectedReserved,projectedAvailable:calculated.projectedAvailable};
}

// Reads only the financial document. Authentication records and connection
// configuration are deliberately outside this API and must never be attached.
export function createFinanceSnapshot(document){
 let data=null,etag=null,version=0;
 if(document!==null){
  if(!document||typeof document.etag!=='string'||!document.etag||!document.value)throw new FinanceTransferError('Documento financeiro inválido.');
  version=revision(document.value.revision);etag=document.etag;
  data=JSON.parse(canonical(document.value.data));
  try{validate(data)}catch{throw new FinanceTransferError('Dados financeiros inválidos; corrija a origem sem normalização automática.')}
 }
 const result={format:SNAPSHOT,exists:document!==null,revision:version,etag,data,digest:hash(data),summary:summary(data)};
 return {...result,fingerprint:hash(result)};
}
function assertSnapshot(snapshot){
 if(!snapshot||snapshot.format!==SNAPSHOT)throw new FinanceTransferError('Formato de snapshot inválido.');
 const rebuilt=createFinanceSnapshot(snapshot.exists?{value:{data:snapshot.data,revision:snapshot.revision},etag:snapshot.etag}:null);
 if(canonical(snapshot)!==canonical(rebuilt))throw new FinanceTransferError('Snapshot alterado ou inconsistente.');
 return rebuilt;
}
function planFor(source,target){
 if(!source.exists)throw new FinanceTransferError('Origem financeira inexistente.');
 // Advance beyond BOTH histories, so a stale tab from the source cannot match
 // the destination revision after cutover (ABA). Never reset revisions to 1.
 const nextRevision=Math.max(source.revision,target.revision)+1;
 revision(nextRevision);
 const plan={format:PLAN,source,target,nextRevision};
 return {...plan,fingerprint:hash(plan)};
}
async function readSnapshot(store){
 let document;
 try{document=await store.read(PATH)}catch{throw new FinanceTransferError('Não foi possível ler o armazenamento financeiro.')}
 return createFinanceSnapshot(document);
}

export async function createTransferPlan({source,target}){
 if(source===target)throw new FinanceTransferError('Origem e destino devem ser armazenamentos distintos.');
 const [from,to]=await Promise.all([readSnapshot(source),readSnapshot(target)]);
 return planFor(from,to);
}

// There is no distributed transaction between Blob and Neon. The caller must
// freeze ALL writers on both stores before planning/executing, keep that freeze
// through readback and cutover, and retain both snapshots privately. This flag
// acknowledges the procedure; it is not proof of quiescence or an access check.
// Never auto-fallback or delete the source, including after partial failure.
export async function executeTransferPlan({source,target,plan,maintenanceConfirmed=false}){
 if(maintenanceConfirmed!==true)throw new FinanceTransferError('Confirme a manutenção e o bloqueio externo de gravações nos dois armazenamentos.');
 if(source===target)throw new FinanceTransferError('Origem e destino devem ser armazenamentos distintos.');
 if(!plan||plan.format!==PLAN)throw new FinanceTransferError('Plano de transferência inválido.');
 const from=assertSnapshot(plan.source),to=assertSnapshot(plan.target);
 const expected=planFor(from,to);
 if(canonical(plan)!==canonical(expected))throw new FinanceTransferError('Plano alterado ou inconsistente.');
 const [currentSource,currentTarget]=await Promise.all([readSnapshot(source),readSnapshot(target)]);
 if(currentSource.fingerprint!==from.fingerprint||currentTarget.fingerprint!==to.fingerprint)throw new FinanceTransferError('Plano desatualizado. Refaça o planejamento antes de gravar.');
 const value={data:JSON.parse(canonical(from.data)),revision:expected.nextRevision};
 // Neon offers a transfer-specific CAS allowing a deliberate revision jump;
 // normal interactive writes still require exactly expected revision + 1.
 const write=typeof target.writeTransfer==='function'?target.writeTransfer:target.write;
 try{await write.call(target,PATH,value,to.etag)}catch{
  // A transport error may follow a committed write; never claim rollback here.
  throw new FinanceTransferError('Transferência não confirmada. O destino pode ter sido atualizado; confira os snapshots antes de tentar novamente.');
 }
 let stored,sourceAfter;
 try{[stored,sourceAfter]=await Promise.all([readSnapshot(target),readSnapshot(source)])}catch{
  throw new FinanceTransferError('Falha de verificação após gravação. O destino pode ter sido atualizado; mantenha a manutenção.');
 }
 if(stored.revision!==expected.nextRevision||stored.digest!==from.digest||sourceAfter.fingerprint!==from.fingerprint)throw new FinanceTransferError('Verificação divergente após gravação. Mantenha a manutenção e confira os snapshots.');
 return {verified:true,source:from,targetBefore:to,targetAfter:stored};
}
