import { haversineMeters } from './_shared/vendored/geo';
import routingService from './routing.service';
import travelTimeService from './travelTime.service';
import { verifyTripAccessWithPermission } from './_shared/tripAccess';
import { FLIGHT_LEG_THRESHOLD_KM } from '../types/tripStop.types';
import type { TravelTimeResult, TravelTimesBody } from '../types/dayTravelTime.types';

/** Hops of this length (straight-line) or less are walked; anything longer is driven. */
export const WALK_MAX_KM = 1.5;
/** Two points closer than this are the same place. */
const SAME_PLACE_KM = 0.05;
/** At most this many uncached OpenRouteService requests in flight at once (the free tier is rate limited). */
const CONCURRENCY = 3;

type LatLng = TravelTimesBody['pairs'][number]['from'];

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** The straight-line guess, on the same speeds as the trip health check so the two agree. */
function estimate(from: LatLng, to: LatLng, mode: 'walk' | 'drive', km: number): TravelTimeResult {
  return {
    mode,
    distanceKm: km,
    durationMinutes: travelTimeService.estimateTravelTime(from, to, mode === 'walk' ? 'walk' : undefined),
    source: 'estimate',
  };
}

async function timeOnePair(from: LatLng, to: LatLng, canRoute: boolean): Promise<TravelTimeResult> {
  const km = haversineMeters(from, to) / 1000;
  const mode = km <= WALK_MAX_KM ? 'walk' : 'drive';
  if (km < SAME_PLACE_KM) return { mode: 'walk', distanceKm: km, durationMinutes: 0, source: 'route' };
  // A flight-length hop has no sensible road time.
  if (km >= FLIGHT_LEG_THRESHOLD_KM) return { mode, distanceKm: km, durationMinutes: null, source: 'estimate' };
  if (!canRoute) return estimate(from, to, mode, km);
  try {
    const route = await routingService.calculateRoute(from, to, mode === 'walk' ? 'foot-walking' : 'driving-car');
    if (route.source !== 'route') return estimate(from, to, mode, km);
    return { mode, distanceKm: route.distance, durationMinutes: route.duration, source: 'route' };
  } catch {
    return estimate(from, to, mode, km);
  }
}

class DayTravelTimeService {
  /**
   * Travel time for a small batch of coordinate pairs (view access). Routes come from the shared
   * RoutingService, so its 30-day cache is used before any OpenRouteService call. A pair that
   * cannot be routed falls back to a straight-line estimate (`source: 'estimate'`); one bad pair
   * never fails the batch.
   */
  async getTravelTimes(userId: number, tripId: number, body: TravelTimesBody): Promise<{ results: TravelTimeResult[] }> {
    await verifyTripAccessWithPermission(userId, tripId, 'view');
    const canRoute = routingService.hasApiKey();
    const results = await mapWithConcurrency(body.pairs, CONCURRENCY, ({ from, to }) =>
      timeOnePair(from, to, canRoute)
    );
    return { results };
  }
}

export default new DayTravelTimeService();
