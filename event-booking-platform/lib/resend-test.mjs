import {randomUUID} from 'node:crypto';

export const FIXTURE_MARKER='rsvp-resend-check@example.test';
const endpoint='https://api.resend.com/emails';
const envelope=Object.freeze({
 from:'Seat Signal QA <onboarding@resend.dev>',
 to:Object.freeze(['delivered@resend.dev']),
 subject:'Seat Signal | synthetic confirmation check',
 text:'Synthetic Seat Signal outbox check. No attendee information is attached.'
});
const outcome=(status,id)=>id?{status,id}:{status};

export function resendTestMailer(env=process.env,{fetchImpl=fetch,timeoutMs=3500}={}){
 if(env.RESEND_TEST_ENABLED!=='true')throw Error('Set RESEND_TEST_ENABLED=true for a deliberate provider check.');
 const token=env.RESEND_API_KEY;
 if(typeof token!=='string'||!/^re_[A-Za-z0-9_-]+$/.test(token)||token.length>256)throw Error('A server-only Resend test key is required.');
 return async function send(key){
  if(!/^seat-signal-test\/[0-9a-f-]{36}$/.test(key))throw Error('A stable test idempotency key is required.');
  // At most one immediate retry, with an identical key and payload inside
  // Resend's documented 24h window. Never schedule or replay later.
  for(let attempt=0;attempt<2;attempt++){
   try {
    const response=await fetchImpl(endpoint,{
     method:'POST',redirect:'error',signal:AbortSignal.timeout(timeoutMs),
     headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Idempotency-Key':key},
     body:JSON.stringify(envelope)
    });
    if(response.ok){
     const result=await response.json();
     if(typeof result?.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(result.id))return outcome('accepted',result.id);
     // A successful HTTP status with no valid reference is ambiguous.
    } else {
     const status=response.status;
     if(status===409||status===408)return outcome('unknown');
     if(status>=400&&status<500)return outcome(attempt===0?'rejected':'unknown');
    }
   } catch {
    // Timeout, disconnect, and unreadable successful replies may follow acceptance.
    // Do not log provider response bodies or secrets.
   }
  }
  return outcome('unknown');
 };
}

export async function deliverResendTest(db,id,send){
 const key='seat-signal-test/'+randomUUID();
 const claimed=(await db.query(
  `update confirmations set state='sending',test_key=$3,test_outcome='in_flight'
    where rsvp_id=$1 and recipient=$2 and state='pending' returning test_key`,
  [id,FIXTURE_MARKER,key]
 )).rows[0];
 if(!claimed)return outcome('not_pending_fixture');
 let result;
 try{ result=await send(claimed.test_key); }catch{ result=outcome('unknown'); }
 const status=['accepted','rejected'].includes(result?.status)?result.status:'unknown';
 const state=status==='accepted'?'sent':status==='rejected'?'failed':'sending';
 await db.query(
  `update confirmations set state=$3,test_outcome=$4,test_provider_id=$5
    where rsvp_id=$1 and test_key=$2 and state='sending'`,
  [id,claimed.test_key,state,status,status==='accepted'?result.id:null]
 );
 // A crash or unknown outcome leaves the row in sending; it is never reclaimed.
 return outcome(status,status==='accepted'?result.id:null);
}
