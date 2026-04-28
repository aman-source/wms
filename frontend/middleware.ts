import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const PUBLIC_PATHS = ['/login', '/worker-login'];
const WORKER_PATHS = ['/queue', '/task/'];

function getRoleFromToken(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1]));
    return payload.role ?? null;
  } catch {
    return null;
  }
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.some(p => pathname.startsWith(p))) return NextResponse.next();

  const token = req.cookies.get('warden_token')?.value;

  // Worker paths — require token, redirect to worker-login if missing
  if (WORKER_PATHS.some(p => pathname.startsWith(p))) {
    if (!token) {
      const url = req.nextUrl.clone();
      url.pathname = '/worker-login';
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // All other paths — require token
  if (!token) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  // Role check — workers can only access /queue and /task/*
  const role = getRoleFromToken(token);
  if (role === 'user') {
    const url = req.nextUrl.clone();
    url.pathname = '/queue';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next|favicon|manifest|icons|api|healthz|sw\\.js).*)'],
};
