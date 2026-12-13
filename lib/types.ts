export type Currency = 'GBP' | 'SGD' | 'USD' | 'MYR' | 'EUR';

/**
 * personal      – normal income/spend, counts in analytics
 * society       – paid on your card for a society, to be reimbursed (excluded from spend)
 * reimbursement – money coming back from a society (excluded from income)
 * transfer      – moving money between your own pots / to investments (excluded from both)
 * payback       – a friend paying you back their share of a split bill (excluded from income)
 */
export type TxnKind = 'personal' | 'society' | 'reimbursement' | 'transfer' | 'payback';

/** Friends who owe you part of a bill you paid. Your share = |amount| − sum(people). */
export interface SplitShare {
  name: string;
  amount: number; // positive, what they owe
  settled?: boolean; // tick if they paid you outside Chase (cash, offset, etc.)
}

export interface Txn {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number; // negative = money out, positive = money in (GBP)
  category: string; // top-level category, e.g. "Social"
  sub?: string; // subcategory, e.g. "Formals"
  detail?: string; // what exactly, e.g. "St John's", "Uniqlo jeans"
  lines?: TxnLine[]; // break one payment into parts with their own categories (remainder stays on the main category)
  tripId?: string;
  refundOf?: string; // id of the purchase this money-in refunds
  kind: TxnKind;
  society?: string;
  person?: string; // for paybacks: who paid you back
  split?: SplitShare[]; // on expenses you paid for a group
  flagged?: boolean; // "not sure what this is yet"
  account?: string;
  note?: string;
  source?: 'csv' | 'manual' | 'ai' | 'demo';
}

export interface TxnLine {
  id: string;
  amount: number; // positive, part of the payment
  category: string;
  sub?: string;
  detail?: string;
}

export interface Trip {
  id: string;
  name: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD (last day)
  budget?: number;
  note?: string;
}

export interface Expected {
  id: string;
  description: string;
  amount: number; // + money coming in, − money going out
  date: string; // YYYY-MM-DD expected
  kind: 'work' | 'society' | 'friend' | 'other';
  status: 'pending' | 'done';
  matchedTxnId?: string;
}

export interface Rule {
  id: string;
  match: string; // case-insensitive substring of description
  category?: string;
  sub?: string;
  kind?: TxnKind;
  society?: string;
}

/**
 * flex     – paid from your monthly flexible budget (has a % target)
 * other    – unsorted; counts against the flexible budget until you sort it
 * fixed    – rent & college bill, covered by the rent commitment
 * travel   – paid from the travel fund
 * oneoff   – outside the monthly budget, paid from savings (applications, visas, deposits)
 * income / transfer / society / payback – not spending
 */
export type CatKind = 'flex' | 'other' | 'fixed' | 'travel' | 'oneoff' | 'income' | 'transfer' | 'society' | 'payback';
export interface CategoryDef {
  name: string;
  kind: CatKind;
  subs: string[];
}

export interface ScholarshipPayment { id: string; label: string; date: string; amount: number }
export interface Residence { id: string; label: string; from: string; to: string; estimated?: boolean } // nights from `from` up to (not incl.) `to`

export interface BudgetConfig {
  scholarship: ScholarshipPayment[];
  spreadFrom: string; // YYYY-MM – first month the scholarship is spread over
  spreadMonths: number;
  dailyRent: number;
  residence: Residence[];
  flexPct: Record<string, number>; // flex category -> % of flexible money
  hourlyToGroceriesPct: number; // rest goes to Eating out
  pot: { travel: number; investing: number; savings: number };
  sweep: boolean; // unspent flexible money → savings at month end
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
  version: 1 | 2 | 3;
  updatedAt: number;
  txns: Txn[];
  expected: Expected[];
  rules: Rule[];
  cats: CategoryDef[];
  budget: BudgetConfig;
  trips: Trip[];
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
