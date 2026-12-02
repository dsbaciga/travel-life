import type { WeatherData, WeatherDisplay } from '../types/weather';
import type { Transportation } from '../types/transportation';
import { dayKeyForDateOnly } from '../components/timeline/tripDays';
import { getWeatherIcon, formatPrecipitation } from './weatherIcons';

/**
 * Per-day weather keyed by `dayKeyForDateOnly` ("Mon, Mar 1, 2027"). Weather dates are date-only
 * values, so the key never comes from slicing an ISO string. Shared by the Daily view and the
 * Chronicle so both land a forecast on the same day.
 */
export function buildWeatherByDay(
  weather: readonly WeatherData[] | null | undefined
): Record<string, WeatherDisplay> {
  const byDay: Record<string, WeatherDisplay> = {};
  if (!Array.isArray(weather)) return byDay;
  for (const w of weather) {
    if (!w || !w.date) continue;
    const dayKey = dayKeyForDateOnly(
      typeof w.date === 'string' ? w.date : new Date(w.date).toISOString()
    );
    if (!dayKey) continue;
    byDay[dayKey] = {
      date: w.date,
      high: w.temperatureHigh,
      low: w.temperatureLow,
      conditions: w.conditions,
      icon: getWeatherIcon(w.conditions),
      precipitation: w.precipitation,
      humidity: w.humidity,
      windSpeed: w.windSpeed,
      locationName: w.locationName,
      sunrise: w.sunrise,
      sunset: w.sunset,
    };
  }
  return byDay;
}

/**
 * The weather for each Chronicle day. Chronicle days are `YYYY-MM-DD`; `buildWeatherByDay`
 * keys by `dayKeyForDateOnly`'s form, so each day is converted the same way. Days with no
 * forecast are left out.
 */
export function weatherForChronicleDays(
  byDay: Record<string, WeatherDisplay>,
  days: readonly string[]
): Record<string, WeatherDisplay> {
  const result: Record<string, WeatherDisplay> = {};
  for (const day of days) {
    const key = dayKeyForDateOnly(day);
    const entry = key ? byDay[key] : undefined;
    if (entry) result[day] = entry;
  }
  return result;
}

/** True when a day's weather has a temperature to show; a day with none gets no chip. */
export function hasWeatherTemperature(
  weather: WeatherDisplay | null | undefined
): weather is WeatherDisplay {
  return !!weather && (weather.high !== null || weather.low !== null);
}

/**
 * The spoken form of a day's weather: "Clear, high 72°F, low 60°F, 2.0mm (0.08") precipitation".
 * `formatTemp` takes a stored (Fahrenheit) value and returns it in the user's units.
 */
export function weatherSummary(
  weather: WeatherDisplay,
  formatTemp: (value: number) => string
): string {
  const parts: string[] = [];
  if (weather.conditions) parts.push(weather.conditions);
  if (weather.high !== null) parts.push(`high ${formatTemp(weather.high)}`);
  if (weather.low !== null) parts.push(`low ${formatTemp(weather.low)}`);
  if (weather.precipitation !== null && weather.precipitation > 0) {
    parts.push(`${formatPrecipitation(weather.precipitation)} precipitation`);
  }
  return parts.join(', ');
}

const FLIGHT_DONE = new Set(['landed', 'cancelled']);

/**
 * The flight a traveller most needs next: the earliest flight that has not left yet, or one
 * that is in the air. Landed and cancelled flights are skipped.
 */
export function nextUpcomingFlight(
  transportation: readonly Transportation[],
  now: Date
): Transportation | null {
  const nowMs = now.getTime();
  let best: Transportation | null = null;
  let bestMs = Infinity;
  for (const leg of transportation) {
    if (leg.type !== 'flight' || !leg.departureTime) continue;
    const status = leg.flightTracking?.status ?? null;
    if (status && FLIGHT_DONE.has(status)) continue;
    const departs = new Date(leg.departureTime).getTime();
    if (Number.isNaN(departs)) continue;
    const inAir = status === 'active';
    if (departs < nowMs && !inAir) continue;
    if (departs < bestMs) {
      best = leg;
      bestMs = departs;
    }
  }
  return best;
}
