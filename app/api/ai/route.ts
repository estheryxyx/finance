import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MODEL = process.env.AI_MODEL || 'claude-sonnet-5-5';

async function claude(system: string, user: string, maxTokens = 2000) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw Object.assign(new Error('Add ANTHROPIC_API_KEY in your Vercel environment variables to use AI assist.'), { status: 400 });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j?.error?.message || `Anthropic API ${r.status}`), { status: 502 });
  return (j.content ?? []).map((c: any) => c.text ?? '').join('');
}

function json(text: string) {
  const start = text.search(/[\[{]/);
  const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
  return JSON.parse(text.slice(start, end + 1));
}

export async function POST(req: Request) {
  const { action, payload } = await req.json();
  try {
    if (action === 'categorise') {
      const { txns, categories, societies } = payload;
      const sys = `You categorise UK bank transactions for a Cambridge student who runs several university societies and pays for some society costs on her personal card, then gets reimbursed.
Return ONLY a JSON array: [{"id": string, "category": string, "kind": "personal"|"society"|"reimbursement"|"transfer", "society": string|null}].
- category must be one of: ${categories.join(', ')}.
- kind "society": spend that looks like it is for a society event (bulk wine, venue hire, catering, group trip bookings, printing, large Eventbrite/Stripe-type costs). Use category "Society".
- kind "reimbursement": money in from a society, college or treasurer paying her back. Use category "Society".
- kind "transfer": moves to her own savings or investment accounts (Trading 212, DBS, saver pots). Use "Investing" or "Savings".
- Known societies: ${societies.join(', ')}. Set society only when reasonably clear, else null.
- When unsure, prefer kind "personal".`;
      const out = await claude(sys, JSON.stringify(txns), 4000);
      return NextResponse.json({ result: json(out) });
    }

    if (action === 'parse') {
      const sys = `Extract bank transactions from pasted statement text (often copied from a Chase UK PDF statement).
Return ONLY a JSON array: [{"date":"YYYY-MM-DD","description":string,"amount":number}] where money out is negative and money in is positive.
Skip balances, headers and totals. If the year is missing, infer it from the statement period.`;
      const out = await claude(sys, String(payload.text).slice(0, 60000), 8000);
      return NextResponse.json({ result: json(out) });
    }

    if (action === 'summary') {
      const sys = `You are a sharp, warm personal-finance analyst writing a short monthly review for Esther, a final-year Cambridge student with a monthly allowance, a graduate job offer starting later, and investments in GBP (Trading 212) and SGD (DBS).
Society spending is excluded from her personal figures because it is reimbursed — mention the outstanding society float only if material.
Write in plain British English, no more than 180 words, in this shape:
1. One-line headline (what kind of month it was).
2. Three bullet observations with specific £ figures (biggest movers vs her recent average, budget split vs plan).
3. Two concrete, small actions for next month.
Do not lecture. No disclaimers.`;
      const out = await claude(sys, JSON.stringify(payload), 800);
      return NextResponse.json({ result: out.trim() });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'AI error' }, { status: e.status || 500 });
  }
}
