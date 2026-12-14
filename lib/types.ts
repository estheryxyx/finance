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
  wiseId?: string; // created from a Wise spend; amount = what it cost you in £
  origAmount?: number; // amount in the currency actually paid
  origCurrency?: string;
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

/**
 * A line in your Wise log.
 * topup   – £ from your bank into Wise (fee in £)
 * in      – money arriving in any currency from elsewhere (e.g. SGD from DBS); you give its £ value
 * convert – fromAmount of fromCcy (incl. Wise's fee, in fromCcy) became toAmount of toCcy
 * spend   – paid amount of ccy from Wise; becomes a Ledger transaction at its £ cost
 * out     – money sent out to your own bank (not spending)
 */
export interface WiseEntry {
  id: string;
  date: string;
  type: 'topup' | 'in' | 'convert' | 'spend' | 'out';
  ccy: string; // currency of amount (for convert: the from currency)
  amount: number; // positive
  fee?: number; // in ccy
  toCcy?: string; // convert only
  toAmount?: number; // convert only
  gbpValue?: number; // 'in' only: what it was worth / cost you in £
  description?: string;
  category?: string; // spend only, initial category for the transaction
  sub?: string;
  tripId?: string;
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

export type Bucket = 'spending' | 'savings' | 'investing' | 'travel';
export type AccountKind = 'everyday' | 'savings' | 'investments' | 'wallet';

/** Part of an account's cash set aside for a different bucket (amount in the account's currency). */
export interface Earmark { id: string; bucket: Bucket; amount: number; note?: string }

export interface Account {
  id: string;
  name: string;
  currency: Currency;
  provider: 'trading212' | 'manual' | 'wise';
  cash: number; // cash balance in account currency (Wise: worked out from the Wise log)
  kind?: AccountKind;
  bucket?: Bucket; // where this account's cash counts by default
  rate?: number; // interest, % a year
  t212Slot?: 1 | 2; // which Trading 212 API key this account uses
  updatedAt?: string; // YYYY-MM-DD the balance was last typed in / synced
  earmarks?: Earmark[];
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
  buckets?: Record<string, number>;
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
  version: 1 | 2 | 3 | 4;
  updatedAt: number;
  txns: Txn[];
  expected: Expected[];
  rules: Rule[];
  cats: CategoryDef[];
  budget: BudgetConfig;
  trips: Trip[];
  wise: WiseEntry[];
  aiMode?: 'chat' | 'api'; // chat = copy/paste via a Claude chat (default), api = Anthropic API with credits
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
