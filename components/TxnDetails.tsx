'use client';
import { myShare, othersShare } from '@/lib/analytics';
import { personalCats } from '@/lib/categories';
import { gbp, uid } from '@/lib/format';
import { assignTrip } from '@/lib/trips';
import type { CategoryDef, SplitShare, Trip, Txn, TxnLine } from '@/lib/types';

const r2 = (n: number) => Math.round(n * 100) / 100;

export function SplitEditor({ t, people, status, onChange, onLend }: {
  t: Txn; people: string[]; status?: { name: string; owed: number; paid: number }[]; onChange: (split: SplitShare[] | undefined) => void; onLend?: () => void;
}) {
  const total = -t.amount;
  const split = t.split ?? [];
  const set = (i: number, p: Partial<SplitShare>) => onChange(split.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const evenly = (n: number) => {
    const each = r2(total / n);
    const names = [...split.map((x) => x.name), ...Array(n).fill('')].slice(0, n - 1);
    onChange(names.map((name, i) => ({ name, amount: each, settled: split[i]?.settled })));
  };
  /** Set what others owe in total; spread across the people already listed (or one "Group" line). */
  const othersOwe = (v: number) => {
    v = Math.max(0, Math.min(total, v));
    if (!v) return onChange(undefined);
    if (split.length <= 1) return onChange([{ name: split[0]?.name ?? '', amount: r2(v), settled: split[0]?.settled }]);
    const each = r2(v / split.length);
    onChange(split.map((p, i) => ({ ...p, amount: i === split.length - 1 ? r2(v - each * (split.length - 1)) : each })));
  };
  const mine = myShare(t);
  return (
    <div className="split-box">
      <div className="row spread">
        <b>Split {gbp(total, 2)}</b>
        <div className="row">
          <span className="faint">Equally between</span>
          {[2, 3, 4, 5, 6].map((n) => <button key={n} className="btn small" onClick={() => evenly(n)}>{n}</button>)}
          <span className="faint">people incl. you</span>
        </div>
      </div>
      {onLend && (
        <div className="row mt">
          <button className="btn small" onClick={onLend}>💸 Lent — they owe it all</button>
          <span className="faint">for money you lent: none of it counts as your spending; it shows under Owed to you until they pay you back</span>
        </div>
      )}
      <div className="row mt">
        <span className="faint">or: my share is</span>
        <input type="number" step="0.01" value={split.length ? r2(mine) : ''} placeholder={String(total)} onChange={(e) => othersOwe(total - (parseFloat(e.target.value) || 0))} style={{ width: 90 }} />
        <span className="faint">· others owe</span>
        <input type="number" step="0.01" value={split.length ? r2(othersShare(t)) : ''} placeholder="0" onChange={(e) => othersOwe(parseFloat(e.target.value) || 0)} style={{ width: 90 }} />
        <span className="faint">(names optional)</span>
      </div>
      {split.length > 0 && (
        <table style={{ marginTop: 8 }}>
          <thead><tr><th>Who</th><th className="num">Owes you</th><th>Status</th><th>Paid outside Chase?</th><th></th></tr></thead>
          <tbody>
            <tr><td>You</td><td className="num"><b>{gbp(mine, 2)}</b></td><td className="faint">your spend</td><td></td><td></td></tr>
            {split.map((p, i) => {
              const st = status?.[i];
              const open = st ? st.owed - st.paid : p.amount;
              return (
                <tr key={i}>
                  <td><input list="people" placeholder="Name (optional)" value={p.name} onChange={(e) => set(i, { name: e.target.value })} /></td>
                  <td className="num"><input type="number" step="0.01" value={p.amount || ''} onChange={(e) => set(i, { amount: parseFloat(e.target.value) || 0 })} style={{ width: 90, textAlign: 'right' }} /></td>
                  <td>{open < 0.5 ? <span className="pill good">paid</span> : st && st.paid > 0 ? <span className="pill warn">{gbp(open, 2)} open</span> : <span className="pill">open</span>}</td>
                  <td><label className="row" style={{ fontSize: 13 }}><input type="checkbox" checked={!!p.settled} onChange={(e) => set(i, { settled: e.target.checked })} /> cash / offset / forgiven</label></td>
                  <td><button className="btn small ghost" onClick={() => { const rest = split.filter((_, j) => j !== i); onChange(rest.length ? rest : undefined); }}>✕</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <div className="row mt">
        <button className="btn small" onClick={() => onChange([...split, { name: '', amount: 0 }])}>+ Person</button>
        {othersShare(t) > total + 0.005 && <span className="err">Shares add up to more than the bill.</span>}
        <span className="faint">Paybacks tagged <b>Friend paid back</b> with their name are matched to their oldest open bills automatically.</span>
      </div>
    </div>
  );
}

export function LinesEditor({ t, cats, details, onChange }: { t: Txn; cats: CategoryDef[]; details: (cat: string) => string[]; onChange: (lines: TxnLine[] | undefined) => void }) {
  const total = -t.amount;
  const lines = t.lines ?? [];
  const used = lines.reduce((a, l) => a + (l.amount || 0), 0);
  const rest = total - used;
  const spendCats = personalCats(cats).filter((c) => !['income', 'transfer'].includes(c.kind));
  const set = (i: number, p: Partial<TxnLine>) => onChange(lines.map((x, j) => (j === i ? { ...x, ...p, ...(p.category ? { sub: undefined } : {}) } : x)));
  return (
    <div className="split-box">
      <div className="row spread"><b>Break this payment into parts</b><span className="faint">e.g. a college bill = rent + formals + laundry</span></div>
      <table style={{ marginTop: 8 }}>
        <thead><tr><th className="num">£</th><th>Category</th><th>Subcategory</th><th>Detail</th><th></th></tr></thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.id}>
              <td className="num"><input type="number" step="0.01" value={l.amount || ''} onChange={(e) => set(i, { amount: parseFloat(e.target.value) || 0 })} style={{ width: 72, textAlign: 'right' }} /></td>
              <td><select value={l.category} onChange={(e) => set(i, { category: e.target.value })}>{spendCats.map((c) => <option key={c.name}>{c.name}</option>)}</select></td>
              <td><select value={l.sub ?? ''} onChange={(e) => set(i, { sub: e.target.value || undefined })}><option value="">—</option>{(cats.find((c) => c.name === l.category)?.subs ?? []).map((x) => <option key={x}>{x}</option>)}</select></td>
              <td><input list={`det-${l.category}`} placeholder="what / where" value={l.detail ?? ''} onChange={(e) => set(i, { detail: e.target.value || undefined })} style={{ width: 110 }} />
                <datalist id={`det-${l.category}`}>{details(l.category).map((d) => <option key={d} value={d} />)}</datalist></td>
              <td><button className="btn small ghost" onClick={() => { const r = lines.filter((_, j) => j !== i); onChange(r.length ? r : undefined); }}>✕</button></td>
            </tr>
          ))}
          <tr>
            <td className="num faint">{gbp(Math.max(0, rest), 2)}</td>
            <td colSpan={4} className="faint">remainder stays as <b>{t.category}{t.sub ? ` › ${t.sub}` : ''}</b>{t.detail ? ` (${t.detail})` : ''}</td>
          </tr>
        </tbody>
      </table>
      <div className="row mt">
        <button className="btn small" onClick={() => onChange([...lines, { id: uid(), amount: Math.max(0, r2(rest)), category: 'Social', sub: 'Formals' }])}>+ Part</button>
        {rest < -0.005 && <span className="err">Parts add up to more than the payment.</span>}
      </div>
    </div>
  );
}

function RefundLink({ t, txns, patch }: { t: Txn; txns: Txn[]; patch: (p: Partial<Txn>) => void }) {
  const word = t.description.toLowerCase().replace(/refund|faster payment|from|[^a-z ]/g, ' ').trim().split(/\s+/)[0] ?? '';
  const cutoff = new Date(Date.parse(t.date) - 150 * 86400000).toISOString().slice(0, 10);
  const candidates = txns
    .filter((x) => x.kind === 'personal' && x.amount < 0 && x.date <= t.date && x.date >= cutoff)
    .map((x) => ({ x, score: (word && x.description.toLowerCase().includes(word) ? 2 : 0) + (Math.abs(-x.amount - t.amount) < 0.01 ? 2 : -x.amount >= t.amount ? 1 : 0) }))
    .sort((a, b) => b.score - a.score || b.x.date.localeCompare(a.x.date))
    .slice(0, 25);
  return (
    <label className="field">Refund of… <span className="faint">puts this money back against the original purchase’s category</span>
      <select value={t.refundOf ?? ''} onChange={(e) => {
        const o = txns.find((x) => x.id === e.target.value);
        if (!o) return patch({ refundOf: undefined });
        patch({ refundOf: o.id, kind: 'personal', category: o.category, sub: o.sub, detail: o.detail, tripId: o.tripId });
      }}>
        <option value="">— not linked —</option>
        {candidates.map(({ x }) => <option key={x.id} value={x.id}>{x.date.slice(8)}/{x.date.slice(5, 7)} · {x.description} · {gbp(x.amount, 2)} · {x.category}{x.sub ? ` › ${x.sub}` : ''}</option>)}
      </select>
    </label>
  );
}

export function DetailsPanel({ t, cats, trips, people, status, details, txns, patch, onDone }: {
  t: Txn; cats: CategoryDef[]; trips: Trip[]; people: string[]; status?: { name: string; owed: number; paid: number }[]; txns: Txn[];
  details: (cat: string) => string[]; patch: (p: Partial<Txn>) => void; onDone: () => void;
}) {
  const isExpense = t.kind === 'personal' && t.amount < 0;
  return (
    <div className="details-panel">
      <div className="grid" style={{ gridTemplateColumns: 'minmax(200px, 1fr) minmax(180px, 240px) minmax(200px, 1.4fr)', gap: 10 }}>
        <label className="field">Detail — what exactly / which college / which shop
          <input list={`det-${t.category}`} placeholder={t.sub === 'Formals' ? 'e.g. St John’s' : t.category === 'Shopping' ? 'e.g. Uniqlo jeans' : 'e.g. weekly shop'} value={t.detail ?? ''} onChange={(e) => patch({ detail: e.target.value || undefined })} />
          <datalist id={`det-${t.category}`}>{details(t.category).map((d) => <option key={d} value={d} />)}</datalist>
        </label>
        <label className="field">Trip
          <select value={t.tripId ?? ''} onChange={(e) => patch(assignTrip(t, trips.find((x) => x.id === e.target.value), cats))}>
            <option value="">— not a trip —</option>
            {trips.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className="field">Note {t.flagged && <span style={{ color: 'var(--warn)' }}>⚑ flagged</span>}
          <span className="row" style={{ flexWrap: 'nowrap' }}>
            <input style={{ flex: 1 }} placeholder={t.flagged ? 'What do you need to check?' : 'Optional'} value={t.note ?? ''} onChange={(e) => patch({ note: e.target.value || undefined })} />
            {t.flagged && <button className="btn small" onClick={() => { patch({ flagged: false }); onDone(); }}>Resolved</button>}
          </span>
        </label>
      </div>
      {t.kind === 'personal' && t.amount > 0 && (
        <div className="mt" style={{ maxWidth: 640 }}><RefundLink t={t} txns={txns} patch={patch} /></div>
      )}
      {isExpense && (
        <div className="grid g2 mt">
          <SplitEditor t={t} people={people} status={status} onChange={(split) => patch({ split })}
            onLend={() => patch({ category: 'Lent to friends', sub: undefined, split: [{ name: t.split?.[0]?.name ?? t.person ?? '', amount: -t.amount }] })} />
          <LinesEditor t={t} cats={cats} details={details} onChange={(lines) => patch({ lines })} />
        </div>
      )}
    </div>
  );
}
