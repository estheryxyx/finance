export type Currency = 'GBP' | 'SGD' | 'USD' | 'MYR' | 'EUR';

/**
 * personal      – normal income/spend, counts in analytics
 * society       – paid on your card for a society, to be reimbursed (excluded from spend)
 * reimbursement – money coming back from a society (excluded from income)
 * transfer      – moving money between your own pots / to investments (excluded from both)
 */
export type TxnKind = 'personal' | 'society' | 'reimbursement' | 'transfer';

export interface Txn {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number; // negative = money out, positive = money in (GBP)
  category: string;
  kind: TxnKind;
  society?: string;
  account?: string;
  note?: string;
  source?: 'csv' | 'manual' | 'ai' | 'demo';
}

export interface Rule {
  id: string;
  match: string; // case-insensitive substring of description
  category?: string;
  kind?: TxnKind;
  society?: string;
}

export interface Account {
  id: string;
  name: string;
  currency: Currency;
  provider: 'trading212' | 'manual';
  cash: number; // uninvested cash in account currency
}

export interface Holding {
  id: string;
  accountId: string;
  symbol: string; // Yahoo symbol for manual holdings (e.g. G3B.SI), T212 ticker for API ones
  name: string;
  quantity: number;
  avgCost: number; // per unit, in holding currency
  currency: Currency | 'GBX';
  price?: number; // per unit, in holding currency
  valueGBP?: number; // set by Trading 212 sync (already in account currency)
  costGBP?: number;
  updatedAt?: string;
}

export interface Snapshot {
  date: string;
  totalGBP: number;
  byAccount: Record<string, number>;
}

export interface Goal {
  id: string;
  name: string;
  target: number; // GBP
  saved: number; // GBP already put aside
  deadline: string; // YYYY-MM
  bucket: 'savings' | 'investing';
}

export interface Split {
  needs: number;
  treats: number;
  savings: number;
  investing: number;
}

export interface Plan {
  allowanceMonthly: number;
  jobStart: string; // YYYY-MM
  salaryGross: number;
  salaryConfirmed: boolean;
  bonusPct: number;
  pensionPct: number;
  studentLoan: 'none' | 'plan2' | 'plan5';
  salaryGrowthPct: number;
  cashRatePct: number;
  investReturnPct: number;
  years: number;
  splitNow: Split;
  splitJob: Split;
}

export interface AppState {
  version: 1;
  updatedAt: number;
  txns: Txn[];
  rules: Rule[];
  societies: string[];
  accounts: Account[];
  holdings: Holding[];
  fx: Record<string, number>; // units of currency per 1 GBP
  fxUpdatedAt?: string;
  snapshots: Snapshot[];
  goals: Goal[];
  plan: Plan;
  aiSummaries: Record<string, string>; // month -> text
}
