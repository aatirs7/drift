import { useEffect, useState } from 'react';

import type { DateString } from '@/data/types';
import { fetchWeather, isApiConfigured } from './api';

/**
 * Forecast for the selected day on Trip Detail.
 *
 * Weather is decoration with a strict rule attached: it never shows a
 * placeholder, never blocks anything, never surfaces an error, and never
 * appears on Home. A day it knows nothing about renders nothing at all, which
 * is why every failure here resolves to an empty map rather than a thrown
 * error or a dash.
 *
 * Celsius comes off the wire and is converted for display only.
 */

/**
 * Regions that read Fahrenheit.
 *
 * The United States, plus the two other countries that never adopted Celsius,
 * plus the US territories that follow it. Everywhere else is Celsius.
 */
const FAHRENHEIT_REGIONS = ['US', 'LR', 'MM', 'PR', 'GU', 'VI', 'AS', 'MP'];

/**
 * Whether to show Fahrenheit, from the device's own locale.
 *
 * There is deliberately no unit setting. A traveller's preferred unit is a
 * property of where they are from, which the locale already knows, and a
 * settings row for it would be a row almost nobody ever opens.
 */
export function usesFahrenheit(): boolean {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    // Region is the subtag after the language, for example the US in en-US.
    const region = locale.split('-').find((part) => /^[A-Z]{2}$/.test(part));
    return region ? FAHRENHEIT_REGIONS.includes(region) : false;
  } catch {
    return false;
  }
}

/** "12°" or "54°". Number and degree sign, no unit letter, no decimal. */
export function formatTemperature(tempC: number): string {
  const value = usesFahrenheit() ? tempC * 1.8 + 32 : tempC;
  return `${Math.round(value)}°`;
}

/** Date to Celsius, for the days the forecast covers. */
export type Forecast = Record<DateString, number>;

/**
 * The trip's forecast, fetched once per trip.
 *
 * Not refetched on focus or on an interval. The server caches for six hours,
 * so a fresher request would mostly return the same numbers, and a temperature
 * that changes while being looked at is worse than one that is an hour old.
 */
export function useWeather(tripId: string): Forecast {
  const [forecast, setForecast] = useState<Forecast>({});

  useEffect(() => {
    if (!isApiConfigured()) return;

    let live = true;
    setForecast({});

    void fetchWeather(tripId)
      .then(({ days }) => {
        if (!live) return;
        const next: Forecast = {};
        for (const day of days) next[day.date] = day.tempC;
        setForecast(next);
      })
      .catch(() => {
        // Offline, or the provider is down. Both render nothing, which is the
        // rule. Nothing is logged because nothing went wrong.
        if (live) setForecast({});
      });

    return () => {
      live = false;
    };
  }, [tripId]);

  return forecast;
}
