import { createHash } from 'node:crypto';
import { openLedger } from '../lib/db.mjs';
import { LedgerSourceError, persist, readLedgerCursor } from '../lib/ledger.mjs';
import { collect, makeSandbox } from '../lib/plaid.mjs';
const env=process.env;
try {
 const call=makeSandbox(env.PLAID_CLIENT_ID,env.PLAID_SANDBOX_SECRET);
 if(process.argv.includes('--create-sandbox')){
  const {public_token}=await call('/sandbox/public_token/create',{institution_id:'ins_109508',initial_products:['transactions']});
  const {access_token}=await call('/item/public_token/exchange',{public_token});
  if(!access_token?.startsWith('access-sandbox-')) throw Error('Unexpected token type');
  const {writeFile}=await import('node:fs/promises');
  await writeFile('.env.sandbox-token','PLAID_SANDBOX_ACCESS_TOKEN='+access_token+'\n',{flag:'wx',mode:0o600});
  console.log('Wrote a Sandbox-only token to local ignored file .env.sandbox-token. Load it as described in README.');
 } else {
  if(!env.DATABASE_URL) throw Error('DATABASE_URL is required to persist Sandbox changes');
  const token=env.PLAID_SANDBOX_ACCESS_TOKEN;
  if(!token?.startsWith('access-sandbox-')) throw Error('Sandbox access token required');
  const item=createHash('sha256').update(token).digest('hex');
  const db=await openLedger(env.DATABASE_URL);
  try{
   const before=await readLedgerCursor(db,item);
   const result=await collect(call,token,before);
   await persist(db,item,before,result);
   console.log('Applied '+result.changes.length+' Sandbox changes. Early syncs may be empty; try again later.');
  }finally{await db.close();}
 }
} catch(e) {
 // Do not print Plaid request bodies, access tokens, DB connection strings, or provider messages.
 console.error('Sandbox setup/sync failed:',e instanceof LedgerSourceError ? e.message : e.code||'check local credentials, token file, database and network.');
 process.exitCode=1;
}
