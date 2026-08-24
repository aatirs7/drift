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

/**
 * The data owners this deployment knows about.
 *
 * One per passcode on the client. Anything not in here falls back to the
 * default rather than being honoured, so a typo or a probe reads the default
 * account instead of creating a new one by accident.
 */
const KNOWN_OWNERS = new Set([DEFAULT_USER_ID, 'drift-second']);

/**
 * Which account the request is for.
 *
 * BE CLEAR ABOUT WHAT THIS IS. The bearer token is shared and ships in the
 * bundle, so the client is asserting who it is and the server is believing
 * it. Anyone holding the token can read either account by changing a header.
 * That is not a security boundary, it is a convenience for keeping a scratch
 * account separate from real trips while there is exactly one human using
 * this. Do not put anything private behind it.
 *
 * It is shaped this way because it is the shape Clerk replaces: when a
 * verified session exists, this becomes the session's user id and the header
 * is ignored. Until then, the honest description is separation, not privacy.
 *
 * Read from the request rather than from module state on purpose. Route
 * handlers share a module across concurrent requests, so a stashed owner
 * would race and one request could read another's account.
 */
export function ownerId(request: Request): string {
  const claimed = request.headers.get('x-drift-owner')?.trim();
  return claimed && KNOWN_OWNERS.has(claimed) ? claimed : DEFAULT_USER_ID;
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
