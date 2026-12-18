import {login,logout,change,rsvp} from './actions.js';
import {database,isAdmin} from "../lib/state.mjs";
import {bookingRuntime} from '../lib/runtime.mjs';
export const dynamic='force-dynamic';
function EventFields({e}){
 return <><label>Title<input name="title" required maxLength={100} defaultValue={e?.title}/></label><label>Location<input name="place" required maxLength={100} defaultValue={e?.place}/></label><label>Start (UTC)<input type="datetime-local" name="starts" required defaultValue={e&&new Date(e.starts).toISOString().slice(0,16)}/></label><label>Capacity<input type="number" name="capacity" min="1" max="1000" required defaultValue={e?.capacity||8}/></label></>;
}
export default async function Home({searchParams}){
 const config=bookingRuntime();
 const db=await database(),admin=await isAdmin(),p=await searchParams;
 const events=(await db.query(`select e.*, e.starts>now() upcoming, (select count(*)::int from rsvps r where r.event_id=e.id) booked
 from events e where ($1 or (not e.cancelled and e.starts>now())) order by e.starts,e.id limit 60`,[admin])).rows;
 const out=admin?(await db.query('select rsvp_id,subject,state,test_outcome from confirmations order by rsvp_id desc limit 10')).rows:[];
 return <main><p className="eyebrow">RESERVATION WORKFLOW • {config.mode==='protected-preview'?'PROTECTED QA':'LOCAL LAB'}</p><h1>Seat Signal</h1><p className="intro">A small event desk: find a gathering, reserve a seat, and see the confirmation workflow.</p><p>Use fictional attendee details and an @example.test email. This lab never sends mail to attendees.</p>
 {p.message&&<p role="status" className="status">{String(p.message).slice(0,200)}</p>}
 <section aria-label="Event listings" className="list">
 {events.map(e=><article key={e.id}><p className="eyebrow">{e.cancelled?'CANCELLED':e.upcoming?e.capacity-e.booked+' SEATS LEFT':'ENDED'}</p><h2>{e.title}</h2><p>{e.place} · {new Date(e.starts).toISOString().slice(0,16).replace('T',' ')} UTC</p>
 {e.upcoming&&!e.cancelled&&e.booked<e.capacity&&<form action={rsvp}><input name="event" type="hidden" value={e.id}/><label>Guest name<input required name="name" maxLength={80}/></label><label>Guest email<input required type="email" name="email" maxLength={190}/></label><button>Reserve a seat</button></form>}
 {admin&&!e.cancelled&&<details><summary>Manage event</summary><form action={change}><input name="event" type="hidden" value={e.id}/><input name="operation" type="hidden" value="edit"/><EventFields e={e}/><button>Save changes</button></form><form action={change}><input name="event" type="hidden" value={e.id}/><input name="operation" type="hidden" value="remove"/><button className="outline">Remove / cancel event</button></form></details>}</article>)}
 {!events.length&&<p>No events to display.</p>}
 </section><section className="admin"><h2>Organizer desk</h2>{admin?<><form action={logout}><button className="outline">Sign out</button></form><h3>Create an event</h3><form action={change}><input name="operation" type="hidden" value="create"/><EventFields/><button>Create event</button></form><h3>Confirmation log</h3>{!out.length?<p>No confirmation records yet.</p>:<ul>{out.map(x=><li key={x.rsvp_id}>{x.subject} • {x.test_outcome==='accepted'?'test provider accepted':x.test_outcome==='rejected'?'test provider rejected':x.test_outcome==='unknown'||x.test_outcome==='in_flight'?'test result unconfirmed; do not resend':x.state}</li>)}</ul>}</>:<><p>{config.url?'Use your configured organizer passphrase.':'Local fixture passphrase: local-demo-only'}</p><form action={login}><label>Organizer passphrase<input type="password" name="password" maxLength={256} required/></label><button>Sign in</button></form></>}</section>
 </main>
}
