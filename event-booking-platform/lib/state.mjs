import {cookies} from 'next/headers';
import {openDb,validSession} from './bookings.mjs';
import {bookingRuntime,retryableDatabase} from './runtime.mjs';
export const key='seat-admin';
const connector=Symbol.for('seat-signal.database.v2');
export function database(){
 return (globalThis[connector]??=retryableDatabase(()=>openDb(bookingRuntime().url)))();
}
export async function isAdmin(){return validSession(await database(),(await cookies()).get(key)?.value);}
