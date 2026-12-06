import { NextResponse, type NextRequest } from 'next/server';
import { WELCOME_COOKIE } from '@/components/welcome/welcomeCookie';

// Fallback für „Eintreten“ ohne JavaScript: Besuch merken und zur Startseite.
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/', request.url));
  response.cookies.set(WELCOME_COOKIE, '1', { maxAge: 60 * 60 * 24 * 365, path: '/', sameSite: 'lax' });
  return response;
}
