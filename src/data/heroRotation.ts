import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';

import { type HeroPreview, fetchHeroPhotos, isApiConfigured, markPhotoUsed } from '@/lib/api';
import { indexForLaunch, pickForLaunch } from '@/lib/rotation';
import { EMPTY_STATE_HEROES } from './seed';
import type { HeroCredit, Trip } from './types';

/**
 * How many photos a destination rotates through.
 *
 * Small on purpose. Unsplash's later results drift off the destination and
 * away from the dark register the design assumes, so a longer list would buy
 * variety at the cost of the photos being wrong. Five is enough that the hero
 * does not feel fixed.
 */
const SET_SIZE = 5;

/** Per destination, for the life of the session. Two trips to a city share one. */
const sets = new Map<string, HeroPreview[]>();

/** Photos already reported to Unsplash this session. The server dedupes too. */
const reported = new Set<string>();

export type RotatingHero = {
  source: ImageSourcePropType;
  credit?: HeroCredit;
};

/**
 * The photo Home should show, and the credit that belongs to it.
 *
 * The two travel together deliberately. `Trip.hero` and `Trip.credit` are
 * separate props, and they are only ever consistent because `toTrip` builds
 * both from the same row. Rotating the photo without rotating the credit would
 * attribute one photographer's work to another, which is an attribution
 * failure rather than a cosmetic one, so this returns a single pair and Home
 * reads both from it.
 *
 * Seeded with the trip's stored hero so there is never a blank frame, then
 * swapped once a set arrives. Every failure path keeps the seed: the stored
 * photo is always valid, so offline and thin-coverage destinations simply do
 * not rotate.
 */
export function useHeroRotation(trip: Trip | null): RotatingHero {
  const seed: RotatingHero = trip
    ? { source: trip.hero, credit: trip.credit }
    : { source: pickForLaunch(EMPTY_STATE_HEROES) ?? EMPTY_STATE_HEROES[0] };

  const [rotated, setRotated] = useState<RotatingHero | null>(null);

  const city = trip?.city;
  const country = trip?.country;

  useEffect(() => {
    if (!city || !country || !isApiConfigured()) {
      setRotated(null);
      return;
    }

    let cancelled = false;
    const key = `${city}|${country}`;

    async function run() {
      let photos = sets.get(key);

      if (!photos) {
        try {
          const result = await fetchHeroPhotos(city!, country!, SET_SIZE);
          photos = result.photos;
          sets.set(key, photos);
        } catch {
          // Offline, or the lookup failed. The seeded photo stands.
          return;
        }
      }

      if (cancelled || photos.length === 0) return;

      const chosen = photos[indexForLaunch(photos.length)];
      if (!chosen) return;

      // Decode before swapping. expo-image would otherwise show the container
      // while the new photo loads, which reads as the hero blinking out.
      await Image.prefetch(chosen.imageUrl).catch(() => undefined);
      if (cancelled) return;

      setRotated({
        source: { uri: chosen.imageUrl },
        credit: { authorName: chosen.authorName, authorUrl: chosen.authorUrl },
      });

      if (!reported.has(chosen.photoId)) {
        reported.add(chosen.photoId);
        void markPhotoUsed(chosen.photoId).catch(() => undefined);
      }
    }

    void run();

    return () => {
      cancelled = true;
    };
  }, [city, country]);

  return rotated ?? seed;
}
