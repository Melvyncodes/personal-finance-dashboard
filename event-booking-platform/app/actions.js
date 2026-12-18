'use server';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {validPass,createSession,endSession,register,deliver,saveEvent,removeEvent} from '../lib/bookings.mjs';
import {database,isAdmin,key} from "../lib/state.mjs";
import {bookingRuntime} from '../lib/runtime.mjs';
import {localMailer} from '../lib/mailer.mjs';
const msg=(path,message)=>path+'?message='+encodeURIComponent(message);
const eventId=f=>{const n=Number(f.get('event'));if(!Number.isSafeInteger(n)||n<1||n>2147483647)throw Error('Invalid event.');return n;};
export async function login(f){
 const {passphrase,secure}=bookingRuntime();
 if(!validPass(f.get('password'),passphrase)) redirect(msg('/','Admin credentials not accepted.'));
 const token=await createSession(await database());
 (await cookies()).set(key,token,{httpOnly:true,sameSite:'strict',secure,path:'/',maxAge:14400});
 redirect(msg('/','Signed in.'));
}
export async function logout(){
 const jar=await cookies();await endSession(await database(),jar.get(key)?.value);jar.delete(key);redirect('/');
}
export async function rsvp(f){
 const email=f.get('email');
 if(bookingRuntime().mode==='protected-preview'&&!/^[^@\s]+@example\.test$/i.test(String(email||'').trim())){
  redirect(msg('/','Use a fictional @example.test address for this preview.'));
 }
 const db=await database();let message;
 try{
  const r=await register(db,eventId(f),{name:f.get('name'),email});
  if(r.created){
   const port=process.env.LOCAL_SMTP_PORT;
   let sent=false;
   if(port)try{sent=await deliver(db,r.id,localMailer(port));}catch{}
   message=sent?'RSVP confirmed; a copy reached the local mail sink.':'RSVP confirmed; confirmation recorded in the lab outbox.';
  } else message='This address already holds a seat. No extra seat was taken.';
 } catch(e){ message=known(e)?e.message:'Could not save the RSVP. Please try again.'; }
 redirect(msg('/',message));
}
function known(e){return e instanceof Error && ['Invalid event.','Enter a name and a valid email address.','This event is closed.','This event is full.','Capacity cannot be less than confirmed RSVPs.','Enter a title, location, future UTC start, and capacity from 1 to 1000.','This event cannot be edited.','Event not found.'].includes(e.message);}
export async function change(f){
 if(!await isAdmin())redirect(msg('/','Admin sign-in required.'));
 let message;
 try{
  const db=await database(),action=f.get('operation');
  if(action==='remove'){await removeEvent(db,eventId(f));message='Event removed or cancelled.';}
  else{
   const id=action==='edit'?eventId(f):null;
   const value=String(f.get('starts')||'');
   await saveEvent(db,id,{title:f.get('title'),place:f.get('place'),starts:value+'Z',capacity:f.get('capacity')});
   message=id?'Event updated.':'Event created.';
  }
 } catch(e){message=known(e)?e.message:'Could not save the event.';}
 redirect(msg('/',message));
}
