import type { CategoryDef, CatKind, Rule, Txn, TxnKind } from './types';

export const DEFAULT_CATS: CategoryDef[] = [
  { name: 'Groceries', kind: 'flex', subs: ['Supermarket', 'College shop & account', 'Other food shops'] },
  { name: 'Eating out', kind: 'flex', subs: ['Restaurants', 'College hall & buttery', 'Coffee & snacks', 'Takeaway & delivery'] },
  { name: 'Social', kind: 'flex', subs: ['Formals', 'Drinks & nights out', 'Events & tickets', 'Activities & sport', 'Bops & college events'] },
  { name: 'Shopping', kind: 'flex', subs: ['Clothes', 'Personal care & beauty', 'Tech', 'Room & home', 'Books & stationery'] },
  { name: 'Gifts', kind: 'flex', subs: ['Birthdays', 'Other gifts'] },
  { name: 'Essentials & misc', kind: 'flex', subs: ['Phone & internet', 'Subscriptions', 'Transport', 'Study', 'Health', 'Other'] },
  { name: 'Uncategorised', kind: 'other', subs: [] },
  { name: 'Refunds (unsorted)', kind: 'other', subs: [] },
  { name: 'Lent to friends', kind: 'other', subs: [] },
  { name: 'One-offs', kind: 'oneoff', subs: ['Applications & fees', 'Visas & admin', 'Deposits', 'Equipment', 'Other'] },
  { name: 'Rent & college', kind: 'fixed', subs: ['College bill'] },
  { name: 'Travel', kind: 'travel', subs: ['Flights', 'Trains & coaches', 'Local transport', 'Accommodation', 'Food & drink', 'Activities & sights', 'Shopping & souvenirs', 'Insurance & visas', 'Other'] },
  { name: 'Scholarship', kind: 'income', subs: [] },
  { name: 'Side income', kind: 'income', subs: [] },
  { name: 'Hourly pay', kind: 'income', subs: [] },
  { name: 'Other income', kind: 'income', subs: ['Interest', 'Prize', 'Other'] },
  { name: 'Investing', kind: 'transfer', subs: [] },
  { name: 'Savings', kind: 'transfer', subs: [] },
  { name: 'Internal transfer', kind: 'transfer', subs: [] },
  { name: 'Society', kind: 'society', subs: [] },
  { name: 'Split payback', kind: 'payback', subs: [] },
];

export const SOCIETY_CATEGORY = 'Society';
export const PAYBACK_CATEGORY = 'Split payback';
export const UNCATEGORISED = 'Uncategorised';
export const REFUNDS = 'Refunds (unsorted)';

/** Categories the app's logic relies on by name: they can get new subcategories but can't be renamed or deleted. */
export const LENT = 'Lent to friends';
export const PROTECTED = new Set(['Uncategorised', 'Refunds (unsorted)', 'Lent to friends', 'Rent & college', 'Travel', 'Scholarship', 'Side income', 'Hourly pay', 'Investing', 'Savings', 'Internal transfer', 'Society', 'Split payback', 'Groceries', 'Eating out']);

export const CAT_KIND_LABEL: Record<string, string> = {
  flex: 'Monthly budget (%)', other: 'Unsorted (counts against budget)', fixed: 'Rent (covered by rent commitment)',
  travel: 'Travel fund', oneoff: 'Outside budget — paid from savings', income: 'Income', transfer: 'Transfer', society: 'Society', payback: 'Payback',
};

export function catKind(cats: CategoryDef[], name: string): CatKind {
  return cats.find((c) => c.name === name)?.kind ?? 'other';
}
export const flexCats = (cats: CategoryDef[]) => cats.filter((c) => c.kind === 'flex');
/** Categories that make sense for a personal transaction (spend, income, transfer). */
export const personalCats = (cats: CategoryDef[]) => cats.filter((c) => c.kind !== 'society' && c.kind !== 'payback');

/** Rough needs/treats grouping, used by the Plan tab's "your recent spending" hint. */
export type Bucket = 'needs' | 'treats' | 'other';
export function bucketOf(category: string): Bucket {
  if (category === 'Groceries' || category === 'Essentials & misc' || category === 'Rent & college') return 'needs';
  if (['Eating out', 'Social', 'Shopping', 'Gifts', 'Travel'].includes(category)) return 'treats';
  return 'other';
}

export const KIND_LABEL: Record<TxnKind, string> = {
  personal: 'Personal',
  society: 'Society (to reclaim)',
  reimbursement: 'Reimbursement in',
  transfer: 'Transfer / invest',
  payback: 'Friend paid back',
};

let n = 0;
const r = (match: string, category: string, sub?: string, kind?: TxnKind): Rule => ({ id: `r${n++}`, match, category, sub, kind });

export const DEFAULT_RULES: Rule[] = [
  ...['tesco', 'sainsbury', 'waitrose', 'aldi', 'lidl', 'm&s simply', 'marks & spencer food', 'asda', 'morrisons', 'co-op', 'coop'].map((m) => r(m, 'Groceries', 'Supermarket')),
  ...['pret', 'costa', 'starbucks', 'caffe nero', 'fitzbillies', 'gail', 'black cat', 'espresso library'].map((m) => r(m, 'Eating out', 'Coffee & snacks')),
  ...['deliveroo', 'uber eats', 'just eat'].map((m) => r(m, 'Eating out', 'Takeaway & delivery')),
  ...['nando', 'wagamama', 'dishoom', 'franco manca', 'pho '].map((m) => r(m, 'Eating out', 'Restaurants')),
  ...['uniqlo', 'zara', 'asos', 'h&m', 'cos ', 'mango', 'primark'].map((m) => r(m, 'Shopping', 'Clothes')),
  ...['boots', 'superdrug', 'sephora', 'lush'].map((m) => r(m, 'Shopping', 'Personal care & beauty')),
  ...['waterstones', 'heffers', 'cambridge university press'].map((m) => r(m, 'Shopping', 'Books & stationery')),
  r('amazon', 'Shopping'),
  r('apple store', 'Shopping', 'Tech'),
  ...['spotify', 'netflix', 'apple.com/bill', 'icloud', 'openai', 'anthropic', 'claude.ai', 'notion', 'disney'].map((m) => r(m, 'Essentials & misc', 'Subscriptions')),
  ...['giffgaff', 'vodafone', 'ee limited', 'three.co', 'o2 '].map((m) => r(m, 'Essentials & misc', 'Phone & internet')),
  ...['tfl', 'trainline', 'lner', 'greater anglia', 'stagecoach', 'uber trip', 'uber *trip', 'gwr', 'thameslink', 'national rail', 'panther'].map((m) => r(m, 'Essentials & misc', 'Transport')),
  ...['ryanair', 'easyjet', 'british airways', 'wizz', 'skyscanner', 'trip.com'].map((m) => r(m, 'Travel', 'Flights')),
  ...['booking.com', 'airbnb', 'hostelworld'].map((m) => r(m, 'Travel', 'Accommodation')),
  r('magdalene college', 'Rent & college', 'College bill'),
  r('trading 212', 'Investing', undefined, 'transfer'),
  r('dbs', 'Investing', undefined, 'transfer'),
  r('chase saver', 'Savings', undefined, 'transfer'),
  r('round up', 'Savings', undefined, 'transfer'),
  r('interest', 'Other income', 'Interest'),
  r('refund', 'Refunds (unsorted)'),
  ...['applicant portal', 'graduate admissions', 'ucas', 'gov.uk visa', 'ukvi', 'ielts'].map((m) => r(m, 'One-offs', 'Applications & fees')),
];

/** Old flat categories → new Category › Subcategory. */
export const MIGRATE: Record<string, [string, string?]> = {
  'Rent & bills': ['Rent & college', 'College bill'],
  'College & fees': ['Rent & college', 'College bill'],
  Groceries: ['Groceries', 'Supermarket'],
  Transport: ['Essentials & misc', 'Transport'],
  'Phone & internet': ['Essentials & misc', 'Phone & internet'],
  Health: ['Essentials & misc', 'Health'],
  'Education & books': ['Essentials & misc', 'Study'],
  'Eating out': ['Eating out', 'Restaurants'],
  'Coffee & snacks': ['Eating out', 'Coffee & snacks'],
  Shopping: ['Shopping'],
  'Personal care': ['Shopping', 'Personal care & beauty'],
  Entertainment: ['Social', 'Events & tickets'],
  Subscriptions: ['Essentials & misc', 'Subscriptions'],
  Travel: ['Travel'],
  Gifts: ['Gifts'],
  Other: ['Uncategorised'],
  Allowance: ['Side income'],
  Salary: ['Side income'],
  'Prizes & freelance': ['Other income', 'Prize'],
  Interest: ['Other income', 'Interest'],
  Refund: ['Uncategorised'],
};

export function applyRules(
  t: Omit<Txn, 'category' | 'kind'> & Partial<Pick<Txn, 'category' | 'kind' | 'sub'>>,
  rules: Rule[],
): Txn {
  const d = t.description.toLowerCase();
  const hit = rules.find((rule) => rule.match && d.includes(rule.match.toLowerCase()));
  const kind: TxnKind = t.kind ?? hit?.kind ?? 'personal';
  let category = t.category ?? (hit && (!hit.kind || hit.kind === kind) ? hit.category : undefined);
  let sub = t.sub ?? (category === hit?.category ? hit?.sub : undefined);
  if (kind === 'society' || kind === 'reimbursement') { category = SOCIETY_CATEGORY; sub = undefined; }
  if (kind === 'payback') { category = PAYBACK_CATEGORY; sub = undefined; }
  if (!category) category = t.amount > 0 ? 'Other income' : UNCATEGORISED;
  return { ...t, kind, category, sub, society: t.society ?? hit?.society } as Txn;
}
