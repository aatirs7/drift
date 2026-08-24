/**
 * Daily forecast from Open-Meteo.
 *
 * Free, keyless, no attribution requirement, and it forecasts about 16 days
 * out. Drift only ever asks for 10 (see FORECAST_DAYS), because the further
 * half of that range is not worth showing a traveller as fact.
 *
 * Celsius throughout. Fahrenheit is a display concern, converted on the device
 * from its own locale, and a stored unit would be a second source of truth.
 */

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

/** How far ahead a forecast is worth showing. */
export const FORECAST_DAYS = 10;

export type DayForecast = {
  date: string;
  tempC: number;
  /** WMO weather interpretation code. */
  code: number;
};

type ForecastResponse = {
  daily?: {
    time?: string[];
    temperature_2m_max?: Array<number | null>;
    weather_code?: Array<number | null>;
  };
};

/**
 * Today where the trip is, as YYYY-MM-DD.
 *
 * The window has to be anchored to the destination's own day, not the server's.
 * A trip in Tokyo is already on tomorrow while a UTC server still says today,
 * and anchoring to the server would drop a day off the front of the forecast.
 *
 * This is a scheduling style calculation, not a displayed time, so it is a
 * legitimate use of the zone. See THE TIMEZONE RULE in src/db/schema.ts.
 */
export function todayIn(timezone: string | null): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone ?? 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    // An unknown zone is possible if upstream ever returns something Node does
    // not carry. UTC is a fine approximation for picking a 10 day window.
    return new Date().toISOString().slice(0, 10);
  }
}

/** YYYY-MM-DD, `days` after `date`. Plain string arithmetic via UTC. */
export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/**
 * The forecast for a coordinate over a date range.
 *
 * Returns an empty array rather than throwing on any failure. Weather is
 * decoration: it never blocks a screen and never shows an error.
 */
export async function fetchForecast(
  latitude: number,
  longitude: number,
  timezone: string | null,
  startDate: string,
  endDate: string
): Promise<DayForecast[]> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    daily: 'temperature_2m_max,weather_code',
    // Asking in the destination's zone is what makes the returned dates line
    // up with the trip's own days rather than being offset by one.
    timezone: timezone ?? 'auto',
    start_date: startDate,
    end_date: endDate,
  });

  try {
    const response = await fetch(`${ENDPOINT}?${params}`, { cache: 'no-store' });
    if (!response.ok) return [];

    const payload = (await response.json()) as ForecastResponse;
    const dates = payload.daily?.time ?? [];
    const temps = payload.daily?.temperature_2m_max ?? [];
    const codes = payload.daily?.weather_code ?? [];

    const out: DayForecast[] = [];
    dates.forEach((date, i) => {
      const tempC = temps[i];
      const code = codes[i];
      // A null reading is a gap in the data, not a zero.
      if (typeof tempC !== 'number' || typeof code !== 'number') return;
      out.push({ date, tempC, code });
    });
    return out;
  } catch {
    return [];
  }
}
