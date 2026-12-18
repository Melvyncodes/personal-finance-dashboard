import {openLedger} from '../lib/db.mjs';
import {summarize} from '../lib/ledger.mjs';
export const dynamic='force-dynamic';
const dollars=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
export default async function Page({searchParams}){
 const params=await searchParams;
 const db = await (globalThis.ledgerDemo ??= openLedger(process.env.DATABASE_URL));
 const result=await db.query(`select id,tx_date::text,label,cents,currency,category,pending from ledger_tx order by tx_date desc,id limit 5000`);
 const rows=result.rows, months=[...new Set(rows.map(r=>r.tx_date.slice(0,7)))];
 const month=months.includes(params.month)?params.month:months[0]||'2026-12';
 const s=summarize(rows,month);
 return <main><p className="eyebrow">SANDBOX FINANCE LAB</p><h1>Ledger Groups</h1><p>{process.env.DATABASE_URL?'PostgreSQL view • configured ledger':'Fictional fixture mode • no bank linked'}. USD only; pending entries and transfers are excluded from inflow/outflow.</p>
 <form><label htmlFor="month">Statement month</label><select id="month" name="month" defaultValue={month}>{(months.length?months:[month]).map(m=><option key={m}>{m}</option>)}</select><button>View month</button></form>
 {!rows.length&&<p role="status">Your ledger is empty. Follow the local Sandbox sync instructions to import test transactions.</p>}
 <section className="metrics" aria-label="Monthly totals"><article><h2>Inflow</h2><strong>{dollars(s.inflow)}</strong></article><article><h2>Outflow</h2><strong>{dollars(s.outflow)}</strong></article><article><h2>Net flow</h2><strong>{dollars(s.inflow-s.outflow)}</strong></article></section>
 <div className="split"><section><h2>Spending by category</h2>{!s.categories.length&&<p>No posted spending this month.</p>}<ul className="bars">{s.categories.map(([name,c])=><li key={name}><span>{name}</span><strong>{dollars(c)}</strong><progress aria-label={name+' share of spending'} value={c} max={s.outflow}/></li>)}</ul></section>
 <section><h2>Spending clusters</h2><p>The biggest gap between sorted expense amounts separates two groups. Equal amounts stay together.</p><ul>{s.clusters.map((c,i)=><li key={i}>{c.length} expense{c.length===1?'':'s'}: {dollars(c[0].cents)} to {dollars(c.at(-1).cents)}</li>)}</ul></section></div>
 <section><h2>Posted transactions</h2><p>{s.transfers} transfer(s) hidden. Inflows show as positive.</p><div className="scroll"><table><thead><tr><th>Date</th><th>Merchant</th><th>Category</th><th>Cash flow</th></tr></thead><tbody>{s.posted.map(r=><tr key={r.id}><td>{r.tx_date}</td><td>{r.label}</td><td>{r.category}</td><td>{dollars(-r.cents)}</td></tr>)}</tbody></table></div></section>
 </main>
}
