import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import {openDb,saveEvent,register,removeEvent,createSession,validSession,endSession,deliver,validPass} from '../lib/bookings.mjs';
import {localMailer} from '../lib/mailer.mjs';
const fixture={title:'Test event',place:'Sample Room',capacity:1,starts:new Date(Date.now()+36e5).toISOString()};
test('CRUD, seat capacity, idempotent RSVP, and confirmation state through PostgreSQL SQL',async()=>{
 const db=await openDb();try{
 const id=await saveEvent(db,null,fixture);
 await saveEvent(db,id,{...fixture,title:'Revised event'});
 const first=await register(db,id,{name:'Ada Example',email:'ADA@example.test'});
 const second=await register(db,id,{name:'Ada Example',email:'ada@example.test'});
 assert.deepEqual(second,{id:first.id,created:false});
 await assert.rejects(register(db,id,{name:'Other Example',email:'other@example.test'}),/full/);
 assert.equal((await db.query('select count(*)::int n from confirmations where rsvp_id=$1',[first.id])).rows[0].n,1);
 await removeEvent(db,id);
 await assert.rejects(register(db,id,{name:'Another',email:'x@example.test'}),/closed/);
 const empty=await saveEvent(db,null,fixture);await removeEvent(db,empty);
 assert.equal((await db.query('select id from events where id=$1',[empty])).rows.length,0);
 assert.equal(await deliver(db,first.id,async()=>{throw Error('simulated transport failure');}),false);
 assert.equal((await db.query('select state from confirmations where rsvp_id=$1',[first.id])).rows[0].state,'failed');
 }finally{await db.close();}
});
test('admin passphrase and hashed revocable session',async()=>{
 const db=await openDb();try{
 assert.equal(validPass('right','right'),true);assert.equal(validPass('wrong','right'),false);
 const token=await createSession(db);assert.equal(await validSession(db,token),true);
 assert.notEqual((await db.query('select token from sessions')).rows[0].token,token);
 await endSession(db,token);assert.equal(await validSession(db,token),false);
 }finally{await db.close();}
});
test('actual loopback SMTP exchange reaches safe preview recipient',async()=>{
 let message='';let recipient='';const server=net.createServer(sock=>{
  sock.setEncoding('utf8');sock.write('220 localhost SMTP\r\n');let pending='',data=false;
  sock.on('data',d=>{pending+=d;while(pending.includes('\r\n')){
   const i=pending.indexOf('\r\n'),line=pending.slice(0,i);pending=pending.slice(i+2);
   if(data){ if(line==='.') {data=false;sock.write('250 stored\r\n');}else message+=line+'\n'; continue;}
   if(/^RCPT/.test(line))recipient=line;
   if(/^DATA/.test(line)){data=true;sock.write('354 continue\r\n');}
   else if(/^QUIT/.test(line)){sock.end('221 bye\r\n');}
   else sock.write('250 ok\r\n');
  }});
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  await localMailer(server.address().port)({subject:'Test confirmation',body:'A seat was saved.',recipient:'never@example.test'});
  assert.match(recipient,/rsvp-preview@example.test/);assert.doesNotMatch(recipient,/never/);assert.match(message,/A seat was saved/);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
