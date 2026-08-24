import { issueSignedToken, presignUrl } from '@vercel/blob';
import { and, eq, inArray } from 'drizzle-orm';

import { db } from '@/db/client';
import { documents, trips } from '@/db/schema';
import { ownerId } from '@/lib/auth';
import { LINK_TTL_MS, pathnameFromUrl, readLinkToken } from '@/lib/links';
import { notFound, serverError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/**
 * Redirects a valid link token to a five minute signed read of the blob.
 *
 * This is the half the system browser opens, so it deliberately does not use
 * `requireAuth`: the browser cannot send our Authorization header. The token
 * in the query string is the credential, and it is checked before anything
 * else happens. See src/lib/links.ts.
 *
 * The blob itself is in a private store, so even the URL this redirects to is
 * signed and short lived. Nothing about a document is readable from a URL
 * alone, which is the point of the whole arrangement.
 *
 * Every failure is a 404. A bad token, an expired token, a token for a
 * different document and a document that does not exist are indistinguishable
 * from outside, so probing this route tells an attacker nothing.
 */
export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const token = new URL(request.url).searchParams.get('token') ?? '';

  if (!readLinkToken(token, id)) return notFound('Document');

  try {
    const ownedTripIds = db
      .select({ id: trips.id })
      .from(trips)
      .where(eq(trips.userId, ownerId(request)));

    const document = await db.query.documents.findFirst({
      where: and(eq(documents.id, id), inArray(documents.tripId, ownedTripIds)),
      columns: { fileUrl: true },
    });
    if (!document?.fileUrl) return notFound('Document');

    const pathname = pathnameFromUrl(document.fileUrl);
    if (!pathname) return notFound('Document');

    const validUntil = Date.now() + LINK_TTL_MS;

    const signed = await issueSignedToken({
      pathname,
      operations: ['get'],
      validUntil,
    });

    const { presignedUrl } = await presignUrl(signed, {
      operation: 'get',
      pathname,
      access: 'private',
      validUntil,
    });

    // 302 rather than 307: this is a GET either way, and a temporary redirect
    // that nothing should cache. The signed URL expires in five minutes and
    // must never end up in a cache or a history entry that outlives it.
    return new Response(null, {
      status: 302,
      headers: {
        location: presignedUrl,
        'cache-control': 'no-store, private',
      },
    });
  } catch (error) {
    return serverError(error);
  }
}
