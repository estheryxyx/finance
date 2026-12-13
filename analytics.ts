import { bucketOf } from './categories';
import { addMonths, monthKey } from './format';
import type { AppState, Txn } from './types';

export interface MonthStats {
  month: string;
  income: number; // personal income only
  spend: number; // true personal spend (positive number)
  rawOut: number; // everything that left the account, incl. society + transfers
  society: number; // society spend paid on your card
  reimbursed: number; // society money received back
  invested: number; // transfers out to investing/savings
  net: number; // income - spend
  savingsRate: number;
  needs: number;
  treats: number;
  other: number;
  byCategory: Record<string, number>;
}

export function monthStats(txns: Txn[], month: string): MonthStats {
  const s: MonthStats = {
    month, income: 0, spend: 0, rawOut: 0, society: 0, reimbursed: 0, invested: 0, net: 0,
    savingsRate: 0, needs: 0, treats: 0, other: 0, byCategory: {},
  };
  for (const t of txns) {
    if (monthKey(t.date) !== month) continue;
    if (t.amount < 0) s.rawOut += -t.amount;
    switch (t.kind) {
      case 'personal':
        if (t.amount > 0) s.income += t.amount;
        else {
          const v = -t.amount;
          s.spend += v;
          s.byCategory[t.category] = (s.byCategory[t.category] ?? 0) + v;
          s[bucketOf(t.category)] += v;
        }
        break;
      case 'society':
        if (t.amount < 0) s.society += -t.amount;
        else s.reimbursed += t.amount; // a refund into a society line
        break;
      case 'reimbursement':
        s.reimbursed += t.amount;
        break;
      case 'transfer':
        if (t.amount < 0) s.invested += -t.amount;
        else s.invested -= t.amount;
        break;
    }
  }
  s.net = s.income - s.spend;
  s.savingsRate = s.income > 0 ? s.net / s.income : 0;
  return s;
}

export function lastMonths(end: string, n: number) {
  return Array.from({ length: n }, (_, i) => addMonths(end, i - n + 1));
}

/** Society float: what you've paid for societies minus what's come back, per society. */
export function societyFloat(txns: Txn[]) {
  const per: Record<string, { paid: number; back: number }> = {};
  for (const t of txns) {
    if (t.kind !== 'society' && t.kind !== 'reimbursement') continue;
    const k = t.society || 'Unassigned';
    per[k] ??= { paid: 0, back: 0 };
    if (t.amount < 0) per[k].paid += -t.amount;
    else per[k].back += t.amount;
  }
  const rows = Object.entries(per).map(([society, v]) => ({ society, ...v, outstanding: v.paid - v.back }));
  return { rows, outstanding: rows.reduce((a, r) => a + r.outstanding, 0) };
}

export function toGBP(amount: number, ccy: string, fx: Record<string, number>) {
  if (ccy === 'GBP') return amount;
  if (ccy === 'GBX') return amount / 100;
  const rate = fx[ccy];
  return rate ? amount / rate : NaN;
}

export function portfolio(state: AppState) {
  const byAccount: Record<string, number> = {};
  let value = 0;
  let cost = 0;
  const rows = state.holdings.map((h) => {
    const acct = state.accounts.find((a) => a.id === h.accountId);
    const v = h.valueGBP ?? toGBP((h.price ?? h.avgCost) * h.quantity, h.currency, state.fx);
    const c = h.costGBP ?? toGBP(h.avgCost * h.quantity, h.currency, state.fx);
    value += v || 0;
    cost += c || 0;
    if (acct) byAccount[acct.id] = (byAccount[acct.id] ?? 0) + (v || 0);
    return { ...h, accountName: acct?.name ?? '?', valueGBPx: v, costGBPx: c, pnl: v - c };
  });
  let cash = 0;
  for (const a of state.accounts) {
    const c = toGBP(a.cash, a.currency, state.fx) || 0;
    cash += c;
    byAccount[a.id] = (byAccount[a.id] ?? 0) + c;
  }
  return { rows, value, cost, cash, total: value + cash, pnl: value - cost, byAccount };
}

/** Average of the last n *complete* months that have any data. */
export function recentAverage(txns: Txn[], current: string, n = 3) {
  const months = lastMonths(addMonths(current, -1), 12)
    .reverse()
    .map((m) => monthStats(txns, m))
    .filter((m) => m.income + m.spend > 0)
    .slice(0, n);
  if (!months.length) return null;
  const avg = (k: 'income' | 'spend' | 'needs' | 'treats' | 'other') => months.reduce((a, m) => a + m[k], 0) / months.length;
  return { months: months.length, income: avg('income'), spend: avg('spend'), needs: avg('needs'), treats: avg('treats'), other: avg('other') };
}
