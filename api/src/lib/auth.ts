import { NextResponse } from 'next/server';

/**
 * Interim auth.
 *
 * Clerk is deferred, so the API is gated by a shared bearer token and every
 * row belongs to one seeded owner. This is deliberately a placeholder: it
 * stops the database being world writable, and nothing more. It does not
 * identify a user, so do not build features that assume it does.
 *
 * When Clerk lands, `ownerId()` becomes the Clerk user id from the verified
 * session and `requireAuth` verifies the session token instead.
 */
export const DEFAULT_USER_ID = 'drift-owner';

export function ownerId(): string {
  return DEFAULT_USER_ID;
}

/** Returns a 401 response when the request is not authorised, else null. */
export function requireAuth(request: Request): NextResponse | null {
  const expected = process.env.DRIFT_API_KEY;
  if (!expected) {
    return NextResponse.json(
      { error: 'DRIFT_API_KEY is not configured on the server' },
      { status: 500 }
    );
  }

  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';

  if (!timingSafeEqual(token, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return null;
}

/** Comparison whose duration does not depend on where the strings differ. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
