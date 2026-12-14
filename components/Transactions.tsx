'use client';
import { Fragment, useMemo, useRef, useState } from 'react';
import { billStatus, knownDetails, knownPeople, matchExpected, monthStats, myShare } from '@/lib/analytics';
import { applyRules, catKind, KIND_LABEL, PAYBACK_CATEGORY, personalCats, SOCIETY_CATEGORY, UNCATEGORISED } from '@/lib/categories';
import { importBankCSV, txnKey, type ParsedRow } from '@/lib/csv';
import { gbp, monthLabel, uid } from '@/lib/format';
import { useAI } from '@/lib/ai';
import { useStore } from '@/lib/store';
import type { CategoryDef, Txn, TxnKind } from '@/lib/types';
import { DetailsPanel } from './TxnDetails';
import { MonthPicker } from './Overview';

const KINDS: TxnKind[] = ['personal', 'society', 'reimbursement', 'payback', 'transfer'];
type Filter = string; // '' | TxnKind | 'flagged' | 'split' | 'lines' | 'trip:<id>' | 'notrip-travel'

const GROUP: Record<string, string> = { flex: 'Budget', other: 'Budget', fixed: 'Rent', travel: 'Travel fund', oneoff: 'Outside budget (from savings)', income: 'Income', transfer: 'Transfers' };

function CategorySelect({ t, cats, onChange }: { t: Txn; cats: CategoryDef[]; onChange: (category: string) => void }) {
  if (t.kind === 'society' || t.kind === 'reimbursement') return <span className="faint">{SOCIETY_CATEGORY}</span>;
  if (t.kind === 'payback') return <span className="faint">{PAYBACK_CATEGORY}</span>;
  const list = t.kind === 'transfer' ? cats.filter((c) => c.kind === 'transfer') : personalCats(cats);
  const groups = [...new Set(list.map((c) => GROUP[c.kind] ?? 'Other'))];
  return (
    <select value={t.category} onChange={(e) => onChange(e.target.value)} style={t.category === UNCATEGORISED ? { borderColor: 'var(--warn)' } : undefined}>
      {!list.some((c) => c.name === t.category) && <option>{t.category}</option>}
      {groups.map((g) => (
        <optgroup key={g} label={g}>{list.filter((c) => (GROUP[c.kind] ?? 'Other') === g).map((c) => <option key={c.name}>{c.name}</option>)}</optgroup>
      ))}
    </select>
  );
}

function SubSelect({ t, cats, onChange }: { t: Txn; cats: CategoryDef[]; onChange: (sub: string | undefined) => void }) {
  const subs = cats.find((c) => c.name === t.category)?.subs ?? [];
  if (!subs.length && !t.sub) return null;
  return (
    <select value={t.sub ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">— sub —</option>
      {t.sub && !subs.includes(t.sub) && <option>{t.sub}</option>}
      {subs.map((x) => <option key={x}>{x}</option>)}
    </select>
  );
}

export default function Transactions({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const { state, update } = useStore();
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [filter, setFilter] = useState<Filter>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [pending, setPending] = useState<{ rows: ParsedRow[]; dupes: number; skipped: number; from: string } | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const callAI = useAI();
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState({ date: new Date().toISOString().slice(0, 10), description: '', amount: '', kind: 'personal' as TxnKind });

  const existing = useMemo(() => new Set(state.txns.map(txnKey)), [state.txns]);
  const people = useMemo(() => knownPeople(state.txns), [state.txns]);
  const rows = useMemo(() => {
    const ql = q.toLowerCase();
    return state.txns
      .filter((t) => (scope === 'all' || t.date.startsWith(month))
        && (!filter || (filter === 'flagged' ? t.flagged : filter === 'split' ? !!t.split?.length : filter === 'lines' ? !!t.lines?.length
          : filter.startsWith('trip:') ? t.tripId === filter.slice(5) : filter === 'notrip-travel' ? t.category === 'Travel' && !t.tripId : t.kind === filter))
        && (!ql || [t.description, t.category, t.sub, t.detail, t.note, ...(t.lines?.map((l) => `${l.category} ${l.sub ?? ''} ${l.detail ?? ''}`) ?? []), t.person, t.society, ...(t.split?.map((p) => p.name) ?? [])].some((x) => x?.toLowerCase().includes(ql))))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.txns, scope, month, filter, q]);
  const s = monthStats(state.txns, month, state.cats);
  const flaggedTotal = state.txns.filter((t) => t.flagged).length;
  const bills = useMemo(() => billStatus(state.txns), [state.txns]);
  const detailsFor = useMemo(() => { const cache: Record<string, string[]> = {}; return (cat: string) => (cache[cat] ??= knownDetails(state.txns, cat).slice(0, 40)); }, [state.txns]);
  const tripName = (id?: string) => state.trips.find((x) => x.id === id)?.name;
  const refunded = useMemo(() => { const m = new Map<string, number>(); for (const t of state.txns) if (t.refundOf) m.set(t.refundOf, (m.get(t.refundOf) ?? 0) + t.amount); return m; }, [state.txns]);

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
    } catch (e: any) { if (e.message !== 'Cancelled.') setMsg(e.message); }
    setBusy('');
  };

  const commit = () => {
    if (!pending) return;
    let matched = 0;
    update((st) => {
      const txns = [...st.txns.filter((t) => t.source !== 'demo'), ...pending.rows.map((r) => applyRules({ ...r, id: uid(), account: 'Chase', source: 'csv' }, st.rules))];
      const m = matchExpected(st.expected ?? [], txns);
      matched = m.matched;
      return { ...st, txns, expected: m.expected };
    });
    setMsg(`Imported ${pending.rows.length} transactions.${matched ? ` ${matched} expected item${matched > 1 ? 's' : ''} ticked off as arrived.` : ''}`);
    setPending(null);
  };

  const patch = (id: string, p: Partial<Txn>) =>
    update((st) => ({
      ...st,
      txns: st.txns.map((t) => {
        if (t.id !== id) return t;
        const n = { ...t, ...p };
        if (p.kind && p.kind !== t.kind) {
          n.sub = undefined;
          n.category = p.kind === 'society' || p.kind === 'reimbursement' ? SOCIETY_CATEGORY : p.kind === 'payback' ? PAYBACK_CATEGORY
            : p.kind === 'transfer' ? 'Internal transfer' : n.amount > 0 ? 'Other income' : UNCATEGORISED;
        }
        if (p.category && p.category !== t.category && !('sub' in p)) n.sub = undefined;
        if (n.kind !== 'society' && n.kind !== 'reimbursement') delete n.society;
        if (n.kind !== 'payback') delete n.person;
        if (n.kind !== 'personal' || n.amount > 0) delete n.split;
        return n;
      }),
    }));

  const makeRule = (t: Txn) => {
    const guess = t.description.replace(/[0-9*#]+/g, ' ').trim().split(/\s+/).slice(0, 2).join(' ').toLowerCase();
    const match = window.prompt(`Always treat transactions containing this text the same way?\n(${t.category}${t.sub ? ' › ' + t.sub : ''}${t.kind !== 'personal' ? ', ' + KIND_LABEL[t.kind] : ''}${t.society ? ', ' + t.society : ''})`, guess);
    if (!match) return;
    const m = match.toLowerCase();
    update((st) => ({
      ...st,
      rules: [{ id: uid(), match: m, category: t.category, sub: t.sub, kind: t.kind, society: t.society }, ...st.rules.filter((r) => r.match !== m)],
      txns: st.txns.map((x) => (x.description.toLowerCase().includes(m) ? { ...x, category: t.category, sub: t.sub, kind: t.kind, society: t.society } : x)),
    }));
  };

  const aiCategorise = async () => {
    const target = rows.slice(0, 150);
    if (!target.length) return;
    setBusy('cat'); setMsg('');
    try {
      const out = await callAI<{ id: string; category: string; sub?: string | null; detail?: string | null; kind: TxnKind; society: string | null; person?: string | null; flag?: boolean; reason?: string }[]>('categorise', {
        txns: target.map((t) => ({ id: t.id, date: t.date, description: t.description, amount: t.amount, current: t.sub ? `${t.category} › ${t.sub}` : t.category, detail: t.detail, note: t.note })),
        categories: state.cats.map((c) => ({ name: c.name, kind: c.kind, subs: c.subs })), societies: state.societies, people,
      });
      const valid = new Set(state.cats.map((c) => c.name));
      const byId = new Map(out.map((o) => [o.id, o]));
      let changed = 0, flagged = 0;
      update((st) => ({
        ...st,
        txns: st.txns.map((t) => {
          const o = byId.get(t.id);
          if (!o || !valid.has(o.category)) return t;
          if (o.category !== t.category || (o.sub ?? undefined) !== t.sub || o.kind !== t.kind) changed++;
          const n: Txn = { ...t, category: o.category, sub: o.sub ?? undefined, detail: t.detail || o.detail || undefined, kind: KINDS.includes(o.kind) ? o.kind : t.kind, society: o.society ?? undefined, person: o.person ?? undefined };
          if (o.flag && !t.flagged) { flagged++; n.flagged = true; n.note = n.note || o.reason || 'AI unsure'; }
          return n;
        }),
      }));
      setMsg(`AI reviewed ${target.length} transactions, updated ${changed}${flagged ? ` and flagged ${flagged} it wasn’t sure about (⚑)` : ''}.`);
    } catch (e: any) { if (e.message !== 'Cancelled.') setMsg(e.message); }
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
            <button className="btn ai" onClick={aiCategorise} disabled={!!busy || !rows.length}>{busy === 'cat' ? (state.aiMode === 'api' ? 'Categorising…' : 'Waiting for your paste…') : `✦ AI categorise ${rows.length > 150 ? 'first 150' : 'these'}`}</button>
          </div>
          <span className="row">
            {flaggedTotal > 0 && <button className="pill warn" style={{ border: 0, cursor: 'pointer' }} onClick={() => { setScope('all'); setFilter('flagged'); }}>⚑ {flaggedTotal} to review</button>}
            <span className="faint">{state.rules.length} rules</span>
          </span>
        </div>
        {paste !== null && (
          <div className="mt">
            <p className="faint" style={{ marginTop: 0 }}>Open your Chase statement PDF, select all the transaction lines, copy and paste here. AI will turn it into rows you can review before importing.</p>
            <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="01 Dec 2026  Sainsbury's  -12.40 ..." />
            <div className="row mt"><button className="btn ai" onClick={parsePaste} disabled={busy === 'parse'}>{busy === 'parse' ? (state.aiMode === 'api' ? 'Reading…' : 'Waiting for your paste…') : '✦ Extract transactions'}</button></div>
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
            <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              <option value="">All types</option>
              {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              <option value="split">Split bills</option>
              <option value="lines">Broken into parts</option>
              <option value="notrip-travel">Travel without a trip</option>
              {state.trips.map((x) => <option key={x.id} value={`trip:${x.id}`}>✈ {x.name}</option>)}
              <option value="flagged">⚑ Needs review</option>
            </select>
            <input placeholder="Search (incl. names, notes)" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 190 }} />
          </div>
          {scope === 'month' && <span className="faint">{monthLabel(month, true)}: in {gbp(s.income)} · from budget {gbp(s.flexSpend)} · travel {gbp(s.travelSpend)} · fronted for friends {gbp(s.fronted)} · society {gbp(s.society)}</span>}
        </div>

        <div className="tablewrap">
          <table>
            <thead><tr><th></th><th>Date</th><th>Description</th><th className="num">Amount</th><th>Type</th><th>Category</th><th>Subcategory · society · who</th><th></th></tr></thead>
            <tbody>
              <tr>
                <td></td>
                <td><input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></td>
                <td><input placeholder="Add a transaction…" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} style={{ width: '100%' }} onKeyDown={(e) => e.key === 'Enter' && addManual()} /></td>
                <td><input placeholder="−12.50" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} style={{ width: 90, textAlign: 'right' }} onKeyDown={(e) => e.key === 'Enter' && addManual()} /></td>
                <td><select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as TxnKind })}>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></td>
                <td colSpan={2} className="faint">category from rules</td>
                <td><button className="btn small" onClick={addManual}>Add</button></td>
              </tr>
              {rows.map((t) => {
                const canSplit = t.kind === 'personal' && t.amount < 0;
                const isOpen = open === t.id;
                return (
                  <Fragment key={t.id}>
                    <tr style={t.flagged ? { background: 'var(--warn-soft)' } : t.kind !== 'personal' ? { background: 'var(--surface-2)' } : undefined}>
                      <td><button className={`flag ${t.flagged ? 'on' : ''}`} title={t.flagged ? 'Mark as resolved' : 'Flag: not sure what this is yet'} onClick={() => { patch(t.id, { flagged: !t.flagged }); if (!t.flagged) setOpen(t.id); }}>⚑</button></td>
                      <td className="faint" style={{ whiteSpace: 'nowrap' }}>{t.date.slice(8)}/{t.date.slice(5, 7)}{scope === 'all' ? '/' + t.date.slice(2, 4) : ''}</td>
                      <td className="desc">
                        {t.description}
                        {(t.detail || t.tripId || t.lines?.length) ? (
                          <div className="faint">
                            {[t.detail, t.tripId && `✈ ${tripName(t.tripId) ?? 'trip'}`, t.lines?.length && `${t.lines.length + 1} parts: ${t.lines.map((l) => l.detail || l.sub || l.category).join(', ')} + rest`].filter(Boolean).join(' · ')}
                          </div>
                        ) : null}
                        {t.split?.length ? (
                          <div className="faint">You {gbp(myShare(t), 2)} · {(bills.get(t.id) ?? []).map((p) => `${p.name || 'others'} ${gbp(p.owed, 2)}${p.owed - p.paid < 0.5 ? ' ✓' : p.paid > 0 ? ` (${gbp(p.owed - p.paid, 2)} open)` : ''}`).join(' · ')}</div>
                        ) : null}
                        {t.kind === 'personal' && t.amount > 0 && !['income', 'transfer'].includes(catKind(state.cats, t.category)) && (
                          <div className="faint" style={{ color: 'var(--good)' }}>↩ refund{t.refundOf ? ` of ${state.txns.find((x) => x.id === t.refundOf)?.description ?? 'a purchase'}` : ''} · takes {gbp(t.amount, 2)} off {t.category}</div>
                        )}
                        {t.wiseId && <div className="faint">💱 Wise · paid {t.origAmount?.toLocaleString('en-GB', { maximumFractionDigits: 2 })} {t.origCurrency} · £ is what it cost you</div>}
                        {refunded.get(t.id) ? <div className="faint" style={{ color: 'var(--good)' }}>↩ {gbp(refunded.get(t.id)!, 2)} refunded</div> : null}
                        {t.note && !isOpen && <div className="faint">📝 {t.note}</div>}
                      </td>
                      <td className={`num ${t.amount > 0 ? 'pos' : ''}`}>{gbp(t.amount, 2)}</td>
                      <td><select value={t.kind} onChange={(e) => patch(t.id, { kind: e.target.value as TxnKind })}>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></td>
                      <td><CategorySelect t={t} cats={state.cats} onChange={(category) => patch(t.id, { category })} /></td>
                      <td>
                        {(t.kind === 'personal' || t.kind === 'transfer') && <SubSelect t={t} cats={state.cats} onChange={(sub) => patch(t.id, { sub })} />}
                        {(t.kind === 'society' || t.kind === 'reimbursement') && (
                          <select value={t.society ?? ''} onChange={(e) => patch(t.id, { society: e.target.value || undefined })}>
                            <option value="">—</option>
                            {state.societies.map((x) => <option key={x}>{x}</option>)}
                          </select>
                        )}
                        {t.kind === 'payback' && <input list="people" placeholder="Who paid you?" value={t.person ?? ''} onChange={(e) => patch(t.id, { person: e.target.value || undefined })} style={{ width: 130 }} />}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className={`btn small ${isOpen ? '' : 'ghost'}`} onClick={() => setOpen(isOpen ? null : t.id)}>{isOpen ? 'Close' : 'Details'}</button>
                        <button className="btn small ghost" title="Make a rule from this" onClick={() => makeRule(t)}>Rule</button>
                        <button className="btn small ghost" title="Delete" onClick={() => { if (t.wiseId && !confirm('This came from your Wise log — delete the Wise entry too?')) return; update((st) => ({ ...st, txns: st.txns.filter((x) => x.id !== t.id), wise: t.wiseId ? (st.wise ?? []).filter((w) => w.id !== t.wiseId) : st.wise })); }}>✕</button>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="expand">
                        <td></td>
                        <td colSpan={7}>
                          <DetailsPanel t={t} cats={state.cats} trips={state.trips} people={people} status={bills.get(t.id)} details={detailsFor} txns={state.txns}
                            patch={(p) => patch(t.id, p)} onDone={() => setOpen(null)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          <datalist id="people">{people.map((p) => <option key={p} value={p} />)}</datalist>
          {!rows.length && <p className="faint">No transactions here.</p>}
        </div>
      </div>
    </>
  );
}
