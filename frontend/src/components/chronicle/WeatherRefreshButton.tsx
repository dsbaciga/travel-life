import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import weatherService from '../../services/weather.service';
import { tripWeatherQueryKey } from '../../hooks/useTripWeather';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { getApiErrorMessage } from '../../lib/errors';
import Icon from '../ui/Icon';

interface WeatherRefreshButtonProps {
  tripId: number;
  /** Just the refresh icon, to sit right beside a forecast. */
  iconOnly?: boolean;
}

/**
 * Asks the server for fresh forecasts for every day of the trip (the same call the Timeline's
 * Refresh weather button made) and puts them straight into the trip's weather query, so the day
 * chips update at once. Only show it where the weather itself is on screen. Needs a QueryClient.
 */
export default function WeatherRefreshButton({ tripId, iconOnly = false }: WeatherRefreshButtonProps) {
  const queryClient = useQueryClient();
  const { isSubmitting, run } = useSubmitLock();

  const handleRefresh = () =>
    run(async () => {
      try {
        const weather = await weatherService.refreshAllWeather(tripId);
        if (Array.isArray(weather)) queryClient.setQueryData(tripWeatherQueryKey(tripId), weather);
        else await queryClient.invalidateQueries({ queryKey: tripWeatherQueryKey(tripId) });
        const days = Array.isArray(weather) ? weather.length : 0;
        toast.success(days > 0 ? `Refreshed the weather for ${days} ${days === 1 ? 'day' : 'days'}` : 'Refreshed the weather');
      } catch (err) {
        toast.error(getApiErrorMessage(err, "Couldn't refresh the weather. Try again."));
      }
    });

  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={handleRefresh}
        disabled={isSubmitting}
        aria-label="Refresh weather"
        title="Refresh weather"
        className="focus-ring inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate hover:text-primary-700 disabled:opacity-60 dark:text-dusk-400 dark:hover:text-gold [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
      >
        <Icon name="refresh" size={16} className={isSubmitting ? 'animate-spin' : ''} />
      </button>
    );
  }

  return (
    <button type="button" onClick={handleRefresh} disabled={isSubmitting} className="btn-link-sm">
      {isSubmitting ? 'Refreshing…' : 'Refresh weather'}
    </button>
  );
}
