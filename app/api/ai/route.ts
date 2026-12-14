import { NextResponse } from 'next/server';
import { buildPrompt, extractJSON, type AIAction } from '@/lib/prompts';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MODEL = process.env.AI_MODEL || 'claude-sonnet-5-5';

async function claude(system: string, user: string, maxTokens = 2000) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw Object.assign(new Error('NO_KEY: Add ANTHROPIC_API_KEY in your Vercel environment variables to use AI assist.'), { status: 400 });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
  });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j?.error?.message || `Anthropic API ${r.status}`), { status: 502 });
  return (j.content ?? []).map((c: any) => c.text ?? '').join('');
}

export async function POST(req: Request) {
  const { action, payload } = (await req.json()) as { action: AIAction; payload: any };
  try {
    if (!['categorise', 'parse', 'summary'].includes(action)) return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    const p = buildPrompt(action, payload);
    const out = await claude(p.system, p.user, p.maxTokens);
    return NextResponse.json({ result: p.json ? extractJSON(out) : out.trim() });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'AI error' }, { status: e.status || 500 });
  }
}
