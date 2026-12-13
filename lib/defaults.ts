import { DEFAULT_CATS, DEFAULT_RULES } from './categories';
import { addMonths, thisMonth } from './format';
import type { Account, AppState, BudgetConfig, Txn } from './types';

export const SOCIETIES = [
  'CUBWTS',
  'Travel Society',
  'Consulting Society',
  'Cutty Sark',
  'Magdalene JCR',
  'CUVCPE',
];

// Placeholder residence periods (typical Cambridge normal periods of residence 2026/27) until real dates are entered.
export function defaultBudget(): BudgetConfig {
  return {
    scholarship: [
      { id: 's1', label: 'Michaelmas 2026', date: '2026-10-01', amount: 3720 },
      { id: 's2', label: 'Lent 2027', date: '2027-01-05', amount: 3720 },
      { id: 's3', label: 'Easter 2027', date: '2027-04-17', amount: 3720 },
    ],
    spreadFrom: '2026-10',
    spreadMonths: 12,
    dailyRent: 29.94,
    residence: [
      { id: 'r1', label: 'Michaelmas 2026', from: '2026-10-03', to: '2026-12-12', estimated: true },
      { id: 'r2', label: 'Lent 2027', from: '2027-01-09', to: '2027-03-20', estimated: true },
      { id: 'r3', label: 'Easter 2027', from: '2027-04-17', to: '2027-06-26', estimated: true },
    ],
    flexPct: { Groceries: 35, 'Eating out': 15, Social: 20, Shopping: 10, Gifts: 5, 'Essentials & misc': 15 },
    hourlyToGroceriesPct: 70,
    pot: { travel: 30, investing: 20, savings: 50 },
    sweep: true,
  };
}

export const DEFAULT_ACCOUNTS: Account[] = [
  { id: 'chase', name: 'Chase current', currency: 'GBP', provider: 'manual', cash: 0, kind: 'everyday', bucket: 'spending' },
  { id: 'chase-saver-1', name: 'Chase saver', currency: 'GBP', provider: 'manual', cash: 0, kind: 'savings', bucket: 'savings' },
  { id: 'chase-saver-2', name: 'Chase saver 2', currency: 'GBP', provider: 'manual', cash: 0, kind: 'savings', bucket: 'savings' },
  { id: 'scb-my', name: 'Standard Chartered Malaysia', currency: 'MYR', provider: 'manual', cash: 0, kind: 'savings', bucket: 'savings' },
  { id: 'dbs', name: 'DBS Singapore savings', currency: 'SGD', provider: 'manual', cash: 0, kind: 'savings', bucket: 'savings' },
  { id: 'wise', name: 'Wise', currency: 'GBP', provider: 'wise', cash: 0, kind: 'wallet', bucket: 'travel' },
  { id: 't212', name: 'Trading 212', currency: 'GBP', provider: 'trading212', cash: 0, kind: 'investments', bucket: 'investing' },
];

export function defaultState(): AppState {
  return {
    version: 4,
    updatedAt: 0,
    txns: [],
    expected: [],
    trips: [],
    wise: [],
    rules: DEFAULT_RULES,
    cats: DEFAULT_CATS,
    budget: defaultBudget(),
    societies: SOCIETIES,
    accounts: DEFAULT_ACCOUNTS.map((a) => ({ ...a })),
    holdings: [
      { id: 'h-sti', accountId: 'dbs', symbol: 'G3B.SI', name: 'Amova Singapore STI ETF', quantity: 0, avgCost: 0, currency: 'SGD' },
    ],
    fx: { GBP: 1, SGD: 1.72, USD: 1.33, MYR: 5.6, EUR: 1.17 },
    snapshots: [],
    goals: [
      { id: 'g1', name: 'Emergency fund (3 months of London costs)', target: 7500, saved: 0, deadline: '2028-06', bucket: 'savings' },
      { id: 'g2', name: 'Investment portfolio', target: 15000, saved: 0, deadline: '2029-12', bucket: 'investing' },
    ],
    plan: {
      allowanceMonthly: 750,
      jobStart: '2027-09',
      salaryGross: 54000,
      salaryConfirmed: false,
      bonusPct: 5,
      pensionPct: 5,
      studentLoan: 'none',
      salaryGrowthPct: 6,
      cashRatePct: 4,
      investReturnPct: 6,
      years: 5,
      splitNow: { needs: 55, treats: 20, savings: 15, investing: 10 },
      splitJob: { needs: 50, treats: 15, savings: 15, investing: 20 },
    },
    aiSummaries: {},
  };
}

/** Deterministic example data so the charts have something to show before your first import. */
export function demoTxns(): Txn[] {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out: Txn[] = [];
  const end = thisMonth();
  let id = 0;
  const add = (m: string, day: number, description: string, amount: number, category: string, kind: Txn['kind'] = 'personal', society?: string, sub?: string) =>
    out.push({ id: `demo${id++}`, date: `${m}-${String(day).padStart(2, '0')}`, description, amount: Math.round(amount * 100) / 100, category, sub, kind, society, source: 'demo' });

  for (let k = -6; k <= 0; k++) {
    const m = addMonths(end, k);
    add(m, 1, 'Side work pay', 750, 'Side income');
    for (let i = 0; i < 7; i++) add(m, 2 + i * 4, ['Sainsbury\'s', 'Tesco Express', 'Aldi', 'Co-op'][i % 4], -(12 + rnd() * 28), 'Groceries', 'personal', undefined, 'Supermarket');
    for (let i = 0; i < 6; i++) add(m, 3 + i * 4, ['Pret A Manger', 'Fitzbillies', 'Costa'][i % 3], -(3 + rnd() * 5), 'Eating out', 'personal', undefined, 'Coffee & snacks');
    for (let i = 0; i < 3; i++) add(m, 5 + i * 8, ['Dishoom', 'Nando\'s', 'Deliveroo'][i], -(15 + rnd() * 25), 'Eating out', 'personal', undefined, 'Restaurants');
    add(m, 6, 'Trainline', -(18 + rnd() * 40), 'Essentials & misc', 'personal', undefined, 'Transport');
    add(m, 9, 'Spotify', -11.99, 'Essentials & misc', 'personal', undefined, 'Subscriptions');
    add(m, 9, 'Claude.ai subscription', -18, 'Essentials & misc', 'personal', undefined, 'Subscriptions');
    add(m, 12, 'giffgaff', -10, 'Essentials & misc', 'personal', undefined, 'Phone & internet');
    add(m, 14, ['Uniqlo', 'Amazon', 'COS '][Math.abs(k) % 3], -(20 + rnd() * 70), 'Shopping', 'personal', undefined, 'Clothes');
    add(m, 20, 'Boots', -(6 + rnd() * 15), 'Shopping', 'personal', undefined, 'Personal care & beauty');
    add(m, 25, 'Trading 212', -150, 'Investing', 'transfer');
    add(m, 18, ['St John\'s formal', 'Trinity formal', 'Magdalene formal'][Math.abs(k) % 3], -(22 + rnd() * 10), 'Social', 'personal', undefined, 'Formals');
    // society spending that inflates the raw Chase numbers
    if (k % 2 === 0) add(m, 11, 'Majestic Wine — tasting stock', -(180 + rnd() * 260), 'Society', 'society', 'CUBWTS');
    if (k === -4 || k === -1) add(m, 16, 'Booking.com — society trip deposit', -(400 + rnd() * 300), 'Society', 'society', 'Travel Society');
    if (k % 2 !== 0) add(m, 18, 'CUBWTS reimbursement', 160 + rnd() * 200, 'Society', 'reimbursement', 'CUBWTS');
    if (k === 0 || k === -3) add(m, 22, 'Travel Society reimbursement', 380, 'Society', 'reimbursement', 'Travel Society');
    if (k === -2) add(m, 15, 'Ryanair', -89, 'Travel', 'personal', undefined, 'Flights');
  }
  return out.filter((t) => t.date <= new Date().toISOString().slice(0, 10));
}
