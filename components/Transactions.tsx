'use client';
import { useMemo, useRef, useState } from 'react';
import { monthStats } from '@/lib/analytics';
import { ALL_CATEGORIES, applyRules, EXPENSE_CATEGORIES, INCOME_CATEGORIES, KIND_LABEL, SOCIETY_CATEGORY, TRANSFER_CATEGORIES } from '@/lib/categories';
import { importBankCSV, txnKey, type ParsedRow } from '@/lib/csv';
import { gbp, monthLabel, uid } from '@/lib/format';
import { callAI, useStore } from '@/lib/store';
import type { Txn, TxnKind } from '@/lib/types';
import { MonthPicker } from './Overview';

const KINDS: TxnKind[] = ['personal', 'society', 'reimbursement', 'transfer'];

function categoriesFor(t: Txn) {
  if (t.kind === 'society' || t.kind === 'reimbursement') return [SOCIETY_CATEGORY];
  if (t.kind === 'transfer') return TRANSFER_CATEGORIES;
  return t.amount > 0 ? INCOME_CATEGORIES : EXPENSE_CATEGORIES.map((c) => c.name);
}

export default function Transactions({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const { state, update } = useStore();
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [kindFilter, setKindFilter] = useState<'' | TxnKind>('');
  const [q, setQ] = useState('');
  const [pending, setPending] = useState<{ rows: ParsedRow[]; dupes: number; skipped: number; from: string } | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState({ date: new Date().toISOString().slice(0, 10), description: '', amount: '', kind: 'personal' as TxnKind });

  const existing = useMemo(() => new Set(state.txns.map(txnKey)), [state.txns]);
  const rows = useMemo(() => {
    const ql = q.toLowerCase();
    return state.txns
      .filter((t) => (scope === 'all' || t.date.startsWith(month)) && (!kindFilter || t.kind === kindFilter) && (!ql || t.description.toLowerCase().includes(ql) || t.category.toLowerCase().includes(ql)))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.txns, scope, month, kindFilter, q]);
  const s = monthStats(state.txns, month);

  const stage = (parsed: ParsedRow[], skipped: number, from: string) => {
    const fresh = parsed.filter((r) => !existing.has(txnKey(r)));
    setPending({ rows: fresh, dupes: parsed.length - fresh.length, skipped, from });
  };

  const onFile = async (f: File) => {
    setMsg('');
    const res = importBankCSV(await f.text());
    if (res.error) return setMsg(res.error + ' If Chase only gives you a PDF, use “Paste statement” instead.');
    stage(res.rows, res.skipped, f.name);
  };

  const parsePaste = async () => {
    if (!paste?.trim()) return;
    setBusy('parse'); setMsg('');
    try {
      const out = await callAI<ParsedRow[]>('parse', { text: paste });
      stage(out.filter((r) => r.date && typeof r.amount === 'number'), 0, 'pasted statement');
      setPaste(null);
    } catch (e: any) { setMsg(e.message); }
    setBusy('');
  };

  const commit = () => {
    if (!pending) return;
    update((st) => ({
      ...st,
      txns: [...st.txns.filter((t) => t.source !== 'demo'), ...pending.rows.map((r) => applyRules({ ...r, id: uid(), account: 'Chase', source: 'csv' }, st.rules))],
    }));
    setMsg(`Imported ${pending.rows.length} transactions. Examples cleared.`);
    setPending(null);
  };

  const patch = (id: string, p: Partial<Txn>) =>
    update((st) => ({
      ...st,
      txns: st.txns.map((t) => {
        if (t.id !== id) return t;
        const n = { ...t, ...p };
        if (p.kind && p.kind !== t.kind) n.category = p.kind !== 'personal' ? categoriesFor(n)[0] : n.amount > 0 ? 'Other income' : 'Other';
        if (n.kind !== 'society' && n.kind !== 'reimbursement') delete n.society;
        return n;
      }),
    }));

  const makeRule = (t: Txn) => {
    const guess = t.description.replace(/[0-9*#]+/g, ' ').trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase();
    const match = window.prompt(`Always treat transactions containing this text the same way?\n(${t.category}${t.kind !== 'personal' ? ', ' + KIND_LABEL[t.kind] : ''}${t.society ? ', ' + t.society : ''})`, guess);
    if (!match) return;
    const m = match.toLowerCase();
    update((st) => ({
      ...st,
      rules: [{ id: uid(), match: m, category: t.category, kind: t.kind, society: t.society }, ...st.rules.filter((r) => r.match !== m)],
      txns: st.txns.map((x) => (x.description.toLowerCase().includes(m) ? { ...x, category: t.category, kind: t.kind, society: t.society } : x)),
    }));
  };

  const aiCategorise = async () => {
    const target = rows.slice(0, 150);
    if (!target.length) return;
    setBusy('cat'); setMsg('');
    try {
      const out = await callAI<{ id: string; category: string; kind: TxnKind; society: string | null }[]>('categorise', {
        txns: target.map((t) => ({ id: t.id, date: t.date, description: t.description, amount: t.amount, current: t.category })),
        categories: ALL_CATEGORIES, societies: state.societies,
      });
      const byId = new Map(out.map((o) => [o.id, o]));
      let changed = 0;
      update((st) => ({
        ...st,
        txns: st.txns.map((t) => {
          const o = byId.get(t.id);
          if (!o || !ALL_CATEGORIES.includes(o.category)) return t;
          if (o.category !== t.category || o.kind !== t.kind) changed++;
          return { ...t, category: o.category, kind: KINDS.includes(o.kind) ? o.kind : t.kind, society: o.society ?? undefined };
        }),
      }));
      setMsg(`AI reviewed ${target.length} transactions and updated ${changed}. Check anything flagged as Society.`);
    } catch (e: any) { setMsg(e.message); }
    setBusy('');
  };

  const addManual = () => {
    const amt = parseFloat(draft.amount);
    if (!draft.description || !amt) return;
    update((st) => ({ ...st, txns: [...st.txns, applyRules({ id: uid(), date: draft.date, description: draft.description, amount: amt, source: 'manual', kind: draft.kind === 'personal' ? undefined : draft.kind }, st.rules)] }));
    setDraft({ ...draft, description: '', amount: '' });
  };

  return (
    <>
      <div className="card">
        <div className="row spread">
          <div className="row">
            <button className="btn primary" onClick={() => fileRef.current?.click()}>Import CSV</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
            <button className="btn" onClick={() => setPaste(paste === null ? '' : null)}>Paste statement</button>
            <button className="btn ai" onClick={aiCategorise} disabled={!!busy || !rows.length}>{busy === 'cat' ? 'Categorising…' : `✦ AI categorise ${rows.length > 150 ? 'first 150' : 'these'}`}</button>
          </div>
          <span className="faint">Rules auto-apply on import · {state.rules.length} rules</span>
        </div>
        {paste !== null && (
          <div className="mt">
            <p className="faint" style={{ marginTop: 0 }}>Open your Chase statement PDF, select all the transaction lines, copy and paste here. AI will turn it into rows you can review before importing.</p>
            <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="01 Dec 2026  Sainsbury's  -12.40 ..." />
            <div className="row mt"><button className="btn ai" onClick={parsePaste} disabled={busy === 'parse'}>{busy === 'parse' ? 'Reading…' : '✦ Extract transactions'}</button></div>
          </div>
        )}
        {pending && (
          <div className="banner info mt" style={{ marginBottom: 0 }}>
            <span>From {pending.from}: <b>{pending.rows.length} new</b>{pending.dupes ? `, ${pending.dupes} already imported` : ''}{pending.skipped ? `, ${pending.skipped} rows skipped` : ''}.
              {pending.rows.length > 0 && ` ${pending.rows[pending.rows.length - 1]?.date} → ${pending.rows[0]?.date}`}</span>
            <span className="row"><button className="btn small primary" onClick={commit} disabled={!pending.rows.length}>Import</button><button className="btn small" onClick={() => setPending(null)}>Cancel</button></span>
          </div>
        )}
        {msg && <p className="faint" style={{ marginBottom: 0 }}>{msg}</p>}
      </div>

      <div className="card mt">
        <div className="row spread" style={{ marginBottom: 10 }}>
          <div className="row">
            <select value={scope} onChange={(e) => setScope(e.target.value as any)}><option value="month">One month</option><option value="all">All time</option></select>
            {scope === 'month' && <MonthPicker month={month} setMonth={setMonth} />}
            <select value={kindFilter} onChange={(e) => setKindFilter(e.target.value as any)}>
              <option value="">All types</option>
              {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
            <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 140 }} />
          </div>
          {scope === 'month' && <span className="faint">{monthLabel(month, true)}: in {gbp(s.income)} · personal out {gbp(s.spend)} · society {gbp(s.society)} · transfers {gbp(s.invested)}</span>}
        </div>

        <div className="tablewrap">
          <table>
            <thead><tr><th>Date</th><th>Description</th><th className="num">Amount</th><th>Type</th><th>Category</th><th>Society</th><th></th></tr></thead>
            <tbody>
              <tr>
                <td><input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></td>
                <td><input placeholder="Add a transaction…" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} style={{ width: '100%' }} onKeyDown={(e) => e.key === 'Enter' && addManual()} /></td>
                <td><input placeholder="−12.50" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} style={{ width: 90, textAlign: 'right' }} onKeyDown={(e) => e.key === 'Enter' && addManual()} /></td>
                <td><select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as TxnKind })}>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></td>
                <td colSpan={2} className="faint">category from rules</td>
                <td><button className="btn small" onClick={addManual}>Add</button></td>
              </tr>
              {rows.map((t) => (
                <tr key={t.id} style={t.kind !== 'personal' ? { background: 'var(--surface-2)' } : undefined}>
                  <td className="faint" style={{ whiteSpace: 'nowrap' }}>{t.date.slice(8)}/{t.date.slice(5, 7)}{scope === 'all' ? '/' + t.date.slice(2, 4) : ''}</td>
                  <td>{t.description}</td>
                  <td className={`num ${t.amount > 0 ? 'pos' : ''}`}>{gbp(t.amount, 2)}</td>
                  <td><select value={t.kind} onChange={(e) => patch(t.id, { kind: e.target.value as TxnKind })}>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></td>
                  <td>
                    <select value={t.category} onChange={(e) => patch(t.id, { category: e.target.value })}>
                      {[...new Set([t.category, ...categoriesFor(t)])].map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </td>
                  <td>
                    {(t.kind === 'society' || t.kind === 'reimbursement') && (
                      <select value={t.society ?? ''} onChange={(e) => patch(t.id, { society: e.target.value || undefined })}>
                        <option value="">—</option>
                        {state.societies.map((x) => <option key={x}>{x}</option>)}
                      </select>
                    )}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn small ghost" title="Make a rule from this" onClick={() => makeRule(t)}>Rule</button>
                    <button className="btn small ghost" title="Delete" onClick={() => update((st) => ({ ...st, txns: st.txns.filter((x) => x.id !== t.id) }))}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="faint">No transactions here yet.</p>}
        </div>
      </div>
    </>
  );
}
