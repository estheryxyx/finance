import { addMonths, monthsBetween, thisMonth } from './format';
import { takeHome } from './tax';
import type { Goal, Plan } from './types';

export interface ProjPoint {
  month: string;
  cash: number;
  invested: number;
  total: number;
  low: number;
  high: number;
  income: number;
}

/** Monthly income (net) at a given month under the plan. */
export function incomeAt(plan: Plan, month: string) {
  if (month < plan.jobStart) return plan.allowanceMonthly;
  const yearsIn = Math.floor(monthsBetween(plan.jobStart, month) / 12);
  const gross = plan.salaryGross * Math.pow(1 + plan.salaryGrowthPct / 100, yearsIn) * (1 + plan.bonusPct / 100);
  return takeHome(gross, plan.pensionPct, plan.studentLoan).netMonthly;
}

export function splitAt(plan: Plan, month: string) {
  return month < plan.jobStart ? plan.splitNow : plan.splitJob;
}

export function project(plan: Plan, startCash: number, startInvested: number): ProjPoint[] {
  const start = thisMonth();
  const n = plan.years * 12;
  const rc = plan.cashRatePct / 100 / 12;
  const rate = (p: number) => Math.pow(1 + p / 100, 1 / 12) - 1;
  const ri = rate(plan.investReturnPct);
  const rLow = rate(plan.investReturnPct - 4);
  const rHigh = rate(plan.investReturnPct + 4);
  let cash = startCash, inv = startInvested, low = startInvested, high = startInvested;
  const out: ProjPoint[] = [{ month: start, cash, invested: inv, total: cash + inv, low: cash + low, high: cash + high, income: incomeAt(plan, start) }];
  for (let i = 1; i <= n; i++) {
    const m = addMonths(start, i);
    const inc = incomeAt(plan, m);
    const sp = splitAt(plan, m);
    cash = cash * (1 + rc) + (inc * sp.savings) / 100;
    const add = (inc * sp.investing) / 100;
    inv = inv * (1 + ri) + add;
    low = low * (1 + rLow) + add;
    high = high * (1 + rHigh) + add;
    out.push({ month: m, cash, invested: inv, total: cash + inv, low: cash + low, high: cash + high, income: inc });
  }
  return out;
}

export function goalStatus(goal: Goal, plan: Plan) {
  const now = thisMonth();
  const monthsLeft = Math.max(1, monthsBetween(now, goal.deadline));
  const remaining = Math.max(0, goal.target - goal.saved);
  const needed = remaining / monthsLeft;
  // Average monthly amount the plan puts into this goal's bucket between now and the deadline
  let sum = 0;
  for (let i = 1; i <= monthsLeft; i++) {
    const m = addMonths(now, i);
    sum += (incomeAt(plan, m) * splitAt(plan, m)[goal.bucket]) / 100;
  }
  const available = sum / monthsLeft;
  return { monthsLeft, remaining, needed, available, onTrack: available >= needed, progress: goal.target ? goal.saved / goal.target : 0 };
}
