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

## Notes

- Without Redis, data lives in your browser's localStorage. Use Settings → Download backup now and then.
- Tax maths: England bands, pension treated as net-pay, bonus averaged over the year. It's an estimate, not payroll.
- `/api/t212?debug=1` returns the raw Trading 212 response if a field ever comes through wrong.
