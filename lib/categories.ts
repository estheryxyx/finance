import type { Rule, Txn, TxnKind } from './types';

export type Bucket = 'needs' | 'treats' | 'other';

export const EXPENSE_CATEGORIES: { name: string; bucket: Bucket }[] = [
  { name: 'Rent & bills', bucket: 'needs' },
  { name: 'Groceries', bucket: 'needs' },
  { name: 'Transport', bucket: 'needs' },
  { name: 'Phone & internet', bucket: 'needs' },
  { name: 'Health', bucket: 'needs' },
  { name: 'Education & books', bucket: 'needs' },
  { name: 'College & fees', bucket: 'needs' },
  { name: 'Eating out', bucket: 'treats' },
  { name: 'Coffee & snacks', bucket: 'treats' },
  { name: 'Shopping', bucket: 'treats' },
  { name: 'Personal care', bucket: 'treats' },
  { name: 'Entertainment', bucket: 'treats' },
  { name: 'Subscriptions', bucket: 'treats' },
  { name: 'Travel', bucket: 'treats' },
  { name: 'Gifts', bucket: 'treats' },
  { name: 'Other', bucket: 'other' },
];

export const INCOME_CATEGORIES = ['Allowance', 'Salary', 'Prizes & freelance', 'Interest', 'Refund', 'Other income'];
export const TRANSFER_CATEGORIES = ['Investing', 'Savings', 'Internal transfer'];
export const SOCIETY_CATEGORY = 'Society';

export const ALL_CATEGORIES = [
  ...EXPENSE_CATEGORIES.map((c) => c.name),
  ...INCOME_CATEGORIES,
  ...TRANSFER_CATEGORIES,
  SOCIETY_CATEGORY,
];

export function bucketOf(category: string): Bucket {
  return EXPENSE_CATEGORIES.find((c) => c.name === category)?.bucket ?? 'other';
}

export const KIND_LABEL: Record<TxnKind, string> = {
  personal: 'Personal',
  society: 'Society (to reclaim)',
  reimbursement: 'Reimbursement in',
  transfer: 'Transfer / invest',
};

let n = 0;
const r = (match: string, category?: string, kind?: TxnKind): Rule => ({ id: `r${n++}`, match, category, kind });

export const DEFAULT_RULES: Rule[] = [
  ...['tesco', 'sainsbury', 'waitrose', 'co-op', 'aldi', 'lidl', 'm&s simply', 'marks & spencer food', 'asda', 'morrisons'].map((m) =>
    r(m, 'Groceries'),
  ),
  ...['tfl', 'trainline', 'lner', 'greater anglia', 'stagecoach', 'uber trip', 'uber *trip', 'gwr', 'thameslink', 'national rail'].map((m) =>
    r(m, 'Transport'),
  ),
  ...['pret', 'costa', 'starbucks', 'caffe nero', 'fitzbillies', 'gail'].map((m) => r(m, 'Coffee & snacks')),
  ...['deliveroo', 'uber eats', 'just eat', 'nando', 'wagamama', 'dishoom'].map((m) => r(m, 'Eating out')),
  ...['amazon', 'uniqlo', 'zara', 'asos', 'h&m', 'cos ', 'john lewis'].map((m) => r(m, 'Shopping')),
  ...['spotify', 'netflix', 'apple.com/bill', 'icloud', 'openai', 'anthropic', 'claude.ai', 'notion', 'disney'].map((m) =>
    r(m, 'Subscriptions'),
  ),
  ...['boots', 'superdrug'].map((m) => r(m, 'Personal care')),
  ...['ryanair', 'easyjet', 'british airways', 'booking.com', 'airbnb', 'skyscanner', 'trip.com'].map((m) => r(m, 'Travel')),
  ...['giffgaff', 'vodafone', 'ee limited', 'three'].map((m) => r(m, 'Phone & internet')),
  r('magdalene college', 'College & fees'),
  r('trading 212', 'Investing', 'transfer'),
  r('dbs', 'Investing', 'transfer'),
  r('chase saver', 'Savings', 'transfer'),
  r('round up', 'Savings', 'transfer'),
  r('interest', 'Interest'),
];

export function applyRules(t: Omit<Txn, 'category' | 'kind'> & Partial<Pick<Txn, 'category' | 'kind'>>, rules: Rule[]): Txn {
  const d = t.description.toLowerCase();
  const hit = rules.find((rule) => rule.match && d.includes(rule.match.toLowerCase()));
  const kind: TxnKind = t.kind ?? hit?.kind ?? 'personal';
  let category = t.category ?? hit?.category;
  if (!category) category = kind === 'society' ? SOCIETY_CATEGORY : t.amount > 0 ? 'Other income' : 'Other';
  return { ...t, kind, category, society: t.society ?? hit?.society } as Txn;
}
