// Without an explicit hosted mode (and its checks), never launch a fixture on Vercel.
export function bookingRuntime(env=process.env){
 const mode=env.SEAT_SIGNAL_MODE||'local';
 const hasVercel=env.VERCEL==='1'||!!env.VERCEL_ENV;
 const url=env.DATABASE_URL?.trim()||undefined;
 const passphrase=env.ADMIN_PASSPHRASE;
 const strong=!!passphrase&&passphrase.trim().length>=16&&passphrase.length<=256&&passphrase!=='local-demo-only';
 if(mode==='local'&&!hasVercel){
  if(url&&!strong) throw new Error('Set a private organizer passphrase for PostgreSQL.');
  return {mode,url,passphrase:passphrase||'local-demo-only',secure:env.COOKIE_SECURE==='true'};
 }
 if(mode!=='protected-preview'||(hasVercel&&env.VERCEL_ENV!=='preview'))
  throw new Error('Hosted Seat Signal requires explicit protected-preview mode and is not a production deployment.');
 let database;
 try{database=new URL(url);}catch{}
 if(!database||!['postgresql:','postgres:'].includes(database.protocol)||!['require','verify-full'].includes(database.searchParams.get('sslmode')))
  throw new Error('Protected preview requires a dedicated TLS PostgreSQL connection.');
 if(!strong||env.COOKIE_SECURE!=='true')
  throw new Error('Protected preview requires a private organizer passphrase and secure cookies.');
 if(env.LOCAL_SMTP_PORT||env.RESEND_TEST_ENABLED==='true'||env.RESEND_API_KEY)
  throw new Error('Disable email transports in protected preview.');
 return {mode,url,passphrase,secure:true};
}

// Share one init attempt across callers. A transient rejection must not poison the next attempt.
export function retryableDatabase(open){
 let pending;
 return function connect(){
  if(!pending){
   const attempt=Promise.resolve().then(open);
   pending=attempt;
   attempt.catch(()=>{if(pending===attempt)pending=undefined;});
  }
  return pending;
 };
}
