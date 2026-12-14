import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Trading 212 Public API (beta). Generate a key + secret in the app: Settings → API (Beta).
// Only Invest and Stocks ISA accounts are supported. Values come back in your account currency (GBP).
const BASE = process.env.T212_BASE_URL || 'https://live.trading212.com/api/v0';

// Each Trading 212 key belongs to one account (e.g. Invest or Stocks ISA). Slot 1 = T212_API_KEY/SECRET, slot 2 = T212_API_KEY_2/SECRET_2.
function authHeader(slot: string) {
  const sfx = slot === '2' ? '_2' : '';
  const key = process.env[`T212_API_KEY${sfx}`];
  const secret = process.env[`T212_API_SECRET${sfx}`];
  if (!key) return null;
  return secret ? 'Basic ' + Buffer.from(`${key}:${secret}`).toString('base64') : key; // legacy keys: raw key
}

async function get(path: string, auth: string) {
  const r = await fetch(BASE + path, { headers: { Authorization: auth }, cache: 'no-store' });
  if (!r.ok) throw Object.assign(new Error(`${path} → ${r.status} ${r.statusText}`), { status: r.status });
  return r.json();
}

const n = (...xs: unknown[]) => {
  for (const x of xs) if (typeof x === 'number' && isFinite(x)) return x;
  return undefined;
};

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const slot = params.get('slot') === '2' ? '2' : '1';
  const auth = authHeader(slot);
  if (!auth) return NextResponse.json({ error: slot === '2' ? 'Add T212_API_KEY_2 and T212_API_SECRET_2 (a key created inside your second Trading 212 account) in Vercel, then redeploy.' : 'Add T212_API_KEY and T212_API_SECRET in your Vercel environment variables.' }, { status: 400 });
  const debug = params.has('debug');

  try {
    // Newer endpoints first, fall back to the original v0 ones.
    let rawPositions: any;
    try { rawPositions = await get('/equity/positions', auth); }
    catch (e: any) { if (e.status === 401 || e.status === 403) throw e; rawPositions = await get('/equity/portfolio', auth); }
    let rawSummary: any;
    try { rawSummary = await get('/equity/account/summary', auth); }
    catch (e: any) { if (e.status === 401 || e.status === 403) throw e; rawSummary = await get('/equity/account/cash', auth); }

    const positions = (Array.isArray(rawPositions) ? rawPositions : rawPositions?.items ?? []).map((p: any) => {
      const inst = p.instrument ?? {};
      const w = p.walletImpact ?? {};
      const quantity = n(p.quantity) ?? 0;
      const avg = n(p.averagePricePaid, p.averagePrice) ?? 0;
      const price = n(p.currentPrice) ?? avg;
      const value = n(w.currentValue, p.value);
      const cost = n(w.totalCost);
      const ppl = n(w.unrealizedProfitLoss, p.ppl);
      return {
        ticker: inst.ticker ?? p.ticker,
        name: inst.name ?? inst.shortName ?? (p.ticker ?? '').replace(/_[A-Z]+_EQ$|_EQ$/, ''),
        currency: inst.currency ?? inst.currencyCode ?? null,
        quantity, avgCost: avg, price,
        valueGBP: value ?? (cost != null && ppl != null ? cost + ppl : undefined),
        costGBP: cost ?? (value != null && ppl != null ? value - ppl : undefined),
        ppl,
      };
    });

    const s = rawSummary ?? {};
    const cash = n(s.cash?.availableToTrade, s.cash?.free, s.free, typeof s.cash === 'number' ? s.cash : undefined) ?? 0;
    const total = n(s.totalValue, s.total);

    return NextResponse.json({ positions, cash, total, currency: s.currency ?? 'GBP', at: new Date().toISOString(), ...(debug ? { rawPositions, rawSummary } : {}) });
  } catch (e: any) {
    const status = e.status === 429 ? 429 : e.status === 401 || e.status === 403 ? 401 : 502;
    const hint = status === 429 ? 'Rate limited by Trading 212 — wait a few seconds and try again.' : status === 401 ? 'Trading 212 rejected the key. Check key/secret, that it is a LIVE key, and that it has account + portfolio permissions.' : String(e.message);
    return NextResponse.json({ error: hint }, { status });
  }
}
