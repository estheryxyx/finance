import { friendsFloat, portfolio, societyFloat, toGBP } from './analytics';
import { monthBudget, pots } from './budget';
import { thisMonth } from './format';
import type { Account, AccountKind, AppState, Bucket, Snapshot } from './types';
import { wiseBook } from './wise';

export const BUCKETS: Bucket[] = ['savings', 'investing', 'travel', 'spending'];
export const BUCKET_LABEL: Record<Bucket, string> = { savings: 'Savings', investing: 'Investing', travel: 'Travel', spending: 'Spending money' };
export const KIND_BUCKET: Record<AccountKind, Bucket> = { everyday: 'spending', savings: 'savings', investments: 'investing', wallet: 'travel' };
export const STALE_DAYS = 30;

export const bucketOfAccount = (a: Account): Bucket => a.bucket ?? KIND_BUCKET[a.kind ?? 'savings'];

export interface AccountRow {
  account: Account;
  native: number; // cash in account currency (Wise: £ value)
  cashGBP: number;
  holdingsGBP: number;
  earmarkedGBP: Partial<Record<Bucket, number>>;
  remainderGBP: number; // cash left in the account's own bucket
  staleDays?: number;
  interestYear: number;
}

export interface Move { tone: 'good' | 'warn' | 'bad' | 'accent'; text: string }

export function netWorth(state: AppState, month = thisMonth()) {
  const pf = portfolio(state);
  const wise = wiseBook(state.wise ?? [], state.fx);
  const today = Date.now();

  const buckets: Record<Bucket, { total: number; cash: number; holdings: number; parts: { label: string; gbp: number }[] }> = {
    savings: { total: 0, cash: 0, holdings: 0, parts: [] }, investing: { total: 0, cash: 0, holdings: 0, parts: [] },
    travel: { total: 0, cash: 0, holdings: 0, parts: [] }, spending: { total: 0, cash: 0, holdings: 0, parts: [] },
  };
  const add = (b: Bucket, label: string, gbp: number, holding = false) => {
    if (Math.abs(gbp) < 0.005) return;
    buckets[b].total += gbp;
    if (holding) buckets[b].holdings += gbp; else buckets[b].cash += gbp;
    buckets[b].parts.push({ label, gbp });
  };

  const rows: AccountRow[] = state.accounts.map((a) => {
    const isWise = a.provider === 'wise';
    const cashGBP = isWise ? wise.totals.value : toGBP(a.cash, a.currency, state.fx) || 0;
    const native = isWise ? wise.totals.value : a.cash;
    const holdingsGBP = pf.rows.filter((h) => h.accountId === a.id).reduce((s, h) => s + (h.valueGBPx || 0), 0);
    const rate = isWise || !a.cash ? 1 : cashGBP / a.cash; // £ per unit
    const earmarkedGBP: Partial<Record<Bucket, number>> = {};
    let left = cashGBP;
    for (const e of a.earmarks ?? []) {
      const g = Math.max(0, Math.min(left, (e.amount || 0) * rate));
      if (!g) continue;
      earmarkedGBP[e.bucket] = (earmarkedGBP[e.bucket] ?? 0) + g;
      left -= g;
      add(e.bucket, `${a.name}${e.note ? ` · ${e.note}` : ''} (earmarked)`, g);
    }
    add(bucketOfAccount(a), a.name, left);
    if (holdingsGBP) add('investing', `${a.name} holdings`, holdingsGBP, true);
    const updated = isWise || a.provider === 'trading212' ? undefined : a.updatedAt;
    return {
      account: a, native, cashGBP, holdingsGBP, earmarkedGBP, remainderGBP: left,
      staleDays: updated ? Math.floor((today - Date.parse(updated)) / 86400000) : isWise || a.provider === 'trading212' ? undefined : Infinity,
      interestYear: a.rate ? (cashGBP * a.rate) / 100 : 0,
    };
  });

  const total = rows.reduce((s, r) => s + r.cashGBP + r.holdingsGBP, 0);

  // Currency mix: by each account's currency; Wise split by its balances; holdings by their trading currency
  const mix: Record<string, number> = {};
  for (const r of rows) {
    if (r.account.provider === 'wise') for (const b of wise.book) mix[b.ccy] = (mix[b.ccy] ?? 0) + (b.value ?? b.cost);
    else mix[r.account.currency] = (mix[r.account.currency] ?? 0) + r.cashGBP;
  }
  for (const h of pf.rows) {
    const c = h.currency === 'GBX' ? 'GBP' : h.currency;
    mix[c] = (mix[c] ?? 0) + (h.valueGBPx || 0);
  }

  // Money that's spoken for, and money coming back
  const p = pots(state, month);
  const mb = monthBudget(state, month);
  const reservedRent = Math.max(0, p.rentOutstanding);
  const pending = (state.expected ?? []).filter((e) => e.status === 'pending');
  const expectedIn = pending.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
  const expectedOut = -pending.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0);
  const owedSoc = societyFloat(state.txns).outstanding;
  const owedFriends = friendsFloat(state.txns).outstanding;
  const restOfBudget = Math.max(0, mb.left);
  const committed = reservedRent + expectedOut + restOfBudget;
  const interestYear = rows.reduce((s, r) => s + r.interestYear, 0);

  // Plan vs reality → suggested moves
  const moves: Move[] = [];
  const travelHave = buckets.travel.total;
  const travelTarget = Math.max(0, p.travel);
  if (travelTarget - travelHave > 5) moves.push({ tone: 'warn', text: `Your travel fund should hold ${fmt(travelTarget)}, but only ${fmt(travelHave)} is set aside for travel. Earmark or move ${fmt(travelTarget - travelHave)}.` });
  else if (travelHave - travelTarget > 50) moves.push({ tone: 'accent', text: `${fmt(travelHave)} is set aside for travel — ${fmt(travelHave - travelTarget)} more than the plan’s travel fund. Fine if a trip is coming up.` });
  if (p.toInvest > 1) moves.push({ tone: 'accent', text: `${fmt(p.toInvest)} of side income is allocated to investing but hasn’t been moved yet — transfer it to Trading 212 or DBS.` });
  const surplus = buckets.spending.total - committed;
  if (surplus > 25) moves.push({ tone: 'good', text: `${fmt(surplus)} in your spending money isn’t needed for rent still to be billed, expected payments or the rest of this month’s budget — move it to savings.` });
  else if (surplus < -5) {
    const parts = [reservedRent > 0 && `rent still to be billed ${fmt(reservedRent)}`, expectedOut > 0 && `expected payments ${fmt(expectedOut)}`, restOfBudget > 0 && `rest of this month’s budget ${fmt(restOfBudget)}`].filter(Boolean).join(', ');
    moves.push({ tone: 'bad', text: `Your spending money is ${fmt(-surplus)} short of what’s committed (${parts}). Top up from savings before the college bill lands.` });
  }
  const stale = rows.filter((r) => r.staleDays !== undefined && r.staleDays > STALE_DAYS && r.account.provider === 'manual');
  if (stale.length) moves.push({ tone: 'warn', text: `Update ${stale.length === 1 ? 'the balance' : 'balances'} for ${stale.map((r) => r.account.name).join(', ')} — older than ${STALE_DAYS} days or never set.` });

  return {
    rows, buckets, total, mix, interestYear, pf, wise,
    reservedRent, expectedIn, expectedOut, owedSoc, owedFriends, restOfBudget, committed, surplus,
    free: total - committed, plan: p, moves,
  };
}

const fmt = (n: number) => '£' + Math.round(n).toLocaleString('en-GB');

export function snapshotNow(state: AppState): AppState {
  const nw = netWorth(state);
  const date = new Date().toISOString().slice(0, 10);
  const snap: Snapshot = {
    date, totalGBP: Math.round(nw.total * 100) / 100,
    byAccount: Object.fromEntries(nw.rows.map((r) => [r.account.id, Math.round((r.cashGBP + r.holdingsGBP) * 100) / 100])),
    buckets: Object.fromEntries(BUCKETS.map((b) => [b, Math.round(nw.buckets[b].total * 100) / 100])),
  };
  return { ...state, snapshots: [...state.snapshots.filter((x) => x.date !== date), snap].sort((a, b) => a.date.localeCompare(b.date)) };
}
