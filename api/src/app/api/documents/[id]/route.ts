import { del } from '@vercel/blob';
import { and, eq, inArray } from 'drizzle-orm';

import { db } from '@/db/client';
import { documents, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { updateDocumentSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** Scopes a document to the owner by way of its parent trip. */
function ownedDocument(id: string, owner: string) {
  const ownedTripIds = db
    .select({ id: trips.id })
    .from(trips)
    .where(eq(trips.userId, owner));
  return and(eq(documents.id, id), inArray(documents.tripId, ownedTripIds));
}

export async function PATCH(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  let body;
  try {
    body = updateDocumentSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  try {
    const [row] = await db.update(documents).set(body).where(ownedDocument(id, ownerId(request))).returning();
    if (!row) return notFound('Document');
    return ok({ document: row });
  } catch (error) {
    return serverError(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  try {
    const [row] = await db
      .delete(documents)
      .where(ownedDocument(id, ownerId(request)))
      .returning({ id: documents.id, fileUrl: documents.fileUrl });
    if (!row) return notFound('Document');

    // Deleting the row has to take the file with it, or the blob store fills
    // with objects nothing points at and no one can find to remove.
    //
    // Deliberately after the row delete and deliberately not awaited into the
    // response: an orphaned blob is a billing annoyance, while a failed delete
    // that leaves the row behind is a document the user cannot get rid of.
    if (row.fileUrl) {
      void del(row.fileUrl).catch((error: unknown) => {
        console.error('[drift-api] blob delete failed', row.fileUrl, error);
      });
    }

    return ok({ deleted: row.id });
  } catch (error) {
    return serverError(error);
  }
}
