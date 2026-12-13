'use client';
import { useState } from 'react';
import { billStatus, friendsFloat, societyFloat } from '@/lib/analytics';
import { gbp } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { Expected } from '@/lib/types';

const today = () => new Date().toISOString().slice(0, 10);
const KIND: Record<Expected['kind'], string> = { work: 'Work pay', society: 'Society', friend: 'Friend', other: 'Other' };

export function ExpectedCard() {
  const { state, update } = useStore();
  const [d, setD] = useState({ description: '', amount: '', date: today(), kind: 'work' as Expected['kind'], dir: 'in' as 'in' | 'out' });
  const [showDone, setShowDone] = useState(false);
  const list = state.expected ?? [];
  const pending = list.filter((e) => e.status === 'pending').sort((a, b) => a.date.localeCompare(b.date));
  const done = list.filter((e) => e.status === 'done').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const inTotal = pending.filter((e) => e.amount > 0).reduce((a, e) => a + e.amount, 0);
  const outTotal = -pending.filter((e) => e.amount < 0).reduce((a, e) => a + e.amount, 0);

  const add = () => {
    const amt = Math.abs(parseFloat(d.amount));
    if (!d.description || !amt) return;
    update((s) => ({ ...s, expected: [...(s.expected ?? []), { id: Math.random().toString(36).slice(2), description: d.description, amount: d.dir === 'in' ? amt : -amt, date: d.date, kind: d.kind, status: 'pending' }] }));
    setD({ ...d, description: '', amount: '' });
  };
  const setStatus = (id: string, status: Expected['status']) => update((s) => ({ ...s, expected: s.expected.map((e) => (e.id === id ? { ...e, status, matchedTxnId: status === 'pending' ? undefined : e.matchedTxnId } : e)) }));
  const remove = (id: string) => update((s) => ({ ...s, expected: s.expected.filter((e) => e.id !== id) }));

  return (
    <div className="card">
      <h2>Expected <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>in {gbp(inTotal)} · out {gbp(outTotal)}</span></h2>
      {pending.length === 0 && <p className="faint" style={{ marginTop: 0 }}>Nothing pending. Add pay you’re owed, reimbursements you’ve claimed, or bills you’ve committed to.</p>}
      {pending.map((e) => {
        const overdue = e.date < today();
        return (
          <div key={e.id} className="row spread" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
            <div style={{ minWidth: 0 }}>
              {e.description}
              <div className="faint">{KIND[e.kind]} · {overdue ? <span className="overdue">overdue since {e.date.slice(8)}/{e.date.slice(5, 7)}</span> : `due ${e.date.slice(8)}/${e.date.slice(5, 7)}`}</div>
            </div>
            <div className="row">
              <span className={`num ${e.amount > 0 ? 'pos' : ''}`}>{e.amount > 0 ? '+' : ''}{gbp(e.amount, 2)}</span>
              <button className="btn small" title="Mark as arrived / paid" onClick={() => setStatus(e.id, 'done')}>✓</button>
              <button className="btn small ghost" onClick={() => remove(e.id)}>✕</button>
            </div>
          </div>
        );
      })}
      <div className="grid" style={{ gridTemplateColumns: '1fr 86px', gap: 6, marginTop: 10 }}>
        <input placeholder="e.g. McKinsey travel expenses" value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <input placeholder="£" inputMode="decimal" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <select value={d.dir} onChange={(e) => setD({ ...d, dir: e.target.value as 'in' | 'out' })}><option value="in">Coming in</option><option value="out">Going out</option></select>
        <select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as Expected['kind'] })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} />
        <button className="btn small" onClick={add}>Add</button>
      </div>
      <p className="faint" style={{ marginBottom: 0 }}>Ticked off automatically when a matching amount (±£1) shows up in an import.</p>
      {done.length > 0 && (
        <details open={showDone} onToggle={(e) => setShowDone((e.target as HTMLDetailsElement).open)} style={{ marginTop: 8 }}>
          <summary>Recently arrived ({done.length})</summary>
          {done.map((e) => (
            <div key={e.id} className="row spread faint" style={{ padding: '4px 0' }}>
              <span>{e.description}{e.matchedTxnId ? ' · matched' : ''}</span>
              <span className="row">{gbp(e.amount, 2)}<button className="btn small ghost" title="Not actually arrived — reopen" onClick={() => setStatus(e.id, 'pending')}>↺</button></span>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

export function OwedCard() {
  const { state } = useStore();
  const soc = societyFloat(state.txns);
  const fr = friendsFloat(state.txns);
  const bills = billStatus(state.txns);
  const openBills = (person: string) => state.txns.flatMap((t) => (bills.get(t.id) ?? []).filter((p) => p.name.trim().toLowerCase() === person.trim().toLowerCase())
    .map((p) => ({ t, ...p, open: p.owed - p.paid }))).sort((a, b) => a.t.date.localeCompare(b.t.date));
  const [who, setWho] = useState<string | null>(null);
  const empty = !soc.rows.length && !fr.rows.length;
  return (
    <div className="card">
      <h2>Owed to you <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>{gbp(soc.outstanding + fr.outstanding)}</span></h2>
      {empty && <p className="faint" style={{ marginTop: 0 }}>Tag society spends, or use <b>Split</b> on a group bill, and what people owe you shows up here.</p>}
      {fr.rows.length > 0 && (
        <>
          <h3>Friends (split bills)</h3>
          <table>
            <tbody>
              {fr.rows.map((r) => (
                <tr key={r.person} onClick={() => setWho(who === r.person ? null : r.person)} style={{ cursor: 'pointer' }}>
                  <td>{r.person}{who === r.person && openBills(r.person).map((b, k) => (
                    <div key={k} className="faint">{b.t.date.slice(8)}/{b.t.date.slice(5, 7)} {b.t.description} · {gbp(b.owed, 2)} {b.open < 0.5 ? '✓ paid' : b.paid > 0 ? `· ${gbp(b.open, 2)} open` : '· open'}</div>
                  ))}{who === r.person && r.back > 0 && <div className="faint">paid back {gbp(r.back, 2)} in total</div>}</td>
                  <td className="num" style={{ verticalAlign: 'top' }}>{Math.abs(r.outstanding) < 0.5 ? <span className="pill good">settled</span> : r.outstanding < 0 ? <span className="pill">overpaid {gbp(-r.outstanding, 2)}</span> : gbp(r.outstanding, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="faint">Tap a name to see what it’s for.</p>
        </>
      )}
      {soc.rows.length > 0 && (
        <>
          <h3 className={fr.rows.length ? 'mt' : ''}>Societies</h3>
          <table>
            <tbody>
              {soc.rows.map((r) => (
                <tr key={r.society}><td>{r.society}<div className="faint">paid {gbp(r.paid)} · back {gbp(r.back)}</div></td>
                  <td className="num">{Math.abs(r.outstanding) < 0.5 ? <span className="pill good">settled</span> : gbp(r.outstanding, 2)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

export function ReviewCard({ go }: { go: () => void }) {
  const { state } = useStore();
  const flagged = state.txns.filter((t) => t.flagged).sort((a, b) => b.date.localeCompare(a.date));
  const total = flagged.reduce((a, t) => a + Math.abs(t.amount), 0);
  return (
    <div className="card">
      <h2>Needs review {flagged.length > 0 && <span className="pill warn">⚑ {flagged.length} · {gbp(total)}</span>}</h2>
      {flagged.length === 0 ? <p className="faint" style={{ marginTop: 0 }}>Nothing flagged. Tap ⚑ on any transaction you can’t place yet and add a note on what to check.</p> : (
        <>
          {flagged.slice(0, 6).map((t) => (
            <div key={t.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
              <div className="row spread"><span>{t.description}</span><span className="num">{gbp(t.amount, 2)}</span></div>
              <div className="faint">{t.date.slice(8)}/{t.date.slice(5, 7)}{t.note ? ` · ${t.note}` : ''}</div>
            </div>
          ))}
          <button className="btn small ghost mt" onClick={go}>Resolve in Transactions →</button>
        </>
      )}
    </div>
  );
}
