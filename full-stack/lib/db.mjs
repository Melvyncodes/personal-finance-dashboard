import {PGlite} from '@electric-sql/pglite';
import pg from 'pg';
import {schema,fixtures} from './ledger.mjs';
export async function openLedger(url, {seedFixtures=true}={}) {
 if(!url){
  const db=new PGlite();
  await db.exec(schema);
  if(seedFixtures) for(const r of fixtures) await db.query('insert into ledger_tx values($1,$2,$3,$4,$5,$6,$7)',[...r.slice(0,6),r[6]||false]);
  return db;
 }
 const pool=new pg.Pool({connectionString:url,max:4});
 await pool.query(schema);
 return {
  query:(sql,args)=>pool.query(sql,args), close:()=>pool.end(),
  async transaction(fn){
   const client=await pool.connect();
   try{await client.query('BEGIN'); const out=await fn(client); await client.query('COMMIT'); return out;}
   catch(e){await client.query('ROLLBACK');throw e;} finally{client.release();}
  }
 };
}
