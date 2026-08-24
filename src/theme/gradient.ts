import { BG_RGB } from './colors';

// Every hero photo fades into `bg` with an eased multi-stop gradient, never a
// 2-stop linear fade. A 2-stop fade produces a visible seam where the photo
// meets the background.
//
// These are alpha values sampled at 11 evenly spaced points of easeInOutSine:
//   alpha = (1 - cos(PI * t)) / 2
// They are the COLOR alphas, not the stop positions. `locations` below supplies
// the evenly spaced positions. Passing the stops as `locations` instead would
// re-map the curve and bring the seam back.
export const EASED_STOPS = [0, 0.0245, 0.0955, 0.206, 0.345, 0.5, 0.655, 0.794, 0.905, 0.976, 1];

type Stops = readonly [string, string, ...string[]];
type Locations = readonly [number, number, ...number[]];

const positions = EASED_STOPS.map((_, i) => i / (EASED_STOPS.length - 1));

/** Eased fade to `bg`, running from fully transparent to fully opaque. */
export const easedGradientColors = EASED_STOPS.map(
  (a) => `rgba(${BG_RGB},${a})`
) as unknown as Stops;

/** Same eased shape, capped at `maxAlpha`. Used for the lighter top scrim. */
export function easedScrim(maxAlpha: number): Stops {
  return EASED_STOPS.map((a) => `rgba(${BG_RGB},${a * maxAlpha})`) as unknown as Stops;
}

export const easedGradientLocations = positions as unknown as Locations;

/** Top scrim alpha, keeps the wordmark and pill legible on bright photos. */
export const TOP_SCRIM_ALPHA = 0.35;

/**
 * Flat darkening laid over every hero photo.
 *
 * The design assumes moody, dark leaning imagery. Fetched photos are not
 * curated and a bright daytime shot otherwise wrecks the register and bleeds
 * colour into the frosted header pill. This pulls any photo down into range,
 * so the look does not depend on getting lucky with a search result.
 */
export const PHOTO_SCRIM = `rgba(${BG_RGB},0.32)`;
