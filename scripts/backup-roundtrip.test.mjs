import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {backupText,readBackup,totals} from '../lib/finance-domain.js';

test('Backup restaura saldos e quantidades após limpeza do SQLite local',async t=>{
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('CREATE TABLE carteira (estado TEXT NOT NULL)');
 const save=data=>db.prepare('INSERT INTO carteira VALUES (?)').run(JSON.stringify(data));
 const read=()=>JSON.parse(db.prepare('SELECT estado FROM carteira').get().estado);
 const date='2025-01-01';
 save({schemaVersion:2,accounts:[{id:'a',name:'Conta',initial:10000}],goals:[{id:'g',name:'Meta',target:10000}],
  transactions:[{id:'r',description:'Reserva',category:'Outros',account:'a',goal:'g',type:'reserve',status:'realized',amount:3200,date,realizedDate:date}]});
 const check=s=>{
  const {total,saved,available}=totals(s);
  return [total,saved,available,s.transactions.length,s.accounts.length,s.goals.length];
 };
 const before=check(read()),file=new Blob([backupText(read())]);
 assert.deepEqual(before,[10000,3200,6800,1,1,1]);
 db.exec('DELETE FROM carteira');
 assert.equal(db.prepare('SELECT * FROM carteira').get(),undefined);
 save(await readBackup(file,1));
 assert.deepEqual(check(read()),before);
});
