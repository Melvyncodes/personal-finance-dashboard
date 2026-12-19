import {checkLedgerSource,sourceStateSql} from './ledger.mjs';
const DETAIL_LIMIT=500;

// Read all statement slices in one database snapshot. Only the detail table
// is capped; totals, categories and clusters use the full selected month.
export async function readStatement(db, requestedMonth, {checkSource=false}={}) {
 const requested = typeof requestedMonth==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : null;
 const {rows:[{statement}]} = await db.query(`
  with months as (
   select distinct date_trunc('month',tx_date::timestamp)::date as start from ledger_tx
  ), selected as (
   select start from months order by (to_char(start,'YYYY-MM')=$1) desc nulls last,start desc limit 1
  ), monthly as (
   select t.* from ledger_tx t join selected s on t.tx_date>=s.start and t.tx_date<s.start+interval '1 month'
   where t.currency='USD' and not t.pending
  ), posted as (
   select * from monthly where category<>'Transfers'
  ), amounts as (
   select cents,count(*) as n from posted where cents>0 group by cents
  ), gaps as (
   select cents,lead(cents) over(order by cents)-cents as gap from amounts
  ), boundary as (
   select cents from gaps where gap>0 order by gap desc,cents limit 1
  ), groups as (
   select coalesce(cents>(select cents from boundary),false) as upper_group,
          sum(n) as n,min(cents) as min_cents,max(cents) as max_cents
   from amounts group by 1
  )
  select json_build_object(
   'source',(select row_to_json(s) from (${sourceStateSql}) s),
   'months',coalesce((select array_agg(to_char(start,'YYYY-MM') order by start desc) from months),array[]::text[]),
   'month',coalesce((select to_char(start,'YYYY-MM') from selected),'2026-12'),
   'inflow',(select coalesce(-sum(cents) filter(where cents<0),0)::text from posted),
   'outflow',(select coalesce(sum(cents) filter(where cents>0),0)::text from posted),
   'transfers',(select count(*) from monthly where category='Transfers'),
   'postedCount',(select count(*) from posted),
   'categories',coalesce((select json_agg(json_build_array(category, amount::text) order by amount desc,category)
      from (select category,sum(cents) as amount from posted where cents>0 group by category) c),'[]'::json),
   'clusters',coalesce((select json_agg(json_build_object('count',n,'min',min_cents,'max',max_cents) order by upper_group)
      from groups),'[]'::json),
   'posted',coalesce((select json_agg(d order by d.tx_date desc,d.id) from (
      select id,tx_date::text,label,cents,category from posted order by tx_date desc,id limit $2
   ) d),'[]'::json)
  ) as statement`,[requested,DETAIL_LIMIT]);
 const cents=value=>{
  const parsed=Number(value);
  if(!Number.isSafeInteger(parsed)) throw new Error('Statement exceeds supported cent precision');
  return parsed;
 };
 const {source,...summary}=statement;
 if(checkSource) checkLedgerSource(source);
 return {...summary,inflow:cents(statement.inflow),outflow:cents(statement.outflow),
  categories:statement.categories.map(([category,amount])=>[category,cents(amount)])};
}
