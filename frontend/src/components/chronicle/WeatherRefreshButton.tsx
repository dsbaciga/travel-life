import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import weatherService from '../../services/weather.service';
import { tripWeatherQueryKey } from '../../hooks/useTripWeather';
import { useSubmitLock } from '../../hooks/useSubmitLock';
import { getApiErrorMessage } from '../../lib/errors';

interface WeatherRefreshButtonProps {
  tripId: number;
  className?: string;
}

/**
 * Asks the server for fresh forecasts for every day of the trip (the same call the Timeline's
 * Refresh weather button made) and puts them straight into the trip's weather query, so the day
 * chips update at once. Needs a QueryClient.
 */
export default function WeatherRefreshButton({ tripId, className = 'btn-link-sm' }: WeatherRefreshButtonProps) {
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

  return (
    <button type="button" onClick={handleRefresh} disabled={isSubmitting} className={className}>
      {isSubmitting ? 'Refreshing…' : 'Refresh weather'}
    </button>
  );
}
