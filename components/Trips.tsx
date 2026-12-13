'use client';
import { useMemo, useState } from 'react';
import { tripStats } from '@/lib/analytics';
import { pots } from '@/lib/budget';
import { gbp, thisMonth, uid } from '@/lib/format';
import { useStore } from '@/lib/store';
import { assignTrip, tripDays, tripSuggestions } from '@/lib/trips';
import type { Trip } from '@/lib/types';
import { NumInput, Stat, useColors } from './ui';

const fmtDate = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' });

export default function Trips() {
  const { state, update } = useStore();
  const [draft, setDraft] = useState({ name: '', from: '', to: '', budget: 0 });
  const [open, setOpen] = useState<string | null>(state.trips[state.trips.length - 1]?.id ?? null);
  const p = useMemo(() => pots(state, thisMonth()), [state]);
  const trips = [...state.trips].sort((a, b) => b.from.localeCompare(a.from));
  const stats = useMemo(() => Object.fromEntries(state.trips.map((t) => [t.id, tripStats(state.txns, t.id, state.cats)])), [state.txns, state.trips, state.cats]);
  const unassigned = state.txns.filter((t) => t.kind === 'personal' && t.category === 'Travel' && !t.tripId && t.amount < 0).sort((a, b) => b.date.localeCompare(a.date));

  const addTrip = () => {
    if (!draft.name || !draft.from || !draft.to) return;
    const trip: Trip = { id: uid(), name: draft.name, from: draft.from, to: draft.to < draft.from ? draft.from : draft.to, budget: draft.budget || undefined };
    update((s) => ({ ...s, trips: [...s.trips, trip] }));
    setOpen(trip.id);
    setDraft({ name: '', from: '', to: '', budget: 0 });
  };
  const assign = (ids: string[], trip?: Trip) => update((s) => ({ ...s, txns: s.txns.map((t) => (ids.includes(t.id) ? assignTrip(t, trip, s.cats) : t)) }));
  const allSpent = trips.reduce((a, t) => a + (stats[t.id]?.total ?? 0), 0);

  return (
    <>
      <div className="grid g4">
        <Stat label="Travel fund balance" value={gbp(p.travel)} tone={p.travel < 0 ? 'neg' : undefined} sub={`${state.budget.pot.travel}% of side income, minus travel spend`} />
        <Stat label="Trips" value={String(state.trips.length)} sub={`${gbp(allSpent)} your share in total`} />
        <Stat label="Travel not on a trip" value={gbp(-unassigned.reduce((a, t) => a + t.amount, 0))} sub={`${unassigned.length} transactions`} />
        <div className="card">
          <h2>New trip</h2>
          <div className="grid" style={{ gridTemplateColumns: '1fr', gap: 6 }}>
            <input placeholder="e.g. Lisbon, Easter vac" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
              <input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value, to: draft.to || e.target.value })} style={{ flex: 1, minWidth: 0 }} />
              <input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} style={{ flex: 1, minWidth: 0 }} />
            </div>
            <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
              <NumInput value={draft.budget || NaN} step={50} placeholder="budget £ (optional)" onChange={(v) => setDraft({ ...draft, budget: v })} style={{ flex: 1, minWidth: 0 }} />
              <button className="btn small primary" onClick={addTrip}>Add</button>
            </div>
          </div>
        </div>
      </div>

      {unassigned.length > 0 && state.trips.length > 0 && (
        <div className="card mt">
          <h2>Travel spending not on a trip yet <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>flights and bookings made in advance usually land here</span></h2>
          <table><tbody>
            {unassigned.slice(0, 12).map((t) => (
              <tr key={t.id}>
                <td className="faint" style={{ whiteSpace: 'nowrap' }}>{fmtDate(t.date)}</td>
                <td>{t.description}<div className="faint">{t.sub ?? 'Travel'}</div></td>
                <td className="num">{gbp(t.amount, 2)}</td>
                <td><select value="" onChange={(e) => assign([t.id], state.trips.find((x) => x.id === e.target.value))}>
                  <option value="">Assign to…</option>{trips.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select></td>
              </tr>
            ))}
          </tbody></table>
        </div>
      )}

      {trips.length === 0 && <div className="card mt"><p className="faint" style={{ margin: 0 }}>Add a trip with its dates. Ledger then suggests the transactions from those days, and anything you add moves into Travel so it draws on your travel fund rather than your monthly budget.</p></div>}

      {trips.map((trip) => (
        <TripCard key={trip.id} trip={trip} open={open === trip.id} toggle={() => setOpen(open === trip.id ? null : trip.id)} assign={assign} stats={stats[trip.id]} />
      ))}

      {trips.length > 1 && (
        <div className="card mt">
          <h2>Compare trips</h2>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Trip</th><th className="num">Days</th><th className="num">Your cost</th><th className="num">Per day</th><th className="num">Stay / night</th><th className="num">Food / day</th><th className="num">Getting there</th><th className="num">vs budget</th></tr></thead>
              <tbody>
                {trips.map((t) => {
                  const s = stats[t.id]; const d = tripDays(t);
                  const nights = Math.max(1, d - 1);
                  return (
                    <tr key={t.id}>
                      <td>{t.name}<div className="faint">{fmtDate(t.from)} – {fmtDate(t.to)}</div></td>
                      <td className="num">{d}</td>
                      <td className="num"><b>{gbp(s.total)}</b></td>
                      <td className="num">{gbp(s.total / d)}</td>
                      <td className="num">{gbp((s.bySub['Accommodation'] ?? 0) / nights)}</td>
                      <td className="num">{gbp((s.bySub['Food & drink'] ?? 0) / d)}</td>
                      <td className="num">{gbp((s.bySub['Flights'] ?? 0) + (s.bySub['Trains & coaches'] ?? 0))}</td>
                      <td className="num">{t.budget ? <span className={`pill ${s.total <= t.budget ? 'good' : 'bad'}`}>{gbp(s.total - t.budget)}</span> : <span className="faint">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function TripCard({ trip, open, toggle, assign, stats }: {
  trip: Trip; open: boolean; toggle: () => void; assign: (ids: string[], trip?: Trip) => void; stats: ReturnType<typeof tripStats>;
}) {
  const { state, update } = useStore();
  const c = useColors();
  const [picked, setPicked] = useState<string[]>([]);
  const days = tripDays(trip);
  const sugg = useMemo(() => tripSuggestions(state.txns, trip, state.cats), [state.txns, trip, state.cats]);
  const subs = Object.entries(stats.bySub).filter(([, v]) => Math.abs(v) > 0.5).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...subs.map(([, v]) => v));
  const setTrip = (p: Partial<Trip>) => update((s) => ({ ...s, trips: s.trips.map((x) => (x.id === trip.id ? { ...x, ...p } : x)) }));
  const suggestions = [...sugg.during, ...sugg.bookings.filter((t) => Date.parse(trip.from) - Date.parse(t.date) < 200 * 86400000)];

  return (
    <div className="card mt">
      <div className="row spread" onClick={toggle} style={{ cursor: 'pointer' }}>
        <div>
          <h3 style={{ margin: 0, fontFamily: 'var(--serif)', fontWeight: 400, fontSize: 21 }}>✈ {trip.name}</h3>
          <div className="faint">{fmtDate(trip.from)} – {fmtDate(trip.to)} · {days} day{days > 1 ? 's' : ''} · {stats.list.length} transactions</div>
        </div>
        <div className="row">
          {suggestions.length > 0 && <span className="pill accent">{suggestions.length} suggested</span>}
          {stats.stillOwed > 0.5 && <span className="pill warn">friends owe {gbp(stats.stillOwed)}</span>}
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 24 }}>{gbp(stats.total)}</div>
            <div className="faint">{gbp(stats.total / days)}/day{trip.budget ? ` · budget ${gbp(trip.budget)}` : ''}</div>
          </div>
        </div>
      </div>
      {trip.budget ? <div className="bar" style={{ marginTop: 10 }}><span style={{ width: `${Math.min(100, (stats.total / trip.budget) * 100)}%`, background: stats.total > trip.budget ? 'var(--bad)' : c.s2 }} /></div> : null}

      {open && (
        <div className="grid g3 mt">
          <div>
            <h3>Where it went</h3>
            {subs.length === 0 ? <p className="faint">Nothing on this trip yet.</p> : subs.map(([k, v]) => (
              <div key={k} style={{ margin: '6px 0' }}>
                <div className="row spread" style={{ fontSize: 14 }}><span>{k}</span><span className="num">{gbp(v, 2)} <span className="faint">{gbp(v / days)}/day</span></span></div>
                <div className="bar" style={{ marginTop: 4 }}><span style={{ width: `${(v / max) * 100}%`, background: c.s2 }} /></div>
              </div>
            ))}
            {stats.fronted > 0 && <p className="faint">You also fronted {gbp(stats.fronted)} for friends{stats.stillOwed > 0.5 ? `, ${gbp(stats.stillOwed)} still owed` : ', all paid back'}.</p>}
            <h3 className="mt">Trip settings</h3>
            <div className="grid g2" style={{ gap: 6 }}>
              <input value={trip.name} onChange={(e) => setTrip({ name: e.target.value })} />
              <NumInput value={trip.budget ?? NaN} step={50} onChange={(v) => setTrip({ budget: v || undefined })} placeholder="budget £ (optional)" />
              <input type="date" value={trip.from} onChange={(e) => setTrip({ from: e.target.value })} />
              <input type="date" value={trip.to} onChange={(e) => setTrip({ to: e.target.value })} />
            </div>
            <button className="btn small ghost mt" style={{ color: 'var(--bad)' }} onClick={() => {
              if (!confirm(`Delete “${trip.name}”? Its transactions stay, just unlinked.`)) return;
              update((s) => ({ ...s, trips: s.trips.filter((x) => x.id !== trip.id), txns: s.txns.map((t) => (t.tripId === trip.id ? { ...t, tripId: undefined } : t)) }));
            }}>Delete trip</button>
          </div>

          <div className="span2">
            {suggestions.length > 0 && (
              <div className="split-box" style={{ marginBottom: 12 }}>
                <div className="row spread">
                  <b>Suggested for this trip</b>
                  <span className="row">
                    <button className="btn small" onClick={() => setPicked(picked.length === suggestions.length ? [] : suggestions.map((t) => t.id))}>{picked.length === suggestions.length ? 'None' : 'All'}</button>
                    <button className="btn small primary" disabled={!picked.length} onClick={() => { assign(picked, trip); setPicked([]); }}>Add {picked.length || ''}</button>
                  </span>
                </div>
                <table style={{ marginTop: 6 }}><tbody>
                  {suggestions.map((t) => (
                    <tr key={t.id}>
                      <td><input type="checkbox" checked={picked.includes(t.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, t.id] : picked.filter((x) => x !== t.id))} /></td>
                      <td className="faint" style={{ whiteSpace: 'nowrap' }}>{fmtDate(t.date)}</td>
                      <td>{t.description}<div className="faint">{t.category}{t.sub ? ` › ${t.sub}` : ''}{t.date < trip.from ? ' · booked before' : ''}</div></td>
                      <td className="num">{gbp(t.amount, 2)}</td>
                    </tr>
                  ))}
                </tbody></table>
                <p className="faint" style={{ marginBottom: 0 }}>Adding moves them into Travel (eating out → Food & drink, transport → Local transport, …) so they come out of the travel fund, not your monthly budget.</p>
              </div>
            )}
            <h3>On this trip</h3>
            {stats.list.length === 0 ? <p className="faint">No transactions yet. Add suggested ones above, or open a transaction’s Details and pick this trip.</p> : (
              <table><tbody>
                {stats.list.map((t) => (
                  <tr key={t.id}>
                    <td className="faint" style={{ whiteSpace: 'nowrap' }}>{fmtDate(t.date)}</td>
                    <td>{t.description}{t.detail && <span className="faint"> · {t.detail}</span>}{t.split?.length ? <div className="faint">split — your share {gbp(-t.amount - t.split.reduce((a, p) => a + p.amount, 0), 2)}</div> : null}</td>
                    <td>
                      <select value={t.sub ?? ''} onChange={(e) => update((s) => ({ ...s, txns: s.txns.map((x) => (x.id === t.id ? { ...x, sub: e.target.value || undefined } : x)) }))}>
                        <option value="">—</option>{(state.cats.find((x) => x.name === t.category)?.subs ?? []).map((x) => <option key={x}>{x}</option>)}
                      </select>
                    </td>
                    <td className={`num ${t.amount > 0 ? 'pos' : ''}`}>{gbp(t.amount, 2)}</td>
                    <td><button className="btn small ghost" title="Remove from trip" onClick={() => assign([t.id], undefined)}>✕</button></td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
