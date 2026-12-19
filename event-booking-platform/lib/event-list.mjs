const PAGE_SIZE=60;
const MAX_PAGE=1_000_000;

export async function listEvents(db,{admin=false,requestedView,requestedPage}={}){
 const view=admin&&requestedView==='history'?'history':'upcoming';
 const page=admin&&typeof requestedPage==='string'&&/^[1-9][0-9]{0,6}$/.test(requestedPage)
  ? Math.min(Number(requestedPage),MAX_PAGE):1;
 const filter=view==='history'?'(e.cancelled or e.starts<=now())':'(not e.cancelled and e.starts>now())';
 const order=view==='history'?'e.starts desc,e.id desc':'e.starts,e.id';
 const rows=(await db.query(`select e.*, e.starts>now() upcoming,
 (select count(*)::int from rsvps r where r.event_id=e.id) booked
 from events e where ${filter} order by ${order} limit $1 offset $2`,
 [PAGE_SIZE+(admin?1:0),(page-1)*PAGE_SIZE])).rows;
 return {events:rows.slice(0,PAGE_SIZE),view,page,next:admin&&page<MAX_PAGE&&rows.length>PAGE_SIZE};
}
