export function makeSandbox(clientId, secret, read=fetch) {
 if (!clientId || !secret) throw Error('Plaid Sandbox credentials are required');
 return async function call(path, args) {
  if(!['/sandbox/public_token/create','/item/public_token/exchange','/transactions/sync'].includes(path)) throw Error('Unsupported Sandbox endpoint');
  const res=await read('https://sandbox.plaid.com'+path,{method:'POST',headers:{'Content-Type':'application/json','Plaid-Version':'2020-09-14'},
   body:JSON.stringify({...args,client_id:clientId,secret}),signal:AbortSignal.timeout(10000)});
  const dto=await res.json();
  if(!res.ok){const e=Error('Plaid Sandbox request failed');e.code=dto.error_code;throw e;}
  return dto;
 };
}
export async function collect(call, token, original='') {
 if(!token?.startsWith('access-sandbox-')) throw Error('Only a Plaid Sandbox access token is accepted');
 for(let retry=0;retry<3;retry++){
  let cursor=original; const changes=[];
  try {
   for(let page=0;page<100;page++){
    const dto=await call('/transactions/sync',{access_token:token,cursor:cursor||undefined,count:500});
    if(typeof dto.next_cursor!=='string') throw Error('Invalid Sandbox cursor');
    for(const kind of ['added','modified','removed']) for(const tx of dto[kind]) changes.push({kind,tx});
    cursor=dto.next_cursor;
    if(!dto.has_more) return {cursor,changes};
   }
   throw Error('Too many pages; no changes saved');
  } catch(e) {
   if(e.code!=='TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION'||retry===2) throw e;
  }
 }
}
