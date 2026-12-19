import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {openLedger} from '../lib/db.mjs';
import {LedgerSourceError,persist,readLedgerCursor} from '../lib/ledger.mjs';
import {readStatement} from '../lib/statement.mjs';

const tx=(transaction_id,amount)=>({transaction_id,amount,date:'2026-12-06',name:'Test shop',iso_currency_code:'USD',pending:false});
const batch=(cursor,transaction_id,amount)=>({cursor,changes:[{kind:'added',tx:tx(transaction_id,amount)}]});
const snapshot=async db=>[
 (await db.query('select * from ledger_cursor order by item')).rows,
 (await db.query('select id,cents from ledger_tx order by id')).rows
];
async function fresh(testBody){
 const db=await openLedger(undefined,{seedFixtures:false});
 try{await testBody(db);}finally{await db.close();}
}
test('the first source owns the ledger; second source leaves rows and cursor untouched',()=>fresh(async db=>{
 assert.equal(await readLedgerCursor(db,'source-a'),'');
 await persist(db,'source-a','',{cursor:'first',changes:[]});
 await persist(db,'source-a','first',batch('second','row-a',4));
 const before=await snapshot(db);
 await assert.rejects(readLedgerCursor(db,'source-b'),LedgerSourceError);
 await assert.rejects(persist(db,'source-b','',batch('other','row-b',7)),LedgerSourceError);
 await assert.rejects(db.query("insert into ledger_cursor values ('bypass','other')"),/unique/);
 assert.deepEqual(await snapshot(db),before);
 assert.equal((await readStatement(db,'2026-12',{checkSource:true})).outflow,400);
}));
test('one legacy cursor permits only that source and initializes the invariant',()=>fresh(async db=>{
 await db.query("insert into ledger_cursor values ('old','legacy-cursor')");
 await db.query("insert into ledger_tx values ('old-row','2026-12-05','Legacy row',200,'USD','Food',false)");
 const before=await snapshot(db);
 await assert.rejects(persist(db,'other','',batch('other','row-b',7)),LedgerSourceError);
 assert.deepEqual(await snapshot(db),before);
 await persist(db,'old','legacy-cursor',batch('continued','row-a',4));
 assert.equal((await readStatement(db,'2026-12',{checkSource:true})).outflow,600);
}));
test('ambiguous legacy state fails closed without migrating or showing totals',()=>fresh(async db=>{
 await db.query("insert into ledger_tx values ('orphan','2026-12-05','Legacy row',200,'USD','Food',false)");
 for(const mult of [false,true]){
  if(mult) await db.query("insert into ledger_cursor values ('one','first'),('two','second')");
  const before=await snapshot(db);
  await assert.rejects(readLedgerCursor(db,'one'),LedgerSourceError);
  await assert.rejects(persist(db,'one','',batch('third','row-a',4)),LedgerSourceError);
  await assert.rejects(readStatement(db,'2026-12',{checkSource:true}),LedgerSourceError);
  assert.deepEqual(await snapshot(db),before);
 }
}));
const native=process.env.LEDGER_TEST_DATABASE_URL;
test('concurrent first imports by different items cannot mix rows (native PostgreSQL)',{skip:!native},async()=>{
 const schema='test_source_'+randomUUID().replaceAll('-','');
 const admin=new pg.Pool({connectionString:native});
 let db;
 try{
  await admin.query('create schema '+schema);
  const url=new URL(native);
  url.searchParams.set('options','-c search_path='+schema);
  db=await openLedger(url.href);
  const results=await Promise.allSettled([
   persist(db,'source-a','',batch('cursor-a','row-a',4)),
   persist(db,'source-b','',batch('cursor-b','row-b',7))
  ]);
  const winner=results.findIndex(r=>r.status==='fulfilled');
  assert.ok(winner>=0);
  const loser=results[1-winner];
  assert.equal(loser.status,'rejected');
  assert.ok(loser.reason instanceof LedgerSourceError);
  const suffix=winner===0?'a':'b';
  assert.deepEqual(await snapshot(db),[[{item:'source-'+suffix,cursor:'cursor-'+suffix}],[{id:'row-'+suffix,cents:winner===0?400:700}]]);
 } finally {
  try{await db?.close(); await admin.query('drop schema if exists '+schema+' cascade');}
  finally{await admin.end();}
 }
});
