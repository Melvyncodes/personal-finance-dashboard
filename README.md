# Ledger Groups

Enter one transaction per line. Positive amounts are income. Expenses are grouped by size using the largest gap between amounts.

Click Summarize ledger with the sample entries. Pay adds 180000 cents to income. Books, Food and Rent spend 9000, 12500 and 70000 cents. The biggest jump is between Food and Rent. The page displays $915.00 spent, a balance increase of $885.00, and Rent alone in the higher group.

## How it works

The parser inside analyze reads the label and signed dollar amount on each line. It converts the decimal digits to cents before adding them, so a ten-cent purchase counts as exactly ten cents. A minus sign marks spending. The function sorts expenses from smallest to largest, then finds the biggest jump between neighbors. The first largest gap wins a tie. Equal expenses stay together. These groups describe this particular ledger and can shift when you add a purchase.

The browser processes input in memory. Refreshing restores the sample. No accounts, API keys or dependencies.

## Run locally

From the repository root, run `python -m http.server 8000 --bind 127.0.0.1` and visit http://localhost:8000/. Run `node --test` with Node 22 or later for the model tests.

## Files and limits

Read index.html for the form, model.mjs for the calculations and app.mjs for the display. USD only. Labels cannot contain commas. Enter up to 1,000 rows with at most eight whole-dollar digits and two decimal places. No account connection, budget forecast or persistent ledger.

## Design reference

[Actual Budget's report dashboard](https://actualbudget.org/docs/reports/) informed the balance summary and spending breakdown. Ledger Groups uses an editable text ledger and compares expenses by amount.

## Full-stack portfolio build

The original GitHub Pages calculator above remains available. The [Next.js/PostgreSQL edition](full-stack/) adds selectable statement months, Plaid Sandbox transaction import, category breakdowns, spending clusters, and a fixture mode that needs no credentials.
