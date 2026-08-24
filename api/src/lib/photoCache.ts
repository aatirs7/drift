import { unstable_cache } from 'next/cache';

import { findHeroPhotos, triggerDownloadById } from './unsplash';

/**
 * Server side caching for everything that talks to Unsplash.
 *
 * This is a quota device, not a latency one. The access key is shared by every
 * install, and the demo tier allows 50 requests an hour in total. Home rotates
 * its photo on every launch, so without a cache here a search plus a download
 * ping would run per launch, and the whole app would run out of Unsplash after
 * roughly twenty five launches an hour across all users combined. Caching on
 * the device cannot help with that, because the ceiling is shared and the
 * cache would not be.
 *
 * A stable set is also a feature rather than a side effect. The rotation is
 * supposed to move through a fixed handful of photos of a place, not reshuffle
 * into a different handful every time it is asked.
 *
 * `unstable_cache` rather than fetch caching, because the routes that use this
 * are `force-dynamic`, which forces `no-store` on every fetch in the segment
 * and would silently ignore a revalidate. It is deprecated in Next 16 in favour
 * of `use cache`, which needs the `cacheComponents` flag that is off in
 * next.config.ts. Migrate when that flag is turned on, not before.
 */

const DAY = 86400;

/** Photos for a destination. Keyed on the arguments, so count is part of the key. */
export const cachedHeroPhotos = unstable_cache(
  async (city: string, country: string, count: number) => findHeroPhotos(city, country, { count }),
  ['hero-photos'],
  { revalidate: DAY }
);

/**
 * Reports a photo as used, at most once per photo.
 *
 * Unsplash counts these as downloads for the photographer, so firing one on
 * every launch would inflate their numbers for a photo that was shown once.
 * `revalidate: false` makes the cache the dedupe. It is a cache and not a
 * ledger, so an eviction can let a photo be reported a second time. That is a
 * far better failure than either reporting every launch or not reporting.
 */
export const cachedPing = unstable_cache(
  async (photoId: string) => {
    await triggerDownloadById(photoId);
    return true;
  },
  ['unsplash-download'],
  { revalidate: false }
);
