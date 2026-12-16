import {randomUUID} from 'node:crypto';

// O contexto expira ao fim da transação, inclusive no pool do Neon.
export function memberStore(db,person){
 const query=async(sql,args)=>{
  try{
   const [,rows]=await db.transaction([
    db.query("select set_config('bolso.person',$1,true)",[person]),
    db.query(sql,[person,...args])
   ]);
   return rows[0];
  }catch{throw Object.assign(Error('Armazenamento indisponível.'),{name:'NeonStorageError'})}
 };
 return {
  read:path=>query('select value,version as etag from bolso.files where person=$1 and path=$2',[path]),
  async write(path,value,etag){
   const args=[path,JSON.stringify(value),randomUUID()];
   const saved=etag
    ?await query('update bolso.files set value=$3::jsonb,version=$4 where person=$1 and path=$2 and version=$5 returning version',[...args,etag])
    :await query('insert into bolso.files(person,path,value,version) values($1,$2,$3::jsonb,$4) on conflict do nothing returning version',args);
   if(!saved)throw Object.assign(Error(),{name:'MemberConflict'});
   return {etag:saved.version};
  },
  conflict:e=>e.name==='MemberConflict'
 };
}
