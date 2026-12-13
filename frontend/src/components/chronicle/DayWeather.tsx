import type { WeatherDisplay } from '../../types/weather';
import { hasWeatherTemperature } from '../../utils/chronicleWeather';
import ChronicleWeatherChip from './ChronicleWeatherChip';
import WeatherRefreshButton from './WeatherRefreshButton';

interface DayWeatherProps {
  tripId: number;
  weather: WeatherDisplay | null | undefined;
}

/** The Day view's forecast chip with its refresh button beside it. Renders nothing without a forecast. */
export default function DayWeather({ tripId, weather }: DayWeatherProps) {
  if (!hasWeatherTemperature(weather)) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <ChronicleWeatherChip weather={weather} />
      <WeatherRefreshButton tripId={tripId} iconOnly />
    </span>
  );
}
