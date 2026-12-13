import { bucketOf, catKind, DEFAULT_CATS } from './categories';
import { wiseBook } from './wise';
import { addMonths, monthKey } from './format';
import type { AppState, CategoryDef, Expected, Txn } from './types';

/** What other people owe on a split expense (only counts on money you paid out). */
export const othersShare = (t: Txn) => (t.amount < 0 && t.split?.length ? t.split.reduce((a, p) => a + (p.amount || 0), 0) : 0);
/** Your own share of an expense, as a positive number. */
export const myShare = (t: Txn) => Math.max(0, -t.amount - othersShare(t));

export interface Alloc { category: string; sub?: string; detail?: string; v: number }
/**
 * How a personal transaction lands in categories, as *your* money.
 * Expenses: line items take their part, the remainder stays on the main category; everything is scaled to your share after splits.
 * Money in on a spending category is a refund (negative v).
 */
export function allocations(t: Txn): Alloc[] {
  if (t.amount >= 0) return [{ category: t.category, sub: t.sub, detail: t.detail, v: -t.amount }];
  const total = -t.amount;
  const scale = total > 0 ? myShare(t) / total : 0;
  const lines = (t.lines ?? []).filter((l) => l.amount > 0 && l.category);
  const used = lines.reduce((a, l) => a + l.amount, 0);
  const out: Alloc[] = lines.map((l) => ({ category: l.category, sub: l.sub, detail: l.detail, v: l.amount * scale }));
  const rest = total - used;
  if (rest > 0.004) out.push({ category: t.category, sub: t.sub, detail: t.detail, v: rest * scale });
  return out;
}

export interface MonthStats {
  month: string;
  income: number; // all personal income (scholarship, side, hourly, other)
  incomeBy: Record<string, number>;
  spend: number; // all your own spending (flex + rent + travel + unsorted), after splits and refunds
  flexSpend: number; // spending that counts against the flexible budget (incl. Uncategorised)
  travelSpend: number;
  rentPaid: number;
  oneoffSpend: number; // outside the budget, comes out of savings
  rawOut: number; // everything that left the account
  society: number;
  reimbursed: number;
  invested: number; // net transfers out (investing + savings + internal)
  movedInvesting: number;
  movedSavings: number;
  fronted: number;
  flagged: number;
  flaggedAmount: number;
  net: number; // income - spend
  savingsRate: number;
  needs: number;
  treats: number;
  other: number;
  byCategory: Record<string, number>;
  bySub: Record<string, Record<string, number>>;
  byDetail: Record<string, Record<string, { v: number; n: number }>>; // category -> "sub › detail" -> total & count
}

export function monthStats(txns: Txn[], month: string, cats: CategoryDef[] = DEFAULT_CATS): MonthStats {
  const s: MonthStats = {
    month, income: 0, incomeBy: {}, spend: 0, flexSpend: 0, travelSpend: 0, rentPaid: 0, oneoffSpend: 0, rawOut: 0, society: 0, reimbursed: 0,
    invested: 0, movedInvesting: 0, movedSavings: 0, fronted: 0, flagged: 0, flaggedAmount: 0, net: 0,
    savingsRate: 0, needs: 0, treats: 0, other: 0, byCategory: {}, bySub: {}, byDetail: {},
  };
  for (const t of txns) {
    if (monthKey(t.date) !== month) continue;
    if (t.amount < 0) s.rawOut += -t.amount;
    if (t.flagged) { s.flagged++; s.flaggedAmount += Math.abs(t.amount); }
    switch (t.kind) {
      case 'personal': {
        const k = catKind(cats, t.category);
        if (k === 'income') {
          s.income += t.amount;
          s.incomeBy[t.category] = (s.incomeBy[t.category] ?? 0) + t.amount;
          break;
        }
        if (k === 'transfer') {
          s.invested -= t.amount;
          if (t.category === 'Investing') s.movedInvesting -= t.amount;
          if (t.category === 'Savings') s.movedSavings -= t.amount;
          break;
        }
        // spending: money out = your share (split across line items); money in = a refund that reduces it
        if (t.amount < 0) s.fronted += othersShare(t);
        for (const a of allocations(t)) {
          const ak = catKind(cats, a.category);
          if (ak === 'income' || ak === 'transfer' || ak === 'society' || ak === 'payback') continue;
          const v = a.v;
          s.spend += v;
          s.byCategory[a.category] = (s.byCategory[a.category] ?? 0) + v;
          const sb = (s.bySub[a.category] ??= {});
          sb[a.sub || '—'] = (sb[a.sub || '—'] ?? 0) + v;
          if (a.detail) {
            const bd = (s.byDetail[a.category] ??= {});
            const key = `${a.sub || '—'} › ${a.detail.trim()}`;
            bd[key] = { v: (bd[key]?.v ?? 0) + v, n: (bd[key]?.n ?? 0) + 1 };
          }
          if (ak === 'flex' || ak === 'other') s.flexSpend += v;
          else if (ak === 'travel') s.travelSpend += v;
          else if (ak === 'fixed') s.rentPaid += v;
          else if (ak === 'oneoff') s.oneoffSpend += v;
          s[bucketOf(a.category)] += v;
        }
        break;
      }
      case 'society':
        if (t.amount < 0) s.society += -t.amount;
        else s.reimbursed += t.amount;
        break;
      case 'reimbursement':
        s.reimbursed += t.amount;
        break;
      case 'payback':
        break;
      case 'transfer':
        s.invested -= t.amount;
        if (t.category === 'Investing') s.movedInvesting -= t.amount;
        if (t.category === 'Savings') s.movedSavings -= t.amount;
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

/** Friends float: what people owe you on split bills, minus what they've paid back. */
export function friendsFloat(txns: Txn[]) {
  const per: Record<string, { owed: number; back: number; items: { date: string; description: string; amount: number }[] }> = {};
  const key = (n: string) => n.trim().toLowerCase();
  const names: Record<string, string> = {};
  for (const t of txns) {
    if (t.amount < 0 && t.kind === 'personal' && t.split) {
      for (const p of t.split) {
        if (!p.amount || p.settled) continue;
        const nm = p.name?.trim() || 'Unnamed (group)';
        const k = key(nm); names[k] ??= nm;
        per[k] ??= { owed: 0, back: 0, items: [] };
        per[k].owed += p.amount;
        per[k].items.push({ date: t.date, description: t.description, amount: p.amount });
      }
    }
    if (t.kind === 'payback' && t.amount > 0) {
      const k = key(t.person || 'Unassigned'); names[k] ??= (t.person || 'Unassigned').trim();
      per[k] ??= { owed: 0, back: 0, items: [] };
      per[k].back += t.amount;
    }
  }
  const rows = Object.entries(per).map(([k, v]) => ({ person: names[k], ...v, outstanding: v.owed - v.back })).sort((a, b) => b.outstanding - a.outstanding);
  return { rows, outstanding: rows.reduce((a, r) => a + Math.max(0, r.outstanding), 0) };
}

/** Per split bill: who owes what and how much of it has been paid back (paybacks applied oldest bill first, per person). */
export function billStatus(txns: Txn[]) {
  const key = (n: string) => n.trim().toLowerCase();
  const back: Record<string, number> = {};
  for (const t of txns) if (t.kind === 'payback' && t.amount > 0 && t.person) back[key(t.person)] = (back[key(t.person)] ?? 0) + t.amount;
  const out = new Map<string, { name: string; owed: number; paid: number }[]>();
  const bills = txns.filter((t) => t.amount < 0 && t.kind === 'personal' && t.split?.length).sort((a, b) => a.date.localeCompare(b.date));
  for (const t of bills) {
    out.set(t.id, t.split!.map((p) => {
      if (!p.amount) return { name: p.name || '', owed: 0, paid: 0 };
      if (!p.name?.trim()) return { name: 'Unnamed (group)', owed: p.amount, paid: p.settled ? p.amount : 0 };
      if (p.settled) return { name: p.name, owed: p.amount, paid: p.amount };
      const k = key(p.name);
      const pay = Math.min(p.amount, back[k] ?? 0);
      back[k] = (back[k] ?? 0) - pay;
      return { name: p.name, owed: p.amount, paid: pay };
    }));
  }
  return out;
}

/** Everything about one trip, in your money (after splits and line items). */
export function tripStats(txns: Txn[], tripId: string, cats: CategoryDef[] = DEFAULT_CATS) {
  const list = txns.filter((t) => t.tripId === tripId && t.kind === 'personal').sort((a, b) => a.date.localeCompare(b.date));
  const bySub: Record<string, number> = {};
  let total = 0, fronted = 0;
  for (const t of list) {
    if (t.amount < 0) fronted += othersShare(t);
    for (const a of allocations(t)) {
      const k = catKind(cats, a.category);
      if (k === 'income' || k === 'transfer') continue;
      total += a.v;
      const key = a.category === 'Travel' ? a.sub || 'Other' : a.category;
      bySub[key] = (bySub[key] ?? 0) + a.v;
    }
  }
  const status = billStatus(txns);
  let stillOwed = 0;
  for (const t of list) for (const p of status.get(t.id) ?? []) stillOwed += Math.max(0, p.owed - p.paid);
  return { list, total, bySub, fronted, stillOwed };
}

export function knownDetails(txns: Txn[], category?: string) {
  const count: Record<string, number> = {};
  for (const t of txns) {
    if (t.detail && (!category || t.category === category)) count[t.detail] = (count[t.detail] ?? 0) + 1;
    for (const l of t.lines ?? []) if (l.detail && (!category || l.category === category)) count[l.detail] = (count[l.detail] ?? 0) + 1;
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1]).map(([d]) => d);
}

export function knownPeople(txns: Txn[]) {
  const set = new Set<string>();
  for (const t of txns) {
    t.split?.forEach((p) => p.name && set.add(p.name.trim()));
    if (t.person) set.add(t.person.trim());
  }
  return [...set].sort();
}

const dayDiff = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;

/** Tick off pending expected items that a real transaction now covers (same direction, within £1, −7…+30 days). */
export function matchExpected(expected: Expected[], txns: Txn[]): { expected: Expected[]; matched: number } {
  const used = new Set(expected.map((e) => e.matchedTxnId).filter(Boolean));
  let matched = 0;
  const out = expected.map((e) => {
    if (e.status !== 'pending') return e;
    const hit = txns
      .filter((t) => !used.has(t.id) && Math.sign(t.amount) === Math.sign(e.amount) && Math.abs(Math.abs(t.amount) - Math.abs(e.amount)) <= 1)
      .map((t) => ({ t, d: dayDiff(e.date, t.date) }))
      .filter((x) => x.d >= -7 && x.d <= 30)
      .sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0];
    if (!hit) return e;
    used.add(hit.t.id);
    matched++;
    return { ...e, status: 'done' as const, matchedTxnId: hit.t.id };
  });
  return { expected: out, matched };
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
  const wiseValue = state.accounts.some((a) => a.provider === 'wise') ? wiseBook(state.wise ?? [], state.fx).totals.value : 0;
  for (const a of state.accounts) {
    const c = a.provider === 'wise' ? wiseValue : toGBP(a.cash, a.currency, state.fx) || 0;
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
