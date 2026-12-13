import { monthStats, type MonthStats } from './analytics';
import { flexCats } from './categories';
import { addMonths, monthsBetween, thisMonth } from './format';
import type { AppState, BudgetConfig } from './types';

const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Nights charged per month (YYYY-MM → nights), from residence periods. A night belongs to the date you sleep there. */
export function nightsByMonth(b: BudgetConfig): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of b.residence) {
    const a = Date.parse(r.from), z = Date.parse(r.to);
    if (!(a < z)) continue;
    for (let t = a; t < z; t += DAY) {
      const m = iso(t).slice(0, 7);
      out[m] = (out[m] ?? 0) + 1;
    }
  }
  return out;
}

export const residenceNights = (r: { from: string; to: string }) => Math.max(0, Math.round((Date.parse(r.to) - Date.parse(r.from)) / DAY));

export function spreadWindow(b: BudgetConfig) {
  return Array.from({ length: b.spreadMonths }, (_, i) => addMonths(b.spreadFrom, i));
}

/** The year's sums: scholarship − rent commitment, spread evenly. */
export function yearPlan(b: BudgetConfig) {
  const months = spreadWindow(b);
  const nights = nightsByMonth(b);
  const scholarship = b.scholarship.reduce((a, p) => a + (p.amount || 0), 0);
  const totalNights = months.reduce((a, m) => a + (nights[m] ?? 0), 0);
  const rent = totalNights * b.dailyRent;
  const flexYear = scholarship - rent;
  return { months, nights, scholarship, totalNights, rent, flexYear, flexMonthly: months.length ? flexYear / months.length : 0, estimated: b.residence.some((r) => r.estimated) };
}

export interface BudgetLine { name: string; pct: number; budget: number; spent: number; left: number; topUp: number; subs: Record<string, number>; details: Record<string, { v: number; n: number }> }

export interface MonthBudget {
  month: string;
  inWindow: boolean;
  base: number; // flexible money from the scholarship
  hourly: number; // hourly pay this month (tops up food)
  total: number; // base + hourly
  lines: BudgetLine[];
  uncategorised: number; // all unsorted categories together
  otherRows: { name: string; spent: number }[]; // Uncategorised, Refunds (unsorted), …
  oneoff: number;
  spent: number; // flexSpend
  left: number;
  elapsed: number; // 0–1 share of the month gone
  rentAccrued: number;
  nights: number;
  rentPaid: number;
  side: number; // side income received → the pot
  pot: { travel: number; investing: number; savings: number };
  travelSpend: number;
  stats: MonthStats;
}

export function monthBudget(state: AppState, month: string, plan = yearPlan(state.budget)): MonthBudget {
  const b = state.budget;
  const stats = monthStats(state.txns, month, state.cats);
  const inWindow = plan.months.includes(month);
  const base = inWindow ? plan.flexMonthly : 0;
  const hourly = stats.incomeBy['Hourly pay'] ?? 0;
  const g = b.hourlyToGroceriesPct / 100;
  const lines: BudgetLine[] = flexCats(state.cats).map((c) => {
    const pct = b.flexPct[c.name] ?? 0;
    const topUp = c.name === 'Groceries' ? hourly * g : c.name === 'Eating out' ? hourly * (1 - g) : 0;
    const budget = (base * pct) / 100 + topUp;
    const spent = stats.byCategory[c.name] ?? 0;
    return { name: c.name, pct, budget, spent, left: budget - spent, topUp, subs: stats.bySub[c.name] ?? {}, details: stats.byDetail[c.name] ?? {} };
  });
  const otherRows = state.cats.filter((c) => c.kind === 'other').map((c) => ({ name: c.name, spent: stats.byCategory[c.name] ?? 0 })).filter((r) => Math.abs(r.spent) > 0.005);
  const uncategorised = otherRows.reduce((a, r) => a + r.spent, 0);
  const total = base + hourly;
  const now = thisMonth();
  let elapsed = 1;
  if (month > now) elapsed = 0;
  else if (month === now) {
    const d = new Date();
    elapsed = d.getDate() / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  }
  const nights = plan.nights[month] ?? 0;
  const side = stats.incomeBy['Side income'] ?? 0;
  return {
    month, inWindow, base, hourly, total, lines, uncategorised, otherRows, oneoff: stats.oneoffSpend,
    spent: stats.flexSpend, left: total - stats.flexSpend, elapsed,
    rentAccrued: nights * b.dailyRent, nights, rentPaid: stats.rentPaid,
    side, pot: { travel: (side * b.pot.travel) / 100, investing: (side * b.pot.investing) / 100, savings: (side * b.pot.savings) / 100 },
    travelSpend: stats.travelSpend, stats,
  };
}

/** Running balances from the start of the scholarship year up to and including `upTo`. */
export function pots(state: AppState, upTo: string) {
  const plan = yearPlan(state.budget);
  const start = state.budget.spreadFrom;
  const now = thisMonth();
  let travel = 0, investAlloc = 0, invested = 0, savings = 0, swept = 0, rentAccrued = 0, rentPaid = 0, oneoffs = 0;
  const n = monthsBetween(start, upTo);
  const history: { month: string; travel: number; savings: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const m = addMonths(start, i);
    const mb = monthBudget(state, m, plan);
    travel += mb.pot.travel - mb.travelSpend;
    investAlloc += mb.pot.investing;
    invested += mb.stats.movedInvesting;
    savings += mb.pot.savings - mb.oneoff;
    oneoffs += mb.oneoff;
    // Sweep only finished months: what's left of the flexible budget goes to savings (an overspend comes out of it).
    if (state.budget.sweep && m < now && mb.inWindow) { savings += mb.left; swept += mb.left; }
    rentAccrued += mb.rentAccrued;
    rentPaid += mb.rentPaid;
    history.push({ month: m, travel, savings });
  }
  // Travel bookings made before the scholarship year still draw on the fund
  return { travel, investAlloc, invested, toInvest: investAlloc - invested, savings, swept, oneoffs, rentAccrued, rentPaid, rentOutstanding: rentAccrued - rentPaid, history };
}

/** Cambridge terms by month: Michaelmas Oct–Dec, Lent Jan–Mar, Easter Apr–Jun, Long Vacation Jul–Sep. */
export function termOf(month: string) {
  const [y, m] = month.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const mk = (yy: number, ms: number[]) => ms.map((x) => `${yy}-${pad(x)}`);
  if (m >= 10) return { name: `Michaelmas ${y}`, months: mk(y, [10, 11, 12]) };
  if (m <= 3) return { name: `Lent ${y}`, months: mk(y, [1, 2, 3]) };
  if (m <= 6) return { name: `Easter ${y}`, months: mk(y, [4, 5, 6]) };
  return { name: `Long Vacation ${y}`, months: mk(y, [7, 8, 9]) };
}

/** Several months added together (e.g. a term), in the same shape as a single month. */
export function periodBudget(state: AppState, months: string[]): MonthBudget {
  const plan = yearPlan(state.budget);
  const parts = months.map((m) => monthBudget(state, m, plan));
  const first = parts[0];
  const sum = (f: (x: MonthBudget) => number) => parts.reduce((a, x) => a + f(x), 0);
  const lines = first.lines.map((l, i) => {
    const subs: Record<string, number> = {};
    const details: Record<string, { v: number; n: number }> = {};
    for (const x of parts) {
      for (const [k, v] of Object.entries(x.lines[i].subs)) subs[k] = (subs[k] ?? 0) + v;
      for (const [k, d] of Object.entries(x.lines[i].details)) details[k] = { v: (details[k]?.v ?? 0) + d.v, n: (details[k]?.n ?? 0) + d.n };
    }
    const budget = parts.reduce((a, x) => a + x.lines[i].budget, 0);
    const spent = parts.reduce((a, x) => a + x.lines[i].spent, 0);
    return { ...l, budget, spent, left: budget - spent, topUp: parts.reduce((a, x) => a + x.lines[i].topUp, 0), subs, details };
  });
  const total = sum((x) => x.total);
  const spent = sum((x) => x.spent);
  return {
    month: months[0], inWindow: parts.some((x) => x.inWindow), base: sum((x) => x.base), hourly: sum((x) => x.hourly), total, lines,
    uncategorised: sum((x) => x.uncategorised), oneoff: sum((x) => x.oneoff),
    otherRows: Object.entries(parts.flatMap((x) => x.otherRows).reduce((a, r) => ({ ...a, [r.name]: (a[r.name] ?? 0) + r.spent }), {} as Record<string, number>)).map(([name, spent]) => ({ name, spent })),
    spent, left: total - spent, elapsed: sum((x) => x.elapsed) / parts.length,
    rentAccrued: sum((x) => x.rentAccrued), nights: sum((x) => x.nights), rentPaid: sum((x) => x.rentPaid), side: sum((x) => x.side),
    pot: { travel: sum((x) => x.pot.travel), investing: sum((x) => x.pot.investing), savings: sum((x) => x.pot.savings) },
    travelSpend: sum((x) => x.travelSpend), stats: first.stats,
  };
}
