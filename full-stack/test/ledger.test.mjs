import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openLedger} from '../lib/db.mjs';
import {summarize, persist, normalize} from '../lib/ledger.mjs';
import {collect,makeSandbox} from '../lib/plaid.mjs';
const tx={transaction_id:'t1',date:'2026-12-08',name:'Corner shop',amount:19.34,pending:false,iso_currency_code:'USD',personal_finance_category:{primary:'FOOD_AND_DRINK'}};
test('fixture minor units, transfers/pending excluded, explicit separation',async()=>{
 const db=await openLedger();try{
 const {rows}=await db.query('select *, tx_date::text as tx_date from ledger_tx');
 const s=summarize(rows,'2026-12');assert.equal(s.inflow,210000);assert.equal(s.outflow,98945);assert.equal(s.transfers,1);
 assert.deepEqual(s.clusters.map(rows=>rows.length),[4,1]);
 }finally{await db.close();}
});
test('normalization validates API types and preserves signed cents and pending state',()=>{
 assert.deepEqual(normalize(tx),['t1','2026-12-08','Corner shop',1934,'USD','Food',false]);
 assert.equal(normalize({...tx,amount:-3.41})[3],-341);
 assert.equal(normalize({...tx,amount:0})[3],0);
 assert.equal(normalize({...tx,pending:true})[6],true);
 for(const amount of [null,'','19.34',true,false,undefined,NaN,Infinity]){
  assert.throws(()=>normalize({...tx,amount}),/Invalid sandbox transaction/);
 }
 for(const pending of ['false',0,null,undefined]){
  assert.throws(()=>normalize({...tx,pending}),/Invalid sandbox transaction/);
 }
});
test('real PostgreSQL engine (PGlite): changes and cursor commit atomically; stale cursor and malformed batch roll back',async()=>{
 const db=await openLedger(undefined,{seedFixtures:false}); try{
 await persist(db,'i','',{cursor:'c',changes:[{kind:'added',tx}]});
 await persist(db,'i','c',{cursor:'c2',changes:[{kind:'modified',tx:{...tx,amount:20}}]});
 assert.equal((await db.query("select cents from ledger_tx where id='t1'")).rows[0].cents,2000);
 await assert.rejects(persist(db,'i','stale',{cursor:'bad',changes:[]}));
 await assert.rejects(persist(db,'i','c2',{cursor:'bad',changes:[{kind:'removed',tx},{kind:'added',tx:{date:'junk'}}]}));
 assert.equal((await db.query("select cursor from ledger_cursor where item='i'")).rows[0].cursor,'c2');
 assert.equal((await db.query("select id from ledger_tx where id='t1'")).rows.length,1);
 await persist(db,'i','c2',{cursor:'c3',changes:[{kind:'removed',tx}]});
 assert.equal((await db.query("select id from ledger_tx where id='t1'")).rows.length,0);
 }finally{await db.close();}
});
async function verifyTypedBatchRollback(url) {
 const item='test-item-'+randomUUID();
 const earlier={...tx,transaction_id:'earlier-'+randomUUID(),amount:-3.41};
 const invalid={...tx,transaction_id:'invalid-'+randomUUID(),amount:null};
 const db=await openLedger(url,{seedFixtures:false});try {
  await persist(db,item,'',{cursor:'baseline',changes:[]});
  const cursor=async()=> (await db.query('select cursor from ledger_cursor where item=$1',[item])).rows[0].cursor;
  const rows=async()=> (await db.query('select id,cents,pending from ledger_tx where id in ($1,$2)',[earlier.transaction_id,invalid.transaction_id])).rows;
  const batch=tx=>({cursor:'next',changes:[{kind:'added',tx:earlier},{kind:'added',tx}]});
  for (const malformed of [invalid,{...invalid,amount:12.37,pending:'false'}]){
   await assert.rejects(persist(db,item,'baseline',batch(malformed)),/Invalid sandbox transaction/);
   assert.deepEqual(await rows(),[]);
   assert.equal(await cursor(),'baseline');
  }
  await persist(db,item,'baseline',{cursor:'next',changes:[{kind:'added',tx:earlier}]});
  assert.deepEqual(await rows(),[{id:earlier.transaction_id,cents:-341,pending:false}]);
  assert.equal(await cursor(),'next');
 } finally {
  try {
   await db.query('delete from ledger_tx where id in ($1,$2)',[earlier.transaction_id,invalid.transaction_id]);
   await db.query('delete from ledger_cursor where item=$1',[item]);
  } finally {await db.close();}
 }
}
test('malformed API row after a valid row rolls back the full batch (PGlite)',()=>verifyTypedBatchRollback());
const nativeTestUrl=process.env.LEDGER_TEST_DATABASE_URL;
test('malformed API row after a valid row rolls back the full batch (native PostgreSQL)',{skip:!nativeTestUrl},()=>verifyTypedBatchRollback(nativeTestUrl));
test('sandbox sync restarts from original cursor on mutation; discards abandoned page',async()=>{
 const seen=[]; const call=async(path,a)=>{seen.push(a.cursor); const n=seen.length; if(n===2)throw Object.assign(Error(),{code:'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION'});return {next_cursor:'next'+n,has_more:n===1||n===3,added:[{transaction_id:String(n)}],modified:[],removed:[]};};
 const b=await collect(call,'access-sandbox-fake','seed');
 assert.deepEqual(seen,['seed','next1','seed','next3']);assert.equal(b.cursor,'next4');assert.deepEqual(b.changes.map(x=>x.tx.transaction_id),['3','4']);
 await assert.rejects(collect(call,'access-production-fake'));
});
test('sandbox client is pinned to Plaid sandbox with fixed route allowlist',async()=>{
 const c=makeSandbox('sample','sample',async(url,opt)=>{assert.equal(url,'https://sandbox.plaid.com/transactions/sync');assert.equal(JSON.parse(opt.body).client_id,'sample');return {ok:true,json:async()=>({ok:true})};});
 assert.deepEqual(await c('/transactions/sync',{}),{ok:true});await assert.rejects(c('/other',{}));
});
