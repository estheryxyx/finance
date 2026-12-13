import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

async function yahoo(symbol: string) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    cache: 'no-store',
  });
  if (!r.ok) throw new Error(`${symbol}: ${r.status}`);
  const j = await r.json();
  const meta = j?.chart?.result?.[0]?.meta;
  if (!meta?.regularMarketPrice) throw new Error(`${symbol}: no price`);
  return { price: meta.regularMarketPrice as number, currency: meta.currency as string, name: (meta.longName || meta.shortName) as string | undefined };
}

async function fx() {
  for (const url of ['https://api.frankfurter.dev/v1/latest?base=GBP&symbols=SGD,USD,MYR,EUR', 'https://api.frankfurter.app/latest?from=GBP&to=SGD,USD,MYR,EUR']) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (r.ok) return { GBP: 1, ...(await r.json()).rates } as Record<string, number>;
    } catch {}
  }
  return null;
}

export async function GET(req: Request) {
  const symbols = (new URL(req.url).searchParams.get('symbols') || '').split(',').filter(Boolean);
  const [rates, ...quotes] = await Promise.all([fx(), ...symbols.map((s) => yahoo(s).then((q) => ({ s, q })).catch((e) => ({ s, e: `${s}: ${String(e.message || e)}` })))]);
  const prices: Record<string, { price: number; currency: string; name?: string }> = {};
  const errors: string[] = [];
  for (const x of quotes) 'q' in x ? (prices[x.s] = x.q) : errors.push(x.e);
  if (!rates) errors.push('FX rates unavailable');
  return NextResponse.json({ prices, fx: rates, errors, at: new Date().toISOString() });
}
