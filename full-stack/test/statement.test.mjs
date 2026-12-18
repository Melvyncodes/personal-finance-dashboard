import test from 'node:test';
import assert from 'node:assert/strict';
import {openLedger} from '../lib/db.mjs';
import {readStatement} from '../lib/statement.mjs';

async function exercise(url){
 const db=await openLedger(url);
 try {
  await db.transaction(async q=>{
   // Shadow the app table for just this transaction; no pre-existing data changes.
   await q.query('create temp table ledger_tx (like public.ledger_tx including all) on commit drop');
   assert.deepEqual((await readStatement(q)).months,[]);
   await q.query(`insert into ledger_tx
    select 'later-'||lpad(n::text,4,'0'),'2026-12-31','Later dollar',100,'USD','Food',false
    from generate_series(1,5000) n`);
   await q.query(`insert into ledger_tx values
    ('early','2026-12-01','Earlier purchase',2500,'USD','Shopping',false),
    ('nov','2026-11-03','November purchase',4000,'USD','Food',false),
    ('refund','2026-12-30','Refund',-341,'USD','Shopping',false),
    ('pending','2026-12-10','Pending',20000,'USD','Food',true),
    ('transfer','2026-12-10','Transfer',20000,'USD','Transfers',false)`);
   const dec=await readStatement(q,'2026-12');
   assert.deepEqual(dec.months,['2026-12','2026-11']);
   assert.equal(dec.outflow,502500);
   assert.equal(dec.inflow,341);
   assert.equal(dec.transfers,1);
   assert.deepEqual(dec.categories,[['Food',500000],['Shopping',2500]]);
   assert.deepEqual(dec.clusters,[{count:5000,min:100,max:100},{count:1,min:2500,max:2500}]);
   assert.equal(dec.postedCount,5002);
   assert.equal(dec.posted.length,500);
   assert.equal(dec.posted[0].id,'later-0001');
   assert.equal(dec.posted.at(-1).id,'later-0500');
   assert.equal((await readStatement(q,'2026-11')).outflow,4000);
   assert.equal((await readStatement(q,'2026-00')).month,'2026-12');
   assert.equal((await readStatement(q,['2026-11','2026-12'])).month,'2026-12');
   await q.query("update ledger_tx set currency='CAD' where id like 'later-%'");
   const cad=await readStatement(q);
   assert.deepEqual(cad.months,dec.months);
   assert.equal(cad.outflow,2500);
   assert.equal(cad.inflow,341);
   assert.deepEqual(cad.clusters,[{count:1,min:2500,max:2500}]);
   assert.deepEqual(cad.posted.map(r=>r.id),['refund','early']);
  });
 } finally {await db.close();}
}

test('month choices, totals and clusters survive more than 5,000 rows (PGlite)',()=>exercise());
const nativeUrl=process.env.LEDGER_TEST_DATABASE_URL;
test('month choices, totals and clusters survive more than 5,000 rows (native PostgreSQL)',{skip:!nativeUrl},()=>exercise(nativeUrl));
