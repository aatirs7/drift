import { requireAuth } from '@/lib/auth';
import { badRequest, ok, serverError } from '@/lib/http';
import { findHeroPhoto } from '@/lib/unsplash';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Hero photo preview for a destination, before any trip exists.
 *
 * The trip creation flow crossfades its backdrop to the destination's photo
 * the moment one is picked, which is a photo the client cannot look up itself:
 * UNSPLASH_ACCESS_KEY is server side only and must stay that way.
 *
 * This does not ping the download endpoint. The photo is only being looked at
 * here and may never end up on a trip. POST /trips does its own lookup and
 * pings there, which is the point at which the photo is actually used.
 *
 * That does mean a created trip costs two searches. At the demo tier of 50
 * requests an hour that is fine, and it is another reason to apply for
 * production access before real traffic.
 */
export async function GET(request: Request) {
  const denied = requireAuth(request);
  if (denied) return denied;

  const { searchParams } = new URL(request.url);
  const city = searchParams.get('city')?.trim();
  const country = searchParams.get('country')?.trim();

  if (!city || !country) {
    return badRequest(new Error('city and country are both required'));
  }

  try {
    const photo = await findHeroPhoto(city, country, { ping: false });
    return ok({ photo });
  } catch (error) {
    return serverError(error);
  }
}
