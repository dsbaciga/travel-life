import axios from 'axios';
import prisma from '../config/database';
import config from '../config';
import logger from '../config/logger';
import { cityFromNominatimAddress, deriveCityFromAddress, type NominatimAddressParts } from './_shared/cityFromAddress';

/**
 * Fills `Location.city` for places that have none, so a trip can be browsed by city.
 *
 * Two passes, both safe to repeat and to interrupt:
 *
 * 1. Address text: parse the city out of the saved address (no network, fast).
 * 2. Reverse geocode: for places that still have no city and have coordinates, ask a Nominatim
 *    server which city the point is in. This follows the Nominatim usage policy: at most one
 *    request per second (strictly serial, `MIN_REQUEST_INTERVAL_MS` apart), an identifying but
 *    generic User-Agent, and each place asked about once. `city_looked_up_at` records that a
 *    place was asked, whether or not the answer named a city, so it is never asked again until
 *    its address or coordinates change (a user edit resets it).
 *
 * A network or server error ends the run without marking anything, so the next run retries.
 * A run never overwrites a city that was set in the meantime (`WHERE city IS NULL`).
 * Runs are started from `config/cron.ts` shortly after boot and then every 30 minutes; each run
 * does at most `MAX_LOOKUPS_PER_RUN` lookups, so a big backlog drains over several runs and
 * never blocks startup (the run is not awaited).
 *
 * Configuration: `CITY_BACKFILL_ENABLED` (default on) and `CITY_BACKFILL_URL` (default: the
 * public OpenStreetMap Nominatim, which covers the world; the bundled `NOMINATIM_URL` only
 * holds the regions it was imported with). Both are set by the server admin, not by users.
 */

export const MIN_REQUEST_INTERVAL_MS = 1100;
export const MAX_LOOKUPS_PER_RUN = 600;
const PAGE_SIZE = 200;
const REQUEST_TIMEOUT_MS = 10_000;
const USER_AGENT = 'TravelLife/8 (self-hosted travel journal; city lookup)';

interface ReverseResponse {
  error?: string;
  address?: NominatimAddressParts;
}

export interface CityBackfillResult {
  fromAddress: number;
  fromCoordinates: number;
  noCityFound: number;
  /** True when the run stopped early because the geocoder could not be reached. */
  stoppedOnError: boolean;
}

export interface CityBackfillOptions {
  /** Waits between requests; injectable so tests do not sleep. */
  sleep?: (ms: number) => Promise<void>;
  maxLookups?: number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let running = false;

/** Pass 1: parse the city from the address text of places that have none. */
export async function fillCitiesFromAddresses(): Promise<number> {
  let filled = 0;
  let cursor = 0;
  for (;;) {
    const page = await prisma.location.findMany({
      where: { city: null, address: { not: null }, id: { gt: cursor } },
      select: { id: true, address: true },
      orderBy: { id: 'asc' },
      take: PAGE_SIZE,
    });
    if (page.length === 0) return filled;
    cursor = page[page.length - 1].id;
    for (const location of page) {
      const city = deriveCityFromAddress(location.address);
      if (!city) continue;
      const { count } = await prisma.location.updateMany({
        where: { id: location.id, city: null },
        data: { city },
      });
      filled += count;
    }
  }
}

type Lookup = { kind: 'city'; city: string } | { kind: 'none' } | { kind: 'error' };

async function reverseGeocodeCity(latitude: number, longitude: number): Promise<Lookup> {
  try {
    const response = await axios.get<ReverseResponse>(`${config.cityBackfill.url.replace(/\/+$/, '')}/reverse`, {
      params: { lat: latitude, lon: longitude, format: 'jsonv2', zoom: 10, addressdetails: 1 },
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      timeout: REQUEST_TIMEOUT_MS,
    });
    const city = cityFromNominatimAddress(response.data?.address);
    return city ? { kind: 'city', city } : { kind: 'none' };
  } catch (error) {
    // Nominatim answers 404 or an `error` body for a point it has no data for (open sea).
    if (axios.isAxiosError(error) && error.response?.status === 404) return { kind: 'none' };
    logger.warn(`City lookup failed: ${error instanceof Error ? error.message : String(error)}`);
    return { kind: 'error' };
  }
}

/** Pass 2: reverse geocode places that still have no city, one request at a time. */
export async function fillCitiesFromCoordinates(
  options: CityBackfillOptions = {}
): Promise<Omit<CityBackfillResult, 'fromAddress'>> {
  const sleep = options.sleep ?? defaultSleep;
  const maxLookups = options.maxLookups ?? MAX_LOOKUPS_PER_RUN;
  const result = { fromCoordinates: 0, noCityFound: 0, stoppedOnError: false };
  let lookups = 0;
  let cursor = 0;
  let lastRequestAt = 0;

  while (lookups < maxLookups) {
    const page = await prisma.location.findMany({
      where: {
        city: null,
        cityLookedUpAt: null,
        latitude: { not: null },
        longitude: { not: null },
        id: { gt: cursor },
      },
      select: { id: true, latitude: true, longitude: true },
      orderBy: { id: 'asc' },
      take: Math.min(PAGE_SIZE, maxLookups - lookups),
    });
    if (page.length === 0) break;

    for (const location of page) {
      if (lookups >= maxLookups) break;
      cursor = location.id;
      const wait = lastRequestAt + MIN_REQUEST_INTERVAL_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastRequestAt = Date.now();
      lookups += 1;

      const lookup = await reverseGeocodeCity(Number(location.latitude), Number(location.longitude));
      if (lookup.kind === 'error') {
        result.stoppedOnError = true;
        return result;
      }
      const now = new Date();
      if (lookup.kind === 'city') {
        const { count } = await prisma.location.updateMany({
          where: { id: location.id, city: null },
          data: { city: lookup.city, cityLookedUpAt: now },
        });
        result.fromCoordinates += count;
      } else {
        await prisma.location.updateMany({ where: { id: location.id }, data: { cityLookedUpAt: now } });
        result.noCityFound += 1;
      }
    }
  }
  return result;
}

/**
 * One backfill run (both passes). Only one runs at a time; a second call while one is in
 * progress returns null immediately.
 */
export async function runCityBackfill(options: CityBackfillOptions = {}): Promise<CityBackfillResult | null> {
  if (running) return null;
  running = true;
  try {
    const fromAddress = await fillCitiesFromAddresses();
    const rest = await fillCitiesFromCoordinates(options);
    if (fromAddress > 0 || rest.fromCoordinates > 0 || rest.noCityFound > 0) {
      logger.info(
        `City backfill: ${fromAddress} from addresses, ${rest.fromCoordinates} from coordinates, ${rest.noCityFound} with no city found`
      );
    }
    return { fromAddress, ...rest };
  } catch (error) {
    logger.error('City backfill failed:', error);
    return null;
  } finally {
    running = false;
  }
}
