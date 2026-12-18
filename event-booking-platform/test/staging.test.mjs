import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingRuntime,retryableDatabase} from '../lib/runtime.mjs';
import {openDb,seedStaging,register} from '../lib/bookings.mjs';
const preview={VERCEL:'1',VERCEL_ENV:'preview',SEAT_SIGNAL_MODE:'protected-preview',
 DATABASE_URL:'postgresql://demo@staging.example.test:5432/booking?sslmode=verify-full',
 ADMIN_PASSPHRASE:'a unique test passphrase only',COOKIE_SECURE:'true'};
test('local fixture is convenient; preview fails closed without persistent TLS config',()=>{
 assert.deepEqual(bookingRuntime({}),{mode:'local',url:undefined,passphrase:'local-demo-only',secure:false});
 assert.equal(bookingRuntime(preview).secure,true);
 for(const changed of [
  {SEAT_SIGNAL_MODE:''},{VERCEL_ENV:'production'},{DATABASE_URL:''},
  {DATABASE_URL:'postgresql://staging.example.test/booking'},
  {DATABASE_URL:'postgresql://staging.example.test/booking?sslmode=disable'},
  {DATABASE_URL:'https://staging.example.test/?sslmode=require'},
  {ADMIN_PASSPHRASE:''},{ADMIN_PASSPHRASE:'local-demo-only'},{COOKIE_SECURE:'false'},
  {LOCAL_SMTP_PORT:'1025'},{RESEND_API_KEY:'test-fixture-key'},{RESEND_TEST_ENABLED:'true'}
 ]) assert.throws(()=>bookingRuntime({...preview,...changed}));
 assert.throws(()=>bookingRuntime({DATABASE_URL:preview.DATABASE_URL}),/passphrase/);
});
test('callers share an initialization attempt, then recover after failure',async()=>{
 let opens=0;
 const connect=retryableDatabase(async()=>{if(++opens===1)throw Error('temporary failure');return {ready:true};});
 const a=connect(),b=connect();
 assert.equal(a,b);
 await assert.rejects(a,/temporary failure/);
 const c=connect(),d=connect();
 assert.equal(c,d);assert.equal(connect(),c);
 assert.deepEqual(await d,{ready:true});
 assert.equal(opens,2);
});
test('explicit staging seed is concurrency safe and never overwrites a reservation',async()=>{
 const db=await openDb();
 try{
  assert.equal((await db.query('select count(*)::int n from events where seed_key is not null')).rows[0].n,0);
  const results=await Promise.all([seedStaging(db),seedStaging(db)]);
  assert.deepEqual(results.map(x=>x.inserted).sort(),[false,true]);
  const first=(await db.query('select id,starts,capacity from events where seed_key is not null')).rows[0];
  assert.equal(first.capacity,1);assert.ok(new Date(first.starts)>new Date());
  assert.equal((await register(db,first.id,{name:'Fictional guest',email:'sample@example.test'})).created,true);
  assert.deepEqual(await seedStaging(db),{inserted:false});
  assert.deepEqual((await db.query('select id,starts,capacity from events where seed_key is not null')).rows,[first]);
  assert.equal((await db.query('select count(*)::int n from rsvps where event_id=$1',[first.id])).rows[0].n,1);
 }finally{await db.close();}
});
