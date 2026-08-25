import { readLinkToken } from '@/lib/links';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * How large a photo to ask Google for, by where it is going.
 *
 * Every one of these used to be fetched at 1200px, including the 34pt square
 * on an arranged row, which is roughly a megabyte to draw a thumbnail. The
 * size is not signed, because it changes nothing about which photo the token
 * authorises: it only decides how many pixels come back.
 */
const MEDIA_SIZES: Record<string, number> = { thumb: 200, card: 800, full: 1400 };
const DEFAULT_SIZE = 800;

/**
 * One place photo, fetched with our key and handed on without it.
 *
 * A photo cannot be hotlinked the way an Unsplash photo can: Google's media
 * endpoint needs the API key, and the key is server side only, so putting it
 * in a URL the app renders would inline it into the bundle and break rule 7.
 * An `Image` cannot send an Authorization header either, which is the same
 * hole the document links exist to close, so this uses the same device: a
 * signed token in the query naming exactly one photo.
 *
 * The trick that keeps the key private is `skipHttpRedirect`. Asked that way,
 * Google answers with JSON containing a signed image URL of its own rather
 * than redirecting to the bytes, and that URL carries no key of ours. We then
 * redirect to it, so the image is served straight from Google to the device
 * and never through this function.
 *
 * No `requireAuth`, deliberately, for the same reason the document file route
 * has none: the caller is an image loader, and the token is what it presents
 * instead of a header. Every failure is a 404, so a probing request cannot
 * tell a bad signature from an expired one from a photo that does not exist.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const ref = params.get('ref');
  const token = params.get('token');
  if (!ref || !token) return notFound();

  // The token names this photo and no other, so a valid token for one photo
  // cannot be edited into a request for another.
  if (!readLinkToken(token, ref)) return notFound();

  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) return notFound();

  try {
    const media = new URL(`https://places.googleapis.com/v1/${ref}/media`);
    const size = MEDIA_SIZES[params.get('s') ?? ''] ?? DEFAULT_SIZE;
    media.searchParams.set('maxHeightPx', String(size));
    media.searchParams.set('skipHttpRedirect', 'true');

    const response = await fetch(media, {
      headers: { 'X-Goog-Api-Key': key },
      cache: 'no-store',
    });
    if (!response.ok) return notFound();

    const body = (await response.json()) as { photoUri?: string };
    if (!body.photoUri) return notFound();

    return new Response(null, {
      status: 302,
      headers: {
        Location: body.photoUri,
        // Cacheable, and that is the point.
        //
        // `no-store` here meant the image loader asked this function again on
        // every single render, and a redirect it is forbidden to keep is a
        // redirect it must re-request before it can even consult its own cache
        // for the bytes. An hour is comfortably inside the life of the signed
        // URL this points at, and private keeps it out of shared caches, since
        // the token in the request names one photo for one caller.
        'Cache-Control': 'private, max-age=3600',
        // Two sizes of the same photo are two different responses.
        Vary: 'Accept',
      },
    });
  } catch (error) {
    console.error('[drift-api] place photo failed', error);
    return notFound();
  }
}

function notFound(): Response {
  return new Response('Not found', { status: 404 });
}
