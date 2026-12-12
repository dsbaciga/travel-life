import { z } from 'zod';
import { latitude, longitude } from '../validation/zodHelpers';

/** The most coordinate pairs one request may ask about (a day rarely has more than a dozen gaps). */
export const MAX_TRAVEL_TIME_PAIRS = 20;

const point = z.object({ latitude: latitude(), longitude: longitude() });

export const travelTimesBodySchema = z.object({
  pairs: z.array(z.object({ from: point, to: point })).min(1).max(MAX_TRAVEL_TIME_PAIRS),
});
export type TravelTimesBody = z.infer<typeof travelTimesBodySchema>;

export type TravelMode = 'walk' | 'drive';

export interface TravelTimeResult {
  /** 'walk' for short hops, 'drive' otherwise. */
  mode: TravelMode;
  /** Road distance when `source` is 'route', otherwise the straight-line distance. */
  distanceKm: number;
  /** Null when no sensible estimate exists (the two places are too far apart for a road trip in a day). */
  durationMinutes: number | null;
  /** 'route' from OpenRouteService (or its cache); 'estimate' is a straight-line guess. */
  source: 'route' | 'estimate';
}
