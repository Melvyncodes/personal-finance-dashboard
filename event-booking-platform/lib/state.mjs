import {cookies} from 'next/headers';
import {openDb,validSession} from './bookings.mjs';
export const key='seat-admin';
export async function database(){return (globalThis.bookingDb??=openDb(process.env.DATABASE_URL));}
export async function isAdmin(){return validSession(await database(),(await cookies()).get(key)?.value);}
