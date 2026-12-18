import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb,register,deliver} from '../lib/bookings.mjs';
import {FIXTURE_MARKER,resendTestMailer,deliverResendTest} from '../lib/resend-test.mjs';

const env={RESEND_TEST_ENABLED:'true',RESEND_API_KEY:'re_fixture_key'};
const key='seat-signal-test/81baab05-c5e2-45e5-8cdd-7fa353d9b4ab';
const makeDb=async(fn)=>{
 const db=await openDb(process.env.BOOKING_TEST_DATABASE_URL||undefined);
 try{
  const i=(await db.query("insert into events(title,place,starts,capacity) values ('Internal event','Private room',now()+interval '1 day',2) returning id")).rows[0].id;
  await fn(db,i);
 }finally{await db.close();}
};
const load=async(db,id)=>(await db.query('select state,test_key,test_outcome,test_provider_id from confirmations where rsvp_id=$1',[id])).rows[0];

test('provider transport requires explicit opt-in, bounds requests, and never sends attendee data',async()=>{
 assert.throws(()=>resendTestMailer({}),/explicit|deliberate/);
 assert.throws(()=>resendTestMailer({RESEND_TEST_ENABLED:'true'}),/key/);
 const calls=[];
 const send=resendTestMailer(env,{fetchImpl:async(url,options)=>{
  calls.push({url,options});
  if(calls.length===1)throw Error('connection broke after request');
  return Response.json({id:'provider-reference'});
 }});
 await assert.rejects(send('wrong'),/idempotency/);
 assert.deepEqual(await send(key),{status:'accepted',id:'provider-reference'});
 assert.equal(calls.length,2);
 for(const {url,options} of calls){
  assert.equal(url,'https://api.resend.com/emails');
  assert.equal(options.method,'POST');
  assert.equal(options.redirect,'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(options.headers['Idempotency-Key'],key);
  assert.equal(options.body,calls[0].options.body);
  assert.deepEqual(JSON.parse(options.body).to,['delivered@resend.dev']);
  assert.doesNotMatch(options.body,/example\.test|attendee@example|Private room/);
 }
});

test('rejections do not retry; ambiguous or malformed acknowledgments do not become sent',async()=>{
 for(const [statuses,expected,count] of [
  [[401],'rejected',1],[[429],'rejected',1],[[409],'unknown',1],[[408],'unknown',1],
  [[500,403],'unknown',2],[[503,503],'unknown',2],[[200,200],'unknown',2]
 ]){
  let calls=0;
  const send=resendTestMailer(env,{fetchImpl:async()=>Response.json({notAnId:true},{status:statuses[calls++]})});
  assert.deepEqual(await send(key),{status:expected});
  assert.equal(calls,count);
 }
 let calls=0;
 const send=resendTestMailer(env,{timeoutMs:12,fetchImpl:async(_,{signal})=>{
  calls++;
  return new Promise((_,reject)=>{
   const keepalive=setTimeout(()=>reject(Error('timeout was not enforced')),100);
   signal.addEventListener('abort',()=>{clearTimeout(keepalive);reject(signal.reason);},{once:true});
  });
 }});
 assert.deepEqual(await send(key),{status:'unknown'});
 assert.equal(calls,2);
});

test('nonfixtures stay pending; accepted fixture is claimed once and stores provider reference',async()=>makeDb(async(db,event)=>{
 const fixture=await register(db,event,{name:'Synthetic QA',email:FIXTURE_MARKER});
 const guest=await register(db,event,{name:'Keep offline',email:'keep-offline@example.test'});
 let calls=0,sentKey;
 const send=async key=>{calls++;sentKey=key;return {status:'accepted',id:'provider-reference'};};
 assert.deepEqual(await deliverResendTest(db,guest.id,send),{status:'not_pending_fixture'});
 assert.equal((await load(db,guest.id)).state,'pending');
 const result=await Promise.all([deliverResendTest(db,fixture.id,send),deliverResendTest(db,fixture.id,send)]);
 assert.deepEqual(result.map(x=>x.status).sort(),['accepted','not_pending_fixture']);
 assert.equal(calls,1);
 assert.deepEqual(await load(db,fixture.id),{state:'sent',test_key:sentKey,test_outcome:'accepted',test_provider_id:'provider-reference'});
 assert.equal(await deliver(db,fixture.id,()=>assert.fail('already claimed')),false);
}));

test('ambiguous results are held for manual review, never reclaimed as SMTP or Resend',async()=>makeDb(async(db,event)=>{
 const fixture=await register(db,event,{name:'Synthetic QA',email:FIXTURE_MARKER});
 assert.equal((await deliverResendTest(db,fixture.id,async()=>{throw Error('timeout');})).status,'unknown');
 const row=await load(db,fixture.id);
 assert.equal(row.state,'sending');
 assert.equal(row.test_outcome,'unknown');
 assert.equal(row.test_provider_id,null);
 assert.equal(await deliver(db,fixture.id,()=>assert.fail('do not send')),false);
 assert.equal((await deliverResendTest(db,fixture.id,()=>assert.fail('do not resend'))).status,'not_pending_fixture');
}));
