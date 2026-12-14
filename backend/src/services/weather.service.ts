import prisma from '../config/database';
import { AppError } from '../errors/errors';
import { WeatherDataInput } from '../types/weather.types';
import config from '../config';
import axios, { AxiosRequestConfig } from 'axios';
import { verifyTripAccess } from '../services/_shared/tripAccess';
import { convertDecimals } from '../services/_shared/decimalConversion';
import { isAxiosError } from '../types/prisma-helpers';
import { decryptSecret } from '../security/encryption';
import { getUserIntegrations } from './_shared/userSettings';

interface OpenWeatherResponse {
  /** IANA zone of the coordinates, e.g. "Asia/Tokyo". */
  timezone?: string;
  /** Seconds the place is ahead of UTC right now. */
  timezone_offset?: number;
  daily: {
    dt: number;
    sunrise: number; // Unix timestamp for sunrise
    sunset: number; // Unix timestamp for sunset
    temp: {
      day: number;
      min: number;
      max: number;
    };
    weather: {
      description: string;
      main: string;
    }[];
    pop: number; // Probability of precipitation (0-1)
    humidity: number;
    wind_speed: number;
    rain?: number | { '1h'?: number }; // Rain volume in mm (can be number or nested object)
    snow?: number | { '1h'?: number }; // Snow volume in mm (can be number or nested object)
  }[];
}

interface OpenWeatherHistoricalResponse {
  data: {
    dt: number;
    temp: number;
    humidity: number;
    wind_speed: number;
    weather: {
      description: string;
      main: string;
    }[];
    rain?: {
      '1h'?: number; // Rain volume for last hour, mm
    };
    snow?: {
      '1h'?: number; // Snow volume for last hour, mm
    };
  }[];
}

interface OpenMeteoArchiveResponse {
  daily?: {
    weather_code?: (number | null)[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    precipitation_sum?: (number | null)[];
    wind_speed_10m_max?: (number | null)[];
    relative_humidity_2m_mean?: (number | null)[];
    sunrise?: (number | null)[];
    sunset?: (number | null)[];
  };
}

/**
 * WMO weather codes (what Open-Meteo reports) as the short lowercase descriptions OpenWeatherMap
 * uses, so both sources read the same and the frontend's `getWeatherIcon` keywords match.
 */
const WMO_CONDITIONS: Readonly<Record<number, string>> = {
  0: 'clear sky',
  1: 'mainly clear',
  2: 'partly cloudy',
  3: 'overcast',
  45: 'fog',
  48: 'freezing fog',
  51: 'light drizzle',
  53: 'drizzle',
  55: 'heavy drizzle',
  56: 'freezing drizzle',
  57: 'freezing drizzle',
  61: 'light rain',
  63: 'rain',
  65: 'heavy rain',
  66: 'freezing rain',
  67: 'freezing rain',
  71: 'light snow',
  73: 'snow',
  75: 'heavy snow',
  77: 'snow',
  80: 'light rain showers',
  81: 'rain showers',
  82: 'heavy rain showers',
  85: 'light snow',
  86: 'heavy snow',
  95: 'thunderstorm',
  96: 'thunderstorm with hail',
  99: 'thunderstorm with hail',
};

const OPEN_METEO_ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';

const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD of a UTC instant. */
function utcDateString(date: Date): string {
  return date.toISOString().split('T')[0];
}

/** Whole days since the epoch for a YYYY-MM-DD string. */
function dayNumber(dateString: string): number {
  return Math.floor(Date.parse(`${dateString}T00:00:00Z`) / DAY_MS);
}

/**
 * The calendar date (YYYY-MM-DD) a forecast entry covers at the place: its `dt` shifted by the
 * response's UTC offset (or, without one, rendered in its IANA zone). Falls back to UTC only when
 * the response says nothing about the place.
 */
function forecastEntryDate(dt: number, response: PlaceZone): string {
  return dateInPlaceZone(dt, response) ?? utcDateString(new Date(dt * 1000));
}

/** What a weather response says about the place's zone. */
interface PlaceZone {
  /** IANA zone of the coordinates, e.g. "Asia/Tokyo". */
  timezone?: string;
  /** Seconds the place is ahead of UTC right now. */
  timezone_offset?: number;
}

/** What a fetch returns: the weather plus the zone the response gave (never written to the database). */
type FetchedWeather = WeatherDataInput & { placeZone?: PlaceZone };

/** The calendar date (YYYY-MM-DD) of a Unix time in the place's zone, or null when the response gave no usable zone. */
function dateInPlaceZone(unixSeconds: number, zone: PlaceZone): string | null {
  if (typeof zone.timezone_offset === 'number') {
    return utcDateString(new Date((unixSeconds + zone.timezone_offset) * 1000));
  }
  if (zone.timezone) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: zone.timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(unixSeconds * 1000));
    } catch {
      // Unknown zone name: no usable zone.
    }
  }
  return null;
}

/**
 * True when a sunrise/sunset instant belongs to the target calendar day at the place. With the zone
 * from the weather response that is exact. Without one, mean solar time (longitude / 15 hours)
 * gives the local date, which is a day off where the zone is far from the longitude (Samoa, Tonga,
 * the Line Islands) and cannot be loosened by longitude alone.
 */
function sunTimeIsOnDate(
  instant: Date | null | undefined,
  lon: number,
  dateString: string,
  zone?: PlaceZone
): boolean {
  if (!instant) return false;
  const zoned = zone ? dateInPlaceZone(instant.getTime() / 1000, zone) : null;
  if (zoned !== null) return zoned === dateString;
  const solar = new Date(instant.getTime() + (lon / 15) * 60 * 60 * 1000);
  return utcDateString(solar) === dateString;
}

/**
 * Simple concurrency limiter - processes promises with max concurrent limit.
 * Avoids unbounded parallel API calls that can trigger rate limiting.
 */
async function mapWithConcurrency<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
  concurrency: number
): Promise<R[]> {
  const results: R[] = [];
  const executing: Set<Promise<void>> = new Set();

  for (let i = 0; i < items.length; i++) {
    const promise = fn(items[i]).then(result => {
      results[i] = result;
    });
    const wrapped = promise.finally(() => { executing.delete(wrapped); });
    executing.add(wrapped);

    if (executing.size >= concurrency) {
      await Promise.race(executing);
    }
  }

  await Promise.all(executing);
  return results;
}

class WeatherService {
  private readonly API_KEY = config.openWeatherMap.apiKey;
  private readonly CACHE_HOURS = 6;
  /** When a finished day's refresh last found nothing, so empty archive answers aren't re-asked on every request. */
  private readonly emptyPastRefreshAt = new Map<string, number>();

  /**
   * Get weather data for a trip's date range
   * Uses per-day location selection to support trips spanning multiple regions
   */
  async getWeatherForTrip(tripId: number, userId: number) {
    // Verify user owns the trip
    await verifyTripAccess(userId, tripId);

    // Get user's API key
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!trip) {
      throw new AppError("We couldn't find that trip.", 404);
    }

    // Check if trip has dates
    if (!trip.startDate || !trip.endDate) {
      return []; // No dates, no weather
    }

    // Get API key (user's key or system key)
    const apiKey = decryptSecret((await getUserIntegrations(trip.userId)).weatherApiKey) || this.API_KEY;

    // Generate array of dates in the trip range. Forecasts need an OpenWeatherMap key; days that
    // are already over come from Open-Meteo, which needs none, so without a key only those are kept.
    const allDates = this.getDateRange(trip.startDate, trip.endDate);
    const dates = apiKey ? allDates : allDates.filter((date) => this.isPastDate(date));

    if (dates.length === 0) {
      if (!apiKey) console.warn("Weather isn't set up. Add an OpenWeatherMap API key in Settings.");
      return [];
    }

    // Fetch or retrieve weather for each date
    // Each day gets its own coordinates based on locations/activities/lodging for that day
    let weatherData: (Awaited<ReturnType<typeof this.getWeatherForDate>> | null)[];
    try {
      weatherData = await mapWithConcurrency(
        dates,
        async (date) => {
          // Get coordinates for this specific day
          const coordinates = await this.getTripCoordinates(tripId, date);
          const dateString = date.toISOString().split('T')[0];

          if (!coordinates) {
            console.warn(`No coordinates available for ${dateString}`);
            return null;
          }

          if (process.env.NODE_ENV === 'development') {
            console.log(`[Weather] ${dateString}: Using location "${coordinates.locationName || 'Unknown'}" (lat: ${coordinates.lat.toFixed(4)}, lon: ${coordinates.lon.toFixed(4)})`);
          }

          return this.getWeatherForDate(tripId, coordinates, date, apiKey || null);
        },
        5 // Max 5 concurrent API requests to avoid rate limiting
      );
    } catch (error) {
      console.error(`Failed to fetch weather data for trip ${tripId}:`, error);
      throw new Error('Failed to fetch weather data for trip: ' + (error as Error).message);
    }

    return convertDecimals(weatherData.filter((w) => w !== null));
  }

  /**
   * Get weather for a specific date, using cache when appropriate
   */
  private async getWeatherForDate(
    tripId: number,
    coordinates: { lat: number; lon: number; locationId?: number; locationName?: string },
    date: Date,
    apiKey: string | null
  ) {
    const dateString = date.toISOString().split('T')[0];

    // Check if we have cached weather data (include location for name)
    const cached = await prisma.weatherData.findFirst({
      where: {
        tripId,
        date: new Date(dateString),
      },
      include: {
        location: {
          select: { name: true },
        },
      },
    });

    // Determine if we should use the cache. An entry exists only after a refresh found nothing, or
    // failed for a day that is over, so honouring it for any date never suppresses a fresh forecast.
    const emptyKey = `${tripId}:${dateString}`;
    const lastEmpty = this.emptyPastRefreshAt.get(emptyKey);
    const retryTooSoon =
      lastEmpty !== undefined && Date.now() - lastEmpty < this.CACHE_HOURS * 60 * 60 * 1000;

    if (cached && (!this.shouldRefreshWeather(cached, date) || retryTooSoon)) {
      // Return with locationName added
      return {
        ...cached,
        locationName: cached.location?.name || coordinates.locationName || null,
      };
    }

    // Fetch fresh weather data from API
    try {
      const fetched = await this.fetchWeatherFromAPI(
        coordinates.lat,
        coordinates.lon,
        date,
        apiKey,
        Boolean(cached)
      );

      // If API returned null (e.g., historical data unavailable), return cached or null
      if (!fetched) {
        console.warn(`Weather data not available for date ${dateString}`);
        if (cached) {
          this.emptyPastRefreshAt.set(emptyKey, Date.now());
          return {
            ...cached,
            locationName: cached.location?.name || coordinates.locationName || null,
          };
        }
        return null;
      }
      this.emptyPastRefreshAt.delete(emptyKey);
      // The zone is only for the sun time check below; the database write names its fields.
      const { placeZone, ...weatherData } = fetched;

      // A refresh without sun times (no forecast entry for the day, or the archive fallback) must not
      // erase stored ones, but only keep those that fall on this day at this place.
      if (cached) {
        const sameLocation = (cached.locationId ?? null) === (coordinates.locationId ?? null);
        const keepStored = (stored: Date | null | undefined) =>
          sameLocation && sunTimeIsOnDate(stored, coordinates.lon, dateString, placeZone) ? stored : null;
        if (!weatherData.sunrise) {
          const kept = keepStored(cached.sunrise);
          weatherData.sunrise = kept ? kept.toISOString() : null;
        }
        if (!weatherData.sunset) {
          const kept = keepStored(cached.sunset);
          weatherData.sunset = kept ? kept.toISOString() : null;
        }
      }

      // Save to database
      if (cached) {
        // Update existing record (also update locationId if changed)
        const updated = await prisma.weatherData.update({
          where: { id: cached.id },
          data: {
            temperatureHigh: weatherData.temperatureHigh,
            temperatureLow: weatherData.temperatureLow,
            conditions: weatherData.conditions,
            precipitation: weatherData.precipitation,
            humidity: weatherData.humidity,
            windSpeed: weatherData.windSpeed,
            sunrise: weatherData.sunrise ? new Date(weatherData.sunrise) : null,
            sunset: weatherData.sunset ? new Date(weatherData.sunset) : null,
            locationId: coordinates.locationId || null,
            fetchedAt: new Date(),
          },
          include: {
            location: {
              select: { name: true },
            },
          },
        });
        return {
          ...updated,
          locationName: updated.location?.name || coordinates.locationName || null,
        };
      } else {
        // Upsert rather than create: the cache check above is a read, so two
        // concurrent requests for the same trip/day could both miss it and both
        // insert. `@@unique([tripId, date])` plus upsert makes that race a
        // no-op update instead of a duplicate row (or a constraint violation).
        const weatherRow = {
          temperatureHigh: weatherData.temperatureHigh,
          temperatureLow: weatherData.temperatureLow,
          conditions: weatherData.conditions,
          precipitation: weatherData.precipitation,
          humidity: weatherData.humidity,
          windSpeed: weatherData.windSpeed,
          sunrise: weatherData.sunrise ? new Date(weatherData.sunrise) : null,
          sunset: weatherData.sunset ? new Date(weatherData.sunset) : null,
          locationId: coordinates.locationId || null,
          fetchedAt: new Date(),
        };

        const created = await prisma.weatherData.upsert({
          where: {
            tripId_date: {
              tripId,
              date: new Date(dateString),
            },
          },
          create: {
            tripId,
            date: new Date(dateString),
            ...weatherRow,
          },
          update: weatherRow,
          include: {
            location: {
              select: { name: true },
            },
          },
        });
        return {
          ...created,
          locationName: created.location?.name || coordinates.locationName || null,
        };
      }
    } catch (error) {
      console.error('Failed to fetch weather from API:', error);
      // Return cached data if available, even if stale
      if (cached) {
        // Only a day that is over is throttled after an error: a failed forecast is retried next time.
        if (this.isPastDate(date)) this.emptyPastRefreshAt.set(emptyKey, Date.now());
        return {
          ...cached,
          locationName: cached.location?.name || coordinates.locationName || null,
        };
      }
      return null;
    }
  }

  /**
   * Fetch a day's weather.
   *
   * - Today and the future: OpenWeatherMap One Call API 3.0, /data/3.0/onecall (8-day daily
   *   forecast). It needs a key with the One Call subscription (1,000 free calls a day). When the
   *   forecast starts after the target date (it is still that date in UTC but already the next day
   *   at the place) the day is over there, and is handled like a past day.
   * - Past days: Open-Meteo's archive first (no key, real daily highs and lows). If it has nothing and
   *   there is a key, OpenWeatherMap's /data/3.0/onecall/timemachine, but only without a cached
   *   row: timemachine returns a single record for one timestamp, so its high and low are the same
   *   number and must not overwrite a cached row (a real forecast).
   *
   * Returns null when no source has the day; the caller then keeps any cached row.
   *
   * @param hasCached - whether a stored row exists for the day
   */
  private async fetchWeatherFromAPI(
    lat: number,
    lon: number,
    targetDate: Date,
    apiKey: string | null,
    hasCached: boolean
  ): Promise<FetchedWeather | null> {
    // A day is past once its calendar date is before today's (UTC, like the noon-UTC trip days).
    const targetDay = utcDateString(targetDate);
    if (targetDay >= utcDateString(new Date())) {
      // Today and the future: forecasts need a key
      if (!apiKey) return null;
      const forecast = await this.fetchForecastWeather(lat, lon, targetDate, apiKey);
      if (forecast) return forecast;
      // The forecast starts after the target date: the day is already over at the place.
    }

    const archived = await this.fetchOpenMeteoHistoricalWeather(lat, lon, targetDate);
    if (archived) return archived;
    // Open-Meteo's archive runs a few days behind. OpenWeatherMap's timemachine can cover the gap,
    // but only when there is nothing cached to protect.
    if (hasCached) return null;
    return apiKey ? await this.fetchHistoricalWeather(lat, lon, targetDate, apiKey) : null;
  }

  /**
   * Fetch forecast weather from One Call API 3.0
   */
  private async fetchForecastWeather(
    lat: number,
    lon: number,
    targetDate: Date,
    apiKey: string
  ): Promise<FetchedWeather | null> {
    const url = 'https://api.openweathermap.org/data/3.0/onecall';

    try {
      const response = await this.fetchWithRetry(url, {
        params: {
          lat,
          lon,
          exclude: 'current,minutely,hourly,alerts',
          units: 'imperial', // Default to Fahrenheit, can be made configurable
          appid: apiKey,
        },
      });

      const data = response as OpenWeatherResponse;

      if (!data.daily || data.daily.length === 0) {
        throw new AppError("There's no weather data for that date.", 404);
      }

      // Pick the entry by its calendar date at the place, not by position: the first entry is the
      // place's current day, which can be a different date from the target's.
      const targetNumber = dayNumber(utcDateString(targetDate));
      // Before the first entry the day is over at the place: the later day's weather is not its own.
      if (targetNumber < dayNumber(forecastEntryDate(data.daily[0].dt, data))) return null;
      let dayIndex = 0;
      let bestGap = Infinity;
      data.daily.forEach((entry, index) => {
        const gap = Math.abs(dayNumber(forecastEntryDate(entry.dt, data)) - targetNumber);
        if (gap < bestGap) {
          bestGap = gap;
          dayIndex = index;
        }
      });
      const dayData = data.daily[dayIndex];
      // Beyond the forecast the last entry stands in for temperature and
      // conditions, but its sun times belong to another day and are never stored.
      const isTargetDay = bestGap === 0;

      // Debug: log what the API returns including temperature data
      if (process.env.NODE_ENV === 'development') {
        console.log(`Weather API response for day ${dayIndex}:`, {
          date: targetDate.toISOString().split('T')[0],
          conditions: dayData.weather[0]?.description,
          temp: {
            max: dayData.temp.max,
            min: dayData.temp.min,
            day: dayData.temp.day,
          },
          pop: dayData.pop,
          rain: dayData.rain,
          snow: dayData.snow,
          hasRainField: 'rain' in dayData,
          hasSnowField: 'snow' in dayData,
        });
      }

      // Calculate total precipitation (rain + snow) in mm
      // Note: rain/snow fields are only present when there's measurable precipitation
      // The API returns these as numbers (daily totals) for One Call API 3.0
      const getRainAmount = (rain: number | { '1h'?: number } | undefined): number => {
        if (rain === undefined) return 0;
        if (typeof rain === 'number') return rain;
        return rain['1h'] || 0;
      };
      const getSnowAmount = (snow: number | { '1h'?: number } | undefined): number => {
        if (snow === undefined) return 0;
        if (typeof snow === 'number') return snow;
        return snow['1h'] || 0;
      };
      const rainAmount = getRainAmount(dayData.rain);
      const snowAmount = getSnowAmount(dayData.snow);
      const totalPrecipitation = rainAmount + snowAmount;

      // Convert Unix timestamps to ISO datetime strings for sunrise/sunset
      const sunriseDate = isTargetDay && dayData.sunrise ? new Date(dayData.sunrise * 1000).toISOString() : null;
      const sunsetDate = isTargetDay && dayData.sunset ? new Date(dayData.sunset * 1000).toISOString() : null;

      return {
        tripId: 0, // Will be set by caller
        date: targetDate.toISOString().split('T')[0],
        temperatureHigh: Math.round(dayData.temp.max),
        temperatureLow: Math.round(dayData.temp.min),
        conditions: dayData.weather[0]?.description || null,
        precipitation: totalPrecipitation > 0 ? Math.round(totalPrecipitation * 10) / 10 : null, // mm, rounded to 1 decimal
        humidity: dayData.humidity,
        windSpeed: Math.round(dayData.wind_speed * 10) / 10, // Round to 1 decimal
        sunrise: sunriseDate,
        sunset: sunsetDate,
        placeZone: { timezone: data.timezone, timezone_offset: data.timezone_offset },
      };
    } catch (error: unknown) {
      if (isAxiosError(error) && error.response?.status === 401) {
        throw new AppError("OpenWeatherMap didn't accept that API key. Check it and try again.", 500);
      }
      throw error;
    }
  }

  /**
   * A past day's weather from Open-Meteo's archive (https://open-meteo.com/en/docs/historical-weather-api).
   * No key. Only the coordinates and the date are sent. Highs and lows are the real daily extremes
   * for the place's own calendar day (`timezone=auto`), in Fahrenheit and mph like the rest of the
   * stored weather.
   *
   * Returns null when the archive has no temperatures for the day (it runs a few days behind) or
   * the request fails, so the caller can try another source.
   */
  private async fetchOpenMeteoHistoricalWeather(
    lat: number,
    lon: number,
    targetDate: Date
  ): Promise<WeatherDataInput | null> {
    const dateString = targetDate.toISOString().split('T')[0];
    try {
      const response = await axios.get<OpenMeteoArchiveResponse>(OPEN_METEO_ARCHIVE_URL, {
        timeout: 10000,
        params: {
          latitude: lat,
          longitude: lon,
          start_date: dateString,
          end_date: dateString,
          daily:
            'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,relative_humidity_2m_mean,sunrise,sunset',
          temperature_unit: 'fahrenheit',
          wind_speed_unit: 'mph',
          timezone: 'auto',
          timeformat: 'unixtime',
        },
      });

      const daily = response.data?.daily;
      const high = daily?.temperature_2m_max?.[0] ?? null;
      const low = daily?.temperature_2m_min?.[0] ?? null;
      if (high === null || low === null) return null;

      const code = daily?.weather_code?.[0] ?? null;
      const precipitation = daily?.precipitation_sum?.[0] ?? null;
      const humidity = daily?.relative_humidity_2m_mean?.[0] ?? null;
      const windSpeed = daily?.wind_speed_10m_max?.[0] ?? null;
      const sunrise = daily?.sunrise?.[0] ?? null;
      const sunset = daily?.sunset?.[0] ?? null;

      return {
        tripId: 0, // Will be set by caller
        date: dateString,
        temperatureHigh: Math.round(high),
        temperatureLow: Math.round(low),
        conditions: code !== null ? (WMO_CONDITIONS[code] ?? null) : null,
        precipitation: precipitation !== null && precipitation > 0 ? Math.round(precipitation * 10) / 10 : null,
        humidity: humidity !== null ? Math.round(humidity) : null,
        windSpeed: windSpeed !== null ? Math.round(windSpeed * 10) / 10 : null,
        sunrise: sunrise ? new Date(sunrise * 1000).toISOString() : null,
        sunset: sunset ? new Date(sunset * 1000).toISOString() : null,
      };
    } catch (error) {
      console.warn(`Open-Meteo had no weather for ${dateString}:`, (error as Error).message);
      return null;
    }
  }

  /**
   * Fetch historical weather data from OpenWeatherMap Timemachine API
   * This uses the One Call API 3.0 Timemachine endpoint, which returns one record for the requested
   * timestamp, not the day's hourly data, so the high and low it gives are the same reading.
   *
   * Note: Returns null gracefully if historical data is unavailable (403 error for paid subscription)
   */
  private async fetchHistoricalWeather(
    lat: number,
    lon: number,
    targetDate: Date,
    apiKey: string
  ): Promise<WeatherDataInput | null> {
    // Convert date to Unix timestamp (seconds)
    const timestamp = Math.floor(targetDate.getTime() / 1000);
    const url = 'https://api.openweathermap.org/data/3.0/onecall/timemachine';

    try {
      const response = await this.fetchWithRetry(url, {
        params: {
          lat,
          lon,
          dt: timestamp,
          units: 'imperial',
          appid: apiKey,
        },
      });

      const data = response as OpenWeatherHistoricalResponse;

      if (!data.data || data.data.length === 0) {
        throw new AppError("There's no historical weather for that date.", 404);
      }

      // The API returns a single record for the requested timestamp (normally one entry), so these
      // aggregates are that one reading; they are only a rough stand-in when nothing better exists.
      const hourlyData = data.data;
      const temps = hourlyData.map(h => h.temp);
      const humidities = hourlyData.map(h => h.humidity);
      const windSpeeds = hourlyData.map(h => h.wind_speed);

      // Calculate total precipitation from hourly rain/snow data
      // Sum up all hourly precipitation amounts
      let totalPrecipitation = 0;
      for (const h of hourlyData) {
        if (h.rain?.['1h']) {
          totalPrecipitation += h.rain['1h'];
        }
        if (h.snow?.['1h']) {
          totalPrecipitation += h.snow['1h'];
        }
      }

      // Debug: log historical precipitation calculation
      if (process.env.NODE_ENV === 'development') {
        console.log(`Historical weather for ${targetDate.toISOString().split('T')[0]}:`, {
          hourlyRecords: hourlyData.length,
          recordsWithRain: hourlyData.filter(h => h.rain?.['1h']).length,
          recordsWithSnow: hourlyData.filter(h => h.snow?.['1h']).length,
          totalPrecipitation,
        });
      }

      // Get the most common weather condition
      const weatherDescriptions = hourlyData
        .map(h => h.weather[0]?.description)
        .filter(Boolean);
      const mostCommonCondition = this.getMostFrequent(weatherDescriptions) || null;

      return {
        tripId: 0, // Will be set by caller
        date: targetDate.toISOString().split('T')[0],
        temperatureHigh: Math.round(Math.max(...temps)),
        temperatureLow: Math.round(Math.min(...temps)),
        conditions: mostCommonCondition,
        precipitation: totalPrecipitation > 0 ? Math.round(totalPrecipitation * 10) / 10 : null,
        humidity: Math.round(humidities.reduce((a, b) => a + b, 0) / humidities.length),
        windSpeed: Math.round((windSpeeds.reduce((a, b) => a + b, 0) / windSpeeds.length) * 10) / 10,
      };
    } catch (error: unknown) {
      if (isAxiosError(error)) {
        if (error.response?.status === 401) {
          throw new AppError("OpenWeatherMap didn't accept that API key. Check it and try again.", 500);
        }
        if (error.response?.status === 403) {
          // Historical data requires paid subscription - log and return null gracefully
          console.warn(`Historical weather data not available (requires paid OpenWeatherMap subscription) for date: ${targetDate.toISOString().split('T')[0]}`);
          return null;
        }
      }
      throw error;
    }
  }

  /**
   * Helper to find most frequent element in array
   */
  private getMostFrequent(arr: string[]): string | null {
    if (arr.length === 0) return null;

    const frequency: Record<string, number> = {};
    let maxFreq = 0;
    let mostFrequent = arr[0];

    for (const item of arr) {
      frequency[item] = (frequency[item] || 0) + 1;
      if (frequency[item] > maxFreq) {
        maxFreq = frequency[item];
        mostFrequent = item;
      }
    }

    return mostFrequent;
  }

  /**
   * Fetch with retry logic for rate limiting
   */
  private async fetchWithRetry(
    url: string,
    requestConfig: AxiosRequestConfig,
    retries = 3
  ): Promise<OpenWeatherResponse | OpenWeatherHistoricalResponse> {
    try {
      const response = await axios.get(url, requestConfig);
      return response.data as OpenWeatherResponse | OpenWeatherHistoricalResponse;
    } catch (error: unknown) {
      if (isAxiosError(error) && error.response?.status === 429 && retries > 0) {
        // Rate limited, wait and retry
        await new Promise((resolve) => setTimeout(resolve, 2000));
        return this.fetchWithRetry(url, requestConfig, retries - 1);
      }
      throw error;
    }
  }

  /** True for a trip day (noon UTC, from `getDateRange`) that is already over. */
  private isPastDate(date: Date): boolean {
    return date.getTime() < Date.now() - 12 * 60 * 60 * 1000;
  }

  /**
   * Determine if cached weather data should be refreshed.
   *
   * A day that is over keeps its row, except one fetched before the day ended anywhere (a forecast
   * or partial-day answer): that is refreshed from the archive, at most every CACHE_HOURS.
   */
  private shouldRefreshWeather(
    weatherData: { date: Date; fetchedAt: Date },
    targetDate: Date
  ): boolean {
    const hoursSinceFetch =
      (Date.now() - weatherData.fetchedAt.getTime()) / (1000 * 60 * 60);

    if (this.isPastDate(targetDate)) {
      // Local midnight at UTC-12 is 12:00 UTC the next day: after that the day is over everywhere.
      const dayOverEverywhere = (dayNumber(utcDateString(targetDate)) + 1) * DAY_MS + 12 * 60 * 60 * 1000;
      return weatherData.fetchedAt.getTime() < dayOverEverywhere && hoursSinceFetch > this.CACHE_HOURS;
    }

    // Today and future dates refresh after CACHE_HOURS
    return hoursSinceFetch > this.CACHE_HOURS;
  }

  /**
   * Get coordinates for a trip on a specific date using fallback strategy
   *
   * Priority for selecting location on a given day:
   * 1. First location visited on that day (by visitDatetime)
   * 2. First activity's location on that day (by startTime)
   * 3. Lodging location where user is staying that day (by check-in/check-out range)
   * 4. First location in the entire trip (fallback for days without specific locations)
   *
   * This enables accurate weather for multi-region trips (e.g., Paris → Rome → Barcelona)
   */
  private async getTripCoordinates(
    tripId: number,
    date?: Date
  ): Promise<{ lat: number; lon: number; locationId?: number; locationName?: string } | null> {
    // If no date provided, use trip-wide fallback (backwards compatibility)
    if (!date) {
      return this.getTripWideFallbackCoordinates(tripId);
    }

    // Normalize date to start of day for comparison
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    // 1. Try to get first location visited on this specific day
    const location = await prisma.location.findFirst({
      where: {
        tripId,
        latitude: { not: null },
        longitude: { not: null },
        visitDatetime: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      orderBy: { visitDatetime: 'asc' },
    });

    if (location?.latitude && location?.longitude) {
      return {
        lat: parseFloat(location.latitude.toString()),
        lon: parseFloat(location.longitude.toString()),
        locationId: location.id,
        locationName: location.name,
      };
    }

    // 2. Fallback: check activities on this day with locations
    const activity = await prisma.activity.findFirst({
      where: {
        tripId,
        startTime: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      orderBy: { startTime: 'asc' },
    });

    // The activity's place is its locationId FK
    if (activity) {
      if (activity.locationId) {
        const linkedLocation = await prisma.location.findUnique({
          where: { id: activity.locationId },
        });
        if (linkedLocation?.latitude && linkedLocation?.longitude) {
          return {
            lat: parseFloat(linkedLocation.latitude.toString()),
            lon: parseFloat(linkedLocation.longitude.toString()),
            locationId: linkedLocation.id,
            locationName: linkedLocation.name,
          };
        }
      }
    }

    // 3. Fallback: check lodging where user is staying on this day
    // Lodging overlaps with target day if:
    // - Check-in is before or during target day (checkInDate <= end of day)
    // - Check-out is during or after target day (checkOutDate >= start of day)
    const lodging = await prisma.lodging.findFirst({
      where: {
        tripId,
        checkInDate: { lte: endOfDay },
        checkOutDate: { gte: startOfDay },
      },
      orderBy: { checkInDate: 'asc' },
    });

    // The lodging's place is its locationId FK
    if (lodging) {
      if (lodging.locationId) {
        const linkedLocation = await prisma.location.findUnique({
          where: { id: lodging.locationId },
        });
        if (linkedLocation?.latitude && linkedLocation?.longitude) {
          return {
            lat: parseFloat(linkedLocation.latitude.toString()),
            lon: parseFloat(linkedLocation.longitude.toString()),
            locationId: linkedLocation.id,
            locationName: linkedLocation.name,
          };
        }
      }
    }

    // 4. Final fallback: use first location in entire trip
    return this.getTripWideFallbackCoordinates(tripId);
  }

  /**
   * Get trip-wide fallback coordinates (first location/activity/lodging in entire trip)
   */
  private async getTripWideFallbackCoordinates(
    tripId: number
  ): Promise<{ lat: number; lon: number; locationId?: number; locationName?: string } | null> {
    // 1. Try to get first location with coordinates
    const location = await prisma.location.findFirst({
      where: {
        tripId,
        latitude: { not: null },
        longitude: { not: null },
      },
      orderBy: { visitDatetime: 'asc' },
    });

    if (location?.latitude && location?.longitude) {
      return {
        lat: parseFloat(location.latitude.toString()),
        lon: parseFloat(location.longitude.toString()),
        locationId: location.id,
        locationName: location.name,
      };
    }

    // 2. Fallback: check activities with a location
    const activity = await prisma.activity.findFirst({
      where: { tripId },
      orderBy: { startTime: 'asc' },
    });

    if (activity) {
      if (activity.locationId) {
        const linkedLocation = await prisma.location.findUnique({
          where: { id: activity.locationId },
        });
        if (linkedLocation?.latitude && linkedLocation?.longitude) {
          return {
            lat: parseFloat(linkedLocation.latitude.toString()),
            lon: parseFloat(linkedLocation.longitude.toString()),
            locationId: linkedLocation.id,
            locationName: linkedLocation.name,
          };
        }
      }
    }

    // 3. Fallback: check lodging with a location
    const lodging = await prisma.lodging.findFirst({
      where: { tripId },
      orderBy: { checkInDate: 'asc' },
    });

    if (lodging) {
      if (lodging.locationId) {
        const linkedLocation = await prisma.location.findUnique({
          where: { id: lodging.locationId },
        });
        if (linkedLocation?.latitude && linkedLocation?.longitude) {
          return {
            lat: parseFloat(linkedLocation.latitude.toString()),
            lon: parseFloat(linkedLocation.longitude.toString()),
            locationId: linkedLocation.id,
            locationName: linkedLocation.name,
          };
        }
      }
    }

    return null; // No coordinates available
  }

  /**
   * Generate array of dates between start and end (inclusive)
   * Handles date-only values properly to avoid timezone shifts
   */
  private getDateRange(startDate: Date, endDate: Date): Date[] {
    const dates: Date[] = [];

    // Extract year, month, day from the date objects to avoid timezone issues
    // The database stores date-only values (@db.Date), which come back as Date objects at UTC midnight
    // We need to extract the date components and create new Date objects to ensure we get all days
    const getDateOnly = (date: Date) => {
      const str = date.toISOString().split('T')[0]; // "YYYY-MM-DD"
      const [year, month, day] = str.split('-').map(Number);
      return new Date(Date.UTC(year, month - 1, day, 12, 0, 0)); // Use noon UTC to avoid edge cases
    };

    const current = getDateOnly(startDate);
    const end = getDateOnly(endDate);

    while (current <= end) {
      dates.push(new Date(current));
      current.setUTCDate(current.getUTCDate() + 1); // Use UTC methods to avoid DST issues
    }

    return dates;
  }

  /**
   * Force refresh weather for a specific date
   */
  async refreshWeatherForDate(
    tripId: number,
    userId: number,
    dateString: string
  ) {
    // Verify user owns the trip
    await verifyTripAccess(userId, tripId);

    // Get user's API key
    const trip = await prisma.trip.findUnique({
      where: { id: tripId },
    });

    if (!trip) {
      throw new AppError("We couldn't find that trip.", 404);
    }

    // Get API key (user's key or system key)
    const apiKey = decryptSecret((await getUserIntegrations(trip.userId)).weatherApiKey) || this.API_KEY;

    if (!apiKey) {
      throw new AppError("Weather isn't set up. Add an OpenWeatherMap API key in Settings.", 400);
    }

    // Get coordinates for this specific date
    const targetDate = new Date(dateString);
    const coordinates = await this.getTripCoordinates(tripId, targetDate);

    if (!coordinates) {
      throw new AppError('There are no coordinates for that date.', 400);
    }

    // Delete existing weather data to force refresh
    await prisma.weatherData.deleteMany({
      where: {
        tripId,
        date: new Date(dateString),
      },
    });

    // Fetch fresh data
    return convertDecimals(await this.getWeatherForDate(tripId, coordinates, targetDate, apiKey));
  }

  /**
   * Force refresh all weather data for a trip
   * Clears all cached weather and fetches fresh data for all dates
   */
  async refreshAllWeatherForTrip(tripId: number, userId: number) {
    // Verify user owns the trip
    await verifyTripAccess(userId, tripId);

    if (process.env.NODE_ENV === 'development') {
      console.log(`[Weather] Refreshing all weather data for trip ${tripId}`);
    }

    // Delete all cached weather data for this trip
    const deletedCount = await prisma.weatherData.deleteMany({
      where: {
        tripId,
      },
    });

    if (process.env.NODE_ENV === 'development') {
      console.log(`[Weather] Deleted ${deletedCount.count} cached weather records`);
    }

    // Fetch fresh weather data (will use new locations if entities were added)
    return await this.getWeatherForTrip(tripId, userId);
  }
}

export default new WeatherService();
