import {openDb} from '../lib/bookings.mjs';
import {deliverResendTest,resendTestMailer} from '../lib/resend-test.mjs';

async function main(){
 const [input,...extra]=process.argv.slice(2);
 const id=Number(input);
 if(extra.length||!/^\d+$/.test(input??'')||!Number.isInteger(id)||id<1||id>2147483647)throw Error('Provide one numeric fixture reservation ID.');
 const url=process.env.DATABASE_URL;
 if(!url||!['127.0.0.1','localhost','[::1]'].includes(new URL(url).hostname))throw Error('Use an isolated loopback PostgreSQL database for the provider check.');
 const send=resendTestMailer();
 const db=await openDb(url);
 try{
  const result=await deliverResendTest(db,id,send);
  console.log(result.id?`Provider accepted synthetic confirmation: ${result.id}`:`Synthetic confirmation status: ${result.status}`);
  if(result.status!=='accepted')process.exitCode=1;
 } finally {await db.close();}
}

try{await main();}catch{console.error('Could not run the check. Verify explicit test opt-in, the server-only key, a numeric fixture ID, and local PostgreSQL. Do not requeue an in-flight record.');process.exitCode=1;}
