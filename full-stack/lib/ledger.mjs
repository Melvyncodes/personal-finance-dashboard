export const schema = `
create table if not exists ledger_tx (
 id text primary key, tx_date date not null, label text not null, cents integer not null,
 currency text not null, category text not null, pending boolean not null
);
create index if not exists ledger_tx_statement_date_idx on ledger_tx (tx_date desc,id);
create table if not exists ledger_cursor (item text primary key, cursor text not null);
`;
const categories = { FOOD_AND_DRINK:'Food', GENERAL_MERCHANDISE:'Shopping', RENT_AND_UTILITIES:'Housing', TRANSPORTATION:'Transport', ENTERTAINMENT:'Entertainment', INCOME:'Income', TRANSFER_IN:'Transfers', TRANSFER_OUT:'Transfers', LOAN_PAYMENTS:'Debt payments' };
export function normalize(tx) {
 if (!tx || !Number.isFinite(tx.amount) || typeof tx.pending !== 'boolean') throw Error('Invalid sandbox transaction');
 const raw = tx.personal_finance_category?.primary;
 const cents = Math.round(tx.amount*100);
 if (!tx.transaction_id || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date) || !Number.isSafeInteger(cents) || Math.abs(cents)>2e9) throw Error('Invalid sandbox transaction');
 return [tx.transaction_id, tx.date, (tx.merchant_name || tx.name || 'Unlabelled').slice(0,250), cents, tx.iso_currency_code || 'OTHER', categories[raw] || 'Other', tx.pending];
}
export class LedgerSourceError extends Error {}
const sourceError='This ledger belongs to a different Sandbox item or has ambiguous import history. Use a new dedicated PostgreSQL database for this item; existing data was not changed.';
export const sourceStateSql=`select count(*)::int as source_count, min(item) as item,
 min(cursor) as cursor, exists(select 1 from ledger_tx) as has_rows from ledger_cursor`;
export function checkLedgerSource(state,item){
 if(state.source_count>1 || (!state.source_count && state.has_rows) ||
    (item!==undefined && state.source_count===1 && state.item!==item)){
  throw new LedgerSourceError(sourceError);
 }
}
export async function readLedgerCursor(db,item) {
 const {rows:[state]}=await db.query(sourceStateSql);
 checkLedgerSource(state,item);
 return state.cursor??'';
}
export async function persist(db, item, previous, batch) {
 return db.transaction(async q=>{
  // Serialize first imports, including different-item claims on an empty DB.
  // Validate legacy state before adding the SQL invariant; never delete or relabel it.
  await q.query('lock table ledger_cursor in share row exclusive mode');
  const cursor=await readLedgerCursor(q,item);
  if (cursor !== previous) throw Error('Another sync finished; run sync again');
  await q.query('create unique index if not exists ledger_cursor_single_item_idx on ledger_cursor ((true))');
  await q.query("insert into ledger_cursor(item,cursor) values ($1,'') on conflict(item) do nothing",[item]);
  for(const {kind,tx} of batch.changes){
   if(kind==='removed') await q.query('delete from ledger_tx where id=$1',[tx.transaction_id]);
   else await q.query(`insert into ledger_tx values($1,$2,$3,$4,$5,$6,$7)
     on conflict(id) do update set tx_date=excluded.tx_date,label=excluded.label,cents=excluded.cents,
     currency=excluded.currency,category=excluded.category,pending=excluded.pending`,normalize(tx));
  }
  await q.query('update ledger_cursor set cursor=$1 where item=$2',[batch.cursor,item]);
 });
}
export function summarize(rows, month, currency='USD') {
 const transfers = rows.filter(r=>r.tx_date.startsWith(month)&&r.currency===currency&&!r.pending&&r.category==='Transfers').length;
 const posted = rows.filter(r=>r.tx_date.startsWith(month)&&r.currency===currency&&!r.pending&&r.category!=='Transfers');
 const expenses = posted.filter(r=>r.cents>0);
 const categories = new Map();
 for(const r of expenses) categories.set(r.category,(categories.get(r.category)||0)+r.cents);
 const sorted=[...expenses].sort((a,b)=>a.cents-b.cents||a.id.localeCompare(b.id));
 let best=0,cut=sorted.length;
 for(let i=1;i<sorted.length;i++) if(sorted[i].cents-sorted[i-1].cents>best){best=sorted[i].cents-sorted[i-1].cents;cut=i;}
 return {posted,outflow:expenses.reduce((n,r)=>n+r.cents,0),inflow:posted.filter(r=>r.cents<0).reduce((n,r)=>n-r.cents,0),categories:[...categories].sort((a,b)=>b[1]-a[1]),clusters:[sorted.slice(0,cut),sorted.slice(cut)].filter(c=>c.length),transfers};
}
export const fixtures=[
 ['f1','2026-12-01','Studio payout',-210000,'USD','Income'],
 ['f2','2026-12-02','Flat rent',83000,'USD','Housing'],
 ['f3','2026-12-04','Morning coffee',650,'USD','Food'],
 ['f4','2026-12-05','Weekly groceries',9345,'USD','Food'],
 ['f5','2026-12-06','Bus pass',4250,'USD','Transport'],
 ['f6','2026-12-12','Cinema',1700,'USD','Entertainment'],
 ['f7','2026-12-14','Savings transfer',25000,'USD','Transfers'],
 ['f8','2026-12-15','Pending card purchase',1800,'USD','Shopping',true],
 ['f9','2026-11-13','Autumn groceries',4320,'USD','Food']
];
