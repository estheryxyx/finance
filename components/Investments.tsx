'use client';
import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { portfolio, toGBP } from '@/lib/analytics';
import { gbp, money, pct, uid } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { AppState, Currency, Holding } from '@/lib/types';
import { ChartTip, NumInput, Stat, useColors } from './ui';

function snapshot(s: AppState): AppState {
  const p = portfolio(s);
  const date = new Date().toISOString().slice(0, 10);
  const snap = { date, totalGBP: Math.round(p.total * 100) / 100, byAccount: p.byAccount };
  return { ...s, snapshots: [...s.snapshots.filter((x) => x.date !== date), snap].sort((a, b) => a.date.localeCompare(b.date)) };
}

export default function Investments() {
  const { state, update } = useStore();
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [draft, setDraft] = useState({ accountId: 'dbs', symbol: '', name: '', quantity: 0, avgCost: 0, currency: 'SGD' as Currency });
  const p = useMemo(() => portfolio(state), [state]);

  const refreshAll = async () => {
    setBusy(true);
    const notes: string[] = [];
    const manual = state.holdings.filter((h) => state.accounts.find((a) => a.id === h.accountId)?.provider !== 'trading212');
    const [prices, t212] = await Promise.all([
      fetch(`/api/prices?symbols=${encodeURIComponent(manual.map((h) => h.symbol).join(','))}`).then((r) => r.json()).catch((e) => ({ errors: [String(e)] })),
      fetch('/api/t212').then(async (r) => ({ ok: r.ok, body: await r.json() })).catch((e) => ({ ok: false, body: { error: String(e) } })),
    ]);
    if (prices.errors?.length) notes.push(...prices.errors);
    if (!t212.ok) notes.push('Trading 212: ' + t212.body.error);
    const now = new Date().toISOString();
    update((s) => {
      let holdings = s.holdings.map((h) => {
        const q = prices.prices?.[h.symbol];
        return q ? { ...h, price: q.price, currency: (q.currency === 'GBp' ? 'GBX' : q.currency) as Holding['currency'], updatedAt: now } : h;
      });
      let accounts = s.accounts;
      if (t212.ok) {
        const acct = s.accounts.find((a) => a.provider === 'trading212');
        if (acct) {
          holdings = [
            ...holdings.filter((h) => h.accountId !== acct.id),
            ...t212.body.positions.map((x: any) => ({
              id: `t212-${x.ticker}`, accountId: acct.id, symbol: x.ticker, name: x.name, quantity: x.quantity, avgCost: x.avgCost, price: x.price,
              currency: (x.currency === 'GBp' || x.currency === 'GBX' ? 'GBX' : x.currency || 'GBP') as Holding['currency'],
              valueGBP: x.valueGBP, costGBP: x.costGBP, updatedAt: now,
            })),
          ];
          accounts = s.accounts.map((a) => (a.id === acct.id ? { ...a, cash: t212.body.cash ?? a.cash } : a));
          notes.push(`Trading 212: ${t212.body.positions.length} positions synced.`);
        }
      }
      return snapshot({ ...s, holdings, accounts, fx: prices.fx ? { ...s.fx, ...prices.fx } : s.fx, fxUpdatedAt: prices.fx ? now : s.fxUpdatedAt });
    });
    setLog(notes.length ? notes : ['Prices and FX updated.']);
    setBusy(false);
  };

  const patchHolding = (id: string, patch: Partial<Holding>) => update((s) => ({ ...s, holdings: s.holdings.map((h) => (h.id === id ? { ...h, ...patch } : h)) }));
  const ccyExposure = useMemo(() => {
    const out: Record<string, number> = {};
    for (const r of p.rows) {
      const ccy = state.accounts.find((a) => a.id === r.accountId)?.currency ?? 'GBP';
      out[ccy] = (out[ccy] ?? 0) + (r.valueGBPx || 0);
    }
    for (const a of state.accounts) out[a.currency] = (out[a.currency] ?? 0) + (toGBP(a.cash, a.currency, state.fx) || 0);
    return out;
  }, [p, state]);
  const exposureTotal = Object.values(ccyExposure).reduce((a, b) => a + b, 0);

  return (
    <>
      <div className="row spread" style={{ marginBottom: 14 }}>
        <span className="faint">
          FX {state.fxUpdatedAt ? `as of ${new Date(state.fxUpdatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : '(defaults — refresh for live)'} ·
          £1 = S${state.fx.SGD?.toFixed(3)} · ${state.fx.USD?.toFixed(3)} · RM{state.fx.MYR?.toFixed(3)}
        </span>
        <button className="btn primary" onClick={refreshAll} disabled={busy}>{busy ? 'Updating…' : '↻ Update prices, FX & Trading 212'}</button>
      </div>
      {log.length > 0 && <div className="banner info">{log.join(' · ')}</div>}

      <div className="grid g4">
        <Stat label="Net worth tracked" value={gbp(p.total)} sub="holdings + account cash, in GBP" />
        <Stat label="Invested value" value={gbp(p.value)} sub={`cost ${gbp(p.cost)}`} />
        <Stat label="Unrealised P&L" value={gbp(p.pnl)} tone={p.pnl >= 0 ? 'pos' : 'neg'} sub={p.cost ? pct(p.pnl / p.cost, 1) : '—'} />
        <Stat label="Currency mix" value={exposureTotal ? Object.entries(ccyExposure).filter(([, v]) => v > 0.5).map(([k, v]) => `${k} ${pct(v / exposureTotal)}`).join(' · ') : '—'} sub="by account currency" />
      </div>

      <div className="grid g3 mt">
        <div className="card span2">
          <h2>Holdings</h2>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Account</th><th>Holding</th><th className="num">Units</th><th className="num">Avg cost</th><th className="num">Price</th><th className="num">Value</th><th className="num">P&L</th><th></th></tr></thead>
              <tbody>
                {p.rows.map((h) => {
                  const api = state.accounts.find((a) => a.id === h.accountId)?.provider === 'trading212';
                  return (
                    <tr key={h.id}>
                      <td className="faint">{h.accountName}</td>
                      <td>{h.name}<div className="faint">{h.symbol}</div></td>
                      <td className="num">{api ? h.quantity.toFixed(4).replace(/\.?0+$/, '') : <NumInput value={h.quantity} step={1} onChange={(v) => patchHolding(h.id, { quantity: v })} style={{ width: 80, textAlign: 'right' }} />}</td>
                      <td className="num">{api ? money(h.avgCost, h.currency) : <NumInput value={h.avgCost} step={0.01} onChange={(v) => patchHolding(h.id, { avgCost: v })} style={{ width: 80, textAlign: 'right' }} />}</td>
                      <td className="num">{h.price != null ? money(h.price, h.currency) : <span className="faint">—</span>}</td>
                      <td className="num">{Number.isFinite(h.valueGBPx) ? gbp(h.valueGBPx) : '—'}</td>
                      <td className={`num ${h.pnl >= 0 ? 'pos' : 'neg'}`}>{Number.isFinite(h.pnl) && h.costGBPx ? `${gbp(h.pnl)} (${pct(h.pnl / h.costGBPx, 1)})` : '—'}</td>
                      <td>{!api && <button className="btn small ghost" onClick={() => update((s) => ({ ...s, holdings: s.holdings.filter((x) => x.id !== h.id) }))}>✕</button>}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td><select value={draft.accountId} onChange={(e) => { const a = state.accounts.find((x) => x.id === e.target.value)!; setDraft({ ...draft, accountId: a.id, currency: a.currency }); }}>
                    {state.accounts.filter((a) => a.provider === 'manual').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select></td>
                  <td><input placeholder="Yahoo symbol, e.g. ES3.SI" value={draft.symbol} onChange={(e) => setDraft({ ...draft, symbol: e.target.value.toUpperCase() })} style={{ width: 170 }} /></td>
                  <td className="num"><NumInput value={draft.quantity} onChange={(v) => setDraft({ ...draft, quantity: v })} style={{ width: 80 }} /></td>
                  <td className="num"><NumInput value={draft.avgCost} step={0.01} onChange={(v) => setDraft({ ...draft, avgCost: v })} style={{ width: 80 }} /></td>
                  <td colSpan={3}><select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value as Currency })}>{['GBP', 'SGD', 'USD', 'MYR', 'EUR'].map((x) => <option key={x}>{x}</option>)}</select></td>
                  <td><button className="btn small" onClick={() => {
                    if (!draft.symbol) return;
                    update((s) => ({ ...s, holdings: [...s.holdings, { id: uid(), ...draft, name: draft.name || draft.symbol }] }));
                    setDraft({ ...draft, symbol: '', quantity: 0, avgCost: 0 });
                  }}>Add</button></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="faint">Trading 212 positions come from the API and are read-only here. DBS and other holdings are manual: update the units after each monthly buy; prices refresh from Yahoo Finance.</p>
        </div>

        <div className="card">
          <h2>Accounts & cash</h2>
          {state.accounts.map((a) => (
            <div key={a.id} className="row spread" style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
              <div>{a.name}<div className="faint">{a.currency}{a.provider === 'trading212' ? ' · API' : ''} · {gbp(p.byAccount[a.id] ?? 0)} total</div></div>
              <div className="row">
                <span className="faint">cash</span>
                {a.provider === 'trading212' ? <span className="num">{money(a.cash, a.currency)}</span> :
                  <NumInput value={a.cash} step={10} onChange={(v) => update((s) => ({ ...s, accounts: s.accounts.map((x) => (x.id === a.id ? { ...x, cash: v } : x)) }))} style={{ width: 96, textAlign: 'right' }} />}
              </div>
            </div>
          ))}
          <p className="faint">Cash balances feed the Plan projection as your starting savings.</p>
        </div>
      </div>

      <div className="card mt">
        <h2>Net worth over time <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>one point per day you refresh</span></h2>
        {state.snapshots.length < 2 ? <p className="faint">Refresh on a few different days and your history line appears here.</p> : (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={state.snapshots} margin={{ top: 6, right: 12, left: -8, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="date" tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(v) => gbp(v)} tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} width={70} domain={['auto', 'auto']} />
              <Tooltip content={<ChartTip fmt={(v: number) => gbp(v)} />} />
              <Line dataKey="totalGBP" name="Total" stroke={c.s1} strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </>
  );
}
