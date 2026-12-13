import { applyRules } from './categories';
import { assignTrip } from './trips';
import type { AppState, Txn, WiseEntry } from './types';

export interface WiseRow {
  entry: WiseEntry;
  gbp: number; // £ cost of what left / £ value of what arrived
  feeGBP: number;
  rate?: number; // convert: to-units per from-unit after fees
  midRate?: number; // convert: before fees
  feePct?: number;
  usedMarketRate?: boolean; // had no balance history, priced at today's rate
}

export interface CcyBook {
  ccy: string;
  bal: number;
  cost: number; // £ you paid for the current balance, fees included
  avg: number; // £ per unit
  spentUnits: number;
  spentGBP: number;
  feesGBP: number;
  boughtUnits: number;
  value?: number; // at today's rate
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** fx = units of currency per £1 */
const market = (ccy: string, fx: Record<string, number>) => (ccy === 'GBP' ? 1 : fx[ccy] ? 1 / fx[ccy] : NaN);

/**
 * Average-cost book per currency. Every unit you hold carries the £ it cost you (including Wise's fees),
 * so a spend or conversion is priced at what those units really cost, not today's rate.
 */
export function wiseBook(entries: WiseEntry[], fx: Record<string, number>) {
  const sorted = entries.map((e, i) => ({ e, i })).sort((a, b) => a.e.date.localeCompare(b.e.date) || a.i - b.i).map((x) => x.e);
  const book: Record<string, CcyBook> = {};
  const get = (c: string) => (book[c] ??= { ccy: c, bal: 0, cost: 0, avg: 0, spentUnits: 0, spentGBP: 0, feesGBP: 0, boughtUnits: 0 });
  const rows: WiseRow[] = [];
  const takeOut = (c: string, units: number) => {
    const b = get(c);
    let avg = b.bal > 0.0001 ? b.cost / b.bal : NaN;
    let usedMarketRate = false;
    if (!isFinite(avg)) { avg = market(c, fx); usedMarketRate = true; }
    const cost = units * (isFinite(avg) ? avg : 0);
    b.bal -= units;
    b.cost -= cost;
    if (Math.abs(b.bal) < 0.005) { b.bal = 0; b.cost = 0; }
    return { cost, avg, usedMarketRate };
  };

  for (const e of sorted) {
    const amt = Math.abs(e.amount || 0);
    const fee = Math.abs(e.fee || 0);
    if (e.type === 'topup') {
      const b = get(e.ccy || 'GBP');
      b.bal += amt - fee;
      b.cost += amt; // the fee is baked into what each £ in Wise cost you
      b.feesGBP += fee;
      b.boughtUnits += amt - fee;
      rows.push({ entry: e, gbp: amt, feeGBP: fee });
    } else if (e.type === 'in') {
      const b = get(e.ccy);
      const gbp = e.gbpValue ?? (e.ccy === 'GBP' ? amt : amt * market(e.ccy, fx));
      b.bal += amt;
      b.cost += isFinite(gbp) ? gbp : 0;
      b.boughtUnits += amt;
      rows.push({ entry: e, gbp: isFinite(gbp) ? gbp : 0, feeGBP: 0, usedMarketRate: e.gbpValue === undefined && e.ccy !== 'GBP' });
    } else if (e.type === 'convert' && e.toCcy) {
      const out = takeOut(e.ccy, amt);
      const to = get(e.toCcy);
      to.bal += e.toAmount || 0;
      to.cost += out.cost;
      to.boughtUnits += e.toAmount || 0;
      const feeGBP = fee * (isFinite(out.avg) ? out.avg : 0);
      get(e.ccy).feesGBP += feeGBP;
      rows.push({
        entry: e, gbp: out.cost, feeGBP, usedMarketRate: out.usedMarketRate,
        rate: amt ? (e.toAmount || 0) / amt : undefined,
        midRate: amt - fee > 0 ? (e.toAmount || 0) / (amt - fee) : undefined,
        feePct: amt ? fee / amt : undefined,
      });
    } else if (e.type === 'spend' || e.type === 'out') {
      const out = takeOut(e.ccy, amt + fee);
      const b = get(e.ccy);
      if (e.type === 'spend') { b.spentUnits += amt; b.spentGBP += out.cost; }
      const feeGBP = fee * (isFinite(out.avg) ? out.avg : 0);
      b.feesGBP += feeGBP;
      rows.push({ entry: e, gbp: out.cost, feeGBP, usedMarketRate: out.usedMarketRate });
    }
  }
  for (const b of Object.values(book)) {
    b.avg = b.bal > 0.0001 ? b.cost / b.bal : 0;
    const m = market(b.ccy, fx);
    b.value = isFinite(m) ? b.bal * m : undefined;
  }
  const byId = new Map(rows.map((r) => [r.entry.id, r]));
  const totals = {
    fees: Object.values(book).reduce((a, b) => a + b.feesGBP, 0),
    spent: Object.values(book).reduce((a, b) => a + b.spentGBP, 0),
    cost: Object.values(book).reduce((a, b) => a + b.cost, 0),
    value: Object.values(book).reduce((a, b) => a + (b.value ?? b.cost), 0),
  };
  return { book: Object.values(book).sort((a, b) => (a.ccy === 'GBP' ? -1 : b.ccy === 'GBP' ? 1 : b.cost - a.cost)), rows, byId, totals };
}

/** Keep one Ledger transaction per Wise spend, priced at its £ cost. Your categories, trips, splits and notes on it are kept. */
export function syncWise(state: AppState): AppState {
  const { byId } = wiseBook(state.wise ?? [], state.fx);
  const spends = new Map((state.wise ?? []).filter((e) => e.type === 'spend').map((e) => [e.id, e]));
  const seen = new Set<string>();
  const txns: Txn[] = [];
  for (const t of state.txns) {
    if (!t.wiseId) { txns.push(t); continue; }
    const e = spends.get(t.wiseId);
    if (!e) continue; // entry deleted → drop its transaction
    seen.add(e.id);
    const gbp = byId.get(e.id)?.gbp ?? 0;
    txns.push({ ...t, date: e.date, description: e.description || t.description, amount: -r2(gbp), origAmount: e.amount + (e.fee || 0), origCurrency: e.ccy });
  }
  for (const e of spends.values()) {
    if (seen.has(e.id)) continue;
    const gbp = byId.get(e.id)?.gbp ?? 0;
    const created: Txn = {
      ...applyRules({ id: `wise-${e.id}`, date: e.date, description: e.description || `Wise ${e.ccy} payment`, amount: -r2(gbp), source: 'manual', account: 'Wise', category: e.category || undefined, sub: e.sub || undefined }, state.rules),
      wiseId: e.id, origAmount: e.amount + (e.fee || 0), origCurrency: e.ccy,
    };
    const trip = state.trips.find((x) => x.id === e.tripId);
    txns.push(trip ? assignTrip(created, trip, state.cats) : created);
  }
  return { ...state, txns };
}
