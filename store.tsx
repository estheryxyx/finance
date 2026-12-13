'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { defaultState, demoTxns } from './defaults';
import type { AppState } from './types';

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

function migrate(raw: Partial<AppState>): AppState {
  const d = defaultState();
  return { ...d, ...raw, plan: { ...d.plan, ...(raw.plan ?? {}) }, fx: { ...d.fx, ...(raw.fx ?? {}) } } as AppState;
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
        if (s) local = migrate(JSON.parse(s));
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
