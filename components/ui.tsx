'use client';
import { useEffect, useState } from 'react';

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: React.ReactNode; tone?: 'pos' | 'neg' }) {
  return (
    <div className="card stat">
      <div className="label">{label}</div>
      <div className={`value ${tone ?? ''}`}>{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

// Validated categorical palette (light / dark steps of the same hues), assigned in fixed order.
const LIGHT = { s1: '#257de0', s2: '#f47230', s3: '#00b894', s4: '#f2a600', grid: '#e9e7e1', axis: '#8d8b85', text: '#191919' };
const DARK = { s1: '#338ced', s2: '#e76624', s3: '#00a888', s4: '#d28e05', grid: '#2a2a2a', axis: '#777777', text: '#efefef' };

export function useColors() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setDark(mq.matches);
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return dark ? DARK : LIGHT;
}

export function ChartTip({ active, payload, label, fmt, labelFmt }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      <b>{labelFmt ? labelFmt(label) : label}</b>
      {payload.map((p: any) => (
        <div key={p.dataKey}>
          <span><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: p.color || p.fill, marginRight: 6 }} />{p.name}</span>
          <span className="num">{fmt ? fmt(p.value) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="field">{label}{children}</label>;
}

export function NumInput({ value, onChange, step = 1, ...rest }: { value: number; onChange: (n: number) => void; step?: number } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  return <input type="number" inputMode="decimal" step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(parseFloat(e.target.value) || 0)} {...rest} />;
}
