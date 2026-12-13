import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, sessionToken } from './lib/auth';

// If APP_PASSCODE is set, every page and API route needs the session cookie.
export async function middleware(req: NextRequest) {
  const pass = process.env.APP_PASSCODE;
  if (!pass) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (pathname.startsWith('/login') || pathname.startsWith('/api/login')) return NextResponse.next();
  const ok = req.cookies.get(COOKIE)?.value === (await sessionToken(pass));
  if (ok) return NextResponse.next();
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Locked' }, { status: 401 });
  return NextResponse.redirect(new URL('/login', req.url));
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
