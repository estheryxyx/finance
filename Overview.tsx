'use client';
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { lastMonths, monthStats, recentAverage, societyFloat } from '@/lib/analytics';
import { addMonths, gbp, monthLabel, pct } from '@/lib/format';
import { incomeAt, splitAt } from '@/lib/projection';
import { callAI, useStore } from '@/lib/store';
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

export default function Overview({ month, setMonth, go }: { month: string; setMonth: (m: string) => void; go: (t: any) => void }) {
  const { state, update } = useStore();
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const s = useMemo(() => monthStats(state.txns, month), [state.txns, month]);
  const trend = useMemo(() => {
    const all = lastMonths(month, 12).map((m) => ({ ...monthStats(state.txns, m), label: monthLabel(m) }));
    const first = all.findIndex((x) => x.income + x.spend > 0);
    return first < 0 ? all.slice(-6) : all.slice(Math.min(first, all.length - 3));
  }, [state.txns, month]);
  const avg = useMemo(() => recentAverage(state.txns, month), [state.txns, month]);
  const float = useMemo(() => societyFloat(state.txns), [state.txns]);

  const cats = Object.entries(s.byCategory).sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name, v }));
  const split = splitAt(state.plan, month);
  const planIncome = Math.max(s.income, incomeAt(state.plan, month));
  const budget = [
    { k: 'Needs', actual: s.needs + s.other, target: (planIncome * split.needs) / 100, color: c.s1 },
    { k: 'Treats', actual: s.treats, target: (planIncome * split.treats) / 100, color: c.s2 },
    { k: 'Saved + invested', actual: Math.max(0, s.net), target: (planIncome * (split.savings + split.investing)) / 100, color: c.s3, higherIsBetter: true },
  ];

  const summarise = async () => {
    setBusy(true); setErr('');
    try {
      const top = state.txns.filter((t) => t.date.startsWith(month) && t.kind === 'personal' && t.amount < 0).sort((a, b) => a.amount - b.amount).slice(0, 12)
        .map((t) => ({ d: t.date, desc: t.description, amt: t.amount, cat: t.category }));
      const text = await callAI<string>('summary', {
        month: monthLabel(month, true), thisMonth: { income: s.income, spend: s.spend, net: s.net, savingsRate: s.savingsRate, needs: s.needs, treats: s.treats, invested: s.invested, byCategory: s.byCategory },
        recentAverage: avg, plannedSplitPct: split, societyOutstanding: float.outstanding, societySpendThisMonth: s.society, biggestSpends: top,
      });
      update((st) => ({ ...st, aiSummaries: { ...st.aiSummaries, [month]: text } }));
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <>
      <div className="row spread" style={{ marginBottom: 14 }}>
        <h2 style={{ fontFamily: 'var(--serif)', fontWeight: 400, fontSize: 22, margin: 0 }}>{monthLabel(month, true)}</h2>
        <MonthPicker month={month} setMonth={setMonth} />
      </div>

      <div className="grid g5">
        <Stat label="Income" value={gbp(s.income)} sub={avg ? `3-mo avg ${gbp(avg.income)}` : 'personal income only'} />
        <Stat label="Personal spend" value={gbp(s.spend)} sub={<>Chase showed {gbp(s.rawOut)} out</>} />
        <Stat label="Left over" value={gbp(s.net)} tone={s.net >= 0 ? 'pos' : 'neg'} sub={s.income ? `${pct(s.savingsRate)} of income` : '—'} />
        <Stat label="Moved to savings / investing" value={gbp(s.invested)} sub="transfers out" />
        <Stat label="Owed to you by societies" value={gbp(float.outstanding)} sub={s.society ? `${gbp(s.society)} society spend this month` : 'all time, net of reimbursements'} />
      </div>

      <div className="grid g3 mt">
        <div className="card span2">
          <h2>Income vs personal spend <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>society + transfers excluded</span></h2>
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={trend} margin={{ top: 6, right: 6, left: -8, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(v) => gbp(v)} tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} width={64} />
              <Tooltip content={<ChartTip fmt={(v: number) => gbp(v)} />} cursor={{ fill: c.grid, opacity: 0.5 }} />
              <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12.5 }} formatter={(v: string) => <span style={{ color: c.text }}>{v}</span>} />
              <Bar dataKey="income" name="Income" fill={c.s1} radius={[4, 4, 0, 0]} maxBarSize={18} />
              <Bar dataKey="spend" name="Personal spend" fill={c.s2} radius={[4, 4, 0, 0]} maxBarSize={18} />
              <Line dataKey="net" name="Left over" stroke={c.s3} strokeWidth={2} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="card">
          <h2>Plan check</h2>
          <p className="faint" style={{ marginTop: -4 }}>vs your {month < state.plan.jobStart ? 'student' : 'post-start'} split, on {gbp(planIncome)} income</p>
          {budget.map((b) => {
            const ratio = b.target ? b.actual / b.target : 0;
            const tone = b.higherIsBetter ? (ratio >= 1 ? 'good' : ratio > 0.6 ? 'warn' : 'bad') : ratio <= 1 ? 'good' : ratio < 1.15 ? 'warn' : 'bad';
            return (
              <div key={b.k} style={{ margin: '12px 0' }}>
                <div className="row spread" style={{ fontSize: 14 }}>
                  <span>{b.k}</span>
                  <span className="num">{gbp(b.actual)} <span className="faint">/ {gbp(b.target)}</span> <span className={`pill ${tone}`}>{pct(ratio)}</span></span>
                </div>
                <div className="bar" style={{ marginTop: 6 }}><span style={{ width: `${Math.min(100, ratio * 100)}%`, background: b.color }} /></div>
              </div>
            );
          })}
          <button className="btn small ghost" onClick={() => go('Plan')}>Adjust split →</button>
        </div>
      </div>

      <div className="grid g3 mt">
        <div className="card">
          <h2>Where it went</h2>
          {cats.length === 0 ? <p className="faint">No personal spending recorded this month.</p> : (
            <ResponsiveContainer width="100%" height={Math.max(140, cats.length * 30)}>
              <BarChart data={cats} layout="vertical" margin={{ top: 0, right: 48, left: 0, bottom: 0 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" width={118} tick={{ fontSize: 12.5, fill: c.text }} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTip fmt={(v: number) => `${gbp(v, 2)} · ${pct(v / s.spend)}`} />} cursor={{ fill: c.grid, opacity: 0.5 }} />
                <Bar dataKey="v" name="Spent" fill={c.s1} radius={[0, 4, 4, 0]} maxBarSize={16}
                  label={{ position: 'right', fontSize: 12, fill: c.axis, formatter: (v: number) => gbp(v) }}>
                  {cats.map((x) => <Cell key={x.name} fill={c.s1} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card span2">
          <h2>
            Monthly review
            <button className="btn small ai" onClick={summarise} disabled={busy}>{busy ? 'Thinking…' : state.aiSummaries[month] ? '✦ Regenerate' : '✦ Generate with AI'}</button>
          </h2>
          {err && <p className="err">{err}</p>}
          {state.aiSummaries[month] ? <div className="ai-out">{state.aiSummaries[month]}</div> : (
            <p className="faint">Generates a short review of this month: what moved vs your recent average, how you tracked against your split, and two small actions. Needs <code>ANTHROPIC_API_KEY</code> set on Vercel.</p>
          )}
          {float.rows.length > 0 && (
            <>
              <h3 className="mt">Society float</h3>
              <table>
                <thead><tr><th>Society</th><th className="num">Paid by you</th><th className="num">Reimbursed</th><th className="num">Outstanding</th></tr></thead>
                <tbody>
                  {float.rows.map((r) => (
                    <tr key={r.society}><td>{r.society}</td><td className="num">{gbp(r.paid, 2)}</td><td className="num">{gbp(r.back, 2)}</td>
                      <td className="num">{Math.abs(r.outstanding) < 0.5 ? <span className="pill good">settled</span> : gbp(r.outstanding, 2)}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      </div>
    </>
  );
}
