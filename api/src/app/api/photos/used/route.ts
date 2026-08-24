import { requireAuth } from '@/lib/auth';
import { badRequest, ok } from '@/lib/http';
import { cachedPing } from '@/lib/photoCache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Reports that a photo has actually been shown to someone.
 *
 * Unsplash requires a download ping whenever a photo is put to use, and it is
 * one of the three guidelines production access depends on. Home rotates, so
 * the photo in use is whichever one is on screen this launch, which is not
 * knowable when the trip is created. The client reports it here instead.
 *
 * Always succeeds from the caller's point of view. Attribution is important
 * but it is not worth failing a screen over, and the client fires this without
 * waiting for it.
 */
export async function POST(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  let photoId: unknown;
  try {
    ({ photoId } = (await request.json()) as { photoId?: unknown });
  } catch (error) {
    return badRequest(error);
  }

  // The id goes into a URL path, so it is checked against the shape Unsplash
  // actually uses rather than merely escaped.
  if (typeof photoId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(photoId)) {
    return badRequest(new Error('photoId is required'));
  }

  try {
    await cachedPing(photoId);
    return ok({ reported: photoId });
  } catch {
    // Attribution matters, but never enough to fail a screen over. The client
    // fires this without waiting, so a failure here would be invisible anyway.
    return ok({ reported: null });
  }
}
