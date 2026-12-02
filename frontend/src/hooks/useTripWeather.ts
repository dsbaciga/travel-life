import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import weatherService from '../services/weather.service';
import type { WeatherDisplay } from '../types/weather';
import { buildWeatherByDay } from '../utils/chronicleWeather';

/** The trip's weather, loaded once. 'weather' is a persisted key, so it is there offline too. */
export const tripWeatherQueryKey = (tripId: number) => ['weather', 'trip', tripId] as const;

/**
 * Each day's weather for a trip, keyed like `buildWeatherByDay` (see `weatherForChronicleDays`
 * to look it up by Chronicle day). A failed request leaves the map empty
 * and says nothing: weather is a nicety, not worth a toast.
 */
export function useTripWeather(tripId: number): Record<string, WeatherDisplay> {
  const { data } = useQuery({
    queryKey: tripWeatherQueryKey(tripId),
    queryFn: () => weatherService.getWeatherForTrip(tripId),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
  return useMemo(() => buildWeatherByDay(data), [data]);
}
