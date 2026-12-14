# Ledger — personal finance tracker

Next.js app for Vercel. Four views:

- **Overview** – monthly income vs *personal* spend (society spending and transfers stripped out), category breakdown, plan check, society float, AI monthly review.
- **Transactions** – import Chase CSV (or paste statement text and let AI extract rows), auto-categorise with rules or AI, tag society spends and reimbursements.
- **Investments** – Trading 212 via API, DBS/other holdings entered manually with Yahoo Finance prices, live GBP/SGD/USD/MYR FX, net-worth history.
- **Plan** – UK take-home calculator (2026/27), needs / treats / savings / investing split for now and after your job starts, goals, 5-year projection.

## Deploy (≈10 minutes)

1. Push this folder to a new **private** GitHub repo.
2. vercel.com → Add New → Project → import the repo (framework auto-detects as Next.js).
3. Project → Settings → Environment Variables: add the ones in `.env.example`. At minimum set `APP_PASSCODE`.
4. Optional, for laptop + phone sync: Project → Storage → Create → Upstash (Redis). It adds `KV_REST_API_URL` / `KV_REST_API_TOKEN`.
5. Redeploy. Open the site, enter your passcode.

Run locally: `npm install && npm run dev` (put keys in `.env.local`).

## Getting your data in

- **Chase**: if the app gives you a CSV, use *Import CSV*. If you only have the PDF statement, open it, select the transaction lines, copy, and use *Paste statement* (needs the Anthropic key). Re-importing the same period skips duplicates.
- **Society spends**: set the row's Type to *Society (to reclaim)* and pick the society; mark money coming back as *Reimbursement in*. Click **Rule** on a row so future imports do it automatically (e.g. `majestic` → Society / CUBWTS).
- **Trading 212**: create a key with *account data* and *portfolio* permissions only. The secret is shown once.
- **DBS**: no API, so edit units and average cost after each monthly buy. Symbol `G3B.SI` is the Amova (ex-Nikko AM) STI ETF.

## Budget (Phase 1)

- **Budget tab**: scholarship payments, the months they're spread over, rent per night and your residence dates. Ledger works out *flexible money per month* = (scholarship − rent for nights in residence) ÷ months.
- Flexible money is split by % into Groceries, Eating out, Social, Shopping, Gifts and Essentials & misc. Anything categorised **Hourly pay** tops up Groceries/Eating out that month.
- **Side income** goes to the Pot (travel fund / investing / savings) and never touches the flexible budget. **Travel** spending draws on the travel fund.
- Unspent flexible money is swept to Savings at month end.
- The college bill: categorise the payment as **Rent & college** and it settles against accrued rent.
- Upgrading from the old version maps your categories automatically and keeps a backup copy in the browser (`esther-finance-v1-backup-v1`).

## Details, parts, splits and trips (Phases 2–3)

- **Details** on any transaction (Transactions → *Details*): a Detail field (which college, what you bought), the trip, a note, splits and parts.
- **Parts**: break one payment into pieces with their own categories, e.g. a college bill = rent + Trinity formal (Social › Formals) + laundry. The remainder stays on the main category.
- **Splits**: “my share is £30” or “others owe £60”; names optional. Paybacks tagged *Friend paid back* + name are matched to that person's oldest open bills.
- **Trips tab**: add a trip with dates → Ledger suggests transactions from those days (and travel booked beforehand). Adding moves them into Travel so they come from the travel fund. Compare trips by cost per day, stay per night, food per day.
- **Overview → Term** shows Michaelmas / Lent / Easter / Long Vac totals against budget. Tap a budget row to see subcategories and details (e.g. Formals: St John's ×2 £52).

## AI without API credits

By default the ✦ buttons use **Claude chat**: they open a panel that copies a prompt (instructions + only the data for that task), you paste it into a Claude chat, then paste the reply back. Settings → AI switches to the Anthropic API if you ever add credits; with no key or credits it falls back to chat automatically.

## Net worth tab

Every account (Chase current, two Chase savers, Standard Chartered Malaysia, DBS Singapore savings, Wise, Trading 212) in £ at live rates, with interest rates, "as of" dates (flagged after 30 days) and currency mix. Each account counts in a bucket — Savings, Investing, Travel, Spending money — and part of any account can be earmarked for another bucket. Buckets are compared with your plan (travel fund, investing not yet moved, rent still to be billed) and turned into suggested moves. Each balance update records a point on the history chart.

## Wise tab

Log top-ups, conversions (amount incl. fee → amount received), money in from elsewhere, and spends. Each currency keeps an average £ cost per unit (fees included); spends are priced at that cost and appear in Transactions automatically, so your budget shows what foreign spending really cost you. Shows fees paid, your effective rate per conversion, and today's value vs what you paid. Make Chase → Wise top-ups an *Internal transfer* (Rule: "wise").

## One-offs, refunds, loans, editing categories

- **One-offs** (applications, visas, deposits): outside the monthly budget, deducted from Savings.
- **Refunds**: open the refund's Details → *Refund of…* → pick the original purchase; it copies the category, so the refund reduces that spending. Unlinked refunds sit in *Refunds (unsorted)* and still reduce your budget spend.
- **Lent money**: open the transfer's Details → *💸 Lent — they owe it all* → name the friend. It isn't your spending; their repayment (*Friend paid back*) closes it.
- **Categories** (Budget tab → Categories): add categories (budget %, one-off, income), rename or delete them and their subcategories. Renames update every transaction and rule.

## Split bills, flags and expected money

- **Split a group bill**: on an expense, click *Split / note* → pick how many people → name who owes what. Only your share counts as spend. When they pay you back, set that incoming row to *Friend paid back* and pick their name. Tick *settled* if they paid cash.
- **Not sure what something is?** Tap ⚑ and add a note. Flagged items show on the Overview and as a count on the Transactions tab.
- **Expected money** (Overview → Expected): add pay or reimbursements you're waiting for, or bills you've committed to. Imports tick them off automatically when a matching amount (±£1, within ~a month) arrives.

## Notes

- Without Redis, data lives in your browser's localStorage. Use Settings → Download backup now and then.
- Tax maths: England bands, pension treated as net-pay, bonus averaged over the year. It's an estimate, not payroll.
- `/api/t212?debug=1` returns the raw Trading 212 response if a field ever comes through wrong.
