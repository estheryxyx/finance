import { NextResponse } from 'next/server';

// Optional cross-device sync via Upstash Redis (Vercel Marketplace → Upstash → "Redis").
// Vercel injects KV_REST_API_URL / KV_REST_API_TOKEN; plain Upstash uses UPSTASH_REDIS_REST_*.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'esther-finance:state';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!URL_ || !TOKEN) return NextResponse.json({ enabled: false });
  const r = await fetch(`${URL_}/get/${KEY}`, { headers: { Authorization: `Bearer ${TOKEN}` }, cache: 'no-store' });
  if (!r.ok) return NextResponse.json({ enabled: true, error: 'read failed' }, { status: 502 });
  const { result } = await r.json();
  return NextResponse.json({ enabled: true, state: result ? JSON.parse(result) : null });
}

export async function PUT(req: Request) {
  if (!URL_ || !TOKEN) return NextResponse.json({ enabled: false }, { status: 400 });
  const body = await req.text();
  const r = await fetch(`${URL_}/set/${KEY}`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body });
  return NextResponse.json({ ok: r.ok }, { status: r.ok ? 200 : 502 });
}
