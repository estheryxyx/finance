'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { DEFAULT_CATS, DEFAULT_RULES, MIGRATE } from './categories';
import { DEFAULT_ACCOUNTS, defaultBudget, defaultState, demoTxns } from './defaults';
import type { Account, AppState, Rule, Txn } from './types';

const KEY = 'esther-finance-v1';

type Sync = 'local' | 'syncing' | 'synced' | 'error';
interface Ctx {
  state: AppState;
  update: (fn: (s: AppState) => AppState) => void;
  replace: (s: AppState) => void;
  sync: Sync;
  ready: boolean;
}

const StoreCtx = createContext<Ctx | null>(null);

/** v1 → v2: flat categories become Category › Subcategory; default rules are replaced, your own rules are kept and mapped. */
function toV2(raw: Partial<AppState>): Partial<AppState> {
  if ((raw.version ?? 1) >= 2) return raw;
  const map = (cat?: string): [string | undefined, string | undefined] => {
    if (!cat) return [cat, undefined];
    const m = MIGRATE[cat];
    return m ? [m[0], m[1]] : [cat, undefined];
  };
  const txns = (raw.txns ?? []).map((t: Txn) => {
    if (t.kind !== 'personal' && t.kind !== 'transfer') return t;
    const [category, sub] = map(t.category);
    return { ...t, category: category!, sub: t.sub ?? sub };
  });
  const own = (raw.rules ?? []).filter((r: Rule) => !/^r\d+$/.test(r.id)).map((r: Rule) => {
    const [category, sub] = map(r.category);
    return { ...r, category, sub: r.sub ?? sub };
  });
  return { ...raw, version: 2, txns, rules: [...own, ...DEFAULT_RULES] };
}

/** v2 → v3: add One-offs, Refunds (unsorted) and Eating out › College hall & buttery to existing setups. */
function toV3(raw: Partial<AppState>): Partial<AppState> {
  if ((raw.version ?? 1) >= 3 || !raw.cats?.length) return { ...raw, version: 3 };
  let cats = raw.cats.map((c) => (c.name === 'Eating out' && !c.subs.includes('College hall & buttery') ? { ...c, subs: [c.subs[0], 'College hall & buttery', ...c.subs.slice(1)].filter(Boolean) } : c));
  for (const add of DEFAULT_CATS.filter((c) => c.name === 'Refunds (unsorted)' || c.name === 'One-offs' || c.name === 'Lent to friends')) {
    if (!cats.some((c) => c.name === add.name)) {
      const i = cats.findIndex((c) => c.name === 'Uncategorised');
      cats = [...cats.slice(0, i + 1), add, ...cats.slice(i + 1)];
    }
  }
  const newRules = DEFAULT_RULES.filter((r) => r.category === 'One-offs' || r.category === 'Refunds (unsorted)');
  const rules = [...(raw.rules ?? []), ...newRules.filter((r) => !(raw.rules ?? []).some((x) => x.match === r.match))];
  return { ...raw, version: 3, cats, rules };
}

/** v3 → v4: accounts get a type, bucket and rate; add Chase savers, Standard Chartered Malaysia and Wise. */
function toV4(raw: Partial<AppState>): Partial<AppState> {
  if ((raw.version ?? 1) >= 4 || !raw.accounts?.length) return { ...raw, version: 4 };
  const defaults = Object.fromEntries(DEFAULT_ACCOUNTS.map((a) => [a.id, a]));
  const accounts: Account[] = raw.accounts.map((a): Account => {
    const d = defaults[a.id];
    if (!d) return { ...a, kind: a.kind ?? 'savings', bucket: a.bucket ?? 'savings' };
    return { ...a, name: a.name === 'Chase (current + saver)' || a.name === 'DBS Singapore' ? d.name : a.name, kind: a.kind ?? d.kind, bucket: a.bucket ?? d.bucket };
  });
  for (const d of DEFAULT_ACCOUNTS) if (!accounts.some((a) => a.id === d.id)) accounts.push({ ...d });
  const order = DEFAULT_ACCOUNTS.map((a) => a.id);
  accounts.sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
  return { ...raw, version: 4, accounts };
}

function migrate(raw: Partial<AppState>): AppState {
  const d = defaultState();
  const v2 = toV4(toV3(toV2(raw)));
  return {
    ...d, ...v2,
    plan: { ...d.plan, ...(v2.plan ?? {}) },
    fx: { ...d.fx, ...(v2.fx ?? {}) },
    budget: { ...defaultBudget(), ...(v2.budget ?? {}) },
    cats: v2.cats?.length ? v2.cats : d.cats,
  } as AppState;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(defaultState);
  const [ready, setReady] = useState(false);
  const [sync, setSync] = useState<Sync>('local');
  const remote = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    (async () => {
      let local: AppState | null = null;
      try {
        const s = localStorage.getItem(KEY);
        if (s) {
          const raw = JSON.parse(s);
          if ((raw.version ?? 1) < 2 && !localStorage.getItem(KEY + '-backup-v1')) localStorage.setItem(KEY + '-backup-v1', s); // safety copy before upgrading
          if ((raw.version ?? 1) === 2 && !localStorage.getItem(KEY + '-backup-v2')) localStorage.setItem(KEY + '-backup-v2', s);
          if ((raw.version ?? 1) === 3 && !localStorage.getItem(KEY + '-backup-v3')) localStorage.setItem(KEY + '-backup-v3', s);
          local = migrate(raw);
        }
      } catch {}
      let chosen = local;
      try {
        const res = await fetch('/api/state');
        if (res.ok) {
          const body = await res.json();
          if (body.enabled) {
            remote.current = true;
            setSync('synced');
            if (body.state && (!local || body.state.updatedAt > local.updatedAt)) chosen = migrate(body.state);
          }
        }
      } catch {
        if (remote.current) setSync('error');
      }
      if (!chosen) chosen = { ...defaultState(), txns: demoTxns() };
      try { localStorage.setItem(KEY, JSON.stringify(chosen)); } catch {} // persist any upgrade straight away
      setState(chosen);
      setReady(true);
    })();
  }, []);

  const persist = useCallback((s: AppState) => {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
    if (!remote.current) return;
    clearTimeout(timer.current);
    setSync('syncing');
    timer.current = setTimeout(async () => {
      try {
        const r = await fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(s) });
        setSync(r.ok ? 'synced' : 'error');
      } catch { setSync('error'); }
    }, 1200);
  }, []);

  const update = useCallback((fn: (s: AppState) => AppState) => {
    setState((prev) => {
      const next = { ...fn(prev), updatedAt: Date.now() };
      persist(next);
      return next;
    });
  }, [persist]);

  const replace = useCallback((s: AppState) => update(() => migrate(s)), [update]);

  return <StoreCtx.Provider value={{ state, update, replace, sync, ready }}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider missing');
  return c;
}

export async function callAI<T = unknown>(action: string, payload: unknown): Promise<T> {
  const r = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, payload }) });
  const body = await r.json();
  if (!r.ok) throw new Error(body.error || 'AI request failed');
  return body.result as T;
}
