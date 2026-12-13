'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { DEFAULT_RULES, MIGRATE } from './categories';
import { defaultBudget, defaultState, demoTxns } from './defaults';
import type { AppState, Rule, Txn } from './types';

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

function migrate(raw: Partial<AppState>): AppState {
  const d = defaultState();
  const v2 = toV2(raw);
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
