/**
 * One value per JS bundle load, which on a device means one per cold launch.
 *
 * Random rather than derived from the clock. A clock seed sounds tidier but
 * gives two launches inside the same window the same answer, which reads as
 * the photo being stuck, which is the complaint this exists to fix.
 *
 * Resuming from the background reuses the same JS context and therefore the
 * same value. That is correct: the photo is meant to change per launch, not
 * every time the app comes back to the foreground.
 */
const LAUNCH_SEED = Math.floor(Math.random() * 0x7fffffff);

/** A stable index into a list of `length`, fixed for this launch. */
export function indexForLaunch(length: number): number {
  if (length <= 0) return 0;
  return LAUNCH_SEED % length;
}

/** The entry this launch should show, or undefined for an empty list. */
export function pickForLaunch<T>(list: readonly T[]): T | undefined {
  return list[indexForLaunch(list.length)];
}
