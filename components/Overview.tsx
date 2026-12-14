'use client';
import { Fragment, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { friendsFloat, lastMonths, societyFloat } from '@/lib/analytics';
import { monthBudget, periodBudget, pots, termOf, yearPlan } from '@/lib/budget';
import { addMonths, gbp, monthLabel, pct } from '@/lib/format';
import { useAI } from '@/lib/ai';
import { useStore } from '@/lib/store';
import { ExpectedCard, OwedCard, ReviewCard } from './Pending';
import { ChartTip, Stat, useColors } from './ui';

export function MonthPicker({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  return (
    <div className="row">
      <button className="btn small" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">‹</button>
      <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      <button className="btn small" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">›</button>
    </div>
  );
}

function status(spent: number, budget: number, elapsed: number) {
  if (budget <= 0) return spent > 0 ? { tone: 'bad', label: 'no budget' } : { tone: '', label: '—' };
  const used = spent / budget;
  if (used > 1) return { tone: 'bad', label: `over by ${gbp(spent - budget)}` };
  if (elapsed < 1 && used > elapsed + 0.1) return { tone: 'warn', label: 'ahead of pace' };
  return { tone: 'good', label: elapsed < 1 ? 'on pace' : 'within' };
}

export default function Overview({ month, setMonth, go }: { month: string; setMonth: (m: string) => void; go: (t: any) => void }) {
  const { state, update } = useStore();
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const callAI = useAI();
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<'month' | 'term'>('month');
  const term = termOf(month);

  const plan = useMemo(() => yearPlan(state.budget), [state.budget]);
  const mb = useMemo(() => (view === 'term' ? periodBudget(state, term.months) : monthBudget(state, month, plan)), [state, month, plan, view, term.months.join()]);
  const flaggedNow = useMemo(() => state.txns.filter((t) => t.flagged && (view === 'term' ? term.months.includes(t.date.slice(0, 7)) : t.date.startsWith(month))).length, [state.txns, view, month, term.months.join()]);
  const p = useMemo(() => pots(state, month), [state, month]);
  const float = useMemo(() => societyFloat(state.txns), [state.txns]);
  const friends = useMemo(() => friendsFloat(state.txns), [state.txns]);
  const trend = useMemo(() => {
    const all = lastMonths(month, 12).map((m) => { const x = monthBudget(state, m, plan); return { label: monthLabel(m), budget: x.total, spent: x.spent, travel: x.travelSpend }; });
    const first = all.findIndex((x) => x.budget + x.spent > 0);
    return first < 0 ? all.slice(-6) : all.slice(Math.min(first, all.length - 3));
  }, [state, month, plan]);
  const s = mb.stats;
  const elapsedPct = Math.round(mb.elapsed * 100);

  const summarise = async () => {
    setBusy(true); setErr('');
    try {
      const top = state.txns.filter((t) => t.date.startsWith(month) && t.kind === 'personal' && t.amount < 0).sort((a, b) => a.amount - b.amount).slice(0, 15)
        .map((t) => ({ d: t.date, desc: t.description, amt: t.amount, cat: t.category, sub: t.sub }));
      const text = await callAI<string>('summary', {
        month: monthLabel(month, true), shareOfMonthElapsed: mb.elapsed,
        flexibleBudget: { base: mb.base, hourlyTopUp: mb.hourly, total: mb.total, spent: mb.spent, left: mb.left },
        categories: mb.lines.map((l) => ({ name: l.name, targetPct: l.pct, budget: Math.round(l.budget), spent: Math.round(l.spent), subcategories: l.subs })),
        uncategorised: mb.uncategorised, travelSpendThisMonth: mb.travelSpend, travelFundBalance: p.travel, sideIncome: mb.side,
        savingsBalanceInclSweeps: p.savings, rent: { accruedThisMonth: mb.rentAccrued, paidThisMonth: mb.rentPaid },
        owedBySocieties: float.outstanding, owedByFriends: friends.outstanding, unresolvedFlagged: s.flagged, biggestSpends: top,
      });
      update((st) => ({ ...st, aiSummaries: { ...st.aiSummaries, [month]: text } }));
    } catch (e: any) { if (e.message !== 'Cancelled.') setErr(e.message); }
    setBusy(false);
  };

  return (
    <>
      <div className="row spread" style={{ marginBottom: 14 }}>
        <h2 style={{ fontFamily: 'var(--serif)', fontWeight: 400, fontSize: 22, margin: 0 }}>
          {view === 'term' ? `${term.name} (${monthLabel(term.months[0])} – ${monthLabel(term.months[2])})` : monthLabel(month, true)} {mb.elapsed > 0 && mb.elapsed < 1 && <span className="faint" style={{ fontFamily: 'var(--sans)', fontSize: 14 }}>· {elapsedPct}% through the {view}</span>}
        </h2>
        <div className="row">
          <nav className="tabs small">
            <button className={view === 'month' ? 'on' : ''} onClick={() => setView('month')}>Month</button>
            <button className={view === 'term' ? 'on' : ''} onClick={() => setView('term')}>Term</button>
          </nav>
          <MonthPicker month={month} setMonth={(m) => setMonth(view === 'term' ? (m > month ? addMonths(term.months[2], 1) : addMonths(term.months[0], -1)) : m)} />
        </div>
      </div>

      {!mb.inWindow && <div className="banner">This month is outside your scholarship year ({monthLabel(state.budget.spreadFrom, true)} + {state.budget.spreadMonths} months), so there’s no flexible budget. Spending is still tracked.</div>}

      <div className="grid g5">
        <Stat label="Flexible budget" value={gbp(mb.total)} sub={mb.hourly ? `${gbp(mb.base)} + ${gbp(mb.hourly)} hourly pay` : 'from scholarship, after rent'} />
        <Stat label="Spent from it" value={gbp(mb.spent)} sub={<>{mb.total ? pct(mb.spent / mb.total) : '—'} used{flaggedNow ? <> · <span style={{ color: 'var(--warn)' }}>⚑ {flaggedNow} unresolved</span></> : null}</>} />
        <Stat label={mb.elapsed < 1 ? `Left this ${view}` : 'Left over → savings'} value={gbp(mb.left)} tone={mb.left >= 0 ? 'pos' : 'neg'} sub={mb.elapsed > 0 && mb.elapsed < 1 && mb.left > 0 ? `${gbp(mb.left / Math.max(1, Math.round((1 - mb.elapsed) * 30 * (view === 'term' ? 3 : 1))))}/day for the rest of the ${view}` : mb.left < 0 ? 'comes out of savings' : ' '} />
        <Stat label="Travel fund" value={gbp(p.travel)} tone={p.travel < 0 ? 'neg' : undefined} sub={mb.travelSpend ? `${gbp(mb.travelSpend)} spent on travel this ${view}` : 'balance to date'} />
        <Stat label="Owed to you" value={gbp(float.outstanding + friends.outstanding)} sub={`societies ${gbp(float.outstanding)} · friends ${gbp(friends.outstanding)}`} />
      </div>

      <div className="grid g3 mt">
        <div className="card span2">
          <h2>Budget vs actual <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>tap a row for the breakdown</span></h2>
          <div className="tablewrap">
            <table className="budget">
              <thead><tr><th>Category</th><th className="num">Target</th><th className="num">Budget</th><th className="num">Spent</th><th className="num">Left</th><th style={{ width: '28%' }}></th><th></th></tr></thead>
              <tbody>
                {mb.lines.map((l) => {
                  const st = status(l.spent, l.budget, mb.elapsed);
                  const used = l.budget > 0 ? l.spent / l.budget : 0;
                  const subs = Object.entries(l.subs).filter(([, v]) => Math.abs(v) > 0.005).sort((a, b) => b[1] - a[1]);
                  return (
                    <Fragment key={l.name}>
                      <tr onClick={() => setOpen(open === l.name ? null : l.name)} style={{ cursor: 'pointer' }}>
                        <td><b style={{ fontWeight: 500 }}>{l.name}</b>{l.topUp > 0 && <div className="faint">+{gbp(l.topUp)} hourly pay</div>}</td>
                        <td className="num faint">{l.pct}%</td>
                        <td className="num">{gbp(l.budget)}</td>
                        <td className="num">{gbp(l.spent)}</td>
                        <td className={`num ${l.left < 0 ? 'neg' : ''}`}>{gbp(l.left)}</td>
                        <td>
                          <div className="pacebar">
                            <span className={`fill ${st.tone}`} style={{ width: `${Math.min(100, used * 100)}%` }} />
                            {mb.elapsed > 0 && mb.elapsed < 1 && <span className="marker" style={{ left: `${mb.elapsed * 100}%` }} title="where you'd be at an even pace" />}
                          </div>
                        </td>
                        <td>{st.tone && <span className={`pill ${st.tone}`}>{st.label}</span>}</td>
                      </tr>
                      {open === l.name && (
                        <tr className="expand"><td colSpan={7}>
                          {subs.length === 0 ? <span className="faint">Nothing spent here yet.</span> : subs.map(([k, v]) => {
                            const dets = Object.entries(l.details).filter(([dk]) => dk.startsWith(`${k} › `)).sort((a, b) => b[1].v - a[1].v);
                            return (
                              <div key={k} style={{ padding: '3px 0' }}>
                                <div className="row spread">
                                  <span>{k === '—' ? <span className="faint">no subcategory</span> : k}</span>
                                  <span className="num">{gbp(v, 2)} <span className="faint">{pct(v / Math.max(l.spent, 0.01))}</span></span>
                                </div>
                                {dets.map(([dk, d]) => (
                                  <div key={dk} className="row spread faint" style={{ paddingLeft: 16 }}>
                                    <span>{dk.split(' › ').slice(1).join(' › ')}{d.n > 1 ? ` ×${d.n}` : ''}</span><span className="num">{gbp(d.v, 2)}</span>
                                  </div>
                                ))}
                              </div>
                            );
                          })}
                          <button className="btn small ghost mt" onClick={() => go('Transactions')}>See transactions →</button>
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
                {mb.otherRows.map((r) => (
                  <tr key={r.name} style={{ background: r.spent > 0 ? 'var(--warn-soft)' : 'var(--good-soft)' }}>
                    <td colSpan={3}>{r.name} <span className="faint">— {r.spent > 0 ? 'counts against your budget until sorted' : 'unmatched refunds, credited to your budget until linked'}</span></td>
                    <td className="num">{gbp(r.spent)}</td><td colSpan={2}></td>
                    <td><button className="btn small" onClick={() => go('Transactions')}>Sort</button></td>
                  </tr>
                ))}
                <tr className="total">
                  <td>Total</td><td className="num faint">{mb.lines.reduce((a, l) => a + l.pct, 0)}%</td>
                  <td className="num">{gbp(mb.total)}</td><td className="num">{gbp(mb.spent)}</td>
                  <td className={`num ${mb.left < 0 ? 'neg' : 'pos'}`}>{gbp(mb.left)}</td><td colSpan={2}></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="faint" style={{ marginBottom: 0 }}>Bar = share of budget used. The thin line marks how far through the month you are — a bar past the line means you’re spending faster than an even pace.</p>
        </div>

        <div className="card">
          <h2>Pots & rent</h2>
          <h3>This month’s side income</h3>
          {mb.side ? (
            <table><tbody>
              <tr><td>Received</td><td className="num"><b>{gbp(mb.side)}</b></td></tr>
              <tr><td>→ Travel fund ({state.budget.pot.travel}%)</td><td className="num">{gbp(mb.pot.travel)}</td></tr>
              <tr><td>→ Investing ({state.budget.pot.investing}%)</td><td className="num">{gbp(mb.pot.investing)}</td></tr>
              <tr><td>→ Savings ({state.budget.pot.savings}%)</td><td className="num">{gbp(mb.pot.savings)}</td></tr>
            </tbody></table>
          ) : <p className="faint">None categorised as Side income yet this month.</p>}
          <h3 className="mt">Balances to date</h3>
          <table><tbody>
            <tr><td>Travel fund</td><td className={`num ${p.travel < 0 ? 'neg' : ''}`}>{gbp(p.travel)}</td></tr>
            <tr><td>Savings <span className="faint">incl. {gbp(p.swept)} swept</span></td><td className={`num ${p.savings < 0 ? 'neg' : ''}`}>{gbp(p.savings)}</td></tr>
            <tr><td>Investing: allocated</td><td className="num">{gbp(p.investAlloc)}</td></tr>
            <tr><td>Investing: actually moved</td><td className="num">{gbp(p.invested)}</td></tr>
            {p.oneoffs > 0 && <tr><td>One-offs paid from savings <span className="faint">{mb.oneoff ? `(${gbp(mb.oneoff)} this ${view})` : ''}</span></td><td className="num">−{gbp(p.oneoffs)}</td></tr>}
            {p.toInvest > 1 && <tr><td colSpan={2}><span className="pill accent">Move {gbp(p.toInvest)} to Trading 212 / DBS</span></td></tr>}
          </tbody></table>
          <h3 className="mt">Rent</h3>
          <table><tbody>
            <tr><td>This month: {mb.nights} nights</td><td className="num">{gbp(mb.rentAccrued, 2)}</td></tr>
            <tr><td>Accrued this year</td><td className="num">{gbp(p.rentAccrued)}</td></tr>
            <tr><td>Paid via college bill</td><td className="num">{gbp(p.rentPaid)}</td></tr>
            <tr><td><b>{p.rentOutstanding >= 0 ? 'Still to be billed' : 'Billed ahead of nights so far'}</b></td><td className="num"><b>{gbp(Math.abs(p.rentOutstanding))}</b></td></tr>
          </tbody></table>
          <button className="btn small ghost mt" onClick={() => go('Budget')}>Edit budget setup →</button>
        </div>
      </div>

      <div className="grid g3 mt">
        <div className="card span2">
          <h2>Flexible spending by month</h2>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={trend} margin={{ top: 6, right: 6, left: -8, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(v) => gbp(v)} tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} width={64} />
              <Tooltip content={<ChartTip fmt={(v: number) => gbp(v)} />} cursor={{ fill: c.grid, opacity: 0.5 }} />
              <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12.5 }} formatter={(v: string) => <span style={{ color: c.text }}>{v}</span>} />
              <Bar dataKey="spent" name="Spent from budget" fill={c.s1} radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Bar dataKey="travel" name="Travel (from fund)" fill={c.s2} radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Line dataKey="budget" name="Flexible budget" stroke={c.axis} strokeDasharray="5 4" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="card">
          <h2>Biggest subcategories</h2>
          <SubBars mb={mb} />
        </div>
      </div>

      <div className="grid g3 mt">
        <div className="card span2">
          <h2>
            Monthly review
            <button className="btn small ai" onClick={summarise} disabled={busy}>{busy ? (state.aiMode === 'api' ? 'Thinking…' : 'Waiting for your paste…') : state.aiSummaries[month] ? '✦ Regenerate' : '✦ Generate with Claude'}</button>
          </h2>
          {err && <p className="err">{err}</p>}
          {state.aiSummaries[month] ? <div className="ai-out">{state.aiSummaries[month]}</div> : (
            <p className="faint">A short read on this month against your targets: which categories are ahead of pace, what drove them, and two small adjustments.</p>
          )}
        </div>
        <ReviewCard go={() => go('Transactions')} />
      </div>

      <div className="grid g2 mt">
        <ExpectedCard />
        <OwedCard />
      </div>
    </>
  );
}

function SubBars({ mb }: { mb: ReturnType<typeof monthBudget> }) {
  const c = useColors();
  const rows = mb.lines.flatMap((l) => Object.entries(l.subs).map(([k, v]) => ({ name: k === '—' ? l.name : k, cat: l.name, v })))
    .filter((r) => r.v > 0.5).sort((a, b) => b.v - a.v).slice(0, 8);
  if (!rows.length) return <p className="faint">No spending yet this month.</p>;
  return (
    <ResponsiveContainer width="100%" height={rows.length * 32 + 8}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 48, left: 0, bottom: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 12.5, fill: c.text }} axisLine={false} tickLine={false} />
        <Tooltip content={<ChartTip fmt={(v: number) => gbp(v, 2)} />} cursor={{ fill: c.grid, opacity: 0.5 }} />
        <Bar dataKey="v" name="Spent" fill={c.s1} radius={[0, 4, 4, 0]} maxBarSize={16} label={{ position: 'right', fontSize: 12, fill: c.axis, formatter: (v: number) => gbp(v) }} />
      </BarChart>
    </ResponsiveContainer>
  );
}
