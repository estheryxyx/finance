'use client';
import { useMemo, useState } from 'react';
import { residenceNights, yearPlan } from '@/lib/budget';
import { CAT_KIND_LABEL, flexCats, PROTECTED } from '@/lib/categories';
import { gbp, monthLabel, uid } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { BudgetConfig, CategoryDef } from '@/lib/types';
import { NumInput, Stat } from './ui';

export default function Budget() {
  const { state, update } = useStore();
  const b = state.budget;
  const plan = useMemo(() => yearPlan(b), [b]);
  const set = (p: Partial<BudgetConfig>) => update((s) => ({ ...s, budget: { ...s.budget, ...p } }));
  const flex = flexCats(state.cats);
  const pctTotal = flex.reduce((a, c) => a + (b.flexPct[c.name] ?? 0), 0);
  const potTotal = b.pot.travel + b.pot.investing + b.pot.savings;

  return (
    <>
      <div className="grid g4">
        <Stat label="Scholarship this year" value={gbp(plan.scholarship)} sub={`${b.scholarship.length} payments`} />
        <Stat label="Rent commitment" value={gbp(plan.rent)} sub={<>{plan.totalNights} nights × £{b.dailyRent}{plan.estimated && <> · <span className="pill warn">estimated dates</span></>}</>} />
        <Stat label="Flexible money / year" value={gbp(plan.flexYear)} sub="scholarship − rent" />
        <Stat label="Flexible money / month" value={gbp(plan.flexMonthly)} sub={`spread over ${plan.months.length} months from ${monthLabel(b.spreadFrom, true)}`} tone={plan.flexMonthly < 0 ? 'neg' : undefined} />
      </div>

      <div className="grid g2 mt">
        <div className="card">
          <h2>Flexible split <span className={`pill ${pctTotal === 100 ? 'good' : 'bad'}`}>{pctTotal}%</span></h2>
          <table>
            <thead><tr><th>Category</th><th className="num">%</th><th className="num">£ / month</th><th className="num">£ / week</th></tr></thead>
            <tbody>
              {flex.map((c) => {
                const pct = b.flexPct[c.name] ?? 0;
                const m = (plan.flexMonthly * pct) / 100;
                return (
                  <tr key={c.name}>
                    <td>{c.name}<div className="faint">{c.subs.join(' · ')}</div></td>
                    <td className="num"><NumInput value={pct} onChange={(v) => set({ flexPct: { ...b.flexPct, [c.name]: v } })} style={{ width: 64, textAlign: 'right' }} /></td>
                    <td className="num"><b>{gbp(m)}</b></td>
                    <td className="num faint">{gbp(m / 4.33)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="row mt">
            <span className="faint">Hourly pay tops up food:</span>
            <NumInput value={b.hourlyToGroceriesPct} onChange={(v) => set({ hourlyToGroceriesPct: Math.max(0, Math.min(100, v)) })} style={{ width: 60 }} />
            <span className="faint">% Groceries · {100 - b.hourlyToGroceriesPct}% Eating out</span>
          </div>
          <label className="row mt" style={{ fontSize: 14 }}>
            <input type="checkbox" checked={b.sweep} onChange={(e) => set({ sweep: e.target.checked })} />
            At month end, sweep unspent flexible money into Savings (an overspend comes out of Savings)
          </label>
        </div>

        <div className="card">
          <h2>The Pot — side income <span className={`pill ${potTotal === 100 ? 'good' : 'bad'}`}>{potTotal}%</span></h2>
          <p className="faint" style={{ marginTop: -4 }}>Anything categorised <b>Side income</b> is split like this. It never touches your flexible budget.</p>
          <table>
            <tbody>
              {(['travel', 'investing', 'savings'] as const).map((k) => (
                <tr key={k}>
                  <td style={{ textTransform: 'capitalize' }}>{k === 'travel' ? 'Travel fund' : k}</td>
                  <td className="num"><NumInput value={b.pot[k]} onChange={(v) => set({ pot: { ...b.pot, [k]: v } })} style={{ width: 64, textAlign: 'right' }} /> %</td>
                  <td className="num faint">{gbp((750 * b.pot[k]) / 100)} of £750</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 className="mt">Scholarship payments</h3>
          <table>
            <thead><tr><th>Term</th><th>Arrives</th><th className="num">Amount</th><th></th></tr></thead>
            <tbody>
              {b.scholarship.map((p) => (
                <tr key={p.id}>
                  <td><input value={p.label} onChange={(e) => set({ scholarship: b.scholarship.map((x) => (x.id === p.id ? { ...x, label: e.target.value } : x)) })} /></td>
                  <td><input type="date" value={p.date} onChange={(e) => set({ scholarship: b.scholarship.map((x) => (x.id === p.id ? { ...x, date: e.target.value } : x)) })} /></td>
                  <td className="num"><NumInput value={p.amount} step={10} onChange={(v) => set({ scholarship: b.scholarship.map((x) => (x.id === p.id ? { ...x, amount: v } : x)) })} style={{ width: 90, textAlign: 'right' }} /></td>
                  <td><button className="btn small ghost" onClick={() => set({ scholarship: b.scholarship.filter((x) => x.id !== p.id) })}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row mt">
            <button className="btn small" onClick={() => set({ scholarship: [...b.scholarship, { id: uid(), label: 'New payment', date: new Date().toISOString().slice(0, 10), amount: 3720 }] })}>+ Payment</button>
            <span className="faint">Spread from</span>
            <input type="month" value={b.spreadFrom} onChange={(e) => e.target.value && set({ spreadFrom: e.target.value })} />
            <span className="faint">over</span>
            <NumInput value={b.spreadMonths} onChange={(v) => set({ spreadMonths: Math.max(1, Math.round(v)) })} style={{ width: 56 }} />
            <span className="faint">months</span>
          </div>
        </div>
      </div>

      <div className="card mt">
        <h2>Rent — nights in residence <span className="row" style={{ gap: 6, textTransform: 'none', letterSpacing: 0 }}><span className="faint">£ per night</span><NumInput value={b.dailyRent} step={0.01} onChange={(v) => set({ dailyRent: v })} style={{ width: 80 }} /></span></h2>
        {plan.estimated && <div className="banner" style={{ marginBottom: 10 }}>These dates are placeholders (typical Cambridge residence periods). Replace them with your actual arrival/departure dates and untick “estimated”.</div>}
        <table>
          <thead><tr><th>Period</th><th>Arrive (first night)</th><th>Leave (morning)</th><th className="num">Nights</th><th className="num">Rent</th><th>Estimated</th><th></th></tr></thead>
          <tbody>
            {b.residence.map((r) => {
              const p = (x: Partial<typeof r>) => set({ residence: b.residence.map((y) => (y.id === r.id ? { ...y, ...x } : y)) });
              const nights = residenceNights(r);
              return (
                <tr key={r.id}>
                  <td><input value={r.label} onChange={(e) => p({ label: e.target.value })} /></td>
                  <td><input type="date" value={r.from} onChange={(e) => p({ from: e.target.value })} /></td>
                  <td><input type="date" value={r.to} onChange={(e) => p({ to: e.target.value })} /></td>
                  <td className="num">{nights}</td>
                  <td className="num">{gbp(nights * b.dailyRent, 2)}</td>
                  <td><input type="checkbox" checked={!!r.estimated} onChange={(e) => p({ estimated: e.target.checked })} /></td>
                  <td><button className="btn small ghost" onClick={() => set({ residence: b.residence.filter((y) => y.id !== r.id) })}>✕</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="row mt">
          <button className="btn small" onClick={() => set({ residence: [...b.residence, { id: uid(), label: 'Vacation stay', from: new Date().toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) }] })}>+ Period</button>
          <span className="faint">Add vacation stays too if you’re charged for them. Rent accrues per night; when the college bill comes, categorise the payment as <b>Rent & college</b> and it settles against what’s accrued.</span>
        </div>
      </div>

      <CategoryEditor />
    </>
  );
}

function CategoryEditor() {
  const { state, update } = useStore();
  const [adding, setAdding] = useState<Record<string, string>>({});
  const [newCat, setNewCat] = useState({ name: '', kind: 'flex' as CategoryDef['kind'] });
  const [msg, setMsg] = useState('');
  const shown = state.cats.filter((c) => !['society', 'payback'].includes(c.kind));
  const order: CategoryDef['kind'][] = ['flex', 'other', 'oneoff', 'travel', 'fixed', 'income', 'transfer'];
  const used = (name: string, sub?: string) => state.txns.filter((t) => (t.category === name && (sub === undefined || t.sub === sub)) || t.lines?.some((l) => l.category === name && (sub === undefined || l.sub === sub))).length;

  const renameCat = (from: string) => {
    const to = window.prompt(`Rename “${from}” to:`, from)?.trim();
    if (!to || to === from) return;
    if (state.cats.some((c) => c.name === to)) return setMsg(`“${to}” already exists.`);
    update((s) => {
      const { [from]: pct, ...rest } = s.budget.flexPct;
      return {
        ...s,
        cats: s.cats.map((c) => (c.name === from ? { ...c, name: to } : c)),
        txns: s.txns.map((t) => ({ ...t, category: t.category === from ? to : t.category, lines: t.lines?.map((l) => (l.category === from ? { ...l, category: to } : l)) })),
        rules: s.rules.map((r) => (r.category === from ? { ...r, category: to } : r)),
        budget: { ...s.budget, flexPct: pct !== undefined ? { ...rest, [to]: pct } : s.budget.flexPct },
      };
    });
    setMsg(`Renamed “${from}” → “${to}” everywhere.`);
  };
  const deleteCat = (name: string) => {
    const n = used(name);
    if (!confirm(`Delete “${name}”?${n ? ` Its ${n} transaction${n > 1 ? 's' : ''} move to Uncategorised.` : ''}`)) return;
    update((s) => {
      const { [name]: _, ...flexPct } = s.budget.flexPct;
      return {
        ...s,
        cats: s.cats.filter((c) => c.name !== name),
        txns: s.txns.map((t) => ({ ...t, ...(t.category === name ? { category: 'Uncategorised', sub: undefined } : {}), lines: t.lines?.map((l) => (l.category === name ? { ...l, category: 'Uncategorised', sub: undefined } : l)) })),
        rules: s.rules.filter((r) => r.category !== name),
        budget: { ...s.budget, flexPct },
      };
    });
  };
  const renameSub = (cat: string, from: string) => {
    const to = window.prompt(`Rename “${from}” to:`, from)?.trim();
    if (!to || to === from) return;
    update((s) => ({
      ...s,
      cats: s.cats.map((c) => (c.name === cat ? { ...c, subs: c.subs.map((x) => (x === from ? to : x)) } : c)),
      txns: s.txns.map((t) => ({ ...t, sub: t.category === cat && t.sub === from ? to : t.sub, lines: t.lines?.map((l) => (l.category === cat && l.sub === from ? { ...l, sub: to } : l)) })),
      rules: s.rules.map((r) => (r.category === cat && r.sub === from ? { ...r, sub: to } : r)),
    }));
  };
  const addSub = (cat: string) => {
    const v = (adding[cat] ?? '').trim();
    if (!v) return;
    update((s) => ({ ...s, cats: s.cats.map((x) => (x.name === cat && !x.subs.includes(v) ? { ...x, subs: [...x.subs, v] } : x)) }));
    setAdding({ ...adding, [cat]: '' });
  };
  const addCat = () => {
    const name = newCat.name.trim();
    if (!name) return;
    if (state.cats.some((c) => c.name === name)) return setMsg(`“${name}” already exists.`);
    update((s) => {
      const i = s.cats.map((c) => c.kind).lastIndexOf(newCat.kind);
      const at = i >= 0 ? i + 1 : s.cats.length;
      return {
        ...s,
        cats: [...s.cats.slice(0, at), { name, kind: newCat.kind, subs: [] }, ...s.cats.slice(at)],
        budget: newCat.kind === 'flex' ? { ...s.budget, flexPct: { ...s.budget.flexPct, [name]: 0 } } : s.budget,
      };
    });
    setMsg(newCat.kind === 'flex' ? `Added “${name}” at 0% — give it a share in Flexible split above (and take it from another line so it adds to 100%).` : `Added “${name}”.`);
    setNewCat({ ...newCat, name: '' });
  };

  return (
    <div className="card mt">
      <h2>Categories <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>✎ to rename (updates every transaction and rule) · ✕ to remove</span></h2>
      <div className="row" style={{ marginBottom: 12 }}>
        <input placeholder="New category, e.g. Sport" value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addCat()} />
        <select value={newCat.kind} onChange={(e) => setNewCat({ ...newCat, kind: e.target.value as CategoryDef['kind'] })}>
          {(['flex', 'oneoff', 'income', 'other'] as const).map((k) => <option key={k} value={k}>{CAT_KIND_LABEL[k]}</option>)}
        </select>
        <button className="btn small primary" onClick={addCat}>Add category</button>
        {msg && <span className="faint">{msg}</span>}
      </div>
      {order.map((kind) => {
        const list = shown.filter((c) => c.kind === kind);
        if (!list.length) return null;
        return (
          <div key={kind} style={{ marginBottom: 14 }}>
            <div className="faint" style={{ textTransform: 'uppercase', letterSpacing: '.05em', fontSize: 11.5, marginBottom: 6 }}>{CAT_KIND_LABEL[kind]}</div>
            <div className="grid g3">
              {list.map((c) => {
                const locked = PROTECTED.has(c.name);
                return (
                  <div key={c.name} className="split-box">
                    <div className="row spread">
                      <b>{c.name}</b>
                      <span className="row" style={{ gap: 2 }}>
                        <span className="faint">{used(c.name)} txns</span>
                        {!locked && <button className="btn small ghost" title="Rename" onClick={() => renameCat(c.name)}>✎</button>}
                        {!locked && <button className="btn small ghost" title="Delete" onClick={() => deleteCat(c.name)}>✕</button>}
                      </span>
                    </div>
                    <div className="row" style={{ gap: 6, marginTop: 6 }}>
                      {c.subs.map((sname) => (
                        <span key={sname} className="pill">
                          {sname}
                          <button className="btn small ghost" style={{ padding: 0 }} title="Rename" onClick={() => renameSub(c.name, sname)}>✎</button>
                          <button className="btn small ghost" style={{ padding: 0 }} title="Remove from the list (existing transactions keep the label)" onClick={() => update((s) => ({ ...s, cats: s.cats.map((x) => (x.name === c.name ? { ...x, subs: x.subs.filter((y) => y !== sname) } : x)) }))}>✕</button>
                        </span>
                      ))}
                    </div>
                    <input placeholder="+ subcategory, Enter to add" value={adding[c.name] ?? ''} onChange={(e) => setAdding({ ...adding, [c.name]: e.target.value })}
                      onKeyDown={(e) => e.key === 'Enter' && addSub(c.name)} style={{ width: '100%', marginTop: 8 }} />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <p className="faint" style={{ marginBottom: 0 }}>Core categories (Groceries, Eating out, Travel, Rent & college, the income and transfer ones) can’t be renamed or deleted because the budget maths uses them — but you can add subcategories to all of them.</p>
    </div>
  );
}
