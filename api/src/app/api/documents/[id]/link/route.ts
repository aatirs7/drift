import { and, eq, inArray } from 'drizzle-orm';

import { db } from '@/db/client';
import { documents, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { LINK_TTL_MS, issueLinkToken } from '@/lib/links';
import { notFound, ok, serverError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/**
 * A five minute URL the system browser can open.
 *
 * This is the authenticated half of opening a document. The app calls it with
 * the usual bearer token, and gets back a URL to the sibling /file route
 * carrying a signed token in its query string. The browser opens that, because
 * the browser cannot send our Authorization header.
 *
 * Returning the URL rather than redirecting here is deliberate: the app has to
 * hand a plain URL to expo-web-browser, and a redirect would have to be
 * followed by something that could authenticate, which is the whole problem.
 */
export async function GET(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  try {
    const ownedTripIds = db
      .select({ id: trips.id })
      .from(trips)
      .where(eq(trips.userId, ownerId(request)));

    const document = await db.query.documents.findFirst({
      where: and(eq(documents.id, id), inArray(documents.tripId, ownedTripIds)),
      columns: { id: true, fileUrl: true },
    });
    if (!document?.fileUrl) return notFound('Document');

    const token = issueLinkToken(document.id);
    if (!token) return serverError(new Error('DRIFT_API_KEY is not configured on the server'));

    const url = new URL(`/api/documents/${document.id}/file`, request.url);
    url.searchParams.set('token', token);

    return ok({ url: url.toString(), expiresInMs: LINK_TTL_MS });
  } catch (error) {
    return serverError(error);
  }
}
