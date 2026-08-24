import { NextResponse } from 'next/server';

/**
 * CORS for the API routes.
 *
 * Any origin is allowed. That is safe here because authentication is a bearer
 * token the caller has to supply deliberately, not a cookie the browser
 * attaches on its own, so a hostile page cannot make an authenticated request
 * just by being open in the same browser. Credentials are never allowed, which
 * keeps it that way.
 *
 * Native builds do not enforce CORS at all. This exists for the web target and
 * for anyone testing the API from a browser.
 */

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization,Content-Type',
  'Access-Control-Max-Age': '86400',
};

export function middleware(request: Request) {
  // Preflight never reaches a route handler, so answer it here.
  if (request.method === 'OPTIONS') {
    return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
  }

  const response = NextResponse.next();
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}

export const config = {
  matcher: '/api/:path*',
};
