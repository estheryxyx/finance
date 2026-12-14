'use client';
import { useRef, useState } from 'react';
import { applyRules, KIND_LABEL } from '@/lib/categories';
import { defaultState, demoTxns } from '@/lib/defaults';
import { uid } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { AppState, TxnKind } from '@/lib/types';

export default function Settings() {
  const { state, update, replace, sync } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [soc, setSoc] = useState('');
  const [rule, setRule] = useState({ match: '', category: 'Groceries', sub: '', kind: 'personal' as TxnKind, society: '' });

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  return (
    <div className="grid g2">
      <div className="card">
        <h2>Societies</h2>
        <div className="row">
          {state.societies.map((s) => (
            <span key={s} className="pill accent">{s}<button className="btn small ghost" style={{ padding: 0 }} onClick={() => update((st) => ({ ...st, societies: st.societies.filter((x) => x !== s) }))}>✕</button></span>
          ))}
        </div>
        <div className="row mt">
          <input placeholder="Add society" value={soc} onChange={(e) => setSoc(e.target.value)} />
          <button className="btn small" onClick={() => { if (soc) update((st) => ({ ...st, societies: [...st.societies, soc] })); setSoc(''); }}>Add</button>
        </div>
        <p className="faint">Spending marked <b>Society</b> is excluded from your personal spend and tracked as money you’re owed until a <b>Reimbursement</b> comes in.</p>
      </div>

      <div className="card">
        <h2>AI</h2>
        <label className="row" style={{ alignItems: 'flex-start', marginBottom: 8 }}>
          <input type="radio" checked={(state.aiMode ?? 'chat') === 'chat'} onChange={() => update((s) => ({ ...s, aiMode: 'chat' }))} style={{ marginTop: 4 }} />
          <span><b>Claude chat</b> (free with your Claude plan)<div className="faint">The ✦ buttons copy a prompt with your data; paste it into a Claude chat and paste the reply back.</div></span>
        </label>
        <label className="row" style={{ alignItems: 'flex-start' }}>
          <input type="radio" checked={state.aiMode === 'api'} onChange={() => update((s) => ({ ...s, aiMode: 'api' }))} style={{ marginTop: 4 }} />
          <span><b>Anthropic API</b> (automatic, needs API credits)<div className="faint">Uses ANTHROPIC_API_KEY on Vercel. If it has no credits, Ledger falls back to Claude chat.</div></span>
        </label>
      </div>

      <div className="card">
        <h2>Data</h2>
        <p className="muted" style={{ marginTop: 0 }}>Storage: {sync === 'local' ? 'this browser only. Add Upstash Redis on Vercel to sync between laptop and phone.' : 'synced to your Vercel Redis.'}</p>
        <div className="row">
          <button className="btn" onClick={exportJSON}>Download backup</button>
          <button className="btn" onClick={() => fileRef.current?.click()}>Restore backup</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f && confirm('Replace everything with this backup?')) replace(JSON.parse(await f.text()) as AppState);
            e.target.value = '';
          }} />
          <button className="btn" onClick={() => update((s) => ({ ...s, txns: [...s.txns.filter((t) => t.source !== 'demo'), ...demoTxns()] }))}>Load examples</button>
          <button className="btn" style={{ color: 'var(--bad)' }} onClick={() => confirm('Delete all data and start fresh?') && replace({ ...defaultState(), updatedAt: Date.now() })}>Reset all</button>
        </div>
      </div>

      <div className="card span2">
        <h2>Auto-categorisation rules <span className="faint" style={{ textTransform: 'none', letterSpacing: 0 }}>first match wins · tip: use “Rule” on any transaction</span></h2>
        <div className="row" style={{ marginBottom: 10 }}>
          <input placeholder="Description contains…" value={rule.match} onChange={(e) => setRule({ ...rule, match: e.target.value })} />
          <select value={rule.kind} onChange={(e) => setRule({ ...rule, kind: e.target.value as TxnKind })}>{(Object.keys(KIND_LABEL) as TxnKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
          {(rule.kind === 'personal' || rule.kind === 'transfer') && <>
            <select value={rule.category} onChange={(e) => setRule({ ...rule, category: e.target.value, sub: '' })}>{state.cats.filter((c) => (rule.kind === 'transfer' ? c.kind === 'transfer' : !['society', 'payback'].includes(c.kind))).map((c) => <option key={c.name}>{c.name}</option>)}</select>
            <select value={rule.sub} onChange={(e) => setRule({ ...rule, sub: e.target.value })}><option value="">— sub —</option>{(state.cats.find((c) => c.name === rule.category)?.subs ?? []).map((x) => <option key={x}>{x}</option>)}</select>
          </>}
          {(rule.kind === 'society' || rule.kind === 'reimbursement') && (
            <select value={rule.society} onChange={(e) => setRule({ ...rule, society: e.target.value })}><option value="">Society…</option>{state.societies.map((s) => <option key={s}>{s}</option>)}</select>
          )}
          <button className="btn small" onClick={() => {
            if (!rule.match) return;
            const personalish = rule.kind === 'personal' || rule.kind === 'transfer';
            update((s) => ({ ...s, rules: [{ id: uid(), match: rule.match.toLowerCase(), category: personalish ? rule.category : undefined, sub: personalish ? rule.sub || undefined : undefined, kind: rule.kind, society: rule.society || undefined }, ...s.rules] }));
            setRule({ ...rule, match: '' });
          }}>Add rule</button>
          <button className="btn small ai" onClick={() => update((s) => ({ ...s, txns: s.txns.map((t) => applyRules({ ...t, category: undefined, sub: undefined, kind: undefined, society: undefined } as any, s.rules)) }))}>Re-apply rules to all transactions</button>
        </div>
        <div className="tablewrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
          <table>
            <thead><tr><th>Contains</th><th>Type</th><th>Category</th><th>Society</th><th></th></tr></thead>
            <tbody>
              {state.rules.map((r) => (
                <tr key={r.id}><td><code>{r.match}</code></td><td>{r.kind ? KIND_LABEL[r.kind] : 'Personal'}</td><td>{r.category}{r.sub ? ` › ${r.sub}` : ''}</td><td>{r.society}</td>
                  <td><button className="btn small ghost" onClick={() => update((s) => ({ ...s, rules: s.rules.filter((x) => x.id !== r.id) }))}>✕</button></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="faint" style={{ marginBottom: 0 }}>Re-applying resets manual edits on matching and non-matching transactions alike, so use it after setting up rules, not after hand-tidying.</p>
      </div>
    </div>
  );
}
