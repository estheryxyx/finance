'use client';
import { useMemo } from 'react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { portfolio, recentAverage } from '@/lib/analytics';
import { gbp, monthLabel, pct, thisMonth, uid } from '@/lib/format';
import { goalStatus, incomeAt, project } from '@/lib/projection';
import { useStore } from '@/lib/store';
import { takeHome } from '@/lib/tax';
import type { Plan, Split } from '@/lib/types';
import { ChartTip, Field, NumInput, useColors } from './ui';

const KEYS: (keyof Split)[] = ['needs', 'treats', 'savings', 'investing'];
const LABEL: Record<keyof Split, string> = { needs: 'Needs', treats: 'Treats', savings: 'Savings', investing: 'Investing' };

function SplitEditor({ title, income, split, onChange, actual }: { title: string; income: number; split: Split; onChange: (s: Split) => void; actual?: { needs: number; treats: number } | null }) {
  const c = useColors();
  const colors = { needs: c.s1, treats: c.s2, savings: c.s3, investing: c.s4 };
  const total = KEYS.reduce((a, k) => a + split[k], 0);
  return (
    <div className="card">
      <h2>{title}</h2>
      <div className="stat"><div className="value">{gbp(income)}<span className="faint" style={{ fontFamily: 'var(--sans)', fontSize: 14 }}> / month</span></div></div>
      <div style={{ display: 'flex', height: 10, borderRadius: 99, overflow: 'hidden', gap: 2, margin: '12px 0 8px' }}>
        {KEYS.map((k) => <span key={k} style={{ width: `${(split[k] / Math.max(total, 100)) * 100}%`, background: colors[k] }} />)}
      </div>
      {KEYS.map((k) => (
        <div className="split-row" key={k}>
          <span><i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: colors[k], marginRight: 7 }} />{LABEL[k]}</span>
          <input type="range" min={0} max={80} value={split[k]} onChange={(e) => onChange({ ...split, [k]: +e.target.value })} aria-label={LABEL[k]} />
          <span className="num">{split[k]}%</span>
          <span className="num"><b>{gbp((income * split[k]) / 100)}</b></span>
        </div>
      ))}
      <div className="row spread mt">
        {total !== 100 ? <span className="pill bad">Adds up to {total}% — adjust to 100%</span> : <span className="pill good">Balanced</span>}
        <span className="faint">Treats ≈ {gbp((income * split.treats) / 100 / 4.33)}/week</span>
      </div>
      {actual && (
        <p className="faint" style={{ marginBottom: 0 }}>
          Your last few months: needs {gbp(actual.needs)} ({pct(actual.needs / income)}), treats {gbp(actual.treats)} ({pct(actual.treats / income)}).
        </p>
      )}
    </div>
  );
}

export default function PlanView() {
  const { state, update } = useStore();
  const c = useColors();
  const plan = state.plan;
  const set = (p: Partial<Plan>) => update((s) => ({ ...s, plan: { ...s.plan, ...p } }));

  const th = takeHome(plan.salaryGross * (1 + plan.bonusPct / 100), plan.pensionPct, plan.studentLoan);
  const jobIncome = incomeAt(plan, plan.jobStart);
  const avg = useMemo(() => recentAverage(state.txns, thisMonth()), [state.txns]);
  const pf = useMemo(() => portfolio(state), [state]);
  const incoming = useMemo(() => (state.expected ?? []).filter((e) => e.status === 'pending').reduce((a, e) => a + e.amount, 0), [state.expected]);
  const proj = useMemo(() => project(plan, pf.cash + incoming, pf.value), [plan, pf.cash, pf.value, incoming]);
  const yearly = proj.filter((_, i) => i % 12 === 0 && i > 0);

  const goals = state.goals.map((g) => ({ g, st: goalStatus(g, plan) }));

  return (
    <>
      <div className="grid g3">
        <div className="card">
          <h2>Income assumptions</h2>
          <div className="grid g2">
            <Field label="Allowance (now)"><NumInput value={plan.allowanceMonthly} step={10} onChange={(v) => set({ allowanceMonthly: v })} /></Field>
            <Field label="Job starts"><input type="month" value={plan.jobStart} onChange={(e) => set({ jobStart: e.target.value })} /></Field>
            <Field label="Base salary (gross £)"><NumInput value={plan.salaryGross} step={500} onChange={(v) => set({ salaryGross: v })} /></Field>
            <Field label="Bonus % of base"><NumInput value={plan.bonusPct} onChange={(v) => set({ bonusPct: v })} /></Field>
            <Field label="Your pension %"><NumInput value={plan.pensionPct} onChange={(v) => set({ pensionPct: v })} /></Field>
            <Field label="Student loan">
              <select value={plan.studentLoan} onChange={(e) => set({ studentLoan: e.target.value as Plan['studentLoan'] })}>
                <option value="none">None</option><option value="plan2">Plan 2</option><option value="plan5">Plan 5</option>
              </select>
            </Field>
          </div>
          <label className="row mt" style={{ fontSize: 13.5 }}>
            <input type="checkbox" checked={plan.salaryConfirmed} onChange={(e) => set({ salaryConfirmed: e.target.checked })} /> Salary confirmed
          </label>
          {!plan.salaryConfirmed && <p className="faint" style={{ marginBottom: 0 }}>Placeholder: McKinsey London BA base is reported around £49–55k. Update when your offer letter lands.</p>}
        </div>

        <div className="card">
          <h2>Take-home from {monthLabel(plan.jobStart, true)}</h2>
          <table>
            <tbody>
              <tr><td>Gross incl. bonus</td><td className="num">{gbp(th.gross)}</td></tr>
              <tr><td>Pension</td><td className="num">−{gbp(th.pension)}</td></tr>
              <tr><td>Income tax</td><td className="num">−{gbp(th.incomeTax)}</td></tr>
              <tr><td>National Insurance</td><td className="num">−{gbp(th.ni)}</td></tr>
              {th.studentLoan > 0 && <tr><td>Student loan</td><td className="num">−{gbp(th.studentLoan)}</td></tr>}
              <tr><td><b>Net per year</b></td><td className="num"><b>{gbp(th.net)}</b></td></tr>
              <tr><td><b>Net per month</b></td><td className="num"><b>{gbp(th.netMonthly)}</b></td></tr>
            </tbody>
          </table>
          <p className="faint" style={{ marginBottom: 0 }}>England, 2026/27 bands (frozen to 2031). Bonus is averaged across the year; in reality it lands as a lump.</p>
        </div>

        <div className="card">
          <h2>Projection assumptions</h2>
          <div className="grid g2">
            <Field label="Years"><NumInput value={plan.years} onChange={(v) => set({ years: Math.max(1, Math.min(15, Math.round(v))) })} /></Field>
            <Field label="Salary growth %/yr"><NumInput value={plan.salaryGrowthPct} onChange={(v) => set({ salaryGrowthPct: v })} /></Field>
            <Field label="Cash interest %"><NumInput value={plan.cashRatePct} step={0.1} onChange={(v) => set({ cashRatePct: v })} /></Field>
            <Field label="Investment return %"><NumInput value={plan.investReturnPct} step={0.5} onChange={(v) => set({ investReturnPct: v })} /></Field>
          </div>
          <p className="faint" style={{ marginBottom: 0 }}>Starts from today’s tracked cash ({gbp(pf.cash)}{incoming ? `, plus ${gbp(incoming)} net expected` : ''}) and investments ({gbp(pf.value)}). The band shows return ±4%/yr.</p>
        </div>
      </div>

      <div className="grid g2 mt">
        <SplitEditor title={`Now — until ${monthLabel(plan.jobStart)}`} income={plan.allowanceMonthly} split={plan.splitNow} onChange={(s) => set({ splitNow: s })} actual={avg} />
        <SplitEditor title={`From ${monthLabel(plan.jobStart)}`} income={jobIncome} split={plan.splitJob} onChange={(s) => set({ splitJob: s })} />
      </div>

      <div className="card mt">
        <h2>Goals <button className="btn small" onClick={() => update((s) => ({ ...s, goals: [...s.goals, { id: uid(), name: 'New goal', target: 1000, saved: 0, deadline: '2028-12', bucket: 'savings' }] }))}>+ Add goal</button></h2>
        <div className="tablewrap">
          <table>
            <thead><tr><th>Goal</th><th className="num">Target</th><th className="num">Saved so far</th><th>By</th><th>Funded from</th><th>Progress</th><th className="num">Needs / month</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {goals.map(({ g, st }) => {
                const patch = (p: Partial<typeof g>) => update((s) => ({ ...s, goals: s.goals.map((x) => (x.id === g.id ? { ...x, ...p } : x)) }));
                return (
                  <tr key={g.id}>
                    <td><input value={g.name} onChange={(e) => patch({ name: e.target.value })} style={{ width: '100%', minWidth: 180 }} /></td>
                    <td className="num"><NumInput value={g.target} step={100} onChange={(v) => patch({ target: v })} style={{ width: 90, textAlign: 'right' }} /></td>
                    <td className="num"><NumInput value={g.saved} step={50} onChange={(v) => patch({ saved: v })} style={{ width: 90, textAlign: 'right' }} /></td>
                    <td><input type="month" value={g.deadline} onChange={(e) => patch({ deadline: e.target.value })} /></td>
                    <td><select value={g.bucket} onChange={(e) => patch({ bucket: e.target.value as 'savings' | 'investing' })}><option value="savings">Savings</option><option value="investing">Investing</option></select></td>
                    <td style={{ minWidth: 100 }}><div className="bar"><span style={{ width: `${Math.min(100, st.progress * 100)}%`, background: c.s3 }} /></div><span className="faint">{pct(st.progress)}</span></td>
                    <td className="num">{gbp(st.needed)}<div className="faint">{st.monthsLeft} months</div></td>
                    <td>{st.remaining === 0 ? <span className="pill good">Done</span> : st.onTrack ? <span className="pill good">On track</span> : <span className="pill warn">Short {gbp(st.needed - st.available)}/mo</span>}</td>
                    <td><button className="btn small ghost" onClick={() => update((s) => ({ ...s, goals: s.goals.filter((x) => x.id !== g.id) }))}>✕</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="faint" style={{ marginBottom: 0 }}>“On track” compares what the goal needs each month with the average your split puts into its bucket before the deadline. Goals sharing a bucket compete for the same money — the projection below shows the combined picture.</p>
      </div>

      <div className="card mt">
        <h2>Where this takes you — {plan.years} years</h2>
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={proj} margin={{ top: 6, right: 28, left: -4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} interval={11} tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={(v) => gbp(v)} tick={{ fontSize: 12, fill: c.axis }} axisLine={false} tickLine={false} width={74} />
            <Tooltip content={<ChartTip fmt={(v: number) => gbp(v)} labelFmt={(m: string) => monthLabel(m, true)} />} />
            <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12.5 }} formatter={(v: string) => <span style={{ color: c.text }}>{v}</span>} />
            <Area dataKey="cash" name="Cash savings" stackId="a" stroke={c.s3} fill={c.s3} fillOpacity={0.25} strokeWidth={2} />
            <Area dataKey="invested" name="Investments" stackId="a" stroke={c.s1} fill={c.s1} fillOpacity={0.25} strokeWidth={2} />
            <Line dataKey="low" name="Total, weak markets" stroke={c.axis} strokeDasharray="4 4" dot={false} strokeWidth={1.5} />
            <Line dataKey="high" name="Total, strong markets" stroke={c.axis} strokeDasharray="1 3" dot={false} strokeWidth={1.5} />
          </ComposedChart>
        </ResponsiveContainer>
        <div className="tablewrap mt">
          <table>
            <thead><tr><th>End of</th><th className="num">Monthly take-home</th><th className="num">Cash</th><th className="num">Investments</th><th className="num">Total</th><th className="num">Range</th></tr></thead>
            <tbody>
              {yearly.map((y) => (
                <tr key={y.month}><td>{monthLabel(y.month, true)}</td><td className="num">{gbp(y.income)}</td><td className="num">{gbp(y.cash)}</td><td className="num">{gbp(y.invested)}</td><td className="num"><b>{gbp(y.total)}</b></td><td className="num faint">{gbp(y.low)} – {gbp(y.high)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
