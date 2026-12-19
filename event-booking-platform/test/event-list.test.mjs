import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../lib/bookings.mjs';
import {listEvents} from '../lib/event-list.mjs';

test('past volume cannot hide upcoming events; history and future overflow page; guests ignore organizer query',async()=>{
 const db=await openDb(process.env.BOOKING_TEST_DATABASE_URL||undefined);
 try {
  await db.query("delete from events where title in ('Sketch & Share','Small Systems Lab')");
  await db.query(`insert into events(title,place,starts,capacity)
   select 'List Past '||i,'Lab',now()-interval '1 day',5 from generate_series(1,60) i`);
  await db.query("insert into events(title,place,starts,capacity) values ('Upcoming first','Lab',now()+interval '1 day',8)");
  await db.query("insert into events(title,place,starts,capacity,cancelled) values ('Cancelled future','Lab',now()+interval '2 days',8,true)");
  const first=await listEvents(db,{admin:true});
  assert.deepEqual(first.events.map(x=>x.title),['Upcoming first']);
  const history=await listEvents(db,{admin:true,requestedView:'history'});
  assert.equal(history.events.length,60);
  assert.deepEqual(history.events.slice(0,2).map(x=>x.title),['Cancelled future','List Past 60']);
  assert.equal(history.next,true);
  assert.deepEqual((await listEvents(db,{admin:true,requestedView:'history',requestedPage:'2'})).events.map(x=>x.title),['List Past 1']);
  await db.query(`insert into events(title,place,starts,capacity)
   select 'List Upcoming '||i,'Lab',now()+interval '3 days',5 from generate_series(1,60) i`);
  const overflow=await listEvents(db,{admin:true,requestedPage:'2'});
  assert.deepEqual(overflow.events.map(x=>x.title),['List Upcoming 60']);
  assert.equal(overflow.next,false);
  const guest=await listEvents(db,{requestedView:'history',requestedPage:'2'});
  assert.equal(guest.events.length,60);
  assert.deepEqual([guest.events[0].title,guest.events.at(-1).title],['Upcoming first','List Upcoming 59']);
  assert.deepEqual([guest.view,guest.page,guest.next],['upcoming',1,false]);
  assert.equal((await listEvents(db,{admin:true,requestedPage:['2']})).page,1);
 }finally{await db.close();}
});
