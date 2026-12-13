import { NextResponse } from 'next/server';
import { COOKIE, sessionToken } from '@/lib/auth';

export async function POST(req: Request) {
  const { passcode } = await req.json().catch(() => ({ passcode: '' }));
  const pass = process.env.APP_PASSCODE;
  if (!pass || passcode !== pass) return NextResponse.json({ error: 'Wrong passcode' }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await sessionToken(pass), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 90 });
  return res;
}
