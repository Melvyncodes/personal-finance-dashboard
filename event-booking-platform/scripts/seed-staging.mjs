import {openDb,seedStaging} from '../lib/bookings.mjs';
import {bookingRuntime} from '../lib/runtime.mjs';
let db;
try{
 if(process.argv.slice(2).join(' ')!=='--confirm-fictional-staging')
  throw new Error('Confirm use of a dedicated fictional staging database.');
 const config=bookingRuntime();
 if(config.mode!=='protected-preview')
  throw new Error('Seed is only available in protected-preview mode.');
 db=await openDb(config.url);
 const {inserted}=await seedStaging(db);
 console.log(inserted?'Inserted one fictional staging event.':'Fictional staging event already exists; nothing changed.');
}catch{
 console.error('Staging seed not completed. Check the explicit flag and protected-preview configuration and database.');
 process.exitCode=1;
}finally{await db?.close();}
