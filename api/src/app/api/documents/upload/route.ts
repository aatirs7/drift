import { issueSignedToken, presignUrl } from '@vercel/blob';
import { and, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { newId } from '@/lib/ids';
import { DOCUMENT_MIME_TYPES, MAX_DOCUMENT_BYTES, uploadUrlSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Issues a presigned URL so the app can upload a document straight to Blob.
 *
 * The file deliberately does not pass through this function. Vercel caps a
 * function request body at 4.5 MB and a document may be 20 MB, so proxying the
 * bytes would cap attachments at under a quarter of what the product offers.
 *
 * Presigned rather than the Blob SDK's client upload flow, because that flow
 * needs `@vercel/blob/client` on the device and that package imports `undici`
 * and `node:crypto`, neither of which exists in React Native. A presigned URL
 * is just a URL: the app does an ordinary PUT against it and needs no SDK at
 * all. See src/lib/upload.ts.
 *
 * The constraints travel inside the signed URL, so Blob enforces the type and
 * the size limit itself. A client that ignores its own checks still cannot
 * upload a 300 MB video, and the URL is useless for anything but this one
 * pathname.
 *
 * The store is private, so the URL this returns as `fileUrl` is not readable
 * on its own. Reading a document goes through /documents/{id}/link and
 * /documents/{id}/file, which is what keeps an attachment from being world
 * readable to anyone who learns its URL.
 */

/** Long enough for a large file on hotel wifi, short enough to be worth little. */
const URL_TTL_MS = 60 * 60 * 1000;

export async function POST(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  let body;
  try {
    body = uploadUrlSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  try {
    // Scoped to a trip the caller owns, so a leaked key cannot be used to
    // attach files to another owner's trip once there is more than one owner.
    const trip = await db.query.trips.findFirst({
      where: and(eq(trips.id, body.tripId), eq(trips.userId, ownerId(request))),
      columns: { id: true },
    });
    if (!trip) return notFound('Trip');

    // Our own id rather than Blob's random suffix. It makes the pathname
    // unguessable exactly the same way, and it keeps the final URL knowable
    // here rather than only after the upload has finished.
    const pathname = `trips/${trip.id}/${newId('doc')}/${safeName(body.filename)}`;
    const validUntil = Date.now() + URL_TTL_MS;

    const token = await issueSignedToken({
      pathname,
      operations: ['put'],
      allowedContentTypes: [...DOCUMENT_MIME_TYPES],
      maximumSizeInBytes: MAX_DOCUMENT_BYTES,
      validUntil,
    });

    const { presignedUrl } = await presignUrl(token, {
      operation: 'put',
      pathname,
      access: 'private',
      allowedContentTypes: [...DOCUMENT_MIME_TYPES],
      maximumSizeInBytes: MAX_DOCUMENT_BYTES,
      // Off, because the pathname already carries an unguessable id and a
      // suffix would make the final URL unknowable until after the upload.
      addRandomSuffix: false,
      allowOverwrite: false,
      validUntil,
    });

    // The object's own URL is the signed URL without its signature. It is not
    // readable on its own, because the store is private: it is an identifier
    // that /documents/{id}/file later turns into a signed read. The client
    // still prefers whatever the PUT reports back, and falls back to this.
    const fileUrl = presignedUrl.split('?')[0] ?? presignedUrl;

    return ok({ uploadUrl: presignedUrl, fileUrl });
  } catch (error) {
    return serverError(error);
  }
}

/** Keeps a filename to characters that survive a URL without escaping. */
function safeName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 80);
  return cleaned || 'document';
}
