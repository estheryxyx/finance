export const gbp = (n: number, dp = 0) =>
  (n < 0 ? '−' : '') +
  '£' +
  Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const money = (n: number, ccy: string, dp = 2) => {
  const sym: Record<string, string> = { GBP: '£', SGD: 'S$', USD: '$', MYR: 'RM', EUR: '€', GBX: '' };
  return (n < 0 ? '−' : '') + (sym[ccy] ?? ccy + ' ') + Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }) + (ccy === 'GBX' ? 'p' : '');
};

export const pct = (n: number, dp = 0) => `${(n * 100).toFixed(dp)}%`;

export const monthKey = (d: string) => d.slice(0, 7);

export const monthLabel = (m: string, long = false) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleString('en-GB', { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit' });
};

export const thisMonth = () => new Date().toISOString().slice(0, 7);

export function addMonths(m: string, k: number) {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + k, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function monthsBetween(a: string, b: string) {
  const [y1, m1] = a.split('-').map(Number);
  const [y2, m2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
