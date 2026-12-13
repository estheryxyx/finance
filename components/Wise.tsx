'use client';
import { useMemo, useState } from 'react';
import { personalCats } from '@/lib/categories';
import { gbp, money, pct, uid } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { WiseEntry } from '@/lib/types';
import { syncWise, wiseBook } from '@/lib/wise';
import { Field, NumInput, Stat } from './ui';

const CCYS = ['GBP', 'EUR', 'USD', 'SGD', 'MYR', 'JPY', 'CHF', 'AUD', 'HKD', 'CNY', 'CAD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'TRY', 'THB', 'KRW', 'IDR'];
const TYPES: { k: WiseEntry['type']; label: string; hint: string }[] = [
  { k: 'topup', label: 'Top up', hint: '£ from your bank into Wise' },
  { k: 'convert', label: 'Convert', hint: 'one currency into another — copy both amounts and the fee from Wise' },
  { k: 'spend', label: 'Spend', hint: 'card payment or transfer from a Wise balance — goes into Transactions at its real £ cost' },
  { k: 'in', label: 'Money in', hint: 'money arriving from elsewhere (e.g. SGD from DBS)' },
  { k: 'out', label: 'Send out', hint: 'money back to your own bank (not spending)' },
];
const today = () => new Date().toISOString().slice(0, 10);
const fmt = (n: number, c: string) => (['GBP', 'EUR', 'USD', 'SGD', 'MYR'].includes(c) ? money(n, c) : `${n.toLocaleString('en-GB', { maximumFractionDigits: 2 })} ${c}`);

export default function Wise() {
  const { state, update } = useStore();
  const entries = state.wise ?? [];
  const w = useMemo(() => wiseBook(entries, state.fx), [entries, state.fx]);
  const [type, setType] = useState<WiseEntry['type']>('convert');
  const blank = { date: today(), ccy: 'GBP', amount: NaN, fee: NaN, toCcy: 'EUR', toAmount: NaN, gbpValue: NaN, description: '', category: '', sub: '', tripId: '' };
  const [d, setD] = useState(blank);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const setW = (fn: (e: WiseEntry[]) => WiseEntry[]) => update((s) => syncWise({ ...s, wise: fn(s.wise ?? []) }));
  const cats = personalCats(state.cats).filter((c) => !['income', 'transfer'].includes(c.kind));

  const add = () => {
    const amount = Math.abs(d.amount);
    if (!amount) return setMsg('Enter an amount.');
    if (type === 'convert' && (!Math.abs(d.toAmount) || d.toCcy === d.ccy)) return setMsg('Enter what you received, in a different currency.');
    const e: WiseEntry = {
      id: uid(), date: d.date, type, ccy: type === 'topup' ? 'GBP' : d.ccy, amount,
      fee: Number.isFinite(d.fee) && d.fee ? Math.abs(d.fee) : undefined,
      ...(type === 'convert' ? { toCcy: d.toCcy, toAmount: Math.abs(d.toAmount) } : {}),
      ...(type === 'in' && Number.isFinite(d.gbpValue) ? { gbpValue: Math.abs(d.gbpValue) } : {}),
      ...(d.description ? { description: d.description } : {}),
      ...(type === 'spend' ? { category: d.category || undefined, sub: d.sub || undefined, tripId: d.tripId || undefined } : {}),
    };
    setW((list) => [...list, e]);
    setMsg(type === 'spend' ? 'Added — it’s in Transactions at its £ cost.' : 'Added.');
    setD({ ...blank, date: d.date, ccy: d.ccy, toCcy: d.toCcy });
  };

  const refreshRates = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/prices?symbols=').then((x) => x.json());
      if (r.fx) update((s) => ({ ...s, fx: { ...s.fx, ...r.fx }, fxUpdatedAt: new Date().toISOString() }));
      setMsg(r.fx ? 'Rates updated.' : 'Couldn’t fetch rates right now.');
    } catch { setMsg('Couldn’t fetch rates right now.'); }
    setBusy(false);
  };

  const gain = w.totals.value - w.totals.cost;
  const rows = [...w.rows].reverse();

  return (
    <>
      <div className="grid g4">
        <Stat label="In Wise now" value={gbp(w.totals.value)} sub={`you paid ${gbp(w.totals.cost)} for it`} />
        <Stat label="Exchange-rate gain / loss" value={gbp(gain)} tone={gain >= 0 ? 'pos' : 'neg'} sub="today’s value vs what you paid" />
        <Stat label="Wise fees paid" value={gbp(w.totals.fees, 2)} sub={`${entries.filter((e) => e.type === 'convert').length} conversions`} />
        <Stat label="Spent via Wise" value={gbp(w.totals.spent)} sub="at real £ cost — in your budget" />
      </div>

      <div className="card mt">
        <h2>Balances <button className="btn small" onClick={refreshRates} disabled={busy}>{busy ? 'Updating…' : '↻ Today’s rates'}</button></h2>
        {w.book.length === 0 ? <p className="faint">Log your first top-up or conversion below.</p> : (
          <div className="tablewrap">
            <table>
              <thead><tr><th>Currency</th><th className="num">Balance</th><th className="num">You paid</th><th className="num">Your rate</th><th className="num">Today’s rate</th><th className="num">Worth today</th><th className="num">Spent</th><th className="num">Fees</th></tr></thead>
              <tbody>
                {w.book.map((b) => {
                  const myRate = b.avg ? 1 / b.avg : 0;
                  const mkt = b.ccy === 'GBP' ? 1 : state.fx[b.ccy];
                  return (
                    <tr key={b.ccy}>
                      <td><b>{b.ccy}</b></td>
                      <td className="num">{fmt(b.bal, b.ccy)}</td>
                      <td className="num">{gbp(b.cost, 2)}</td>
                      <td className="num">{b.ccy === 'GBP' ? <span className="faint">{b.avg ? `£${b.avg.toFixed(3)} per £` : '—'}</span> : myRate ? `${myRate.toFixed(4)} / £` : '—'}</td>
                      <td className="num faint">{b.ccy === 'GBP' ? '—' : mkt ? `${mkt.toFixed(4)} / £` : 'no rate'}</td>
                      <td className="num">{b.value !== undefined ? <>{gbp(b.value, 2)} {b.ccy !== 'GBP' && b.cost > 0 && <span className={`pill ${b.value >= b.cost ? 'good' : 'bad'}`}>{b.value >= b.cost ? '+' : ''}{pct((b.value - b.cost) / b.cost, 1)}</span>}</> : '—'}</td>
                      <td className="num">{b.spentUnits ? <>{gbp(b.spentGBP, 2)}<div className="faint">{fmt(b.spentUnits, b.ccy)}</div></> : '—'}</td>
                      <td className="num">{b.feesGBP ? gbp(b.feesGBP, 2) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="faint" style={{ marginBottom: 0 }}>
          <b>Your rate</b> = how many units each £ actually bought you, fees included, averaged over everything you’ve converted into that balance.
          Spending is priced at your rate, so the £ in your budget is what it really cost — not today’s rate.
        </p>
      </div>

      <div className="card mt">
        <h2>Log</h2>
        <nav className="tabs" style={{ display: 'inline-flex', marginBottom: 8 }}>
          {TYPES.map((t) => <button key={t.k} className={type === t.k ? 'on' : ''} onClick={() => setType(t.k)}>{t.label}</button>)}
        </nav>
        <p className="faint" style={{ marginTop: 0 }}>{TYPES.find((t) => t.k === type)?.hint}</p>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label="Date"><input type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} /></Field>
          {type !== 'topup' && (
            <Field label={type === 'convert' ? 'From' : 'Currency'}>
              <input list="ccys" value={d.ccy} onChange={(e) => setD({ ...d, ccy: e.target.value.toUpperCase().slice(0, 3) })} style={{ width: 70 }} />
            </Field>
          )}
          <Field label={type === 'convert' ? 'Amount converted (incl. fee)' : type === 'topup' ? 'Amount sent (£)' : 'Amount'}>
            <NumInput value={d.amount} step={0.01} onChange={(v) => setD({ ...d, amount: v })} style={{ width: 120 }} />
          </Field>
          {type !== 'in' && (
            <Field label={`Fee (${type === 'topup' ? '£' : d.ccy})`}><NumInput value={d.fee} step={0.01} placeholder="0" onChange={(v) => setD({ ...d, fee: v })} style={{ width: 80 }} /></Field>
          )}
          {type === 'convert' && <>
            <span style={{ paddingBottom: 8 }}>→</span>
            <Field label="To"><input list="ccys" value={d.toCcy} onChange={(e) => setD({ ...d, toCcy: e.target.value.toUpperCase().slice(0, 3) })} style={{ width: 70 }} /></Field>
            <Field label="Amount received"><NumInput value={d.toAmount} step={0.01} onChange={(v) => setD({ ...d, toAmount: v })} style={{ width: 120 }} /></Field>
          </>}
          {type === 'in' && d.ccy !== 'GBP' && (
            <Field label="Worth in £ (what it cost you)"><NumInput value={d.gbpValue} step={0.01} placeholder={state.fx[d.ccy] && d.amount ? (d.amount / state.fx[d.ccy]).toFixed(2) + ' at today’s rate' : ''} onChange={(v) => setD({ ...d, gbpValue: v })} style={{ width: 170 }} /></Field>
          )}
          {(type === 'spend' || type === 'in' || type === 'out') && (
            <Field label="Description"><input placeholder={type === 'spend' ? 'e.g. Pingo Doce Lisbon' : ''} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} style={{ width: 200 }} /></Field>
          )}
          {type === 'spend' && <>
            <Field label="Category">
              <select value={d.category} onChange={(e) => setD({ ...d, category: e.target.value, sub: '' })}>
                <option value="">from rules</option>{cats.map((c) => <option key={c.name}>{c.name}</option>)}
              </select>
            </Field>
            {d.category && (state.cats.find((c) => c.name === d.category)?.subs.length ?? 0) > 0 && (
              <Field label="Sub"><select value={d.sub} onChange={(e) => setD({ ...d, sub: e.target.value })}><option value="">—</option>{state.cats.find((c) => c.name === d.category)!.subs.map((x) => <option key={x}>{x}</option>)}</select></Field>
            )}
            {state.trips.length > 0 && (
              <Field label="Trip"><select value={d.tripId} onChange={(e) => setD({ ...d, tripId: e.target.value })}><option value="">—</option>{state.trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
            )}
          </>}
          <button className="btn primary" onClick={add} style={{ marginBottom: 1 }}>Add</button>
        </div>
        <datalist id="ccys">{CCYS.map((c) => <option key={c} value={c} />)}</datalist>
        {type === 'convert' && Math.abs(d.amount) > 0 && Math.abs(d.toAmount) > 0 && (
          <p className="faint">
            Rate after fee: <b>{(Math.abs(d.toAmount) / Math.abs(d.amount)).toFixed(4)}</b> {d.toCcy} per {d.ccy}
            {Number.isFinite(d.fee) && d.fee > 0 && <> · before fee {(Math.abs(d.toAmount) / (Math.abs(d.amount) - Math.abs(d.fee))).toFixed(4)} · fee {pct(Math.abs(d.fee) / Math.abs(d.amount), 2)}</>}
            {state.fx[d.ccy] && state.fx[d.toCcy] && <> · today’s market ≈ {((d.toCcy === 'GBP' ? 1 : state.fx[d.toCcy]) / (d.ccy === 'GBP' ? 1 : state.fx[d.ccy])).toFixed(4)}</>}
          </p>
        )}
        {msg && <p className="faint">{msg}</p>}

        {rows.length > 0 && (
          <div className="tablewrap mt">
            <table>
              <thead><tr><th>Date</th><th>What</th><th className="num">Fee</th><th className="num">£ value</th><th>Rate</th><th></th></tr></thead>
              <tbody>
                {rows.map(({ entry: e, gbp: g, feeGBP, rate, midRate, feePct, usedMarketRate }) => {
                  const txn = e.type === 'spend' ? state.txns.find((t) => t.wiseId === e.id) : undefined;
                  return (
                    <tr key={e.id}>
                      <td className="faint" style={{ whiteSpace: 'nowrap' }}>{e.date.slice(8)}/{e.date.slice(5, 7)}/{e.date.slice(2, 4)}</td>
                      <td>
                        {e.type === 'topup' && <>Top up {gbp(e.amount, 2)}</>}
                        {e.type === 'convert' && <>{fmt(e.amount, e.ccy)} → {fmt(e.toAmount || 0, e.toCcy || '')}</>}
                        {e.type === 'spend' && <>{e.description || 'Spend'} · {fmt(e.amount, e.ccy)}</>}
                        {e.type === 'in' && <>{e.description || 'Money in'} · {fmt(e.amount, e.ccy)}</>}
                        {e.type === 'out' && <>{e.description || 'Sent out'} · {fmt(e.amount, e.ccy)}</>}
                        <div className="faint">
                          {TYPES.find((t) => t.k === e.type)?.label}
                          {txn && ` · ${txn.category}${txn.sub ? ` › ${txn.sub}` : ''}${txn.tripId ? ' · ✈ ' + (state.trips.find((x) => x.id === txn.tripId)?.name ?? '') : ''}`}
                          {usedMarketRate && ' · priced at today’s rate (no earlier balance logged)'}
                        </div>
                      </td>
                      <td className="num">{e.fee ? <>{fmt(e.fee, e.ccy)}<div className="faint">{gbp(feeGBP, 2)}</div></> : '—'}</td>
                      <td className="num">{e.type === 'spend' ? <b>{gbp(g, 2)}</b> : gbp(g, 2)}</td>
                      <td className="faint">{rate !== undefined ? <>{rate.toFixed(4)}{midRate && feePct ? ` (${midRate.toFixed(4)} before ${pct(feePct, 2)} fee)` : ''}</> : ''}</td>
                      <td><button className="btn small ghost" title="Delete" onClick={() => { if (e.type !== 'spend' || confirm('Delete this spend? Its transaction is removed too.')) setW((l) => l.filter((x) => x.id !== e.id)); }}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card mt">
        <h2>How this fits with the rest of Ledger</h2>
        <ul className="faint" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
          <li>Your <b>Chase → Wise top-ups</b> should be <b>Transfer / invest › Internal transfer</b> in Transactions (make a Rule for “wise”), so they don’t count as spending. Log the same top-up here.</li>
          <li><b>Spends</b> logged here appear in Transactions automatically, priced at what the currency cost you. Recategorise, split or add them to a trip there as usual; editing an earlier conversion re-prices them.</li>
          <li>If you’ve got existing Wise balances, start with a <b>Money in</b> entry per currency giving what it cost you in £, so later spends are priced correctly.</li>
        </ul>
      </div>
    </>
  );
}
