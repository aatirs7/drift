import { and, asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { documents, trips } from '@/db/schema';
import { ownerId, requireAuth } from '@/lib/auth';
import { badRequest, notFound, ok, serverError } from '@/lib/http';
import { newId } from '@/lib/ids';
import { createDocumentSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

async function ownsTrip(tripId: string, owner: string): Promise<boolean> {
  const row = await db.query.trips.findFirst({
    where: and(eq(trips.id, tripId), eq(trips.userId, owner)),
    columns: { id: true },
  });
  return Boolean(row);
}

export async function GET(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  try {
    if (!(await ownsTrip(id, ownerId(request)))) return notFound('Trip');
    const rows = await db.query.documents.findMany({
      where: eq(documents.tripId, id),
      orderBy: [asc(documents.createdAt)],
    });
    return ok({ documents: rows });
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { id } = await params;

  let body;
  try {
    body = createDocumentSchema.parse(await request.json());
  } catch (error) {
    return badRequest(error);
  }

  try {
    if (!(await ownsTrip(id, ownerId(request)))) return notFound('Trip');

    const [row] = await db
      .insert(documents)
      .values({
        id: newId('doc'),
        tripId: id,
        title: body.title,
        subtitle: body.subtitle ?? '',
        fileUrl: body.fileUrl ?? null,
        fileType: body.fileType ?? null,
        fileSize: body.fileSize ?? null,
      })
      .returning();

    return ok({ document: row }, 201);
  } catch (error) {
    return serverError(error);
  }
}
