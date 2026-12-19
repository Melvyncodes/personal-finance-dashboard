# Ledger Groups | Full-stack portfolio build

A read-only monthly spending lab. The Next.js dashboard summarizes imported Plaid Sandbox transactions from PostgreSQL. A default fictional ledger uses an embedded, ephemeral PostgreSQL engine (PGlite) to make the experience easy to review locally.

## Try the portfolio build without credentials

Install Node.js 22 or newer, then run from this directory:

```bash
npm ci
npm test
npm run dev
```

Open http://127.0.0.1:3000 and switch the statement month. December shows $2,100 inflow, $989.45 outflow and two expense clusters; November has a smaller set. A deterministic largest-gap split compares expense amounts, not recurring patterns or budget recommendations. Amounts are integer cents; totals omit transfers, pending entries and other currencies. Positive Plaid amounts are outflows. Negative amounts are inflows, which can include refunds. The latest 500 posted USD detail rows are shown; totals and clusters include the entire month.

## Import data from Plaid Sandbox

1. Start a private local PostgreSQL database and copy `.env.example` to `.env.local`. Fill in `DATABASE_URL` (example shape: `postgresql://USER:PASSWORD@127.0.0.1:5432/ledger_lab`) and the test credentials from your Plaid Sandbox dashboard. The first app run/sync initializes the tables; use a dedicated empty database for one Sandbox item. Nothing here connects to production Plaid. Stop older importer processes before upgrading.
2. Run `npm run sync -- --create-sandbox` to create a synthetic item and exchange its public token. The access token is written to an ignored local file with mode 0600. Copy only the variable from `.env.sandbox-token` into `.env.local` privately (do not commit either file or paste credentials into chat).
3. Run `npm run sync`. A low or zero count on a new item is normal while Plaid prepares sample data; rerun later. Run `npm run dev` and open the dashboard.
4. Run sync again to apply modifications/removals. The importer retries a pagination mutation from the original cursor, then commits all pages and the new cursor in one database transaction. A racing stale cursor cannot overwrite a newer one. A successful sync locks the database to that Sandbox item, including a sync with zero transactions. A different item, multiple legacy cursors, or transactions without a legacy cursor are rejected without moving or deleting existing data. Use a new dedicated database in those cases. A legacy database with one cursor can continue with that same item.

The [Plaid Sandbox API](https://plaid.com/docs/api/sandbox/) and [Transactions Sync guide](https://plaid.com/docs/transactions/add-to-app/) describe the credentials, initial delay and cursor semantics. No provider credentials are supplied with the repository; the automated tests use mock HTTP pages, not a live Plaid account. No account-link flow, webhooks, hosted banking data, access controls for multi-user use, or financial advice. Keep the dev server local. For a deployable sample page with no account/data, see the static GitHub Pages calculator retained at the repository root.

## Evidence

`npm test` exercises calendar totals, type validation, PostgreSQL commit/rollback and cursor checks, and a mock of Plaid's pagination mutation. `npm run build` compiles the Next.js app. Files under `lib/` separate the Sandbox client, PostgreSQL adapter, and calculations.

### Native PostgreSQL regression

Run the batch rollback, statement, and concurrent first-import tests against a throwaway local PostgreSQL database:
`LEDGER_TEST_DATABASE_URL=postgres://localhost/ledger_test npm test`. The ordinary
test run uses in-memory PGlite and skips the optional native PostgreSQL cases.
The regression checks that an invalid Plaid API amount or pending flag aborts both
the transaction batch and its cursor update, even after a valid row was written.

The full-stack statement picker includes every month present in the ledger.
The dashboard computes totals, categories, transfers and spending clusters from
the entire selected month. Only the detail table is capped (latest 500 posted
USD rows, with an explicit count when truncated).
