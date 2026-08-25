import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Short lived, single purpose links for opening a document.
 *
 * A document lives in a private Blob store, so its URL is not readable on its
 * own. The app cannot hand a private URL to the system browser either, because
 * the browser will not send our Authorization header, which is exactly the
 * hole that public storage was papering over.
 *
 * So the app asks the API, with its normal bearer auth, for a link. It gets
 * back a URL to this API carrying one of these tokens, and opens that. The
 * token is what the browser presents instead of a header, and it is worth
 * almost nothing: it names one document, it expires in five minutes, and it is
 * signed with the API key so it cannot be forged or edited into a token for
 * someone else's document.
 *
 * This is not a substitute for real per user auth. It is what keeps a document
 * unreadable to anyone who did not just ask the API for it, which public blob
 * URLs did not.
 */

/** Five minutes, per the rule that these should be barely worth stealing. */
export const LINK_TTL_MS = 5 * 60 * 1000;

type Payload = {
  /** The document this token is good for, and nothing else. */
  id: string;
  /** Expiry, ms since the epoch. */
  exp: number;
};

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function secret(): string | null {
  return process.env.DRIFT_API_KEY ?? null;
}

function sign(payload: string, key: string): string {
  return base64url(createHmac('sha256', key).update(payload).digest());
}

/**
 * How long a place photo link lives.
 *
 * Much longer than a document link, because it is worth much less and has to
 * survive much more. It names one photo of one public place, which anyone can
 * see on a map; and a planning session can be resumed days after the hand was
 * dealt, so a five minute token would leave a resumed feed full of holes.
 */
export const PHOTO_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** A token for one document, valid for LINK_TTL_MS. Null if unconfigured. */
export function issueLinkToken(id: string, now = Date.now(), ttl = LINK_TTL_MS): string | null {
  const key = secret();
  if (!key) return null;

  const payload = base64url(JSON.stringify({ id, exp: now + ttl } satisfies Payload));
  return `${payload}.${sign(payload, key)}`;
}

/**
 * The document id a token is good for, or null.
 *
 * Null covers every failure the same way: malformed, wrong signature, expired,
 * or for a different document. The caller answers all of them with one 404, so
 * a probing request cannot tell them apart.
 */
export function readLinkToken(token: string, id: string, now = Date.now()): string | null {
  const key = secret();
  if (!key) return null;

  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;

  // Compared over bytes of equal length, so the comparison cannot be timed to
  // recover the signature a byte at a time.
  const expected = Buffer.from(sign(payload, key));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  let decoded: Payload;
  try {
    decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Payload;
  } catch {
    return null;
  }

  if (typeof decoded.id !== 'string' || typeof decoded.exp !== 'number') return null;
  if (decoded.exp < now) return null;
  // A valid token for another document must not open this one.
  if (decoded.id !== id) return null;

  return decoded.id;
}

/**
 * The blob pathname behind a stored file URL.
 *
 * Signing a read needs the pathname rather than the URL, and the URL is what
 * the row carries. Returns null for anything that is not a URL, so a row from
 * before attachments cannot be turned into a signing request.
 */
export function pathnameFromUrl(fileUrl: string): string | null {
  try {
    const path = new URL(fileUrl).pathname;
    return path.startsWith('/') ? path.slice(1) : path;
  } catch {
    return null;
  }
}
