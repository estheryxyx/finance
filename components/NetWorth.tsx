'use client';
import { Fragment, useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { gbp, monthLabel, money, pct, uid } from '@/lib/format';
import { BUCKET_LABEL, BUCKETS, bucketOfAccount, KIND_BUCKET, netWorth, snapshotNow, STALE_DAYS } from '@/lib/networth';
import { useStore } from '@/lib/store';
import type { Account, AccountKind, AppState, Bucket, Currency, Holding } from '@/lib/types';
import { ChartTip, NumInput, Stat, useColors } from './ui';

const KIND_LABEL: Record<AccountKind, string> = { everyday: 'Everyday', savings: 'Savings', investments: 'Investments', wallet: 'Wallet' };
const CCYS: Currency[] = ['GBP', 'SGD', 'MYR', 'USD', 'EUR'];
const todayISO = () => new Date().toISOString().slice(0, 10);

export default function NetWorth({ go }: { go: (t: any) => void }) {
  const { state, update } = useStore();
  const c = useColors();
  const nw = useMemo(() => netWorth(state), [state]);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const bucketColor: Record<Bucket, string> = { savings: c.s3, investing: c.s1, travel: c.s2, spending: c.s4 };

  /** Every change to balances also records today's snapshot for the history chart. */
  const save = (fn: (s: AppState) => AppState) => update((s) => snapshotNow(fn(s)));
  const patchAccount = (id: string, p: Partial<Account>) => save((s) => ({ ...s, accounts: s.accounts.map((a) => (a.id === id ? { ...a, ...p } : a)) }));
  const patchHolding = (id: string, p: Partial<Holding>) => save((s) => ({ ...s, holdings: s.holdings.map((h) => (h.id === id ? { ...h, ...p } : h)) }));

  const refreshAll = async () => {
    setBusy(true);
    const notes: string[] = [];
    const manual = state.holdings.filter((h) => state.accounts.find((a) => a.id === h.accountId)?.provider !== 'trading212');
    const t212Accts = state.accounts.filter((a) => a.provider === 'trading212');
    const [prices, ...t212s] = await Promise.all([
      fetch(`/api/prices?symbols=${encodeURIComponent(manual.map((h) => h.symbol).join(','))}`).then((r) => r.json()).catch((e) => ({ errors: [String(e)] })),
      ...t212Accts.map((a) => fetch(`/api/t212?slot=${a.t212Slot ?? 1}`).then(async (r) => ({ id: a.id, name: a.name, slot: a.t212Slot ?? 1, ok: r.ok, body: await r.json() }))
        .catch((e) => ({ id: a.id, name: a.name, slot: a.t212Slot ?? 1, ok: false, body: { error: String(e) } }))),
    ]);
    if (prices.errors?.length) notes.push(...prices.errors);
    for (const t of t212s) if (!t.ok) notes.push(`${t.name}: ${t.body.error}`);
    const now = new Date().toISOString();
    save((s) => {
      let holdings = s.holdings.map((h) => {
        const q = prices.prices?.[h.symbol];
        return q ? { ...h, price: q.price, currency: (q.currency === 'GBp' ? 'GBX' : q.currency) as Holding['currency'], updatedAt: now } : h;
      });
      let accounts = s.accounts;
      for (const t212 of t212s) {
        const acct = s.accounts.find((a) => a.id === t212.id);
        if (!t212.ok || !acct) continue;
        holdings = [
          ...holdings.filter((h) => h.accountId !== acct.id),
          ...t212.body.positions.map((x: any) => ({
            id: `t212-${t212.slot === 1 ? '' : t212.slot + '-'}${x.ticker}`, accountId: acct.id, symbol: x.ticker, name: x.name, quantity: x.quantity, avgCost: x.avgCost, price: x.price,
            currency: (x.currency === 'GBp' || x.currency === 'GBX' ? 'GBX' : x.currency || 'GBP') as Holding['currency'],
            valueGBP: x.valueGBP, costGBP: x.costGBP, updatedAt: now,
          })),
        ];
        accounts = accounts.map((a) => (a.id === acct.id ? { ...a, cash: t212.body.cash ?? a.cash, updatedAt: todayISO() } : a));
        notes.push(`${acct.name}: ${t212.body.positions.length} positions synced.`);
      }
      return { ...s, holdings, accounts, fx: prices.fx ? { ...s.fx, ...prices.fx } : s.fx, fxUpdatedAt: prices.fx ? now : s.fxUpdatedAt };
    });
    setLog(notes.length ? notes : ['Prices, exchange rates and Trading 212 updated.']);
    setBusy(false);
  };

  const mixTotal = Object.values(nw.mix).reduce((a, b) => a + b, 0);
  const mix = Object.entries(nw.mix).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
  const savingsAccts = nw.rows.filter((r) => r.account.kind === 'savings' && r.cashGBP > 0);
  const best = [...savingsAccts].sort((a, b) => (b.account.rate ?? 0) - (a.account.rate ?? 0))[0];

  return (
    <>
      <div className="row spread" style={{ marginBottom: 14 }}>
        <span className="faint">
          Rates {state.fxUpdatedAt ? `as of ${new Date(state.fxUpdatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : '(defaults — refresh for live)'} ·
          £1 = S${state.fx.SGD?.toFixed(3)} · RM{state.fx.MYR?.toFixed(3)} · ${state.fx.USD?.toFixed(3)} · €{state.fx.EUR?.toFixed(3)}
        </span>
        <button className="btn primary" onClick={refreshAll} disabled={busy}>{busy ? 'Updating…' : '↻ Update prices, rates & Trading 212'}</button>
      </div>
      {log.length > 0 && <div className="banner info">{log.join(' · ')}</div>}

      <div className="grid g4">
        <Stat label="Net worth" value={gbp(nw.total)} sub={`${nw.rows.length} accounts, in £ at today’s rates`} />
        <Stat label="Free money" value={gbp(nw.free)} tone={nw.free < 0 ? 'neg' : undefined} sub={`after ${gbp(nw.committed)} already spoken for`} />
        <Stat label="Coming back to you" value={gbp(nw.owedSoc + nw.owedFriends + nw.expectedIn)} sub={`societies ${gbp(nw.owedSoc)} · friends ${gbp(nw.owedFriends)} · expected ${gbp(nw.expectedIn)}`} />
        <Stat label="Interest a year" value={gbp(nw.interestYear)} sub={nw.interestYear ? `≈ ${gbp(nw.interestYear / 12)}/month at current rates` : 'add rates to your savings accounts'} />
      </div>

      <div className="grid g3 mt">
        <div className="card span2">
          <h2>Where your money is allocated</h2>
          <div style={{ display: 'flex', height: 12, borderRadius: 99, overflow: 'hidden', gap: 2, marginBottom: 14 }}>
            {BUCKETS.map((b) => nw.buckets[b].total > 0 && <span key={b} title={BUCKET_LABEL[b]} style={{ width: `${(nw.buckets[b].total / Math.max(nw.total, 1)) * 100}%`, background: bucketColor[b] }} />)}
          </div>
          <table>
            <thead><tr><th>Bucket</th><th className="num">Has</th><th className="num">Share</th><th>Plan says</th></tr></thead>
            <tbody>
              {BUCKETS.map((b) => {
                const k = nw.buckets[b];
                const isOpen = open === b;
                return (
                  <Fragment key={b}>
                    <tr onClick={() => setOpen(isOpen ? null : b)} style={{ cursor: 'pointer' }}>
                      <td><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: bucketColor[b], marginRight: 8 }} /><b style={{ fontWeight: 500 }}>{BUCKET_LABEL[b]}</b>
                        {b === 'investing' && (k.holdings || k.cash) ? <div className="faint" style={{ paddingLeft: 18 }}>holdings {gbp(k.holdings)} · cash to invest {gbp(k.cash)}</div> : null}
                        {b === 'spending' && nw.reservedRent > 0 ? <div className="faint" style={{ paddingLeft: 18 }}>incl. {gbp(nw.reservedRent)} reserved for rent not yet billed</div> : null}
                      </td>
                      <td className="num"><b>{gbp(k.total)}</b></td>
                      <td className="num faint">{nw.total ? pct(k.total / nw.total) : '—'}</td>
                      <td className="faint">
                        {b === 'travel' && <>travel fund {gbp(Math.max(0, nw.plan.travel))}</>}
                        {b === 'investing' && <>allocated {gbp(nw.plan.investAlloc)} since {monthLabel(state.budget.spreadFrom)}, moved {gbp(nw.plan.invested)}</>}
                        {b === 'savings' && <>+{gbp(nw.plan.savings)} since {monthLabel(state.budget.spreadFrom)} (side income + sweeps − one-offs)</>}
                        {b === 'spending' && <>needs {gbp(nw.committed)}: rent {gbp(nw.reservedRent)} · rest of budget {gbp(nw.restOfBudget)}{nw.expectedOut ? ` · expected ${gbp(nw.expectedOut)}` : ''}</>}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="expand"><td colSpan={4}>
                        {k.parts.length === 0 ? <span className="faint">Nothing here yet.</span> : k.parts.map((x, i) => (
                          <div key={i} className="row spread" style={{ padding: '2px 0' }}><span>{x.label}</span><span className="num">{gbp(x.gbp, 2)}</span></div>
                        ))}
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
              <tr><td><b>Total</b></td><td className="num"><b>{gbp(nw.total)}</b></td><td></td><td></td></tr>
            </tbody>
          </table>
          <h3 className="mt">Currency mix</h3>
          <div className="grid g2" style={{ gap: '4px 24px' }}>
          {mix.map(([k, v]) => (
            <div key={k} style={{ margin: '6px 0' }}>
              <div className="row spread" style={{ fontSize: 14 }}><span>{k}</span><span className="num">{gbp(v)} <span className="faint">{pct(v / Math.max(mixTotal, 1))}</span></span></div>
              <div className="bar" style={{ marginTop: 4 }}><span style={{ width: `${(v / Math.max(mixTotal, 1)) * 100}%`, background: c.s1 }} /></div>
            </div>
          ))}
          </div>
          <p className="faint" style={{ marginBottom: 0 }}>Each account counts in its bucket (set below). To set part of an account aside for something else — e.g. £225 of Chase current for travel — use <b>Earmark</b> on that account.</p>
        </div>

        <div className="card">
          <h2>Suggested moves</h2>
          {nw.moves.length === 0 ? <p className="faint" style={{ marginTop: 0 }}>Everything lines up with your plan. 👌</p> : nw.moves.map((m, i) => (
            <div key={i} className={`move ${m.tone}`}>{m.text}</div>
          ))}
          {best && savingsAccts.length > 1 && (best.account.rate ?? 0) > 0 && savingsAccts.some((r) => (r.account.rate ?? 0) < (best.account.rate ?? 0) - 0.5 && r.account.currency === best.account.currency) && (
            <div className="move accent">{best.account.name} pays the most ({best.account.rate}%). Money in lower-rate {best.account.currency} savings could earn more there.</div>
          )}
        </div>
      </div>

      <div className="card mt">
        <h2>Accounts <span className="row" style={{ gap: 6, textTransform: 'none', letterSpacing: 0 }}>
          <span className="faint">balances older than {STALE_DAYS} days are flagged</span>
          {state.accounts.filter((a) => a.provider === 'trading212').length < 2 && (
            <button className="btn small" onClick={() => save((s) => ({ ...s, accounts: [...s.accounts, { id: 't212-2', name: 'Trading 212 (2nd account)', currency: 'GBP', provider: 'trading212', cash: 0, kind: 'investments', bucket: 'investing', t212Slot: 2 }] }))}>+ Trading 212 account</button>
          )}
          <button className="btn small" onClick={() => save((s) => ({ ...s, accounts: [...s.accounts, { id: uid(), name: 'New account', currency: 'GBP', provider: 'manual', cash: 0, kind: 'savings', bucket: 'savings' }] }))}>+ Account</button>
        </span></h2>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Account</th><th>Type</th><th className="num">Balance</th><th>As of</th><th className="num">Rate %</th><th className="num">In £</th><th>Counts as</th><th></th></tr></thead>
            <tbody>
              {nw.rows.map((r) => {
                const a = r.account;
                const auto = a.provider !== 'manual';
                const stale = r.staleDays !== undefined && r.staleDays > STALE_DAYS;
                const ems = a.earmarks ?? [];
                return (
                  <Fragment key={a.id}>
                    <tr>
                      <td>
                        {a.provider === 'wise' ? <b style={{ fontWeight: 500 }}>{a.name}</b> : <input value={a.name} onChange={(e) => patchAccount(a.id, { name: e.target.value })} style={{ width: 210 }} />}
                        <div className="faint">{a.provider === 'wise' ? 'from your Wise log' : a.provider === 'trading212' ? `synced via API key ${a.t212Slot ?? 1}` : a.currency}{r.holdingsGBP ? ` · + ${gbp(r.holdingsGBP)} holdings` : ''}</div>
                      </td>
                      <td>
                        {auto ? <span className="faint">{KIND_LABEL[a.kind ?? 'savings']}</span> : (
                          <select value={a.kind ?? 'savings'} onChange={(e) => { const kind = e.target.value as AccountKind; patchAccount(a.id, { kind, bucket: KIND_BUCKET[kind] }); }}>
                            {(Object.keys(KIND_LABEL) as AccountKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                          </select>
                        )}
                      </td>
                      <td className="num">
                        {a.provider === 'manual' ? (
                          <span className="row" style={{ gap: 4, justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                            <select value={a.currency} onChange={(e) => patchAccount(a.id, { currency: e.target.value as Currency })} style={{ width: 66 }}>{CCYS.map((x) => <option key={x}>{x}</option>)}</select>
                            <NumInput value={a.cash} step={10} onChange={(v) => patchAccount(a.id, { cash: v, updatedAt: todayISO() })} style={{ width: 110, textAlign: 'right' }} />
                          </span>
                        ) : money(a.provider === 'wise' ? r.native : a.cash, a.currency)}
                      </td>
                      <td>
                        {a.provider === 'manual'
                          ? <span className={stale ? 'pill warn' : 'faint'}>{a.updatedAt ? (r.staleDays === 0 ? 'today' : `${r.staleDays}d ago`) : 'never set'}</span>
                          : <span className="faint">auto</span>}
                      </td>
                      <td className="num">{a.kind === 'savings' || a.kind === 'everyday' ? <NumInput value={a.rate ?? NaN} step={0.05} placeholder="—" onChange={(v) => patchAccount(a.id, { rate: v || undefined })} style={{ width: 66, textAlign: 'right' }} /> : <span className="faint">—</span>}</td>
                      <td className="num"><b>{gbp(r.cashGBP, 2)}</b>{r.interestYear ? <div className="faint">+{gbp(r.interestYear)}/yr</div> : null}</td>
                      <td>
                        <select value={bucketOfAccount(a)} onChange={(e) => patchAccount(a.id, { bucket: e.target.value as Bucket })}>
                          {BUCKETS.map((b) => <option key={b} value={b}>{BUCKET_LABEL[b]}</option>)}
                        </select>
                        {ems.length > 0 && <div className="faint">{ems.map((e) => `${money(e.amount, a.currency, 0)} → ${BUCKET_LABEL[e.bucket]}`).join(' · ')}</div>}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className={`btn small ${open === a.id ? '' : 'ghost'}`} onClick={() => setOpen(open === a.id ? null : a.id)}>Earmark</button>
                        {((a.provider === 'manual' && !['chase', 'dbs'].includes(a.id)) || a.id === 't212-2') && <button className="btn small ghost" title="Remove account" onClick={() => confirm(`Remove ${a.name}?`) && save((s) => ({ ...s, accounts: s.accounts.filter((x) => x.id !== a.id), holdings: s.holdings.filter((h) => h.accountId !== a.id) }))}>✕</button>}
                      </td>
                    </tr>
                    {open === a.id && (
                      <tr className="expand"><td colSpan={8}>
                        <div className="row" style={{ marginBottom: 6 }}><b>Set part of {a.name} aside</b><span className="faint">the rest counts as {BUCKET_LABEL[bucketOfAccount(a)]}</span></div>
                        {ems.map((e, i) => (
                          <div key={e.id} className="row" style={{ marginBottom: 4 }}>
                            <NumInput value={e.amount} step={10} onChange={(v) => patchAccount(a.id, { earmarks: ems.map((x, j) => (j === i ? { ...x, amount: v } : x)) })} style={{ width: 100 }} />
                            <span className="faint">{a.provider === 'wise' ? '£' : a.currency} for</span>
                            <select value={e.bucket} onChange={(ev) => patchAccount(a.id, { earmarks: ems.map((x, j) => (j === i ? { ...x, bucket: ev.target.value as Bucket } : x)) })}>
                              {BUCKETS.map((b) => <option key={b} value={b}>{BUCKET_LABEL[b]}</option>)}
                            </select>
                            <input placeholder="note, e.g. Easter trip" value={e.note ?? ''} onChange={(ev) => patchAccount(a.id, { earmarks: ems.map((x, j) => (j === i ? { ...x, note: ev.target.value || undefined } : x)) })} />
                            <button className="btn small ghost" onClick={() => patchAccount(a.id, { earmarks: ems.filter((_, j) => j !== i) })}>✕</button>
                          </div>
                        ))}
                        <button className="btn small" onClick={() => patchAccount(a.id, { earmarks: [...ems, { id: uid(), bucket: bucketOfAccount(a) === 'travel' ? 'savings' : 'travel', amount: 0 }] })}>+ Earmark</button>
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="faint" style={{ marginBottom: 0 }}>Type in balances about once a month — each update also records a point on the history chart below. Wise comes from your Wise log; Trading 212 from its API.</p>
      </div>

      <Holdings patchHolding={patchHolding} save={save} />

      <div className="card mt">
        <h2>Net worth over time <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>a point each day you update a balance or refresh</span></h2>
        {state.snapshots.filter((s) => s.buckets).length < 2 ? <p className="faint">Your history builds up as you update balances over the coming weeks.</p> : (
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={state.snapshots.filter((s) => s.buckets).map((s) => ({ date: s.date, ...s.buckets }))} margin={{ top: 6, right: 12, left: -4, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="date" tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(v) => gbp(v)} tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} width={74} />
              <Tooltip content={<ChartTip fmt={(v: number) => gbp(v)} />} />
              <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12.5 }} formatter={(v: string) => <span style={{ color: c.text }}>{v}</span>} />
              {BUCKETS.map((b) => <Area key={b} dataKey={b} name={BUCKET_LABEL[b]} stackId="1" stroke={bucketColor[b]} fill={bucketColor[b]} fillOpacity={0.3} strokeWidth={2} />)}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </>
  );
}

function Holdings({ patchHolding, save }: { patchHolding: (id: string, p: Partial<Holding>) => void; save: (fn: (s: AppState) => AppState) => void }) {
  const { state } = useStore();
  const nw = useMemo(() => netWorth(state), [state]);
  const p = nw.pf;
  const manualAccts = state.accounts.filter((a) => a.provider === 'manual');
  const [draft, setDraft] = useState({ accountId: manualAccts.find((a) => a.id === 'dbs')?.id ?? manualAccts[0]?.id ?? '', symbol: '', name: '', quantity: 0, avgCost: 0, currency: 'SGD' as Currency });
  return (
    <div className="card mt">
      <h2>Investment holdings <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>value {gbp(p.value)} · cost {gbp(p.cost)} · <span className={p.pnl >= 0 ? 'pos' : 'neg'}>{gbp(p.pnl)}{p.cost ? ` (${pct(p.pnl / p.cost, 1)})` : ''}</span></span></h2>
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
                  <td className="num">
                    {api ? (h.price != null ? money(h.price, h.currency) : <span className="faint">—</span>) : (
                      <>
                        <NumInput value={h.price ?? NaN} step={0.01} placeholder="type price" onChange={(v) => patchHolding(h.id, { price: v || undefined, updatedAt: new Date().toISOString() })} style={{ width: 86, textAlign: 'right' }} />
                        <div className="faint">{h.price == null ? 'no price yet' : h.updatedAt ? new Date(h.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''}</div>
                      </>
                    )}
                  </td>
                  <td className="num">{Number.isFinite(h.valueGBPx) ? gbp(h.valueGBPx) : '—'}</td>
                  <td className={`num ${h.pnl >= 0 ? 'pos' : 'neg'}`}>{Number.isFinite(h.pnl) && h.costGBPx ? `${gbp(h.pnl)} (${pct(h.pnl / h.costGBPx, 1)})` : '—'}</td>
                  <td>{!api && <button className="btn small ghost" onClick={() => save((s) => ({ ...s, holdings: s.holdings.filter((x) => x.id !== h.id) }))}>✕</button>}</td>
                </tr>
              );
            })}
            <tr>
              <td><select value={draft.accountId} onChange={(e) => { const a = state.accounts.find((x) => x.id === e.target.value)!; setDraft({ ...draft, accountId: a.id, currency: a.currency }); }}>
                {manualAccts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select></td>
              <td><input placeholder="Yahoo symbol, e.g. G3B.SI" value={draft.symbol} onChange={(e) => setDraft({ ...draft, symbol: e.target.value.toUpperCase() })} style={{ width: 170 }} /></td>
              <td className="num"><NumInput value={draft.quantity} onChange={(v) => setDraft({ ...draft, quantity: v })} style={{ width: 80 }} /></td>
              <td className="num"><NumInput value={draft.avgCost} step={0.01} onChange={(v) => setDraft({ ...draft, avgCost: v })} style={{ width: 80 }} /></td>
              <td colSpan={3}><select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value as Currency })}>{CCYS.map((x) => <option key={x}>{x}</option>)}</select></td>
              <td><button className="btn small" onClick={() => {
                if (!draft.symbol || !draft.accountId) return;
                save((s) => ({ ...s, holdings: [...s.holdings, { id: uid(), ...draft, name: draft.name || draft.symbol }] }));
                setDraft({ ...draft, symbol: '', quantity: 0, avgCost: 0 });
              }}>Add</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="faint" style={{ marginBottom: 0 }}>Trading 212 positions come from the API. For other holdings, update units after each buy; ↻ Update fetches prices from Yahoo Finance where it can. Unit trusts (codes like 0P…) often have no Yahoo price — type the latest price from your bank app instead; it’s kept until a live price replaces it. All holdings count in the Investing bucket.</p>
    </div>
  );
}
