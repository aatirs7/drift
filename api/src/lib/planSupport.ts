import { getPlacesProvider } from './places';

/**
 * Whether the planner can actually plan a trip's destination.
 *
 * The client draws "Plan this day" and "Plan this trip" only when this is
 * true. A planning session for a destination the provider cannot verify can
 * only ever end in "could not verify places", and that is knowable before the
 * button is drawn, so drawing it would be offering a control that cannot
 * succeed.
 *
 * It travels on the trip rather than sitting behind its own endpoint, because
 * Trip Detail needs it at first paint. Fetching it separately would draw the
 * buttons and then take them away.
 *
 * Failure is false, deliberately. If the provider cannot answer, the honest
 * position is that the planner is unavailable, not that it might work.
 */
type Destinationed = { city: string; country: string };

export async function withPlanSupport<T extends Destinationed>(
  rows: T[]
): Promise<(T & { planSupported: boolean })[]> {
  const provider = getPlacesProvider();

  // One question per distinct destination, not per trip. Two trips to Kyoto
  // ask once.
  const answers = new Map<string, boolean>();

  for (const row of rows) {
    const near = `${row.city}, ${row.country}`;
    if (answers.has(near)) continue;
    try {
      answers.set(near, await provider.supportsDestination(near));
    } catch {
      answers.set(near, false);
    }
  }

  return rows.map((row) => ({
    ...row,
    planSupported: answers.get(`${row.city}, ${row.country}`) ?? false,
  }));
}
