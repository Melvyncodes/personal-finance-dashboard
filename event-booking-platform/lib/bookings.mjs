import {createHash,randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import pg from 'pg';
export const schema=`
create table if not exists events(id serial primary key,title text not null,place text not null,starts timestamptz not null,capacity int not null check(capacity between 1 and 1000),cancelled boolean not null default false);
create table if not exists rsvps(id serial primary key,event_id int not null references events(id),name text not null,email text not null,created timestamptz not null default now(),unique(event_id,email));
create table if not exists confirmations(rsvp_id int primary key references rsvps(id),state text not null default 'pending' check(state in ('pending','sending','sent','failed')),recipient text not null,subject text not null,body text not null);
create table if not exists sessions(token text primary key,expires timestamptz not null);
alter table confirmations add column if not exists test_key text;
alter table confirmations add column if not exists test_outcome text;
alter table confirmations add column if not exists test_provider_id text;
alter table events add column if not exists seed_key text;
create unique index if not exists events_seed_key_unique on events(seed_key);
`;
export async function openDb(url){
 if(!url){
  const db=new PGlite();await db.exec(schema);
  await db.query("insert into events(title,place,starts,capacity) values ($1,$2,now()+interval '7 days',4),($3,$4,now()+interval '14 days',8)",['Sketch & Share','Studio A','Small Systems Lab','Meeting Room B']);
  return db;
 }
 const pool=new pg.Pool({connectionString:url,max:4,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:8000,idleTimeoutMillis:15000});
 // Idle connection errors already invalidate those connections; prevent a process-level exception.
 pool.on('error',()=>{});
 // Keep DDL serialized for separate processes sharing an empty staging database.
 try{
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   await c.query('select pg_advisory_xact_lock($1,$2)',[712585,1397051731]);
   await c.query(schema);
   await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}
  finally{c.release();}
 }catch(e){await pool.end().catch(()=>{});throw e;}
 return {query:(s,a)=>pool.query(s,a),close:()=>pool.end(),async transaction(fn){
  const c=await pool.connect();let discard=false;
  try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r;}
  catch(e){try{await c.query('ROLLBACK');}catch{discard=true;}throw e;}
  finally{c.release(discard);}
 }};
}
export async function seedStaging(db){
 const result=await db.query(`insert into events(seed_key,title,place,starts,capacity)
  values ($1,$2,$3,now()+interval '14 days',1) on conflict(seed_key) do nothing returning id`,
  ['seat-signal-staging-v1','Sketch & Share | Fictional QA','Staging Studio A']);
 return {inserted:result.rows.length===1};
}

export function validEvent(input){
 const title=String(input.title||'').trim(), place=String(input.place||'').trim();
 const starts=new Date(input.starts), capacity=Number(input.capacity);
 if(!title||title.length>100||!place||place.length>100||!Number.isFinite(starts.getTime())||starts.getTime()<Date.now()||!Number.isInteger(capacity)||capacity<1||capacity>1000) throw Error('Enter a title, location, future UTC start, and capacity from 1 to 1000.');
 return [title,place,starts.toISOString(),capacity];
}
export async function saveEvent(db,id,input) {
 const [title,place,starts,capacity]=validEvent(input);
 if(!id) return (await db.query('insert into events(title,place,starts,capacity) values($1,$2,$3,$4) returning id',[title,place,starts,capacity])).rows[0].id;
 return db.transaction(async q=>{
  const prior=await q.query('select id,cancelled from events where id=$1 for update',[id]);
  if(!prior.rows[0]||prior.rows[0].cancelled) throw Error('This event cannot be edited.');
  const booked=(await q.query('select count(*)::int total from rsvps where event_id=$1',[id])).rows[0].total;
  if(booked>capacity) throw Error('Capacity cannot be less than confirmed RSVPs.');
  await q.query('update events set title=$1,place=$2,starts=$3,capacity=$4 where id=$5',[title,place,starts,capacity,id]);return id;
 });
}
export async function removeEvent(db,id){
 await db.transaction(async q=>{
  if(!(await q.query('select id from events where id=$1 for update',[id])).rows[0]) throw Error('Event not found.');
  const count=(await q.query('select count(*)::int total from rsvps where event_id=$1',[id])).rows[0].total;
  await q.query(count?'update events set cancelled=true where id=$1':'delete from events where id=$1',[id]);
 });
}
export async function register(db,eventId,{name,email}){
 name=String(name||'').trim();email=String(email||'').trim().toLowerCase();
 if(!name||name.length>80||email.length>190||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Enter a name and a valid email address.');
 return db.transaction(async q=>{
  const event=(await q.query('select *, starts>now() as upcoming from events where id=$1 for update',[eventId])).rows[0];
  if(!event||!event.upcoming||event.cancelled) throw Error('This event is closed.');
  const previous=(await q.query('select id from rsvps where event_id=$1 and email=$2',[eventId,email])).rows[0];
  if(previous) return {id:previous.id,created:false};
  const used=(await q.query('select count(*)::int total from rsvps where event_id=$1',[eventId])).rows[0].total;
  if(used>=event.capacity) throw Error('This event is full.');
  const r=(await q.query('insert into rsvps(event_id,name,email) values($1,$2,$3) returning id',[eventId,name,email])).rows[0];
  await q.query('insert into confirmations(rsvp_id,recipient,subject,body) values($1,$2,$3,$4)',[
   r.id,email,'RSVP confirmed: '+event.title.replace(/[\r\n]+/g,' '),'A seat is reserved for '+name+'.\n'+event.title+' • '+event.place+' • '+new Date(event.starts).toISOString()+'\nReservation #'+r.id
  ]);return {id:r.id,created:true};
 });
}
const digest=s=>createHash('sha256').update(s).digest('hex');
export function validPass(input, expected) {
 const value=String(input||'');
 if(!expected||value.length>256) return false;
 const left=scryptSync(value,'seat-signal-passphrase-check',32), right=scryptSync(expected,'seat-signal-passphrase-check',32);
 return timingSafeEqual(left,right);
}
export async function createSession(db){
 const token=randomBytes(32).toString('base64url');
 await db.query("delete from sessions where expires<=now()");
 await db.query("insert into sessions(token,expires) values($1,now()+interval '4 hours')",[digest(token)]);
 return token;
}
export async function validSession(db,token){
 if(!/^[\w-]{43}$/.test(token||''))return false;
 return !!(await db.query('select 1 from sessions where token=$1 and expires>now()',[digest(token)])).rows.length;
}
export async function endSession(db,token){ if(token) await db.query('delete from sessions where token=$1',[digest(token)]); }
export async function deliver(db,id,mailer) {
 if(!mailer)return false;
 const message=(await db.query("update confirmations set state='sending' where rsvp_id=$1 and state='pending' returning *",[id])).rows[0];
 if(!message)return false;
 try {
  await mailer(message);
 } catch {
  await db.query("update confirmations set state='failed' where rsvp_id=$1",[id]);
  return false;
 }
 await db.query("update confirmations set state='sent' where rsvp_id=$1",[id]);return true;
}
