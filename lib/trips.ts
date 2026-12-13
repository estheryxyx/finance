import { catKind } from './categories';
import type { CategoryDef, Trip, Txn } from './types';

const TO_TRAVEL: Record<string, string> = {
  Groceries: 'Food & drink',
  'Eating out': 'Food & drink',
  Social: 'Activities & sights',
  Shopping: 'Shopping & souvenirs',
  Gifts: 'Shopping & souvenirs',
  Uncategorised: 'Other',
};

/** Put a transaction on a trip. Spending moves into Travel (so it draws on the travel fund) with a matching travel subcategory. */
export function assignTrip(t: Txn, trip: Trip | undefined, cats: CategoryDef[]): Txn {
  if (!trip) return { ...t, tripId: undefined };
  const k = catKind(cats, t.category);
  const n: Txn = { ...t, tripId: trip.id };
  if (t.kind === 'personal' && (k === 'flex' || k === 'other')) {
    const sub = t.category === 'Essentials & misc' ? (t.sub === 'Transport' ? 'Local transport' : 'Other') : TO_TRAVEL[t.category] ?? 'Other';
    n.category = 'Travel';
    n.sub = sub;
  }
  return n;
}

export const tripDays = (trip: Trip) => Math.max(1, Math.round((Date.parse(trip.to) - Date.parse(trip.from)) / 86400000) + 1);

/** Unassigned spending during the trip dates (likely spent there), plus unassigned Travel-category spending from before it (bookings). */
export function tripSuggestions(txns: Txn[], trip: Trip, cats: CategoryDef[]) {
  const during: Txn[] = [];
  const bookings: Txn[] = [];
  for (const t of txns) {
    if (t.tripId || t.kind !== 'personal' || t.amount >= 0) continue;
    const k = catKind(cats, t.category);
    if (k === 'income' || k === 'transfer' || k === 'fixed') continue;
    if (t.date >= trip.from && t.date <= trip.to) during.push(t);
    else if (k === 'travel' && t.date < trip.from) bookings.push(t);
  }
  return { during, bookings };
}
